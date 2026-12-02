export interface DutyShift {
  shiftId: number
  orgId: number
  shiftName: string
  startTime: string
  endTime: string
  crossDay: number
  sortOrder: number
  status: number
  remark: string | null
  createTime: string
  updateTime: string
}

export interface DutyShiftSaveData {
  shiftId?: number
  shiftName: string
  startTime: string
  endTime: string
  crossDay: number
  sortOrder: number
  status: number
  remark: string | null
}

export interface DutyAttendanceRule {
  ruleId: number | null
  orgId: number
  lateToleranceMinutes: number
  earlyToleranceMinutes: number
  /** 工作时长与签到要求为后端保留字段，暂未参与业务校验 */
  workHoursPerDay: number
  overtimeMonthlyLimit: number
  checkinRequired: number
  reminderEnabled: number
  /** 交接是否需要主管审核：1是，0否 */
  handoverReviewRequired: number
  /** 考勤考核达标线（百分比） */
  assessmentPassRate: number
}

export interface DutyAttendanceRuleSaveData {
  lateToleranceMinutes: number
  earlyToleranceMinutes: number
  overtimeMonthlyLimit: number
  reminderEnabled: number
  handoverReviewRequired: number
  assessmentPassRate: number
}

export interface DutySpecialDate {
  specialDateId: number
  orgId: number
  specialDate: string
  dateName: string
  dateType: 'WORKDAY' | 'REST'
  remark: string | null
  status: number
  createTime: string
  updateTime: string
}

export interface DutySpecialDateSaveData {
  specialDateId?: number
  specialDate: string
  dateName: string
  dateType: 'WORKDAY' | 'REST'
  remark: string | null
  status: number
}
