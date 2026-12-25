<script setup lang="ts">
import { CircleCheck, Refresh, Warning } from '@element-plus/icons-vue'
import type { ViewMode } from '@/composables/useScheduleBoard'

defineProps<{
  hasSchedule: boolean
  published: boolean
  missingCount: number
  conflictCount: number
  leaveAffectedCellCount: number
  nextMonthNotice: boolean
  showCheckToggle: boolean
  checkToggleType: 'success' | 'warning' | 'danger'
  checkToggleText: string
  checkHealthy: boolean
  disabled: boolean
  loading: boolean
}>()

const emit = defineEmits<{
  change: []
  'focus-conflicts': []
  'focus-leave-affected': []
  'switch-next-month': []
  'toggle-check': []
  refresh: []
}>()

const activeMonth = defineModel<string>('activeMonth', { required: true })
const viewMode = defineModel<ViewMode>('viewMode', { required: true })
</script>

<template>
  <div class="schedule-workbar">
    <el-date-picker
      v-model="activeMonth"
      type="month"
      format="YYYY年MM月"
      value-format="YYYY-MM"
      :clearable="false"
      :disabled="disabled"
      class="workbar-month"
      @change="emit('change')"
    />
    <el-tag :type="published ? 'success' : 'info'" effect="light" class="workbar-status">
      {{ hasSchedule ? (published ? '已发布' : '编制中') : '未生成' }}
    </el-tag>
    <div class="workbar-metrics">
      <template v-if="!published">
        <span v-if="missingCount > 0" class="workbar-metric">
          <em>未排班次</em>
          <strong class="danger">{{ missingCount }}</strong>
        </span>
        <span v-if="conflictCount > 0" class="workbar-metric">
          <em>人员冲突</em>
          <strong class="danger">{{ conflictCount }}</strong>
        </span>
      </template>
      <template v-else>
        <el-tag
          v-if="conflictCount > 0"
          type="danger"
          effect="light"
          class="workbar-badge"
          role="button"
          tabindex="0"
          @click="emit('focus-conflicts')"
          @keydown.enter.prevent="emit('focus-conflicts')"
          @keydown.space.prevent="emit('focus-conflicts')"
        >
          人员冲突 {{ conflictCount }}
        </el-tag>
        <el-tag
          v-if="leaveAffectedCellCount > 0"
          type="warning"
          effect="light"
          class="workbar-badge"
          role="button"
          tabindex="0"
          @click="emit('focus-leave-affected')"
          @keydown.enter.prevent="emit('focus-leave-affected')"
          @keydown.space.prevent="emit('focus-leave-affected')"
        >
          请假影响 {{ leaveAffectedCellCount }} 班
        </el-tag>
      </template>
    </div>
    <el-button
      v-if="nextMonthNotice"
      link
      type="primary"
      size="small"
      class="workbar-next"
      @click="emit('switch-next-month')"
    >
      下月排班未生成 · 切换到下月
    </el-button>
    <div class="workbar-right">
      <el-button
        v-if="showCheckToggle"
        size="small"
        plain
        :type="checkToggleType"
        class="check-toggle-btn"
        @click="emit('toggle-check')"
      >
        <el-icon aria-hidden="true">
          <CircleCheck v-if="!published && checkHealthy" />
          <Warning v-else />
        </el-icon>
        {{ checkToggleText }}
      </el-button>
      <el-button
        :icon="Refresh"
        :loading="loading"
        circle
        text
        title="刷新"
        aria-label="刷新"
        @click="emit('refresh')"
      />
      <el-radio-group v-model="viewMode" size="small">
        <el-radio-button value="matrix">编制矩阵</el-radio-button>
        <el-radio-button value="calendar">月历视图</el-radio-button>
      </el-radio-group>
    </div>
  </div>
</template>

<style scoped>
.schedule-workbar {
  display: flex;
  flex: 0 0 auto;
  height: 44px;
  align-items: center;
  gap: 10px;
  padding: 0 12px;
  overflow: hidden;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow);
}

.workbar-month {
  width: 132px;
  flex: 0 0 auto;
}

.workbar-status {
  flex: 0 0 auto;
}

.workbar-metrics {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: center;
  gap: 0;
  overflow: hidden;
}

.workbar-metric {
  display: inline-flex;
  height: 24px;
  align-items: baseline;
  gap: 5px;
  padding: 0 12px;
  border-left: 1px solid var(--line-2);
  white-space: nowrap;
}

.workbar-metric em {
  color: var(--ink-3);
  font-size: 12px;
  font-style: normal;
}

.workbar-metric strong {
  color: var(--ink);
  font-family: var(--num-font);
  font-size: 16px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.workbar-metric strong.danger {
  color: var(--danger);
}

.workbar-badge {
  cursor: pointer;
  user-select: none;
}

.workbar-badge + .workbar-badge {
  margin-left: 6px;
}

.workbar-badge:hover,
.workbar-badge:focus-visible {
  filter: brightness(0.97);
}

.workbar-next {
  flex: 0 0 auto;
  padding: 0 4px;
  font-size: 12px;
}

.workbar-right {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.check-toggle-btn {
  font-weight: 500;
}

@media (max-width: 900px) {
  .schedule-workbar {
    height: auto;
    flex-wrap: wrap;
    padding: 8px 12px;
  }
}
</style>
