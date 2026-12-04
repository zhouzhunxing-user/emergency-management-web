import { describe, expect, it } from 'vitest'
import type { DutyAttendance } from '@/types/dutyAttendance'
import {
  attendanceDates,
  attendanceRate,
  buildAttendanceMatrix,
  isAttendanceException,
} from './attendanceMatrix'

function row(
  status: DutyAttendance['attendanceStatus'],
  extra: Partial<DutyAttendance> = {},
): DutyAttendance {
  return {
    attendanceId: 1,
    userId: 2,
    orgId: 3,
    externalEmployeeNo: 'E02',
    nickName: '示例',
    username: 'test',
    orgName: '机构',
    attendanceDate: '2026-11-30',
    shiftName: '白班',
    scheduledStart: null,
    scheduledEnd: null,
    checkInTime: null,
    checkOutTime: null,
    attendanceStatus: status,
    lateMinutes: 0,
    earlyMinutes: 0,
    workMinutes: 0,
    exceptionHandled: 0,
    exceptionRemark: null,
    handlerName: null,
    handledTime: null,
    ...extra,
  }
}

describe('attendance matrix', () => {
  it('keeps multiple shifts per day and separates organisations', () => {
    const records = [
      row('NORMAL'),
      row('ABSENT', { attendanceId: 2 }),
      row('NOT_SYNCED', { orgId: 4, attendanceId: null }),
    ]
    const groups = buildAttendanceMatrix(records)
    expect(groups.map((group) => [group.key, group.days['2026-11-30']?.length])).toEqual([
      ['3:2', 2],
      ['4:2', 1],
    ])
  })

  it('excludes leave and unsynced shifts from the denominator and exceptions', () => {
    const leave = row('LEAVE', { lateMinutes: 5 })
    const pending = row('NOT_SYNCED', { attendanceId: null })
    expect(attendanceRate([row('NORMAL'), row('ABSENT'), leave, pending])).toBe(50)
    expect(attendanceRate([leave, pending])).toBeNull()
    expect(isAttendanceException(leave)).toBe(false)
    expect(isAttendanceException(pending)).toBe(false)
    expect(isAttendanceException(row('NORMAL', { earlyMinutes: 5 }))).toBe(true)
    const madeUp = row('ABSENT', { makeupFlag: 1 })
    expect(isAttendanceException(madeUp)).toBe(false)
    expect(attendanceRate([row('NORMAL'), madeUp])).toBe(100)
  })

  it('uses the selected calendar month including leap days', () => {
    expect(attendanceDates('2028-02').at(-1)).toBe('2028-02-29')
    expect(attendanceDates('2026-02')).toHaveLength(28)
  })
})
