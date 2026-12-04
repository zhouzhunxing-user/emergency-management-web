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
} as const
export type ComplaintAction = Exclude<keyof typeof complaintActions, 'ACCEPT'>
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

export function listComplaints(
  page: number,
  size: number,
  status: string,
  keyword: string,
  mine: boolean,
) {
  const query = new URLSearchParams({
    page: String(page),
    size: String(size),
    status,
    keyword,
    mine: String(mine),
  })
  return request.get<{ records: Complaint[]; total: number }>(`/emgDutyComplaint/list?${query}`)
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
  },
) {
  return request.post<{ lookupCode: string | null }>(`/emgDutyComplaint/${id}/actions`, {
    action,
    version,
    ...values,
  })
}

export function lookupComplaint(code: string) {
  return request.post<ComplaintProgress>('/open/complaints/progress', { code })
}
