import type { ResourceWarehouse } from '@/types/resource'

export interface WarehouseOption {
  value: number
  label: string
  disabled: boolean
}

/**
 * 挂载仓库下拉选项：仅本机构启用仓库，未标坐标附轻量提示；
 * 编辑已绑定停用仓库的记录时单独追加该仓库并禁用，仅用于回显原值。
 *
 * @param allWarehouses 全量仓库列表
 * @param currentOrgId 当前机构ID
 * @param currentWarehouseId 当前记录已绑定的仓库ID
 */
export function mountWarehouseOptions(
  allWarehouses: ResourceWarehouse[],
  currentOrgId: number | undefined,
  currentWarehouseId?: number | null,
): WarehouseOption[] {
  const options = allWarehouses
    .filter((item) => item.orgId === currentOrgId && item.status === 1)
    .map((item) => ({
      value: item.warehouseId,
      label:
        item.longitude != null && item.latitude != null
          ? item.warehouseName
          : `${item.warehouseName} · 未标坐标`,
      disabled: false,
    }))
  if (currentWarehouseId) {
    const bound = allWarehouses.find((item) => item.warehouseId === currentWarehouseId)
    if (bound && bound.status !== 1) {
      options.push({ value: bound.warehouseId, label: `${bound.warehouseName}（已停用）`, disabled: true })
    }
  }
  return options
}

/** 挂载仓库列文案：优先用后端回填名称，回退全量仓库查找 */
export function warehouseLabel(
  allWarehouses: ResourceWarehouse[],
  row: { warehouseId?: number | null; warehouseName?: string | null },
) {
  if (row.warehouseName) return row.warehouseName
  if (!row.warehouseId) return '—'
  return allWarehouses.find((item) => item.warehouseId === row.warehouseId)?.warehouseName || '—'
}

/** 提交前归一挂载仓库：清空统一传 null，交由后端显式置空 */
export function normalizeWarehouseId(value?: number | null) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
