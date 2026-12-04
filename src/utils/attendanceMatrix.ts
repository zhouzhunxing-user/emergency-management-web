import type { DutyAttendance } from '@/types/dutyAttendance'

export function attendanceRate(records: DutyAttendance[]) {
  const applicable = records.filter(
    ({ attendanceStatus }) => attendanceStatus !== 'LEAVE' && attendanceStatus !== 'NOT_SYNCED',
  )
  if (!applicable.length) return null
  const absent = applicable.filter(
    ({ attendanceStatus, appealPassed, makeupFlag }) =>
      attendanceStatus === 'ABSENT' && appealPassed !== 1 && makeupFlag !== 1,
  ).length
  return (100 * (applicable.length - absent)) / applicable.length
}

export function isAttendanceException(record: DutyAttendance) {
  if (record.appealPassed === 1 || record.makeupFlag === 1) return false
  return (
    ['LATE', 'EARLY', 'ABSENT'].includes(record.attendanceStatus) ||
    (record.attendanceStatus === 'NORMAL' &&
      (Number(record.lateMinutes) > 0 || Number(record.earlyMinutes) > 0))
  )
}

export const attendanceLabels: Record<DutyAttendance['attendanceStatus'], string> = {
  NORMAL: '正常',
  LATE: '迟到',
  EARLY: '早退',
  ABSENT: '缺勤',
  LEAVE: '请假',
  NOT_SYNCED: '未打卡',
}

export function formatAttendanceRate(records: DutyAttendance[]) {
  const value = attendanceRate(records)
  return value === null ? '—' : `${value.toFixed(1)}%`
}

export function buildAttendanceMatrix(records: DutyAttendance[]) {
  const people = new Map<
    string,
    {
      key: string
      nickName: string
      employeeNo: string
      orgName: string
      records: DutyAttendance[]
      days: Record<string, DutyAttendance[]>
    }
  >()
  for (const record of records) {
    const key = `${record.orgId}:${record.userId}`
    let person = people.get(key)
    if (!person) {
      person = {
        key,
        nickName: record.nickName,
        employeeNo: record.externalEmployeeNo,
        orgName: record.orgName,
        records: [],
        days: {},
      }
      people.set(key, person)
    }
    person.records.push(record)
    const cell = (person.days[record.attendanceDate] ??= [])
    cell.push(record)
  }
  return [...people.values()].sort(
    (a, b) => a.nickName.localeCompare(b.nickName, 'zh-CN') || a.key.localeCompare(b.key),
  )
}

export function attendanceDates(month: string) {
  const [year, monthNumber] = month.split('-').map(Number)
  if (!year || !monthNumber || monthNumber < 1 || monthNumber > 12) return []
  return Array.from(
    { length: new Date(year, monthNumber, 0).getDate() },
    (_, index) => `${month}-${String(index + 1).padStart(2, '0')}`,
  )
}
