export interface DutyAttendance {
  attendanceId: number | null
  dataSource?: 'DEMO' | 'EXTERNAL' | null
  plannedKey?: string | null
  orgId: number
  userId: number
  externalEmployeeNo: string
  nickName: string
  username: string
  orgName: string
  attendanceDate: string
  shiftName: string | null
  scheduledStart: string | null
  scheduledEnd: string | null
  checkInTime: string | null
  checkOutTime: string | null
  attendanceStatus: 'NORMAL' | 'LATE' | 'EARLY' | 'ABSENT' | 'LEAVE' | 'NOT_SYNCED'
  lateMinutes: number | null
  earlyMinutes: number | null
  workMinutes: number | null
  exceptionHandled: number | null
  exceptionRemark: string | null
  makeupFlag?: number | null
  makeupTime?: string | null
  handlerName: string | null
  handledTime: string | null
}

export interface AttendanceAssessment {
  userId: number
  nickName: string
  orgName: string
  expected: number
  normal: number
  late: number
  early: number
  absent: number
  leave: number
  exceptionCount: number
  attendanceRate: number
  pass: boolean
}

export interface DutyAttendanceSummary {
  canGenerateDemo: boolean
  total: number
  normal: number
  late: number
  early: number
  absent: number
  leave: number
  notSynced: number
  pendingExceptions: number
  records: DutyAttendance[]
}

export type AttendanceApplicationType = 'APPEAL' | 'LEAVE' | 'OVERTIME'
export type AttendanceApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN'

export interface AttendanceApplication {
  applicationId: number
  orgId: number
  applicantId: number
  applicationType: AttendanceApplicationType
  attendanceId: number | null
  startTime: string | null
  endTime: string | null
  reason: string
  status: AttendanceApplicationStatus
  applicantName: string | null
  orgName: string | null
  reviewerName: string | null
  reviewRemark: string | null
  reviewedAt: string | null
  withdrawnAt: string | null
  createTime: string
}

export interface AttendanceSyncLog {
  syncLogId: number
  batchNo: string
  source: string
  totalCount: number
  successCount: number
  failedCount: number
  message: string | null
  syncTime: string
}
