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

/** 模拟接收 96122 工单：仅模拟模式 + 分派权限 + 非只读 */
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
