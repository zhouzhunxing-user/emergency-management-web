/** 方案生成页纯函数与状态映射：拆分子组件共用，行为与原页面保持一致 */

export const EVENT_STATUS: Record<string, string> = {
  PENDING: '待生成方案',
  GENERATED: '已生成初稿',
  PUSHED: '已推送',
  HANDLING: '处置中',
  CLOSED: '已闭环',
  CANCELED: '已作废',
}

export const DISPOSAL_STATUS: Record<string, string> = {
  DRAFT: '草稿',
  PUSHED: '已推送',
  CLOSED: '已闭环',
  CANCELED: '已作废',
}

export const MOVE_STATUS: Record<string, string> = {
  PENDING: '待审批',
  ACCEPTED: '已出库',
  REJECTED: '已驳回',
}

export function nowText() {
  // 只取一次当前时刻，避免跨零点时日期与时分秒来自不同瞬间拼出差一天的时间
  const now = new Date()
  const dateText = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(now)
  // 用 h23 而非 hour12:false，杜绝零点被格式化成 24:xx 导致后端拒收
  const timeText = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai',
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(now)
  return `${dateText} ${timeText}`
}

export function statusLabel(status: string | undefined) {
  return EVENT_STATUS[status || ''] || status || '—'
}

export function disposalStatusLabel(status: string | undefined) {
  return DISPOSAL_STATUS[status || ''] || status || '—'
}

export function statusTag(status: string | undefined) {
  if (status === 'CLOSED') return 'success'
  if (status === 'PUSHED' || status === 'HANDLING') return 'primary'
  if (status === 'GENERATED') return 'warning'
  if (status === 'CANCELED') return 'danger'
  return 'info'
}

export function moveStatusLabel(status: string | undefined) {
  return MOVE_STATUS[status || ''] || status || '—'
}

export function moveStatusTag(status: string | undefined) {
  if (status === 'ACCEPTED') return 'success'
  if (status === 'REJECTED') return 'danger'
  return 'warning'
}
