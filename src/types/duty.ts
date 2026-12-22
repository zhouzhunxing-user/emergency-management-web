import type { PageData } from '@/types/api'

export type DutyRecordType =
  | 'PHONE'
  | 'VISITOR'
  | 'POWER'
  | 'ROAD'
  | 'EQUIPMENT'
  | 'ZERO'
  | 'WEATHER'
  | 'SHIFT_LOG'
  | 'ASSURANCE_TASK'
/**
 * 事项来源。CUSTOMER / TRANSFER / ASSURANCE 由对应业务模块实时同步到信息记录总账本；
 * COMPLAINT / CALL / DOCUMENT 为交接班自动汇总来源。
 */
export type DutySourceType =
  | 'MANUAL'
  | 'VOICE'
  | 'CUSTOMER'
  | 'COMPLAINT'
  | 'PATROL'
  | 'SYSTEM'
  | 'ASSURANCE'
  | 'TRANSFER'
  | 'DOCUMENT'
  | 'CALL'
export type DutyRecordStatus =
  'PENDING' | 'PROCESSING' | 'PENDING_REVIEW' | 'COMPLETED' | 'ARCHIVED'
export type DutyRecordReviewStatus = 'NOT_REQUIRED' | 'PENDING' | 'APPROVED' | 'RETURNED'

export interface DutyRecordAttachment {
  attachmentId: number
  fileName: string
  fileSize: number
  contentType: string | null
}

export interface DutyRecordLog {
  logId: number
  action: string
  operatorName: string | null
  remark: string | null
  createTime: string
}

export interface DutyRecord {
  recordId: number
  recordNo: string
  orgId: number
  shiftId: number | null
  shiftDate: string | null
  shiftName: string | null
  recordTitle: string
  recordType: DutyRecordType | null
  eventId: number | null
  eventNo: string | null
  recordContent: string | null
  source: DutySourceType | null
  sourceNo: string | null
  sourceSummary: string | null
  sourceRefId: number | null
  /** 后端下发的当前用户可写标识 */
  operable?: boolean
  ownerId: number
  ownerName: string | null
  assigneeId: number | null
  assigneeName: string | null
  recordStatus: DutyRecordStatus | null
  focusFlag: boolean
  happenTime: string | null
  location: string | null
  involvedUnit: string | null
  contactName: string | null
  contactPhone: string | null
  extraFields: Record<string, string>
  remark: string | null
  processResult: string | null
  processFollowUp: string | null
  completedAt: string | null
  reviewStatus: DutyRecordReviewStatus | null
  reviewComment: string | null
  reviewerId: number | null
  lastSubmitterId: number | null
  reviewedAt: string | null
  correctionDeadline: string | null
  archivedAt: string | null
  attachments: DutyRecordAttachment[]
  timeline: DutyRecordLog[]
  createTime: string
  updateTime: string
}

export interface DutyRecordAddRequest {
  recordTitle: string
  recordType: DutyRecordType
  recordContent?: string
  assigneeId?: number
  shiftId?: number
  happenTime?: string
  location?: string
  involvedUnit?: string
  contactName?: string
  contactPhone?: string
  focusFlag?: boolean
  directClose?: boolean
  extraFields?: Record<string, string>
  attachmentIds?: number[]
  remark?: string
}

export interface DutyRecordEditRequest extends DutyRecordAddRequest {
  recordId: number
}

export interface DutyRecordQueryRequest {
  keyword?: string
  recordType?: DutyRecordType
  source?: DutySourceType
  recordStatus?: DutyRecordStatus
  reviewStatus?: DutyRecordReviewStatus
  openOnly?: boolean
  shiftDate?: string
  focusFlag?: boolean
  ownerId?: number
  assigneeId?: number
  mine?: boolean
  todo?: boolean
  groupView?: boolean
  exportFlag?: boolean
  includeChildren?: boolean
  pageNum: number
  pageSize: number
}

export interface DutyRecordTypeCount {
  total: number
  open: number
  focus: number
  reviewPending: number
  counts: Record<string, number>
}

export interface DutyRecordSummary {
  today: number
  pending: number
  mine: number
  unclosed: number
  focus: number
}

export interface DutyRecordProcessRequest {
  recordId: number
  processResult: string
  processFollowUp?: string
  complete: boolean
  directClose?: boolean
}

