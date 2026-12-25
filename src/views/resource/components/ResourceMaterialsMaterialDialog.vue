<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { saveMaterial } from '@/api/resource'
import type { ResourceCategory, ResourceMaterial, ResourceWarehouse } from '@/types/resource'
import type { UserOption } from '@/types/system'
import type { DictOption } from '@/composables/useDictOptions'

/** 物资新增/编辑弹窗：表单状态、校验与保存接口调用 */
const props = defineProps<{
  modelValue: boolean
  material?: ResourceMaterial | null
  categories: ResourceCategory[]
  warehouses: ResourceWarehouse[]
  userOptions: UserOption[]
  currentOrgId?: number
  units: DictOption[]
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: []
}>()

const submitting = ref(false)
const materialForm = reactive<Partial<ResourceMaterial>>({})

const activeCategories = computed(() => props.categories.filter((item) => item.status === 1))
const activeWarehouses = computed(() => props.warehouses.filter((item) => item.status === 1))

/** 物资编辑仓库下拉：启用仓库 + 当前已绑定的停用仓库（仅保留原绑定，禁止新选其他停用仓库） */
const materialWarehouseOptions = computed(() => {
  const options = activeWarehouses.value.map((item) => ({
    warehouseId: item.warehouseId,
    label: item.warehouseName,
    disabled: false,
  }))
  const boundId = materialForm.warehouseId
  if (boundId != null && !options.some((item) => item.warehouseId === boundId)) {
    const inactive = props.warehouses.find((item) => item.warehouseId === boundId)
    if (inactive) {
      options.push({
        warehouseId: inactive.warehouseId,
        label: `${inactive.warehouseName}（已停用，保留当前绑定）`,
        disabled: true,
      })
    }
  }
  return options
})

/** 负责人下拉：优先本机构用户，本机构无人时回退全部用户 */
const localUserOptions = computed(() => {
  const scoped = props.userOptions.filter((item) => item.orgId === props.currentOrgId)
  return scoped.length ? scoped : props.userOptions
})

function onMaterialOwnerChange(name: string) {
  const matched = localUserOptions.value.find((item) => item.nickName === name)
  if (matched?.phone) materialForm.ownerPhone = matched.phone
}

function initForm(row?: ResourceMaterial | null) {
  Object.assign(materialForm, {
    materialId: row?.materialId,
    categoryId: row?.categoryId,
    materialName: row?.materialName || '',
    spec: row?.spec || '',
    unit: row?.unit || '',
    quantity: row?.quantity ?? 0,
    warnThreshold: row?.warnThreshold ?? 0,
    warehouseId: row?.warehouseId,
    location: row?.location || '',
    ownerName: row?.ownerName || '',
    ownerPhone: row?.ownerPhone || '',
    refPrice: row?.refPrice ?? undefined,
    returnable: row?.returnable ?? 0,
    status: row?.status ?? 1,
    productionDate: row?.productionDate || '',
    expireDate: row?.expireDate || '',
    expireWarnDays: row?.expireWarnDays ?? undefined,
    selfReserveQty: row?.selfReserveQty ?? undefined,
  })
}

watch(
  () => props.modelValue,
  (visible) => {
    if (visible) initForm(props.material)
  },
  { immediate: true },
)

