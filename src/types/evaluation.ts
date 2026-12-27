export type EvalType = 'SYSTEM' | 'CAPABILITY' | 'PLAN' | 'EFFECT' | 'LOSS'

export type EvalScoreType = 'MANUAL' | 'GRADE' | 'CHECKLIST' | 'FORMULA'

export interface EvalGradeOption {
  name: string
  score?: number
  min?: number
}

export interface EvalIndicator {
  indicatorId?: number
  systemId?: number
  parentId?: number
  level: 1 | 2
  indicatorName: string
  weight: number
  scoreType: EvalScoreType
  calcCode?: string | null
  gradeOptions?: string | null
  standardDesc?: string | null
  evidenceRequired?: number
  sortOrder?: number
  children?: EvalIndicator[]
  localId?: string
}

export interface EvalIndicatorSystem {
  systemId?: number
  evalType: EvalType
  orgId?: number
  systemName: string
  versionNo?: number
  cycleType?: string | null
  gradeConfig?: string | null
  status?: string
  description?: string | null
  dimensions?: EvalIndicator[]
  createTime?: string
  updateTime?: string
}

export interface EvalSetting {
  settingId?: number
  orgId?: number
  cycleType: 'YEAR' | 'HALF_YEAR' | 'QUARTER'
  effectRequiredLevels: string
  lossRequiredLevels: string
  evalDeadlineDays: number
  arriveTargetMinutes?: string | null
  staffStandardCount: number
  laborPrice: number
  vehiclePrice: number
  equipmentPrice: number
  planLowScoreLine: number
}

export interface EvalTask {
  taskId?: number
  taskNo?: string
  evalType: EvalType
  orgId?: number
  objectType?: string
  objectId?: number
  objectName?: string
  period?: string | null
  eventId?: number | null
  planId?: number | null
  title: string
  status: string
  replayStatus?: string
  indicatorSystemId?: number | null
  totalScore?: number | null
  grade?: string | null
  harmLevel?: string | null
  conclusion?: string | null
  problems?: string | null
  suggestions?: string | null
  deadline?: string | null
  costStatus?: string | null
  lossStatus?: string | null
  evaluatorName?: string | null
  evaluatedAt?: string | null
  confirmedAt?: string | null
  cancelReason?: string | null
  reportId?: number | null
  replayReportId?: number | null
  orgName?: string | null
  overdue?: boolean | null
  eventLevel?: string | null
  eventOccurredAt?: string | null
  eventClosedAt?: string | null
  relatedLossStatus?: string | null
  createTime?: string
}

export type EvalReplayStage = 'REPORT' | 'TRANSFER' | 'DISPOSE' | 'COMMAND' | 'OTHER'

export type EvalReplayMediaType = 'TEXT' | 'AUDIO' | 'VIDEO' | 'IMAGE' | 'CHART'

export interface EvalReplayNode {
  nodeId?: number
  replayId?: number
  stage: EvalReplayStage
  nodeTime: string
  title: string
  detail?: string | null
  actor?: string | null
  durationMinutes?: number | null
  mediaType?: EvalReplayMediaType | null
  attachmentIds?: string | null
  isKey: number
  sourceType: 'AUTO' | 'MANUAL'
  sourceLogId?: number | null
  sortOrder?: number
}

export interface EvalReplayNodeRequest {
  taskId?: number
  stage?: EvalReplayStage
  nodeTime?: string
  title?: string
  detail?: string | null
  actor?: string | null
  mediaType?: EvalReplayMediaType
  attachmentIds?: string | null
  isKey?: number
}

export interface EvalReplay {
  replayId?: number
  eventId?: number
  taskId?: number
  orgId?: number
  status: 'EXTRACTED' | 'CONFIRMED'
  extractedAt?: string | null
  extractedBy?: number | null
  confirmedAt?: string | null
  reportId?: number | null
}

export interface EvalReplayEvent {
  eventId?: number
  eventNo?: string
  title?: string
  level?: string
  category?: string
  occurredAt?: string | null
  closedAt?: string | null
  status?: string
}

export interface EvalReplayDetail {
  task: EvalTask
  event: EvalReplayEvent | null
  replay: EvalReplay | null
  nodes: EvalReplayNode[]
  editable: boolean  /** 同事件已有已确认/出报告/归档任务，共享再现被锁定 */
  lockedByTask?: boolean
}

export interface EvalPage<T> {
  records: T[]
  total: number
}

