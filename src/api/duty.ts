import request from '@/utils/request'
import type { DutyTransferCandidate, DutyTransferDetail, DutyTransferTask } from '@/types/duty'
import type { UserOption } from '@/types/system'
import type {
  DutyCall,
  DutyCallRegisterRequest,
  DutyVoiceGranularity,
  DutyVoiceStatsRow,
  DutyHandover,
  DutyHandoverAssignRequest,
  DutyHandoverConfirmRequest,
  DutyHandoverItemAddRequest,
  DutyHandoverPage,
  DutyHandoverQueryRequest,
  DutyHandoverSubmitRequest,
  DutyHandoverStats,
  DutyHandoverTrack,
  DutyHandoverAttachment,
  DutyPendingShift,
  DutyPatrolCamera,
  DutyPatrolPoint,
  DutyPatrolAttachment,
  DutyPatrolReviewAction,
  DutyPatrolReviewEntry,
  DutyVideoQuality,
  DutyPatrolAssignRequest,
  DutyPatrolCreateRequest,
  DutyPatrolReportRequest,
  DutyPatrolTask,
  DutyPatrolStats,
  DutyRecord,
  DutyRecordAddRequest,
  DutyRecordAssignRequest,
  DutyRecordAttachment,
  DutyRecordEditRequest,
  DutyRecordFocusRequest,
  DutyRecordPage,
  DutyRecordProcessRequest,
  DutyRecordReviewRequest,
  DutyRecordQueryRequest,
  DutyRecordSummary,
  DutyRecordTypeCount,
  DutyShiftContext,
} from '@/types/duty'

export function addDutyRecord(data: DutyRecordAddRequest) {
  return request.post<DutyRecord>('/emgDutyRecord', data)
}

export function editDutyRecord(data: DutyRecordEditRequest) {
  return request.put<void>('/emgDutyRecord', data)
}

export function getDutyRecord(id: number) {
  return request.get<DutyRecord>(`/emgDutyRecord/${id}`)
}

export function pageDutyRecords(data: DutyRecordQueryRequest) {
  return request.post<DutyRecordPage>('/emgDutyRecord/page', data)
}

export function listDutyRecords(data: Omit<DutyRecordQueryRequest, 'pageNum' | 'pageSize'>) {
  return request.post<DutyRecord[]>('/emgDutyRecord/list', data)
}

export function deleteDutyRecord(id: number) {
  return request.delete<void>(`/emgDutyRecord/${id}`)
}

export function getDutyRecordSummary(date?: string) {
  return request.get<DutyRecordSummary>(
    `/emgDutyRecord/summary${date ? `?date=${encodeURIComponent(date)}` : ''}`,
  )
}

export function getDutyRecordTypeCounts() {
  return request.get<DutyRecordTypeCount>('/emgDutyRecord/type-counts')
}

export function getDutyAssigneeOptions() {
  return request.get<UserOption[]>('/emgDutyRecord/assignee-options')
}

export function processDutyRecord(data: DutyRecordProcessRequest) {
  return request.post<void>('/emgDutyRecord/process', data)
}

export function reviewDutyRecord(data: DutyRecordReviewRequest) {
  return request.post<void>('/emgDutyRecord/review', data)
}

export function assignDutyRecord(data: DutyRecordAssignRequest) {
  return request.post<void>('/emgDutyRecord/assign', data)
}

export function focusDutyRecord(data: DutyRecordFocusRequest) {
  return request.post<void>('/emgDutyRecord/focus', data)
}

export function archiveDutyRecord(id: number) {
  return request.post<void>(`/emgDutyRecord/${id}/archive`)
}

export function uploadDutyRecordAttachment(file: File) {
  const formData = new FormData()
  formData.append('file', file)
  return request.upload<DutyRecordAttachment>('/emgDutyRecord/attachment', formData)
}

export function downloadDutyRecordAttachment(id: number) {
  return request.download(`/emgDutyRecord/attachment/${id}/download`)
}

export function listDutyCalls(params: {
  channel?: string
  date: string
  endDate: string
  callStatus?: string
  keyword?: string
  contactNumber?: string
  missingNumber?: boolean
  shiftDate?: string
  shiftId?: number
  page: number
  size: number
}) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, String(value))
  return request.get<{ records: DutyCall[]; total: number }>(`/emgDutyCall/list?${query}`)
}

export function getDutyVoiceStats(params: {
  date: string
  endDate: string
  granularity: DutyVoiceGranularity
  byNumber: boolean
  contactNumber?: string
  page: number
  size: number
}) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, String(value))
  return request.get<{ records: DutyVoiceStatsRow[]; total: number }>(
    `/emgDutyCall/voice-stats?${query}`,
  )
}

export function recordManualDutyCall(data: {
  channel: DutyCall['channel']
  callTime: string
  callerName?: string
  contactNumber?: string
  workOrderNo?: string
  registration: DutyCallRegisterRequest
}) {
  return request.post<DutyRecord>('/emgDutyCall/manual', data)
}

