import request from '@/utils/request'

/** 统一审批记录 */
export interface ApprovalRecord {
  recordId: number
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

/**
 * 查询某业务单据的完整审批历史（按时间正序）。
 */
export function getApprovalHistory(bizType: string, bizId: number) {
  return request.get<ApprovalRecord[]>(
    `/emgApproval/history?bizType=${encodeURIComponent(bizType)}&bizId=${bizId}`,
  )
}

/** 审批动作中文名 */
export const approvalActionLabels: Record<string, string> = {
  SUBMIT: '提交',
  APPROVE: '通过',
  REJECT: '退回',
  WITHDRAW: '撤回',
  CANCEL: '取消',
}

/** 审批动作标签语气 */
export function approvalActionTone(action: string): 'success' | 'danger' | 'warning' | 'info' {
  if (action === 'APPROVE') return 'success'
  if (action === 'REJECT') return 'danger'
  if (action === 'WITHDRAW' || action === 'CANCEL') return 'warning'
  return 'info'
}