export interface DutyRecordReviewRequest {
  recordId: number
  approved: boolean
  comment?: string
  correctionDeadline?: string
}

export interface DutyRecordAssignRequest {
  recordId: number
  assigneeId: number
  remark?: string
}

export interface DutyRecordFocusRequest {
  recordId: number
  focusFlag: boolean
}

export type DutyRecordPage = PageData<DutyRecord>

export type DutyCallChannel = 'VOICE' | 'CUSTOMER'
export type DutyCallStatus = 'WAITING' | 'REGISTERED' | 'IGNORED'

export const dutyCallCategories = {
  CONSULTATION: '咨询',
  COMPLAINT: '投诉',
  ALERT: '事件报告',
  COORDINATION: '工作协调',
  FAX: '传真',
  OTHER: '其他',
} as const
export type DutyCallCategory = keyof typeof dutyCallCategories

export interface DutyCall {
  orgId: number
  intakeMode: 'MANUAL' | 'LEGACY' | 'DEMO' | 'EXTERNAL' | 'SIMULATED' | 'IMPORT'
  eventCategory: DutyCallCategory | null
  callId: number
  channel: DutyCallChannel
  callTime: string
  /** 班次软归属快照 */
  shiftId?: number | null
  shiftDate?: string | null
  shiftName?: string | null
  contactNumber: string | null
  callerName: string | null
  receiverId: number | null
  receiverName: string | null
  callSummary: string | null
  durationSeconds: number
  workOrderNo: string | null
  callStatus: DutyCallStatus
  recordId: number | null
  recordNo: string | null
  recordStatus: DutyRecordStatus | null
  /** 融合语音调度新增字段，存量记录可能为空 */
  callDirection?: 'INBOUND' | 'OUTBOUND' | 'CONFERENCE' | 'GROUP_CALL' | null
  voiceState?: 'RINGING' | 'ACTIVE' | 'ENDED' | null
  recordingRef?: string | null
  aiSummary?: string | null
  participantCount?: number
}

export type DutyVoiceGranularity = 'DAY' | 'MONTH' | 'YEAR'

export interface DutyVoiceStatsRow {
  periodStart: string
  contactNumber?: string | null
  callCount: number
  waitingCount: number
  registeredCount: number
  /** 已忽略记录数：待登记 + 已登记 + 已忽略 = 总记录数 */
  ignoredCount?: number
  manualCount: number
  demoCount: number
}

export interface DutyVoiceDrilldown {
  range: [string, string]
  contactNumber?: string
  missingNumber?: boolean
}

export interface DutyCallRegisterRequest {
  eventCategory?: DutyCallCategory
  callSummary: string
  callerName?: string
  assigneeId?: number
  focusFlag?: boolean
  directClose?: boolean
}

export type DutyPatrolStatus =
  'TODO' | 'NORMAL' | 'RECTIFYING' | 'PENDING_REVIEW' | 'RETURNED' | 'ACCEPTED' | 'UNAVAILABLE'

export type DutyVideoQuality = 'CLEAR' | 'BLURRY' | 'STUTTER' | 'OFFLINE'
export type DutyPatrolReviewAction = 'SUBMIT' | 'APPROVED' | 'RETURNED'
export type DutyVideoIssue = 'TRAFFIC' | 'CONGESTION' | 'ACCIDENT' | 'CAMERA' | 'OTHER'

export interface DutyPatrolCamera {
  cameraId: number
  orgId: number
  cameraCode: string
  cameraName: string
  pointName: string
  videoSource: string
  playbackPath: string | null
  connectionStatus: 'ONLINE' | 'OFFLINE' | 'UNKNOWN'
  /** 可选挂载仓库ID */
  warehouseId?: number | null
  longitude?: number | null
  latitude?: number | null
}

/** 现场巡查标准点位台账 */
export interface DutyPatrolPoint {
  pointId: number
  orgId: number
  pointName: string
  pointType: 'FIELD' | 'FACILITY'
  warehouseId?: number | null
  address?: string | null
  longitude?: number | null
  latitude?: number | null
  status: number
  remark?: string | null
  createTime?: string
  updateTime?: string
}

export interface DutyPatrolReviewEntry {
  logId: number
  action: DutyPatrolReviewAction
  actorName: string
  remark: string | null
  createTime: string
}

