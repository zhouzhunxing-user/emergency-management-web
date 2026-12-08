import request from '@/utils/request'

/** 通话方向：呼入 / 外呼 / 多人会议 / 电话群呼 */
export type VoiceCallDirection = 'INBOUND' | 'OUTBOUND' | 'CONFERENCE' | 'GROUP_CALL'
/** 通话状态：响铃 / 通话中 / 已结束 */
export type VoiceCallState = 'RINGING' | 'ACTIVE' | 'ENDED'
/** 录音模式：模拟演练 / 真实录音 / 无录音 */
export type VoiceRecordingMode = 'SIMULATED' | 'LIVE' | 'NONE'
/** 调度动作 */
export type VoiceControlAction = 'MONITOR' | 'BARGE_IN' | 'FORCE_DISCONNECT'

export const voiceDirections: Record<VoiceCallDirection, string> = {
  INBOUND: '呼入',
  OUTBOUND: '外呼',
  CONFERENCE: '多人会议',
  GROUP_CALL: '群呼',
}

export const voiceCallStates: Record<VoiceCallState, string> = {
  RINGING: '响铃中',
  ACTIVE: '通话中',
  ENDED: '已结束',
}

export const voiceActionLabels: Record<string, string> = {
  DIAL: '外呼',
  ANSWER: '接听',
  HANGUP: '挂断',
  MONITOR: '监听',
  BARGE_IN: '强插',
  FORCE_DISCONNECT: '强拆',
  ASR_TRANSCRIBE: 'AI 转写归纳',
  CONFERENCE: '发起多人会议',
  GROUP_CALL: '电话群呼',
}

/** 语音通话记录（对应后端 DutyCallVO） */
export interface VoiceCall {
  callId: number
  orgId: number
  channel: 'VOICE' | 'CUSTOMER'
  callTime: string
  contactNumber: string | null
  callerName: string | null
  receiverId: number | null
  receiverName: string | null
  callSummary: string | null
  durationSeconds: number
  workOrderNo: string | null
  callStatus: string
  recordId: number | null
  recordNo: string | null
  recordStatus: string | null
  intakeMode: string | null
  eventCategory: string | null
  callDirection: VoiceCallDirection | null
  voiceState: VoiceCallState | null
  recordingRef: string | null
  aiSummary: string | null
  participantCount: number
  answeredAt: string | null
  endedAt: string | null
  createTime: string | null
  updateTime: string | null
}

/** 参会人 */
export interface VoiceParticipant {
  name: string
  phone: string
  dept?: string | null
}

/** 调度指令审计条目 */
export interface VoiceActionEntry {
  actionId: number
  actionType: string
  operatorName: string | null
  targetInfo: string | null
  /** LIVE / SIMULATED */
  dispatchMode: string
  resultStatus: string
  remark: string | null
  createTime: string
}

/** 通话详情 */
export interface VoiceDetail {
  call: VoiceCall
  participants: VoiceParticipant[]
  recordingMode: VoiceRecordingMode
  recordingUrl: string | null
  transcriptText: string | null
  aiSummary: string | null
  actions: VoiceActionEntry[]
}

/** 对接模式：区分模拟演练与真实接入，前端严禁把模拟显示成已接入 */
export interface VoiceIntegrationMode {
  fusionCommMode: 'MOCK' | 'LIVE'
  fusionCommStatus: string
  asrMode: 'MOCK' | 'LIVE'
  complaintMode: 'MOCK' | 'LIVE'
  complaintStatus: string
}

export function getVoiceIntegrationMode() {
  return request.get<VoiceIntegrationMode>('/emgDutyCall/integration-mode')
}

export function listActiveVoiceCalls() {
  return request.get<VoiceCall[]>('/emgDutyCall/active')
}

export function simulateInboundCall(data?: {
  callerName?: string
  contactNumber?: string
  reason?: string
}) {
  return request.post<VoiceCall>('/emgDutyCall/voice/simulate-inbound', data ?? {})
}

export function dialVoiceCall(data: { targetName: string; contactNumber: string; note?: string }) {
  return request.post<VoiceCall>('/emgDutyCall/voice/dial', data)
}

export function createVoiceConference(data: { topic: string; participants: VoiceParticipant[] }) {
  return request.post<VoiceCall>('/emgDutyCall/voice/conference', data)
}

export function createVoiceGroupCall(data: {
  topic: string
  announcement?: string
  participants: VoiceParticipant[]
}) {
  return request.post<VoiceCall>('/emgDutyCall/voice/group-call', data)
}

export function answerVoiceCall(callId: number) {
  return request.post<VoiceCall>(`/emgDutyCall/${callId}/voice/answer`, {})
}

export function hangupVoiceCall(callId: number) {
  return request.post<VoiceCall>(`/emgDutyCall/${callId}/voice/hangup`, {})
}

export function controlVoiceCall(
  callId: number,
  data: { action: VoiceControlAction; remark?: string },
) {
  return request.post<VoiceCall>(`/emgDutyCall/${callId}/voice/control`, data)
}

export function transcribeVoiceCall(callId: number) {
  return request.post<VoiceDetail>(`/emgDutyCall/${callId}/voice/transcribe`, {})
}

export function getVoiceDetail(callId: number) {
  return request.get<VoiceDetail>(`/emgDutyCall/${callId}/voice/detail`)
}
