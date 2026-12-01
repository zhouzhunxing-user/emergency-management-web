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
  workHoursPerDay: number
  overtimeMonthlyLimit: number
  checkinRequired: number
  reminderEnabled: number
}

export interface DutyAttendanceRuleSaveData {
  lateToleranceMinutes: number
  earlyToleranceMinutes: number
  workHoursPerDay: number
  overtimeMonthlyLimit: number
  checkinRequired: number
  reminderEnabled: number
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
