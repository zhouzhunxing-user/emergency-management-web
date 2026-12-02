import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
}))

vi.mock('@/utils/request', () => ({ default: request }))

import {
  addDutyShift,
  addDutySpecialDate,
  deleteDutyShift,
  deleteDutySpecialDate,
  editDutyShift,
  editDutySpecialDate,
  getDutyAttendanceRule,
  getDutyShifts,
  getDutySpecialDates,
  saveDutyAttendanceRule,
} from '@/api/dutyConfig'

describe('duty config API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses the duty config endpoints', async () => {
    const shift = {
      shiftName: '白班',
      startTime: '08:00:00',
      endTime: '20:00:00',
      crossDay: 0,
      sortOrder: 0,
      status: 1,
      remark: null,
    }
    const rule = {
      lateToleranceMinutes: 10,
      earlyToleranceMinutes: 10,
      overtimeMonthlyLimit: 36,
      reminderEnabled: 1,
      handoverReviewRequired: 0,
      assessmentPassRate: 95,
    }
    const specialDate = {
      specialDate: '2026-12-31',
      dateName: '测试日期',
      dateType: 'REST' as const,
      remark: null,
      status: 1,
    }

    await getDutyShifts()
    await addDutyShift(shift)
    await editDutyShift({ ...shift, shiftId: 2 })
    await deleteDutyShift(2)
    await getDutyAttendanceRule()
    await saveDutyAttendanceRule(rule)
    await getDutySpecialDates()
    await addDutySpecialDate(specialDate)
    await editDutySpecialDate({ ...specialDate, specialDateId: 3 })
    await deleteDutySpecialDate(3)

    expect(request.get).toHaveBeenCalledWith('/emgDutyConfig/shifts')
    expect(request.post).toHaveBeenCalledWith('/emgDutyConfig/shifts', shift)
    expect(request.put).toHaveBeenCalledWith('/emgDutyConfig/shifts', { ...shift, shiftId: 2 })
    expect(request.delete).toHaveBeenCalledWith('/emgDutyConfig/shifts/2')
    expect(request.get).toHaveBeenCalledWith('/emgDutyConfig/attendance-rule')
    expect(request.put).toHaveBeenCalledWith('/emgDutyConfig/attendance-rule', rule)
    expect(request.get).toHaveBeenCalledWith('/emgDutyConfig/special-dates')
    expect(request.post).toHaveBeenCalledWith('/emgDutyConfig/special-dates', specialDate)
    expect(request.put).toHaveBeenCalledWith('/emgDutyConfig/special-dates', {
      ...specialDate,
      specialDateId: 3,
    })
    expect(request.delete).toHaveBeenCalledWith('/emgDutyConfig/special-dates/3')
  })
})
