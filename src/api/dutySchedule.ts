import request from '@/utils/request'
import type {
  DutyGroup,
  DutyGroupSaveData,
  DutyLeaderCandidate,
  DutySchedule,
  DutyScheduleCellSaveData,
  DutyScheduleGenerateData,
  DutyScheduleMeta,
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

export function updateDutyScheduleCell(data: DutyScheduleCellSaveData) {
  return request.put<DutySchedule>('/emgDutySchedule/cell', data)
}

export function publishDutySchedule(scheduleId: number) {
  return request.post<void>(`/emgDutySchedule/${scheduleId}/publish`)
}

export function withdrawDutySchedule(scheduleId: number) {
  return request.post<void>(`/emgDutySchedule/${scheduleId}/withdraw`)
}
