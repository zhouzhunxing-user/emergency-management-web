<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import {
  createStockCheck,
  getStockCheckDetail,
  listMaterials,
  submitStockCheck,
} from '@/api/resource'
import type { ResourceStockCheck, ResourceWarehouse } from '@/types/resource'
import type { UserOption } from '@/types/system'
import { useAuthStore } from '@/stores/auth'
import { today } from '@/composables/useResourceMaterialsDisplay'

/** 盘点表单弹窗：新建盘点与草稿填报提交 */
const props = defineProps<{
  modelValue: boolean
  warehouses: ResourceWarehouse[]
  userOptions: UserOption[]
  currentOrgId?: number
  refresh: () => Promise<void>
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()

const authStore = useAuthStore()
const submitting = ref(false)
const editingCheckId = ref<number>()
const checkForm = reactive<{
  warehouseId?: number
  checkDate: string
  checkMethod: string
  assignee: string
  note: string
}>({
  checkDate: today(),
  checkMethod: 'FULL',
  assignee: '',
  note: '',
})
const checkItems = ref<
  Array<{ materialId: number; name: string; unit: string; bookQty: number; realQty: number; selected: boolean }>
>([])

const activeWarehouses = computed(() => props.warehouses.filter((item) => item.status === 1))
const localUserOptions = computed(() => {
  const scoped = props.userOptions.filter((item) => item.orgId === props.currentOrgId)
  return scoped.length ? scoped : props.userOptions
})
const selectedCheckCount = computed(() => checkItems.value.filter((item) => item.selected).length)

function openCheck() {
  editingCheckId.value = undefined
  checkForm.warehouseId = undefined
  checkForm.checkDate = today()
  checkForm.checkMethod = 'FULL'
  checkForm.assignee = authStore.userInfo?.user?.nickName || ''
  checkForm.note = ''
  checkItems.value = []
  emit('update:modelValue', true)
}

async function openDraftCheck(row: ResourceStockCheck) {
  try {
    const detail = await getStockCheckDetail(row.checkId)
    editingCheckId.value = row.checkId
    checkForm.warehouseId = detail.check.warehouseId
    checkForm.checkDate = detail.check.checkDate || today()
    checkForm.checkMethod = detail.check.checkMethod || 'FULL'
    checkForm.assignee = detail.check.assignee || ''
    checkForm.note = detail.check.note || ''
    checkItems.value = detail.items.map((item) => ({
      materialId: item.materialId,
      name: item.materialName,
      unit: item.unit || '',
      bookQty: Number(item.bookQty),
      realQty: Number(item.realQty),
      selected: true,
    }))
    emit('update:modelValue', true)
  } catch {
    /* request 层提示 */
  }
}

async function loadCheckItems() {
  if (!checkForm.warehouseId) {
    ElMessage.warning('请先选择仓库')
    return
  }
  try {
    const rows = await listMaterials({ warehouseId: checkForm.warehouseId })
    checkItems.value = rows
      .filter((item) => item.status !== 0)
      .map((item) => ({
        materialId: item.materialId,
        name: item.materialName,
        unit: item.unit,
        bookQty: Number(item.quantity),
        realQty: Number(item.quantity),
        selected: true,
      }))
    if (!checkItems.value.length) ElMessage.warning('该仓库暂无启用中的物资')
  } catch {
    checkItems.value = []
  }
}

function toggleAllCheckItems(val: boolean) {
  checkItems.value.forEach((item) => {
    item.selected = val
  })
}

async function submitCheck() {
  if (!checkForm.warehouseId) {
    ElMessage.warning('请选择仓库')
    return
  }
  if (!checkItems.value.length) {
    ElMessage.warning('请先加载盘点物资')
    return
  }
  const targetItems =
    !editingCheckId.value && checkForm.checkMethod === 'SAMPLE'
      ? checkItems.value.filter((item) => item.selected)
      : checkItems.value
  if (!targetItems.length) {
    ElMessage.warning('抽盘请至少勾选 1 项物资')
    return
  }
  submitting.value = true
  try {
    const hasDiff = targetItems.some(
      (item) => Number(item.realQty) !== Number(item.bookQty),
    )
    const payload = {
      warehouseId: checkForm.warehouseId,
      checkDate: checkForm.checkDate,
      checkMethod: checkForm.checkMethod,
      assignee: checkForm.assignee.trim(),
      note: checkForm.note,
      items: targetItems.map((item) => ({ materialId: item.materialId, realQty: item.realQty })),
    }
    if (editingCheckId.value) {
      await submitStockCheck(editingCheckId.value, payload)
      ElMessage.success(
        hasDiff ? '盘点实盘数已提交，已进入差异审批' : '实盘无差异，盘点单已完成',
      )
    } else {
      await createStockCheck(payload)
      ElMessage.success(
        hasDiff ? '盘点单已生成，已进入差异审批' : '实盘无差异，盘点单已完成',
      )
    }
    emit('update:modelValue', false)
    editingCheckId.value = undefined
    await props.refresh()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

defineExpose({ openCheck, openDraftCheck })
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    :title="editingCheckId ? '填报周期盘点单' : '新建盘点'"
    width="720px"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <el-form label-position="top">
      <el-row :gutter="12">
        <el-col :span="8"
          ><el-form-item label="盘点仓库" required>
            <el-select
              v-model="checkForm.warehouseId"
              :disabled="Boolean(editingCheckId)"
              style="width: 100%"
              @change="loadCheckItems"
            >
              <el-option
                v-for="item in activeWarehouses"
                :key="item.warehouseId"
                :label="item.warehouseName"
                :value="item.warehouseId"
              />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="5"
          ><el-form-item label="盘点日期"
            ><el-date-picker v-model="checkForm.checkDate" type="date" value-format="YYYY-MM-DD" style="width: 100%"
          /></el-form-item>
        </el-col>
        <el-col :span="5"
          ><el-form-item label="盘点方法">
            <el-select
              v-model="checkForm.checkMethod"
              style="width: 100%"
              :disabled="editingCheckId != null"
            >
              <el-option label="全盘" value="FULL" />
              <el-option label="抽盘" value="SAMPLE" />
            </el-select>
            <div v-if="editingCheckId != null" class="field-hint">
              账面库存已按当前实时库存刷新，盘点方法不可再变更
            </div></el-form-item
        ></el-col>
        <el-col :span="6"
          ><el-form-item label="盘点负责人">
            <el-select
              v-model="checkForm.assignee"
              filterable
              clearable
              allow-create
              default-first-option
              placeholder="默认当前操作人"
              style="width: 100%"
            >
              <el-option
                v-for="item in localUserOptions"
                :key="item.userId"
                :label="item.nickName"
                :value="item.nickName"
              />
            </el-select></el-form-item
        ></el-col>
      </el-row>
      <el-form-item label="备注">
        <el-input v-model="checkForm.note" maxlength="300" />
      </el-form-item>
      <div
        v-if="!editingCheckId && checkForm.checkMethod === 'SAMPLE' && checkItems.length"
        class="toolbar"
      >
        <span class="muted">抽盘仅保存勾选物资：已选 {{ selectedCheckCount }} / {{ checkItems.length }} 项</span>
        <el-button link type="primary" @click="toggleAllCheckItems(true)">全选</el-button>
        <el-button link type="info" @click="toggleAllCheckItems(false)">全不选</el-button>
      </div>
      <el-table :data="checkItems" size="small">
        <template #empty>
          <AppEmptyState compact description="选择仓库后自动带出物资" />
        </template>
        <el-table-column
          v-if="!editingCheckId && checkForm.checkMethod === 'SAMPLE'"
          label="抽盘"
          width="60"
          align="center"
        >
          <template #default="{ row }">
            <el-checkbox v-model="row.selected" />
          </template>
        </el-table-column>
        <el-table-column prop="name" label="物资" min-width="150" />
        <el-table-column prop="bookQty" label="账面数量" width="110" align="right" />
        <el-table-column label="实盘数量" width="160">
          <template #default="{ row }">
            <el-input-number v-model="row.realQty" :min="0" style="width: 100%" />
          </template>
        </el-table-column>
        <el-table-column prop="unit" label="单位" width="80" />
        <el-table-column label="差异" width="100" align="right">
          <template #default="{ row }">{{ Number((row.realQty - row.bookQty).toFixed(2)) }}</template>
        </el-table-column>
      </el-table>
    </el-form>
    <template #footer>
      <el-button @click="emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submitCheck">{{
        editingCheckId ? '提交实盘结果' : '生成盘点单'
      }}</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.field-hint {
  margin-top: 6px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.5;
}
.toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
</style>
