import request from '@/utils/request'
import type {
  DirectCompareResult,
  DrillFinishPayload,
  DrillRectifyPayload,
  DrillStaffOption,
  ExecutionFeedbackPayload,
  PlanAttachment,
  PlanBasisDoc,
  PlanCase,
  PlanCompareResult,
  PlanDisposalAdjustRequest,
  PlanDoc,
  PlanDrill,
  PlanEvent,
  PlanEventDetail,
  PlanEventLog,
  PlanEventMatches,
  PlanEventStats,
  PlanLinkOptions,
  PlanReview,
  PlanScopeSummary,
  PlanSetting,
  PlanSimulatePushRequest,
  PlanSimulatePushResult,
  PlanSummary,
  PlanSynergyLink,
  PlanTemplate,
  PlanTemplateApply,
  PlanTemplateApplyStats,
  PlanTemplateBackupListResult,
  PlanTemplateFeedback,
  PlanTemplateLog,
  PlanTemplateRule,
  PlanTemplateValidationResult,
  PlanVersion,
} from '@/types/plan'

function qs(query: URLSearchParams) {
  const text = query.toString()
  return text ? `?${text}` : ''
}

// ------------------------------------------------------------------ 总览与配置

export function getPlanSummary() {
  return request.get<PlanSummary>('/emgPlanOverview/summary')
}

export function getPlanSetting() {
  return request.get<PlanSetting>('/emgPlanSetting')
}

export function savePlanSetting(data: PlanSetting) {
  return request.put<void>('/emgPlanSetting', data)
}

// ------------------------------------------------------------------ 参考文件

export function listPlanRefDocs(params: { keyword?: string; status?: string } = {}) {
  const query = new URLSearchParams()
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.status) query.set('status', params.status)
  return request.get<PlanBasisDoc[]>(`/emgPlanRefDoc/list${qs(query)}`)
}

export function getPlanRefDoc(id: number) {
  return request.get<PlanBasisDoc>(`/emgPlanRefDoc/${id}`)
}

export function addPlanRefDoc(data: PlanBasisDoc) {
  return request.post<number>('/emgPlanRefDoc', data)
}

export function editPlanRefDoc(data: PlanBasisDoc) {
  return request.put<number>('/emgPlanRefDoc', data)
}

export function deletePlanRefDoc(id: number) {
  return request.delete<void>(`/emgPlanRefDoc/${id}`)
}

// ------------------------------------------------------------------ 预案模板

export function listPlanTemplates(params: {
  keyword?: string
  eventType?: string
  category?: string
  status?: string
} = {}) {
  const query = new URLSearchParams()
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.eventType) query.set('eventType', params.eventType)
  if (params.category) query.set('category', params.category)
  if (params.status) query.set('status', params.status)
  return request.get<PlanTemplate[]>(`/emgPlanTemplate/list${qs(query)}`)
}

export function getPlanLinkOptions() {
  return request.get<PlanLinkOptions>('/emgPlanTemplate/link-options')
}

export function getPlanTemplate(id: number) {
  return request.get<PlanTemplate>(`/emgPlanTemplate/${id}`)
}

export function addPlanTemplate(data: PlanTemplate, publishNow = false) {
  return request.post<number>(`/emgPlanTemplate${publishNow ? '?publishNow=true' : ''}`, data)
}

export function editPlanTemplate(data: PlanTemplate, publishNow = false) {
  return request.put<number>(`/emgPlanTemplate${publishNow ? '?publishNow=true' : ''}`, data)
}

export function deletePlanTemplate(id: number) {
  return request.delete<void>(`/emgPlanTemplate/${id}`)
}

export function publishPlanTemplate(id: number, effectiveDate?: string) {
  return request.post<void>(`/emgPlanTemplate/${id}/publish`, { effectiveDate })
}

export function disablePlanTemplate(id: number) {
  return request.post<void>(`/emgPlanTemplate/${id}/disable`)
}

export function listPlanTemplateLogs(id: number) {
  return request.get<PlanTemplateLog[]>(`/emgPlanTemplate/${id}/logs`)
}

