import request from '@/utils/request'
import type {
  EmergencyExpert,
  EmergencyOrg,
  EmergencyOrgLink,
  CommonAttachment,
  KnowledgeDoc,
  KnowledgeVersion,
  RescueStaff,
  RescueTask,
  RescueTeam,
  ResourceCategory,
  ResourceDistributionResponse,
  ResourceMaterial,
  ResourceSetting,
  ResourceShareRecord,
  ResourceShareRule,
  ResourceStockCheck,
  ResourceStockCheckItem,
  ResourceStockMove,
  ResourceSummary,
  ResourceTemplate,
  ResourceTransfer,
  ResourceTransferLog,
  ResourceWarehouse,
  StaffCert,
  TransportCompany,
  TransportDriver,
  TransportVehicle,
} from '@/types/resource'

function qs(query: URLSearchParams) {
  const text = query.toString()
  return text ? `?${text}` : ''
}

export interface AuditPayload {
  type?: string
  id?: number
  approved: boolean
  remark?: string
  shared?: boolean
}

export function getResourceSummary() {
  return request.get<ResourceSummary>('/emgResourceOverview/summary')
}

export function exportResourceOverview() {
  return request.download('/emgResourceOverview/export')
}

export function getResourceDistribution() {
  return request.get<ResourceDistributionResponse>('/emgResourceOverview/distribution')
}

export function getResourceSetting() {
  return request.get<ResourceSetting>('/emgResourceSetting')
}

export function saveResourceSetting(data: Partial<ResourceSetting>) {
  return request.put<void>('/emgResourceSetting', data)
}

export function listResourceTemplates(type?: string) {
  return request.get<ResourceTemplate[]>(
    `/emgResourceSetting/templates${type ? `?type=${encodeURIComponent(type)}` : ''}`,
  )
}

export function saveResourceTemplate(data: Partial<ResourceTemplate>) {
  return data.templateId
    ? request.put<number>('/emgResourceSetting/templates', data)
    : request.post<number>('/emgResourceSetting/templates', data)
}

export function deleteResourceTemplate(id: number) {
  return request.delete<void>(`/emgResourceSetting/templates/${id}`)
}

// ------------------------------------------------------------------ 机构

export function listResourceOrgs(params: {
  keyword?: string
  orgType?: string
  auditStatus?: string
}) {
  const query = new URLSearchParams()
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.orgType) query.set('orgType', params.orgType)
  if (params.auditStatus) query.set('auditStatus', params.auditStatus)
  return request.get<EmergencyOrg[]>(`/emgResourceLedger/orgs${qs(query)}`)
}

export function saveResourceOrg(data: Partial<EmergencyOrg>) {
  return data.emergencyOrgId
    ? request.put<number>('/emgResourceLedger/orgs', data)
    : request.post<number>('/emgResourceLedger/orgs', data)
}

export function deleteResourceOrg(id: number) {
  return request.delete<void>(`/emgResourceLedger/orgs/${id}`)
}

export function exportResourceOrgs() {
  return request.download('/emgResourceLedger/orgs/export')
}

export function downloadResourceOrgTemplate() {
  return request.download('/emgResourceLedger/orgs/template')
}

export function importResourceOrgs(file: File) {
  const form = new FormData()
  form.append('file', file)
  return request.upload<number>('/emgResourceLedger/orgs/import', form)
}

export function listOrgLinks() {
  return request.get<EmergencyOrgLink[]>('/emgResourceLedger/org-links')
}

export function saveOrgLink(data: Partial<EmergencyOrgLink>) {
  return data.linkId
    ? request.put<number>('/emgResourceLedger/org-links', data)
    : request.post<number>('/emgResourceLedger/org-links', data)
}

export function deleteOrgLink(id: number) {
  return request.delete<void>(`/emgResourceLedger/org-links/${id}`)
}

// ------------------------------------------------------------------ 队伍与人员

export function listRescueTeams(params: {
  keyword?: string
  teamType?: string
  auditStatus?: string
}) {
  const query = new URLSearchParams()
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.teamType) query.set('teamType', params.teamType)
  if (params.auditStatus) query.set('auditStatus', params.auditStatus)
  return request.get<RescueTeam[]>(`/emgResourceLedger/teams${qs(query)}`)
}

