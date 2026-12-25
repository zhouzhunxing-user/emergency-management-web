import { nextTick, onBeforeUnmount } from 'vue'
import type { ComputedRef, Ref } from 'vue'
import type { DutyScheduleIssue } from '@/types/dutySchedule'
import type { ScheduleDay, ShiftDefinition, ViewMode } from '@/composables/useScheduleBoard'

export function useScheduleFocus(options: {
  scheduleDays: ComputedRef<ScheduleDay[]>
  displayShiftDefinitions: ComputedRef<ShiftDefinition[]>
  conflictIssues: ComputedRef<DutyScheduleIssue[]>
  cellLeaveCount: (day: ScheduleDay, shiftId: number) => number
  viewMode: Ref<ViewMode>
  selectedDayIndex: Ref<number | undefined>
  flashDayIndex: Ref<number | undefined>
}) {
  let flashTimer: ReturnType<typeof setTimeout> | undefined

  function firstConflictDayIndex() {
    return options.scheduleDays.value.findIndex((day) =>
      options.conflictIssues.value.some((issue) => issue.dutyDate === day.date),
    )
  }

  function firstLeaveAffectedDayIndex() {
    return options.scheduleDays.value.findIndex((day) =>
      options.displayShiftDefinitions.value.some((shift) => options.cellLeaveCount(day, shift.shiftId) > 0),
    )
  }

  /** 定位到首个受影响的日期并短暂高亮：矩阵滚动到日期行，月历滚动到日期格 */
  function focusScheduleDay(dayIndex: number) {
    if (dayIndex < 0) return
    options.selectedDayIndex.value = dayIndex
    options.flashDayIndex.value = dayIndex
    if (flashTimer) clearTimeout(flashTimer)
    flashTimer = setTimeout(() => {
      options.flashDayIndex.value = undefined
      flashTimer = undefined
    }, 1800)
    void nextTick(() => {
      const targetId = options.viewMode.value === 'calendar'
        ? `calendar-day-${dayIndex}`
        : `schedule-day-${dayIndex}`
      globalThis.document.getElementById(targetId)?.scrollIntoView({
        block: 'center',
        behavior: 'smooth',
      })
    })
  }

  function focusConflicts() {
    focusScheduleDay(firstConflictDayIndex())
  }

  function focusLeaveAffected() {
    focusScheduleDay(firstLeaveAffectedDayIndex())
  }

  onBeforeUnmount(() => {
    if (flashTimer) clearTimeout(flashTimer)
  })

  return { focusConflicts, focusLeaveAffected }
}
