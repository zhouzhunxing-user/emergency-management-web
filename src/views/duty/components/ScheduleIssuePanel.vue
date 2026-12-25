<script setup lang="ts">
import { Refresh, Warning } from '@element-plus/icons-vue'
import type { DutySchedule, DutyScheduleIssue } from '@/types/dutySchedule'
import { useAuthStore } from '@/stores/auth'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'

const props = defineProps<{
  schedule: DutySchedule | null
  issues: DutyScheduleIssue[]
  blockerCount: number
  warningCount: number
  published: boolean
  checking: boolean
  loading: boolean
  publishing: boolean
  todayText: string
}>()

const emit = defineEmits<{
  'toggle-check': []
  jump: [issue: DutyScheduleIssue]
  refresh: []
}>()

const authStore = useAuthStore()

function canOpenIssue(issue: DutyScheduleIssue) {
  if (issue.code === 'INVALID_SHIFT') return authStore.hasPermission('emg:config:view')
  if (!issue.dutyDate || issue.shiftId === null) return false
  if (issue.dutyDate < props.todayText) return false
  return !authStore.readOnly && authStore.hasPermission('emg:duty:schedule:edit')
}

function issueActionLabel(issue: DutyScheduleIssue) {
  if (issue.code === 'INVALID_SHIFT') return '去配置'
  if (issue.code === 'LEADER_ON_LEAVE') return '换组'
  return '调整'
}
</script>

<template>
  <aside class="issue-card">
    <AppWorkspaceCard :padded="false">
      <div class="issue-head">
        <div>
          <strong>{{ published ? '运行预警' : '发布前检查' }}</strong>
          <span>{{
            published
              ? '以下为今日及后续值守风险，可点击直接临时调班'
              : '覆盖班次、班组、人员和已批准请假'
          }}</span>
        </div>
        <el-tag
          v-if="schedule"
          :type="published
            ? (blockerCount ? 'danger' : 'warning')
            : (blockerCount ? 'danger' : warningCount ? 'warning' : 'success')"
          effect="plain"
        >
          {{
            published
              ? (blockerCount ? `${blockerCount} 个高危` : `${warningCount} 条提醒`)
              : (blockerCount ? `${blockerCount} 个阻塞` : warningCount ? `可发布 · ${warningCount} 条提醒` : '可发布')
          }}
        </el-tag>
        <el-button
          v-if="published || (!blockerCount && !warningCount)"
          link
          type="primary"
          class="issue-collapse"
          @click="emit('toggle-check')"
          >收起</el-button
        >
      </div>
      <div class="issue-body">
        <AppEmptyState
          v-if="!schedule"
          description="尚未生成排班：先选择月份和班组生成草稿"
        />
        <AppEmptyState v-else-if="issues.length === 0" description="检查通过，可以发布本月排班" />
        <template v-if="schedule && issues.length">
          <component
            :is="canOpenIssue(issue) ? 'button' : 'div'"
            v-for="issue in issues"
            :key="`${issue.code}-${issue.dutyDate}-${issue.shiftId}-${issue.relatedDutyDate}-${issue.relatedShiftId}-${issue.title}-${issue.detail}`"
            type="button"
            class="issue-item"
            :class="issue.level === 'BLOCKER' ? 'blocker' : 'warning'"
            @click="emit('jump', issue)"
          >
            <span class="issue-icon"
              ><el-icon aria-hidden="true"><Warning /></el-icon
            ></span>
            <span class="issue-copy">
              <strong>{{ issue.title }}</strong>
              <small>{{ issue.detail }}</small>
            </span>
            <span v-if="canOpenIssue(issue)" class="issue-action">
              {{ issueActionLabel(issue) }}
            </span>
          </component>
        </template>
      </div>
      <template #footer>
        <span class="issue-footer-note">{{
          published
            ? '今日及后续风险可点击直接临时调班；历史日期已锁定'
            : '发布前系统将自动再次核验'
        }}</span>
        <el-button
          v-if="schedule && !published"
          link
          type="primary"
          :icon="Refresh"
          :loading="checking"
          :disabled="publishing || loading"
          @click="emit('refresh')"
        >
          重新检查
        </el-button>
      </template>
    </AppWorkspaceCard>
  </aside>
</template>

<style scoped>
.issue-card {
  display: flex;
  flex: 0 0 280px;
  min-height: 0;
}

.issue-head {
  display: flex;
  flex: 0 0 auto;
  min-height: 44px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-bottom: 1px solid var(--border-color);
  background: var(--panel);
}

.issue-head > div {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.issue-head strong {
  color: var(--ink-2);
  font-size: 13px;
  font-weight: 600;
}

.issue-collapse {
  margin-left: 4px;
  font-size: 12px;
}

.issue-head span {
  color: var(--text-secondary);
  font-size: 11px;
}

.issue-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 10px;
}

.issue-item {
  display: flex;
  width: 100%;
  align-items: flex-start;
  gap: 9px;
  padding: 10px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.issue-item:hover {
  background: var(--hover);
}

.issue-icon {
  display: grid;
  width: 24px;
  height: 24px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 50%;
}

.issue-item.blocker .issue-icon {
  background: var(--danger-bg);
  color: var(--danger);
}

.issue-item.warning .issue-icon {
  background: var(--warning-bg);
  color: var(--warning);
}

.issue-copy {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 3px;
}

.issue-copy strong {
  color: var(--ink-2);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
}

.issue-copy small {
  color: var(--ink-4);
  font-size: 11px;
  line-height: 1.4;
}

.issue-action {
  flex: 0 0 auto;
  color: var(--brand);
  font-size: 11px;
}

.issue-footer-note {
  color: var(--ink-4);
  font-size: 11px;
}

@media (max-width: 900px) {
  .issue-card {
    min-height: 300px;
  }
}
</style>
