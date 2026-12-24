<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { createTransfer, listResourceEvents, listTransferSupplyOptions, listTransferTargetWarehouses } from '@/api/resource'
import type { ResourceEventOption, TransferSupplyOption, TransferWarehouseOption } from '@/api/resource'
import type { ResourceMaterial, ResourceTransfer, ResourceWarehouse } from '@/types/resource'
import { formatMaterialOptionLabel } from '@/utils/resource'
import { useDictOptions } from '@/composables/useDictOptions'

/**
 * 发起调拨弹窗：本机构内调拨 / 跨机构调出 / 跨机构调入三种场景，
 * 调入去向支持「调入仓库」与「具体地点」二选一。
 */
type TransferMode = 'internal' | 'cross_out' | 'cross_in'

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    initialMode?: TransferMode
    /** 台账行点击调拨时预选的物资 */
    presetMaterialId?: number | null
    /** 外部直达入口预填的数量 */
    presetQuantity?: number | null
    /** 处置方案缺口直达：预填物资名、数量与关联事件 */
    inboundQuery?: { materialName?: string; qty?: number; eventId?: number } | null
    materials: ResourceMaterial[]
    warehouses: ResourceWarehouse[]
    organizations: Array<{ orgId: number; orgName: string }>
    currentOrgId?: number
    currentOrgName?: string
  }>(),
  {
    initialMode: 'internal',
    presetMaterialId: null,
    presetQuantity: null,
    inboundQuery: null,
    currentOrgId: undefined,
    currentOrgName: '',
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  submitted: []
}>()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const { dictOptions, loadDictOptions } = useDictOptions(['emg_transfer_logistics'])

const mode = ref<TransferMode>('internal')
const form = reactive<Partial<ResourceTransfer>>({})
const submitting = ref(false)
const supplyLoading = ref(false)
const supplyOptions = ref<TransferSupplyOption[]>([])
const supplyOrgFilter = ref<number>()
const supplyFallbackHint = ref('')
const remoteWarehouses = ref<TransferWarehouseOption[]>([])
const events = ref<ResourceEventOption[]>([])

const dialogTitle = computed(() => {
  const map: Record<TransferMode, string> = {
    internal: '本机构内调拨',
    cross_out: '发起跨机构调出',
    cross_in: '申请跨机构调入',
  }
  return map[mode.value]
})

/** 本机构启用物资：仅启用状态可选 */
const activeMaterials = computed(() => props.materials.filter((item) => item.status === 1))

const transferMaterial = computed(
  () => activeMaterials.value.find((item) => item.materialId === form.materialId),
)

const selectedSupply = computed(
  () => supplyOptions.value.find((item) => item.materialId === form.materialId),
)

/** 其他启用机构：跨机构调出选择调入方，跨机构调入做调出方筛选 */
const externalOrganizations = computed(() =>
  props.organizations.filter((item) => item.orgId !== props.currentOrgId),
)

/** 本机构启用仓库 */
const ownWarehouses = computed(() =>
  props.warehouses.filter(
    (item) => item.status === 1 && (props.currentOrgId == null || item.orgId === props.currentOrgId),
  ),
)

/** 调入去向可选仓库：本机构内排除来源仓库；跨机构调出取对方启用仓库；跨机构调入取本机构全部 */
const targetWarehouseOptions = computed<TransferWarehouseOption[]>(() => {
  if (mode.value === 'cross_out') {
    return remoteWarehouses.value
  }
  const sourceWarehouseId = transferMaterial.value?.warehouseId
  return ownWarehouses.value
    .filter((item) => mode.value === 'cross_in' || item.warehouseId !== sourceWarehouseId)
    .map((item) => ({
      warehouseId: item.warehouseId,
      orgId: item.orgId,
      warehouseName: item.warehouseName,
      warehouseType: item.warehouseType,
    }))
})

const targetWarehouseDisabled = computed(
  () => mode.value === 'cross_out' && !form.toOrgId,
)

const warehouseHint = computed(() => {
  if (form.targetType !== 'WAREHOUSE') return ''
  if (mode.value === 'internal' && !targetWarehouseOptions.value.length) {
    return '本机构暂无其他启用仓库，可切换为具体地点'
  }
  if (mode.value === 'cross_out') {
    if (!form.toOrgId) return '请先选择调入机构'
    if (!targetWarehouseOptions.value.length) return '该机构暂无启用仓库，请切换为具体地点'
    return ''
  }
  if (mode.value === 'cross_in' && !targetWarehouseOptions.value.length) {
    return '本机构暂无启用仓库，请切换为具体地点'
  }
  return ''
})