export function exportPlanTemplateLogs(id: number) {
  return request.download(`/emgPlanTemplate/${id}/logs/export`)
}

export function listPlanTemplateFeedbacks(id: number) {
  return request.get<PlanTemplateFeedback[]>(`/emgPlanTemplate/${id}/feedbacks`)
}

export function addPlanTemplateFeedback(id: number, data: PlanTemplateFeedback) {
  return request.post<void>(`/emgPlanTemplate/${id}/feedback`, data)
}

export function listPlanTemplateApplies(params: { status?: string; templateId?: number; keyword?: string } = {}) {
  const query = new URLSearchParams()
  if (params.status) query.set('status', params.status)
  if (params.templateId) query.set('templateId', String(params.templateId))
  if (params.keyword) query.set('keyword', params.keyword)
  return request.get<PlanTemplateApply[]>(`/emgPlanTemplate/apply/list${qs(query)}`)
}

export function getPlanTemplateApplyStats() {
  return request.get<PlanTemplateApplyStats>('/emgPlanTemplate/apply/stats')
}

export function getPlanTemplateApply(id: number) {
  return request.get<PlanTemplateApply>(`/emgPlanTemplate/apply/${id}`)
}

export function createPlanTemplateApply(data: {
  templateId: number
  applicantUnit: string
  usageScene: string
  validUntil: string
}) {
  return request.post<number>('/emgPlanTemplate/apply', data)
}

export function updatePlanTemplateApplyValidity(id: number, data: { validUntil: string; remark?: string }) {
  return request.put<void>(`/emgPlanTemplate/apply/${id}/validity`, data)
}

export function withdrawPlanTemplateApply(id: number) {
  return request.post<void>(`/emgPlanTemplate/apply/${id}/withdraw`)
}

export function listPlanTemplateRules() {
  return request.get<PlanTemplateRule[]>('/emgPlanTemplate/rules')
}

export function addPlanTemplateRule(data: PlanTemplateRule) {
  return request.post<number>('/emgPlanTemplate/rules', data)
}

export function editPlanTemplateRule(data: PlanTemplateRule) {
  return request.put<number>('/emgPlanTemplate/rules', data)
}

export function deletePlanTemplateRule(ruleId: number) {
  return request.delete<void>(`/emgPlanTemplate/rules/${ruleId}`)
}

export function validatePlanTemplate(id: number) {
  return request.post<PlanTemplateValidationResult>(`/emgPlanTemplate/${id}/validate`)
}

export function listPlanTemplateBackups(templateId?: number) {
  const query = new URLSearchParams()
  if (templateId) query.set('templateId', String(templateId))
  return request.get<PlanTemplateBackupListResult>(`/emgPlanTemplate/backups${qs(query)}`)
}

export function backupPlanTemplate(id: number) {
  return request.post<number>(`/emgPlanTemplate/${id}/backup`)
}

export function restorePlanTemplateBackup(backupId: number) {
  return request.post<void>(`/emgPlanTemplate/backups/${backupId}/restore`)
}

export function downloadPlanTemplateBackup(backupId: number) {
  return request.download(`/emgPlanTemplate/backups/${backupId}/download`)
}

// ------------------------------------------------------------------ 预案

export function listPlanDocs(params: {
  keyword?: string
  category?: string
  eventType?: string
  level?: string
  status?: string
  reviewDueOnly?: boolean
} = {}) {
  const query = new URLSearchParams()
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.category) query.set('category', params.category)
  if (params.eventType) query.set('eventType', params.eventType)
  if (params.level) query.set('level', params.level)
  if (params.status) query.set('status', params.status)
  if (params.reviewDueOnly) query.set('reviewDueOnly', 'true')
  return request.get<PlanDoc[]>(`/emgPlanDoc/list${qs(query)}`)
}

export function getPlanDoc(id: number) {
  return request.get<PlanDoc>(`/emgPlanDoc/${id}`)
}

export function addPlanDoc(data: PlanDoc) {
  return request.post<number>('/emgPlanDoc', data)
}

export function editPlanDoc(data: PlanDoc) {
  return request.put<number>('/emgPlanDoc', data)
}

