import request from '@/utils/request'
import type {
  AnalysisRequest,
  AnalysisResult,
  EventStatQuery,
  EventStatRow,
  PageResult,
  Report,
  ReportEditRequest,
  ReportPageQuery,
  StatGroupRow,
  StatOptions,
  StatRegionRisk,
  StatReportPreview,
  StatReportRequest,
  StatSummary,
  StatTrendPoint,
  VisualPanorama,
  VisualRegion,
} from '@/types/visualization'

// ------------------------------------------------------------------ 统计

export function getVisualStatOptions() {
  return request.get<StatOptions>('/emgVisualStat/options')
}

export function getStatSummary(data: EventStatQuery) {
  return request.post<StatSummary>('/emgVisualStat/summary', data)
}

export function getStatTrend(data: EventStatQuery) {
  return request.post<StatTrendPoint[]>('/emgVisualStat/trend', data)
}

export function getStatGroup(data: EventStatQuery) {
  return request.post<StatGroupRow[]>('/emgVisualStat/group', data)
}

export function getRegionRisk(data: EventStatQuery) {
  return request.post<StatRegionRisk[]>('/emgVisualStat/region-risk', data)
}

export function pageStatEvents(data: EventStatQuery, pageNum = 1, pageSize = 20) {
  return request.post<PageResult<EventStatRow>>(
    `/emgVisualStat/events/page?pageNum=${pageNum}&pageSize=${pageSize}`,
    data,
  )
}

export function exportStatExcel(data: EventStatQuery) {
  return request.downloadPost('/emgVisualStat/export', data)
}

// ------------------------------------------------------------------ 数据分析

export function analyzeVisual(data: AnalysisRequest) {
  return request.post<AnalysisResult>('/emgVisualAnalysis/analyze', data)
}

// ------------------------------------------------------------------ 综合态势全景

/** 跨模块宏观概览：物资预警、已审队伍、已发布预案、本年评估均分 */
export function getVisualPanorama() {
  return request.get<VisualPanorama>('/emgVisualDashboard/panorama')
}

// ------------------------------------------------------------------ 区域坐标

export function listVisualRegions() {
  return request.get<VisualRegion[]>('/emgVisualRegion/list')
}

/** 跨模块标准区域只读选项：预案、事件、值班等业务角色登录即可读取 */
export function listVisualRegionOptions() {
  return request.get<VisualRegion[]>('/emgVisualRegion/options')
}

export function addVisualRegion(data: Partial<VisualRegion>) {
  return request.post<number>('/emgVisualRegion', data)
}

export function editVisualRegion(id: number, data: Partial<VisualRegion>) {
  return request.put<number>(`/emgVisualRegion/${id}`, data)
}

export function deleteVisualRegion(id: number) {
  return request.delete<void>(`/emgVisualRegion/${id}`)
}

// ------------------------------------------------------------------ 报告

export function pageReports(data: ReportPageQuery) {
  return request.post<PageResult<Report>>('/emgReport/page', data)
}

export function getReport(id: number) {
  return request.get<Report>(`/emgReport/${id}`)
}

export function generateReport(data: {
  reportType?: string
  taskId?: number
  eventId?: number
  title?: string
  summary?: string
}) {
  return request.post<number>('/emgReport', data)
}

export function updateReport(id: number, data: ReportEditRequest) {
  return request.put<void>(`/emgReport/${id}`, data)
}

/** 按最新评估结果/再现节点重同步草稿 */
export function resyncReport(id: number) {
  return request.post<void>(`/emgReport/${id}/resync`)
}

/** 删除草稿报告（级联清理报告附件） */
export function deleteReportDraft(id: number) {
  return request.delete<void>(`/emgReport/${id}`)
}

export function submitReport(id: number, note?: string) {
  return request.post<void>(`/emgReport/${id}/submit`, note ? { note } : {})
}

export function confirmReport(id: number, note: string, archiveNow = false) {
  return request.post<void>(`/emgReport/${id}/confirm`, { note, archiveNow })
}

export function revokeReport(id: number) {
  return request.post<void>(`/emgReport/${id}/revoke`)
}

export function archiveReport(id: number) {
  return request.post<void>(`/emgReport/${id}/archive`)
}

export function exportReportWord(id: number) {
  return request.download(`/emgReport/${id}/export/word`)
}

/** 导出正式 PDF 存档文件 */
export function exportReportPdf(id: number) {
  return request.download(`/emgReport/${id}/export/pdf`)
}

export function getReportPrint(id: number) {
  return request.get<Report & { orgName: string; printedAt: string }>(`/emgReport/${id}/print`)
}

export function uploadExternalReport(data: FormData) {
  return request.upload<number>('/emgReport/upload', data)
}

export function replaceExternalReportFile(id: number, file: File) {
  const form = new FormData()
  form.append('file', file)
  return request.upload<void>(`/emgReport/${id}/replace-file`, form)
}

export function downloadAttachment(attachmentId: number) {
  return request.download(`/emgAttachment/${attachmentId}/download`)
}

export function previewStatReport(data: StatReportRequest) {
  return request.post<StatReportPreview>('/emgReport/stat/preview', data)
}

export function exportStatReport(data: StatReportRequest) {
  return request.downloadPost('/emgReport/stat/export', data)
}
