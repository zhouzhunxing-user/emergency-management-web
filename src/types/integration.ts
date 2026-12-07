export type IntegrationStatusValue = 'LIVE' | 'MOCK' | 'MANUAL_IMPORT' | 'NOT_CONNECTED'

export type IntegrationKind = 'SELF' | 'INBOUND' | 'OUTBOUND' | 'NONE'

export interface IntegrationCapability {
  capability: string
  name: string
  provider: string
  accessMode: string
  usage: string
  mode: string
  kind?: IntegrationKind
  status: IntegrationStatusValue
  statusText: string
  lastSyncTime: string | null
  lastResult: string | null
  lastMessage: string | null
  importable: boolean
  importFormat: string | null
  note: string | null
  demoEnabled: boolean
}

export interface IntegrationSyncLog {
  logId: number
  orgId: number | null
  capability: string
  source: 'PUSH' | 'IMPORT' | string
  batchNo: string | null
  totalCount: number
  successCount: number
  failCount: number
  status: string
  errorMsg: string | null
  payloadDigest: string | null
  receivedAt: string
  createTime: string
  updateTime: string
}

export interface IntegrationOutboundLog {
  logId: number
  orgId: number | null
  capability: string
  bizType: string | null
  bizId: number | null
  receivers: string | null
  content: string | null
  result: string
  errorMsg: string | null
  createdAt: string
  createTime: string
  updateTime: string
}

export interface IntegrationImportFailure {
  row?: number
  rowNumber?: number
  externalNo?: string | null
  reason?: string
  message?: string
}

export interface IntegrationImportResult {
  batchNo: string
  total: number
  success: number
  failed: number
  message: string
  failures?: IntegrationImportFailure[]
}
