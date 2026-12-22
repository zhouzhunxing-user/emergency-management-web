import type { WarehouseMapHub, WarehouseResourceCounts } from '@/types/resource'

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