export interface EvalTaskPageRequest {
  page?: number
  pageSize?: number
  evalType?: string
  status?: string
  period?: string
  objectName?: string
  replayStatus?: string
  overdue?: boolean
  keyword?: string
}

export interface EvalScore {
  scoreId?: number
  taskId?: number
  indicatorId: number
  autoValueText?: string | null
  autoScore?: number | null
  score?: number | null
  manualFlag: number
  overrideReason?: string | null
  notApplicable: number
  naReason?: string | null
  gradeLabel?: string | null
  targetText?: string | null
  actualText?: string | null
  diffText?: string | null
  evidenceAttachmentIds?: string | null
  remark?: string | null  /** 佐证材料数量（detail 返回，不入库） */
  evidenceCount?: number
}

export interface EvalIndicatorNode {
  indicatorId: number
  indicatorName: string
  level: number
  weight: number
  scoreType: EvalScoreType
  calcCode?: string | null
  gradeOptions?: string | null
  standardDesc?: string | null
  evidenceRequired?: number
  children?: EvalIndicatorNode[]
  score?: EvalScore | null
}

export interface EvalTaskDetail {
  task: EvalTask
  dimensions: EvalIndicatorNode[]
  scores: EvalScore[]
  editable: boolean
}

export interface EvalObject {
  objectType: string
  objectId: number
  name: string
  sub: string
}

export interface EvalOverview {
  total: number
  draft: number
  confirmed: number
  reported: number
  cancelled: number
  overdue: number
  byType: Record<string, number>
  byTypeAvg: Record<string, number | null>
  avgScore: number | null
  closedEvents: number
  shouldEvaluate: number
  confirmedEffect: number
  coverageRate: number | null
  /** 已核定灾害损失任务数（全量，不受前端分页限制） */
  lossConfirmed?: number
  /** 灾害损失总额（万元，全部损失明细合计，口径与损失明细页一致） */
  lossTotalAmount?: number | null
  /** 分机构评估对比排行（含下级视角自然展开） */
  orgRankings?: Array<{
    orgId?: number
    orgName: string
    total: number
    completed: number
    completionRate: number | null
    avgScore: number | null
    overdue: number
  }>
  /** 改进整改闭环率：转办保障任务总数、已完成数、闭环率、逾期数 */
  improvementSummary?: {
    total: number
    completed: number
    closureRate: number | null
    overdue: number
  }
}

export interface EvalScoreInput {
  indicatorId: number
  score?: number | null
  manualFlag?: number
  overrideReason?: string | null
  notApplicable?: number
  naReason?: string | null
  gradeLabel?: string | null
  targetText?: string | null
  actualText?: string | null
  diffText?: string | null
  evidenceAttachmentIds?: string | null
  remark?: string | null
}

export interface EvalScoreRequest {
  scores: EvalScoreInput[]
  conclusion?: string | null
  problems?: string | null
  suggestions?: string | null
}

export interface EvalCostItem {
  costItemId?: number
  taskId?: number
  eventId?: number
  orgId?: number
  category: string
  itemName: string
  spec?: string | null
  quantity: number
  unit?: string | null
  unitPrice: number
  amount: number
  sourceType?: 'AUTO' | 'MANUAL'
  sourceRef?: string | null
  editedFlag?: number
  note?: string | null
}

export interface EvalLossItem {
  lossItemId?: number
  taskId?: number
  eventId?: number
  category: string
  itemName: string
  degree?: string | null
  quantity: number
  unit?: string | null
  amount: number
  standardId?: number | null
  basis?: string | null
  note?: string | null
}

export interface EvalLossStandard {
  standardId?: number
  category: string
  itemName: string
  unit?: string | null
  unitAmount?: number | null
  basisDesc?: string | null
  status?: number
}

export interface EvalReward {
  rewardId?: number
  taskId?: number
  eventId?: number
  kind: 'REWARD' | 'DUTY'
  targetType: 'UNIT' | 'PERSON'
  /** 关联机构/部门/人员ID，手工录入自由文本时为 null */
  targetId?: number | null
  targetName: string
  deed: string
  basis?: string | null
  measure?: string | null
  status: 'PENDING' | 'CONFIRMED' | 'ADJUSTED' | 'REVOKED'
  reviewedBy?: number | null
  reviewedAt?: string | null
  createTime?: string
}

