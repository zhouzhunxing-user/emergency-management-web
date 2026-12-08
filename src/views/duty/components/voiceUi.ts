import type { VoiceControlAction, VoiceIntegrationMode, VoiceRecordingMode } from '@/api/dutyVoice'

/**
 * 融合语音调度台的展示判定。
 * 统一放在这里，组件与单测共用同一份判断，避免各页面各写一套导致「模拟被显示成已接入」。
 */

/** 模拟模式：只有后端明确返回 LIVE 才算真实接入，其余一律按模拟演练展示 */
export function isMockMode(mode?: VoiceIntegrationMode | null) {
  return mode?.fusionCommMode !== 'LIVE'
}

/** 模拟来电弹屏入口：仅模拟模式 + 有呼叫权限 + 非只读 */
export function canShowSimulateEntry(
  mode: VoiceIntegrationMode | null | undefined,
  canCall: boolean,
  readOnly: boolean,
) {
  return isMockMode(mode) && canCall && !readOnly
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

/** 演练示例音轨的固定标注，严禁换成「真实录音」类措辞 */
export const SIMULATED_RECORDING_NOTE =
  '演练示例音轨 · 接入真实语音网关后播放实际通话录音'

/** 录音区三分支：模拟演练 / 真实录音 / 无录音 */
export function recordingView(
  mode?: VoiceRecordingMode | null,
  url?: string | null,
): RecordingView {
  if (mode === 'SIMULATED') return { kind: 'SIMULATED', note: SIMULATED_RECORDING_NOTE }
  if (mode === 'LIVE' && url) return { kind: 'LIVE', src: url }
  return { kind: 'NONE' }
}

/** 当前状态下可用的调度动作，ENDED 一律不显示任何调度按钮 */
export function availableCallActions(
  voiceState: string | null | undefined,
  canCall: boolean,
  canMonitor: boolean,
): VoiceControlAction[] {
  if (!canCall) return []
  if (voiceState === 'RINGING') return []
  if (voiceState !== 'ACTIVE') return []
  return canMonitor ? ['MONITOR', 'BARGE_IN', 'FORCE_DISCONNECT'] : []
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
