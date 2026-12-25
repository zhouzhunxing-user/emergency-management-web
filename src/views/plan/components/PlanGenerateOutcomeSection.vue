<script setup lang="ts">
import { formatDateTime } from '@/utils/format'
import type { EventOutcome } from '@/types/event'
import type { PlanEvent } from '@/types/plan'
import AppStatusTag from '@/components/common/AppStatusTag.vue'

defineProps<{
  event: PlanEvent
  outcome?: EventOutcome
  canEditOutcome: boolean
  canClose: boolean
  outcomeSaving: boolean
  submitting: boolean
}>()
const emit = defineEmits<{
  'open-outcome': []
  'confirm-outcome': []
  close: []
}>()
</script>

<template>
  <!-- 处置结果：仅进入推送、处置或闭环阶段（或已登记结果）时展示 -->
  <div class="section">
    <div class="section-head">
      <span>处置结果</span>
      <div class="section-actions">
        <AppStatusTag
          v-if="outcome?.confirmed === 1"
          status="已确认"
          type="success"
        />
        <AppStatusTag v-else-if="outcome" status="草稿待确认" type="warning" />
        <AppStatusTag v-else status="未登记" type="info" />
        <el-button
          v-if="canEditOutcome && event.status !== 'CANCELED'"
          size="small"
          type="primary"
          plain
          @click="emit('open-outcome')"
          >{{ outcome ? '编辑处置结果' : '登记处置结果' }}</el-button
        >
        <el-button
          v-if="
            canEditOutcome &&
            (!canClose || event.status === 'CLOSED') &&
            outcome &&
            outcome.confirmed !== 1 &&
            event.status !== 'CANCELED'
          "
          size="small"
          type="success"
          :loading="outcomeSaving"
          @click="emit('confirm-outcome')"
          >确认处置结果</el-button
        >
        <el-button
          v-if="canClose && (event.status === 'PUSHED' || event.status === 'HANDLING')"
          size="small"
          type="primary"
          :loading="submitting"
          @click="emit('close')"
          >事件闭环</el-button
        >
      </div>
    </div>
    <el-descriptions v-if="outcome" :column="3" border size="small">
      <el-descriptions-item label="上报时间">{{
        formatDateTime(outcome.reportedAt)
      }}</el-descriptions-item>
      <el-descriptions-item label="到场时间">{{
        formatDateTime(outcome.arrivedAt)
      }}</el-descriptions-item>
      <el-descriptions-item label="恢复通行">{{
        formatDateTime(outcome.recoveredAt)
      }}</el-descriptions-item>
      <el-descriptions-item label="处置结束">{{
        formatDateTime(outcome.closedAt)
      }}</el-descriptions-item>
      <el-descriptions-item label="伤亡">
        死亡 {{ outcome.deathCount ?? 0 }} / 受伤 {{ outcome.injuryCount ?? 0 }}
      </el-descriptions-item>
      <el-descriptions-item label="直接损失">
        {{ outcome.directLoss ?? '—' }} 万元
      </el-descriptions-item>
      <el-descriptions-item label="初判原因" :span="2">
        {{ outcome.causeJudged || '—' }}
      </el-descriptions-item>
      <el-descriptions-item label="满意度">{{ outcome.satisfaction ?? '—' }}</el-descriptions-item>
      <el-descriptions-item label="处置摘要" :span="3">
        {{ outcome.disposalSummary || '—' }}
      </el-descriptions-item>
    </el-descriptions>
    <p v-else class="muted">
      可随时登记或闭环后补填到场、恢复、结束时间与伤亡损失，用于应急评估与统计分析，不影响事件闭环。
    </p>
  </div>
</template>

<style scoped>
.section {
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: #fff;
  box-shadow: 0 2px 8px rgb(15 23 42 / 3%);
}
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
  color: var(--ink);
  font-weight: 600;
}
.section-actions {
  display: flex;
  gap: 8px;
}
.muted {
  color: var(--ink-4);
  font-size: 12px;
}
</style>
