import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
}))

vi.mock('@/utils/request', () => ({ default: request }))

import {
  getAttendanceDaily,
  getAttendanceExceptions,
  getAttendanceList,
  getAttendanceSyncLogs,
  handleAttendanceException,
} from '@/api/dutyAttendance'

describe('duty attendance API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses the attendance endpoints', async () => {
    await getAttendanceDaily('2026-11-29')
    await getAttendanceList('2026-11', 2, 'LATE')
    await getAttendanceExceptions('2026-11')
    await handleAttendanceException(3, '已核实')
    await getAttendanceSyncLogs()

    expect(request.get).toHaveBeenCalledWith('/emgDutyAttendance/daily?date=2026-11-29')
    expect(request.get).toHaveBeenCalledWith(
      '/emgDutyAttendance/list?month=2026-11&userId=2&status=LATE',
    )
    expect(request.get).toHaveBeenCalledWith('/emgDutyAttendance/exceptions?month=2026-11')
    expect(request.post).toHaveBeenCalledWith('/emgDutyAttendance/3/handle', {
      remark: '已核实',
    })
    expect(request.get).toHaveBeenCalledWith('/emgDutyAttendance/sync-logs')
  })
})
