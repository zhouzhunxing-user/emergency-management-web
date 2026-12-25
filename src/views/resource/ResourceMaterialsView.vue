<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox, type UploadRequestOptions } from 'element-plus'
import { Download, Plus, Refresh, Upload } from '@element-plus/icons-vue'
import {
  deleteMaterial,
  downloadMaterialTemplate,
  exportMaterials,
  exportTransferPlan,
  importMaterials,
} from '@/api/resource'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import ResourceAttachmentDrawer from './ResourceAttachmentDrawer.vue'
import ResourceCategoryDialog from './ResourceCategoryDialog.vue'
import ResourceTransferDialog from './ResourceTransferDialog.vue'
import ResourceWarehouseDialog from './ResourceWarehouseDialog.vue'
import ResourceMaterialsMaterialTab from './components/ResourceMaterialsMaterialTab.vue'
import ResourceMaterialsMovesTab from './components/ResourceMaterialsMovesTab.vue'
import ResourceMaterialsTransfersTab from './components/ResourceMaterialsTransfersTab.vue'
import ResourceMaterialsChecksTab from './components/ResourceMaterialsChecksTab.vue'
import ResourceMaterialsBaseTab from './components/ResourceMaterialsBaseTab.vue'
import ResourceMaterialsMaterialDialog from './components/ResourceMaterialsMaterialDialog.vue'
import ResourceMaterialsMoveDialog from './components/ResourceMaterialsMoveDialog.vue'
import ResourceMaterialsAuditDialog from './components/ResourceMaterialsAuditDialog.vue'
import ResourceMaterialsSignDialog from './components/ResourceMaterialsSignDialog.vue'
import ResourceMaterialsCheckDialog from './components/ResourceMaterialsCheckDialog.vue'
import ResourceMaterialsCheckDetailDialog from './components/ResourceMaterialsCheckDetailDialog.vue'
import ResourceMaterialsProgressDrawer from './components/ResourceMaterialsProgressDrawer.vue'
import type {
  ResourceCategory,
  ResourceMaterial,
  ResourceStockCheck,
  ResourceStockMove,
  ResourceTransfer,
  ResourceWarehouse,
} from '@/types/resource'
import { downloadBlob } from '@/utils/download'
import { useResourceMaterialsPermissions } from '@/composables/useResourceMaterialsPermissions'
import { useResourceMaterialsData } from '@/composables/useResourceMaterialsData'
import { provideResourceMaterialsRowLock } from '@/composables/useResourceMaterialsRowLock'

const route = useRoute()
const { resetRowLocks } = provideResourceMaterialsRowLock()
const {
  authStore,
  readOnly,
  canMaterialCreate,
  canMaterialEdit,
  canMaterialExport,
  canMaterialImport,
  canStockIn,
  canStockOut,
  canStockApprove,
  canTransferCreate,
  canCheckCreate,
  currentOrgId,
} = useResourceMaterialsPermissions()
const {
  loading,
  categories,
  warehouses,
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
} = useResourceMaterialsData()

const tab = ref<'material' | 'move' | 'transfer' | 'check' | 'base'>('material')
/** 审批中心跳转定位的出入库单ID：命中行高亮显示 */
const highlightMoveId = ref<number>()

const materialDialog = ref(false)
const materialDialogRow = ref<ResourceMaterial>()
const moveDialog = ref(false)
const moveDialogType = ref<'IN' | 'OUT'>('IN')
const moveDialogMaterialId = ref<number>()
const transferDialog = ref(false)
const transferInitialMode = ref<'internal' | 'cross_out' | 'cross_in'>('internal')
const transferPresetMaterialId = ref<number>()
const transferPresetQuantity = ref<number>()
const transferInboundQuery = ref<{ materialName?: string; qty?: number; eventId?: number }>()
const signDialog = ref(false)
const signTarget = ref<ResourceTransfer>()
const auditVisible = ref(false)
const auditKind = ref<'move' | 'check'>('move')
const auditMoveTarget = ref<ResourceStockMove>()
const auditCheckTarget = ref<ResourceStockCheck>()
const checkDialogVisible = ref(false)
const checkDetailVisible = ref(false)
const checkDialogRef = ref<InstanceType<typeof ResourceMaterialsCheckDialog>>()
const checkDetailRef = ref<InstanceType<typeof ResourceMaterialsCheckDetailDialog>>()

