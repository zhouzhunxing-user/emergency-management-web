import type { ShareTargetDirectory } from '@/api/resource'

/** 顶栏铃铛未读角标文案：超过 99 显示 99+ */
export function formatUnreadBadge(count: number): string {
  const safe = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0
  return safe > 99 ? '99+' : String(safe)
}

/** 共享接收单位分组 */
export interface ShareTargetGroup {
  /** 分组标识 */
  key: 'INTERNAL' | 'EXTERNAL'
  /** 分组标题 */
  label: string
  /** 分组内单位名称 */
  names: string[]
}

/**
 * 把共享目标目录整理成分组下拉所需的两个分组。
 *
 * @param directory 后端返回的目标目录
 * @returns 平台内单位与外部协作单位两个分组
 */
export function groupShareTargets(directory: ShareTargetDirectory | null | undefined): ShareTargetGroup[] {
  const internal = (directory?.internalOrgs || []).map((item) => item.targetName)
  const external = (directory?.externalTargets || []).map((item) => item.targetName)
  return [
    { key: 'INTERNAL', label: '平台内单位（直发站内通知）', names: internal },
    { key: 'EXTERNAL', label: '邻省及外部协作单位（标准推送接口）', names: external },
  ]
}

/**
 * 把选中的单位名称解析成后端推送入参：
 * 命中平台内机构带 targetOrgId，其余按外部协作单位处理。
 *
 * @param names     选中的单位名称（含 allow-create 临时手输）
 * @param directory 目标目录
 */
export function resolveShareTargets(
  names: string[],
  directory: ShareTargetDirectory | null | undefined,
): Array<{ targetName: string; targetOrgId?: number; targetType: string }> {
  const orgMap = new Map((directory?.internalOrgs || []).map((item) => [item.targetName, item.orgId]))
  const typeMap = new Map(
    (directory?.externalTargets || []).map((item) => [item.targetName, item.targetType]),
  )
  return names
    .map((name) => name.trim())
    .filter((name) => name.length > 0)
    .map((name) => ({
      targetName: name,
      targetOrgId: orgMap.get(name),
      targetType: typeMap.get(name) ?? 'EXTERNAL_PARTNER',
    }))
}

/**
 * 方案物资缺口「发起调拨」跳转参数：带物资与缺口数量，物资页自动打开调拨弹窗预填。
 *
 * @param shortfall 缺口明细
 */
export function buildTransferRoute(shortfall: {
  materialId: number
  gap: number
  materialName?: string
  eventId?: number
}): {
  path: string
  query: Record<string, string>
} {
  const query: Record<string, string> = {
    tab: 'transfer',
    materialId: String(shortfall.materialId),
    mode: 'inbound',
    materialName: shortfall.materialName || '',
    qty: String(Math.max(0, Math.ceil(shortfall.gap))),
  }
  if (shortfall.eventId != null) {
    query.eventId = String(shortfall.eventId)
  }
  return {
    path: '/resource/materials',
    query,
  }
}