const showReserve = computed(
  () =>
    mode.value === 'cross_out' &&
    (transferMaterial.value?.selfReserveQty ?? 0) > 0 &&
    form.toOrgId != null &&
    form.toOrgId !== props.currentOrgId,
)

function supplyLabel(item: TransferSupplyOption) {
  const warehouse = item.warehouseName ? ` · ${item.warehouseName}` : ''
  return `${item.orgName} · ${item.materialName}${warehouse} · 可调 ${item.availableQty}${item.unit || ''}`
}

function transferableOf(item: ResourceMaterial) {
  if (item.transferableQty != null) return Number(item.transferableQty)
  const reserve = Number(item.selfReserveQty || 0)
  if (reserve <= 0) return Math.max(0, Number(item.quantity || 0))
  return Math.max(0, Number(item.quantity || 0) - reserve)
}

/** 默认选中首个可用目标仓库 */
function pickDefaultWarehouse() {
  if (form.targetType !== 'WAREHOUSE') return
  const options = targetWarehouseOptions.value
  if (!options.length) {
    form.receiveWarehouseId = undefined
    return
  }
  if (options.some((item) => item.warehouseId === form.receiveWarehouseId)) return
  form.receiveWarehouseId = options[0].warehouseId
}

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      void init()
    }
  },
  { immediate: true },
)

watch(
  () => form.materialId,
  () => {
    if (mode.value !== 'internal' && mode.value !== 'cross_out') return
    const sourceWarehouseId = transferMaterial.value?.warehouseId
    if (
      form.receiveWarehouseId != null &&
      sourceWarehouseId != null &&
      form.receiveWarehouseId === sourceWarehouseId
    ) {
      form.receiveWarehouseId = targetWarehouseOptions.value[0]?.warehouseId
    }
  },
)

async function init() {
  mode.value = props.initialMode || 'internal'
  Object.assign(form, {
    materialId: undefined,
    fromOrgId: undefined,
    quantity: 1,
    toOrgId: mode.value === 'cross_out' ? undefined : props.currentOrgId,
    targetType: 'WAREHOUSE',
    receiveWarehouseId: undefined,
    receiveLocation: '',
    toLocation: '',
    reason: '',
    priority: 'NORMAL',
    planTime: '',
    logistics: '',
    cost: undefined,
    eventId: undefined,
  })
  supplyOptions.value = []
  supplyOrgFilter.value = undefined
  supplyFallbackHint.value = ''
  remoteWarehouses.value = []
  void loadDictOptions()
  if (mode.value === 'cross_in') {
    void initCrossIn()
    return
  }
  if (props.presetMaterialId) {
    form.materialId = props.presetMaterialId
  }
  if (props.presetQuantity && props.presetQuantity > 0) {
    form.quantity = props.presetQuantity
  }
  pickDefaultWarehouse()
  await loadEvents(props.currentOrgId)
}

/** 跨机构调入：按缺口物资名加载外部可调拨物资并优先选中 */
async function initCrossIn() {
  const query = props.inboundQuery
  form.quantity = query?.qty && query.qty > 0 ? query.qty : 1
  form.reason = query?.materialName ? `处置方案物资缺口补充：${query.materialName}` : ''
  form.eventId = query?.eventId
  pickDefaultWarehouse()
  await loadEvents(props.currentOrgId)
  await loadSupplyOptions(query?.materialName || '')
  if (query?.materialName && !supplyOptions.value.length) {
    await loadSupplyOptions('')
    if (supplyOptions.value.length) {
      supplyFallbackHint.value = '未按名称精确匹配到外部物资，已加载全部外部可调拨物资供选择'
    }
  }
  if (supplyOptions.value.length) {
    form.materialId = supplyOptions.value[0].materialId
  }
}

async function loadSupplyOptions(keyword = '') {
  supplyLoading.value = true
  try {
    supplyOptions.value = await listTransferSupplyOptions({
      keyword: keyword.trim() || undefined,
      fromOrgId: supplyOrgFilter.value,
    })
  } catch {
    supplyOptions.value = []
  } finally {
    supplyLoading.value = false
  }
}

async function loadEvents(orgId?: number) {
  try {
    events.value = await listResourceEvents(orgId)
  } catch {
    events.value = []
  }
}

/** 跨机构调出：拉取调入方启用仓库（脱敏） */
async function loadTargetWarehouses(orgId?: number) {
  if (!orgId) {
    remoteWarehouses.value = []
    return
  }
  try {
    remoteWarehouses.value = await listTransferTargetWarehouses(orgId)
  } catch {
    remoteWarehouses.value = []
  }
}