export function saveRescueTeam(data: Partial<RescueTeam>) {
  return data.teamId
    ? request.put<number>('/emgResourceLedger/teams', data)
    : request.post<number>('/emgResourceLedger/teams', data)
}

export function deleteRescueTeam(id: number) {
  return request.delete<void>(`/emgResourceLedger/teams/${id}`)
}

export function listRescueStaff(params: {
  teamId?: number
  keyword?: string
  certState?: string
  auditStatus?: string
}) {
  const query = new URLSearchParams()
  if (params.teamId) query.set('teamId', String(params.teamId))
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.certState) query.set('certState', params.certState)
  if (params.auditStatus) query.set('auditStatus', params.auditStatus)
  return request.get<RescueStaff[]>(`/emgResourceLedger/staff${qs(query)}`)
}

export function saveRescueStaff(data: Partial<RescueStaff>) {
  return data.staffId
    ? request.put<number>('/emgResourceLedger/staff', data)
    : request.post<number>('/emgResourceLedger/staff', data)
}

export function deleteRescueStaff(id: number) {
  return request.delete<void>(`/emgResourceLedger/staff/${id}`)
}

export function listStaffCerts(staffId: number) {
  return request.get<StaffCert[]>(`/emgResourceLedger/staff/${staffId}/certs`)
}

export function exportStaffCsv() {
  return request.download('/emgResourceLedger/staff/export')
}

export function downloadStaffTemplate() {
  return request.download('/emgResourceLedger/staff/template')
}

export function importStaffCsv(file: File) {
  const form = new FormData()
  form.append('file', file)
  return request.upload<number>('/emgResourceLedger/staff/import', form)
}

export function saveStaffCert(data: Partial<StaffCert>) {
  return data.certId
    ? request.put<number>('/emgResourceLedger/certs', data)
    : request.post<number>('/emgResourceLedger/certs', data)
}

export function deleteStaffCert(id: number) {
  return request.delete<void>(`/emgResourceLedger/certs/${id}`)
}

export function listRescueTasks(status?: string) {
  return request.get<RescueTask[]>(
    `/emgResourceLedger/tasks${status ? `?status=${encodeURIComponent(status)}` : ''}`,
  )
}

export function matchRescueStaff(eventType: string) {
  return request.get<Array<Record<string, unknown>>>(
    `/emgResourceLedger/tasks/match?eventType=${encodeURIComponent(eventType)}`,
  )
}

export function createRescueTask(data: Partial<RescueTask>) {
  return request.post<number>('/emgResourceLedger/tasks', data)
}

export function acceptRescueTask(id: number) {
  return request.post<void>(`/emgResourceLedger/tasks/${id}/accept`)
}

export function completeRescueTask(id: number) {
  return request.post<void>(`/emgResourceLedger/tasks/${id}/complete`)
}

export function cancelRescueTask(id: number) {
  return request.post<void>(`/emgResourceLedger/tasks/${id}/cancel`)
}

// ------------------------------------------------------------------ 专家

export function listExperts(params: {
  keyword?: string
  field?: string
  auditStatus?: string
  page?: number
  pageSize?: number
}) {
  const query = new URLSearchParams()
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.field) query.set('field', params.field)
  if (params.auditStatus) query.set('auditStatus', params.auditStatus)
  if (params.page) query.set('page', String(params.page))
  if (params.pageSize) query.set('pageSize', String(params.pageSize))
  return request.get<{ records: EmergencyExpert[]; total: number }>(
    `/emgResourceLedger/experts${qs(query)}`,
  )
}

export function saveExpert(data: Partial<EmergencyExpert>) {
  return data.expertId
    ? request.put<number>('/emgResourceLedger/experts', data)
    : request.post<number>('/emgResourceLedger/experts', data)
}

export function deleteExpert(id: number) {
  return request.delete<void>(`/emgResourceLedger/experts/${id}`)
}

export function exportExpertDirectory(format: 'CSV' | 'EXCEL' | 'WORD' | 'PDF' = 'CSV') {
  return request.download(`/emgResourceLedger/experts/export?format=${encodeURIComponent(format)}`)
}

