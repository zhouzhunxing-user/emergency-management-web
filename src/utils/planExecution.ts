import type { PlanSnapshotRow } from '@/types/plan'

export const EXEC_STATUS_LABELS: Record<string, string> = {
  PENDING: '待执行',
  IN_PROGRESS: '执行中',
  DONE: '已完成',
  ABNORMAL: '异常',
}

export function execStatusLabel(status?: string): string {
  return EXEC_STATUS_LABELS[status || 'PENDING'] || '待执行'
}

export function execStatusTag(status?: string): 'success' | 'primary' | 'danger' | 'info' {
  if (status === 'DONE') return 'success'
  if (status === 'IN_PROGRESS') return 'primary'
  if (status === 'ABNORMAL') return 'danger'
  return 'info'
}

export function calcExecStats(rows: PlanSnapshotRow[]) {
  const total = rows.length
  const done = rows.filter((r) => r.execStatus === 'DONE').length
  const percent = total ? Math.round((done / total) * 100) : 0
  return { total, done, percent }
}