export function deletePlanDoc(id: number, reason?: string) {
  const query = new URLSearchParams()
  if (reason?.trim()) query.set('reason', reason.trim())
  return request.delete<void>(`/emgPlanDoc/${id}${qs(query)}`)
}

export function submitPlanDoc(id: number) {
  return request.post<void>(`/emgPlanDoc/${id}/submit`)
}

export function withdrawPlanDoc(id: number) {
  return request.post<void>(`/emgPlanDoc/${id}/withdraw`)
}

export function approvePlanDoc(
  id: number,
  approved: boolean,
  remark?: string,
  options?: { publishNow?: boolean; effectiveDate?: string },
) {
  return request.post<void>(`/emgPlanDoc/${id}/approve`, {
    approved,
    remark,
    publishNow: options?.publishNow,
    effectiveDate: options?.effectiveDate,
  })
}

export function publishPlanDoc(id: number, effectiveDate?: string) {
  return request.post<void>(`/emgPlanDoc/${id}/publish`, { effectiveDate })
}

export function abolishPlanDoc(id: number, reason: string) {
  return request.post<void>(`/emgPlanDoc/${id}/abolish`, { reason })
}

export function reviewPlanDoc(id: number, remark?: string) {
  return request.post<void>(`/emgPlanDoc/${id}/review`, { remark })
}

/**
 * 上级对下级预案下发指导意见（只写意见并站内信通知下级，绝不改下级预案状态）。
 */
export function submitPlanGuidance(id: number, comment: string) {
  return request.post<number>(`/emgPlanDoc/${id}/guidance`, { comment })
}

/** 查询预案的上级指导意见 */
export function listPlanGuidances(id: number) {
  return request.get<PlanGuidance[]>(`/emgPlanDoc/${id}/guidances`)
}

/** 上级指导意见记录 */
export interface PlanGuidance {
  reviewId: number
  orgId: number
  planId: number
  reviewType: string
  superiorOrgId: number | null
  superiorOrgName: string | null
  reviewerName: string | null
  opinion: string | null
  reviewDate: string | null
  createTime: string
}

export function listPlanVersions(id: number) {
  return request.get<PlanVersion[]>(`/emgPlanDoc/${id}/versions`)
}

export function exportPlanDocs(params: {
  keyword?: string
  category?: string
  eventType?: string
  level?: string
  status?: string
} = {}) {
  const query = new URLSearchParams()
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.category) query.set('category', params.category)
  if (params.eventType) query.set('eventType', params.eventType)
  if (params.level) query.set('level', params.level)
  if (params.status) query.set('status', params.status)
  return request.download(`/emgPlanDoc/export${qs(query)}`)
}

export function createPlanFromTemplate(data: PlanDoc) {
  return request.post<number>('/emgPlanDoc/from-template', data)
}

export function batchGeneratePlans(data: {
  templateId: number
  region?: string
  roads: string[]
  directions: string[]
}) {
  return request.post<number[]>('/emgPlanDoc/batch-generate', data)
}

export function matchPlanDocs(params: {
  category?: string
  level?: string
  impact?: string
  impactScope?: string
  road?: string
  region?: string
  keyword?: string
}) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value) query.set(key, value)
  })
  return request.get<Array<{ plan: PlanDoc; score: number }>>(`/emgPlanDoc/match${qs(query)}`)
}

// ------------------------------------------------------------------ 事件与方案

export function listPlanEvents(params: {
  status?: string
  category?: string
  keyword?: string
} = {}) {
  const query = new URLSearchParams()
  if (params.status) query.set('status', params.status)
  if (params.category) query.set('category', params.category)
  if (params.keyword) query.set('keyword', params.keyword)
  return request.get<PlanEvent[]>(`/emgPlanEvent/list${qs(query)}`)
}

export function getPlanEvent(id: number) {
  return request.get<PlanEventDetail>(`/emgPlanEvent/${id}`)
}

/** 机构协同联动参考：命中项排在最前（matched=true） */
export function listPlanSynergyLinks(eventId: number) {
  return request.get<PlanSynergyLink[]>(`/emgPlanEvent/${eventId}/synergy-links`)
}