const attachmentVisible = ref(false)
const attachmentBizType = ref('MATERIAL')
const attachmentBizId = ref<number>()
const attachmentCanUpload = ref(false)
const attachmentTitle = ref('附件')

const progressVisible = ref(false)
const progressRef = ref<InstanceType<typeof ResourceMaterialsProgressDrawer>>()

const warehouseDialog = ref(false)
const editingWarehouse = ref<ResourceWarehouse | null>(null)
const categoryDialog = ref(false)
const editingCategory = ref<ResourceCategory | null>(null)

function openWarehouse(row?: ResourceWarehouse) {
  editingWarehouse.value = row ?? null
  warehouseDialog.value = true
}

function openCategory(row?: ResourceCategory) {
  editingCategory.value = row ?? null
  categoryDialog.value = true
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
    void openBizFromQuery()
  })
})

/**
 * 方案物资缺口「发起调拨」直达：带 materialId 与 qty 时自动打开调拨弹窗并预填，
 * 值班员不用再手动找物资、填数量。
 */
function openTransferFromQuery() {
  if (!canTransferCreate.value || authStore.readOnly) return
  const queryMode = String(route.query.mode || '')
  if (queryMode === 'inbound' || queryMode === 'cross_in') {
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
  const target =
    activeMaterials.value.find((item) => item.materialId === materialId) ||
    materials.value.find((item) => item.materialId === materialId)
  if (!target) return
  const qty = Number(route.query.qty)
  // 数量在打开弹窗前传入，确保弹窗首次初始化即拿到预设值
  openTransfer(target, qty > 0 ? qty : undefined)
}

/**
 * 审批中心「原单据」直达：按 query 中的单据主键定位并打开对应视图。
 * transferId 自动打开调拨进度抽屉，checkId 自动打开盘点详情，moveId 高亮定位该行。
 */
async function openBizFromQuery() {
  const moveId = Number(route.query.moveId)
  // 每次进入都重算高亮：切离出入库页签或不再带 moveId 时自动清除
  highlightMoveId.value =
    Number.isFinite(moveId) && moveId > 0 && tab.value === 'move' ? moveId : undefined
  const transferId = Number(route.query.transferId)
  if (Number.isFinite(transferId) && transferId > 0 && tab.value === 'transfer') {
    const target = transfers.value.find((item) => item.transferId === transferId)
    if (target) await openProgress(target)
    return
  }
  const checkId = Number(route.query.checkId)
  if (Number.isFinite(checkId) && checkId > 0 && tab.value === 'check') {
    const target = checks.value.find((item) => item.checkId === checkId)
    if (target) await openCheckDetail(target)
  }
}

watch(
  () => route.query,
  () => {
    applyRouteQuery()
    void reload().then(() => {
      openTransferFromQuery()
      void openBizFromQuery()
    })
  },
)

watch(
  () => authStore.scopeVersion,
  () => {
    resetRowLocks()
    clearDataForScopeChange()
    // 切机构后清空所有打开中的弹窗，避免带着上一机构的上下文继续操作
    materialDialog.value = false
    moveDialog.value = false
    transferDialog.value = false
    transferScope.value = ''
    transferPresetMaterialId.value = undefined
    transferInboundQuery.value = undefined
    signDialog.value = false
    checkDialogVisible.value = false
    checkDetailVisible.value = false
    progressVisible.value = false
    attachmentVisible.value = false
    auditVisible.value = false
    warehouseDialog.value = false
    categoryDialog.value = false
    void reload()
  },
)

// ------------------------------------------------------------------ 物资

function openMaterial(row?: ResourceMaterial) {
  materialDialogRow.value = row
  materialDialog.value = true
}

async function onMaterialSaved() {
  await Promise.all([loadMaterials(), loadActiveMaterials()])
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

function openMaterialAttachments(row: ResourceMaterial) {
  openAttachments(
    'MATERIAL',
    row.materialId,
    canMaterialCreate.value || canMaterialEdit.value,
    '物资图片与资料',
  )
}

// ------------------------------------------------------------------ 出入库

function openMove(type: 'IN' | 'OUT', row?: ResourceMaterial) {
  moveDialogType.value = type
  moveDialogMaterialId.value = row?.materialId
  moveDialog.value = true
}

async function onMoveSaved(payload: { moveId: number; moveType: 'IN' | 'OUT' }) {
  await Promise.all([loadMoves(), loadMaterials(), loadActiveMaterials()])
  const created = moves.value.find((item) => item.moveId === payload.moveId)
  const label = payload.moveType === 'IN' ? '入库单' : '出库单'
  ElMessage.success(
    created?.status === 'ACCEPTED' ? `${label}已免审通过，库存已更新` : `${label}已提交，待审批`,
  )
}

function openMoveAttachments(row: ResourceStockMove) {
  openAttachments(
    'STOCK_MOVE',
    row.moveId,
    row.status === 'PENDING' && (canStockIn.value || canStockOut.value || canStockApprove.value),
    '出入库单据附件',
  )
}

function openMoveAudit(row: ResourceStockMove) {
  auditKind.value = 'move'
  auditMoveTarget.value = row
  auditCheckTarget.value = undefined
  auditVisible.value = true
}

function openCheckAudit(row: ResourceStockCheck) {
  auditKind.value = 'check'
  auditCheckTarget.value = row
  auditMoveTarget.value = undefined
  auditVisible.value = true
}

async function onAuditSaved(payload: { kind: 'move' | 'check'; approved: boolean; targetId: number }) {
  if (payload.kind === 'move') {
    await Promise.all([loadMoves(), loadMaterials(), loadActiveMaterials()])
    const updated = moves.value.find((item) => item.moveId === payload.targetId)
    if (!payload.approved) {
      ElMessage.success('已驳回')
    } else if (updated?.status === 'PENDING') {
      ElMessage.success('当前节点已通过，已流转至下一审批节点')
    } else {
      ElMessage.success('审批通过，库存已更新')
    }
    return
  }
  await Promise.all([loadChecks(), loadMaterials(), loadActiveMaterials()])
  const updated = checks.value.find((item) => item.checkId === payload.targetId)
  if (!payload.approved) {
    ElMessage.success('已驳回')
  } else if (updated?.status === 'DIFF_PENDING') {
    ElMessage.success('当前节点已通过，已流转至下一审批节点')
  } else {
    ElMessage.success('已按实盘调整库存')
  }
}

// ------------------------------------------------------------------ 调拨

/** 从物资台账行发起本机构内调拨：预选该物资并预填数量 */
function openTransfer(row?: ResourceMaterial, presetQty?: number) {
  transferInitialMode.value = 'internal'
  transferPresetMaterialId.value = row?.materialId
  transferPresetQuantity.value = presetQty && presetQty > 0 ? presetQty : undefined
  transferInboundQuery.value = undefined
  transferDialog.value = true
}

/** 处置方案缺口直达：以跨机构调入模式打开并预填物资名、数量与关联事件 */
function openInboundTransfer(query: { materialName?: string; qty?: number; eventId?: number }) {
  transferInitialMode.value = 'cross_in'
  transferPresetMaterialId.value = undefined
  transferPresetQuantity.value = undefined
  transferInboundQuery.value = { ...query }
  transferDialog.value = true
}

function onTransferSubmitted() {
  void loadTransfers()
}

async function refreshStock() {
  await Promise.all([loadTransfers(), loadMaterials(), loadActiveMaterials()])
}

function openSign(row: ResourceTransfer) {
  signTarget.value = row
  signDialog.value = true
}

async function onSignSaved() {
  await Promise.all([loadTransfers(), loadMaterials(), loadActiveMaterials()])
}

async function exportPlanCsv() {
  try {
    saveBlob(await exportTransferPlan(), '调拨计划.csv')
  } catch {
    /* request 层提示 */
  }
}

async function openProgress(row: ResourceTransfer) {
  await progressRef.value?.open(row)
}

async function refreshTransferForProgress(transferId: number) {
  await loadTransfers()
  return transfers.value.find((item) => item.transferId === transferId)
}

// ------------------------------------------------------------------ 盘点

function openCheck() {
  checkDialogRef.value?.openCheck()
}

async function openDraftCheck(row: ResourceStockCheck) {
  await checkDialogRef.value?.openDraftCheck(row)
}

async function openCheckDetail(row: ResourceStockCheck) {
  await checkDetailRef.value?.open(row)
}

async function refreshChecksAndStock() {
  await Promise.all([loadChecks(), loadMaterials(), loadActiveMaterials()])
}

async function onCheckDetailChanged(checkId: number) {
  await Promise.all([loadChecks(), loadMaterials(), loadActiveMaterials()])
  const latest = checks.value.find((item) => item.checkId === checkId)
  if (latest) await openCheckDetail(latest)
}

// ------------------------------------------------------------------ 附件

function openAttachments(bizType: string, bizId: number, canUpload: boolean, title: string) {
  attachmentBizType.value = bizType
  attachmentBizId.value = bizId
  attachmentCanUpload.value = canUpload
  attachmentTitle.value = title
  attachmentVisible.value = true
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
        <el-button :icon="Refresh" :loading="loading" circle title="刷新" aria-label="刷新" @click="reload" />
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

    <AppWorkspaceCard :padded="false">
      <!-- 物资台账 -->
      <div v-show="tab === 'material'" class="tab-pane pane-flex">
        <ResourceMaterialsMaterialTab
          v-model:keyword="materialKeyword"
          v-model:category="materialCategory"
          v-model:warehouse="materialWarehouse"
          v-model:expire-state="materialExpireState"
          v-model:warn-only="materialWarnOnly"
          v-model:page="materialPage"
          v-model:page-size="materialPageSize"
          :materials="materials"
          :paged-materials="pagedMaterials"
          :loading="loading"
          :categories="categories"
          :warehouses="warehouses"
          @search="loadMaterials"
          @reset="resetMaterials"
          @edit="openMaterial"
          @stock-in="openMove('IN', $event)"
          @stock-out="openMove('OUT', $event)"
          @transfer="openTransfer"
          @remove="removeMaterial"
          @attachments="openMaterialAttachments"
        />
      </div>

      <!-- 出入库 -->
      <div v-show="tab === 'move'" class="tab-pane pane-flex">
        <ResourceMaterialsMovesTab
          v-model:move-type="moveType"
          v-model:move-status="moveStatus"
          v-model:move-keyword="moveKeyword"
          :moves="moves"
          :highlight-move-id="highlightMoveId"
          :material-name="materialName"
          :refresh-moves="loadMoves"
          @search="loadMoves"
          @stock-in="openMove('IN')"
          @stock-out="openMove('OUT')"
          @attachments="openMoveAttachments"
          @audit="openMoveAudit"
        />
      </div>

      <!-- 调拨 -->
      <div v-show="tab === 'transfer'" class="tab-pane pane-flex">
        <ResourceMaterialsTransfersTab
          v-model:transfer-status="transferStatus"
          v-model:transfer-scope="transferScope"
          v-model:transfer-keyword="transferKeyword"
          :transfers="transfers"
          :refresh-transfers="loadTransfers"
          :refresh-stock="refreshStock"
          @search="loadTransfers"
          @progress="openProgress"
          @sign="openSign"
        />
      </div>

      <!-- 盘点 -->
      <div v-show="tab === 'check'" class="tab-pane pane-flex">
        <ResourceMaterialsChecksTab
          v-model:check-status="checkStatus"
          :checks="checks"
          :refresh-checks="loadChecks"
          @search="loadChecks"
          @detail="openCheckDetail"
          @draft="openDraftCheck"
          @audit="openCheckAudit"
        />
      </div>

      <!-- 仓库与分类 -->
      <div v-show="tab === 'base'" class="tab-pane">
        <ResourceMaterialsBaseTab
          :warehouses="warehouses"
          :categories="categories"
          :refresh-base="loadBase"
          @add-warehouse="openWarehouse()"
          @edit-warehouse="openWarehouse"
          @add-category="openCategory()"
          @edit-category="openCategory"
        />
      </div>
    </AppWorkspaceCard>

    <!-- 统一审批弹窗：出入库待审批与盘点差异共用 -->
    <ResourceMaterialsAuditDialog
      v-model="auditVisible"
      :kind="auditKind"
      :move-target="auditMoveTarget"
      :check-target="auditCheckTarget"
      :material-name="materialName"
      @saved="onAuditSaved"
    />

    <!-- 物资表单 -->
    <ResourceMaterialsMaterialDialog
      v-model="materialDialog"
      :material="materialDialogRow"
      :categories="categories"
      :warehouses="warehouses"
      :user-options="userOptions"
      :current-org-id="currentOrgId"
      :units="dictOptions.emg_material_unit"
      @saved="onMaterialSaved"
    />

    <!-- 出入库表单 -->
    <ResourceMaterialsMoveDialog
      v-model="moveDialog"
      :move-type="moveDialogType"
      :material-id="moveDialogMaterialId"
      :materials="sortedActiveMaterials"
      :all-materials="materials"
      :event-options="eventOptions"
      :current-org-id="currentOrgId"
      @saved="onMoveSaved"
    />

    <!-- 调拨表单：本机构内调拨 / 跨机构调出 / 跨机构调入 -->
    <ResourceTransferDialog
      v-model="transferDialog"
      :initial-mode="transferInitialMode"
      :preset-material-id="transferPresetMaterialId"
      :preset-quantity="transferPresetQuantity"
      :inbound-query="transferInboundQuery"
      :materials="sortedActiveMaterials"
      :warehouses="warehouses"
      :organizations="transferTargets"
      :current-org-id="currentOrgId"
      :current-org-name="authStore.currentOrg?.orgName"
      @submitted="onTransferSubmitted"
    />
    <!-- 调拨签收弹窗：入库去向登记目标仓库，现场直供走确认框 -->
    <ResourceMaterialsSignDialog
      v-model="signDialog"
      :target="signTarget"
      :warehouses="warehouses"
      @saved="onSignSaved"
    />
    <!-- 盘点表单 -->
    <ResourceMaterialsCheckDialog
      ref="checkDialogRef"
      v-model="checkDialogVisible"
      :warehouses="warehouses"
      :user-options="userOptions"
      :current-org-id="currentOrgId"
      :refresh="refreshChecksAndStock"
    />

    <!-- 盘点明细 -->
    <ResourceMaterialsCheckDetailDialog
      ref="checkDetailRef"
      v-model="checkDetailVisible"
      @changed="onCheckDetailChanged"
    />

    <ResourceAttachmentDrawer
      v-model="attachmentVisible"
      :biz-type="attachmentBizType"
      :biz-id="attachmentBizId"
      :can-upload="attachmentCanUpload"
      :title="attachmentTitle"
    />

    <ResourceMaterialsProgressDrawer
      ref="progressRef"
      v-model="progressVisible"
      :refresh="refreshTransferForProgress"
    />

    <!-- 仓库公共弹窗 -->
    <ResourceWarehouseDialog
      v-model="warehouseDialog"
      :warehouse="editingWarehouse"
      @saved="loadBase"
    />

    <!-- 分类公共弹窗 -->
    <ResourceCategoryDialog
      v-model="categoryDialog"
      :category="editingCategory"
      @saved="loadBase"
    />

  </section>
</template>

<style scoped>
.resource-page {
  gap: var(--space-3);
}

/* 审批中心跳转定位到的出入库单行高亮 */
.resource-page :deep(.row-highlight) > td {
  background: var(--el-color-primary-light-9) !important;
}

/* 锁高工作区：外层零滚动，页签内容区内部滚动，表头吸顶 */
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
</style>