export interface EvalRewardLog {
  logId: number
  rewardId: number
  action: string
  statusFrom?: string | null
  statusTo?: string | null
  note?: string | null
  operator?: string | null
  logTime: string
}

export interface EvalOutcome {
  outcomeId?: number
  eventId?: number
  reportedAt?: string | null
  arrivedAt?: string | null
  recoveredAt?: string | null
  closedAt?: string | null
  deathCount?: number | null
  injuryCount?: number | null
  directLoss?: number | null
  indirectLoss?: number | null
  tollLoss?: number | null
  congestionKm?: number | null
  satisfaction?: number | null
}

/** 成本/损失核定操作日志 */
export interface EvalLossLog {
  logId: number
  taskId: number
  bizType: 'COST' | 'LOSS'
  action: 'SAVE' | 'CONFIRM' | 'REVOKE'
  statusFrom?: string | null
  statusTo?: string | null
  note?: string | null
  operator?: string | null
  logTime?: string | null
}

export interface EvalLossDetail {
  task: EvalTask
  event: EvalReplayEvent | null
  outcome: EvalOutcome | null
  costItems: EvalCostItem[]
  lossItems: EvalLossItem[]
  rewards: EvalReward[]
  costStatus: string
  lossStatus: string
  /** 直接经济损失（万元）：路产+车辆+伤亡，不含通行费/环境/社会 */
  directLossAmount: number
  /** 通行费损失（万元） */
  tollLossAmount: number
  /** 与后端 requireRewardWritable 口径一致，CONFIRMED 任务也可维护奖励 */
  rewardEditable: boolean
  costAmount: number
  lossAmount: number
  totalAmountWan: number
  costByCategory: Record<string, number>
  lossByCategory: Record<string, number>
  editable: boolean
}

/** 同事件处置效果摘要：奖励与责任页顶部展示，作为奖惩建议依据 */
export interface EvalEffectSummary {
  available: boolean
  eventId?: number | null
  taskId?: number
  taskNo?: string
  title?: string
  status?: string
  totalScore?: number | null
  grade?: string | null
  dimensions?: Array<{
    indicatorId?: number
    name: string
    weight?: number | null
    score?: number | null
    weak?: boolean
  }>
  weakDimensions?: string[]
  weakCount?: number
}

/** 依据处置效果评估自动生成的奖惩建议草案（不落库，人工确认后保存） */
export interface EvalRewardDraft {
  kind: 'REWARD' | 'DUTY'
  targetType: 'UNIT' | 'PERSON'
  targetName: string
  deed: string
  basis?: string | null
  measure?: string | null
}

export interface EvalStrategy {
  strategyId?: number
  orgId?: number
  name: string
  scenarioCategory?: string | null
  description?: string | null
  linkedPlanId?: number | null
  linkedPlanName?: string | null
  preMetrics?: string | null
  preMetricList?: Array<{ code: string; name: string; unit: string; expected?: number | string | null }>
  status: 'DRAFT' | 'ACTIVE' | 'DISABLED'
  createTime?: string  /** 启用生效时间 */
  activatedAt?: string | null
}

export interface EvalStrategyRequest {
  name: string
  scenarioCategory?: string | null
  description?: string | null
  linkedPlanId?: number | null
  preMetrics?: Array<{ code: string; expected?: number | string | null }>
}

export interface EvalStrategyDiffRow {
  code: string
  name: string
  unit: string
  expected: number | null
  actual: number | null
  diff: number | null
  sampleCount: number
}

export interface EvalStrategyDiff {
  strategy: EvalStrategy
  eventCount: number
  rows: EvalStrategyDiffRow[]
  hasData: boolean
  message?: string | null
  matchMode?: string | null
}

export interface EvalImprovement {
  improvementId: number
  suggestionText: string
  assuranceTaskId: number | null
  assuranceTaskNo: string | null
  assuranceTaskStatus: string | null
  assuranceOwnerName: string | null
  assuranceDueAt: string | null
  createdAt: string
}

export interface EvalReport {
  reportId: number
  reportNo: string
  reportType: string
  title: string
  period?: string | null
  status: string
  summary?: string | null
  contentJson?: string | null
  dataStatusJson?: string | null
  versionNo?: number
  authorName?: string | null
  createTime?: string
  versions?: Array<{
    versionId: number
    versionNo: number
    title: string
    summary?: string | null
    contentJson?: string | null
    changeNote?: string | null
    editorName?: string | null
    editedAt?: string | null
  }>
}
