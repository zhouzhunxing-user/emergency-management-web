import request from '@/utils/request'
import type { AuditArchivePolicy, OperationLogPage, OperationLogQueryRequest } from '@/types/audit'

export function pageOperationLogs(data: OperationLogQueryRequest) {
  return request.post<OperationLogPage>('/sys/audit/page', data)
}

export function countArchivableLogs(beforeDays: number) {
  return request.get<number>(`/sys/audit/archivable?beforeDays=${beforeDays}`)
}

export function archiveOperationLogs(beforeDays: number) {
  return request.post<number>(`/sys/audit/archive?beforeDays=${beforeDays}`)
}

export function exportOperationLogs(params: OperationLogQueryRequest) {
  const search = new URLSearchParams()
  if (params.startDate) search.set('startDate', params.startDate)
  if (params.endDate) search.set('endDate', params.endDate)
  if (params.keyword) search.set('keyword', params.keyword)
  if (params.module) search.set('module', params.module)
  if (params.action) search.set('action', params.action)
  if (params.result !== undefined) search.set('result', String(params.result))
  if (params.includeArchived) search.set('includeArchived', 'true')
  return request.download(`/sys/audit/export?${search.toString()}`)
}

export function getAuditArchivePolicy() {
  return request.get<AuditArchivePolicy>('/sys/audit/archive-policy')
}