export function getPlanScopeSummary() {
  return request.get<PlanScopeSummary>('/emgPlanEvent/scope-summary')
}

/** 事件数量轻量统计，KPI 直接取数，不再拉全量事件 */
export function getPlanEventStats() {
  return request.get<PlanEventStats>('/emgPlanEvent/stats')
}

export function addPlanEvent(data: PlanEvent) {
  return request.post<number>('/emgPlanEvent', data)
}

/** 开发/演示环境模拟外部推送：复用外部事件入站与自动生成初稿逻辑 */
export function simulateExternalPush(data?: PlanSimulatePushRequest) {
  return request.post<PlanSimulatePushResult>('/emgPlanEvent/simulate-external-push', data ?? {})
}

export function editPlanEvent(id: number, data: PlanEvent) {
  return request.put<void>(`/emgPlanEvent/${id}`, data)
}

export function confirmPlanEvent(id: number, level?: string, impactDegree?: string) {
  return request.post<void>(`/emgPlanEvent/${id}/confirm`, { level, impactDegree })
}

export function getPlanEventMatches(id: number) {
  return request.get<PlanEventMatches>(`/emgPlanEvent/${id}/matches`)
}

export function generatePlanDisposal(
  id: number,
  payload: { planId?: number | null; templateId?: number | null },
) {
  return request.post<number>(`/emgPlanEvent/${id}/generate`, payload)
}

export function adjustPlanDisposal(id: number, payload: PlanDisposalAdjustRequest | string) {
  const body = typeof payload === 'string' ? { note: payload } : payload
  return request.post<void>(`/emgPlanEvent/${id}/adjust`, body)
}

export function pushPlanEvent(id: number, note?: string) {
  return request.post<string>(`/emgPlanEvent/${id}/push`, { note })
}

export function closePlanEvent(id: number, confirmOutcome = false) {
  return request.post<void>(`/emgPlanEvent/${id}/close`, { confirmOutcome })
}

export function startPlanEvent(id: number, note?: string) {
  return request.post<void>(`/emgPlanEvent/${id}/start`, note ? { note } : {})
}

export function cancelPlanEvent(id: number, reason: string) {
  return request.post<void>(`/emgPlanEvent/${id}/cancel`, { reason })
}

export function deletePlanEvent(id: number) {
  return request.delete<void>(`/emgPlanEvent/${id}`)
}

export function listPlanEventTimeline(id: number) {
  return request.get<PlanEventLog[]>(`/emgPlanEvent/${id}/timeline`)
}

export function listPlanEventReviews(id: number) {
  return request.get<PlanReview[]>(`/emgPlanEvent/${id}/reviews`)
}

export function addPlanReview(data: PlanReview) {
  return request.post<number>('/emgPlanEvent/review', data)
}

export function planEventToCase(id: number) {
  return request.post<number>(`/emgPlanEvent/${id}/to-case`)
}

export function planEventToTemplate(id: number) {
  return request.post<number>(`/emgPlanEvent/${id}/to-template`)
}

export function recordExecutionFeedback(id: number, data: ExecutionFeedbackPayload) {
  return request.post<void>(`/emgPlanEvent/${id}/execution-feedback`, data)
}

export function comparePlanEvent(id: number, caseId?: number) {
  const query = new URLSearchParams()
  if (caseId) query.set('caseId', String(caseId))
  return request.get<PlanCompareResult>(`/emgPlanEvent/${id}/compare${qs(query)}`)
}

export function compareDirect(planId: number, caseId: number) {
  const query = new URLSearchParams()
  query.set('planId', String(planId))
  query.set('caseId', String(caseId))
  return request.get<DirectCompareResult>(`/emgPlanEvent/compare-direct${qs(query)}`)
}

export function exportCompareDirect(planId: number, caseId: number) {
  const query = new URLSearchParams()
  query.set('planId', String(planId))
  query.set('caseId', String(caseId))
  return request.download(`/emgPlanEvent/compare-direct/export${qs(query)}`)
}

export function exportPlanEventTrace(id: number) {
  return request.download(`/emgPlanEvent/${id}/trace/export`)
}

// ------------------------------------------------------------------ 案例库

