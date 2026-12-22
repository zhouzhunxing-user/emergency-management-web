<script setup lang="ts">
import { formatDateTime } from '@/utils/format'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox, type UploadRequestOptions } from 'element-plus'
import { ArrowDown, Download, Location, Plus, Refresh, Search, Upload } from '@element-plus/icons-vue'
import {
  approveTransfer,
  auditStockCheck,
  auditStockMove,
  cancelStockMove,
  cancelTransfer,
  createStockCheck,
  createStockMove,
  createTransfer,
  deleteMaterial,
  deleteStockCheck,
  deleteStockMove,
  exportCheckDiff,
  exportMaterials,
  exportTransferPlan,
  downloadMaterialTemplate,
  importMaterials,
  getCheckReport,
  getStockCheckDetail,
  listCategories,
  listMaterials,
  listResourceEvents,
  listStockChecks,
  listStockMoves,
  listTransferLogs,
  listTransferSupplyOptions,
  listTransfers,
  listTransferTargets,
  listWarehouses,
  markTransferException,
  outboundTransfer,
  rejectTransferOutbound,
  returnTransfer,
  saveCategory,
  saveMaterial,
  saveWarehouse,
  signTransfer,
  submitStockCheck,
  type ResourceEventOption,
} from '@/api/resource'
import { useAuthStore } from '@/stores/auth'
import AppApprovalPanel from '@/components/common/AppApprovalPanel.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import ResourceAttachmentDrawer from './ResourceAttachmentDrawer.vue'
import WarehouseCoordPicker from './WarehouseCoordPicker.vue'
import type {
  ResourceCategory,
  ResourceMaterial,
  ResourceStockCheck,
  ResourceStockCheckItem,
  ResourceStockMove,
  ResourceTransfer,
  ResourceTransferLog,
  ResourceWarehouse,
} from '@/types/resource'
import type { TransferSupplyOption } from '@/api/resource'
import { downloadBlob } from '@/utils/download'
import { getUserOptions } from '@/api/system'
import type { UserOption } from '@/types/system'
import { useDictOptions } from '@/composables/useDictOptions'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const tab = ref<'material' | 'move' | 'transfer' | 'check' | 'base'>('material')
const loading = ref(false)
const submitting = ref(false)

const can = (permission: string) => authStore.hasPermission(permission)
const readOnly = computed(() => authStore.readOnly)
const canWrite = (permission: string) => !readOnly.value && can(permission)
const canMaterialCreate = computed(() => canWrite('resource:material:create'))
const canMaterialEdit = computed(() => canWrite('resource:material:edit'))
const canMaterialDelete = computed(() => canWrite('resource:material:delete'))
const canMaterialExport = computed(() => can('resource:material:export'))
const canMaterialImport = computed(() => canWrite('resource:material:import'))
const canStockIn = computed(() => canWrite('resource:stock:in'))
const canStockOut = computed(() => canWrite('resource:stock:out'))
const canStockApprove = computed(() => canWrite('resource:stock:approve'))
const canTransferCreate = computed(() => canWrite('resource:transfer:create'))
const canTransferApprove = computed(() => canWrite('resource:transfer:approve'))
const canTransferOutbound = computed(() => canWrite('resource:transfer:outbound'))
const canTransferSign = computed(() => canWrite('resource:transfer:sign'))
const canTransferReturn = computed(() => canWrite('resource:transfer:return'))
const canTransferException = computed(() => canWrite('resource:transfer:exception'))
const canCheckCreate = computed(() => canWrite('resource:check:create'))
const canCheckApprove = computed(() => canWrite('resource:check:approve'))
const currentOrgId = computed(() => authStore.userInfo?.currentOrgId)
const canConfig = computed(() => authStore.hasPermission('emg:config:view'))
const canWarehouseManage = computed(() => canWrite('resource:warehouse:edit'))
const canCategoryManage = computed(() => canWrite('resource:category:edit'))

const categories = ref<ResourceCategory[]>([])
// 业务表单只展示启用分类；分类管理列表展示全部状态以便重新启用
const activeCategories = computed(() => categories.value.filter((item) => item.status === 1))
const warehouses = ref<ResourceWarehouse[]>([])
// 业务表单只能选择启用仓库，停用仓库仅保留在仓库管理列表
const activeWarehouses = computed(() => warehouses.value.filter((item) => item.status === 1))
const materials = ref<ResourceMaterial[]>([])
// 出入库/调拨下拉专用：不受台账 Tab 的搜索与「只看预警」过滤影响，只保留启用物资
const activeMaterials = ref<ResourceMaterial[]>([])
// 行级提交锁：防止双击导致同一单据重复审批/重复扣减库存
const busyIds = ref<Set<string>>(new Set())
const eventOptions = ref<ResourceEventOption[]>([])
const transferEventOptions = ref<ResourceEventOption[]>([])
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
const checkStatus = ref('')
const materialExpireState = ref('')
const userOptions = ref<UserOption[]>([])
const { dictOptions, loadDictOptions } = useDictOptions([
  'emg_material_unit',
  'emg_warehouse_type',
  'emg_transfer_logistics',
])

const materialDialog = ref(false)
const materialForm = reactive<Partial<ResourceMaterial>>({})
const moveDialog = ref(false)
const moveForm = reactive<Partial<ResourceStockMove>>({})
const transferDialog = ref(false)
const transferForm = reactive<Partial<ResourceTransfer>>({})
const transferMode = ref<'outbound' | 'inbound'>('outbound')
const transferSupplyOptions = ref<TransferSupplyOption[]>([])
const transferSupplyLoading = ref(false)
const supplyFallbackHint = ref('')
const selectedSupply = computed(() =>
  transferSupplyOptions.value.find((item) => item.materialId === transferForm.materialId),
)
const currentUserId = computed(() => authStore.userInfo?.user.userId)
const signDialog = ref(false)
const signTarget = ref<ResourceTransfer>()
const signForm = reactive<{ receiveWarehouseId?: number; receiveLocation: string }>({
  receiveWarehouseId: undefined,
  receiveLocation: '调拨接收',
})
const checkDialog = ref(false)
const editingCheckId = ref<number>()
const checkForm = reactive<{
  warehouseId?: number
  checkDate: string
  checkMethod: string
  assignee: string
  note: string
}>({
  checkDate: today(),
  checkMethod: 'FULL',
  assignee: '',
  note: '',
})
const checkItems = ref<
  Array<{ materialId: number; name: string; unit: string; bookQty: number; realQty: number; selected: boolean }>
>([])
const selectedCheckCount = computed(() => checkItems.value.filter((item) => item.selected).length)
const checkDetailVisible = ref(false)
const checkDetail = ref<{ check: ResourceStockCheck; items: ResourceStockCheckItem[] }>()

const transferTargets = ref<Array<{ orgId: number; orgName: string; orgLevel?: number }>>([])
const transferMaterial = computed(
  () =>
    activeMaterials.value.find((item) => item.materialId === transferForm.materialId) ||
    materials.value.find((item) => item.materialId === transferForm.materialId),
)
const moveMaterial = computed(
  () =>
    activeMaterials.value.find((item) => item.materialId === moveForm.materialId) ||
    materials.value.find((item) => item.materialId === moveForm.materialId),
)

/** 效期排序：临期（剩余天数升序）→ 效期正常（到期日升序）→ 未设效期 → 已过期 */
function expireOrderOf(item: ResourceMaterial): number {
  if (item.expireState === 'EXPIRING') return 0
  if (item.expireState === 'VALID') return 1
  if (item.expireState === 'EXPIRED') return 3
  if (!item.expireDate) return 2
  return item.expireState === 'NONE' ? 2 : 1
}

function expireSortValue(item: ResourceMaterial): number {
  if (!item.expireDate) return Number.MAX_SAFE_INTEGER
  const time = new Date(item.expireDate).getTime()
  return Number.isNaN(time) ? Number.MAX_SAFE_INTEGER : time
}

const sortedActiveMaterials = computed(() =>
  [...activeMaterials.value].sort((a, b) => {
    const orderDiff = expireOrderOf(a) - expireOrderOf(b)
    if (orderDiff !== 0) return orderDiff
    const timeDiff = expireSortValue(a) - expireSortValue(b)
    if (timeDiff !== 0) return timeDiff
    return a.materialId - b.materialId
  }),
)

function materialOptionLabel(item: ResourceMaterial): string {
  const suffix =
    item.expireState === 'EXPIRING'
      ? ` [临期·优先使用·剩${item.expireDaysLeft ?? 0}天]`
      : item.expireState === 'EXPIRED'
        ? ' [已过期]'
        : ''
  return `${item.materialName}${item.spec ? ` ${item.spec}` : ''}（库存 ${item.quantity}${item.unit}）${suffix}`
}

function transferableOf(item: ResourceMaterial): number {
  if (item.transferableQty != null) return Number(item.transferableQty)
  const reserve = Number(item.selfReserveQty || 0)
  if (reserve <= 0) return Math.max(0, Number(item.quantity || 0))
  return Math.max(0, Number(item.quantity || 0) - reserve)
}

const transferCrossOrg = computed(
  () =>
    transferForm.toOrgId != null &&
    currentOrgId.value != null &&
    transferForm.toOrgId !== currentOrgId.value,
)
const showTransferReserve = computed(
  () =>
    transferMode.value === 'outbound' &&
    (transferMaterial.value?.selfReserveQty ?? 0) > 0 &&
    transferCrossOrg.value,
)

/** 负责人下拉：优先本机构用户，本机构无人时回退全部用户 */
const localUserOptions = computed(() => {
  const scoped = userOptions.value.filter((item) => item.orgId === currentOrgId.value)
  return scoped.length ? scoped : userOptions.value
})

function onMaterialOwnerChange(name: string) {
  const matched = localUserOptions.value.find((item) => item.nickName === name)
  if (matched?.phone) materialForm.ownerPhone = matched.phone
}

function onWarehouseManagerChange(name: string) {
  const matched = localUserOptions.value.find((item) => item.nickName === name)
  if (matched?.phone) warehouseForm.phone = matched.phone
}

// ------------------------------------------------------------------ 仓库与分类就地维护
const warehouseDialog = ref(false)
const warehouseForm = reactive<Partial<ResourceWarehouse>>({})
const coordPickerVisible = ref(false)
const categoryDialog = ref(false)
const categoryForm = reactive<Partial<ResourceCategory>>({})

function openWarehouse(row?: ResourceWarehouse) {
  Object.assign(warehouseForm, {
    warehouseId: row?.warehouseId,
    warehouseName: row?.warehouseName || '',
    warehouseType: row?.warehouseType || '',
    address: row?.address || '',
    manager: row?.manager || '',
    phone: row?.phone || '',
    longitude: row?.longitude ?? null,
    latitude: row?.latitude ?? null,
    area: row?.area ?? undefined,
    usedArea: row?.usedArea ?? undefined,
    status: row?.status ?? 1,
  })
  warehouseDialog.value = true
}

/** 地图选点回传：确认坐标写入表单，清空则同步置空 */
function onWarehouseCoordConfirm(coords: { lng: number | null; lat: number | null }) {
  warehouseForm.longitude = coords.lng
  warehouseForm.latitude = coords.lat
}

function clearWarehouseCoord() {
  warehouseForm.longitude = null
  warehouseForm.latitude = null
}

function normalizeCoord(value?: number | null) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function coordText(row: ResourceWarehouse) {
  if (row.longitude === null || row.latitude === null) return ''
  return `${Number(row.longitude).toFixed(6)}, ${Number(row.latitude).toFixed(6)}`
}