export interface DutyPatrolTask {
  taskId: number
  orgId: number
  planName: string | null
  checklist: string[]
  executionNote: string | null
  executedAt: string | null
  executorName: string | null
  executable: boolean
  reviewable: boolean
  cameraOffline?: boolean
  cameraCode: string | null
  cameraName: string | null
  videoSource: string | null
  playbackPath: string | null
  videoQuality: DutyVideoQuality | null
  planReviewStatus: 'PENDING' | 'APPROVED' | 'RETURNED' | null
  planReviewRemark: string | null
  pointName: string
  /** 关联标准巡查点位ID */
  pointId?: number | null
  patrolItem: string | null
  planTime: string
  /** 班次软归属快照 */
  shiftId?: number | null
  shiftDate?: string | null
  shiftName?: string | null
  ownerId: number | null
  ownerName: string | null
  taskStatus: DutyPatrolStatus
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT' | null
  issueType: string | null
  issueDesc: string | null
  deadline: string | null
  recordId: number | null
  recordNo: string | null
  recordStatus: DutyRecordStatus | null
  acceptedAt: string | null
  rectificationAssigneeName: string | null
}

export interface DutyPatrolReportRequest {
  issueType: DutyRecordType
  videoQuality?: DutyVideoQuality
  videoIssueType?: DutyVideoIssue
  issueDesc: string
  assigneeId: number
  deadline?: string
  focusFlag?: boolean
}

export interface DutyPatrolCreateRequest {
  cameraId?: number
  pointName: string
  /** 现场巡查选择标准点位时传入 */
  pointId?: number
  patrolItem?: string
  planTime: string
  ownerId?: number
  priority?: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT'
}

export interface DutyPatrolAttachment {
  attachmentId: number
  taskId: number
  fileName: string
  fileSize: number
  contentType: string | null
  uploaderName: string | null
  createTime: string
}

export interface DutyPatrolStats {
  total: number
  todo: number
  normal: number
  rectifying: number
  accepted: number
  pendingReview: number
  overdue: number
  highPriority: number
  completionRate: number | null
  issueRate: number | null
  avgRectifyHours: number | null
  monthly: { month: string; total: number; accepted: number }[]
}

export interface DutyPatrolAssignRequest {
  ownerId: number
}

export type DutyHandoverStatus = 'DRAFT' | 'REVIEW' | 'RETURNED' | 'PENDING' | 'CONFIRMED'

export interface DutyHandoverEvent {
  eventId: number
  action: string
  actorName: string | null
  opinion: string | null
  occurredAt: string
}

export interface DutyHandoverAttachment {
  attachmentId: number
  fileName: string
  fileSize: number
  contentType: string | null
}

export interface DutyHandoverItem {
  itemId: number
  recordId: number | null
  /** 待办巡查任务ID；台账记录与手工事项为空 */
  sourceRefId: number | null
  itemGroup: 'UNCLOSED' | 'FOCUS' | 'MANUAL'
  manualFlag: boolean
  recordNo: string | null
  recordTitle: string | null
  recordStatus: DutyRecordStatus | 'TODO' | null
  source: DutySourceType | null
  ownerName: string | null
  assigneeName: string | null
  focusFlag: boolean
  remark: string | null
  checkedFlag: boolean
  assignedToId: number | null
  assignedToName: string | null
  assignedAt: string | null
  currentRecordStatus: DutyRecordStatus | 'TODO' | 'NORMAL' | 'RECTIFYING' | 'ACCEPTED' | null
  currentAssigneeName: string | null
  currentReviewStatus: DutyRecord['reviewStatus']
}

export interface DutyHandover {
  handoverId: number
  handoverNo: string
  handoverDate: string
  shiftId: number | null
  shiftName: string | null
  outgoingLeaderId: number | null
  outgoingLeaderName: string | null
  incomingLeaderId: number | null
  incomingLeaderName: string | null
  /** 按排班本单应当接班的值班长，前端据此推荐接班人 */
  expectedIncomingLeaderId?: number | null
  expectedIncomingLeaderName?: string | null
  /** 本单所属班次是否开启主管审核 */
  reviewRequired?: boolean | null
  handoverNote: string | null
  handoverStatus: DutyHandoverStatus
  notes: string | null
  itemTotal: number
  focusTotal: number
  checkedTotal: number
  confirmationMethod?: 'PASSWORD' | 'LEGACY_PASSWORD' | null
  dueAt?: string | null
  urgency?: 'NONE' | 'DUE_SOON' | 'OVERDUE'
  pendingAction?: 'REVIEW' | 'SIGN' | 'REVISE' | null
  events?: DutyHandoverEvent[]
  submittedAt: string | null
  confirmedAt: string | null
  createTime: string
  items: DutyHandoverItem[]
  attachments: DutyHandoverAttachment[]
}

