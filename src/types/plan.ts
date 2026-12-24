/** 全站统一的应急事件类别字典（与 emg_event_type 字典 15 项一致，4 类预置模板对应类别排最前 4 位） */
export const PLAN_EVENT_TYPES = [
  '恶劣天气',
  '交通事故',
  '施工养护',
  '大型活动',
  '水毁灾害',
  '危险货物运输',
  '隧道事故',
  '桥梁事故',
  '重点物资运输',
  '枢纽人员疏散',
  '公共卫生事件',
  '社会安全事件',
  '交通拥堵',
  '设施故障',
  '其他',
] as const

export type PlanSnapshotRow = Record<string, string | number | boolean | null | undefined>

export interface PlanNode {
  no?: number
  name: string
  duration?: string
  owner?: string
  output?: string
  standard?: string
}

export interface PlanTask {
  no?: number
  task: string
  owner?: string
  due?: string
  standard?: string
}

export interface PlanResourceRef {
  materialId?: number | null
  name: string
  qty?: number
  unit?: string
  note?: string
}

export interface PlanStaffRule {
  role: string
  count?: number
  staffId?: number | null
  teamId?: number | null
  post?: string
  note?: string
}

export interface PlanVariable {
  name: string
  value?: string
}

export interface PlanCaseStep {
  no?: number
  name: string
  time?: string
  action?: string
  effect?: string
  diff?: string
}

export interface PlanBasisDoc {
  docId?: number
  orgId?: number
  title: string
  category?: string
  issuer?: string
  docNo?: string
  docVersion?: string
  issuedAt?: string
  status?: string
  summary?: string
  fileName?: string
  createTime?: string
}

export interface PlanVersion {
  versionId: number
  planId: number
  version: string
  status?: string
  operator?: string
  changeNote?: string
  createTime?: string
}

export interface PlanDoc {
  planId?: number
  orgId?: number
  orgName?: string
  planCode?: string
  planName: string
  category: string
  eventType: string
  levels: string
  impacts: string
  impactScope?: string
  roads: string
  direction?: string
  region: string
  envFactors?: string
  keywords?: string
  templateId?: number | null
  revisionOf?: number
  basisDocIds?: string
  version?: string
  status?: string
  effectiveDate?: string
  expireDate?: string
  reviewDueDate?: string
  lastReviewDate?: string
  ownerName?: string
  ownerId?: number
  description?: string
  source?: string
  dataSource?: string
  publishBy?: string
  publishTime?: string
  approver?: string
  approveTime?: string
  approveRemark?: string
  abolishReason?: string
  nodes?: PlanNode[]
  tasks?: PlanTask[]
  resources?: PlanResourceRef[]
  staff?: PlanStaffRule[]
  basisDocs?: PlanBasisDoc[]
  versions?: PlanVersion[]
  /** 上级对下级预案下发的指导意见（只读展示，不改主数据） */
  guidances?: Array<{
    reviewId: number
    superiorOrgName?: string | null
    reviewerName?: string | null
    opinion?: string | null
    createTime: string
  }>
  createTime?: string
  updateTime?: string
}

export interface PlanTemplate {
  templateId?: number
  orgId?: number
  orgName?: string
  templateCode?: string
  templateName: string
  category: string
  eventType: string
  levels?: string
  impacts?: string
  impactScope?: string
  roads?: string
  direction?: string
  region?: string
  envFactors?: string
  keywords?: string
  version?: string
  status?: string
  /** 使用授权状态：NONE / PENDING / APPROVED / EXPIRED / REJECTED */
  applyStatus?: string
  /** 使用授权有效期（仅 APPROVED / EXPIRED 时有值） */
  applyValidUntil?: string | null
  /** 关联的模板使用申请ID */
  applyId?: number | null
  /** 当前机构是否可直接使用该模板编制预案 */
  canUse?: boolean
  dataSource?: string
  effectiveDate?: string
  usageCount?: number
  ownerName?: string
  sourceEventId?: number
  description?: string
  nodes?: PlanNode[]
  tasks?: PlanTask[]
  resources?: PlanResourceRef[]
  staff?: PlanStaffRule[]
  variables?: PlanVariable[]
  createTime?: string
  updateTime?: string
}

