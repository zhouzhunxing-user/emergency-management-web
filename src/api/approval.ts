import request from '@/utils/request'

/** 统一审批记录 */
export interface ApprovalRecord {
  recordId: number
  instanceId?: number | null
  stepNo?: number | null
  nodeName?: string | null
  orgId: number
  bizType: string
  bizId: number
  bizNo: string | null
  bizTitle: string | null
  externalInstanceId: string | null
  action: 'SUBMIT' | 'APPROVE' | 'REJECT' | 'WITHDRAW' | 'CANCEL' | string
  fromStatus: string | null
  toStatus: string
  operatorId: number | null
  operatorName: string | null
  remark: string | null
  createTime: string
}

/** 审批节点配置 */
export interface ApprovalFlowNode {
  nodeId?: number
  stepNo: number
  nodeName: string
  approverType: 'PERMISSION' | 'ROLE' | 'USER'
  approverValue: string
  approverLabel?: string
  passOpinionRequired: number
  rejectOpinionRequired: number
  state?: 'DONE' | 'CURRENT' | 'WAIT' | 'REJECTED'
  operatorName?: string | null
  action?: string | null
  remark?: string | null
  operateTime?: string | null
}

/** 审批流程定义 */
export interface ApprovalFlowDef {
  flowId: number
  orgId: number
  bizType: string
  flowName: string
  moduleName: string
  enabled: number
  allowWithdraw: number
  remark: string | null
  defaultPermission?: string | null
  customized: boolean
  updateTime?: string | null
  nodes: ApprovalFlowNode[]
}

/** 流程保存入参 */
export interface ApprovalFlowSavePayload {
  flowName?: string
  enabled: number
  allowWithdraw: number
  remark?: string | null
  nodes: Array<{
    nodeName: string
    approverType: 'PERMISSION' | 'ROLE' | 'USER'
    approverValue: string
    passOpinionRequired: number
    rejectOpinionRequired: number
  }>
}

/** 节点设计器候选项 */
export interface ApprovalApproverOptions {
  roles: Array<{ value: string; label: string }>
  users: Array<{ value: string; label: string; username?: string }>
  permissions: Array<{ value: string; label: string }>
}

/** 审批实例列表项 */
export interface ApprovalInstanceRow {
  instanceId: number
  orgId: number
  orgName?: string
  flowId: number
  bizType: string
  bizTypeName: string
  bizId: number
  bizNo: string | null
  bizTitle: string
  applicantId: number
  applicantName: string | null
  currentStep: number
  totalSteps: number
  currentNodeName: string | null
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN' | 'CANCELLED' | string
  routePath: string | null
  createTime: string
  updateTime: string
  finishedAt: string | null
  canApprove?: boolean
}

/** 审批中心分页响应 */
export interface ApprovalInstancePage {
  records: ApprovalInstanceRow[]
  total: number
  page: number
  size: number
  todoCount: number
  readOnly: boolean
}

/** 审批中心原单据核心摘要键值对 */
export interface ApprovalSummaryField {
  label: string
  value: string
}

/** 审批实例完整详情 */
export interface ApprovalInstanceDetail {
  instance: ApprovalInstanceRow | null
  flow?: {
    flowId: number
    flowName: string
    moduleName: string
    enabled: number
    allowWithdraw: number
  } | null
  nodes: ApprovalFlowNode[]
  records: ApprovalRecord[]
  canApprove: boolean
  canReject: boolean
  canWithdraw: boolean
  passOpinionRequired: boolean
  rejectOpinionRequired: boolean
  isFinalStep?: boolean
  summaryFields?: ApprovalSummaryField[]
  readOnly: boolean
}

/** 查询某业务单据的完整审批历史（按时间正序） */
export function getApprovalHistory(bizType: string, bizId: number) {
  return request.get<ApprovalRecord[]>(
    `/emgApproval/history?bizType=${encodeURIComponent(bizType)}&bizId=${bizId}`,
  )
}

/** 查询当前机构生效的全部审批流程定义 */
export function listApprovalFlows() {
  return request.get<ApprovalFlowDef[]>('/emgApproval/flows')
}

/** 查询审批节点设计器下拉候选项 */
export function getApprovalOptions() {
  return request.get<ApprovalApproverOptions>('/emgApproval/options')
}

/** 保存本机构自定义审批流程 */
export function saveApprovalFlow(bizType: string, payload: ApprovalFlowSavePayload) {
  return request.put<ApprovalFlowDef>(`/emgApproval/flows/${encodeURIComponent(bizType)}`, payload)
}