async function handleModeChange(value: string | number | boolean | undefined) {
  const next = value === 'cross_out' ? 'cross_out' : value === 'cross_in' ? 'cross_in' : 'internal'
  mode.value = next
  supplyFallbackHint.value = ''
  remoteWarehouses.value = []
  form.fromOrgId = undefined
  form.toOrgId = next === 'cross_out' ? undefined : props.currentOrgId
  form.receiveWarehouseId = undefined
  form.receiveLocation = ''
  form.toLocation = ''
  form.eventId = undefined
  if (next === 'cross_in') {
    form.materialId = undefined
    form.reason = ''
    pickDefaultWarehouse()
    await loadEvents(props.currentOrgId)
    await loadSupplyOptions('')
    if (supplyOptions.value.length) {
      form.materialId = supplyOptions.value[0].materialId
    }
    return
  }
  // 本机构内 ↔ 跨机构调出保留已选物资，避免重复选择
  pickDefaultWarehouse()
  await loadEvents(props.currentOrgId)
}

async function handleTargetOrgChange(orgId?: number) {
  form.receiveWarehouseId = undefined
  form.eventId = undefined
  remoteWarehouses.value = []
  await Promise.all([loadTargetWarehouses(orgId), loadEvents(orgId)])
  pickDefaultWarehouse()
}

async function handleSupplyOrgFilterChange() {
  await loadSupplyOptions('')
  form.materialId = supplyOptions.value[0]?.materialId
}

function handleTargetTypeChange(value: string | number | boolean | undefined) {
  if (value === 'LOCATION') {
    form.receiveWarehouseId = undefined
    form.receiveLocation = ''
    return
  }
  pickDefaultWarehouse()
}