/** 交接用班次上下文：当班与下一班及其班组值班长 */
export interface DutyShiftContext {
  ready: boolean
  hint: string | null
  shiftId: number | null
  shiftName: string | null
  shiftTime: string | null
  dutyDate: string | null
  leaderId: number | null
  leaderName: string | null
  nextShiftId: number | null
  nextShiftName: string | null
  nextShiftTime: string | null
  nextDutyDate: string | null
  nextLeaderId: number | null
  nextLeaderName: string | null
  /** 接班班组ID与所属排班ID，用于按接班班组取指派候选人 */
  nextGroupId?: number | null
  nextScheduleId?: number | null
  /** 本机构是否要求交接主管审核，由班次上下文直接返回 */
  reviewRequired?: boolean
  nextHint: string | null
}

export interface DutyHandoverQueryRequest {
  handoverStatus?: DutyHandoverStatus
  myPending?: boolean
  includeChildren?: boolean
  pageNum: number
  pageSize: number
}

/** 已结束但还没有交班的班次 */
export interface DutyPendingShift {
  dutyDate: string
  shiftId: number
  shiftName: string
  shiftTime: string
  nextLeaderId: number | null
  nextLeaderName: string | null
  nextHint: string | null
  handoverId: number | null
  handoverStatus: DutyHandoverStatus | null
}

export interface DutyHandoverStats {
  total: number
  confirmed: number
  pendingReview: number
  /** 待接班确认 */
  pendingConfirm?: number
  returned: number
  /** 草稿 */
  draft?: number
  overdue: number
  avgConfirmHours: number | null
  monthly: { month: string; total: number; confirmed: number }[]
}

export interface DutyHandoverTrack {
  itemId: number
  handoverId: number
  handoverNo: string
  handoverDate: string
  shiftName: string | null
  confirmedAt: string | null
  recordId: number | null
  sourceRefId?: number | null
  recordNo: string | null
  recordTitle: string
  source: DutySourceType | null
  ownerName: string | null
  assigneeName: string | null
  assignedToName: string | null
  itemGroup: 'UNCLOSED' | 'FOCUS' | 'MANUAL'
  manualFlag: boolean
  snapshotStatus: DutyRecordStatus | null
  currentStatus: DutyRecordStatus | null
  currentReviewStatus: DutyRecord['reviewStatus']
  currentAssigneeName: string | null
  correctionDeadline: string | null
  happenTime: string | null
  closed: boolean
  overdue: boolean
}

export interface DutyHandoverSubmitRequest {
  incomingLeaderId: number
  handoverNote?: string
  notes?: string
}

export interface DutyHandoverConfirmRequest {
  signPassword: string
  opinion?: string
  checkedItemIds: number[]
}

export interface DutyHandoverItemAddRequest {
  recordTitle: string
  remark?: string
  focusFlag?: boolean
}

export interface DutyHandoverAssignRequest {
  assigneeId: number
}

export type DutyHandoverPage = PageData<DutyHandover>
export type DutyTransferStatus = 'PENDING_APPROVAL' | 'RETURNED' | 'ASSIGNED' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED' | 'CANCELLED'
export type DutyTransferPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT'
export interface DutyTransferLog { logId: number; action: string; actorName: string; remark: string | null; fromStatus: DutyTransferStatus | null; toStatus: DutyTransferStatus | null; createTime: string }
export interface DutyTransferTask {
  taskId: number; taskNo: string; orgId: number; callId: number | null; recordId: number | null; channel: string | null
  taskType: 'CONSULTATION' | 'COORDINATION' | 'TRANSFER'; title: string; description: string; priority: DutyTransferPriority
  dueAt: string; assigneeId: number; assigneeName: string; status: DutyTransferStatus; approvalOpinion: string | null
  resolution: string | null; customerFeedback: string | null; satisfaction: number | null; version: number; requesterId: number | null; createTime: string
}
export interface DutyTransferDetail { task: DutyTransferTask; timeline: DutyTransferLog[] }
export interface DutyTransferCandidate { userId: number; nickName: string }
