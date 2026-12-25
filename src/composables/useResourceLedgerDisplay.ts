const AUDIT_LABELS: Record<string, string> = { PENDING: '待审核', APPROVED: '已审核', REJECTED: '已驳回' }
const CERT_LABELS: Record<string, string> = {
  VALID: '有效',
  EXPIRING: '即将到期',
  EXPIRED: '已过期',
  NONE: '无资质',
}
const STAFF_STATUS_LABELS: Record<string, string> = {
  ON_DUTY: '在岗',
  STANDBY: '备勤',
  LEAVE: '休假',
  TRAINING: '培训',
}
const TASK_STATUS_LABELS: Record<string, string> = {
  PENDING: '待接受',
  ACCEPTED: '已接受',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
}
const VEHICLE_STATUS_LABELS: Record<string, string> = {
  AVAILABLE: '可用',
  IN_USE: '在用',
  REPAIR: '维修',
  DISABLED: '停用',
}

export function auditLabel(status: string) {
  return AUDIT_LABELS[status] || status
}

export function auditTag(status: string) {
  return status === 'APPROVED' ? 'success' : status === 'REJECTED' ? 'danger' : 'warning'
}

export function certLabel(state?: string) {
  return CERT_LABELS[state || 'NONE'] || '无资质'
}

export function certTag(state?: string) {
  return state === 'VALID' ? 'success' : state === 'EXPIRING' ? 'warning' : state === 'EXPIRED' ? 'danger' : 'info'
}

export function staffStatusLabel(status: string) {
  return STAFF_STATUS_LABELS[status] || status
}

/** 今日值守状态标签语气：请假 danger / 值班 primary / 轮休 info / 可用 success */
export function dutyHintTag(hint: string): 'danger' | 'primary' | 'info' | 'success' {
  if (hint === '值守请假中') return 'danger'
  if (hint === '今日值班') return 'primary'
  if (hint === '今日轮休') return 'info'
  return 'success'
}

export function ageOf(birthMonth?: string | null) {
  if (!birthMonth) return '—'
  const parts = birthMonth.split('-')
  if (parts.length < 1) return '—'
  const year = Number(parts[0])
  const month = parts.length > 1 ? Number(parts[1]) : 1
  if (!year || Number.isNaN(year)) return '—'
  const now = new Date()
  let age = now.getFullYear() - year
  if (now.getMonth() + 1 < month) age--
  return age > 0 ? `${age} 岁` : '—'
}

export function taskStatusLabel(status: string) {
  return TASK_STATUS_LABELS[status] || status
}

export function vehicleStatusLabel(status: string) {
  return VEHICLE_STATUS_LABELS[status] || status
}
