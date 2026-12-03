import request from '@/utils/request'
import type { EvalIndicatorSystem, EvalSetting } from '@/types/evaluation'

// ------------------------------------------------------------------ 指标体系

export function listEvalSystems(params: {
  evalType?: string
  status?: string
  keyword?: string
} = {}) {
  const query = new URLSearchParams()
  if (params.evalType) query.set('evalType', params.evalType)
  if (params.status) query.set('status', params.status)
  if (params.keyword) query.set('keyword', params.keyword)
  const text = query.toString()
  return request.get<EvalIndicatorSystem[]>(`/emgEvalIndicator/systems${text ? `?${text}` : ''}`)
}

export function getEvalSystem(id: number) {
  return request.get<EvalIndicatorSystem>(`/emgEvalIndicator/systems/${id}`)
}

export function addEvalSystem(data: EvalIndicatorSystem) {
  return request.post<number>('/emgEvalIndicator/systems', data)
}

export function editEvalSystem(id: number, data: EvalIndicatorSystem) {
  return request.put<number>(`/emgEvalIndicator/systems/${id}`, data)
}

export function publishEvalSystem(id: number) {
  return request.post<void>(`/emgEvalIndicator/systems/${id}/publish`)
}

export function disableEvalSystem(id: number) {
  return request.post<void>(`/emgEvalIndicator/systems/${id}/disable`)
}

export function copyEvalSystem(id: number) {
  return request.post<number>(`/emgEvalIndicator/systems/${id}/copy`)
}

export function deleteEvalSystem(id: number) {
  return request.delete<void>(`/emgEvalIndicator/systems/${id}`)
}

// ------------------------------------------------------------------ 评估设置

export function getEvalSetting() {
  return request.get<EvalSetting>('/emgEvalSetting')
}

export function saveEvalSetting(data: EvalSetting) {
  return request.put<number>('/emgEvalSetting', data)
}
