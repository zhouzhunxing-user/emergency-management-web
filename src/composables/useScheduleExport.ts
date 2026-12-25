import { ElMessage } from 'element-plus'
import type { DutyScheduleLedger } from '@/types/dutySchedule'
import { downloadBlob } from '@/utils/download'
import type { ScheduleDay, ShiftDefinition } from '@/composables/useScheduleBoard'

function toCsv(header: string[], lines: string[][]) {
  return [header, ...lines]
    .map((line) => line.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
    .join('\r\n')
}

function downloadCsv(filename: string, header: string[], lines: string[][]) {
  const csv = toCsv(header, lines)
  downloadBlob(new globalThis.Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }), filename)
}

export function downloadScheduleCsv(options: {
  days: ScheduleDay[]
  shifts: ShiftDefinition[]
  month: string
  cellGroupName: (day: ScheduleDay, shiftId: number, groupId: number) => string
  cellLeaderName: (day: ScheduleDay, shiftId: number, groupId: number) => string
  cellMemberCount: (day: ScheduleDay, shiftId: number, groupId: number) => number
}) {
  const header = ['日期', '星期', '班次', '班段时间', '班组', '组长', '组员数']
  const lines: string[][] = []
  for (const day of options.days) {
    for (const shift of options.shifts) {
      const groupIds = day.cells[shift.shiftId] || []
      if (!groupIds.length) {
        lines.push([day.date, day.weekday, shift.label, shift.time, '未安排', '—', '0'])
        continue
      }
      for (const groupId of groupIds) {
        lines.push([
          day.date,
          day.weekday,
          shift.label,
          shift.time,
          options.cellGroupName(day, shift.shiftId, groupId),
          options.cellLeaderName(day, shift.shiftId, groupId),
          String(options.cellMemberCount(day, shift.shiftId, groupId)),
        ])
      }
    }
  }
  downloadCsv(`值班排班-${options.month}.csv`, header, lines)
}

export function exportLedgerCsv(ledger: DutyScheduleLedger | null) {
  if (!ledger) {
    ElMessage.warning('暂无可导出的排班台账')
    return
  }
  const header = ['月份', '状态', '版本', '应排岗位', '已排岗位', '覆盖率', '发布人', '发布时间', '调班次数', '考勤正常率', '已确认交接单']
  const lines = ledger.months.map((row) => [
    row.scheduleMonth,
    row.status === 'PUBLISHED' ? '已发布' : '编制中',
    `v${row.version}`,
    String(row.requiredSlots),
    String(row.assignedSlots),
    `${row.coveragePercent}%`,
    row.publishByName || '',
    row.publishTime || '',
    String(row.changeCount),
    row.attendanceNormalRate == null ? '—' : `${row.attendanceNormalRate}%`,
    String(row.handoverConfirmedCount),
  ])
  downloadCsv(`排班台账-${ledger.year}.csv`, header, lines)
}
