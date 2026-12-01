import type { DutyRecord } from '@/types/duty'
import { getSourceLabel, getStatusLabel, getTypeLabel } from '@/config/duty'

export function exportDutyRecordsCsv(records: DutyRecord[]) {
  const header = [
    '事项编号',
    '所属班次日期',
    '所属班次',
    '发生时间',
    '事项标题',
    '类型',
    '来源',
    '来源编号',
    '记录人',
    '责任人',
    '状态',
    '重点关注',
    '涉及单位',
    '地点',
    '联系人',
    '联系电话',
  ]
  const rows = records.map((record) => [
    record.recordNo,
    record.shiftDate || '',
    record.shiftName || '',
    record.happenTime || '',
    record.recordTitle,
    getTypeLabel(record.recordType),
    getSourceLabel(record.source),
    record.sourceNo || '',
    record.ownerName || '',
    record.assigneeName || '',
    getStatusLabel(record.recordStatus),
    record.focusFlag ? '是' : '否',
    record.involvedUnit || '',
    record.location || '',
    record.contactName || '',
    record.contactPhone || '',
  ])
  const csv = [header, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
    .join('\n')
  const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `值班事项台账-${new Date().toISOString().slice(0, 10)}.csv`
  link.click()
  URL.revokeObjectURL(url)
}
