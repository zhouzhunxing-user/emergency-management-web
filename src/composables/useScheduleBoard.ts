import { computed, toValue } from 'vue'
import type { MaybeRefOrGetter } from 'vue'
import type {
  DutyGroup,
  DutySchedule,
  DutyScheduleCell,
  DutyScheduleLog,
  DutyScheduleMeta,
  DutySpecialDate,
} from '@/types/dutySchedule'

export type ViewMode = 'matrix' | 'calendar'
export type ScheduleTab = 'month' | 'ledger' | 'my'
export type GenerateDirection = 'FORWARD' | 'BACKWARD'
export type ScheduleTemplateKey =
  | 'FOUR_THREE'
  | 'THREE_TWO'
  | 'FOUR_TWO'
  | 'THREE_THREE'
  | 'FIXED'
  | 'CUSTOM'

export interface ScheduleTemplateSpec {
  key: ScheduleTemplateKey
  label: string
  desc: string
  shifts: number
  groups: number
  days: number
  direction: GenerateDirection
  hint?: string
}

export interface ShiftDefinition {
  shiftId: number
  label: string
  time: string
}

export interface ScheduleDay {
  index: number
  date: string
  monthDay: number
  weekday: string
  cells: Record<number, number[]>
  /** 当天未排入任何班次的启用班组，即轮休/备勤 */
  restGroups: DutyGroup[]
  /** 当天特殊日期配置 */
  specialDate?: DutySpecialDate
  /** 是否已过去（历史锁定） */
  isPast: boolean
}

export const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

export const SCHEDULE_TEMPLATES: ScheduleTemplateSpec[] = [
  {
    key: 'FOUR_THREE',
    label: '四班三倒（推荐）',
    desc: '3个班次 × 4个班组，每班连值2天、每轮休2天',
    shifts: 3,
    groups: 4,
    days: 2,
    direction: 'FORWARD',
  },
  {
    key: 'THREE_TWO',
    label: '三班两倒',
    desc: '2个班次 × 3个班组，白→夜→休，每天轮换',
    shifts: 2,
    groups: 3,
    days: 1,
    direction: 'FORWARD',
  },
  {
    key: 'FOUR_TWO',
    label: '四班两倒',
    desc: '2个班次 × 4个班组，白→夜→休→休，每天轮换',
    shifts: 2,
    groups: 4,
    days: 1,
    direction: 'FORWARD',
  },
  {
    key: 'THREE_THREE',
    label: '三班三倒',
    desc: '3个班次 × 3个班组，每7天逆轮换班',
    shifts: 3,
    groups: 3,
    days: 7,
    direction: 'BACKWARD',
    hint: '无轮休组，换班日存在 8 小时短休，建议配置 4 个班组采用四班三倒',
  },
  {
    key: 'FIXED',
    label: '固定班组',
    desc: '班组整月固定值守同一班次',
    shifts: 0,
    groups: 0,
    days: 0,
    direction: 'FORWARD',
  },
]

export const DEFAULT_LOG_REASONS: Record<string, string> = {
  GENERATE: '生成月度排班草稿',
  PUBLISH: '发布月度排班',
  WITHDRAW: '撤回月度排班',
}

export function logActionLabel(action: string) {
  return ({ GENERATE: '生成', PUBLISH: '发布', WITHDRAW: '撤回', ADJUST: '临时调班' } as Record<string, string>)[action] || action
}

export function logActionTagType(action: string): 'info' | 'success' | 'warning' | 'primary' {
  return ({ GENERATE: 'info', PUBLISH: 'success', WITHDRAW: 'warning', ADJUST: 'primary' } as const)[action] || 'info'
}

export function isDefaultLogReason(log: DutyScheduleLog) {
  return DEFAULT_LOG_REASONS[log.action] === log.reason
}

/** 北京时间当前日期与时刻，避免浏览器时区偏差导致班次锁定判断错位 */
export function beijingNow() {
  const text = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date())
  return { date: text.slice(0, 10), time: text.slice(11, 19) }
}

export function currentMonth() {
  return beijingNow().date.slice(0, 7)
}

