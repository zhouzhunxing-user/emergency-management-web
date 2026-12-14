import {
  callbackStatuses,
  complaintSources,
  type CallbackStatus,
  type Complaint,
  type ComplaintSource,
} from '@/api/dutyComplaint'
import type { VoiceIntegrationMode } from '@/api/dutyVoice'

/**
 * 投诉工单展示与回访判定。
 * 组件与单测共用，保证「来源 / 客服回写 / 满意度 / 对接状态」只有一处实现。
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

/** 满意度回访区块：仅已反馈（CLOSED）工单 + 有分派权限才显示编辑控件 */
export function showRevisit(status?: string | null, canDispatch = false) {
  return canDispatch && status === 'CLOSED'
}

/** 回访提交前置校验：1~5 星且回访意见非空 */
export function revisitReady(score?: number | null, note?: string | null) {
  return !!score && score >= 1 && score <= 5 && !!note && note.trim().length > 0
}

/** 工单是否已有回访结果：只读视图与承办人都应看得到 */
export function hasRevisit(row: { satisfactionScore?: number | null }) {
  return !!row.satisfactionScore
}

/**
 * 重试回写：必须已闭环且有分派权限。
 * 历史闭环但从未回写（callbackStatus = NONE）的工单同样允许首次回写。
 */
export function canResync(row: { status?: string | null }, canDispatch = false) {
  return canDispatch && row.status === 'CLOSED'
}

/**
 * 客服工单对接状态：严格按后端 complaintStatus 渲染，绝不把
 * 「手工导入 / 未接入」显示成「已接入」。
 */
export type IntegrationTone = 'success' | 'primary' | 'warning' | 'info'

export interface IntegrationBadge {
  label: string
  tone: IntegrationTone
}

export function complaintIntegrationBadge(
  mode?: VoiceIntegrationMode | null,
): IntegrationBadge {
  switch (mode?.complaintStatus) {
    case 'LIVE':
      return { label: '客服投诉工单 · 已接入', tone: 'success' }
    case 'MANUAL_IMPORT':
      return { label: '客服投诉工单 · 手工导入', tone: 'primary' }
    case 'MOCK':
      return { label: '客服投诉工单 · 模拟演练', tone: 'warning' }
    default:
      return { label: '客服投诉工单 · 未接入', tone: 'info' }
  }
}

/** 模拟接收客服工单：仅模拟模式 + 分派权限 + 非只读 */
export function canSimulateComplaint(
  mode: VoiceIntegrationMode | null | undefined,
  canDispatch: boolean,
  readOnly: boolean,
) {
  return mode?.complaintMode === 'MOCK' && canDispatch && !readOnly
}

/**
 * 「外部接入批量导入 ↗」入口：`/config` 需要 emg:config:view，
 * `?tab=integration` 与状态接口需要 emg:config:integration:view，
 * 批量导入需要 emg:config:integration:import —— 缺任一项都会跳 /403 或落错页签。
 */
export function canOpenIntegrationImport(
  readOnly: boolean,
  hasPermission: (permission: string) => boolean,
) {
  if (readOnly) return false
  return (
    hasPermission('emg:config:view') &&
    hasPermission('emg:config:integration:view') &&
    hasPermission('emg:config:integration:import')
  )
}

/* ------------------------------------------------------------------ SLA */
/** 客服工单默认办理时限（小时） */
export const COMPLAINT_SLA_HOURS = 24
/** 剩余不足该小时数时提示「即将超时」 */
export const COMPLAINT_SLA_SOON_HOURS = 4

export type ComplaintSlaTone = 'success' | 'warning' | 'danger' | 'info'

export interface ComplaintSlaState {
  /** 表格展示文案 */
  label: string
  tone: ComplaintSlaTone
  /** 截止时间戳，已办结/已作废为空 */
  dueAt: number | null
  /** 剩余毫秒，已超时为负数 */
  remainingMs: number | null
  overdue: boolean
  soon: boolean
}

function parseComplaintTime(value?: string | null) {
  if (!value) return NaN
  return Date.parse(value.replace(' ', 'T'))
}

/**
 * 客服工单 SLA：从投诉受理时间起算，默认 24 小时。
 * 剩余 ≤ 4 小时提示「即将超时」，超过 24 小时提示「已超时」；已办结/已作废不参与倒计时。
 *
 * @param row 工单
 * @param now 当前时间戳，单测可注入固定时间
 */
export function complaintSla(
  row: Pick<Complaint, 'complaintTime' | 'status'>,
  now = Date.now(),
): ComplaintSlaState {
  if (row.status === 'CLOSED') {
    return { label: '已办结', tone: 'success', dueAt: null, remainingMs: null, overdue: false, soon: false }
  }
  if (row.status === 'CANCELLED') {
    return { label: '已作废', tone: 'info', dueAt: null, remainingMs: null, overdue: false, soon: false }
  }
  const start = parseComplaintTime(row.complaintTime)
  if (Number.isNaN(start)) {
    return { label: '—', tone: 'info', dueAt: null, remainingMs: null, overdue: false, soon: false }
  }
  const dueAt = start + COMPLAINT_SLA_HOURS * 3600_000
  const remainingMs = dueAt - now
  if (remainingMs < 0) {
    return { label: '已超时', tone: 'danger', dueAt, remainingMs, overdue: true, soon: false }
  }
  if (remainingMs <= COMPLAINT_SLA_SOON_HOURS * 3600_000) {
    return { label: '即将超时', tone: 'warning', dueAt, remainingMs, overdue: false, soon: true }
  }
  const hours = Math.floor(remainingMs / 3600_000)
  const minutes = Math.max(0, Math.floor((remainingMs % 3600_000) / 60_000))
  return {
    label: hours > 0 ? `剩余 ${hours}h${minutes}m` : `剩余 ${minutes}m`,
    tone: 'success',
    dueAt,
    remainingMs,
    overdue: false,
    soon: false,
  }
}

/** 工单状态是否属于「待受理」 */
export function isPendingAccept(status: string) {
  return status === 'ACCEPTED'
}

/** 工单状态是否属于「办理中」 */
export function isProcessing(status: string) {
  return ['ASSIGNED', 'INVESTIGATING', 'RESOLVED'].includes(status)
}