export interface PlanTemplateLog {
  logId: number
  templateId: number
  action: string
  version?: string
  operator?: string
  note?: string
  createTime?: string
}

export interface PlanTemplateFeedback {
  feedbackId?: number
  templateId?: number
  userName?: string
  roleName?: string
  score?: number
  content?: string
  feedbackDate?: string
}

export interface PlanEvent {
  eventId?: number
  orgId?: number
  orgName?: string
  eventNo?: string
  title: string
  category: string
  eventType?: string
  level?: string
  levelSource?: string
  impactDegree?: string
  impactSource?: string
  impactScope?: string
  road?: string
  direction?: string
  region?: string
  /** 关联标准区域ID */
  regionId?: number | null
  /** 事发经度 */
  longitude?: number | null
  /** 事发纬度 */
  latitude?: number | null
  location?: string
  occurredAt?: string
  sourceType?: string
  externalEventNo?: string
  recordId?: number
  recordNo?: string
  reportedAt?: string
  confirmedAt?: string
  startedAt?: string
  closedAt?: string
  isHistory?: number
  dataSource?: string
  outcomeStatus?: string
  sourceSystem?: string
  reporter?: string
  status?: string
  description?: string
  keywords?: string
  casualties?: string
  weather?: string
  vehicles?: string
  linkedPlanId?: number
  linkedTemplateId?: number
  generatedAt?: string
  pushedAt?: string
  receipt?: string
  createTime?: string
}

export interface PlanEventLog {
  logId: number
  eventId: number
  action: string
  title: string
  content?: string
  operator?: string
  logTime?: string
}

export interface PlanReview {
  reviewId?: number
  eventId: number
  disposalId?: number
  /** 关联应急专家库ID：从专家库选中时提交，手工录入为空 */
  expertId?: number
  expertName: string
  expertField?: string
  /** 专家所属单位：从专家库选中时自动带出，仅用于界面提示 */
  expertUnit?: string
  score?: number
  opinion: string
  reviewDate?: string
}

export interface PlanDisposal {
  disposalId: number
  eventId: number
  disposalNo: string
  templateId?: number
  planId?: number
  planVersion?: string
  status: string
  createdByName?: string
  nodes?: PlanSnapshotRow[]
  tasks?: PlanSnapshotRow[]
  resources?: PlanSnapshotRow[]
  staff?: PlanSnapshotRow[]
  adjustments?: PlanSnapshotRow[]
  pushedAt?: string
  pushTarget?: string
  pushTasks?: number
  pushNodes?: number
  receipt?: string
  createTime?: string
}

export interface PlanPush {
  pushId: number
  eventId: number
  disposalId?: number
  target?: string
  tasks?: number
  nodes?: number
  operator?: string
  pushTime?: string
  status?: string
  receipt?: string
  /** 推送完整 JSON 报文，供事件详情预览 */
  payloadJson?: string
}

export interface PlanPushChannel {
  capability: string
  name: string
  mode: string
  status: string
  statusText: string
  lastResult?: string | null
  lastMessage?: string | null
  note?: string | null
}

export interface PlanEventStockMove {
  moveId: number
  moveNo: string
  materialId?: number
  materialName: string
  unit?: string
  quantity: number
  warehouseName?: string
  status: string
  operator?: string
  moveTime?: string
  note?: string
}

export interface PlanDisposalAdjustRequest {
  note?: string
  nodes?: PlanSnapshotRow[]
  tasks?: PlanSnapshotRow[]
  resources?: PlanSnapshotRow[]
  staff?: PlanSnapshotRow[]
}

export interface PlanEventDetail {
  event: PlanEvent
  disposal?: PlanDisposal | null
  timeline: PlanEventLog[]
  reviews: PlanReview[]
  pushes: PlanPush[]
  pushChannel?: PlanPushChannel | null
  stockMoves?: PlanEventStockMove[]
  /** 已沉淀的历史案例ID */
  caseId?: number | null
  /** 已沉淀的预案模板ID */
  templateId?: number | null
}

