import type { DutyAttendance } from '@/types/dutyAttendance'

/**
 * 出勤率口径与后端 `DutyAttendanceServiceImpl.assessment()` / 排班台账完全一致：
 * 分母含当月已结束应出勤班次（NORMAL/LATE/EARLY/ABSENT 及已结束的 NOT_SYNCED 且 businessStatus 为“无打卡记录”），
 * 不含请假（LEAVE）与未到班/进行中班次；分子为正常或已补签/申诉通过；
 * 无应出勤班次时返回 null（前端展示“—”），绝不返回虚假的 100。
 */
export function attendanceRate(records: DutyAttendance[]): number | null {
  const applicable = records.filter(
    ({ attendanceStatus, businessStatus }) =>
      ['NORMAL', 'LATE', 'EARLY', 'ABSENT'].includes(attendanceStatus) ||
      (attendanceStatus === 'NOT_SYNCED' && businessStatus === '无打卡记录'),
  )
  if (!applicable.length) return null
  const normalCount = applicable.filter(
    ({ attendanceStatus, appealPassed, makeupFlag }) =>
      attendanceStatus === 'NORMAL' || appealPassed === 1 || makeupFlag === 1,
  ).length
  return Number(((normalCount * 100) / applicable.length).toFixed(1))
}

/** 已补签或申诉通过的行对外视为正常，保证状态筛选与考核/台账口径一致。 */
export function effectiveAttendanceStatus(
  record: DutyAttendance,
): DutyAttendance['attendanceStatus'] {
  if (record.makeupFlag === 1 || record.appealPassed === 1) return 'NORMAL'
  return record.attendanceStatus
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

export function formatAttendanceRate(records: DutyAttendance[]): string {
  const rate = attendanceRate(records)
  return rate == null ? '—' : `${rate.toFixed(1)}%`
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
