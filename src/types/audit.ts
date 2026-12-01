import type { PageData } from '@/types/api'

export interface OperationLog {
  logId: number
  orgId: number | null
  orgName: string | null
  operatorId: number | null
  operatorName: string | null
  shiftName: string | null
  module: string
  action: string
  objectType: string | null
  objectId: string | null
  objectLabel: string | null
  summary: string | null
  changeContent: string | null
  result: 0 | 1
  errorMsg: string | null
  requestUri: string | null
  requestMethod: string | null
  clientIp: string | null
  durationMs: number | null
  archived: number
  archivedAt: string | null
  archiveMode?: 'AUTO' | 'MANUAL' | null
  createTime: string
  updateTime: string
}

export interface OperationLogQueryRequest {
  startDate?: string
  endDate?: string
  keyword?: string
  module?: string
  action?: string
  result?: 0 | 1
  includeArchived?: boolean
  pageNum?: number
  pageSize?: number
}

export type OperationLogPage = PageData<OperationLog>

export interface AuditArchivePolicy {
  enabled: boolean
  keepDays: number
  manualBatchSize: number
}
