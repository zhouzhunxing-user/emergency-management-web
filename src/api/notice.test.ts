import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
}))

vi.mock('@/utils/request', () => ({ default: request }))

import {
  getMyNotices,
  getNoticeRules,
  markAllNoticesRead,
  markNoticeRead,
  saveNoticeRule,
} from '@/api/notice'

describe('notice API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses the notice rule endpoints', async () => {
    await getNoticeRules()
    await saveNoticeRule({
      sceneCode: 'HANDOVER_OVERDUE',
      level: 'DANGER',
      enabled: true,
      receiverRoles: ['DUTY_LEADER'],
      receiverUserIds: [12],
      channels: ['SITE'],
      escalateMinutes: 30,
      escalateRoles: ['BUSINESS_ADMIN'],
    })

    expect(request.get).toHaveBeenCalledWith('/emgDutyNoticeRule/list')
    expect(request.post).toHaveBeenCalledWith('/emgDutyNoticeRule', {
      sceneCode: 'HANDOVER_OVERDUE',
      level: 'DANGER',
      enabled: true,
      receiverRoles: ['DUTY_LEADER'],
      receiverUserIds: [12],
      channels: ['SITE'],
      escalateMinutes: 30,
      escalateRoles: ['BUSINESS_ADMIN'],
    })
  })

  it('uses the personal notice endpoints', async () => {
    await getMyNotices()
    await getMyNotices(true, 20)
    await markNoticeRead(9)
    await markAllNoticesRead()

    expect(request.get).toHaveBeenNthCalledWith(1, '/emgDutyNotice/list?unreadOnly=false&limit=8')
    expect(request.get).toHaveBeenNthCalledWith(2, '/emgDutyNotice/list?unreadOnly=true&limit=20')
    expect(request.post).toHaveBeenNthCalledWith(1, '/emgDutyNotice/9/read')
    expect(request.post).toHaveBeenNthCalledWith(2, '/emgDutyNotice/read-all')
  })
})
