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

export interface DutyScheduleCell {
  dutyDate: string
  shiftId: number
  groupId: number
  groupName: string | null
  leaderName: string | null
}

export interface DutyScheduleIssue {
  code: 'MISSING_GROUP' | 'INVALID_SHIFT' | 'INVALID_GROUP' | 'INVALID_MEMBERS'
    | 'APPROVED_LEAVE' | 'GROUP_DUPLICATE' | 'TIME_OVERLAP'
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
  shiftIds: number[]
  /** 当月班次快照，含已停用班次，历史排班据此保留完整列 */
  shifts?: DutyShift[]
  requiredSlots: number
  assignedSlots: number
  coveragePercent: number
  cells: DutyScheduleCell[]
  issues: DutyScheduleIssue[]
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
