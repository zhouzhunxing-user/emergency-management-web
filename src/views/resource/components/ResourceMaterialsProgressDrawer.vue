<script setup lang="ts">
import { ref } from 'vue'
import { ElMessage } from 'element-plus'
import { listTransferLogs, markTransferException } from '@/api/resource'
import AppApprovalPanel from '@/components/common/AppApprovalPanel.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import type { ResourceTransfer, ResourceTransferLog } from '@/types/resource'
import { transferActionLabel } from '@/composables/useResourceMaterialsDisplay'
import { useResourceMaterialsPermissions } from '@/composables/useResourceMaterialsPermissions'

/** 调拨进度抽屉：进度时间线、审批面板与异常登记 */
const props = defineProps<{
  modelValue: boolean
  refresh: (transferId: number) => Promise<ResourceTransfer | undefined>
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
}>()

const { readOnly, canTransferException } = useResourceMaterialsPermissions()
const progressRow = ref<ResourceTransfer>()
const progressLogs = ref<ResourceTransferLog[]>([])
const progressLoading = ref(false)
const exceptionNote = ref('')

async function open(row: ResourceTransfer) {
  progressRow.value = row
  emit('update:modelValue', true)
  exceptionNote.value = row.exceptionNote || ''
  progressLoading.value = true
  try {
    progressLogs.value = await listTransferLogs(row.transferId)
  } catch {
    progressLogs.value = []
  } finally {
    progressLoading.value = false
  }
}

async function onTransferApprovalChanged() {
  const targetId = progressRow.value?.transferId
  if (!targetId) return
  const latest = await props.refresh(targetId)
  if (latest) {
    await open(latest)
  }
}

async function submitException() {
  if (!progressRow.value || !exceptionNote.value.trim()) {
    ElMessage.warning('请填写异常说明')
    return
  }
  const targetId = progressRow.value.transferId
  try {
    await markTransferException(targetId, exceptionNote.value.trim())
    ElMessage.success('异常已登记')
    const latest = await props.refresh(targetId)
    if (latest) {
      await open(latest)
    } else if (progressRow.value) {
      await open(progressRow.value)
    }
  } catch {
    /* request 层提示 */
  }
}

defineExpose({ open })
</script>

<template>
  <el-drawer
    :model-value="modelValue"
    title="调拨进度"
    size="var(--drawer-sm)"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div v-loading="progressLoading">
      <el-timeline v-if="progressLogs.length">
        <el-timeline-item
          v-for="log in progressLogs"
          :key="log.logId"
          :timestamp="log.createTime"
        >
          <b>{{ transferActionLabel(log.action) }}</b>
          <span class="muted"> · {{ log.operator }}</span>
          <div v-if="log.remark" class="muted">{{ log.remark }}</div>
        </el-timeline-item>
      </el-timeline>
      <AppEmptyState v-else compact description="暂无进度记录" />
    </div>
    <div v-if="progressRow" class="approval-block">
      <AppApprovalPanel
        biz-type="STOCK_TRANSFER"
        :biz-id="progressRow.transferId"
        :show-actions="!readOnly"
        @changed="onTransferApprovalChanged"
      />
    </div>
    <el-alert
      v-if="progressRow?.exceptionNote"
      :title="`已登记异常：${progressRow.exceptionNote}`"
      type="warning"
      :closable="false"
    />
    <div v-if="canTransferException && progressRow && ['APPROVED', 'OUTBOUND'].includes(progressRow.status)" class="exception-box">
      <el-input
        v-model="exceptionNote"
        type="textarea"
        :rows="2"
        maxlength="500"
        placeholder="登记调拨异常，如车辆故障、现场无法接收"
      />
      <el-button type="warning" @click="submitException">登记异常</el-button>
    </div>
  </el-drawer>
</template>

<style scoped>
.approval-block {
  margin-top: 12px;
}
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.exception-box {
  display: flex;
  gap: 8px;
  align-items: flex-end;
  margin-top: 16px;
}
</style>