export interface PlanScopeSummary {
  localCount: number
  childCount: number
  includeChildren: boolean
  /** 是否开启开发/演示环境模拟外部推送 */
  demoEnabled?: boolean
}

/** 开发/演示环境模拟外部推送请求（字段均可选，留空使用演示默认值） */
export interface PlanSimulatePushRequest {
  title?: string
  category?: string
  level?: string
  impactDegree?: string
  impactScope?: string
  road?: string
  location?: string
  description?: string
  externalEventNo?: string
}

/** 开发/演示环境模拟外部推送结果 */
export interface PlanSimulatePushResult {
  eventId: number
  eventNo?: string
  externalEventNo?: string
  status?: string
  autoGenerated: boolean
  disposalId?: number | null
  disposalNo?: string | null
  message: string
}

/** 事件数量轻量统计，用于页面 KPI，避免拉取全量事件 */
export interface PlanEventStats {
  total: number
  pending: number
  generated: number
  pushed: number
  closed: number
  canceled: number
}

/** 机构协同联动参考：来自应急机构协同台账，matched 表示触发条件命中当前事件 */
export interface PlanSynergyLink {
  linkId: number
  linkName: string
  fromOrgName: string
  toOrgName: string
  triggerCondition: string | null
  actionDesc: string | null
  matched: boolean
}

export interface PlanLinkOptions {
  materials: Array<{
    materialId: number
    materialName: string
    unit: string
    /** 所属仓库ID与名称：同名物资跨仓库时用于区分 */
    warehouseId?: number | null
    warehouseName?: string | null
    /** 当前实时库存 */
    quantity?: number | null
  }>
  staff: Array<{
    staffId: number
    staffName: string
    post: string | null
    teamId: number | null
    teamName: string
    available?: boolean
    unavailableReason?: string | null
  }>
  teams: Array<{ teamId: number; teamName: string }>
  /** 本机构启用部门：任务「责任单位」下拉使用 */
  departments?: Array<{ deptId: number; deptName: string }>
}

export interface PlanMatchCandidate {
  candidateKey: string
  sourceType: 'PLAN' | 'TEMPLATE'
  planId?: number | null
  templateId?: number | null
  name: string
  category?: string
  code?: string
  version?: string
  eventType?: string
  levels?: string
  impacts?: string
  roads?: string
  orgName?: string
  shared?: boolean
  plan?: PlanDoc
  template?: PlanTemplate
  score: number
  nodes: PlanNode[]
  tasks: PlanTask[]
  resources: PlanSnapshotRow[]
  staff: PlanSnapshotRow[]
  staffGap: number
}

export interface PlanEventMatches {
  event: PlanEvent
  candidates: PlanMatchCandidate[]
  excluded: number
  plans: Array<{ plan: PlanDoc; score: number }>
}

export interface PlanCompareRow {
  no: number
  planName: string
  planOwner: string
  caseName: string
  caseTime: string
  caseAction: string
  diff: string
}

export interface PlanCompareResource {
  planResources: string
  planStaff: string
  caseResources: string
}

export interface PlanCompareEffectiveness {
  planStandards: string
  caseDuration: string
  caseSummary: string
  caseEvaluation: string
}

export interface PlanCompareResult {
  event: PlanEvent
  plan?: PlanDoc | null
  cases: PlanCase[]
  case?: PlanCase | null
  rows: PlanCompareRow[]
  resourceCompare?: PlanCompareResource
  effectivenessCompare?: PlanCompareEffectiveness
}

export interface DirectCompareResult {
  plan: PlanDoc
  planCase: PlanCase
  rows: PlanCompareRow[]
  resourceCompare: PlanCompareResource
  effectivenessCompare: PlanCompareEffectiveness
}

export interface ExecutionFeedbackPayload {
  targetType: 'NODE' | 'TASK'
  no: number
  execStatus: 'PENDING' | 'IN_PROGRESS' | 'DONE' | 'ABNORMAL'
  feedback?: string
}

