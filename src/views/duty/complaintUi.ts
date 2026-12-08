import {
  callbackStatuses,
  complaintSources,
  type CallbackStatus,
  type Complaint,
  type ComplaintSource,
} from '@/api/dutyComplaint'

/**
 * 投诉工单展示与回访判定。
 * 组件与单测共用，保证「来源 / 客服回写 / 满意度」三列映射只有一处实现。
 */

/** 来源列：客服系统推送 / 语音转投诉 / 手工登记 / 表格导入 */
export function sourceLabel(row: { sourceChannel?: ComplaintSource | null }) {
  return row.sourceChannel ? complaintSources[row.sourceChannel] : '—'
}

/** 客服回写列：已模拟回写 / 已同步 / 失败 / — */
export function callbackLabel(row: { callbackStatus?: CallbackStatus | null }) {
  return row.callbackStatus ? callbackStatuses[row.callbackStatus] : '—'
}

export function callbackTagType(row: { callbackStatus?: CallbackStatus | null }) {
  if (row.callbackStatus === 'SYNCED') return 'success'
  if (row.callbackStatus === 'FAILED') return 'danger'
  return 'warning'
}

/** 是否有外部回写记录可展示（NONE 视为从未回写） */
export function hasCallback(row: { callbackStatus?: CallbackStatus | null }) {
  return !!row.callbackStatus && row.callbackStatus !== 'NONE'
}

/** 满意度列：已回访显示星级，已反馈未回访显示「待回访」，其余「—」 */
export function satisfactionText(row: Pick<Complaint, 'satisfactionScore' | 'status'>) {
  if (row.satisfactionScore) return `★ ${row.satisfactionScore}分`
  return row.status === 'CLOSED' ? '待回访' : '—'
}

/** 满意度回访区块：仅已反馈（CLOSED）工单 + 有分派权限才显示 */
export function showRevisit(status?: string | null, canDispatch = false) {
  return canDispatch && status === 'CLOSED'
}

/** 回访提交前置校验：1~5 星且回访意见非空 */
export function revisitReady(score?: number | null, note?: string | null) {
  return !!score && score >= 1 && score <= 5 && !!note && note.trim().length > 0
}

/** 重试回写按钮：已闭环且曾回写过；模拟/失败都可重推 */
export function canResync(
  row: { status?: string | null; callbackStatus?: CallbackStatus | null },
  canDispatch = false,
) {
  return canDispatch && row.status === 'CLOSED' && hasCallback(row)
}
