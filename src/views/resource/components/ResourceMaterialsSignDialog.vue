<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { signTransfer } from '@/api/resource'
import type { ResourceTransfer, ResourceWarehouse } from '@/types/resource'
import { useResourceMaterialsRowLock } from '@/composables/useResourceMaterialsRowLock'

/** 调拨签收弹窗：入库去向登记目标仓库，现场直供走父页面确认框 */
const props = defineProps<{
  modelValue: boolean
  target?: ResourceTransfer
  warehouses: ResourceWarehouse[]
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: []
}>()

const { isBusy, withRowLock } = useResourceMaterialsRowLock()
const submitting = ref(false)
const signForm = reactive<{ receiveWarehouseId?: number; receiveLocation: string }>({
  receiveWarehouseId: undefined,
  receiveLocation: '',
})

const activeWarehouses = computed(() => props.warehouses.filter((item) => item.status === 1))

/** 签收可选仓库：本机构内移库自动排除来源仓库，避免签回源仓 */
const signWarehouseOptions = computed(() =>
  activeWarehouses.value.filter(
    (item) =>
      !(
        props.target &&
        props.target.fromOrgId === props.target.toOrgId &&
        item.warehouseId === props.target.fromWarehouseId
      ),
  ),
)

watch(
  () => props.modelValue,
  (visible) => {
    if (!visible) return
    const row = props.target
    if (!row) return
    const candidates = signWarehouseOptions.value
    const prefilled = row.receiveWarehouseId
    signForm.receiveWarehouseId =
      prefilled != null && candidates.some((item) => item.warehouseId === prefilled)
        ? prefilled
        : candidates[0]?.warehouseId
    signForm.receiveLocation = row.receiveLocation || ''
  },
)

async function confirmSignTransfer() {
  if (!props.target) return
  if (!signForm.receiveWarehouseId) {
    ElMessage.warning('请选择接收仓库')
    return
  }
  const key = `transfer:${props.target.transferId}`
  if (isBusy(key)) return
  submitting.value = true
  try {
    await withRowLock(key, async () => {
      await signTransfer(props.target!.transferId, {
        receiveWarehouseId: signForm.receiveWarehouseId,
        receiveLocation: signForm.receiveLocation.trim(),
      })
      ElMessage.success('已签收并登记至目标仓库台账')
      emit('update:modelValue', false)
      emit('saved')
    })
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
    title="调拨签收 · 入库登记"
    width="460px"
    align-center
    @update:model-value="emit('update:modelValue', $event)"
  >
    <el-form label-position="top">
      <el-form-item label="调拨物资">
        <span>
          {{ target?.materialName }} {{ target?.quantity }}{{ target?.unit }}
          （来自 {{ target?.fromOrgName
          }}<template v-if="target?.fromWarehouseName"> · {{ target?.fromWarehouseName }}</template>）
        </span>
      </el-form-item>
      <el-form-item label="目标预选仓库">
        <span class="muted">{{ target?.receiveWarehouseName || '未预选，可在下方选择' }}</span>
      </el-form-item>
      <el-form-item label="接收仓库" required>
        <el-select
          v-model="signForm.receiveWarehouseId"
          clearable
          placeholder="请选择入账仓库"
          style="width: 100%"
        >
          <el-option
            v-for="item in signWarehouseOptions"
            :key="item.warehouseId"
            :label="item.warehouseName"
            :value="item.warehouseId"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="接收货位">
        <el-input v-model="signForm.receiveLocation" placeholder="如 A区-01货位（可选）" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="confirmSignTransfer">确认签收</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
</style>