// ------------------------------------------------------------------ 运力

export function listCompanies(params: { keyword?: string; auditStatus?: string } = {}) {
  const query = new URLSearchParams()
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.auditStatus) query.set('auditStatus', params.auditStatus)
  return request.get<TransportCompany[]>(`/emgResourceLedger/companies${qs(query)}`)
}

export function saveCompany(data: Partial<TransportCompany>) {
  return data.companyId
    ? request.put<number>('/emgResourceLedger/companies', data)
    : request.post<number>('/emgResourceLedger/companies', data)
}

export function deleteCompany(id: number) {
  return request.delete<void>(`/emgResourceLedger/companies/${id}`)
}

export function listVehicles(params: { keyword?: string; auditStatus?: string }) {
  const query = new URLSearchParams()
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.auditStatus) query.set('auditStatus', params.auditStatus)
  return request.get<TransportVehicle[]>(`/emgResourceLedger/vehicles${qs(query)}`)
}

export function exportVehicleCsv() {
  return request.download('/emgResourceLedger/vehicles/export')
}

export function downloadVehicleTemplate() {
  return request.download('/emgResourceLedger/vehicles/template')
}

export function importVehicleCsv(file: File) {
  const form = new FormData()
  form.append('file', file)
  return request.upload<number>('/emgResourceLedger/vehicles/import', form)
}

export function saveVehicle(data: Partial<TransportVehicle>) {
  return data.vehicleId
    ? request.put<number>('/emgResourceLedger/vehicles', data)
    : request.post<number>('/emgResourceLedger/vehicles', data)
}

export function deleteVehicle(id: number) {
  return request.delete<void>(`/emgResourceLedger/vehicles/${id}`)
}

export function listDrivers(params: { keyword?: string; auditStatus?: string }) {
  const query = new URLSearchParams()
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.auditStatus) query.set('auditStatus', params.auditStatus)
  return request.get<TransportDriver[]>(`/emgResourceLedger/drivers${qs(query)}`)
}

export function saveDriver(data: Partial<TransportDriver>) {
  return data.driverId
    ? request.put<number>('/emgResourceLedger/drivers', data)
    : request.post<number>('/emgResourceLedger/drivers', data)
}

export function deleteDriver(id: number) {
  return request.delete<void>(`/emgResourceLedger/drivers/${id}`)
}

export function exportDrivers() {
  return request.download('/emgResourceLedger/drivers/export')
}

export function auditResource(data: AuditPayload) {
  return request.post<void>('/emgResourceLedger/audit', data)
}

// ------------------------------------------------------------------ 物资

export function listCategories(params?: { includeDisabled?: boolean }) {
  const query = new URLSearchParams()
  if (params?.includeDisabled) query.set('includeDisabled', 'true')
  return request.get<ResourceCategory[]>(`/emgResourceMaterial/categories${qs(query)}`)
}

export function saveCategory(data: Partial<ResourceCategory>) {
  return data.categoryId
    ? request.put<number>('/emgResourceMaterial/categories', data)
    : request.post<number>('/emgResourceMaterial/categories', data)
}

export function deleteCategory(id: number) {
  return request.delete<void>(`/emgResourceMaterial/categories/${id}`)
}

export function listWarehouses() {
  return request.get<ResourceWarehouse[]>('/emgResourceMaterial/warehouses')
}

export function saveWarehouse(data: Partial<ResourceWarehouse>) {
  return data.warehouseId
    ? request.put<number>('/emgResourceMaterial/warehouses', data)
    : request.post<number>('/emgResourceMaterial/warehouses', data)
}

export function deleteWarehouse(id: number) {
  return request.delete<void>(`/emgResourceMaterial/warehouses/${id}`)
}

export function listMaterials(params: {
  keyword?: string
  categoryId?: number
  warehouseId?: number
  warnOnly?: boolean
  expireState?: string
}) {
  const query = new URLSearchParams()
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.categoryId) query.set('categoryId', String(params.categoryId))
  if (params.warehouseId) query.set('warehouseId', String(params.warehouseId))
  if (params.warnOnly) query.set('warnOnly', 'true')
  if (params.expireState) query.set('expireState', params.expireState)
  return request.get<ResourceMaterial[]>(
    `/emgResourceMaterial/materials${qs(query)}`,
  )
}

