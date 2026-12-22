import type { ResourceMaterial, WarehouseMapHub, WarehouseResourceCounts } from '@/types/resource'

/** 单图层键：与资源图层配置一致，排除全部图层与仓库图层 */
export const WAREHOUSE_SINGLE_LAYERS = ['material', 'org', 'team', 'vehicle', 'expert'] as const

export type WarehouseSingleLayer = (typeof WAREHOUSE_SINGLE_LAYERS)[number]

/** 是否单图层视图 */
export function isWarehouseSingleLayer(layer: string): layer is WarehouseSingleLayer {
  return (WAREHOUSE_SINGLE_LAYERS as readonly string[]).includes(layer)
}

/** 五类挂载资源汇总摘要：物资3 · 机构1 · 队伍1 · 运力2 · 专家2 */
export function warehouseSummary(counts: WarehouseResourceCounts) {
  return `物资${counts.material} · 机构${counts.org} · 队伍${counts.team} · 运力${counts.vehicle} · 专家${counts.expert}`
}

/** 当前图层徽标数量：全部/仓库图层取五类合计，单图层取该类数量 */
export function warehouseLayerCount(hub: WarehouseMapHub, layer: string) {
  return isWarehouseSingleLayer(layer) ? hub.counts[layer] : hub.counts.total
}

/** 当前图层摘要：单图层显示该类条数，全部/仓库图层显示五类汇总 */
export function warehouseLayerSummary(hub: WarehouseMapHub, layer: string) {
  if (!isWarehouseSingleLayer(layer)) {
    return hub.counts.total > 0 ? warehouseSummary(hub.counts) : '本仓暂无挂载资源'
  }
  return `${layerLabel(layer)} ${hub.counts[layer]} 项`
}

function layerLabel(layer: WarehouseSingleLayer) {
  return { material: '物资', org: '应急机构', team: '救援队伍', vehicle: '应急运力', expert: '应急专家' }[layer]
}

/** 物资下拉统一文案：临期优先使用、已过期均带后缀提示 */
export function formatMaterialOptionLabel(item: ResourceMaterial): string {
  const suffix =
    item.expireState === 'EXPIRING'
      ? item.expireDaysLeft == null
        ? ' [临期·优先使用]'
        : ` [临期·优先使用·剩${item.expireDaysLeft}天]`
      : item.expireState === 'EXPIRED'
        ? ' [已过期]'
        : ''
  return `${item.materialName}${item.spec ? ` ${item.spec}` : ''}（库存 ${item.quantity}${item.unit}）${suffix}`
}

/** 坐标归一：非有限数值统一转 null */export function normalizeCoord(value?: number | null): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

/** 仓库坐标展示：缺失或非法返回空串，合法返回 6 位小数「经度, 纬度」 */
export function formatWarehouseCoord(lng?: number | null, lat?: number | null): string {
  if (lng == null || lat == null || !Number.isFinite(lng) || !Number.isFinite(lat)) return ''
  return `${lng.toFixed(6)}, ${lat.toFixed(6)}`
}

export type WarehouseCoordPairResult =
  | { ok: true; longitude: number | null; latitude: number | null }
  | { ok: false; message: string }

/**
 * 仓库坐标成对校验：经纬度要么同时为空，要么同时非空且在合法范围内。
 */
export function validateWarehouseCoordPair(
  lng?: number | null,
  lat?: number | null,
): WarehouseCoordPairResult {
  const longitude = normalizeCoord(lng)
  const latitude = normalizeCoord(lat)
  if ((longitude === null) !== (latitude === null)) {
    return { ok: false, message: '经纬度须成对填写' }
  }
  if (
    longitude !== null &&
    latitude !== null &&
    (longitude < -180 || longitude > 180 || latitude < -90 || latitude > 90)
  ) {
    return { ok: false, message: '经度须在 -180~180、纬度须在 -90~90 之间' }
  }
  return { ok: true, longitude, latitude }
}
