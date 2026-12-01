import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
}))

vi.mock('@/utils/request', () => ({ default: request }))

import {
  generateDutySchedule,
  getDutyLeaderCandidates,
  getDutySchedule,
  getDutyScheduleMeta,
  publishDutySchedule,
  setDutyGroupLeader,
  updateDutyScheduleCell,
  withdrawDutySchedule,
} from '@/api/dutySchedule'

describe('duty schedule API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses the schedule endpoints', async () => {
    const generatePayload = {
      scheduleMonth: '2026-12',
      groupIds: [1, 2, 3, 4],
      shiftIds: [1, 6, 17],
      daysPerTurn: 2,
      direction: 'FORWARD' as const,
      startGroupId: 1,
      startShiftId: 1,
    }
    const cellPayload = {
      scheduleId: 1,
      dutyDate: '2026-12-01',
      shiftId: 1,
      groupId: 2,
    }

    await getDutyScheduleMeta()
    await getDutyLeaderCandidates(1)
    await setDutyGroupLeader(1, 2)
    await getDutySchedule('2026-12')
    await generateDutySchedule(generatePayload)
    await updateDutyScheduleCell(cellPayload)
    await publishDutySchedule(1)
    await withdrawDutySchedule(1)

    expect(request.get).toHaveBeenCalledWith('/emgDutySchedule/meta')
    expect(request.get).toHaveBeenCalledWith('/emgDutySchedule/groups/1/leader-candidates')
    expect(request.put).toHaveBeenCalledWith('/emgDutySchedule/groups/1/leader', { userId: 2 })
    expect(request.get).toHaveBeenCalledWith('/emgDutySchedule?month=2026-12')
    expect(request.post).toHaveBeenCalledWith('/emgDutySchedule/generate', generatePayload)
    expect(request.put).toHaveBeenCalledWith('/emgDutySchedule/cell', cellPayload)
    expect(request.post).toHaveBeenCalledWith('/emgDutySchedule/1/publish')
    expect(request.post).toHaveBeenCalledWith('/emgDutySchedule/1/withdraw')
  })
})