export function nextMonth() {
  const [year, month] = currentMonth().split('-').map(Number)
  const date = new Date(year, month, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function formatMonth(month: string) {
  const [year, monthNumber] = month.split('-')
  return `${year}年${Number(monthNumber)}月`
}

export function firstWeekdayOffset(month: string) {
  const [year, monthNumber] = month.split('-').map(Number)
  const first = new Date(year, monthNumber - 1, 1)
  return (first.getDay() + 6) % 7
}

/**
 * 值班排班页共享的班次/班组/矩阵辅助函数。
 * 父页面与各子组件各自传入响应式来源，保持同一套展示与锁定判断。
 */
export function useScheduleBoard(
  schedule: MaybeRefOrGetter<DutySchedule | null>,
  meta: MaybeRefOrGetter<DutyScheduleMeta>,
  todayText: MaybeRefOrGetter<string> = '',
) {
  const allShiftDefinitions = computed<ShiftDefinition[]>(() =>
    toValue(meta).shifts.map((shift) => ({
      shiftId: shift.shiftId,
      label: shift.shiftName,
      time: `${shift.startTime.slice(0, 5)} - ${shift.endTime.slice(0, 5)}`,
    })),
  )

  const displayShiftDefinitions = computed<ShiftDefinition[]>(() => {
    const currentSchedule = toValue(schedule)
    // 优先用排班自带快照：停用备勤后历史已发布排班仍按快照渲染，不丢列
    const snapshot = currentSchedule?.shifts
    if (snapshot?.length) {
      return snapshot.map((shift) => ({
        shiftId: shift.shiftId,
        label: shift.shiftName,
        time: `${shift.startTime.slice(0, 5)} - ${shift.endTime.slice(0, 5)}`,
      }))
    }
    const ids = currentSchedule?.shiftIds
    if (!ids?.length) return allShiftDefinitions.value
    return ids
      .map((id) => allShiftDefinitions.value.find((shift) => shift.shiftId === id))
      .filter((shift): shift is ShiftDefinition => Boolean(shift))
  })

  const groupMap = computed(() => new Map(toValue(meta).groups.map((group) => [group.groupId, group])))
  const memberOptions = computed(() => {
    const rows = new Map<number, string>()
    toValue(meta).groups.forEach((group) => {
      group.memberIds.forEach((id, index) => rows.set(id, group.memberNames[index] || `人员 ${id}`))
      if (group.leaderId) rows.set(group.leaderId, group.leaderName || `人员 ${group.leaderId}`)
    })
    return [...rows.entries()].map(([userId, nickName]) => ({ userId, nickName }))
  })
  const assignedGroupNames = computed(() => new Map<number, string | null>(
    (toValue(schedule)?.cells ?? []).map((cell): [number, string | null] => [cell.groupId, cell.groupName]),
  ))
  const blockerIssues = computed(
    () => toValue(schedule)?.issues.filter((issue) => issue.level === 'BLOCKER') || [],
  )
  const warningIssues = computed(
    () => toValue(schedule)?.issues.filter((issue) => issue.level === 'WARNING') || [],
  )

  function scheduleCell(day: ScheduleDay, shiftId: number): DutyScheduleCell | undefined {
    return toValue(schedule)?.cells.find((cell) => cell.dutyDate === day.date && cell.shiftId === shiftId)
  }

  function groupName(groupId: number) {
    return groupMap.value.get(groupId)?.groupName || assignedGroupNames.value.get(groupId) || '未知班组'
  }

  function groupLeader(groupId: number) {
    return groupMap.value.get(groupId)?.leaderName || '未设置'
  }

  function groupMemberCount(groupId: number) {
    return groupMap.value.get(groupId)?.memberNames.length || 0
  }

  function cellGroupName(day: ScheduleDay, shiftId: number, groupId: number) {
    return scheduleCell(day, shiftId)?.groupName || groupName(groupId)
  }

  function cellLeaderName(day: ScheduleDay, shiftId: number, groupId: number) {
    return scheduleCell(day, shiftId)?.leaderName || groupLeader(groupId)
  }

  function cellMemberCount(day: ScheduleDay, shiftId: number, groupId: number) {
    return scheduleCell(day, shiftId)?.memberCount ?? groupMemberCount(groupId)
  }

  function cellLeaveCount(day: ScheduleDay, shiftId: number) {
    return scheduleCell(day, shiftId)?.leaveCount || 0
  }

  function cellLeaveNotes(day: ScheduleDay, shiftId: number) {
    return scheduleCell(day, shiftId)?.leaveNotes || []
  }

  function shiftLabel(shiftId: number | null) {
    return allShiftDefinitions.value.find((shift) => shift.shiftId === shiftId)?.label || '班次'
  }

  function groupShiftLabel(day: ScheduleDay, groupId: number) {
    return Object.entries(day.cells)
      .filter(([, groupIds]) => groupIds.includes(groupId))
      .map(([shiftId]) => shiftLabel(Number(shiftId)))
      .join(' / ')
  }

  function groupInOtherShift(day: ScheduleDay, groupId: number, currentShiftId: number) {
    return Object.entries(day.cells).some(
      ([shiftId, groupIds]) => Number(shiftId) !== currentShiftId && groupIds.includes(groupId),
    )
  }

  /** 历史日期或今日已结束班次锁定不可点击；跨夜班 endTime <= startTime 当日未结束 */
  function isCellPast(day: ScheduleDay, shift: ShiftDefinition | number) {
    const shiftDef = typeof shift === 'number'
      ? displayShiftDefinitions.value.find((item) => item.shiftId === shift)
      : shift
    const now = beijingNow()
    if (day.date < now.date) return true
    if (day.date > now.date) return false
    if (!shiftDef) return false
    const raw = toValue(schedule)?.shifts?.find((item) => item.shiftId === shiftDef.shiftId)
    let start = raw?.startTime?.slice(0, 5) || ''
    let end = raw?.endTime?.slice(0, 5) || ''
    if (!start || !end) {
      const [startPart, endPart] = shiftDef.time.split(' - ')
      start = startPart?.trim() || ''
      end = endPart?.trim() || ''
    }
    if (!start || !end) return false
    // 跨夜班结束在次日，当日尚未结束
    if (end <= start) return false
    return now.time.slice(0, 5) >= end
  }

  function isCellIssue(day: ScheduleDay, shiftId: number) {
    return blockerIssues.value.some(
      (issue) => (issue.dutyDate === day.date && issue.shiftId === shiftId)
        || (issue.relatedDutyDate === day.date && issue.relatedShiftId === shiftId),
    )
  }

  function specialDateTagType(day: ScheduleDay): 'warning' | 'primary' {
    return day.specialDate?.dateType === 'REST' ? 'warning' : 'primary'
  }

  function buildScheduleDays(month: string): ScheduleDay[] {
    const [year, monthNumber] = month.split('-').map(Number)
    const totalDays = new Date(year, monthNumber, 0).getDate()
    const currentSchedule = toValue(schedule)
    const cellMap = new Map<string, DutyScheduleCell>()
    currentSchedule?.cells.forEach((cell) => {
      cellMap.set(`${cell.dutyDate}:${cell.shiftId}`, cell)
    })
    const specialMap = new Map<string, DutySpecialDate>(
      (currentSchedule?.specialDates || []).map((item): [string, DutySpecialDate] => [item.specialDate, item]),
    )
    const today = toValue(todayText)
    return Array.from({ length: totalDays }, (_, index) => {
      const date = new Date(year, monthNumber - 1, index + 1)
      const dateText = `${month}-${String(index + 1).padStart(2, '0')}`
      const cells: Record<number, number[]> = {}
      displayShiftDefinitions.value.forEach((shift) => {
        const cell = cellMap.get(`${dateText}:${shift.shiftId}`)
        cells[shift.shiftId] = cell ? [cell.groupId] : []
      })
      const assignedGroups = new Set(Object.values(cells).flat())
      const restGroups = toValue(meta).groups.filter(
        (group) => group.status !== 0 && !assignedGroups.has(group.groupId),
      )
      return {
        index,
        date: dateText,
        monthDay: index + 1,
        weekday: weekdays[date.getDay()],
        cells,
        restGroups,
        specialDate: specialMap.get(dateText),
        isPast: dateText < today,
      }
    })
  }

  return {
    allShiftDefinitions,
    displayShiftDefinitions,
    groupMap,
    memberOptions,
    assignedGroupNames,
    blockerIssues,
    warningIssues,
    scheduleCell,
    cellGroupName,
    cellLeaderName,
    cellMemberCount,
    cellLeaveCount,
    cellLeaveNotes,
    groupName,
    groupLeader,
    groupMemberCount,
    shiftLabel,
    groupShiftLabel,
    groupInOtherShift,
    isCellPast,
    isCellIssue,
    specialDateTagType,
    buildScheduleDays,
  }
}
