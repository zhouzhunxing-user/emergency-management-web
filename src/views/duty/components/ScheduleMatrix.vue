<script setup lang="ts">
import { ArrowRight, Lock, MagicStick } from '@element-plus/icons-vue'
import type { DutySchedule, DutyScheduleMeta } from '@/types/dutySchedule'
import {
  useScheduleBoard,
  type ScheduleDay,
  type ShiftDefinition,
  type ViewMode,
} from '@/composables/useScheduleBoard'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'

const props = defineProps<{
  schedule: DutySchedule | null
  days: ScheduleDay[]
  shifts: ShiftDefinition[]
  meta: DutyScheduleMeta
  loading: boolean
  viewMode: ViewMode
  selectedDayIndex: number | undefined
  flashDayIndex: number | undefined
  calendarOffset: number
  readOnly: boolean
  isHistoryMonth: boolean
}>()

const emit = defineEmits<{
  generate: []
  assign: [day: ScheduleDay, shiftId: number]
  'update:selectedDayIndex': [index: number]
}>()

const {
  cellGroupName,
  cellLeaderName,
  cellMemberCount,
  cellLeaveCount,
  cellLeaveNotes,
  isCellPast,
  isCellIssue,
  specialDateTagType,
} = useScheduleBoard(() => props.schedule, () => props.meta)
</script>

<template>
  <AppWorkspaceCard class="matrix-card" :padded="false">
    <!-- 32px 轻图例条：替代原 57px 大标题栏 -->
    <div class="shift-legend-bar">
      <span class="legend-title">{{ viewMode === 'matrix' ? '排班覆盖矩阵' : '月历视图' }}</span>
      <span v-for="shift in shifts" :key="shift.shiftId" class="legend-item">
        <i />
        {{ shift.label }} {{ shift.time }}
      </span>
      <span class="legend-hint">点击班次格可调整当班班组</span>
    </div>

    <div v-loading="loading" class="matrix-content">
      <div v-if="!schedule" class="empty-schedule">
        <AppEmptyState description="当前月份尚未生成排班">
          <el-button
            v-if="!readOnly && !isHistoryMonth"
            v-permission="'emg:duty:schedule:generate'"
            type="primary"
            :icon="MagicStick"
            @click="emit('generate')"
            >生成排班</el-button
          >
        </AppEmptyState>
      </div>

      <div v-else-if="viewMode === 'matrix'" class="matrix-body">
        <table class="coverage-table">
          <thead>
            <tr>
              <th class="date-head">日期</th>
              <th v-for="shift in shifts" :key="shift.shiftId">
                <div class="shift-head">
                  <strong>{{ shift.label }}</strong>
                  <span>{{ shift.time }} · 1 个班组</span>
                </div>
              </th>
              <th class="rest-head">
                <div class="shift-head">
                  <strong>轮休 / 备勤</strong>
                  <span>当日未排班组</span>
                </div>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="day in days"
              :id="`schedule-day-${day.index}`"
              :key="day.date"
              :class="{
                'is-selected': selectedDayIndex === day.index,
                'is-flash': flashDayIndex === day.index,
              }"
            >
              <td class="date-cell">
                <strong>{{ day.date.slice(5) }}</strong>
                <span>{{ day.weekday }}</span>
                <el-tag v-if="day.specialDate" :type="specialDateTagType(day)" size="small" effect="plain">
                  {{ day.specialDate.dateName }}
                </el-tag>
                <el-icon v-if="day.isPast" class="lock-icon" aria-hidden="true"><Lock /></el-icon>
              </td>
              <td
                v-for="shift in shifts"
                :key="shift.shiftId"
                class="coverage-cell"
                :class="{
                  'is-issue': isCellIssue(day, shift.shiftId),
                  'is-selected': selectedDayIndex === day.index,
                  'is-past': isCellPast(day, shift),
                }"
                @click="emit('assign', day, shift.shiftId)"
              >
                <span
                  v-for="groupId in day.cells[shift.shiftId] || []"
                  :key="groupId"
                  class="group-chip"
                >
                  <span class="group-color" />
                  <span class="group-copy">
                    <strong>{{ cellGroupName(day, shift.shiftId, groupId) }}</strong>
                    <small
                      >组长 {{ cellLeaderName(day, shift.shiftId, groupId) }} ·
                      {{ cellMemberCount(day, shift.shiftId, groupId) }} 人</small
                    >
                  </span>
                </span>
                <span v-if="!(day.cells[shift.shiftId] || []).length" class="missing-chip">
                  未安排班组
                </span>
                <el-tooltip
                  v-if="cellLeaveCount(day, shift.shiftId)"
                  :content="cellLeaveNotes(day, shift.shiftId).join('；')"
                  placement="top"
                >
                  <span class="leave-badge">请假 {{ cellLeaveCount(day, shift.shiftId) }} 人</span>
                </el-tooltip>
                <el-icon v-if="isCellPast(day, shift)" class="cell-lock" aria-hidden="true"><Lock /></el-icon>
                <ArrowRight v-else class="cell-arrow" aria-hidden="true" />
              </td>
              <td class="rest-cell">
                <span v-if="day.restGroups.length" class="rest-chip">
                  轮休：{{ day.restGroups.map((group) => group.groupName).join('、') }}
                </span>
                <span v-else class="rest-chip is-empty">全部班组在岗</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-else class="calendar-body">
        <div class="calendar-weekdays">
          <span v-for="weekday in ['一', '二', '三', '四', '五', '六', '日']" :key="weekday">
            {{ weekday }}
          </span>
        </div>
        <div class="calendar-grid">
          <div v-for="blank in calendarOffset" :key="`blank-${blank}`" class="calendar-blank" />
          <button
            v-for="day in days"
            :id="`calendar-day-${day.index}`"
            :key="day.date"
            type="button"
            class="calendar-day"
            :class="{
              'is-selected': selectedDayIndex === day.index,
              'is-flash': flashDayIndex === day.index,
            }"
            @click="emit('update:selectedDayIndex', day.index)"
          >
            <span class="calendar-date">
              <strong>{{ day.monthDay }}</strong>
              <small>{{ day.weekday }}</small>
              <el-tag v-if="day.specialDate" :type="specialDateTagType(day)" size="small" effect="plain">
                {{ day.specialDate.dateName }}
              </el-tag>
              <el-icon v-if="day.isPast" class="lock-icon" aria-hidden="true"><Lock /></el-icon>
            </span>
            <span
              v-for="shift in shifts"
              :key="shift.shiftId"
              class="calendar-shift"
              :class="{ 'is-issue': isCellIssue(day, shift.shiftId), 'is-past': isCellPast(day, shift) }"
              @click.stop="emit('assign', day, shift.shiftId)"
            >
              <i />
              <span>{{ shift.label }}</span>
              <em>
                {{ (day.cells[shift.shiftId] || []).map((groupId) => cellGroupName(day, shift.shiftId, groupId)).join('、') || '未安排' }}
              </em>
              <b v-if="cellLeaveCount(day, shift.shiftId)" class="calendar-leave">请假 {{ cellLeaveCount(day, shift.shiftId) }} 人</b>
            </span>
            <span v-if="day.restGroups.length" class="calendar-rest">
              轮休：{{ day.restGroups.map((group) => group.groupName).join('、') }}
            </span>
          </button>
        </div>
      </div>
    </div>

    <template #footer>
      <span class="matrix-footer-note">
        应排 {{ schedule?.requiredSlots || 0 }} 个岗位，已排
        {{ schedule?.assignedSlots || 0 }} 个
      </span>
      <span class="matrix-footer-note">班次来自业务配置；班组和组长来自当前机构</span>
    </template>
  </AppWorkspaceCard>