async function submitWarehouse() {
  if (!warehouseForm.warehouseName?.trim()) {
    ElMessage.warning('请填写仓库名称')
    return
  }
  const longitude = normalizeCoord(warehouseForm.longitude)
  const latitude = normalizeCoord(warehouseForm.latitude)
  if ((longitude === null) !== (latitude === null)) {
    ElMessage.warning('经纬度须成对填写')
    return
  }
  if (
    longitude !== null &&
    latitude !== null &&
    (longitude < -180 || longitude > 180 || latitude < -90 || latitude > 90)
  ) {
    ElMessage.warning('经度须在 -180~180、纬度须在 -90~90 之间')
    return
  }
  submitting.value = true
  try {
    await saveWarehouse({
      ...warehouseForm,
      warehouseName: warehouseForm.warehouseName.trim(),
      longitude,
      latitude,
    })
    ElMessage.success(warehouseForm.warehouseId ? '仓库已更新' : '仓库已新增')
    warehouseDialog.value = false
    await loadBase()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

function openCategory(row?: ResourceCategory) {
  Object.assign(categoryForm, {
    categoryId: row?.categoryId,
    categoryName: row?.categoryName || '',
    description: row?.description || '',
    unitHint: row?.unitHint || '',
    sortOrder: row?.sortOrder ?? 0,
    status: row?.status ?? 1,
  })
  categoryDialog.value = true
}

async function submitCategory() {
  if (!categoryForm.categoryName?.trim()) {
    ElMessage.warning('请填写分类名称')
    return
  }
  submitting.value = true
  try {
    await saveCategory({ ...categoryForm, categoryName: categoryForm.categoryName.trim() })
    ElMessage.success(categoryForm.categoryId ? '分类已更新' : '分类已新增')
    categoryDialog.value = false
    await loadBase()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function enableCategory(row: ResourceCategory) {
  submitting.value = true
  try {
    await saveCategory({ ...row, status: 1 })
    ElMessage.success('分类已启用')
    await loadBase()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

/** 只按目标 Tab 设置对应筛选，避免总览跳转把状态串到其他页签 */
function applyRouteQuery() {
  const queryTab = String(route.query.tab || '')
  if (['material', 'move', 'transfer', 'check', 'base'].includes(queryTab)) {
    tab.value = queryTab as typeof tab.value
  }
  const status = typeof route.query.status === 'string' ? route.query.status : ''
  if (tab.value === 'move') {
    moveStatus.value = status
  } else if (tab.value === 'transfer') {
    transferStatus.value = status
  } else if (tab.value === 'check') {
    checkStatus.value = status
  }
}

onMounted(() => {
  applyRouteQuery()
  void reload().then(() => {
    if (route.query.create === '1') openMaterial()
    openTransferFromQuery()
  })
})

/**
 * 方案物资缺口「发起调拨」直达：带 materialId 与 qty 时自动打开调拨弹窗并预填，
 * 值班员不用再手动找物资、填数量。
 */
function openTransferFromQuery() {
  if (!canTransferCreate.value || authStore.readOnly) return
  if (String(route.query.mode || '') === 'inbound') {
    const materialName = typeof route.query.materialName === 'string' ? route.query.materialName : ''
    const qty = Number(route.query.qty)
    const eventId = Number(route.query.eventId)
    openInboundTransfer({
      materialName,
      qty: Number.isFinite(qty) ? qty : undefined,
      eventId: Number.isFinite(eventId) && eventId > 0 ? eventId : undefined,
    })
    return
  }
  const materialId = Number(route.query.materialId)
  if (!materialId) return
  const target = materials.value.find((item) => item.materialId === materialId)
  if (!target) return
  openTransfer(target)
  const qty = Number(route.query.qty)
  if (qty > 0) transferForm.quantity = qty
}

watch(
  () => route.query,
  () => {
    applyRouteQuery()
    void reload().then(() => openTransferFromQuery())
  },
)

watch(
  () => authStore.scopeVersion,
  () => {
    categories.value = []
    warehouses.value = []
    materials.value = []
    activeMaterials.value = []
    moves.value = []
    transfers.value = []
    checks.value = []
    // 切机构后清空分类/仓库筛选与所有打开中的弹窗，避免带着上一机构的上下文继续操作
    materialCategory.value = undefined
    materialWarehouse.value = undefined
    materialDialog.value = false
    moveDialog.value = false
    transferDialog.value = false
    transferMode.value = 'outbound'
    transferSupplyOptions.value = []
    signDialog.value = false
    checkDialog.value = false
    checkDetailVisible.value = false
    progressVisible.value = false
    reportVisible.value = false
    attachmentVisible.value = false
    auditVisible.value = false
    warehouseDialog.value = false
    categoryDialog.value = false
    editingCheckId.value = undefined
    busyIds.value = new Set()
    void reload()
  },
)

/** 行级提交锁：同一单据提交中禁用按钮，提交完成（无论成败）后释放 */
function isBusy(key: string) {
  return busyIds.value.has(key)
}

async function withRowLock<T>(key: string, action: () => Promise<T>) {
  if (busyIds.value.has(key)) return undefined
  busyIds.value = new Set(busyIds.value).add(key)
  try {
    return await action()
  } finally {
    const next = new Set(busyIds.value)
    next.delete(key)
    busyIds.value = next
  }
}

function today() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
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

// ------------------------------------------------------------------ 物资

function openMaterial(row?: ResourceMaterial) {
  Object.assign(materialForm, {
    materialId: row?.materialId,
    categoryId: row?.categoryId,
    materialName: row?.materialName || '',
    spec: row?.spec || '',
    unit: row?.unit || '',
    quantity: row?.quantity ?? 0,
    warnThreshold: row?.warnThreshold ?? 0,
    warehouseId: row?.warehouseId,
    location: row?.location || '',
    ownerName: row?.ownerName || '',
    ownerPhone: row?.ownerPhone || '',
    refPrice: row?.refPrice ?? undefined,
    returnable: row?.returnable ?? 0,
    status: row?.status ?? 1,
    productionDate: row?.productionDate || '',
    expireDate: row?.expireDate || '',
    expireWarnDays: row?.expireWarnDays ?? undefined,
    selfReserveQty: row?.selfReserveQty ?? undefined,
  })
  materialDialog.value = true
}

async function submitMaterial() {
  if (!materialForm.materialName?.trim() || !materialForm.categoryId || !materialForm.unit?.trim()) {
    ElMessage.warning('请填写物资名称、分类和计量单位')
    return
  }
  if (
    materialForm.productionDate &&
    materialForm.expireDate &&
    materialForm.expireDate < materialForm.productionDate
  ) {
    ElMessage.warning('有效期不能早于生产日期')
    return
  }
  if ((materialForm.expireWarnDays ?? 0) < 0) {
    ElMessage.warning('临期提醒天数不能小于0')
    return
  }
  if ((materialForm.selfReserveQty ?? 0) < 0) {
    ElMessage.warning('本级自留数量不能小于0')
    return
  }
  submitting.value = true
  try {
    await saveMaterial({
      ...materialForm,
      productionDate: materialForm.productionDate || null,
      expireDate: materialForm.expireDate || null,
      expireWarnDays: materialForm.expireWarnDays ?? null,
      selfReserveQty: materialForm.selfReserveQty ?? null,
    })
    ElMessage.success(materialForm.materialId ? '物资已更新' : '物资已新增')
    materialDialog.value = false
    await Promise.all([loadMaterials(), loadActiveMaterials()])
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function removeMaterial(row: ResourceMaterial) {
  const confirmed = await ElMessageBox.confirm(`确认删除「${row.materialName}」？`, '删除物资', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteMaterial(row.materialId)
    ElMessage.success('已删除')
    await Promise.all([loadMaterials(), loadActiveMaterials()])
  } catch {
    /* request 层提示 */
  }
}

async function exportMaterialCsv() {
  try {
    const blob = await exportMaterials()
    saveBlob(blob, '应急物资台账.csv')
  } catch {
    /* request 层提示 */
  }
}

async function downloadMaterialImportTemplate() {
  try {
    const blob = await downloadMaterialTemplate()
    saveBlob(blob, '应急物资导入模板.csv')
  } catch {
    /* request 层提示 */
  }
}

async function importMaterialFile(options: UploadRequestOptions) {
  try {
    const count = await importMaterials(options.file)
    ElMessage.success(`已导入 ${count} 条物资`)
    await Promise.all([loadMaterials(), loadActiveMaterials()])
  } catch {
    /* request 层提示 */
  }
}

function saveBlob(blob: globalThis.Blob, fileName: string) {
  downloadBlob(blob, fileName)
}

// ------------------------------------------------------------------ 出入库

function openMove(type: 'IN' | 'OUT', row?: ResourceMaterial) {
  Object.assign(moveForm, {
    moveType: type,
    materialId: row?.materialId,
    quantity: 1,
    batchNo: '',
    supplier: '',
    eventId: undefined,
    note: '',
  })
  moveDialog.value = true
}

async function submitMove() {
  if (!moveForm.materialId || !moveForm.quantity || moveForm.quantity <= 0) {
    ElMessage.warning('请选择物资并填写大于 0 的数量')
    return
  }
  submitting.value = true
  try {
    const moveId = await createStockMove(moveForm)
    moveDialog.value = false
    await Promise.all([loadMoves(), loadMaterials(), loadActiveMaterials()])
    const created = moves.value.find((item) => item.moveId === moveId)
    const label = moveForm.moveType === 'IN' ? '入库单' : '出库单'
    ElMessage.success(
      created?.status === 'ACCEPTED' ? `${label}已免审通过，库存已更新` : `${label}已提交，待审批`,
    )
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

/** 统一审批弹窗：出入库待审批与盘点差异共用「通过 / 驳回 + 意见」 */
const auditVisible = ref(false)
const auditKind = ref<'move' | 'check'>('move')
const auditMode = ref<'PASS' | 'REJECT'>('PASS')
const auditRemark = ref('')
const auditMoveTarget = ref<ResourceStockMove>()
const auditCheckTarget = ref<ResourceStockCheck>()

function openMoveAudit(row: ResourceStockMove) {
  auditKind.value = 'move'
  auditMoveTarget.value = row
  auditCheckTarget.value = undefined
  auditMode.value = 'PASS'
  auditRemark.value = ''
  auditVisible.value = true
}

function openCheckAudit(row: ResourceStockCheck) {
  auditKind.value = 'check'
  auditCheckTarget.value = row
  auditMoveTarget.value = undefined
  auditMode.value = 'PASS'
  auditRemark.value = ''
  auditVisible.value = true
}

async function submitAudit() {
  const approved = auditMode.value === 'PASS'
  const remark = auditRemark.value.trim()
  if (!approved && !remark) {
    ElMessage.warning('请填写驳回原因')
    return
  }
  if (auditKind.value === 'move') {
    const row = auditMoveTarget.value
    if (!row) return
    const key = `move:${row.moveId}`
    if (isBusy(key)) return
    await withRowLock(key, async () => {
      try {
        await auditStockMove(row.moveId, { approved, remark })
        auditVisible.value = false
        await Promise.all([loadMoves(), loadMaterials(), loadActiveMaterials()])
        const updated = moves.value.find((item) => item.moveId === row.moveId)
        if (!approved) {
          ElMessage.success('已驳回')
        } else if (updated?.status === 'PENDING') {
          ElMessage.success('当前节点已通过，已流转至下一审批节点')
        } else {
          ElMessage.success('审批通过，库存已更新')
        }
      } catch {
        /* request 层提示 */
      }
    })
    return
  }
  const row = auditCheckTarget.value
  if (!row) return
  const key = `check:${row.checkId}`
  if (isBusy(key)) return
  await withRowLock(key, async () => {
    try {
      await auditStockCheck(row.checkId, { approved, remark })
      auditVisible.value = false
      await Promise.all([loadChecks(), loadMaterials(), loadActiveMaterials()])
      const updated = checks.value.find((item) => item.checkId === row.checkId)
      if (!approved) {
        ElMessage.success('已驳回')
      } else if (updated?.status === 'DIFF_PENDING') {
        ElMessage.success('当前节点已通过，已流转至下一审批节点')
      } else {
        ElMessage.success('已按实盘调整库存')
      }
    } catch {
      /* request 层提示 */
    }
  })
}

function canCancelMove(row: ResourceStockMove) {
  if (readOnly.value || row.status !== 'PENDING') return false
  if (canStockApprove.value) return true
  return (
    (canStockIn.value || canStockOut.value) &&
    row.applicantId != null &&
    row.applicantId === currentUserId.value
  )
}

function canDeleteMove(row: ResourceStockMove) {
  if (readOnly.value || !['REJECTED', 'CANCELLED'].includes(row.status)) return false
  if (canStockApprove.value) return true
  return (
    (canStockIn.value || canStockOut.value) &&
    row.applicantId != null &&
    row.applicantId === currentUserId.value
  )
}

async function handleCancelMove(row: ResourceStockMove) {
  const result = await ElMessageBox.prompt(
    `确认撤回出入库单「${row.moveNo}」？撤回后不扣减/不增加库存。`,
    '撤回出入库单',
    {
      inputPlaceholder: '撤回原因（可选）',
      confirmButtonText: '确认撤回',
      cancelButtonText: '取消',
      type: 'warning',
    },
  ).catch(() => undefined)
  if (!result) return
  const key = `move:cancel:${row.moveId}`
  if (isBusy(key)) return
  await withRowLock(key, async () => {
    try {
      await cancelStockMove(row.moveId, result.value?.trim() || undefined)
      ElMessage.success('出入库单已撤回')
      await loadMoves()
    } catch {
      /* request 层提示 */
    }
  })
}

async function handleDeleteMove(row: ResourceStockMove) {
  const confirmed = await ElMessageBox.confirm(
    `确认删除废单「${row.moveNo}」？删除后不再在列表中显示。`,
    '删除出入库单',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  const key = `move:delete:${row.moveId}`
  if (isBusy(key)) return
  await withRowLock(key, async () => {
    try {
      await deleteStockMove(row.moveId)
      ElMessage.success('已删除')
      await loadMoves()
    } catch {
      /* request 层提示 */
    }
  })
}

function canDeleteCheck(row: ResourceStockCheck) {
  return (
    (canCheckCreate.value || canCheckApprove.value) &&
    ['DRAFT', 'REJECTED'].includes(row.status)
  )
}

async function handleDeleteCheck(row: ResourceStockCheck) {
  const confirmed = await ElMessageBox.confirm(
    `确认删除盘点单「${row.checkNo}」？`,
    '删除盘点单',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  const key = `check:delete:${row.checkId}`
  if (isBusy(key)) return
  await withRowLock(key, async () => {
    try {
      await deleteStockCheck(row.checkId)
      ElMessage.success('盘点单已删除')
      await loadChecks()
    } catch {
      /* request 层提示 */
    }
  })
}

// ------------------------------------------------------------------ 调拨

async function loadTransferEvents(targetOrgId?: number) {
  try {
    transferEventOptions.value = await listResourceEvents(targetOrgId)
  } catch {
    transferEventOptions.value = eventOptions.value
  }
}

function eventOptionLabel(item: ResourceEventOption) {
  const closedTag = item.status === 'CLOSED' ? '（已闭环）' : ''
  const orgTag = item.orgName && item.orgId && item.orgId !== currentOrgId.value ? ` · ${item.orgName}` : ''
  return `${item.eventNo} ${item.title}${closedTag}${orgTag}`
}

function openTransfer(row?: ResourceMaterial) {
  transferMode.value = 'outbound'
  Object.assign(transferForm, {
    materialId: row?.materialId,
    fromOrgId: undefined,
    quantity: 1,
    toOrgId: currentOrgId.value,
    toLocation: '',
    reason: '',
    priority: 'NORMAL',
    planTime: '',
    logistics: '',
    cost: undefined,
    eventId: undefined,
  })
  transferEventOptions.value = eventOptions.value
  void loadTransferEvents(currentOrgId.value)
  transferDialog.value = true
}

async function loadTransferSupplyOptions(keyword = '') {
  transferSupplyLoading.value = true
  try {
    transferSupplyOptions.value = await listTransferSupplyOptions({
      keyword: keyword.trim() || undefined,
    })
  } catch {
    transferSupplyOptions.value = []
  } finally {
    transferSupplyLoading.value = false
  }
}

function selectTransferSupply(supply?: TransferSupplyOption) {
  if (!supply) {
    transferForm.materialId = undefined
    transferForm.fromOrgId = undefined
    return
  }
  transferForm.materialId = supply.materialId
  transferForm.fromOrgId = supply.orgId
  transferForm.toOrgId = currentOrgId.value
  if (!transferForm.toLocation) {
    transferForm.toLocation = `接收${supply.materialName}`
  }
}

function openInboundTransfer(query: { materialName?: string; qty?: number; eventId?: number }) {
  transferMode.value = 'inbound'
  transferSupplyOptions.value = []
  supplyFallbackHint.value = ''
  Object.assign(transferForm, {
    materialId: undefined,
    fromOrgId: undefined,
    quantity: query.qty && query.qty > 0 ? query.qty : 1,
    toOrgId: currentOrgId.value,
    toLocation: '',
    reason: query.materialName ? `处置方案物资缺口补充：${query.materialName}` : '',
    priority: 'NORMAL',
    planTime: '',
    logistics: '',
    cost: undefined,
    eventId: query.eventId,
  })
  transferEventOptions.value = eventOptions.value
  void loadTransferEvents(currentOrgId.value)
  transferDialog.value = true
  void loadTransferSupplyOptions(query.materialName || '').then(async () => {
    if (query.materialName && !transferSupplyOptions.value.length) {
      await loadTransferSupplyOptions('')
      if (transferSupplyOptions.value.length) {
        supplyFallbackHint.value = '未按名称精确匹配到外部物资，已加载全部外部可调拨物资供选择'
      }
    }
    if (transferSupplyOptions.value.length) {
      selectTransferSupply(transferSupplyOptions.value[0])
    }
  })
}

function handleTransferModeChange(value: string | number | boolean | undefined) {
  const mode = value === 'inbound' ? 'inbound' : 'outbound'
  transferMode.value = mode
  supplyFallbackHint.value = ''
  transferForm.materialId = undefined
  transferForm.fromOrgId = undefined
  transferForm.toOrgId = currentOrgId.value
  transferForm.reason = ''
  if (mode === 'inbound') {
    void loadTransferSupplyOptions('')
  }
}

function handleTransferToOrgChange(orgId?: number) {
  transferForm.eventId = undefined
  void loadTransferEvents(orgId)
}

async function submitTransfer() {
  if (transferMode.value === 'inbound') {
    const supply = selectedSupply.value
    if (!supply) {
      ElMessage.warning('请选择外部可供调拨的物资')
      return
    }
    if (!transferForm.quantity || transferForm.quantity <= 0) {
      ElMessage.warning('请填写大于 0 的调拨数量')
      return
    }
    if (transferForm.quantity > Number(supply.availableQty)) {
      ElMessage.warning(`超出该机构对外可调拨数量（可调拨 ${supply.availableQty}${supply.unit || ''}）`)
      return
    }
    if (!transferForm.toLocation?.trim()) {
      ElMessage.warning('请填写调入位置')
      return
    }
    submitting.value = true
    try {
      await createTransfer({
        ...transferForm,
        materialId: supply.materialId,
        fromOrgId: supply.orgId,
        toOrgId: currentOrgId.value,
        toLocation: transferForm.toLocation.trim(),
      })
      ElMessage.success('调入申请已提交，待调出机构审批')
      transferDialog.value = false
      await loadTransfers()
    } catch {
      /* request 层提示 */
    } finally {
      submitting.value = false
    }
    return
  }
  if (!transferForm.materialId || !transferForm.quantity || transferForm.quantity <= 0) {
    ElMessage.warning('请选择物资并填写大于 0 的数量')
    return
  }
  if (!transferForm.toOrgId || !transferForm.toLocation?.trim()) {
    ElMessage.warning('请选择调入机构并填写调入位置')
    return
  }
  if (
    showTransferReserve.value &&
    transferMaterial.value &&
    transferForm.quantity > transferableOf(transferMaterial.value)
  ) {
    ElMessage.warning(
      `超出对外可调拨数量（当前库存 ${transferMaterial.value.quantity}，本级自留 ${transferMaterial.value.selfReserveQty}，可调拨 ${transferableOf(transferMaterial.value)}${transferMaterial.value.unit}）`,
    )
    return
  }
  submitting.value = true
  try {
    await createTransfer({ ...transferForm, fromOrgId: undefined })
    ElMessage.success('调拨申请已提交，待调出机构审批')
    transferDialog.value = false
    await loadTransfers()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function approveTransferRow(row: ResourceTransfer, approved: boolean) {
  let reason = ''
  if (!approved) {
    const result = await ElMessageBox.prompt('请填写驳回原因', '驳回调拨申请', {
      inputValidator: (value) => (value?.trim() ? true : '请填写原因'),
    }).catch(() => undefined)
    if (!result) return
    reason = result.value.trim()
  }
  const key = `transfer:${row.transferId}`
  if (isBusy(key)) return
  await withRowLock(key, async () => {
    try {
      await approveTransfer(row.transferId, { approved, remark: reason })
      ElMessage.success(approved ? '调拨已审批通过' : '已驳回')
      await loadTransfers()
    } catch {
      /* request 层提示 */
    }
  })
}

async function doOutbound(row: ResourceTransfer) {
  const confirmed = await ElMessageBox.confirm(`确认出库「${row.materialName}」？库存将扣减。`, '调拨出库', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  const key = `transfer:${row.transferId}`
  if (isBusy(key)) return
  await withRowLock(key, async () => {
    try {
      await outboundTransfer(row.transferId)
      ElMessage.success('已出库，等待调入方签收')
      await Promise.all([loadTransfers(), loadMaterials(), loadActiveMaterials()])
    } catch {
      /* request 层提示 */
    }
  })
}

async function doCancelTransfer(row: ResourceTransfer) {
  const result = await ElMessageBox.prompt('请填写取消原因（可选）', '取消调拨申请', {
    confirmButtonText: '确认取消',
    inputPlaceholder: '如 需求变更 / 改由其他仓库供应',
  }).catch(() => undefined)
  if (!result) return
  const key = `transfer:${row.transferId}`
  if (isBusy(key)) return
  await withRowLock(key, async () => {
    try {
      await cancelTransfer(row.transferId, result.value?.trim() || undefined)
      ElMessage.success('调拨单已取消')
      await loadTransfers()
    } catch {
      /* request 层提示 */
    }
  })
}

async function doRejectOutbound(row: ResourceTransfer) {
  const result = await ElMessageBox.prompt('请填写拒收或退回原因（调出方库存将自动回滚）', '拒收/退回出库', {
    inputValidator: (value) => (value?.trim() ? true : '请填写拒收/退回原因'),
    confirmButtonText: '确认退回并回滚库存',
  }).catch(() => undefined)
  if (!result) return
  const key = `transfer:${row.transferId}`
  if (isBusy(key)) return
  await withRowLock(key, async () => {
    try {
      await rejectTransferOutbound(row.transferId, result.value.trim())
      ElMessage.success('已退回出库，调出方库存已回滚')
      await Promise.all([loadTransfers(), loadMaterials(), loadActiveMaterials()])
    } catch {
      /* request 层提示 */
    }
  })
}

async function doSign(row: ResourceTransfer) {
  if (row.fromOrgId !== row.toOrgId) {
    signTarget.value = row
    signForm.receiveWarehouseId = activeWarehouses.value[0]?.warehouseId
    signForm.receiveLocation = row.toLocation || '调拨接收'
    signDialog.value = true
    return
  }
  const confirmed = await ElMessageBox.confirm('确认签收该调拨单？', '调拨签收').catch(() => false)
  if (!confirmed) return
  const key = `transfer:${row.transferId}`
  if (isBusy(key)) return
  await withRowLock(key, async () => {
    try {
      await signTransfer(row.transferId)
      ElMessage.success('已签收')
      await Promise.all([loadTransfers(), loadMaterials(), loadActiveMaterials()])
    } catch {
      /* request 层提示 */
    }
  })
}

async function confirmSignTransfer() {
  if (!signTarget.value) return
  const key = `transfer:${signTarget.value.transferId}`
  if (isBusy(key)) return
  submitting.value = true
  try {
    await withRowLock(key, async () => {
      await signTransfer(signTarget.value!.transferId, {
        receiveWarehouseId: signForm.receiveWarehouseId,
        receiveLocation: signForm.receiveLocation.trim() || undefined,
      })
      ElMessage.success('已签收并登记至目标仓库台账')
      signDialog.value = false
      await Promise.all([loadTransfers(), loadMaterials(), loadActiveMaterials()])
    })
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function doReturn(row: ResourceTransfer) {
  const confirmed = await ElMessageBox.confirm('确认归还？调入方库存将扣回，调出方库存恢复。', '调拨归还', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  const key = `transfer:${row.transferId}`
  if (isBusy(key)) return
  await withRowLock(key, async () => {
    try {
      await returnTransfer(row.transferId)
      ElMessage.success('已归还')
      await Promise.all([loadTransfers(), loadMaterials(), loadActiveMaterials()])
    } catch {
      /* request 层提示 */
    }
  })
}

// ------------------------------------------------------------------ 盘点

function openCheck() {
  editingCheckId.value = undefined
  checkForm.warehouseId = undefined
  checkForm.checkDate = today()
  checkForm.checkMethod = 'FULL'
  checkForm.assignee = authStore.userInfo?.user?.nickName || ''
  checkForm.note = ''
  checkItems.value = []
  checkDialog.value = true
}

async function openDraftCheck(row: ResourceStockCheck) {
  try {
    const detail = await getStockCheckDetail(row.checkId)
    editingCheckId.value = row.checkId
    checkForm.warehouseId = detail.check.warehouseId
    checkForm.checkDate = detail.check.checkDate || today()
    checkForm.checkMethod = detail.check.checkMethod || 'FULL'
    checkForm.assignee = detail.check.assignee || ''
    checkForm.note = detail.check.note || ''
    checkItems.value = detail.items.map((item) => ({
      materialId: item.materialId,
      name: item.materialName,
      unit: item.unit || '',
      bookQty: Number(item.bookQty),
      realQty: Number(item.realQty),
      selected: true,
    }))
    checkDialog.value = true
  } catch {
    /* request 层提示 */
  }
}

async function loadCheckItems() {
  if (!checkForm.warehouseId) {
    ElMessage.warning('请先选择仓库')
    return
  }
  try {
    const rows = await listMaterials({ warehouseId: checkForm.warehouseId })
    checkItems.value = rows
      .filter((item) => item.status !== 0)
      .map((item) => ({
        materialId: item.materialId,
        name: item.materialName,
        unit: item.unit,
        bookQty: Number(item.quantity),
        realQty: Number(item.quantity),
        selected: true,
      }))
    if (!checkItems.value.length) ElMessage.warning('该仓库暂无启用中的物资')
  } catch {
    checkItems.value = []
  }
}

function toggleAllCheckItems(val: boolean) {
  checkItems.value.forEach((item) => {
    item.selected = val
  })
}

async function submitCheck() {
  if (!checkForm.warehouseId) {
    ElMessage.warning('请选择仓库')
    return
  }
  if (!checkItems.value.length) {
    ElMessage.warning('请先加载盘点物资')
    return
  }
  const targetItems =
    !editingCheckId.value && checkForm.checkMethod === 'SAMPLE'
      ? checkItems.value.filter((item) => item.selected)
      : checkItems.value
  if (!targetItems.length) {
    ElMessage.warning('抽盘请至少勾选 1 项物资')
    return
  }
  submitting.value = true
  try {
    const payload = {
      warehouseId: checkForm.warehouseId,
      checkDate: checkForm.checkDate,
      checkMethod: checkForm.checkMethod,
      assignee: checkForm.assignee.trim() || undefined,
      note: checkForm.note,
      items: targetItems.map((item) => ({ materialId: item.materialId, realQty: item.realQty })),
    }
    if (editingCheckId.value) {
      await submitStockCheck(editingCheckId.value, payload)
      ElMessage.success('盘点实盘数已提交，有差异需审批')
    } else {
      await createStockCheck(payload)
      ElMessage.success('盘点单已生成，有差异需审批')
    }
    checkDialog.value = false
    editingCheckId.value = undefined
    await loadChecks()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function openCheckDetail(row: ResourceStockCheck) {
  try {
    checkDetail.value = await getStockCheckDetail(row.checkId)
    checkDetailVisible.value = true
  } catch {
    /* request 层提示 */
  }
}

const attachmentVisible = ref(false)
const attachmentBizType = ref('MATERIAL')
const attachmentBizId = ref<number>()
const attachmentCanUpload = ref(false)
const attachmentTitle = ref('附件')

const progressVisible = ref(false)
const progressRow = ref<ResourceTransfer>()
const progressLogs = ref<ResourceTransferLog[]>([])
const progressLoading = ref(false)
const exceptionNote = ref('')

const reportVisible = ref(false)
const reportCheckId = ref<number>()
const reportData = ref<{
  check: ResourceStockCheck
  items: ResourceStockCheckItem[]
  diffCount: number
  bookTotal: number
  realTotal: number
  diffTotal: number
}>()

function openAttachments(bizType: string, bizId: number, canUpload: boolean, title: string) {
  attachmentBizType.value = bizType
  attachmentBizId.value = bizId
  attachmentCanUpload.value = canUpload
  attachmentTitle.value = title
  attachmentVisible.value = true
}

async function openProgress(row: ResourceTransfer) {
  progressRow.value = row
  progressVisible.value = true
  exceptionNote.value = row.exceptionNote || ''
  progressLoading.value = true
  try {
    progressLogs.value = await listTransferLogs(row.transferId)
  } catch {
    progressLogs.value = []
  } finally {
    progressLoading.value = false
  }
}

async function onTransferApprovalChanged() {
  const targetId = progressRow.value?.transferId
  await loadTransfers()
  if (targetId) {
    const latest = transfers.value.find((item) => item.transferId === targetId)
    if (latest) {
      await openProgress(latest)
    }
  }
}

async function onCheckApprovalChanged() {
  const checkId = checkDetail.value?.check.checkId
  await Promise.all([loadChecks(), loadMaterials(), loadActiveMaterials()])
  if (checkId) {
    const latest = checks.value.find((item) => item.checkId === checkId)
    if (latest) {
      await openCheckDetail(latest)
    }
  }
}

async function submitException() {
  if (!progressRow.value || !exceptionNote.value.trim()) {
    ElMessage.warning('请填写异常说明')
    return
  }
  const targetId = progressRow.value.transferId
  try {
    await markTransferException(targetId, exceptionNote.value.trim())
    ElMessage.success('异常已登记')
    await loadTransfers()
    const latest = transfers.value.find((item) => item.transferId === targetId)
    if (latest) {
      await openProgress(latest)
    } else if (progressRow.value) {
      await openProgress(progressRow.value)
    }
  } catch {
    /* request 层提示 */
  }
}

async function exportPlanCsv() {
  try {
    saveBlob(await exportTransferPlan(), '调拨计划.csv')
  } catch {
    /* request 层提示 */
  }
}

async function openReport(row: ResourceStockCheck) {
  try {
    reportData.value = await getCheckReport(row.checkId)
    reportCheckId.value = row.checkId
    reportVisible.value = true
  } catch {
    /* request 层提示 */
  }
}

async function exportReportCsv() {
  if (!reportCheckId.value) return
  try {
    saveBlob(await exportCheckDiff(reportCheckId.value), '盘点差异.csv')
  } catch {
    /* request 层提示 */
  }
}

const TRANSFER_ACTIONS: Record<string, string> = {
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

function transferActionLabel(action: string) {
  return TRANSFER_ACTIONS[action] || action
}

// ------------------------------------------------------------------ 展示
const MOVE_STATUS: Record<string, string> = {
  PENDING: '待审批',
  ACCEPTED: '已验收',
  REJECTED: '已驳回',
  CANCELLED: '已撤回',
}
const TRANSFER_STATUS: Record<string, string> = {
  PENDING: '待审批',
  APPROVED: '已审批',
  OUTBOUND: '已出库',
  SIGNED: '已签收',
  RETURNED: '已归还',
  REJECTED: '已驳回',
  CANCELLED: '已取消',
}
const CHECK_STATUS: Record<string, string> = {
  DRAFT: '草稿',
  CHECKING: '盘点中',
  DIFF_PENDING: '差异待审批',
  ADJUSTED: '已调整',
  REJECTED: '已驳回',
}
const PRIORITY: Record<string, string> = {
  LOW: '低',
  NORMAL: '普通',
  HIGH: '高',
  URGENT: '紧急',
}
const IOT_STATUS: Record<string, string> = {
  ONLINE: '在线',
  ALARM: '告警',
  OFFLINE: '离线',
  UNKNOWN: '未接入',
}

function moveStatusLabel(status: string) {
  return MOVE_STATUS[status] || status
}
function transferStatusLabel(status: string) {
  return TRANSFER_STATUS[status] || status
}
function checkStatusLabel(status: string) {
  return CHECK_STATUS[status] || status
}
function priorityLabel(priority: string) {
  return PRIORITY[priority] || priority
}
function iotLabel(status: string) {
  return IOT_STATUS[status] || status
}
function statusTag(status: string) {
  if (['ACCEPTED', 'SIGNED', 'ADJUSTED', 'RETURNED'].includes(status)) return 'success'
  if (['REJECTED'].includes(status)) return 'danger'
  if (['CANCELLED'].includes(status)) return 'info'
  if (['OUTBOUND', 'APPROVED'].includes(status)) return 'primary'
  return 'warning'
}
function categoryName(id: number | null | undefined) {
  return categories.value.find((item) => item.categoryId === id)?.categoryName || '—'
}
function warehouseName(id: number | null | undefined) {
  return warehouses.value.find((item) => item.warehouseId === id)?.warehouseName || '—'
}
function materialName(id: number | null | undefined) {
  return materials.value.find((item) => item.materialId === id)?.materialName || '—'
}
function isFromOrg(row: ResourceTransfer) {
  return row.fromOrgId === currentOrgId.value
}
function isToOrg(row: ResourceTransfer) {
  return row.toOrgId === currentOrgId.value
}
function canCancelTransfer(row: ResourceTransfer) {
  if (row.status === 'PENDING') {
    const fromOperator =
      (canTransferCreate.value || canTransferApprove.value || canTransferOutbound.value) &&
      isFromOrg(row)
    const inboundApplicant =
      canTransferCreate.value &&
      isToOrg(row) &&
      row.applicantId != null &&
      row.applicantId === currentUserId.value
    return fromOperator || inboundApplicant
  }
  return (
    row.status === 'APPROVED' &&
    (canTransferCreate.value || canTransferApprove.value || canTransferOutbound.value) &&
    isFromOrg(row)
  )
}
</script>

<template>
  <section class="resource-page app-page--fixed">
    <AppPageHeader title="物资管理">
      <template #tabs>
        <el-radio-group v-model="tab" aria-label="物资管理视图">
          <el-radio-button value="material">物资台账</el-radio-button>
          <el-radio-button value="move">出入库</el-radio-button>
          <el-radio-button value="transfer">调拨</el-radio-button>
          <el-radio-button value="check">盘点</el-radio-button>
          <el-radio-button value="base">仓库与分类</el-radio-button>
        </el-radio-group>
      </template>
      <template #actions>
        <el-button :icon="Refresh" :loading="loading" circle title="刷新" @click="reload" />
        <template v-if="tab === 'material'">
          <el-button v-if="canMaterialImport" :icon="Download" @click="downloadMaterialImportTemplate"
            >导入模板</el-button
          >
          <el-upload
            v-if="canMaterialImport"
            :show-file-list="false"
            :http-request="importMaterialFile"
            accept=".csv"
          >
            <el-button :icon="Upload">导入物资</el-button>
          </el-upload>
          <el-button v-if="canMaterialExport" :icon="Download" @click="exportMaterialCsv"
            >导出物资</el-button
          >
          <el-button v-if="canMaterialCreate" type="primary" :icon="Plus" @click="openMaterial()"
            >新增物资</el-button
          >
        </template>
        <template v-else-if="tab === 'transfer'">
          <el-button v-if="canMaterialExport" :icon="Download" @click="exportPlanCsv"
            >导出计划</el-button
          >
          <el-button v-if="canTransferCreate" type="primary" :icon="Plus" @click="openTransfer()"
            >发起调拨</el-button
          >
        </template>
        <el-button
          v-else-if="tab === 'check' && canCheckCreate"
          type="primary"
          :icon="Plus"
          @click="openCheck"
          >新建盘点</el-button
        >
      </template>
    </AppPageHeader>

    <ReadOnlyAlert v-if="readOnly" />

    <div class="page-card">
      <!-- 物资台账 -->
      <div v-show="tab === 'material'" class="tab-pane pane-flex">
          <div class="toolbar">
            <el-input
              v-model="materialKeyword"
              placeholder="物资名称 / 规格 / 负责人"
              clearable
              style="width: 220px"
              @keyup.enter="loadMaterials"
            />
            <el-select v-model="materialCategory" placeholder="分类" clearable style="width: 140px">
              <el-option
                v-for="item in activeCategories"
                :key="item.categoryId"
                :label="item.categoryName"
                :value="item.categoryId"
              />
            </el-select>
            <el-select v-model="materialWarehouse" placeholder="仓库" clearable style="width: 180px">
              <el-option
                v-for="item in warehouses"
                :key="item.warehouseId"
                :label="item.warehouseName"
                :value="item.warehouseId"
              />
            </el-select>
            <el-select
              v-model="materialExpireState"
              placeholder="效期状态"
              clearable
              style="width: 130px"
            >
              <el-option label="全部" value="" />
              <el-option label="临期" value="EXPIRING" />
              <el-option label="已过期" value="EXPIRED" />
            </el-select>
            <el-checkbox v-model="materialWarnOnly">只看预警</el-checkbox>
            <el-button type="primary" plain :icon="Search" @click="loadMaterials">查询</el-button>
            <el-button @click="resetMaterials">重置</el-button>
          </div>
          <div class="pane-table">
            <el-table
              v-loading="loading"
              :data="pagedMaterials"
              size="small"
              row-key="materialId"
              empty-text="暂无物资"
              height="100%"
            >
            <el-table-column prop="materialName" label="物资" min-width="180">
              <template #default="{ row }">
                <div>{{ row.materialName }}</div>
                <span class="muted">{{ row.spec || '—' }}</span>
              </template>
            </el-table-column>
            <el-table-column label="分类" width="110">
              <template #default="{ row }">{{ row.categoryName || categoryName(row.categoryId) }}</template>
            </el-table-column>
            <el-table-column label="存放位置" min-width="200">
              <template #default="{ row }">
                {{ row.warehouseName || warehouseName(row.warehouseId) }}
                <span class="muted">｜{{ row.location || '—' }}</span>
              </template>
            </el-table-column>
            <el-table-column label="效期" width="150">
              <template #default="{ row }">
                <template v-if="row.expireDate">
                  <span>{{ row.expireDate }}</span>
                  <el-tag
                    v-if="row.expireState === 'EXPIRED'"
                    type="danger"
                    size="small"
                    effect="light"
                    class="expire-tag"
                    >已过期</el-tag
                  >
                  <el-tag
                    v-else-if="row.expireState === 'EXPIRING'"
                    type="warning"
                    size="small"
                    effect="light"
                    class="expire-tag"
                    >临期·剩{{ row.expireDaysLeft ?? 0 }}天</el-tag
                  >
                </template>
              </template>
            </el-table-column>
            <el-table-column label="库存 / 阈值" width="150">
              <template #default="{ row }">
                {{ row.quantity }} / {{ row.warnThreshold }} {{ row.unit }}
                <div v-if="(row.selfReserveQty ?? 0) > 0" class="muted stock-sub">
                  自留 {{ row.selfReserveQty }} / 可调拨 {{ row.transferableQty ?? 0 }}
                </div>
              </template>
            </el-table-column>
            <el-table-column label="参考单价" width="100" align="right">
              <template #default="{ row }">
                {{ row.refPrice == null ? '—' : `${row.refPrice} 元` }}
              </template>
            </el-table-column>
            <el-table-column label="状态" width="80" align="center">
              <template #default="{ row }">
                <el-tag
                  :type="row.status === 0 ? 'info' : row.warn ? 'warning' : 'success'"
                  size="small"
                  >{{ row.status === 0 ? '停用' : row.warn ? '预警' : '正常' }}</el-tag
                >
              </template>
            </el-table-column>
            <el-table-column prop="ownerName" label="负责人" width="100" />
            <el-table-column label="操作" width="240" fixed="right">
              <template #default="{ row }">
                <el-button
                  link
                  type="primary"
                  @click="openAttachments('MATERIAL', row.materialId, canMaterialCreate || canMaterialEdit, '物资图片与资料')"
                  >附件</el-button
                >
                <el-button
                  v-if="canStockIn && row.status !== 0"
                  link
                  type="success"
                  @click="openMove('IN', row)"
                  >入库</el-button
                >
                <el-button
                  v-if="canStockOut && row.status !== 0"
                  link
                  type="warning"
                  @click="openMove('OUT', row)"
                  >出库</el-button
                >
                <el-dropdown v-if="(canTransferCreate && row.status !== 0) || canMaterialEdit || canMaterialDelete" trigger="click">
                  <el-button link type="primary"
                    >更多<el-icon><ArrowDown /></el-icon></el-button
                  >
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item
                        v-if="canTransferCreate && row.status !== 0"
                        @click="openTransfer(row)"
                        >调拨</el-dropdown-item
                      >
                      <el-dropdown-item v-if="canMaterialEdit" @click="openMaterial(row)"
                        >编辑</el-dropdown-item
                      >
                      <el-dropdown-item v-if="canMaterialDelete" divided @click="removeMaterial(row)"
                        >删除</el-dropdown-item
                      >
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </template>
            </el-table-column>
          </el-table>
          </div>
          <AppPagination
            v-model:page="materialPage"
            v-model:page-size="materialPageSize"
            :total="materials.length"
          />
        </div>

        <!-- 出入库 -->
        <div v-show="tab === 'move'" class="tab-pane pane-flex">
          <div class="toolbar">
            <el-select v-model="moveType" placeholder="类型" clearable style="width: 120px">
              <el-option label="入库" value="IN" />
              <el-option label="出库" value="OUT" />
              <el-option label="盘点调账" value="CHECK" />
            </el-select>
            <el-select v-model="moveStatus" placeholder="状态" clearable style="width: 120px">
              <el-option label="待审批" value="PENDING" />
              <el-option label="已验收" value="ACCEPTED" />
              <el-option label="已驳回" value="REJECTED" />
              <el-option label="已撤回" value="CANCELLED" />
            </el-select>
            <el-input
              v-model="moveKeyword"
              placeholder="单号 / 物资"
              clearable
              style="width: 180px"
              @keyup.enter="loadMoves"
            />
            <el-button :icon="Search" @click="loadMoves">查询</el-button>
          </div>
          <div class="pane-table">
            <el-table
              :data="moves"
              size="small"
              row-key="moveId"
              empty-text="暂无出入库单"
              height="100%"
            >
            <el-table-column prop="moveNo" label="单号" width="150" />
            <el-table-column label="类型" width="85" align="center">
              <template #default="{ row }">
                <el-tag
                  :type="row.moveType === 'IN' ? 'success' : row.moveType === 'OUT' ? 'warning' : 'info'"
                  size="small"
                  >{{ row.moveType === 'IN' ? '入库' : row.moveType === 'OUT' ? '出库' : '盘点' }}</el-tag
                >
              </template>
            </el-table-column>
            <el-table-column label="物资" min-width="170">
              <template #default="{ row }"
                >{{ row.materialName || materialName(row.materialId) }} {{ row.quantity
                }}{{ row.unit || '' }}</template
              >
            </el-table-column>
            <el-table-column prop="warehouseName" label="仓库" min-width="160" />
            <el-table-column label="关联事件" width="160" show-overflow-tooltip>
              <template #default="{ row }">{{ row.eventNo || '—' }}</template>
            </el-table-column>
            <el-table-column prop="operator" label="经办人" width="100" />
            <el-table-column label="时间" width="160">
              <template #default="{ row }">{{ formatDateTime(row.moveTime) }}</template>
            </el-table-column>
            <el-table-column prop="note" label="备注" min-width="180" show-overflow-tooltip>
              <template #default="{ row }">{{ row.note || '—' }}</template>
            </el-table-column>
            <el-table-column label="状态" width="100" align="center">
              <template #default="{ row }">
                <el-tag :type="statusTag(row.status)" size="small">{{
                  moveStatusLabel(row.status)
                }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="200" fixed="right">
              <template #default="{ row }">
                <el-button
                  link
                  type="primary"
                  @click="openAttachments('STOCK_MOVE', row.moveId, row.status === 'PENDING' && (canStockIn || canStockOut || canStockApprove), '出入库单据附件')"
                  >附件</el-button
                >
                <el-button
                  v-if="canStockApprove && row.status === 'PENDING'"
                  link
                  type="success"
                  @click="openMoveAudit(row)"
                  >审核</el-button
                >
                <el-button
                  v-if="canCancelMove(row)"
                  link
                  type="warning"
                  @click="handleCancelMove(row)"
                  >撤回</el-button
                >
                <el-button
                  v-if="canDeleteMove(row)"
                  link
                  type="danger"
                  @click="handleDeleteMove(row)"
                  >删除</el-button
                >
              </template>
            </el-table-column>
          </el-table>
          </div>
        </div>

        <!-- 调拨 -->
        <div v-show="tab === 'transfer'" class="tab-pane pane-flex">
          <div class="toolbar">
            <el-select v-model="transferStatus" placeholder="状态" clearable style="width: 130px">
              <el-option label="待审批" value="PENDING" />
              <el-option label="已审批" value="APPROVED" />
              <el-option label="已出库" value="OUTBOUND" />
              <el-option label="已签收" value="SIGNED" />
              <el-option label="已归还" value="RETURNED" />
              <el-option label="已驳回" value="REJECTED" />
              <el-option label="已取消" value="CANCELLED" />
            </el-select>
            <el-input
              v-model="transferKeyword"
              placeholder="调拨单 / 物资 / 位置"
              clearable
              style="width: 200px"
              @keyup.enter="loadTransfers"
            />
            <el-button :icon="Search" @click="loadTransfers">查询</el-button>
          </div>
          <div class="pane-table">
            <el-table
              :data="transfers"
              size="small"
              row-key="transferId"
              empty-text="暂无调拨单"
              height="100%"
            >
            <el-table-column prop="transferNo" label="调拨单" width="150" />
            <el-table-column label="物资 / 数量" min-width="160">
              <template #default="{ row }"
                >{{ row.materialName }} {{ row.quantity }}{{ row.unit }}</template
              >
            </el-table-column>
            <el-table-column label="调出 → 调入" min-width="260">
              <template #default="{ row }">
                <div>{{ row.fromOrgName }} → {{ row.toOrgName }}</div>
                <span class="muted">{{ row.toLocation }}</span>
              </template>
            </el-table-column>
            <el-table-column label="关联事件" width="160" show-overflow-tooltip>
              <template #default="{ row }">{{ row.eventNo || '—' }}</template>
            </el-table-column>
            <el-table-column label="优先级" width="80" align="center">
              <template #default="{ row }">{{ priorityLabel(row.priority) }}</template>
            </el-table-column>
            <el-table-column prop="applicant" label="申请人" width="90" />
            <el-table-column label="状态" width="95" align="center">
              <template #default="{ row }">
                <el-tag :type="statusTag(row.status)" size="small">{{
                  transferStatusLabel(row.status)
                }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="300" fixed="right">
              <template #default="{ row }">
                <el-button link type="primary" @click="openProgress(row)">进度</el-button>
                <template v-if="canTransferApprove && row.status === 'PENDING' && isFromOrg(row)">
                  <el-button link type="success" @click="approveTransferRow(row, true)">通过</el-button>
                  <el-button link type="warning" @click="approveTransferRow(row, false)">驳回</el-button>
                </template>
                <el-button
                  v-if="canTransferOutbound && row.status === 'APPROVED' && isFromOrg(row)"
                  link
                  type="primary"
                  @click="doOutbound(row)"
                  >出库</el-button
                >
                <el-button
                  v-if="canCancelTransfer(row)"
                  link
                  type="info"
                  @click="doCancelTransfer(row)"
                  >取消</el-button
                >
                <el-button
                  v-if="canTransferSign && row.status === 'OUTBOUND' && isToOrg(row)"
                  link
                  type="success"
                  @click="doSign(row)"
                  >签收</el-button
                >
                <el-button
                  v-if="
                    row.status === 'OUTBOUND' &&
                    ((canTransferSign && isToOrg(row)) || (canTransferOutbound && isFromOrg(row)))
                  "
                  link
                  type="danger"
                  @click="doRejectOutbound(row)"
                  >拒收退回</el-button
                >
                <el-button
                  v-if="canTransferReturn && row.status === 'SIGNED' && isToOrg(row) && row.returnable === 1"
                  link
                  type="warning"
                  @click="doReturn(row)"
                  >归还</el-button
                >
                <span v-if="row.status === 'REJECTED' || row.status === 'CANCELLED'" class="muted">{{
                  row.rejectReason || (row.status === 'CANCELLED' ? '已取消' : '已驳回')
                }}</span>
              </template>
            </el-table-column>
          </el-table>
          </div>
        </div>

        <!-- 盘点 -->
        <div v-show="tab === 'check'" class="tab-pane pane-flex">
          <div class="toolbar">
            <el-select v-model="checkStatus" placeholder="状态" clearable style="width: 140px" @change="loadChecks">
              <el-option label="草稿" value="DRAFT" />
              <el-option label="差异待审批" value="DIFF_PENDING" />
              <el-option label="已调整" value="ADJUSTED" />
              <el-option label="已驳回" value="REJECTED" />
            </el-select>
            <el-button :icon="Search" @click="loadChecks">查询</el-button>
          </div>
          <div class="pane-table">
            <el-table
              :data="checks"
              size="small"
              row-key="checkId"
              empty-text="暂无盘点单"
              height="100%"
            >
            <el-table-column prop="checkNo" label="盘点单" width="150" />
            <el-table-column prop="warehouseName" label="仓库" min-width="180" />
            <el-table-column prop="checkDate" label="盘点日期" width="120" />
            <el-table-column label="方法" width="80" align="center">
              <template #default="{ row }">
                {{ row.checkMethod === 'SAMPLE' ? '抽盘' : '全盘' }}
              </template>
            </el-table-column>
            <el-table-column prop="checker" label="盘点人" width="100" />
            <el-table-column label="负责人" width="100">
              <template #default="{ row }">{{ row.assignee || '—' }}</template>
            </el-table-column>
            <el-table-column label="结果" min-width="140">
              <template #default="{ row }"
                >共 {{ row.itemCount }} 项，差异 {{ row.diffCount }} 项</template
              >
            </el-table-column>
            <el-table-column label="状态" width="110" align="center">
              <template #default="{ row }">
                <el-tag :type="statusTag(row.status)" size="small">{{
                  checkStatusLabel(row.status)
                }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="300" fixed="right">
              <template #default="{ row }">
                <el-button link type="primary" @click="openReport(row)">报告</el-button>
                <el-button link type="primary" @click="openCheckDetail(row)">明细</el-button>
                <el-button
                  v-if="canCheckCreate && (row.status === 'DRAFT' || row.status === 'CHECKING')"
                  link
                  type="primary"
                  @click="openDraftCheck(row)"
                  >填报提交</el-button
                >
                <el-button
                  v-if="canCheckApprove && row.status === 'DIFF_PENDING'"
                  link
                  type="success"
                  @click="openCheckAudit(row)"
                  >审核</el-button
                >
                <el-button
                  v-if="canDeleteCheck(row)"
                  link
                  type="danger"
                  @click="handleDeleteCheck(row)"
                  >删除</el-button
                >
              </template>
            </el-table-column>
          </el-table>
          </div>
        </div>

        <!-- 仓库与分类 -->
        <div v-show="tab === 'base'" class="tab-pane">
          <p class="muted">
            仓库与物资分类可就地维护；具备相应权限的管理员也可前往业务配置统一维护。
          </p>
          <div class="section-head">
            <span>仓库</span>
            <div class="section-actions">
              <el-button
                v-if="canWarehouseManage"
                size="small"
                type="primary"
                plain
                :icon="Plus"
                @click="openWarehouse()"
                >新增仓库</el-button
              >
              <el-button
                v-if="canConfig"
                size="small"
                @click="router.push('/config?tab=resource')"
                >去业务配置维护</el-button
              >
            </div>
          </div>
          <el-table :data="warehouses" size="small" row-key="warehouseId" empty-text="暂无仓库">
            <el-table-column prop="warehouseName" label="仓库" min-width="180" />
            <el-table-column prop="warehouseType" label="类型" width="110" />
            <el-table-column prop="address" label="地址" min-width="200" show-overflow-tooltip />
            <el-table-column label="坐标" width="170" align="center">
              <template #default="{ row }">
                <span v-if="coordText(row)" class="coord-text">{{ coordText(row) }}</span>
                <span v-else class="muted">未标注</span>
              </template>
            </el-table-column>
            <el-table-column label="物联网" width="90" align="center">
              <template #default="{ row }">
                <el-tag
                  :type="row.iotStatus === 'ONLINE' ? 'success' : row.iotStatus === 'ALARM' ? 'warning' : 'info'"
                  size="small"
                  >{{ iotLabel(row.iotStatus) }}</el-tag
                >
              </template>
            </el-table-column>
            <el-table-column prop="manager" label="负责人" width="100" />
            <el-table-column v-if="canWarehouseManage" label="操作" width="80" fixed="right">
              <template #default="{ row }">
                <el-button link type="primary" @click="openWarehouse(row)">编辑</el-button>
              </template>
            </el-table-column>
          </el-table>

          <div class="section-head">
            <span>物资分类</span>
            <div class="section-actions">
              <el-button
                v-if="canCategoryManage"
                size="small"
                type="primary"
                plain
                :icon="Plus"
                @click="openCategory()"
                >新增分类</el-button
              >
              <el-button
                v-if="canConfig"
                size="small"
                @click="router.push('/config?tab=resource')"
                >去业务配置维护</el-button
              >
            </div>
          </div>
          <el-table :data="categories" size="small" row-key="categoryId" empty-text="暂无分类">
            <el-table-column prop="categoryName" label="分类" width="160" />
            <el-table-column prop="description" label="说明" min-width="260" />
            <el-table-column prop="unitHint" label="常用单位" width="130" />
            <el-table-column label="来源" width="100" align="center">
              <template #default="{ row }">
                <el-tag :type="row.orgId === 0 ? 'info' : 'success'" size="small">{{
                  row.orgId === 0 ? '全局' : '本单位'
                }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="90" align="center">
              <template #default="{ row }">
                <el-tag :type="row.status === 1 ? 'success' : 'info'" size="small">{{
                  row.status === 1 ? '启用' : '停用'
                }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column v-if="canCategoryManage" label="操作" width="120" fixed="right">
              <template #default="{ row }">
                <template v-if="row.orgId !== 0">
                  <el-button link type="primary" @click="openCategory(row)">编辑</el-button>
                  <el-button v-if="row.status !== 1" link type="success" @click="enableCategory(row)"
                    >启用</el-button
                  >
                </template>
                <span v-else class="muted">只读</span>
              </template>
            </el-table-column>
          </el-table>
        </div>
      </div>

    <!-- 统一审批弹窗：出入库待审批与盘点差异共用 -->
    <el-dialog
      v-model="auditVisible"
      :title="auditKind === 'move' ? '出入库审批' : '盘点差异审批'"
      width="480px"
      align-center
      :close-on-click-modal="false"
    >
      <p class="audit-target">
        <template v-if="auditKind === 'move' && auditMoveTarget">
          {{ auditMoveTarget.moveNo }} · {{ auditMoveTarget.materialName || materialName(auditMoveTarget.materialId) }}
          {{ auditMoveTarget.quantity }}{{ auditMoveTarget.unit || '' }}
        </template>
        <template v-else-if="auditKind === 'check' && auditCheckTarget">
          {{ auditCheckTarget.checkNo }} · {{ auditCheckTarget.warehouseName }} · 差异
          {{ auditCheckTarget.diffCount }} 项
        </template>
      </p>
      <el-form label-position="top">
        <el-form-item label="审批结果">
          <el-radio-group v-model="auditMode">
            <el-radio-button value="PASS">{{
              auditKind === 'move' ? '验收通过' : '调整通过'
            }}</el-radio-button>
            <el-radio-button value="REJECT">驳回</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="审批意见" :required="auditMode === 'REJECT'">
          <el-input
            v-model="auditRemark"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
            :placeholder="
              auditMode === 'REJECT'
                ? '请填写驳回原因'
                : auditKind === 'move'
                  ? '如：数量与单据一致，验收通过'
                  : '如：差异属实，同意按实盘调整'
            "
          />
        </el-form-item>
      </el-form>
      <div class="approval-block">
        <AppApprovalPanel
          v-if="auditKind === 'move' && auditMoveTarget"
          biz-type="STOCK_MOVE"
          :biz-id="auditMoveTarget.moveId"
          :show-actions="false"
        />
        <AppApprovalPanel
          v-else-if="auditKind === 'check' && auditCheckTarget"
          biz-type="STOCK_CHECK"
          :biz-id="auditCheckTarget.checkId"
          :show-actions="false"
        />
      </div>
      <template #footer>
        <el-button @click="auditVisible = false">取消</el-button>
        <el-button type="primary" @click="submitAudit">{{
          auditMode === 'PASS' ? '确认通过' : '确认驳回'
        }}</el-button>
      </template>
    </el-dialog>

    <!-- 物资表单 -->
    <el-dialog
      v-model="materialDialog"
      :title="materialForm.materialId ? '编辑物资' : '新增物资'"
      width="640px"
      align-center
      :close-on-click-modal="false"
      class="emg-form-dialog"
    >
      <el-form label-position="top">
        <el-row :gutter="16">
          <el-col :span="16"
            ><el-form-item label="物资名称" required
              ><el-input v-model="materialForm.materialName" placeholder="如 环保融雪剂"
            /></el-form-item>
          </el-col>
          <el-col :span="8"
            ><el-form-item label="分类" required>
              <el-select v-model="materialForm.categoryId" placeholder="请选择分类" style="width: 100%">
                <el-option
                  v-for="item in activeCategories"
                  :key="item.categoryId"
                  :label="item.categoryName"
                  :value="item.categoryId"
                />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="8"
            ><el-form-item label="规格型号"
              ><el-input v-model="materialForm.spec" placeholder="如 50kg/袋"
            /></el-form-item>
          </el-col>
          <el-col :span="8"
            ><el-form-item label="计量单位" required>
              <el-select
                v-model="materialForm.unit"
                filterable
                clearable
                allow-create
                default-first-option
                placeholder="请选择或录入计量单位"
                style="width: 100%"
              >
                <el-option
                  v-for="item in dictOptions.emg_material_unit"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="8">
            <el-form-item label="是否可回收">
              <div class="switch-line">
                <el-switch
                  v-model="materialForm.returnable"
                  :active-value="1"
                  :inactive-value="0"
                />
                <span class="switch-hint">{{
                  materialForm.returnable === 1 ? '可回收复用' : '一次性消耗'
                }}</span>
              </div>
            </el-form-item>
          </el-col>
          <el-col :span="12"
            ><el-form-item label="库存数量"
              ><el-input-number
                v-model="materialForm.quantity"
                :min="0"
                :disabled="Boolean(materialForm.materialId)"
                style="width: 100%"
              />
              <div v-if="materialForm.materialId" class="field-hint">
                既有物资库存不可直接修改，请走入库、出库或盘点审批调账留痕
              </div></el-form-item
            >
          </el-col>
          <el-col :span="12"
            ><el-form-item label="预警阈值"
              ><el-input-number
                v-model="materialForm.warnThreshold"
                :min="0"
                style="width: 100%"
            /></el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="启用状态">
              <div class="switch-line">
                <el-switch v-model="materialForm.status" :active-value="1" :inactive-value="0" />
                <span class="switch-hint">{{
                  materialForm.status === 0 ? '已停用（不计入低库存预警）' : '启用中'
                }}</span>
              </div>
            </el-form-item>
          </el-col>
          <el-col :span="12"
            ><el-form-item label="参考单价（元）"
              ><el-input-number
                v-model="materialForm.refPrice"
                :min="0"
                :precision="2"
                style="width: 100%"
            /></el-form-item>
          </el-col>
          <el-col :span="12"
            ><el-form-item label="存放仓库">
              <el-select
                v-model="materialForm.warehouseId"
                clearable
                placeholder="请选择存放仓库"
                style="width: 100%"
              >
                <el-option
                  v-for="item in activeWarehouses"
                  :key="item.warehouseId"
                  :label="item.warehouseName"
                  :value="item.warehouseId"
                />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="库区货位"
              ><el-input v-model="materialForm.location" placeholder="如 A 区-03 货位"
            /></el-form-item>
          </el-col>
          <el-col :span="12"
            ><el-form-item label="负责人">
              <el-select
                v-model="materialForm.ownerName"
                filterable
                clearable
                allow-create
                default-first-option
                placeholder="请选择或录入负责人"
                style="width: 100%"
                @change="onMaterialOwnerChange"
              >
                <el-option
                  v-for="item in localUserOptions"
                  :key="item.userId"
                  :label="item.phone ? `${item.nickName}（${item.phone}）` : item.nickName"
                  :value="item.nickName"
                />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="联系方式"
              ><el-input v-model="materialForm.ownerPhone" placeholder="请输入联系电话"
            /></el-form-item>
          </el-col>
          <el-col :span="24">
            <div class="lifecycle-block">
              <div class="lifecycle-title">以下为可选生命周期与调拨约束，不填则不限制</div>
              <el-row :gutter="16">
                <el-col :span="12">
                  <el-form-item label="生产日期">
                    <el-date-picker
                      v-model="materialForm.productionDate"
                      type="date"
                      value-format="YYYY-MM-DD"
                      placeholder="可选"
                      clearable
                      style="width: 100%"
                    />
                  </el-form-item>
                </el-col>
                <el-col :span="12">
                  <el-form-item label="有效期至">
                    <el-date-picker
                      v-model="materialForm.expireDate"
                      type="date"
                      value-format="YYYY-MM-DD"
                      placeholder="可选"
                      clearable
                      style="width: 100%"
                    />
                  </el-form-item>
                </el-col>
                <el-col :span="12">
                  <el-form-item label="临期提醒天数">
                    <el-input-number
                      v-model="materialForm.expireWarnDays"
                      :min="0"
                      :controls="false"
                      placeholder="默认 30 天"
                      style="width: 100%"
                    />
                  </el-form-item>
                </el-col>
                <el-col :span="12">
                  <el-form-item label="本级自留数量">
                    <el-input-number
                      v-model="materialForm.selfReserveQty"
                      :min="0"
                      :precision="2"
                      :controls="false"
                      placeholder="留空不限（对外调拨刨除此数）"
                      style="width: 100%"
                    />
                  </el-form-item>
                </el-col>
              </el-row>
            </div>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button @click="materialDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitMaterial">保存</el-button>
      </template>
    </el-dialog>

    <!-- 出入库表单 -->
    <el-dialog v-model="moveDialog" :title="moveForm.moveType === 'IN' ? '物资入库' : '物资出库'" width="520px" align-center>
      <el-form label-position="top">
        <el-form-item label="物资" required>
          <el-select v-model="moveForm.materialId" filterable style="width: 100%">
            <el-option
              v-for="item in sortedActiveMaterials"
              :key="item.materialId"
              :label="materialOptionLabel(item)"
              :value="item.materialId"
            />
          </el-select>
          <el-alert
            v-if="moveMaterial?.expireState === 'EXPIRED'"
            class="expire-alert"
            title="所选物资已过期，请核实后谨慎使用"
            type="error"
            :closable="false"
            show-icon
          />
        </el-form-item>
        <el-row :gutter="12">
          <el-col :span="12"
            ><el-form-item label="数量" required
              ><el-input-number v-model="moveForm.quantity" :min="0.01" style="width: 100%"
            /></el-form-item>
          </el-col>
          <el-col :span="12"
            ><el-form-item label="批次号"><el-input v-model="moveForm.batchNo" /></el-form-item>
          </el-col>
        </el-row>
        <el-form-item v-if="moveForm.moveType === 'IN'" label="供应商"
          ><el-input v-model="moveForm.supplier"
        /></el-form-item>
        <el-form-item v-if="moveForm.moveType === 'OUT'" label="关联事件">
          <el-select
            v-model="moveForm.eventId"
            clearable
            filterable
            placeholder="可选，用于按事件汇总处置成本（含近 90 天已闭环事件）"
            style="width: 100%"
          >
            <el-option
              v-for="item in eventOptions"
              :key="item.eventId"
              :label="eventOptionLabel(item)"
              :value="item.eventId"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="备注"><el-input v-model="moveForm.note" type="textarea" :rows="2" /></el-form-item>
        <p class="muted">提交后由管理员或值班长审批，审批通过后自动更新库存。</p>
      </el-form>
      <template #footer>
        <el-button @click="moveDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitMove">提交</el-button>
      </template>
    </el-dialog>

    <!-- 调拨表单 -->
    <el-dialog
      v-model="transferDialog"
      :title="transferMode === 'inbound' ? '申请外部调入' : '发起调拨'"
      width="620px"
      align-center
      :close-on-click-modal="false"
      class="emg-form-dialog"
    >
      <el-radio-group
        v-model="transferMode"
        class="transfer-mode-switch"
        @change="handleTransferModeChange"
      >
        <el-radio-button value="outbound">本级调出</el-radio-button>
        <el-radio-button value="inbound">申请外部调入</el-radio-button>
      </el-radio-group>
      <el-form label-position="top">
        <template v-if="transferMode === 'inbound'">
          <el-form-item label="外部可调拨物资" required>
            <el-select
              v-model="transferForm.materialId"
              :loading="transferSupplyLoading"
              filterable
              placeholder="请选择外部机构的可调拨物资"
              style="width: 100%"
              @change="
                (id: number) =>
                  selectTransferSupply(transferSupplyOptions.find((item) => item.materialId === id))
              "
            >
              <el-option
                v-for="item in transferSupplyOptions"
                :key="item.materialId"
                :label="`${item.orgName} · ${item.materialName} · 可调数量 ${item.availableQty}${item.unit || ''}`"
                :value="item.materialId"
              />
            </el-select>
            <el-alert
              v-if="supplyFallbackHint && transferSupplyOptions.length"
              class="expire-alert"
              :title="supplyFallbackHint"
              type="info"
              :closable="false"
              show-icon
            />
            <el-alert
              v-if="!transferSupplyLoading && !transferSupplyOptions.length"
              class="expire-alert"
              title="暂无可供调拨的外部物资，无法提交调入申请"
              type="warning"
              :closable="false"
              show-icon
            />
            <div v-else-if="selectedSupply" class="reserve-hint">
              调出机构 {{ selectedSupply.orgName }} · 对外可调拨
              <b>{{ selectedSupply.availableQty }}{{ selectedSupply.unit || '' }}</b>
            </div>
          </el-form-item>
        </template>
        <template v-else>
          <el-form-item label="调拨物资" required>
            <el-select
              v-model="transferForm.materialId"
              filterable
              placeholder="请选择需要调拨的物资"
              style="width: 100%"
            >
              <el-option
                v-for="item in sortedActiveMaterials"
                :key="item.materialId"
                :label="materialOptionLabel(item)"
                :value="item.materialId"
              />
            </el-select>
            <el-alert
              v-if="transferMaterial?.expireState === 'EXPIRED'"
              class="expire-alert"
              title="所选物资已过期，请核实后谨慎使用"
              type="error"
              :closable="false"
              show-icon
            />
            <div v-if="showTransferReserve && transferMaterial" class="reserve-hint">
              当前库存 {{ transferMaterial.quantity }}{{ transferMaterial.unit }} · 本级自留
              {{ transferMaterial.selfReserveQty }}{{ transferMaterial.unit }} · 对外可调拨
              <b>{{ transferableOf(transferMaterial) }}{{ transferMaterial.unit }}</b>
            </div>
            <div v-else-if="transferMaterial" class="field-hint">
              当前库存
              <b>{{ transferMaterial.quantity }}{{ transferMaterial.unit }}</b>
              <span v-if="transferMaterial.warehouseName">
                · 存放于 {{ transferMaterial.warehouseName }}</span
              >
            </div>
          </el-form-item>
        </template>
        <el-row :gutter="16">
          <el-col :span="12"
            ><el-form-item label="调拨数量" required
              ><el-input-number
                v-model="transferForm.quantity"
                :min="0.01"
                :precision="2"
                style="width: 100%"
            /></el-form-item>
          </el-col>
          <el-col :span="12"
            ><el-form-item label="优先级">
              <el-select
                v-model="transferForm.priority"
                placeholder="请选择优先级"
                style="width: 100%"
              >
                <el-option label="普通" value="NORMAL" />
                <el-option label="高" value="HIGH" />
                <el-option label="紧急" value="URGENT" />
                <el-option label="低" value="LOW" />
              </el-select></el-form-item
          ></el-col>
        </el-row>
        <el-form-item label="调入机构" required>
          <el-input
            v-if="transferMode === 'inbound'"
            :model-value="`${authStore.currentOrg?.orgName || '当前机构'}（本机构）`"
            disabled
          />
          <el-select
            v-else
            v-model="transferForm.toOrgId"
            filterable
            placeholder="请选择调入机构（支持跨集团）"
            style="width: 100%"
            @change="(val: number) => handleTransferToOrgChange(val)"
          >
            <el-option
              v-for="item in transferTargets"
              :key="item.orgId"
              :label="item.orgName + (item.orgId === currentOrgId ? '（本机构）' : '')"
              :value="item.orgId"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="调入位置" required>
          <el-input v-model="transferForm.toLocation" placeholder="如 K245 现场 / 某仓库" />
        </el-form-item>
        <el-form-item label="关联事件">
          <el-select
            v-model="transferForm.eventId"
            clearable
            filterable
            placeholder="可选，支持关联本机构/调入机构事件及近 90 天已闭环事件"
            style="width: 100%"
          >
            <el-option
              v-for="item in transferEventOptions"
              :key="item.eventId"
              :label="eventOptionLabel(item)"
              :value="item.eventId"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="调拨原因">
          <el-input
            v-model="transferForm.reason"
            type="textarea"
            :rows="3"
            maxlength="200"
            show-word-limit
            placeholder="请说明调拨用途与紧急程度"
          />
        </el-form-item>
        <el-row :gutter="16">
          <el-col :span="8">
            <el-form-item label="计划送达时间">
              <el-date-picker
                v-model="transferForm.planTime"
                type="datetime"
                value-format="YYYY-MM-DD HH:mm:ss"
                placeholder="请选择计划送达时间"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="运输方式">
              <el-select
                v-model="transferForm.logistics"
                clearable
                filterable
                allow-create
                default-first-option
                placeholder="请选择运输方式"
                style="width: 100%"
              >
                <el-option
                  v-for="item in dictOptions.emg_transfer_logistics"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="预计成本（元，可选）">
              <el-input-number
                v-model="transferForm.cost"
                :min="0"
                :precision="2"
                :controls="false"
                placeholder="留空按默认台班价"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button @click="transferDialog = false">取消</el-button>
        <el-button
          type="primary"
          :loading="submitting"
          :disabled="transferMode === 'inbound' && !transferSupplyOptions.length"
          @click="submitTransfer"
          >提交</el-button
        >
      </template>
    </el-dialog>

    <!-- 跨机构调拨签收弹窗 -->
    <el-dialog v-model="signDialog" title="跨机构调拨签收" width="460px">
      <el-form label-position="top">
        <el-form-item label="调拨物资">
          <span
            >{{ signTarget?.materialName }} {{ signTarget?.quantity }}{{ signTarget?.unit }}（来自
            {{ signTarget?.fromOrgName }}）</span
          >
        </el-form-item>
        <el-form-item label="接收仓库">
          <el-select
            v-model="signForm.receiveWarehouseId"
            clearable
            placeholder="请选择入账仓库（默认本机构首个启用仓库）"
            style="width: 100%"
          >
            <el-option
              v-for="item in activeWarehouses"
              :key="item.warehouseId"
              :label="item.warehouseName"
              :value="item.warehouseId"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="接收货位">
          <el-input v-model="signForm.receiveLocation" placeholder="如 A区-01货位 / 调拨接收" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="signDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="confirmSignTransfer">确认签收</el-button>
      </template>
    </el-dialog>

    <!-- 盘点表单 -->
    <el-dialog v-model="checkDialog" :title="editingCheckId ? '填报周期盘点单' : '新建盘点'" width="720px">
      <el-form label-position="top">
        <el-row :gutter="12">
          <el-col :span="8"
            ><el-form-item label="盘点仓库" required>
              <el-select
                v-model="checkForm.warehouseId"
                :disabled="Boolean(editingCheckId)"
                style="width: 100%"
                @change="loadCheckItems"
              >
                <el-option
                  v-for="item in activeWarehouses"
                  :key="item.warehouseId"
                  :label="item.warehouseName"
                  :value="item.warehouseId"
                />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="5"
            ><el-form-item label="盘点日期"
              ><el-date-picker v-model="checkForm.checkDate" type="date" value-format="YYYY-MM-DD" style="width: 100%"
            /></el-form-item>
          ></el-col>
          <el-col :span="5"
            ><el-form-item label="盘点方法">
              <el-select
                v-model="checkForm.checkMethod"
                style="width: 100%"
                :disabled="editingCheckId != null"
              >
                <el-option label="全盘" value="FULL" />
                <el-option label="抽盘" value="SAMPLE" />
              </el-select>
              <div v-if="editingCheckId != null" class="field-hint">
                账面库存已按当前实时库存刷新，盘点方法不可再变更
              </div></el-form-item
          ></el-col>
          <el-col :span="6"
            ><el-form-item label="盘点负责人">
              <el-select
                v-model="checkForm.assignee"
                filterable
                clearable
                allow-create
                default-first-option
                placeholder="默认当前操作人"
                style="width: 100%"
              >
                <el-option
                  v-for="item in localUserOptions"
                  :key="item.userId"
                  :label="item.nickName"
                  :value="item.nickName"
                />
              </el-select></el-form-item
          ></el-col>
        </el-row>
        <el-form-item label="备注">
          <el-input v-model="checkForm.note" maxlength="300" />
        </el-form-item>
        <div
          v-if="!editingCheckId && checkForm.checkMethod === 'SAMPLE' && checkItems.length"
          class="toolbar"
        >
          <span class="muted">抽盘仅保存勾选物资：已选 {{ selectedCheckCount }} / {{ checkItems.length }} 项</span>
          <el-button link type="primary" @click="toggleAllCheckItems(true)">全选</el-button>
          <el-button link type="info" @click="toggleAllCheckItems(false)">全不选</el-button>
        </div>
        <el-table :data="checkItems" size="small" empty-text="选择仓库后自动带出物资">
          <el-table-column
            v-if="!editingCheckId && checkForm.checkMethod === 'SAMPLE'"
            label="抽盘"
            width="60"
            align="center"
          >
            <template #default="{ row }">
              <el-checkbox v-model="row.selected" />
            </template>
          </el-table-column>
          <el-table-column prop="name" label="物资" min-width="180" />
          <el-table-column prop="bookQty" label="账面数量" width="110" align="right" />
          <el-table-column label="实盘数量" width="160">
            <template #default="{ row }">
              <el-input-number v-model="row.realQty" :min="0" style="width: 100%" />
            </template>
          </el-table-column>
          <el-table-column prop="unit" label="单位" width="80" />
          <el-table-column label="差异" width="100" align="right">
            <template #default="{ row }">{{ Number((row.realQty - row.bookQty).toFixed(2)) }}</template>
          </el-table-column>
        </el-table>
      </el-form>
      <template #footer>
        <el-button @click="checkDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitCheck">{{
          editingCheckId ? '提交实盘结果' : '生成盘点单'
        }}</el-button>
      </template>
    </el-dialog>

    <!-- 盘点明细 -->
    <el-dialog v-model="checkDetailVisible" title="盘点明细" width="640px">
      <template v-if="checkDetail">
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="盘点单">{{ checkDetail.check.checkNo }}</el-descriptions-item>
          <el-descriptions-item label="仓库">{{ checkDetail.check.warehouseName }}</el-descriptions-item>
          <el-descriptions-item label="盘点人">{{ checkDetail.check.checker }}</el-descriptions-item>
          <el-descriptions-item label="方法 / 负责人">
            {{ checkDetail.check.checkMethod === 'SAMPLE' ? '抽盘' : '全盘' }} /
            {{ checkDetail.check.assignee || '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="状态">{{ checkStatusLabel(checkDetail.check.status) }}</el-descriptions-item>
        </el-descriptions>
        <el-table :data="checkDetail.items" size="small" class="check-table">
          <el-table-column prop="materialName" label="物资" min-width="160" />
          <el-table-column prop="bookQty" label="账面" width="90" align="right" />
          <el-table-column prop="realQty" label="实盘" width="90" align="right" />
          <el-table-column prop="diffQty" label="差异" width="90" align="right" />
          <el-table-column prop="unit" label="单位" width="70" />
        </el-table>
        <div class="approval-block">
          <AppApprovalPanel
            biz-type="STOCK_CHECK"
            :biz-id="checkDetail.check.checkId"
            :show-actions="!readOnly"
            @changed="onCheckApprovalChanged"
          />
        </div>
      </template>
    </el-dialog>

    <ResourceAttachmentDrawer
      v-model="attachmentVisible"
      :biz-type="attachmentBizType"
      :biz-id="attachmentBizId"
      :can-upload="attachmentCanUpload"
      :title="attachmentTitle"
    />

    <el-drawer v-model="progressVisible" title="调拨进度" size="var(--drawer-sm)">
      <div v-loading="progressLoading">
        <el-timeline v-if="progressLogs.length">
          <el-timeline-item
            v-for="log in progressLogs"
            :key="log.logId"
            :timestamp="log.createTime"
          >
            <b>{{ transferActionLabel(log.action) }}</b>
            <span class="muted"> · {{ log.operator }}</span>
            <div v-if="log.remark" class="muted">{{ log.remark }}</div>
          </el-timeline-item>
        </el-timeline>
        <p v-else class="muted">暂无进度记录</p>
      </div>
      <div v-if="progressRow" class="approval-block">
        <AppApprovalPanel
          biz-type="STOCK_TRANSFER"
          :biz-id="progressRow.transferId"
          :show-actions="!readOnly"
          @changed="onTransferApprovalChanged"
        />
      </div>
      <el-alert
        v-if="progressRow?.exceptionNote"
        :title="`已登记异常：${progressRow.exceptionNote}`"
        type="warning"
        :closable="false"
      />
      <div v-if="canTransferException && progressRow && ['APPROVED', 'OUTBOUND'].includes(progressRow.status)" class="exception-box">
        <el-input
          v-model="exceptionNote"
          type="textarea"
          :rows="2"
          maxlength="500"
          placeholder="登记调拨异常，如车辆故障、现场无法接收"
        />
        <el-button type="warning" @click="submitException">登记异常</el-button>
      </div>
    </el-drawer>

    <el-dialog v-model="reportVisible" title="盘点报告" width="min(760px, 94vw)">
      <template v-if="reportData">
        <el-descriptions :column="3" border size="small">
          <el-descriptions-item label="盘点单">{{ reportData.check.checkNo }}</el-descriptions-item>
          <el-descriptions-item label="仓库">{{ reportData.check.warehouseName }}</el-descriptions-item>
          <el-descriptions-item label="盘点日期">{{ reportData.check.checkDate }}</el-descriptions-item>
          <el-descriptions-item label="账面合计">{{ reportData.bookTotal }}</el-descriptions-item>
          <el-descriptions-item label="实盘合计">{{ reportData.realTotal }}</el-descriptions-item>
          <el-descriptions-item label="差异项">{{ reportData.diffCount }}</el-descriptions-item>
        </el-descriptions>
        <el-table :data="reportData.items" size="small" class="check-table">
          <el-table-column prop="materialName" label="物资" min-width="170" />
          <el-table-column prop="bookQty" label="账面" width="90" align="right" />
          <el-table-column prop="realQty" label="实盘" width="90" align="right" />
          <el-table-column prop="diffQty" label="差异" width="90" align="right" />
          <el-table-column prop="unit" label="单位" width="70" />
        </el-table>
      </template>
      <template #footer>
        <el-button @click="reportVisible = false">关闭</el-button>
        <el-button v-if="canMaterialExport" @click="exportReportCsv">导出差异</el-button>
      </template>
    </el-dialog>

    <!-- 仓库就地维护 -->
    <el-dialog
      v-model="warehouseDialog"
      :title="warehouseForm.warehouseId ? '编辑仓库' : '新增仓库'"
      width="560px"
      align-center
      :close-on-click-modal="false"
    >
      <el-form label-position="top">
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="仓库名称" required>
              <el-input v-model="warehouseForm.warehouseName" maxlength="80" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="仓库类型">
              <el-select
                v-model="warehouseForm.warehouseType"
                filterable
                clearable
                allow-create
                default-first-option
                placeholder="请选择仓库类型"
                style="width: 100%"
              >
                <el-option
                  v-for="item in dictOptions.emg_warehouse_type"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="负责人">
              <el-select
                v-model="warehouseForm.manager"
                filterable
                clearable
                allow-create
                default-first-option
                placeholder="请选择或录入负责人"
                style="width: 100%"
                @change="onWarehouseManagerChange"
              >
                <el-option
                  v-for="item in localUserOptions"
                  :key="item.userId"
                  :label="item.phone ? `${item.nickName}（${item.phone}）` : item.nickName"
                  :value="item.nickName"
                />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="联系电话">
              <el-input v-model="warehouseForm.phone" maxlength="30" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="地址">
          <el-input v-model="warehouseForm.address" maxlength="200" />
        </el-form-item>
        <el-form-item label="坐标（仓库为唯一地图锚点，经纬度须成对填写）">
          <el-row :gutter="12" class="coord-row">
            <el-col :span="11">
              <el-input-number
                v-model="warehouseForm.longitude"
                :min="-180"
                :max="180"
                :precision="6"
                :step="0.001"
                :controls="false"
                placeholder="经度 如 114.514860"
                class="coord-input"
              />
            </el-col>
            <el-col :span="11">
              <el-input-number
                v-model="warehouseForm.latitude"
                :min="-90"
                :max="90"
                :precision="6"
                :step="0.001"
                :controls="false"
                placeholder="纬度 如 38.042307"
                class="coord-input"
              />
            </el-col>
            <el-col :span="2">
              <el-button link type="primary" @click="clearWarehouseCoord">清空</el-button>
            </el-col>
          </el-row>
          <div class="coord-actions">
            <el-button size="small" :icon="Location" @click="coordPickerVisible = true">地图选点</el-button>
            <span class="muted">未标注坐标的仓库不上图，仅计入未上图统计</span>
          </div>
        </el-form-item>
        <el-form-item label="状态">
          <el-switch v-model="warehouseForm.status" :active-value="1" :inactive-value="0" active-text="启用" inactive-text="停用" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="warehouseDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitWarehouse">保存</el-button>
      </template>
    </el-dialog>

    <WarehouseCoordPicker
      v-model="coordPickerVisible"
      :lng="warehouseForm.longitude ?? null"
      :lat="warehouseForm.latitude ?? null"
      :warehouse-name="warehouseForm.warehouseName"
      @confirm="onWarehouseCoordConfirm"
    />

    <!-- 分类就地维护 -->
    <el-dialog
      v-model="categoryDialog"
      :title="categoryForm.categoryId ? '编辑分类' : '新增分类'"
      width="520px"
      align-center
      :close-on-click-modal="false"
    >
      <el-form label-position="top">
        <el-form-item label="分类名称" required>
          <el-input v-model="categoryForm.categoryName" maxlength="60" />
        </el-form-item>
        <el-form-item label="说明">
          <el-input v-model="categoryForm.description" type="textarea" :rows="2" maxlength="200" />
        </el-form-item>
        <el-row :gutter="16">
          <el-col :span="12">
            <el-form-item label="常用单位">
              <el-input v-model="categoryForm.unitHint" maxlength="30" placeholder="如 袋 / 台" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="排序">
              <el-input-number v-model="categoryForm.sortOrder" :min="0" :max="999" style="width: 100%" />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="状态">
          <el-switch v-model="categoryForm.status" :active-value="1" :inactive-value="0" active-text="启用" inactive-text="停用" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="categoryDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitCategory">保存</el-button>
      </template>
    </el-dialog>

  </section>
</template>

<style scoped>
.resource-page {
  gap: var(--space-3);
}

/* 锁高工作区：外层零滚动，页签内容区内部滚动，表头吸顶 */
.page-card {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  overflow: hidden;
  padding: 0;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow);
}

.tab-pane {
  height: 100%;
  min-height: 0;
  flex: 1;
  overflow: auto;
  padding: 10px 16px;
}

.tab-pane.pane-flex {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.tab-pane.pane-flex > .toolbar {
  flex: 0 0 auto;
  margin-bottom: 10px;
}

.header-actions,
.toolbar,
.toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.toolbar {
  margin-bottom: 12px;
}
.toolbar-right {
  margin-left: auto;
}
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 18px 0 8px;
  font-weight: 600;
}
.section-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.approval-block {
  margin-top: 12px;
}
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.coord-text {
  color: var(--ink-3);
  font-family: var(--num-font);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.coord-row {
  width: 100%;
}
.coord-input {
  width: 100%;
}
.coord-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 8px;
}
.audit-target {
  margin: 0 0 12px;
  color: var(--ink-3);
  font-size: 13px;
}
.check-table {
  margin-top: 12px;
}
.exception-box {
  display: flex;
  gap: 8px;
  align-items: flex-end;
  margin-top: 16px;
}
.switch-line {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 38px;
}
.switch-hint {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.field-hint {
  margin-top: 6px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.5;
}
.field-hint b {
  color: var(--el-color-primary);
  font-weight: 600;
}

/* 单表页签：Flex 锁高 + el-table height=100%，实现真表头吸顶与分页吸底 */
.pane-table {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
}

.page-card :deep(.app-pagination) {
  flex: 0 0 auto;
}

.lifecycle-block {
  margin-top: 4px;
  padding: 10px 12px 2px;
  border: 1px dashed var(--el-border-color);
  border-radius: 6px;
  background: var(--el-fill-color-lighter);
}
.lifecycle-title {
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.expire-tag {
  margin-left: 6px;
}
.stock-sub {
  line-height: 1.4;
}
.reserve-hint {
  margin-top: 6px;
  padding: 6px 10px;
  border-radius: 4px;
  background: var(--el-color-warning-light-9);
  color: var(--el-color-warning);
  font-size: 12px;
  line-height: 1.5;
}
.expire-alert {
  margin-top: 6px;
}
</style>
