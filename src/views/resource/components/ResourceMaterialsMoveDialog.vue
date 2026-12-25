<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { createStockMove, type ResourceEventOption } from '@/api/resource'
import type { ResourceMaterial, ResourceStockMove } from '@/types/resource'
import { formatMaterialOptionLabel } from '@/utils/resource'
import { eventOptionLabel } from '@/composables/useResourceMaterialsDisplay'

/** 物资入库/出库表单弹窗：表单状态、库存校验与提交接口调用 */
const props = defineProps<{
  modelValue: boolean
  moveType: 'IN' | 'OUT'
  materialId?: number
  /** 已按效期排序的启用物资 */
  materials: ResourceMaterial[]
  /** 全部物资（含停用），用于回显当前所选物资信息 */
  allMaterials: ResourceMaterial[]
  eventOptions: ResourceEventOption[]
  currentOrgId?: number
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: [payload: { moveId: number; moveType: 'IN' | 'OUT' }]
}>()

const submitting = ref(false)
const moveForm = reactive<Partial<ResourceStockMove>>({})

const moveMaterial = computed(
  () =>
    props.materials.find((item) => item.materialId === moveForm.materialId) ||
    props.allMaterials.find((item) => item.materialId === moveForm.materialId),
)

watch(
  () => props.modelValue,
  (visible) => {
    if (visible) {
      Object.assign(moveForm, {
        moveType: props.moveType,
        materialId: props.materialId,
        quantity: 1,
        batchNo: '',
        supplier: '',
        eventId: undefined,
        note: '',
      })
    }
  },
  { immediate: true },
)

async function submitMove() {
  if (!moveForm.materialId || !moveForm.quantity || moveForm.quantity <= 0) {
    ElMessage.warning('请选择物资并填写大于 0 的数量')
    return
  }
  if (
    moveForm.moveType === 'OUT' &&
    moveMaterial.value &&
    moveForm.quantity > Number(moveMaterial.value.quantity)
  ) {
    ElMessage.warning(
      `库存不足，当前库存 ${moveMaterial.value.quantity}${moveMaterial.value.unit || ''}`,
    )
    return
  }
  submitting.value = true
  try {
    const moveId = await createStockMove(moveForm)
    emit('update:modelValue', false)
    emit('saved', { moveId, moveType: moveForm.moveType === 'IN' ? 'IN' : 'OUT' })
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
    :title="moveForm.moveType === 'IN' ? '物资入库' : '物资出库'"
    width="520px"
    align-center
    @update:model-value="emit('update:modelValue', $event)"
  >
    <el-form label-position="top">
      <el-form-item label="物资" required>
        <el-select v-model="moveForm.materialId" filterable style="width: 100%">
          <el-option
            v-for="item in materials"
            :key="item.materialId"
            :label="formatMaterialOptionLabel(item)"
            :value="item.materialId"
          />
        </el-select>
        <div v-if="moveMaterial" class="field-hint">
          当前仓库：{{ moveMaterial.warehouseName || '—' }} · 实时库存：{{
            moveMaterial.quantity
          }}{{ moveMaterial.unit || '' }}
        </div>
        <el-alert
          v-if="moveMaterial?.expireState === 'EXPIRED'"
          class="expire-alert"
          title="所选物资已过期，请核实后谨慎使用"
          type="error"
          :closable="false"
          show-icon
        />
      </el-form-item>
      <el-row :gutter="12">
        <el-col :span="12"
          ><el-form-item label="数量" required
            ><el-input-number v-model="moveForm.quantity" :min="0.01" style="width: 100%"
          /></el-form-item>
          <div
            v-if="moveForm.moveType === 'OUT' && moveMaterial"
            class="field-hint"
          >
            出库数量不得超过实时库存 {{ moveMaterial.quantity }}{{ moveMaterial.unit || '' }}
          </div>
        </el-col>
        <el-col :span="12"
          ><el-form-item label="批次号"><el-input v-model="moveForm.batchNo" /></el-form-item>
        </el-col>
      </el-row>
      <el-form-item v-if="moveForm.moveType === 'IN'" label="供应商"
        ><el-input v-model="moveForm.supplier"
      /></el-form-item>
      <el-form-item v-if="moveForm.moveType === 'OUT'" label="关联事件">
        <el-select
          v-model="moveForm.eventId"
          clearable
          filterable
          placeholder="可选，用于按事件汇总处置成本（含近 90 天已闭环事件）"
          style="width: 100%"
        >
          <el-option
            v-for="item in eventOptions"
            :key="item.eventId"
            :label="eventOptionLabel(item, currentOrgId)"
            :value="item.eventId"
          />
        </el-select>
      </el-form-item>
      <el-form-item label="备注"><el-input v-model="moveForm.note" type="textarea" :rows="2" /></el-form-item>
      <p class="muted">免审流程提交后直接更新库存，需审批时通过后自动更新。</p>
    </el-form>
    <template #footer>
      <el-button @click="emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submitMove">提交</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.field-hint {
  margin-top: 6px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.5;
}
.expire-alert {
  margin-top: 6px;
}
</style>
