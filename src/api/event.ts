import request from '@/utils/request'
import type { DutyRecordLinkEventPayload, EventOutcome } from '@/types/event'

/** 查询事件的处置结果 */
export function getEventOutcome(eventId: number) {
  return request.get<EventOutcome | null>(`/emgEventOutcome/by-event/${eventId}`)
}

/** 保存处置结果 */
export function saveEventOutcome(payload: EventOutcome) {
  return request.put<number>('/emgEventOutcome', payload)
}

/** 确认处置结果 */
export function confirmEventOutcome(outcomeId: number) {
  return request.post<void>(`/emgEventOutcome/${outcomeId}/confirm`)
}

/** 值班记录关联事件或登记为新事件 */
export function linkDutyRecordEvent(recordId: number, payload: DutyRecordLinkEventPayload) {
  return request.post<void>(`/emgDutyRecord/${recordId}/link-event`, payload)
}