export function listPlanCases(params: { keyword?: string; eventType?: string } = {}) {
  const query = new URLSearchParams()
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.eventType) query.set('eventType', params.eventType)
  return request.get<PlanCase[]>(`/emgPlanCase/list${qs(query)}`)
}

export function getPlanCase(id: number) {
  return request.get<PlanCase>(`/emgPlanCase/${id}`)
}

export function addPlanCase(data: PlanCase) {
  return request.post<number>('/emgPlanCase', data)
}

export function editPlanCase(data: PlanCase) {
  return request.put<number>('/emgPlanCase', data)
}

export function deletePlanCase(id: number) {
  return request.delete<void>(`/emgPlanCase/${id}`)
}

export function exportPlanCases(params: { keyword?: string; eventType?: string } = {}) {
  const query = new URLSearchParams()
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.eventType) query.set('eventType', params.eventType)
  return request.download(`/emgPlanCase/export${qs(query)}`)
}

// ------------------------------------------------------------------ 演练与培训

export interface PlanDrillQuery {
  status?: string
  planId?: number
  drillType?: string
  rectifyStatus?: string
  startDate?: string
  endDate?: string
  keyword?: string
}

function drillQuery(params: PlanDrillQuery = {}) {
  const query = new URLSearchParams()
  if (params.status) query.set('status', params.status)
  if (params.planId) query.set('planId', String(params.planId))
  if (params.drillType) query.set('drillType', params.drillType)
  if (params.rectifyStatus) query.set('rectifyStatus', params.rectifyStatus)
  if (params.startDate) query.set('startDate', params.startDate)
  if (params.endDate) query.set('endDate', params.endDate)
  if (params.keyword) query.set('keyword', params.keyword)
  return qs(query)
}

export function listPlanDrills(params: PlanDrillQuery = {}) {
  return request.get<PlanDrill[]>(`/emgPlanDrill/list${drillQuery(params)}`)
}

export function exportPlanDrills(params: PlanDrillQuery = {}) {
  return request.download(`/emgPlanDrill/export${drillQuery(params)}`)
}

export function getDrillStaffOptions() {
  return request.get<DrillStaffOption[]>('/emgPlanDrill/staff-options')
}

export function addPlanDrill(data: PlanDrill) {
  return request.post<number>('/emgPlanDrill', data)
}

export function editPlanDrill(data: PlanDrill) {
  return request.put<number>('/emgPlanDrill', data)
}

export function finishPlanDrill(id: number, data: DrillFinishPayload) {
  return request.post<void>(`/emgPlanDrill/${id}/finish`, data)
}

export function rectifyPlanDrill(id: number, data: DrillRectifyPayload) {
  return request.post<void>(`/emgPlanDrill/${id}/rectify`, data)
}

export function revisePlanFromDrill(id: number) {
  return request.post<number>(`/emgPlanDrill/${id}/revise-plan`)
}

export function cancelPlanDrill(id: number) {
  return request.post<void>(`/emgPlanDrill/${id}/cancel`)
}

export function deletePlanDrill(id: number) {
  return request.delete<void>(`/emgPlanDrill/${id}`)
}

// ------------------------------------------------------------------ 附件

export function listPlanAttachments(bizType: string, bizId: number) {
  return request.get<PlanAttachment[]>(
    `/emgPlanAttachment?bizType=${encodeURIComponent(bizType)}&bizId=${bizId}`,
  )
}

export function uploadPlanAttachment(
  bizType: string,
  bizId: number,
  file: File,
  category?: string,
) {
  const form = new FormData()
  form.append('file', file)
  const cat = category ? `&category=${encodeURIComponent(category)}` : ''
  return request.upload<number>(
    `/emgPlanAttachment?bizType=${encodeURIComponent(bizType)}&bizId=${bizId}${cat}`,
    form,
  )
}

export function downloadPlanAttachment(id: number) {
  return request.download(`/emgPlanAttachment/${id}/download`)
}

export function previewPlanAttachment(id: number) {
  return request.download(`/emgPlanAttachment/${id}/preview`)
}

export function deletePlanAttachment(id: number) {
  return request.delete<void>(`/emgPlanAttachment/${id}`)
}
