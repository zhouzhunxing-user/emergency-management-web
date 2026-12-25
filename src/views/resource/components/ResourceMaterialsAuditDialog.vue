<script setup lang="ts">
import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { auditStockCheck, auditStockMove } from '@/api/resource'
import AppApprovalPanel from '@/components/common/AppApprovalPanel.vue'
import type { ResourceStockCheck, ResourceStockMove } from '@/types/resource'
import { useResourceMaterialsRowLock } from '@/composables/useResourceMaterialsRowLock'

/** 统一审批弹窗：出入库待审批与盘点差异共用「通过 / 驳回 + 意见」 */
const props = defineProps<{
  modelValue: boolean
  kind: 'move' | 'check'
  moveTarget?: ResourceStockMove
  checkTarget?: ResourceStockCheck
  materialName: (id: number | null | undefined) => string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: [payload: { kind: 'move' | 'check'; approved: boolean; targetId: number }]
}>()

const { isBusy, withRowLock } = useResourceMaterialsRowLock()
const auditMode = ref<'PASS' | 'REJECT'>('PASS')
const auditRemark = ref('')

watch(
  () => props.modelValue,
  (visible) => {
    if (visible) {
      auditMode.value = 'PASS'
      auditRemark.value = ''
    }
  },
)

async function submitAudit() {
  const approved = auditMode.value === 'PASS'
  const remark = auditRemark.value.trim()
  if (!approved && !remark) {
    ElMessage.warning('请填写驳回原因')
    return
  }
  if (props.kind === 'move') {
    const row = props.moveTarget
    if (!row) return
    const key = `move:${row.moveId}`
    if (isBusy(key)) return
    await withRowLock(key, async () => {
      try {
        await auditStockMove(row.moveId, { approved, remark })
        emit('update:modelValue', false)
        emit('saved', { kind: 'move', approved, targetId: row.moveId })
      } catch {
        /* request 层提示 */
      }
    })
    return
  }
  const row = props.checkTarget
  if (!row) return
  const key = `check:${row.checkId}`
  if (isBusy(key)) return
  await withRowLock(key, async () => {
    try {
      await auditStockCheck(row.checkId, { approved, remark })
      emit('update:modelValue', false)
      emit('saved', { kind: 'check', approved, targetId: row.checkId })
    } catch {
      /* request 层提示 */
    }
  })
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    :title="kind === 'move' ? '出入库审批' : '盘点差异审批'"
    width="480px"
    align-center
    :close-on-click-modal="false"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <p class="audit-target">
      <template v-if="kind === 'move' && moveTarget">
        {{ moveTarget.moveNo }} · {{ moveTarget.materialName || materialName(moveTarget.materialId) }}
        {{ moveTarget.quantity }}{{ moveTarget.unit || '' }}
      </template>
      <template v-else-if="kind === 'check' && checkTarget">
        {{ checkTarget.checkNo }} · {{ checkTarget.warehouseName }} · 差异
        {{ checkTarget.diffCount }} 项
      </template>
    </p>
    <el-form label-position="top">
      <el-form-item label="审批结果">
        <el-radio-group v-model="auditMode">
          <el-radio-button value="PASS">{{
            kind === 'move' ? '验收通过' : '调整通过'
          }}</el-radio-button>
          <el-radio-button value="REJECT">驳回</el-radio-button>
        </el-radio-group>
      </el-form-item>
      <el-form-item label="审批意见" :required="auditMode === 'REJECT'">
        <el-input
          v-model="auditRemark"
          type="textarea"
          :rows="3"
          maxlength="500"
          show-word-limit
          :placeholder="
            auditMode === 'REJECT'
              ? '请填写驳回原因'
              : kind === 'move'
                ? '如：数量与单据一致，验收通过'
                : '如：差异属实，同意按实盘调整'
          "
        />
      </el-form-item>
    </el-form>
    <div class="approval-block">
      <AppApprovalPanel
        v-if="kind === 'move' && moveTarget"
        biz-type="STOCK_MOVE"
        :biz-id="moveTarget.moveId"
        :show-actions="false"
      />
      <AppApprovalPanel
        v-else-if="kind === 'check' && checkTarget"
        biz-type="STOCK_CHECK"
        :biz-id="checkTarget.checkId"
        :show-actions="false"
      />
    </div>
    <template #footer>
      <el-button @click="emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" @click="submitAudit">{{
        auditMode === 'PASS' ? '确认通过' : '确认驳回'
      }}</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.audit-target {
  margin: 0 0 12px;
  color: var(--ink-3);
  font-size: 13px;
}
.approval-block {
  margin-top: 12px;
}
</style>
