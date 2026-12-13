import request from '@/utils/request'
import type { DutyNoticeItem, NoticeRule, NoticeRuleSaveData } from '@/types/notice'

export function getNoticeRules() {
  return request.get<NoticeRule[]>('/emgDutyNoticeRule/list')
}

export function saveNoticeRule(data: NoticeRuleSaveData) {
  return request.post<void>('/emgDutyNoticeRule', data)
}

export function getMyNotices(unreadOnly = false, limit = 8) {
  return request.get<DutyNoticeItem[]>(
    `/emgDutyNotice/list?unreadOnly=${unreadOnly}&limit=${limit}`,
  )
}

/**
 * 当前用户未读通知数，供顶栏铃铛角标使用。
 */
export function getUnreadNoticeCount() {
  return request.get<number>('/emgDutyNotice/unread-count')
}

/**
 * 我的通知列表（未读优先）。
 */
export function listNotices(unreadOnly = false, limit = 50) {
  return getMyNotices(unreadOnly, limit)
}

export function markNoticeRead(noticeId: number) {
  return request.post<void>(`/emgDutyNotice/${noticeId}/read`)
}

export function markAllNoticesRead() {
  return request.post<number>('/emgDutyNotice/read-all')
}