async function submitMaterial() {
  if (!materialForm.materialName?.trim() || !materialForm.categoryId || !materialForm.unit?.trim()) {
    ElMessage.warning('请填写物资名称、分类和计量单位')
    return
  }
  if (
    materialForm.productionDate &&
    materialForm.expireDate &&
    materialForm.expireDate < materialForm.productionDate
  ) {
    ElMessage.warning('有效期不能早于生产日期')
    return
  }
  if ((materialForm.expireWarnDays ?? 0) < 0) {
    ElMessage.warning('临期提醒天数不能小于0')
    return
  }
  if ((materialForm.selfReserveQty ?? 0) < 0) {
    ElMessage.warning('本级自留数量不能小于0')
    return
  }
  submitting.value = true
  try {
    await saveMaterial({
      ...materialForm,
      productionDate: materialForm.productionDate || null,
      expireDate: materialForm.expireDate || null,
      expireWarnDays: materialForm.expireWarnDays ?? null,
      selfReserveQty: materialForm.selfReserveQty ?? null,
    })
    ElMessage.success(materialForm.materialId ? '物资已更新' : '物资已新增')
    emit('update:modelValue', false)
    emit('saved')
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    :title="materialForm.materialId ? '编辑物资' : '新增物资'"
    width="640px"
    align-center
    :close-on-click-modal="false"
    class="emg-form-dialog"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <el-form label-position="top">
      <el-row :gutter="16">
        <el-col :span="16"
          ><el-form-item label="物资名称" required
            ><el-input v-model="materialForm.materialName" placeholder="如 环保融雪剂"
          /></el-form-item>
        </el-col>
        <el-col :span="8"
          ><el-form-item label="分类" required>
            <el-select v-model="materialForm.categoryId" placeholder="请选择分类" style="width: 100%">
              <el-option
                v-for="item in activeCategories"
                :key="item.categoryId"
                :label="item.categoryName"
                :value="item.categoryId"
              />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="8"
          ><el-form-item label="规格型号"
            ><el-input v-model="materialForm.spec" placeholder="如 50kg/袋"
          /></el-form-item>
        </el-col>
        <el-col :span="8"
          ><el-form-item label="计量单位" required>
            <el-select
              v-model="materialForm.unit"
              filterable
              clearable
              allow-create
              default-first-option
              placeholder="请选择或录入计量单位"
              style="width: 100%"
            >
              <el-option
                v-for="item in units"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="8">
          <el-form-item label="是否可回收">
            <div class="switch-line">
              <el-switch
                v-model="materialForm.returnable"
                :active-value="1"
                :inactive-value="0"
              />
              <span class="switch-hint">{{
                materialForm.returnable === 1 ? '可回收复用' : '一次性消耗'
              }}</span>
            </div>
          </el-form-item>
        </el-col>
        <el-col :span="12"
          ><el-form-item label="库存数量"
            ><el-input-number
              v-model="materialForm.quantity"
              :min="0"
              :disabled="Boolean(materialForm.materialId)"
              style="width: 100%"
            />
            <div v-if="materialForm.materialId" class="field-hint">
              既有物资库存不可直接修改，请走入库、出库或盘点审批调账留痕
            </div></el-form-item
          >
        </el-col>
        <el-col :span="12"
          ><el-form-item label="预警阈值"
            ><el-input-number
              v-model="materialForm.warnThreshold"
              :min="0"
              style="width: 100%"
          /></el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="启用状态">
            <div class="switch-line">
              <el-switch v-model="materialForm.status" :active-value="1" :inactive-value="0" />
              <span class="switch-hint">{{
                materialForm.status === 0 ? '已停用（不计入低库存预警）' : '启用中'
              }}</span>
            </div>
          </el-form-item>
        </el-col>
        <el-col :span="12"
          ><el-form-item label="参考单价（元）"
            ><el-input-number
              v-model="materialForm.refPrice"
              :min="0"
              :precision="2"
              style="width: 100%"
          /></el-form-item>
        </el-col>
        <el-col :span="12"
          ><el-form-item label="存放仓库">
            <el-select
              v-model="materialForm.warehouseId"
              clearable
              placeholder="请选择存放仓库"
              style="width: 100%"
            >
              <el-option
                v-for="item in materialWarehouseOptions"
                :key="item.warehouseId"
                :label="item.label"
                :value="item.warehouseId"
                :disabled="item.disabled"
              />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="库区货位"
            ><el-input v-model="materialForm.location" placeholder="如 A 区-03 货位"
          /></el-form-item>
        </el-col>
        <el-col :span="12"
          ><el-form-item label="负责人">
            <el-select
              v-model="materialForm.ownerName"
              filterable
              clearable
              allow-create
              default-first-option
              placeholder="请选择或录入负责人"
              style="width: 100%"
              @change="onMaterialOwnerChange"
            >
              <el-option
                v-for="item in localUserOptions"
                :key="item.userId"
                :label="item.phone ? `${item.nickName}（${item.phone}）` : item.nickName"
                :value="item.nickName"
              />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="联系方式"
            ><el-input v-model="materialForm.ownerPhone" placeholder="请输入联系电话"
          /></el-form-item>
        </el-col>
        <el-col :span="24">
          <div class="lifecycle-block">
            <div class="lifecycle-title">以下为可选生命周期与调拨约束，不填则不限制</div>
            <el-row :gutter="16">
              <el-col :span="12">
                <el-form-item label="生产日期">
                  <el-date-picker
                    v-model="materialForm.productionDate"
                    type="date"
                    value-format="YYYY-MM-DD"
                    placeholder="可选"
                    clearable
                    style="width: 100%"
                  />
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="有效期至">
                  <el-date-picker
                    v-model="materialForm.expireDate"
                    type="date"
                    value-format="YYYY-MM-DD"
                    placeholder="可选"
                    clearable
                    style="width: 100%"
                  />
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="临期提醒天数">
                  <el-input-number
                    v-model="materialForm.expireWarnDays"
                    :min="0"
                    :controls="false"
                    placeholder="默认 30 天"
                    style="width: 100%"
                  />
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="本级自留数量">
                  <el-input-number
                    v-model="materialForm.selfReserveQty"
                    :min="0"
                    :precision="2"
                    :controls="false"
                    placeholder="留空不限（对外调拨刨除此数）"
                    style="width: 100%"
                  />
                </el-form-item>
              </el-col>
            </el-row>
          </div>
        </el-col>
      </el-row>
    </el-form>
    <template #footer>
      <el-button @click="emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submitMaterial">保存</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.switch-line {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 38px;
}
.switch-hint {
  color: var(--el-text-color-secondary);
  font-size: 12px;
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
.lifecycle-block {
  margin-top: 4px;
  padding: 10px 12px 2px;
  border: 1px dashed var(--el-border-color);
  border-radius: 6px;
  background: var(--el-fill-color-lighter);
}
.lifecycle-title {
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
</style>
