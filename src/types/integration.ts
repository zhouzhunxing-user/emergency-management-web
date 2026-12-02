export type IntegrationStatusValue = 'LIVE' | 'MOCK' | 'NOT_CONNECTED'

export interface IntegrationCapability {
  capability: string
  name: string
  provider: string
  accessMode: string
  usage: string
  mode: string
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
  capability: string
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

export interface IntegrationImportResult {
  batchNo: string
  total: number
  success: number
  failed: number
  message: string
}
