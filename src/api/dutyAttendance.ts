import request from '@/utils/request'
import type {
  AttendanceApplication,
  AttendanceApplicationType,
  AttendanceAssessment,
  AttendanceSourceStatus,
  AttendanceSyncLog,
  DutyAttendance,
  DutyAttendanceSummary,
} from '@/types/dutyAttendance'

export function getAttendanceDaily(date: string) {
  return request.get<DutyAttendanceSummary>(`/emgDutyAttendance/daily?date=${date}`)
}

export function getAttendanceSourceStatus() {
  return request.get<AttendanceSourceStatus>('/emgDutyAttendance/source-status')
}

export function generateAttendanceSamples(date: string) {
  return request.post<number>(`/emgDutyAttendance/demo/generate?${new URLSearchParams({ date })}`)
}

export function getAttendanceList(month: string, userId?: number, status?: string) {
  const params = new URLSearchParams({ month })
  if (userId) params.set('userId', String(userId))
  if (status) params.set('status', status)
  return request.get<DutyAttendance[]>(`/emgDutyAttendance/list?${params.toString()}`)
}

export function getAttendanceExceptions(month: string) {
  return request.get<DutyAttendance[]>(`/emgDutyAttendance/exceptions?month=${month}`)
}

export function handleAttendanceException(attendanceId: number, remark: string) {
  return request.post<void>(`/emgDutyAttendance/${attendanceId}/handle`, { remark })
}

export function makeupAttendance(attendanceId: number, remark: string) {
  return request.post<void>(`/emgDutyAttendance/${attendanceId}/makeup`, { remark })
}

export function makeupPlannedAttendance(plannedKey: string, attendanceDate: string, remark: string) {
  return request.post<void>('/emgDutyAttendance/makeup-planned', {
    plannedKey,
    attendanceDate,
    remark,
  })
}

export function getAttendanceAssessment(month: string) {
  return request.get<AttendanceAssessment[]>(`/emgDutyAttendance/assessment?month=${month}`)
}

export function getAttendanceSyncLogs() {
  return request.get<AttendanceSyncLog[]>('/emgDutyAttendance/sync-logs')
}

const applicationUrl = '/emgDutyAttendance/applications'

export function getAttendanceApplications(team: boolean, month: string) {
  return request.get<AttendanceApplication[]>(
    `${applicationUrl}?${new URLSearchParams({ team: String(team), month })}`,
  )
}

export function submitAttendanceApplication(payload: {
  type: AttendanceApplicationType
  reason: string
  attendanceId?: number
  startTime?: string
  endTime?: string
}) {
  return request.post<number>(applicationUrl, payload)
}

export function withdrawAttendanceApplication(id: number) {
  return request.post<void>(`${applicationUrl}/${id}/withdraw`)
}

export function revokeAttendanceApplication(id: number) {
  return request.post<void>(`${applicationUrl}/${id}/revoke`)
}

export function reviewAttendanceApplication(
  id: number,
  decision: 'APPROVED' | 'REJECTED',
  remark: string,
) {
  return request.post<void>(`${applicationUrl}/${id}/review`, { decision, remark })
}