/** 恢复平台默认审批流程 */
export function resetApprovalFlow(bizType: string) {
  return request.post<void>(`/emgApproval/flows/${encodeURIComponent(bizType)}/reset`)
}

/** 轻量查询当前用户本级机构的待审数量（供侧边栏角标使用） */
export function getApprovalTodoCount() {
  return request.get<{ count: number; readOnly: boolean }>('/emgApproval/todo-count')
}

/** 分页查询审批中心实例列表 */
export function pageApprovalInstances(params: {
  scope: 'TODO' | 'MINE' | 'DONE' | 'ALL'
  bizType?: string
  status?: string
  keyword?: string
  page: number
  size: number
}) {
  const query = new URLSearchParams({
    scope: params.scope,
    page: String(params.page),
    size: String(params.size),
  })
  if (params.bizType) query.set('bizType', params.bizType)
  if (params.status) query.set('status', params.status)
  if (params.keyword) query.set('keyword', params.keyword)
  return request.get<ApprovalInstancePage>(`/emgApproval/instances?${query}`)
}

/** 查询单个审批实例详情 */
export function getApprovalInstanceDetail(instanceId: number) {
  return request.get<ApprovalInstanceDetail>(`/emgApproval/instances/${instanceId}`)
}

/** 按业务类型与业务ID查询最新审批实例及节点进度 */
export function getApprovalByBiz(bizType: string, bizId: number) {
  return request.get<ApprovalInstanceDetail>(
    `/emgApproval/instances/by-biz?bizType=${encodeURIComponent(bizType)}&bizId=${bizId}`,
  )
}

/** 审批通过 */
export function approveInstance(instanceId: number, remark?: string) {
  return request.post<ApprovalInstanceRow>(`/emgApproval/instances/${instanceId}/approve`, {
    remark: remark || '',
  })
}

/** 审批退回 */
export function rejectInstance(instanceId: number, remark: string) {
  return request.post<ApprovalInstanceRow>(`/emgApproval/instances/${instanceId}/reject`, {
    remark,
  })
}

/** 申请人撤回 */
export function withdrawInstance(instanceId: number, remark?: string) {
  return request.post<ApprovalInstanceRow>(`/emgApproval/instances/${instanceId}/withdraw`, {
    remark: remark || '',
  })
}

/** 审批动作中文名 */
export const approvalActionLabels: Record<string, string> = {
  SUBMIT: '提交',
  APPROVE: '通过',
  REJECT: '退回',
  WITHDRAW: '撤回',
  CANCEL: '取消',
  ARCHIVE: '归档',
}

/** 通用业务/审批状态中文映射（避免审批留痕里直接露出英文状态码） */
export const approvalStatusLabels: Record<string, string> = {
  DRAFT: '草稿',
  NEW: '新建',
  PENDING: '待审批',
  PENDING_APPROVAL: '待审批',
  PENDING_ACCEPT: '待验收',
  PENDING_REVIEW: '待审核',
  DIFF_PENDING: '盈亏待审',
  IN_PROGRESS: '办理中',
  ASSIGNED: '待办理',
  APPROVED: '已通过',
  ACCEPTED: '已生效',
  ADJUSTED: '已调账',
  COMPLETED: '已完成',
  REJECTED: '已退回',
  RETURNED: '已退回',
  WITHDRAWN: '已撤回',
  CANCELLED: '已撤销',
  DISTRIBUTED: '已分发',
  ARCHIVED: '已归档',
  PUBLISHED: '已发布',
  CONFIRMED: '已确认',
}

/** 审批实例状态标签语气 */
export function approvalStatusTone(status: string): 'warning' | 'success' | 'danger' | 'info' {
  if (status === 'PENDING' || status === 'PENDING_APPROVAL' || status === 'PENDING_ACCEPT') return 'warning'
  if (status === 'APPROVED' || status === 'COMPLETED') return 'success'
  if (status === 'REJECTED' || status === 'RETURNED') return 'danger'
  return 'info'
}

/** 审批动作标签语气 */
export function approvalActionTone(action: string): 'success' | 'danger' | 'warning' | 'info' {
  if (action === 'APPROVE') return 'success'
  if (action === 'REJECT') return 'danger'
  if (action === 'WITHDRAW' || action === 'CANCEL') return 'warning'
  return 'info'
}

/** 审批人类型中文名 */
export const approverTypeLabels: Record<string, string> = {
  PERMISSION: '默认审批权限',
  ROLE: '按角色',
  USER: '指定人员',
}