export function saveMaterial(data: Partial<ResourceMaterial>) {
  return data.materialId
    ? request.put<number>('/emgResourceMaterial/materials', data)
    : request.post<number>('/emgResourceMaterial/materials', data)
}

export function deleteMaterial(id: number) {
  return request.delete<void>(`/emgResourceMaterial/materials/${id}`)
}

export function exportMaterials() {
  return request.download('/emgResourceMaterial/materials/export')
}

export function downloadMaterialTemplate() {
  return request.download('/emgResourceMaterial/materials/template')
}

export function importMaterials(file: File) {
  const form = new FormData()
  form.append('file', file)
  return request.upload<number>('/emgResourceMaterial/materials/import', form)
}

export function listStockMoves(params: { moveType?: string; status?: string; keyword?: string }) {
  const query = new URLSearchParams()
  if (params.moveType) query.set('moveType', params.moveType)
  if (params.status) query.set('status', params.status)
  if (params.keyword) query.set('keyword', params.keyword)
  return request.get<ResourceStockMove[]>(
    `/emgResourceMaterial/moves${qs(query)}`,
  )
}

export function createStockMove(data: Partial<ResourceStockMove>) {
  return request.post<number>('/emgResourceMaterial/moves', data)
}

export function auditStockMove(id: number, data: AuditPayload) {
  return request.post<void>(`/emgResourceMaterial/moves/${id}/audit`, data)
}

export function cancelStockMove(id: number, reason?: string) {
  return request.post<void>(`/emgResourceMaterial/moves/${id}/cancel`, { reason })
}

export function deleteStockMove(id: number) {
  return request.delete<void>(`/emgResourceMaterial/moves/${id}`)
}

export interface ResourceEventOption {
  eventId: number
  eventNo: string
  title: string
  status?: string
  orgId?: number
  orgName?: string
  occurredAt: string | null
}

export function listResourceEvents(targetOrgId?: number) {
  const query = new URLSearchParams()
  if (targetOrgId) query.set('targetOrgId', String(targetOrgId))
  return request.get<ResourceEventOption[]>(`/emgResourceMaterial/events${qs(query)}`)
}

export function createMovesFromEvent(eventId: number) {
  return request.post<{
    count: number
    created: { moveId: number; materialName: string; quantity: number; unit: string }[]
    skipped: string[]
    /** 缺口明细：需求大于可用库存时返回，供方案页常驻展示并发起调拨 */
    shortfalls?: Array<{
      materialId: number
      materialName: string
      unit?: string
      need: number
      alreadyRequested?: number
      requestedNow?: number
      gap: number
    }>
  }>(`/emgResourceMaterial/moves/from-event/${eventId}`)
}

export function listTransfers(params: { status?: string; keyword?: string; scope?: string }) {
  const query = new URLSearchParams()
  if (params.status) query.set('status', params.status)
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.scope) query.set('scope', params.scope)
  return request.get<ResourceTransfer[]>(
    `/emgResourceMaterial/transfers${qs(query)}`,
  )
}

export function createTransfer(data: Partial<ResourceTransfer>) {
  return request.post<number>('/emgResourceMaterial/transfers', data)
}

export interface TransferSupplyOption {
  materialId: number
  orgId: number
  orgName: string
  materialName: string
  categoryName: string
  unit: string | null
  location: string | null
  /** 外部物资所在仓库，用于调入时展示来源仓库 */
  warehouseId?: number | null
  warehouseName?: string | null
  availableQty: number
}

/** 调入去向仓库选项：仅脱敏基础字段 */
export interface TransferWarehouseOption {
  warehouseId: number
  orgId: number
  warehouseName: string
  warehouseType: string | null
}

export function listTransferTargetWarehouses(orgId?: number) {
  const query = new URLSearchParams()
  if (orgId) query.set('orgId', String(orgId))
  return request.get<TransferWarehouseOption[]>(
    `/emgResourceMaterial/transfers/warehouses${qs(query)}`,
  )
}

