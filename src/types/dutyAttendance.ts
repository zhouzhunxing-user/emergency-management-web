export interface DutyAttendance {
  attendanceId: number | null
  dataSource?: 'DEMO' | 'EXTERNAL' | 'IMPORT' | 'BASE' | 'MAKEUP' | null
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
  /** 业务状态：未到班/无打卡记录/正常/迟到/早退/缺勤/请假/申诉通过 */
  businessStatus?: string
  /** 申诉是否已通过：1是，0否 */
  appealPassed?: number | null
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
  /** 当月已结束应出勤班次（含无打卡记录、不含请假与未到班） */
  expected: number
  normal: number
  late: number
  early: number
  absent: number
  leave: number
  /** 当月已结束无打卡记录班次（计入应出勤分母） */
  unrecorded: number
  exceptionCount: number
  /** 出勤率百分比（正常出勤 / 当月已结束应出勤班次）；无应出勤班次时为 null */
  attendanceRate: number | null
  /** 考核状态：PASS 达标、FAIL 未达标、PENDING 待统计 */
  assessmentStatus: 'PASS' | 'FAIL' | 'PENDING'
  pass: boolean
  /** 机构配置的达标线（百分比），缺省按 95 兜底 */
  passRate?: number | null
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
export type AttendanceApplicationStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED'
  | 'WITHDRAWN'
  /** 已批准的请假被本人或有审批权人员销假 */
  | 'CANCELLED'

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

export interface AttendanceSourceStatus {
  provider: string
  lastSyncTime: string | null
  lastStatus: string | null
  lastMessage: string | null
  demoEnabled: boolean
}
