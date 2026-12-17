import request from '@/utils/request'
import type {
  DutyGroup,
  DutyGroupSaveData,
  DutyLeaderCandidate,
  DutyMySchedule,
  DutySchedule,
  DutyScheduleAdjustData,
  DutyScheduleCellSaveData,
  DutyScheduleGenerateData,
  DutyScheduleLedger,
  DutyScheduleLog,
  DutyScheduleMeta,
  DutySchedulePreview,
  DutyScheduleSuggest,
} from '@/types/dutySchedule'

export function getDutyScheduleMeta() {
  return request.get<DutyScheduleMeta>('/emgDutySchedule/meta')
}

export function getDutyGroups() {
  return request.get<DutyGroup[]>('/emgDutySchedule/groups')
}

export function getDutyMemberCandidates() {
  return request.get<DutyLeaderCandidate[]>('/emgDutySchedule/member-candidates')
}

export function addDutyGroup(data: DutyGroupSaveData) {
  return request.post<void>('/emgDutySchedule/groups', data)
}

export function editDutyGroup(data: DutyGroupSaveData) {
  return request.put<void>('/emgDutySchedule/groups', data)
}

export function deleteDutyGroup(groupId: number) {
  return request.delete<void>(`/emgDutySchedule/groups/${groupId}`)
}

export function getDutyLeaderCandidates(groupId: number) {
  return request.get<DutyLeaderCandidate[]>(`/emgDutySchedule/groups/${groupId}/leader-candidates`)
}

export function setDutyGroupLeader(groupId: number, userId: number) {
  return request.put<void>(`/emgDutySchedule/groups/${groupId}/leader`, { userId })
}

export function getDutySchedule(month: string) {
  return request.get<DutySchedule | null>(`/emgDutySchedule?month=${month}`)
}

export function generateDutySchedule(data: DutyScheduleGenerateData) {
  return request.post<DutySchedule>('/emgDutySchedule/generate', data)
}

export function getDutyScheduleGenerateSuggest(month: string) {
  return request.get<DutyScheduleSuggest>(
    `/emgDutySchedule/generate-suggest?month=${encodeURIComponent(month)}`,
  )
}

export function previewDutySchedule(data: DutyScheduleGenerateData) {
  return request.post<DutySchedulePreview>('/emgDutySchedule/preview', data)
}

export function updateDutyScheduleCell(data: DutyScheduleCellSaveData) {
  return request.put<DutySchedule>('/emgDutySchedule/cell', data)
}

export function adjustDutySchedule(scheduleId: number, data: DutyScheduleAdjustData) {
  return request.put<DutySchedule>(`/emgDutySchedule/${scheduleId}/adjust`, data)
}

export function getDutyScheduleLogs(scheduleId: number) {
  return request.get<DutyScheduleLog[]>(`/emgDutySchedule/${scheduleId}/logs`)
}

export function getDutyScheduleLedger(params: {
  year?: number
  status?: string
  groupId?: number
  userId?: number
} = {}) {
  const query = new URLSearchParams()
  if (params.year) query.set('year', String(params.year))
  if (params.status) query.set('status', params.status)
  if (params.groupId) query.set('groupId', String(params.groupId))
  if (params.userId) query.set('userId', String(params.userId))
  const text = query.toString()
  return request.get<DutyScheduleLedger>(`/emgDutySchedule/ledger${text ? `?${text}` : ''}`)
}

export function getMyDutySchedule(month?: string) {
  return request.get<DutyMySchedule>(
    `/emgDutySchedule/my${month ? `?month=${encodeURIComponent(month)}` : ''}`,
  )
}

export function publishDutySchedule(scheduleId: number) {
  return request.post<void>(`/emgDutySchedule/${scheduleId}/publish`)
}

export function withdrawDutySchedule(scheduleId: number) {
  return request.post<void>(`/emgDutySchedule/${scheduleId}/withdraw`)
}

export function deleteDutySchedule(scheduleId: number) {
  return request.delete<void>(`/emgDutySchedule/${scheduleId}`)
}
