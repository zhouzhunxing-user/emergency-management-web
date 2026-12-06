import type { DutyShift } from '@/types/dutyConfig'

export interface DutyGroup {
  groupId: number
  orgId: number
  groupName: string
  leaderId: number | null
  leaderName: string | null
  memberIds: number[]
  memberNames: string[]
  sortOrder: number
  status: number
  remark: string | null
}

export interface DutyLeaderCandidate {
  userId: number
  username: string
  nickName: string
}

export interface DutyScheduleMeta {
  shifts: DutyShift[]
  groups: DutyGroup[]
}

export interface DutySpecialDate {
  specialDateId: number
  orgId: number
  specialDate: string
  dateName: string
  dateType: 'WORKDAY' | 'REST' | string
  remark?: string | null
  status: number
}

export interface DutyScheduleCell {
  dutyDate: string
  shiftId: number
  groupId: number
  groupName: string | null
  leaderName: string | null
  memberCount?: number
  memberNames?: string[]
  leaveCount?: number
  leaveNotes?: string[]
}

export interface DutyScheduleIssue {
  code: 'MISSING_GROUP' | 'INVALID_SHIFT' | 'INVALID_GROUP' | 'INVALID_MEMBERS'
    | 'APPROVED_LEAVE' | 'LEAVE_EMPTY_GROUP' | 'LEADER_ON_LEAVE'
    | 'CONSECUTIVE_SHIFT' | 'GROUP_DUPLICATE' | 'TIME_OVERLAP'
  level: 'BLOCKER' | 'WARNING'
  dutyDate: string | null
  shiftId: number | null
  relatedDutyDate: string | null
  relatedShiftId: number | null
  title: string
  detail: string
}

export interface DutySchedule {
  scheduleId: number
  scheduleMonth: string
  status: 'DRAFT' | 'PUBLISHED'
  published: boolean
  version?: number
  publishBy?: number | null
  publishByName?: string | null
  publishTime?: string | null
  changeCount?: number
  specialDates?: DutySpecialDate[]
  shiftIds: number[]
  /** 当月班次快照，含已停用班次，历史排班据此保留完整列 */
  shifts?: DutyShift[]
  requiredSlots: number
  assignedSlots: number
  coveragePercent: number
  cells: DutyScheduleCell[]
  issues: DutyScheduleIssue[]
}

export interface DutyScheduleAdjustData {
  dutyDate: string
  shiftId: number
  groupId: number
  reason: string
}

export interface DutyScheduleLog {
  logId: number
  scheduleId: number
  scheduleMonth: string
  action: 'GENERATE' | 'PUBLISH' | 'WITHDRAW' | 'ADJUST'
  version: number
  dutyDate: string | null
  shiftId: number | null
  shiftName: string | null
  beforeGroupId: number | null
  beforeGroupName: string | null
  afterGroupId: number | null
  afterGroupName: string | null
  swappedShiftId: number | null
  swappedShiftName: string | null
  reason: string | null
  operatorId: number | null
  operatorName: string | null
  occurredAt: string
}

export interface DutyScheduleLedger {
  year: number
  summary: {
    totalMonths: number
    publishedMonths: number
    draftMonths: number
    totalChanges: number
    totalDutySlots: number
  }
  months: Array<{
    scheduleId: number
    scheduleMonth: string
    status: 'DRAFT' | 'PUBLISHED'
    version: number
    publishByName: string | null
    publishTime: string | null
    changeCount: number
    requiredSlots: number
    assignedSlots: number
    coveragePercent: number
    shiftNames: string[]
    groupCount: number
    myOrFilteredSlots: number
    handoverConfirmedCount: number
    attendanceNormalRate: number | null
  }>
  groupStats: Array<{
    groupId: number
    groupName: string
    leaderName: string | null
    totalDays: number
    shiftCounts: Record<string, number>
    specialDateDays: number
    restDays: number
  }>
}

export interface DutyMySchedule {
  scheduleMonth: string
  published: boolean
  version: number | null
  publishTime: string | null
  totalShifts: number
  shiftCounts: Record<string, number>
  upcomingCount: number
  items: Array<{
    dutyDate: string
    weekday: string
    shiftId: number
    shiftName: string
    shiftTime: string
    groupId: number
    groupName: string | null
    leader: boolean
    teammates: string[]
    specialDateName: string | null
    onLeave: boolean
    leavePeriod: string | null
  }>
}

export interface DutyScheduleGenerateData {
  scheduleMonth: string
  groupIds: number[]
  shiftIds: number[]
  /** 每个班组在同一班次连续值守天数，0 表示整月固定 */
  daysPerTurn: number
  /** 轮转方向：FORWARD 顺时间推进，BACKWARD 逆时间回退 */
  direction: 'FORWARD' | 'BACKWARD'
  startGroupId: number
  startShiftId: number
  /** 跨月承接偏移量：0 表示从新一轮开始，n 表示上月底已连值 n 天 */
  initialTurnOffset?: number
  /** 模板标识，仅用于回显与快照记录 */
  template?: string
}

export interface DutyScheduleSuggest {
  inheritedFromPrevious: boolean
  previousMonth: string | null
  previousSummary: string | null
  template: string
  shiftIds: number[]
  groupIds: number[]
  daysPerTurn: number
  direction: 'FORWARD' | 'BACKWARD'
  startGroupId: number | null
  startShiftId: number | null
  initialTurnOffset: number
  existingDraft: boolean
  lockedPastDays: number
  note: string | null
}

export interface DutySchedulePreview {
  scheduleMonth: string
  totalDays: number
  lockedPastDays: number
  shifts: Array<{
    shiftId: number
    shiftName: string
    shiftTime: string
    sortOrder: number | null
  }>
  days: Array<{
    dutyDate: string
    weekday: string
    specialDateName: string | null
    locked: boolean
    cells: Array<{
      shiftId: number
      groupId: number
      groupName: string | null
      leaderName: string | null
      memberCount: number
    }>
    restGroupNames: string[]
  }>
  groupStats: Array<{
    groupId: number
    groupName: string
    leaderName: string | null
    totalShifts: number
    shiftCounts: Record<string, number>
    restDays: number
    specialDateDays: number
  }>
  minRestHours: number
  zeroRestCount: number
  shortRestCount: number
  blockerCount: number
  warningCount: number
  issues: DutyScheduleIssue[]
}

export interface DutyGroupSaveData {
  groupId?: number
  groupName: string
  leaderId: number | null
  memberIds: number[]
  sortOrder: number
  status: number
  remark: string | null
}

export interface DutyScheduleCellSaveData {
  scheduleId: number
  dutyDate: string
  shiftId: number
  groupId: number
}
