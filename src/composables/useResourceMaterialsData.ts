import { computed, ref } from 'vue'
import {
  listCategories,
  listMaterials,
  listResourceEvents,
  listStockChecks,
  listStockMoves,
  listTransfers,
  listTransferTargets,
  listWarehouses,
  type ResourceEventOption,
} from '@/api/resource'
import { getUserOptions } from '@/api/system'
import type {
  ResourceCategory,
  ResourceMaterial,
  ResourceStockCheck,
  ResourceStockMove,
  ResourceTransfer,
  ResourceWarehouse,
} from '@/types/resource'
import type { UserOption } from '@/types/system'
import { useDictOptions } from '@/composables/useDictOptions'
import { sortActiveMaterials } from '@/composables/useResourceMaterialsDisplay'

/** 物资管理页数据与筛选状态：列表加载、筛选条件、分页与字典选项 */
export function useResourceMaterialsData() {
  const loading = ref(false)

  const categories = ref<ResourceCategory[]>([])
  // 业务表单只展示启用分类；分类管理列表展示全部状态以便重新启用
  const activeCategories = computed(() => categories.value.filter((item) => item.status === 1))
  const warehouses = ref<ResourceWarehouse[]>([])
  // 业务表单只能选择启用仓库，停用仓库仅保留在仓库管理列表
  const activeWarehouses = computed(() => warehouses.value.filter((item) => item.status === 1))
  const materials = ref<ResourceMaterial[]>([])
  // 出入库/调拨下拉专用：不受台账 Tab 的搜索与「只看预警」过滤影响，只保留启用物资
  const activeMaterials = ref<ResourceMaterial[]>([])
  const eventOptions = ref<ResourceEventOption[]>([])
  const materialPage = ref(1)
  const materialPageSize = ref(20)
  const pagedMaterials = computed(() =>
    materials.value.slice(
      (materialPage.value - 1) * materialPageSize.value,
      materialPage.value * materialPageSize.value,
    ),
  )
  const moves = ref<ResourceStockMove[]>([])
  const transfers = ref<ResourceTransfer[]>([])
  const checks = ref<ResourceStockCheck[]>([])

  const materialKeyword = ref('')
  const materialCategory = ref<number>()
  const materialWarehouse = ref<number>()
  const materialWarnOnly = ref(false)
  const moveType = ref('')
  const moveStatus = ref('')
  const moveKeyword = ref('')
  const transferStatus = ref('')
  const transferKeyword = ref('')
  const transferScope = ref('')
  const checkStatus = ref('')
  const materialExpireState = ref('')
  const userOptions = ref<UserOption[]>([])
  const { dictOptions, loadDictOptions } = useDictOptions([
    'emg_material_unit',
    'emg_warehouse_type',
    'emg_transfer_logistics',
  ])

  const transferTargets = ref<Array<{ orgId: number; orgName: string; orgLevel?: number }>>([])

  const sortedActiveMaterials = computed(() => sortActiveMaterials(activeMaterials.value))

  function materialName(id: number | null | undefined) {
    return (
      activeMaterials.value.find((item) => item.materialId === id)?.materialName ||
      materials.value.find((item) => item.materialId === id)?.materialName ||
      '—'
    )
  }

  async function reload() {
    loading.value = true
    try {
      await Promise.all([
        loadBase(),
        loadDictOptions(),
        loadUserOptions(),
        loadMaterials(),
        loadActiveMaterials(),
        loadMoves(),
        loadTransfers(),
        loadChecks(),
      ])
    } finally {
      loading.value = false
    }
  }

  async function loadBase() {
    try {
      const [categoryRows, warehouseRows, targetRows, eventRows] = await Promise.all([
        listCategories({ includeDisabled: true }),
        listWarehouses(),
        listTransferTargets(),
        listResourceEvents(),
      ])
      categories.value = categoryRows
      warehouses.value = warehouseRows
      transferTargets.value = targetRows
      eventOptions.value = eventRows
    } catch {
      categories.value = []
      warehouses.value = []
      transferTargets.value = []
      eventOptions.value = []
    }
  }

  async function loadUserOptions() {
    try {
      userOptions.value = await getUserOptions()
    } catch {
      userOptions.value = []
    }
  }

  function resetMaterials() {
    materialKeyword.value = ''
    materialCategory.value = undefined
    materialWarehouse.value = undefined
    materialWarnOnly.value = false
    materialExpireState.value = ''
    void loadMaterials()
  }

  async function loadMaterials() {
    materialPage.value = 1
    try {
      materials.value = await listMaterials({
        keyword: materialKeyword.value.trim(),
        categoryId: materialCategory.value,
        warehouseId: materialWarehouse.value,
        warnOnly: materialWarnOnly.value,
        expireState: materialExpireState.value || undefined,
      })
    } catch {
      materials.value = []
    }
  }

  async function loadActiveMaterials() {
    try {
      const rows = await listMaterials({})
      activeMaterials.value = rows.filter((item) => item.status === 1)
    } catch {
      activeMaterials.value = []
    }
  }

  async function loadMoves() {
    try {
      moves.value = await listStockMoves({
        moveType: moveType.value,
        status: moveStatus.value,
        keyword: moveKeyword.value.trim(),
      })
    } catch {
      moves.value = []
    }
  }

  async function loadTransfers() {
    try {
      transfers.value = await listTransfers({
        status: transferStatus.value,
        keyword: transferKeyword.value.trim(),
        scope: transferScope.value,
      })
    } catch {
      transfers.value = []
    }
  }

  async function loadChecks() {
    try {
      checks.value = await listStockChecks(checkStatus.value)
    } catch {
      checks.value = []
    }
  }

  /** 切换机构时清空列表与分类/仓库筛选，避免带着上一机构上下文继续操作 */
  function clearDataForScopeChange() {
    categories.value = []
    warehouses.value = []
    materials.value = []
    activeMaterials.value = []
    moves.value = []
    transfers.value = []
    checks.value = []
    materialCategory.value = undefined
    materialWarehouse.value = undefined
  }

  return {
    loading,
    categories,
    activeCategories,
    warehouses,
    activeWarehouses,
    materials,
    activeMaterials,
    eventOptions,
    materialPage,
    materialPageSize,
    pagedMaterials,
    moves,
    transfers,
    checks,
    materialKeyword,
    materialCategory,
    materialWarehouse,
    materialWarnOnly,
    moveType,
    moveStatus,
    moveKeyword,
    transferStatus,
    transferKeyword,
    transferScope,
    checkStatus,
    materialExpireState,
    userOptions,
    dictOptions,
    transferTargets,
    sortedActiveMaterials,
    materialName,
    reload,
    loadBase,
    loadMaterials,
    loadActiveMaterials,
    loadMoves,
    loadTransfers,
    loadChecks,
    resetMaterials,
    clearDataForScopeChange,
  }
}