export function registerDutyCall(callId: number, data: DutyCallRegisterRequest) {
  return request.post<DutyRecord>(`/emgDutyCall/${callId}/register`, data)
}

export function ignoreDutyCall(callId: number, remark?: string) {
  return request.post<void>(`/emgDutyCall/${callId}/ignore`, remark ? { remark } : {})
}

export function deleteDutyCall(callId: number) {
  return request.delete<void>(`/emgDutyCall/${callId}`)
}

export function listDutyPatrolTasks(params: {
  date?: string
  taskStatus?: string
  shiftDate?: string
  shiftId?: number
}) {
  const search = new URLSearchParams()
  if (params.date) search.set('date', params.date)
  if (params.taskStatus) search.set('taskStatus', params.taskStatus)
  if (params.shiftDate) search.set('shiftDate', params.shiftDate)
  if (params.shiftId) search.set('shiftId', String(params.shiftId))
  const query = search.toString()
  return request.get<DutyPatrolTask[]>(`/emgDutyPatrol/list${query ? `?${query}` : ''}`)
}

export function listDutyPatrolCameras() {
  return request.get<DutyPatrolCamera[]>('/emgDutyPatrol/cameras')
}

export function listDutyPatrolPoints() {
  return request.get<DutyPatrolPoint[]>('/emgDutyPatrol/points')
}

export function addDutyPatrolPoint(data: Partial<DutyPatrolPoint>) {
  return request.post<DutyPatrolPoint>('/emgDutyPatrol/points', data)
}

export function editDutyPatrolPoint(id: number, data: Partial<DutyPatrolPoint>) {
  return request.put<DutyPatrolPoint>(`/emgDutyPatrol/points/${id}`, data)
}

export function deleteDutyPatrolPoint(id: number) {
  return request.delete<void>(`/emgDutyPatrol/points/${id}`)
}

export function addDutyPatrolCamera(data: Partial<DutyPatrolCamera>) {
  return request.post<DutyPatrolCamera>('/emgDutyPatrol/cameras', data)
}

export function editDutyPatrolCamera(id: number, data: Partial<DutyPatrolCamera>) {
  return request.put<DutyPatrolCamera>(`/emgDutyPatrol/cameras/${id}`, data)
}

export function deleteDutyPatrolCamera(id: number) {
  return request.delete<void>(`/emgDutyPatrol/cameras/${id}`)
}

export function listDutyPatrolReviews(taskId: number) {
  return request.get<DutyPatrolReviewEntry[]>(`/emgDutyPatrol/${taskId}/reviews`)
}

export function reviewDutyPatrolTask(
  taskId: number,
  action: DutyPatrolReviewAction,
  remark: string,
  revision?: DutyPatrolCreateRequest,
) {
  return request.post<DutyPatrolTask>(`/emgDutyPatrol/${taskId}/review`, {
    action,
    remark,
    revision,
  })
}

export function reportDutyPatrolException(taskId: number, data: DutyPatrolReportRequest) {
  return request.post<DutyRecord>(`/emgDutyPatrol/${taskId}/report`, data)
}

export function createDutyPatrolTask(data: DutyPatrolCreateRequest) {
  return request.post<DutyPatrolTask>('/emgDutyPatrol', data)
}

export function assignDutyPatrolTask(taskId: number, data: DutyPatrolAssignRequest) {
  return request.post<DutyPatrolTask>(`/emgDutyPatrol/${taskId}/assign`, data)
}

export function getDutyPatrolStats() {
  return request.get<DutyPatrolStats>('/emgDutyPatrol/stats')
}

export function deleteDutyPatrol(taskId: number) {
  return request.delete<void>(`/emgDutyPatrol/${taskId}`)
}

export function pageDutyHandovers(data: DutyHandoverQueryRequest) {
  return request.post<DutyHandoverPage>('/emgDutyHandover/page', data)
}

export function pageDutyHandoverTracking(params: {
  status?: 'open' | 'closed'
  keyword?: string
  page: number
  size: number
}) {
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') query.set(key, String(value))
  }
  return request.get<{ records: DutyHandoverTrack[]; total: number }>(
    `/emgDutyHandover/tracking?${query}`,
  )
}

export function getDutyHandover(id: number) {
  return request.get<DutyHandover>(`/emgDutyHandover/${id}`)
}

export function createDutyHandoverDraft(data?: { dutyDate?: string; shiftId?: number }) {
  return request.post<DutyHandover>('/emgDutyHandover/draft', data)
}

export function getDutyPendingShifts() {
  return request.get<DutyPendingShift[]>('/emgDutyHandover/pending-shifts')
}

export function getDutyHandoverShiftContext() {
  return request.get<DutyShiftContext>('/emgDutyHandover/shift-context')
}