async function submit() {
  if (mode.value === 'cross_in') {
    await submitCrossIn()
    return
  }
  if (!form.materialId || !form.quantity || form.quantity <= 0) {
    ElMessage.warning('请选择物资并填写大于 0 的调拨数量')
    return
  }
  if (mode.value === 'cross_out' && !form.toOrgId) {
    ElMessage.warning('请选择调入机构')
    return
  }
  if (form.targetType === 'WAREHOUSE' && !form.receiveWarehouseId) {
    ElMessage.warning('请选择调入仓库')
    return
  }
  if (form.targetType === 'LOCATION' && !form.toLocation?.trim()) {
    ElMessage.warning('请填写具体调入地点')
    return
  }
  if (
    showReserve.value &&
    transferMaterial.value &&
    form.quantity > transferableOf(transferMaterial.value)
  ) {
    ElMessage.warning(
      `超出对外可调拨数量（当前库存 ${transferMaterial.value.quantity}，本级自留 ${transferMaterial.value.selfReserveQty}，可调拨 ${transferableOf(transferMaterial.value)}${transferMaterial.value.unit}）`,
    )
    return
  }
  const warehouseTarget = form.targetType === 'WAREHOUSE'
  submitting.value = true
  try {
    await createTransfer({
      ...form,
      fromOrgId: undefined,
      toOrgId: mode.value === 'internal' ? props.currentOrgId : form.toOrgId,
      targetType: warehouseTarget ? 'WAREHOUSE' : 'LOCATION',
      receiveWarehouseId: warehouseTarget ? form.receiveWarehouseId : null,
      receiveLocation: warehouseTarget ? form.receiveLocation?.trim() || null : null,
      toLocation: warehouseTarget ? undefined : form.toLocation?.trim(),
    })
    ElMessage.success('调拨申请已提交，待调出机构审批')
    visible.value = false
    emit('submitted')
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function submitCrossIn() {
  const supply = selectedSupply.value
  if (!supply) {
    ElMessage.warning('请选择外部可供调拨的物资')
    return
  }
  if (!form.quantity || form.quantity <= 0) {
    ElMessage.warning('请填写大于 0 的调拨数量')
    return
  }
  if (form.quantity > Number(supply.availableQty)) {
    ElMessage.warning(`超出该机构对外可调拨数量（可调拨 ${supply.availableQty}${supply.unit || ''}）`)
    return
  }
  if (form.targetType === 'WAREHOUSE' && !form.receiveWarehouseId) {
    ElMessage.warning('请选择调入仓库')
    return
  }
  if (form.targetType === 'LOCATION' && !form.toLocation?.trim()) {
    ElMessage.warning('请填写具体调入地点')
    return
  }
  const warehouseTarget = form.targetType === 'WAREHOUSE'
  submitting.value = true
  try {
    await createTransfer({
      ...form,
      materialId: supply.materialId,
      fromOrgId: supply.orgId,
      toOrgId: props.currentOrgId,
      targetType: warehouseTarget ? 'WAREHOUSE' : 'LOCATION',
      receiveWarehouseId: warehouseTarget ? form.receiveWarehouseId : null,
      receiveLocation: warehouseTarget ? form.receiveLocation?.trim() || null : null,
      toLocation: warehouseTarget ? undefined : form.toLocation?.trim(),
    })
    ElMessage.success('调入申请已提交，待调出机构审批')
    visible.value = false
    emit('submitted')
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="dialogTitle"
    width="620px"
    align-center
    :close-on-click-modal="false"
    class="emg-form-dialog"
  >
    <el-radio-group v-model="mode" class="transfer-mode-switch" @change="handleModeChange">
      <el-radio-button value="internal">本机构内调拨</el-radio-button>
      <el-radio-button value="cross_out">跨机构调出</el-radio-button>
      <el-radio-button value="cross_in">跨机构调入</el-radio-button>
    </el-radio-group>
    <el-form label-position="top">
      <el-row v-if="mode === 'cross_in'" :gutter="14">
        <el-col :span="8">
          <el-form-item label="调出机构筛选">
            <el-select
              v-model="supplyOrgFilter"
              clearable
              filterable
              placeholder="全部外部机构"
              style="width: 100%"
              @change="handleSupplyOrgFilterChange"
            >
              <el-option
                v-for="item in externalOrganizations"
                :key="item.orgId"
                :label="item.orgName"
                :value="item.orgId"
              />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="16">
          <el-form-item label="外部可调拨物资" required>
            <el-select
              v-model="form.materialId"
              :loading="supplyLoading"
              filterable
              placeholder="请选择外部机构的可调拨物资"
              style="width: 100%"
            >
              <el-option
                v-for="item in supplyOptions"
                :key="item.materialId"
                :label="supplyLabel(item)"
                :value="item.materialId"
              />
            </el-select>
            <el-alert
              v-if="supplyFallbackHint && supplyOptions.length"
              class="expire-alert"
              :title="supplyFallbackHint"
              type="info"
              :closable="false"
              show-icon
            />
            <el-alert
              v-if="!supplyLoading && !supplyOptions.length"
              class="expire-alert"
              title="暂无可供调拨的外部物资"
              type="warning"
              :closable="false"
              show-icon
            />
            <div v-else-if="selectedSupply" class="reserve-hint">
              调出机构 {{ selectedSupply.orgName }} · 来源仓库
              {{ selectedSupply.warehouseName || '未标仓库' }} · 对外可调拨
              <b>{{ selectedSupply.availableQty }}{{ selectedSupply.unit || '' }}</b>
            </div>
          </el-form-item>
        </el-col>
      </el-row>
      <el-form-item v-else label="调拨物资" required>
        <el-select
          v-model="form.materialId"
          filterable
          placeholder="请选择需要调拨的物资"
          style="width: 100%"
        >
          <el-option
            v-for="item in activeMaterials"
            :key="item.materialId"
            :label="formatMaterialOptionLabel(item)"
            :value="item.materialId"
          />
        </el-select>
        <el-alert
          v-if="transferMaterial?.expireState === 'EXPIRED'"
          class="expire-alert"
          title="该物资已过有效期，请谨慎调拨"
          type="warning"
          :closable="false"
          show-icon
        />
        <div v-if="showReserve && transferMaterial" class="reserve-hint">
          当前库存 {{ transferMaterial.quantity }}{{ transferMaterial.unit }} · 本级自留
          {{ transferMaterial.selfReserveQty }}{{ transferMaterial.unit }} · 对外可调拨
          <b>{{ transferableOf(transferMaterial) }}{{ transferMaterial.unit }}</b>
        </div>
        <div v-else-if="transferMaterial" class="field-hint">
          当前库存
          <b>{{ transferMaterial.quantity }}{{ transferMaterial.unit }}</b>
          <span v-if="transferMaterial.warehouseName">
            · 存放于 {{ transferMaterial.warehouseName }}</span
          >
        </div>
      </el-form-item>

      <el-row :gutter="14">
        <el-col :span="12">
          <el-form-item label="调拨数量" required>
            <el-input-number v-model="form.quantity" :min="0.01" :precision="2" style="width: 100%" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="优先级">
            <el-select v-model="form.priority" placeholder="请选择优先级" style="width: 100%">
              <el-option label="普通" value="NORMAL" />
              <el-option label="高" value="HIGH" />
              <el-option label="紧急" value="URGENT" />
              <el-option label="低" value="LOW" />
            </el-select>
          </el-form-item>
        </el-col>
      </el-row>

      <el-form-item v-if="mode !== 'internal'" label="调入机构" required>
        <el-input
          v-if="mode === 'cross_in'"
          :model-value="`${currentOrgName || '当前机构'}（本机构）`"
          disabled
        />
        <el-select
          v-else
          v-model="form.toOrgId"
          filterable
          placeholder="请选择调入机构（支持跨集团）"
          style="width: 100%"
          @change="handleTargetOrgChange"
        >
          <el-option
            v-for="item in externalOrganizations"
            :key="item.orgId"
            :label="item.orgName"
            :value="item.orgId"
          />
        </el-select>
      </el-form-item>

      <el-form-item class="target-type-item">
        <template #label>
          <div class="target-type-label">
            <span>调入去向</span>
            <el-radio-group v-model="form.targetType" @change="handleTargetTypeChange">
              <el-radio value="WAREHOUSE">调入仓库</el-radio>
              <el-radio value="LOCATION">具体地点</el-radio>
            </el-radio-group>
          </div>
        </template>
        <el-row v-if="form.targetType === 'WAREHOUSE'" :gutter="14" class="target-row">
          <el-col :span="14">
            <el-select
              v-model="form.receiveWarehouseId"
              filterable
              clearable
              :disabled="targetWarehouseDisabled"
              :placeholder="targetWarehouseDisabled ? '请先选择调入机构' : '请选择调入仓库'"
              style="width: 100%"
            >
              <el-option
                v-for="item in targetWarehouseOptions"
                :key="item.warehouseId"
                :label="item.warehouseName"
                :value="item.warehouseId"
              />
            </el-select>
          </el-col>
          <el-col :span="10">
            <el-input v-model="form.receiveLocation" placeholder="目标货位（可选）" />
          </el-col>
        </el-row>
        <el-input
          v-else
          v-model="form.toLocation"
          placeholder="如 京港澳高速 K245 事故现场"
        />
        <div v-if="warehouseHint" class="field-hint">{{ warehouseHint }}</div>
      </el-form-item>

      <el-form-item label="关联事件">
        <el-select
          v-model="form.eventId"
          clearable
          filterable
          placeholder="可选，支持关联本机构/调入机构事件及近 90 天已闭环事件"
          style="width: 100%"
        >
          <el-option
            v-for="item in events"
            :key="item.eventId"
            :label="`${item.eventNo} ${item.title}${item.status === 'CLOSED' ? '（已闭环）' : ''}`"
            :value="item.eventId"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="调拨原因">
        <el-input
          v-model="form.reason"
          type="textarea"
          :rows="2"
          maxlength="200"
          show-word-limit
          placeholder="请说明调拨用途与紧急程度"
        />
      </el-form-item>
      <el-collapse>
        <el-collapse-item title="更多物流与费用信息（选填）" name="extra">
          <el-row :gutter="14">
            <el-col :span="8">
              <el-form-item label="计划送达时间">
                <el-date-picker
                  v-model="form.planTime"
                  type="datetime"
                  value-format="YYYY-MM-DD HH:mm:ss"
                  placeholder="请选择计划送达时间"
                  style="width: 100%"
                />
              </el-form-item>
            </el-col>
            <el-col :span="8">
              <el-form-item label="运输方式">
                <el-select
                  v-model="form.logistics"
                  clearable
                  filterable
                  allow-create
                  default-first-option
                  placeholder="请选择运输方式"
                  style="width: 100%"
                >
                  <el-option
                    v-for="item in dictOptions.emg_transfer_logistics"
                    :key="item.value"
                    :label="item.label"
                    :value="item.value"
                  />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col :span="8">
              <el-form-item label="预计费用（元）">
                <el-input-number
                  v-model="form.cost"
                  :min="0"
                  :precision="2"
                  :controls="false"
                  placeholder="选填"
                  style="width: 100%"
                />
              </el-form-item>
            </el-col>
          </el-row>
        </el-collapse-item>
      </el-collapse>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" :disabled="mode === 'cross_in' && !supplyOptions.length" @click="submit"
        >提交</el-button
      >
    </template>
  </el-dialog>
</template>

<style scoped>
.transfer-mode-switch {
  margin-bottom: 12px;
}

.field-hint {
  margin-top: 6px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.5;
}

.field-hint b {
  color: var(--el-color-primary);
  font-weight: 600;
}

.reserve-hint {
  margin-top: 6px;
  padding: 6px 10px;
  border-radius: 4px;
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning);
  font-size: 12px;
  line-height: 1.5;
}

.expire-alert {
  margin-top: 6px;
}

.target-type-label {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.target-row {
  width: 100%;
}
</style>