export interface PlanCase {
  caseId?: number
  orgId?: number
  orgName?: string
  title: string
  eventType: string
  level?: string
  caseDate?: string
  location?: string
  planId?: number
  /** 沉淀来源事件ID：事件沉淀生成的历史案例带回，用于回溯页直达比对 */
  sourceEventId?: number
  duration?: string
  summary?: string
  resources?: string
  evaluation?: string
  keywords?: string
  steps?: PlanCaseStep[]
  createTime?: string
}

export interface DrillStaffOption {
  staffId: number
  staffName: string
  post?: string | null
  teamName?: string | null
}

export interface DrillSimStep {
  no?: number
  name: string
  owner?: string
  duration?: string
  status: 'PASS' | 'ISSUE' | 'SKIP'
  actualMinutes?: number | null
  note?: string
}

export interface DrillFinishPayload {
  actualDate?: string
  result?: string
  issues?: string
  simSteps?: DrillSimStep[]
  needRectify?: boolean
  rectifyOwner?: string
  rectifyDueDate?: string
}

export interface DrillRectifyPayload {
  rectifyNote: string
}

export interface PlanDrill {
  drillId?: number
  orgId?: number
  orgName?: string
  planId?: number | null
  planName?: string
  drillName: string
  drillType?: string
  drillMode?: string
  plannedDate?: string
  actualDate?: string
  organizer?: string
  participants?: string
  participantIds?: string | null
  status?: string
  result?: string
  issues?: string
  rectifyStatus?: string
  rectifyOwner?: string | null
  rectifyDueDate?: string | null
  rectifyNote?: string | null
  revisedPlanId?: number | null
  revisedPlanVersion?: string | null
  revisedPlanName?: string | null
  simSteps?: DrillSimStep[]
}

export interface PlanAttachment {
  attachmentId: number
  bizType: string
  bizId: number
  category?: string
  fileName: string
  fileSize: number
  contentType?: string
  uploaderName?: string
  createTime?: string
  /** 后端按 bizType 与归属计算的可删标记 */
  canDelete?: boolean
}

export interface PlanSetting {
  settingId?: number
  orgId?: number
  reviewCycleMonths: number
  reviewWarnDays: number
  drillWarnDays: number
  remark?: string
}

export interface PlanSummary {
  plan: {
    total: number
    published: number
    pending: number
    drafts: number
    abolished: number
    reviewDue: number
  }
  event: {
    total: number
    pending: number
    generated: number
    pushed: number
    closed: number
  }
  templatePublished: number
  drillPlanned: number
}

export interface PlanTemplateApply {
  applyId?: number
  orgId?: number
  orgName?: string
  applyNo?: string
  templateId: number
  templateCode?: string
  templateName?: string
  applicantId?: number
  applicantName?: string
  applicantUnitMask?: string
  usageSceneMask?: string
  applicantUnitPlain?: string | null
  usageScenePlain?: string | null
  validUntil: string
  status?: string
  dynamicStatus?: string
  expired?: boolean
  approver?: string | null
  approveTime?: string | null
  approveRemark?: string | null
  createTime?: string
}

export interface PlanTemplateApplyStats {
  total: number
  pending: number
  activeApproved: number
  expired: number
  rejected: number
  withdrawn: number
  topTemplates: Array<{
    templateId: number
    templateCode: string
    templateName: string
    applyCount: number
    usageCount: number
  }>
}

export interface PlanTemplateRule {
  ruleId?: number
  orgId?: number
  ruleCode: string
  ruleName: string
  ruleType: string
  thresholdVal: number
  severity: 'BLOCK' | 'WARN' | string
  enabled: number
  description?: string | null
  platformDefault?: boolean
  overridden?: boolean
}

export interface PlanTemplateValidationResult {
  passed: boolean
  errors: string[]
  warnings: string[]
}

export interface PlanTemplateBackup {
  backupId: number
  orgId: number
  orgName?: string
  templateId: number
  templateCode?: string
  templateName: string
  version?: string
  backupType: 'MANUAL' | 'AUTO_PUBLISH' | string
  fileSize: number
  operatorName?: string
  backupStatus?: string
  createTime?: string
}

export interface PlanTemplateBackupListResult {
  records: PlanTemplateBackup[]
  summary: {
    totalBackups: number
    backedTemplateCount: number
    latestBackupTime?: string | null
  }
}
