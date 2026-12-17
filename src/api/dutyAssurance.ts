import request from '@/utils/request'
import type { UserOption } from '@/types/system'
import type {
  DutyAssuranceCreateRequest,
  DutyAssuranceDetail,
  DutyAssurancePage,
  DutyAssuranceUpdateRequest,
} from '@/types/dutyAssurance'

export function pageDutyAssurance(params: {
  status?: string
  keyword?: string
  mine?: boolean
  todo?: boolean
  page: number
  size: number
}) {
  return request.get<DutyAssurancePage>(
    `/emgDutyAssurance/list?${new URLSearchParams({
      status: params.status || '',
      keyword: params.keyword || '',
      mine: String(Boolean(params.mine)),
      todo: String(Boolean(params.todo)),
      page: String(params.page),
      size: String(params.size),
    })}`,
  )
}

export function getDutyAssuranceSummary(params?: { keyword?: string; mine?: boolean }) {
  return request.get<{ todo: number; accept: number; completed: number }>(
    `/emgDutyAssurance/summary?${new URLSearchParams({
      keyword: params?.keyword || '',
      mine: String(Boolean(params?.mine)),
    })}`,
  )
}

export function getDutyAssurance(id: number) {
  return request.get<DutyAssuranceDetail>(`/emgDutyAssurance/${id}`)
}

export function getDutyAssuranceCandidates() {
  return request.get<UserOption[]>('/emgDutyAssurance/candidates')
}

export function createDutyAssurance(data: DutyAssuranceCreateRequest) {
  return request.post<DutyAssuranceDetail>('/emgDutyAssurance', data)
}

export function updateDutyAssurance(id: number, data: DutyAssuranceUpdateRequest) {
  return request.put<DutyAssuranceDetail>(`/emgDutyAssurance/${id}`, data)
}

export function assignDutyAssurance(id: number, ownerId: number, remark?: string) {
  return request.post<DutyAssuranceDetail>(`/emgDutyAssurance/${id}/assign`, { ownerId, remark })
}

export function actDutyAssurance(
  id: number,
  data: { action: string; progress?: number; remark?: string },
) {
  return request.post<DutyAssuranceDetail>(`/emgDutyAssurance/${id}/actions`, data)
}

export function uploadDutyAssuranceAttachment(id: number, file: File) {
  const formData = new FormData()
  formData.append('file', file)
  return request.upload<number>(`/emgDutyAssurance/${id}/attachment`, formData)
}

export function downloadDutyAssuranceAttachment(id: number) {
  return request.download(`/emgDutyAssurance/attachment/${id}/download`)
}

export function deleteDutyAssurance(id: number) {
  return request.delete<void>(`/emgDutyAssurance/${id}`)
}