export function getDutyHandoverAssigneeOptions(handoverId?: number) {
  const query = handoverId ? `?handoverId=${handoverId}` : ''
  return request.get<UserOption[]>(`/emgDutyHandover/assignee-options${query}`)
}

export function addDutyHandoverItem(id: number, data: DutyHandoverItemAddRequest) {
  return request.post<DutyHandover>(`/emgDutyHandover/${id}/items`, data)
}

export function resyncDutyHandover(id: number) {
  return request.post<DutyHandover>(`/emgDutyHandover/${id}/resync`)
}

export function submitDutyHandover(id: number, data: DutyHandoverSubmitRequest) {
  return request.post<DutyHandover>(`/emgDutyHandover/${id}/submit`, data)
}

export function decideDutyHandover(id: number, action: 'approve' | 'return', opinion: string) {
  return request.post<DutyHandover>(`/emgDutyHandover/${id}/${action}`, { opinion })
}

export function withdrawDutyHandover(id: number) {
  return request.post<DutyHandover>(`/emgDutyHandover/${id}/withdraw`)
}

export function confirmDutyHandover(id: number, data: DutyHandoverConfirmRequest) {
  return request.post<DutyHandover>(`/emgDutyHandover/${id}/confirm`, data)
}

export function getDutyHandoverStats() {
  return request.get<DutyHandoverStats>('/emgDutyHandover/stats')
}

export function submitDutyHandoverFeedback(id: number, remark: string) {
  return request.post<DutyHandover>(`/emgDutyHandover/${id}/feedback`, { remark })
}

export function closeDutyHandoverItem(id: number, itemId: number) {
  return request.post<void>(`/emgDutyHandover/${id}/items/${itemId}/close`)
}

export function assignDutyHandoverItem(
  id: number,
  itemId: number,
  data: DutyHandoverAssignRequest,
) {
  return request.post<DutyHandover>(`/emgDutyHandover/${id}/items/${itemId}/assign`, data)
}

export function uploadDutyHandoverAttachment(id: number, file: File) {
  const formData = new FormData()
  formData.append('file', file)
  return request.upload<DutyHandoverAttachment>(`/emgDutyHandover/${id}/attachment`, formData)
}

export function downloadDutyHandoverAttachment(id: number) {
  return request.download(`/emgDutyHandover/attachment/${id}/download`)
}

export function deleteDutyHandoverDraft(id: number) {
  return request.delete<void>(`/emgDutyHandover/${id}`)
}

export function getDutyHandoverLeaderCandidates(handoverId?: number) {
  const query = handoverId ? `?handoverId=${handoverId}` : ''
  return request.get<UserOption[]>(`/emgDutyHandover/leader-candidates${query}`)
}

export function completeDutyPatrolTask(
  taskId: number,
  checkedItems: number[],
  executionNote: string,
  videoQuality?: DutyVideoQuality,
  manualVerified?: boolean,
) {
  return request.post<DutyPatrolTask>(`/emgDutyPatrol/${taskId}/complete`, {
    checkedItems,
    executionNote,
    videoQuality,
    manualVerified,
  })
}

export function listDutyPatrolAttachments(taskId: number) {
  return request.get<DutyPatrolAttachment[]>(`/emgDutyPatrol/${taskId}/attachments`)
}

export function uploadDutyPatrolAttachment(taskId: number, file: File) {
  const form = new FormData()
  form.append('file', file)
  return request.upload<number>(`/emgDutyPatrol/${taskId}/attachment`, form)
}

export function downloadDutyPatrolAttachment(attachmentId: number) {
  return request.download(`/emgDutyPatrol/attachment/${attachmentId}/download`)
}

export function listDutyTransfers(params: { status?: string; keyword?: string; mine?: boolean; page: number; size: number }) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => { if (value !== undefined && value !== '') query.set(key, String(value)) })
  return request.get<{ records: DutyTransferTask[]; total: number }>(`/emgDutyTransfer/list?${query}`)
}
export function getDutyTransfer(id: number) { return request.get<DutyTransferDetail>(`/emgDutyTransfer/${id}`) }
export function getDutyTransferCandidates() { return request.get<DutyTransferCandidate[]>('/emgDutyTransfer/candidates') }
export function createDutyTransfer(data: { callId?: number; taskType: string; title: string; description: string; priority: string; dueAt: string; assigneeId: number }) {
  return request.post<DutyTransferDetail>('/emgDutyTransfer', data)
}
export function actDutyTransfer(
  id: number,
  data: {
    action: string
    version: number
    remark?: string
    resolution?: string
    customerFeedback?: string
    satisfaction?: number
    assigneeId?: number
    title?: string
    description?: string
    priority?: string
    dueAt?: string
  },
) {
  return request.post<DutyTransferDetail>(`/emgDutyTransfer/${id}/actions`, data)
}

export function deleteDutyTransfer(id: number) {
  return request.delete<void>(`/emgDutyTransfer/${id}`)
}
