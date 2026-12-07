import request from '@/utils/request'
import type {
  IntegrationCapability,
  IntegrationImportResult,
  IntegrationOutboundLog,
  IntegrationSyncLog,
} from '@/types/integration'

export function getIntegrationStatus() {
  return request.get<IntegrationCapability[]>('/emgIntegration/status')
}

export function getIntegrationSyncLogs(capability?: string, limit = 50) {
  const params = new URLSearchParams()
  if (capability) {
    params.append('capability', capability)
  }
  params.append('limit', String(limit))
  return request.get<IntegrationSyncLog[]>(`/emgIntegration/sync-logs?${params.toString()}`)
}

export function getOutboundLogs(capability?: string, limit = 50) {
  const params = new URLSearchParams()
  if (capability) {
    params.append('capability', capability)
  }
  params.append('limit', String(limit))
  return request.get<IntegrationOutboundLog[]>(`/emgIntegration/outbound-logs?${params.toString()}`)
}

export function importIntegrationData(capability: string, file: File) {
  const form = new FormData()
  form.append('file', file)
  return request.upload<IntegrationImportResult>(`/emgIntegration/import/${capability}`, form)
}

export function downloadIntegrationTemplate(capability: string) {
  return request.download(`/emgIntegration/import/${capability}/template`)
}
