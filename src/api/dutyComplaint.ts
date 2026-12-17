import request from '@/utils/request'

export const complaintStatuses = {
  ACCEPTED: '待分派',
  ASSIGNED: '待调查',
  INVESTIGATING: '调查中',
  RESOLVED: '待反馈',
  CLOSED: '已反馈',
  CANCELLED: '已作废',
} as const
export type ComplaintStatus = keyof typeof complaintStatuses
export const complaintActions = {
  ACCEPT: '登记受理',
  ASSIGN: '分派承办',
  START: '开始调查',
  PROGRESS: '更新进展',
  RESOLVE: '提交处理结果',
  FEEDBACK: '登记对外反馈',
  RETURN: '退回重查',
  CANCEL: '作废工单',
  ISSUE_LOOKUP: '签发查询码',
  RESYNC_CALLBACK: '重试回写',
  REVISIT: '满意度回访',
} as const
export type ComplaintAction = Exclude<keyof typeof complaintActions, 'ACCEPT'>

/** 工单来源：客服系统推送 / 语音转投诉 / 手工登记 / 表格导入 */
export const complaintSources = {
  CUSTOMER_PUSH: '客服系统推送',
  VOICE_CALL: '语音转投诉',
  MANUAL: '手工登记',
  IMPORT: '表格导入',
} as const
export type ComplaintSource = keyof typeof complaintSources

/** 外部客服回写状态 */
export const callbackStatuses = {
  NONE: '—',
  SIMULATED: '已模拟回写',
  SYNCED: '已同步',
  FAILED: '失败',
} as const
export type CallbackStatus = keyof typeof callbackStatuses

export interface Complaint {
  complaintId: number
  complaintNo: string
  orgId: number
  callId: number
  recordId: number
  sourceOrderNo: string | null
  complaintTime: string
  title: string
  status: ComplaintStatus
  assigneeId: number | null
  assigneeName: string | null
  resolution: string | null
  publicFeedback: string | null
  version: number
  /** 来源渠道，存量数据可能为空 */
  sourceChannel: ComplaintSource | null
  callbackStatus: CallbackStatus | null
  callbackTime: string | null
  callbackRemark: string | null
  satisfactionScore: number | null
  satisfactionNote: string | null
  revisitTime: string | null
  revisitByName: string | null
}
export interface ComplaintDetail {
  ticket: Complaint
  summary: string
  callerName: string | null
  contactNumber: string | null
  channel: 'VOICE' | 'CUSTOMER' | null
  intakeMode: string | null
  receiverName: string | null
  timeline: {
    logId: number
    action: keyof typeof complaintActions
    actorName: string
    assigneeName: string | null
    remark: string | null
    createTime: string
  }[]
}
export interface ComplaintCandidate {
  userId: number
  nickName: string
}
export interface ComplaintProgress {
  complaintNo: string
  status: ComplaintStatus
  publicFeedback: string | null
}
/** 直接登记投诉工单入参 */
export interface ComplaintDirectInput {
  callerName: string
  contactNumber?: string
  title: string
  content: string
  /** 关联来电ID：从通信受理一键转投诉时复用原通话与台账 */
  callId?: number
  sourceOrderNo?: string
  assigneeId?: number
  focusFlag?: boolean
}

export function listComplaints(
  page: number,
  size: number,
  status: string,
  keyword: string,
  mine: boolean,
  slaFilter?: string,
) {
  const query = new URLSearchParams({
    page: String(page),
    size: String(size),
    status,
    keyword,
    mine: String(mine),
  })
  if (slaFilter) query.set('slaFilter', slaFilter)
  return request.get<{ records: Complaint[]; total: number }>(`/emgDutyComplaint/list?${query}`)
}

export interface ComplaintSummary {
  all: number
  pending: number
  processing: number
  soon: number
  overdue: number
  closed: number
}

export function getComplaintSummary(params: { keyword?: string; mine?: boolean; sourceChannel?: string } = {}) {
  const query = new URLSearchParams({
    keyword: params.keyword || '',
    mine: String(Boolean(params.mine)),
  })
  if (params.sourceChannel) query.set('sourceChannel', params.sourceChannel)
  return request.get<ComplaintSummary>(`/emgDutyComplaint/summary?${query}`)
}

export function getComplaint(id: number) {
  return request.get<ComplaintDetail>(`/emgDutyComplaint/${id}`)
}

export function getComplaintCandidates() {
  return request.get<ComplaintCandidate[]>('/emgDutyComplaint/candidates')
}

export function actOnComplaint(
  id: number,
  action: ComplaintAction,
  version: number,
  values: {
    assigneeId?: number
    note?: string
    publicFeedback?: string
    satisfactionScore?: number
    satisfactionNote?: string
  },
) {
  return request.post<{ lookupCode: string | null }>(`/emgDutyComplaint/${id}/actions`, {
    action,
    version,
    ...values,
  })
}

/** 直接登记投诉工单：一步生成来电 + 信息记录 + 投诉工单 */
export function registerDirectComplaint(data: ComplaintDirectInput) {
  return request.post<ComplaintDetail>('/emgDutyComplaint/direct', data)
}

/** 模拟接收客服工单（仅模拟模式可用，落库如实标记 SIMULATED） */
export function simulateComplaintPush() {
  return request.post<ComplaintDetail>('/emgDutyComplaint/simulate-push', {})
}

export function lookupComplaint(code: string) {
  return request.post<ComplaintProgress>('/open/complaints/progress', { code })
}

export function deleteComplaint(id: number, version: number) {
  return request.delete<void>(`/emgDutyComplaint/${id}?version=${version}`)
}
