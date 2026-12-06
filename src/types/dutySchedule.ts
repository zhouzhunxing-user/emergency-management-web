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
  /** 轮转方向：FORWARD 早→中→夜→休，BACKWARD 早→休→夜→中 */
  direction: 'FORWARD' | 'BACKWARD'
  startGroupId: number
  startShiftId: number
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