export function listTransferSupplyOptions(params: { keyword?: string; fromOrgId?: number } = {}) {
  const query = new URLSearchParams()
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.fromOrgId) query.set('fromOrgId', String(params.fromOrgId))
  return request.get<TransferSupplyOption[]>(
    `/emgResourceMaterial/transfers/supplyOptions${qs(query)}`,
  )
}

export function listTransferTargets() {
  return request.get<Array<{ orgId: number; orgName: string; parentId?: number; orgLevel?: number }>>(
    '/emgResourceMaterial/transfers/targets',
  )
}

export function approveTransfer(id: number, data: AuditPayload) {
  return request.post<void>(`/emgResourceMaterial/transfers/${id}/approve`, data)
}

export function outboundTransfer(id: number) {
  return request.post<void>(`/emgResourceMaterial/transfers/${id}/outbound`)
}

export function cancelTransfer(id: number, reason?: string) {
  return request.post<void>(`/emgResourceMaterial/transfers/${id}/cancel`, { reason })
}

export function rejectTransferOutbound(id: number, reason: string) {
  return request.post<void>(`/emgResourceMaterial/transfers/${id}/reject-outbound`, { reason })
}

export function signTransfer(
  id: number,
  data?: { receiveWarehouseId?: number; receiveLocation?: string },
) {
  return request.post<void>(`/emgResourceMaterial/transfers/${id}/sign`, data)
}

export function returnTransfer(id: number) {
  return request.post<void>(`/emgResourceMaterial/transfers/${id}/return`)
}

export function listStockChecks(status?: string) {
  return request.get<ResourceStockCheck[]>(
    `/emgResourceMaterial/checks${status ? `?status=${encodeURIComponent(status)}` : ''}`,
  )
}

export function getStockCheckDetail(id: number) {
  return request.get<{ check: ResourceStockCheck; items: ResourceStockCheckItem[] }>(
    `/emgResourceMaterial/checks/${id}`,
  )
}

export function createStockCheck(data: {
  warehouseId: number
  checkDate: string
  checkMethod?: string
  assignee?: string
  note?: string
  items: { materialId: number; realQty: number }[]
}) {
  return request.post<number>('/emgResourceMaterial/checks', data)
}

export function submitStockCheck(
  id: number,
  data: {
    warehouseId?: number
    checkDate?: string
    checkMethod?: string
    assignee?: string
    note?: string
    items: { materialId: number; realQty: number }[]
  },
) {
  return request.put<void>(`/emgResourceMaterial/checks/${id}`, data)
}

export function auditStockCheck(id: number, data: AuditPayload) {
  return request.post<void>(`/emgResourceMaterial/checks/${id}/audit`, data)
}

export function deleteStockCheck(id: number) {
  return request.delete<void>(`/emgResourceMaterial/checks/${id}`)
}

export function getCheckReport(id: number) {
  return request.get<{
    check: ResourceStockCheck
    items: ResourceStockCheckItem[]
    diffCount: number
    bookTotal: number
    realTotal: number
    diffTotal: number
  }>(`/emgResourceMaterial/checks/${id}/report`)
}

export function exportCheckDiff(id: number) {
  return request.download(`/emgResourceMaterial/checks/${id}/export`)
}

export function listTransferLogs(id: number) {
  return request.get<ResourceTransferLog[]>(`/emgResourceMaterial/transfers/${id}/logs`)
}

export function markTransferException(id: number, note: string) {
  return request.post<void>(`/emgResourceMaterial/transfers/${id}/exception`, { note })
}

export function exportTransferPlan() {
  return request.download('/emgResourceMaterial/transfers/export')
}

// 附件 API 已统一迁至 @/api/attachment，此处保留 re-export 兼容历史引用
export {
  listResourceAttachments,
  uploadResourceAttachment,
  downloadResourceAttachment,
  deleteResourceAttachment,
  listCommonAttachments,
  uploadCommonAttachment,
  downloadCommonAttachment,
  deleteCommonAttachment,
} from './attachment'

// ------------------------------------------------------------------ 知识文献与共享

export function listKnowledgeDocs(params: {
  keyword?: string
  category?: string
  status?: string
  sharedOnly?: boolean
}) {
  const query = new URLSearchParams()
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.category) query.set('category', params.category)
  if (params.status) query.set('status', params.status)
  if (params.sharedOnly) query.set('sharedOnly', 'true')
  return request.get<KnowledgeDoc[]>(
    `/emgResourceKnowledge/docs${qs(query)}`,
  )
}

