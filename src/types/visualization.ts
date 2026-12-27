// 数据可视化模块的请求与响应类型，与后端 4.8 节接口对应。

export type StatRange =
  | 'LAST_12_MONTHS'
  | 'LAST_6_MONTHS'
  | 'THIS_YEAR'
  | 'YEAR'
  | 'THIS_QUARTER'
  | 'CUSTOM'
  | 'ALL'

export type StatGroupBy =
  | 'TYPE'
  | 'TIME'
  | 'REGION'
  | 'LEVEL'
  | 'TIME_TYPE'
  | 'REGION_LEVEL'
  | 'TYPE_LOSS'
  | 'HOUR'

export interface StatFilter {
  range: StatRange
  year?: number
  customRange?: [string, string] | null
  category: string
  level: string
  region: string
  road?: string
}

export interface EventStatQuery {
  from?: string
  to?: string
  category?: string
  level?: string
  region?: string
  lossBand?: string
  road?: string
  includeHistory?: boolean
  granularity?: string
  groupBy?: string
  /** 仅统计较大及以上（Ⅰ/Ⅱ/Ⅲ级）事件 */
  majorOnly?: boolean
}

export interface StatSummary {
  eventCount: number
  majorCount: number
  avgReportMinutes: number | null
  avgArriveMinutes: number | null
  avgDisposeMinutes: number | null
  directLoss: number
  indirectLoss: number
  disposalCost: number
  casualtyCount: number
  effectCoverageRate: number | null
  outcomeSampleCount: number
  reportSampleCount: number
  arriveSampleCount: number
  disposeSampleCount: number
  lossSampleCount: number
  costSampleCount: number
  effectTaskCount: number
}

export interface StatTrendPoint {
  period: string
  eventCount: number
  majorCount: number
  avgReportMinutes: number | null
  avgDisposeMinutes: number | null
}

export interface StatGroupRow {
  group: string
  subGroup: string | null
  eventCount: number
  majorCount: number
  directLoss: number
  disposalCost: number
  avgReportMinutes: number | null
  avgDisposeMinutes: number | null
  casualtyCount: number
}

export interface StatRegionRisk {
  region: string
  eventCount: number
  majorCount: number
  directLoss: number
  riskIndex: number
  riskLevel: string
  topCategory: string | null
}

export interface EventStatRow {
  eventId: number
  eventNo: string
  orgId: number
  orgName: string
  title: string
  category: string
  level: string | null
  region: string | null
  road: string | null
  status: string
  occurredAt: string
  reportedAt: string | null
  arrivedAt: string | null
  recoveredAt: string | null
  closedAt: string | null
  directLoss: number | null
  longitude?: number | null
  latitude?: number | null
  isHistory: number
  outcomeStatus: string
}

export interface StatOptions {
  categories: string[]
  levels: string[]
  regions: string[]
  roads?: string[]
}

export interface PageResult<T> {
  records: T[]
  total: number
}

export interface MetricCompare {
  key: string
  label: string
  unit: string
  /** 可空：无样本时后端返回 null，前端必须显示「—」而非 0 */
  currentValue: number | null
  baselineValue: number | null
  diff: number | null
  changeRate: number | null
  newAdded: boolean | null
}

export interface AnalysisRequest {
  currentFrom: string
  currentTo: string
  baselineFrom: string
  baselineTo: string
  dimension: 'TYPE' | 'TIME' | 'REGION' | 'LEVEL' | 'ORG' | 'LOSS'
}

export interface AnalysisGroupRow {
  group: string
  currentCount: number
  baselineCount: number
  diff: number
  changeRate: number | null
  newAdded: boolean | null
}

export interface TrendForecastPoint {
  period: string
  actual: number | null
  forecast: number | null
  /** 线性回归趋势拟合值（含未来 3 个月外推），样本不足时后端返回 null */
  regression?: number | null
}

/** 最小二乘线性回归趋势摘要，有效样本不足 2 个月时后端返回 null */
export interface RegressionSummary {
  slope: number
  intercept: number
  r2: number
  direction: string
  sampleMonths: number
}

