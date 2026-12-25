import type { ResourceEventOption } from '@/api/resource'
import type { ResourceMaterial } from '@/types/resource'

/** 物资管理页展示层映射与纯函数（状态文案、标签色、效期排序等） */
export const MOVE_STATUS: Record<string, string> = {
  PENDING: '待审批',
  ACCEPTED: '已验收',
  REJECTED: '已驳回',
  CANCELLED: '已撤回',
}

export const TRANSFER_STATUS: Record<string, string> = {
  PENDING: '待审批',
  APPROVED: '已审批',
  OUTBOUND: '已出库',
  SIGNED: '已签收',
  RETURNED: '已归还',
  REJECTED: '已驳回',
  CANCELLED: '已取消',
}

export const CHECK_STATUS: Record<string, string> = {
  DRAFT: '草稿',
  CHECKING: '盘点中',
  DIFF_PENDING: '差异待审批',
  ADJUSTED: '已调整',
  REJECTED: '已驳回',
}

export const PRIORITY: Record<string, string> = {
  LOW: '低',
  NORMAL: '普通',
  HIGH: '高',
  URGENT: '紧急',
}

export const IOT_STATUS: Record<string, string> = {
  ONLINE: '在线',
  ALARM: '告警',
  OFFLINE: '离线',
  UNKNOWN: '未接入',
}

export const TRANSFER_ACTIONS: Record<string, string> = {
  CREATE: '提交申请',
  APPROVE: '审批通过',
  REJECT: '审批驳回',
  CANCEL: '取消调拨',
  OUTBOUND: '调拨出库',
  REJECT_OUTBOUND: '拒收/退回出库',
  SIGN: '调入签收',
  RETURN: '物资归还',
  EXCEPTION: '异常登记',
  NOTE: '历史状态',
}

export const TRANSFER_SCOPE: Record<string, string> = {
  INTERNAL: '本机构内',
  CROSS_OUT: '跨机构调出',
  CROSS_IN: '跨机构调入',
  CROSS: '跨机构',
}

export function moveStatusLabel(status: string) {
  return MOVE_STATUS[status] || status
}

export function transferStatusLabel(status: string) {
  return TRANSFER_STATUS[status] || status
}

export function checkStatusLabel(status: string) {
  return CHECK_STATUS[status] || status
}

export function priorityLabel(priority: string) {
  return PRIORITY[priority] || priority
}

export function iotLabel(status: string) {
  return IOT_STATUS[status] || status
}

export function transferActionLabel(action: string) {
  return TRANSFER_ACTIONS[action] || action
}

export function transferScopeLabel(scope?: string) {
  return TRANSFER_SCOPE[scope || ''] || '跨机构'
}

export function transferScopeTag(scope?: string): 'info' | 'primary' | 'success' | 'warning' {
  return scope === 'INTERNAL'
    ? 'info'
    : scope === 'CROSS_OUT'
      ? 'primary'
      : scope === 'CROSS_IN'
        ? 'success'
        : 'warning'
}

export function statusTag(status: string) {
  if (['ACCEPTED', 'SIGNED', 'ADJUSTED', 'RETURNED'].includes(status)) return 'success'
  if (['REJECTED'].includes(status)) return 'danger'
  if (['CANCELLED'].includes(status)) return 'info'
  if (['OUTBOUND', 'APPROVED'].includes(status)) return 'primary'
  return 'warning'
}

export function today() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
}

/** 效期排序：临期（剩余天数升序）→ 效期正常（到期日升序）→ 未设效期 → 已过期 */
export function expireOrderOf(item: ResourceMaterial): number {
  if (item.expireState === 'EXPIRING') return 0
  if (item.expireState === 'VALID') return 1
  if (item.expireState === 'EXPIRED') return 3
  if (!item.expireDate) return 2
  return item.expireState === 'NONE' ? 2 : 1
}

export function expireSortValue(item: ResourceMaterial): number {
  if (!item.expireDate) return Number.MAX_SAFE_INTEGER
  const time = new Date(item.expireDate).getTime()
  return Number.isNaN(time) ? Number.MAX_SAFE_INTEGER : time
}

/** 启用物资按效期紧急程度排序，供出入库与调拨下拉使用 */
export function sortActiveMaterials(list: ResourceMaterial[]) {
  return [...list].sort((a, b) => {
    const orderDiff = expireOrderOf(a) - expireOrderOf(b)
    if (orderDiff !== 0) return orderDiff
    const timeDiff = expireSortValue(a) - expireSortValue(b)
    if (timeDiff !== 0) return timeDiff
    return a.materialId - b.materialId
  })
}

export function eventOptionLabel(item: ResourceEventOption, currentOrgId?: number) {
  const closedTag = item.status === 'CLOSED' ? '（已闭环）' : ''
  const orgTag = item.orgName && item.orgId && item.orgId !== currentOrgId ? ` · ${item.orgName}` : ''
  return `${item.eventNo} ${item.title}${closedTag}${orgTag}`
}