</template>

<style scoped>
/* 32px 轻图例条：替代原 57px 大标题栏 */
.shift-legend-bar {
  display: flex;
  flex: 0 0 auto;
  height: 32px;
  align-items: center;
  gap: 12px;
  padding: 0 12px;
  overflow: hidden;
  border-bottom: 1px solid var(--line-2);
  background: var(--panel);
}

.legend-title {
  flex: 0 0 auto;
  color: var(--ink-2);
  font-size: 12.5px;
  font-weight: 600;
}

.shift-legend-bar .legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--ink-3);
  font-size: 12px;
  white-space: nowrap;
}

.shift-legend-bar .legend-item i {
  display: block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--brand);
}

.legend-hint {
  margin-left: auto;
  overflow: hidden;
  color: var(--ink-4);
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.matrix-content {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.empty-schedule {
  display: grid;
  height: 100%;
  place-items: center;
}

.matrix-body {
  height: 100%;
  overflow: auto;
}

.coverage-table {
  width: 100%;
  min-width: 760px;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 13px;
}

.coverage-table thead th {
  position: sticky;
  top: 0;
  z-index: 2;
  padding: 7px 12px;
  border-bottom: 1px solid var(--line-2);
  background: var(--thead);
  color: var(--ink-3);
  font-size: 12px;
  font-weight: 600;
  text-align: left;
}

.date-head {
  width: 108px;
}

.shift-head {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.shift-head span {
  color: var(--ink-4);
  font-size: 11px;
  font-weight: 400;
}

.coverage-table tbody tr.is-selected td {
  background: var(--primary-soft);
}

.coverage-table tbody tr.is-flash td {
  animation: schedule-row-flash 1.8s ease;
}

.calendar-day.is-flash {
  animation: schedule-row-flash 1.8s ease;
}

@keyframes schedule-row-flash {
  0%,
  35% {
    background-color: var(--warning-bg);
  }

  100% {
    background-color: var(--primary-soft);
  }
}

.date-cell {
  width: 108px;
  padding: 7px 12px;
  border-bottom: 1px solid var(--line-2);
  color: var(--ink-2);
  vertical-align: middle;
}

.date-cell strong {
  display: block;
  font-size: 13px;
  font-weight: 600;
}

.date-cell span {
  color: var(--ink-4);
  font-size: 11px;
}

.coverage-cell {
  position: relative;
  min-width: 210px;
  padding: 7px 12px;
  border-bottom: 1px solid var(--line-2);
  cursor: pointer;
  vertical-align: middle;
}

.coverage-cell:hover {
  background: var(--hover);
}

.coverage-cell.is-issue {
  background: var(--danger-bg);
}

.coverage-cell.is-issue:hover {
  background: var(--danger-bg);
}

.rest-cell {
  min-width: 150px;
  padding: 7px 12px;
  border-bottom: 1px solid var(--line-2);
  background: var(--panel);
  color: var(--ink-3);
  font-size: 12px;
  vertical-align: middle;
}

.rest-chip {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--neutral-bg);
  color: var(--ink-2);
  font-size: 11px;
}

.rest-chip.is-empty {
  background: transparent;
  color: var(--ink-3);
}

.calendar-rest {
  margin-top: 2px;
  color: var(--ink-3);
  font-size: 10px;
}

.group-chip {
  display: flex;
  align-items: center;
  gap: 8px;
}

.group-color {
  display: block;
  width: 6px;
  height: 22px;
  flex: 0 0 auto;
  border-radius: 4px;
  background: var(--brand);
}

.group-copy {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
}

.group-copy strong {
  color: var(--ink-2);
  font-size: 12px;
  font-weight: 600;
}

.group-copy small {
  overflow: hidden;
  color: var(--ink-4);
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.missing-chip {
  display: inline-flex;
  padding: 2px 8px;
  border: 1px dashed var(--warning);
  border-radius: var(--r-sm);
  background: var(--warning-bg);
  color: var(--warning);
  font-size: 11px;
}

.cell-arrow {
  position: absolute;
  top: 50%;
  right: 10px;
  width: 12px;
  color: var(--ink-5);
  opacity: 0;
  transform: translateY(-50%);
}

.coverage-cell:hover .cell-arrow {
  opacity: 1;
}

.calendar-body {
  height: 100%;
  overflow: auto;
  padding: 12px 16px 16px;
}

.calendar-weekdays,
.calendar-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
}

.calendar-weekdays {
  margin-bottom: 6px;
  color: var(--ink-4);
  font-size: 11px;
  text-align: center;
}

.calendar-day {
  display: flex;
  min-height: 92px;
  flex-direction: column;
  gap: 4px;
  padding: 8px;
  border: 1px solid var(--line-2);
  border-radius: 7px;
  background: #fff;
  text-align: left;
  cursor: pointer;
}

.calendar-day:hover,
.calendar-day.is-selected {
  border-color: var(--primary-line);
  background: var(--primary-soft);
}

.calendar-date {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

.calendar-date strong {
  color: var(--ink-2);
  font-size: 13px;
}

.calendar-date small {
  color: var(--ink-4);
  font-size: 10px;
}

.calendar-shift {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 4px;
  padding: 2px 4px;
  border-radius: 4px;
  color: var(--ink-3);
  font-size: 10px;
}

.calendar-shift.is-issue {
  background: var(--danger-bg);
  color: var(--danger);
}

.calendar-shift i {
  width: 5px;
  height: 5px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: var(--brand);
}

.calendar-shift span {
  flex: 0 0 auto;
}

.calendar-shift em {
  overflow: hidden;
  font-style: normal;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.matrix-footer-note {
  color: var(--text-secondary);
  font-size: 12px;
}

.lock-icon,
.cell-lock {
  color: var(--text-secondary);
}

.coverage-cell.is-past,
.calendar-shift.is-past {
  background: var(--bg);
  cursor: not-allowed;
}

.leave-badge,
.calendar-leave {
  display: inline-block;
  margin-top: 4px;
  padding: 1px 6px;
  border-radius: 8px;
  background: var(--warning-bg);
  color: var(--warning-ink);
  font-size: 11px;
  font-style: normal;
  font-weight: 500;
}

.calendar-leave {
  display: block;
  width: fit-content;
}

@media (max-width: 700px) {
  .legend-hint {
    display: none;
  }
}
</style>