export function getKnowledgeDoc(id: number) {
  return request.get<{
    doc: KnowledgeDoc
    versions: KnowledgeVersion[]
    attachments: CommonAttachment[]
  }>(`/emgResourceKnowledge/docs/${id}`)
}

// ------------------------------------------------------------------ 统一附件



export function saveKnowledgeDoc(data: Partial<KnowledgeDoc>) {
  return data.docId
    ? request.put<number>('/emgResourceKnowledge/docs', data)
    : request.post<number>('/emgResourceKnowledge/docs', data)
}

export function deleteKnowledgeDoc(id: number) {
  return request.delete<void>(`/emgResourceKnowledge/docs/${id}`)
}

export function submitKnowledgeDoc(id: number) {
  return request.post<void>(`/emgResourceKnowledge/docs/${id}/submit`)
}

export function auditKnowledgeDoc(id: number, data: AuditPayload) {
  return request.post<void>(`/emgResourceKnowledge/docs/${id}/audit`, data)
}

export function syncIndustryKnowledgeDocs() {
  return request.post<{ synced: number; total: number; skipped?: number }>(
    '/emgResourceKnowledge/docs/sync-industry',
    {},
  )
}

export function markKnowledgeDownload(id: number) {
  return request.post<void>(`/emgResourceKnowledge/docs/${id}/download`)
}

export function listShareRules() {
  return request.get<ResourceShareRule[]>('/emgResourceKnowledge/share/rules')
}

export function saveShareRule(data: Partial<ResourceShareRule>) {
  return data.ruleId
    ? request.put<number>('/emgResourceKnowledge/share/rules', data)
    : request.post<number>('/emgResourceKnowledge/share/rules', data)
}

export function deleteShareRule(id: number) {
  return request.delete<void>(`/emgResourceKnowledge/share/rules/${id}`)
}

export function listShareRecords(
  direction?: 'OUTBOUND' | 'INBOUND' | 'ALL',
  keyword?: string,
  status?: string,
) {
  const query = new URLSearchParams()
  if (direction) query.set('direction', direction)
  if (keyword?.trim()) query.set('keyword', keyword.trim())
  if (status?.trim()) query.set('status', status.trim())
  return request.get<ResourceShareRecord[]>(`/emgResourceKnowledge/share/records${qs(query)}`)
}

export function ackShareRecord(recordId: number) {
  return request.post<void>(`/emgResourceKnowledge/share/records/${recordId}/ack`)
}

export function exportShareResources(data: {
  materialIds: number[]
  target: string
  channel: string
  mode: string
  format: string
}) {
  return request.downloadPost('/emgResourceKnowledge/share/export', data)
}

/** 共享目标目录：平台内机构 + 预置/自建外部协作单位 */
export interface ShareTargetDirectory {
  internalOrgs: Array<{ targetName: string; orgId: number; group: 'INTERNAL' }>
  externalTargets: Array<{
    targetId: number
    targetName: string
    targetType: string
    channelDefault: string
    contactInfo: string | null
    group: 'EXTERNAL'
  }>
}

export function getShareTargets() {
  return request.get<ShareTargetDirectory>('/emgResourceKnowledge/share/targets')
}

export function saveShareTarget(data: {
  targetName: string
  targetType?: string
  channelDefault?: string
  contactInfo?: string
}) {
  return request.post<number>('/emgResourceKnowledge/share/targets', data)
}

/** 一键发起共享：逐目标推送并落共享台账 */
export function pushShareResources(data: {
  materialIds: number[]
  targets: Array<{ targetName: string; targetOrgId?: number; targetType?: string }>
  channel?: string
  remark?: string
}) {
  return request.post<{
    records: Array<{ recordId: number; target: string; status: string }>
    sent: number
    simulated: number
    failed: number
  }>('/emgResourceKnowledge/share/push', data)
}

export function generateShareText(data: {
  materialIds: number[]
  target?: string
  channel?: string
}) {
  return request.post<string>('/emgResourceKnowledge/share/text', data)
}
