import type { VoiceControlAction, VoiceIntegrationMode, VoiceRecordingMode } from '@/api/dutyVoice'

/**
 * 融合语音调度台的展示判定。
 * 统一放在这里，组件与单测共用同一份判断，避免各页面各写一套导致「模拟被显示成已接入」。
 */

/** 展示用模式：只有后端明确 LIVE 才算真实接入，其余（含尚未取到）一律按模拟演练展示 */
export function isMockMode(mode?: VoiceIntegrationMode | null) {
  return mode?.fusionCommMode !== 'LIVE'
}

/**
 * 模拟来电弹屏入口：必须明确处于 MOCK。
 * 接口返回前 mode 为空时也不显示，避免 LIVE 环境首屏闪现「模拟来电」。
 */
export function canShowSimulateEntry(
  mode: VoiceIntegrationMode | null | undefined,
  canCall: boolean,
  readOnly: boolean,
) {
  return mode?.fusionCommMode === 'MOCK' && canCall && !readOnly
}

/** 监听 / 强插 / 强拆 / 会议 / 群呼：需要值班长调度权限且非只读 */
export function canShowMonitorActions(canMonitor: boolean, readOnly: boolean) {
  return canMonitor && !readOnly
}

/** 强拆原因必填，空字符串（含纯空白）不允许提交 */
export function forceDisconnectReady(remark?: string | null) {
  return !!remark && remark.trim().length > 0
}

export type RecordingView =
  | { kind: 'SIMULATED'; note: string }
  | { kind: 'LIVE'; src: string }
  | { kind: 'NONE' }

/** 站内闭环音轨标注，对接真实语音网关后自动播放实际通话录音 */
export const SIMULATED_RECORDING_NOTE =
  '站内录音回放 · 对接语音网关后自动加载实时通话录音'

/** 录音区三分支：模拟演练 / 真实录音 / 无录音 */
export function recordingView(
  mode?: VoiceRecordingMode | null,
  url?: string | null,
): RecordingView {
  if (mode === 'SIMULATED') return { kind: 'SIMULATED', note: SIMULATED_RECORDING_NOTE }
  if (mode === 'LIVE' && url) return { kind: 'LIVE', src: url }
  return { kind: 'NONE' }
}

/** 通话中可执行的动作：挂断看呼叫权，监听/强插/强拆独立看调度权 */
export type CallAction = 'HANGUP' | VoiceControlAction

export function availableCallActions(
  voiceState: string | null | undefined,
  canCall: boolean,
  canMonitor: boolean,
): CallAction[] {
  if (voiceState !== 'ACTIVE') return []
  const actions: CallAction[] = []
  if (canCall) actions.push('HANGUP')
  // 调度权与呼叫权互不依赖：只授予 monitor 的角色也应能监听/强插/强拆
  if (canMonitor) actions.push('MONITOR', 'BARGE_IN', 'FORCE_DISCONNECT')
  return actions
}

/** 通话秒表：响铃从 callTime 起算，通话中从 answeredAt 起算 */
export function callElapsedSeconds(
  call: { voiceState?: string | null; callTime?: string | null; answeredAt?: string | null },
  now: number,
) {
  const from = call.voiceState === 'ACTIVE' ? call.answeredAt || call.callTime : call.callTime
  if (!from) return 0
  const start = new Date(from.replace(' ', 'T')).getTime()
  if (Number.isNaN(start)) return 0
  return Math.max(0, Math.floor((now - start) / 1000))
}

/** 秒表展示 mm:ss */
export function formatCallTimer(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

/** 通讯录多选后能否一键开会/群呼：至少 2 人且有调度权限 */
export function bulkCallReady(selectedCount: number, canMonitor: boolean, readOnly = false) {
  return canMonitor && !readOnly && selectedCount >= 2
}

/** 后端被叫人姓名 / 参会人姓名均为 50 字上限，超出直接截断避免 400 */
export function clampPersonName(name?: string | null, max = 50) {
  const text = (name ?? '').trim()
  return text.length <= max ? text : text.slice(0, max)
}