export interface StructureChange {
  group: string
  currentRate: number | null
  baselineRate: number | null
  newType: boolean
}

export interface RegionTrend {
  region: string
  currentRisk: number
  baselineRisk: number
  change: number
  trend: string
}

export interface SpatialDiffusionItem {
  region: string
  currentCount: number
  baselineCount: number
  currentShare: number | null
  baselineShare: number | null
  shareChange: number | null
  status: string
  advice: string
}

export interface AnalysisResult {
  metrics: MetricCompare[]
  groupCompare: AnalysisGroupRow[]
  trend: TrendForecastPoint[]
  structure: StructureChange[]
  regionTrend: RegionTrend[]
  conclusions: string[]
  forecastMethod: string
  /** 线性回归趋势摘要，样本不足时为 null */
  regression?: RegressionSummary | null
  /** 未来 1-3 个月短期高发预测 */
  shortTermForecast?: Record<string, unknown> | null
  /** 空间区域扩散趋势分析 */
  spatialDiffusion?: SpatialDiffusionItem[] | null
}

export interface BaseMapMarker {
  id: number | string
  lng: number
  lat: number
  shape?: 'pin' | 'dot' | 'bubble'
  color?: string
  size?: number
  html?: string
  label?: string
  sub?: string
  meta?: string
  tooltipHtml?: string
  /** 事件点是否带脉冲强调（较大及以上事件） */
  pulse?: boolean
  data?: unknown
}

/** ECharts 原生 geo 热力图点位：value 为真实事件权重 */
export interface GeoHeatPoint {
  name: string
  lng: number
  lat: number
  value: number
  sub?: string
}

/** 综合态势「应急资源与体系全景」跨模块指标 */
export interface VisualPanorama {
  orgCount?: number
  materialWarningCount?: number
  approvedTeamCount?: number
  publishedPlanCount?: number
  yearAvgScore?: number | null
  yearEvalCount?: number
}

export interface VisualRegion {
  regionId: number
  orgId: number
  regionName: string
  road: string | null
  cityName: string | null
  lng: number
  lat: number
  sortOrder: number
}

export interface ReportVersion {
  versionId: number
  versionNo: number
  title: string
  summary: string | null
  contentJson: string | null
  changeNote: string | null
  editorName: string | null
  editedAt: string | null
}

export interface Report {
  reportId: number
  reportNo: string
  orgId: number
  reportType: string
  title: string
  period: string | null
  relatedType: string | null
  relatedId: number | null
  status: string
  summary: string | null
  contentJson: string | null
  dataStatusJson: string | null
  source: string
  authorName: string | null
  confirmedAt: string | null
  confirmNote: string | null
  archivedAt: string | null
  versionNo: number
  fileAttachmentId: number | null
  orgName?: string
  relatedLabel?: string
  printedAt?: string
  createTime?: string
  updateTime?: string
  versions?: ReportVersion[]
  attachments?: Array<{
    attachmentId: number
    fileName: string
    fileSize: number
    uploadUserName?: string
  }>
}

export interface ReportTable {
  title: string
  headers: string[]
  rows: string[][]
}

export interface ReportContent {
  conclusion: string[]
  problems: string[]
  suggestions: string[]
  tables: ReportTable[]
}

export interface ReportPageQuery {
  keyword?: string
  reportType?: string
  status?: string
  pageNum?: number
  pageSize?: number
}

export interface ReportEditRequest {
  title: string
  summary: string
  content: ReportContent
  changeNote: string
}

export interface StatReportRequest {
  template: 'STAT_MONTH' | 'STAT_YEAR' | 'STAT_REGION' | 'STAT_CUSTOM'
  period?: string
  from?: string
  to?: string
  dimension?: string
  metrics?: string[]
  region?: string
  category?: string
  level?: string
  format?: 'EXCEL' | 'WORD' | 'PDF'
}

export interface StatReportPreview {
  title: string
  period: string
  headers: string[]
  rows: (string | number)[][]
  totalRow: (string | number)[]
  orgName: string
  compiledAt: string
}
