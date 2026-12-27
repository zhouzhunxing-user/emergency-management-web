<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Aim, Box, Download, Plus, Refresh, Search, WarningFilled } from '@element-plus/icons-vue'
import { exportResourceOverview, getResourceDistribution, getResourceSummary, listMaterials } from '@/api/resource'
import ResourceMap from './ResourceMap.vue'
import { RESOURCE_LAYERS, resourceLayerStyle } from '@/config/resourceLayers'
import { isWarehouseSingleLayer, warehouseLayerSummary, warehouseSummary } from '@/utils/resource'
import type { WarehouseSingleLayer } from '@/utils/resource'
import { useAuthStore } from '@/stores/auth'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppKpiStrip from '@/components/common/AppKpiStrip.vue'
import AppSkeleton from '@/components/common/AppSkeleton.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import type {
  ResourceDistributionResponse,
  ResourceMaterial,
  ResourceSummary,
  WarehouseMapHub,
} from '@/types/resource'
import { downloadBlob } from '@/utils/download'

const router = useRouter()
const authStore = useAuthStore()
const loading = ref(false)
/** 是否已完成过首次加载：仅首屏无数据时展示骨架屏，后续刷新不闪骨架 */
const loaded = ref(false)
const showSkeleton = computed(() => loading.value && !loaded.value)
const summary = ref<ResourceSummary>({ kpi: {}, todo: {}, categories: [], warehouses: [] })
const distribution = ref<ResourceDistributionResponse>(emptyDistribution())
const monthUseRows = ref<ResourceMaterial[]>([])
const activeLayer = ref('')
const mapRef = ref<InstanceType<typeof ResourceMap>>()
const selectedWarehouse = ref<WarehouseMapHub>()
const drawerVisible = ref(false)
const drawerTab = ref<WarehouseSingleLayer>('material')
const searchKeyword = ref('')
const layers = RESOURCE_LAYERS

/** 空聚合结果：无数据时图层数字统一为 0 */
function emptyDistribution(): ResourceDistributionResponse {
  return {
    warehouses: [],
    layerTotals: { warehouse: 0, material: 0, org: 0, team: 0, vehicle: 0, expert: 0 },
    unmounted: { warehouseWithoutCoord: 0, material: 0, org: 0, team: 0, vehicle: 0, expert: 0, total: 0 },
  }
}

const canExport = computed(() => authStore.hasPermission('resource:overview:export'))
const readOnly = computed(() => authStore.readOnly)
const canMaterialList = computed(() => authStore.hasPermission('resource:material:list'))
const canLedgerView = computed(() => authStore.hasPermission('resource:ledger:view'))
const canCreateMaterial = computed(
  () => !readOnly.value && canMaterialList.value && authStore.hasPermission('resource:material:create'),
)

/** 已上图资源总数：五类挂入有坐标仓库的有效资源 */
const mountedTotal = computed(() => {
  const totals = distribution.value.layerTotals
  return totals.material + totals.org + totals.team + totals.vehicle + totals.expert
})

/** 未上图提示总数：未标坐标仓库 + 未挂载或挂载失效资源 */
const unmountedTotal = computed(
  () => distribution.value.unmounted.total + distribution.value.unmounted.warehouseWithoutCoord,
)

const hasUnmounted = computed(
  () => distribution.value.unmounted.total > 0 || distribution.value.unmounted.warehouseWithoutCoord > 0,
)

/** 搜索匹配：仓库名称或仓内挂载的资源名称 */
function warehouseResourceNames(hub: WarehouseMapHub) {
  return [
    ...hub.items.materials.map((item) => item.name),
    ...hub.items.orgs.map((item) => item.name),
    ...hub.items.teams.map((item) => item.name),
    ...hub.items.vehicles.map((item) => item.plate),
    ...hub.items.experts.map((item) => item.name),
  ]
}

const visibleWarehouses = computed(() => {
  const layer = activeLayer.value
  let rows = distribution.value.warehouses
  if (isWarehouseSingleLayer(layer)) {
    rows = rows.filter((item) => item.counts[layer] > 0)
  }
  const keyword = searchKeyword.value.trim()
  if (!keyword) return rows
  return rows.filter(
    (item) => item.warehouseName.includes(keyword)
      || warehouseResourceNames(item).some((name) => name.includes(keyword)),
  )
})

const todoItems = computed(() => {
  const todo = summary.value.todo
  const companyPending = todo.companyPending || 0
  const vehiclePending = todo.vehiclePending || 0
  const driverPending = todo.driverPending || 0
  const transportSubTab =
    companyPending > 0 ? 'company' : vehiclePending > 0 ? 'vehicle' : driverPending > 0 ? 'driver' : 'company'
  const teamPending = todo.teamPending || 0
  const staffPending = todo.staffPending || 0
  const staffSubTab = teamPending > 0 && staffPending === 0 ? 'team' : 'person'
  // 0 天是合法配置（只要过期就提醒），不能用 || 兜底成 60
  const warnDays = summary.value.certWarnDays ?? todo.certWarnDays ?? 60
  const items: Array<{
    label: string
    value: number
    path: string
    query: Record<string, string | undefined>
    perm: string
  }> = [
    {
      label: '调拨待审批',
      value: todo.transferPending || 0,
      path: '/resource/materials',
      query: { tab: 'transfer', status: 'PENDING' },
      perm: 'resource:material:list',
    },
    {
      label: '调拨待签收',
      value: todo.transferSignPending || 0,
      path: '/resource/materials',
      query: { tab: 'transfer', status: 'OUTBOUND' },
      perm: 'resource:material:list',
    },
    {
      label: '出入库待审批',
      value: todo.movePending || 0,
      path: '/resource/materials',
      query: { tab: 'move', status: 'PENDING' },
      perm: 'resource:material:list',
    },
    {
      label: '盘点差异待审批',
      value: todo.checkPending || 0,
      path: '/resource/materials',
      query: { tab: 'check', status: 'DIFF_PENDING' },
      perm: 'resource:material:list',
    },
    {
      label: '周期盘点待填报',
      value: todo.checkDraftPending || 0,
      path: '/resource/materials',
      query: { tab: 'check', status: 'DRAFT' },
      perm: 'resource:material:list',
    },
    {
      label: '机构待审核',
      value: todo.orgPending || 0,
      path: '/resource/ledger',
      query: { tab: 'org', auditStatus: 'PENDING' },
      perm: 'resource:ledger:view',
    },
    {
      label: '队伍与人员待审核',
      value: teamPending + staffPending,
      path: '/resource/ledger',
      query: { tab: 'staff', subTab: staffSubTab, auditStatus: 'PENDING' },
      perm: 'resource:ledger:view',
    },
    {
      label: '专家待审核',
      value: todo.expertPending || 0,
      path: '/resource/ledger',
      query: { tab: 'expert', auditStatus: 'PENDING' },
      perm: 'resource:ledger:view',
    },
    {
      label: '运力待审核',
      value: companyPending + vehiclePending + driverPending,
      path: '/resource/ledger',
      query: { tab: 'transport', subTab: transportSubTab, auditStatus: 'PENDING' },
      perm: 'resource:ledger:view',
    },
    {
      label: `资质已过期 / ${warnDays} 天内到期`,
      value: todo.certExpiring || 0,
      path: '/resource/ledger',
      query: { tab: 'staff', subTab: 'person', certState: 'WARN' },
      perm: 'resource:ledger:view',
    },
  ]
  // 无目标菜单权限的待办直接隐藏，避免点击跳 /403
  return items.filter((item) => authStore.hasPermission(item.perm))
})

const kpiItems = computed(() => [
  { label: '资源品类', value: `${summary.value.categories.length} 类` },
  { label: '物资台账', value: `${summary.value.kpi.materialCount || 0} 条` },
  { label: '库存预警', value: `${summary.value.kpi.warnCount || 0} 项`, tone: 'warning' as const },
  { label: '物联接入', value: `${summary.value.kpi.warehouseIotConnected || 0}/${summary.value.kpi.warehouseIotTotal || 0} 仓` },
  { label: '技术保障物资', value: `${summary.value.kpi.techSupportCount || 0} 项` },
  { label: '救援力量', value: `${summary.value.kpi.teamCount || 0} 队 / ${summary.value.kpi.staffCount || 0} 人` },
])

/** 本月物资调度使用热度排行 Top 8（出库+调拨频次 monthUse） */
const topUsage = computed(() => {
  const rows = monthUseRows.value
    .filter((item) => (item.monthUse || 0) > 0)
    .sort((left, right) => (right.monthUse || 0) - (left.monthUse || 0))
    .slice(0, 8)
  const max = rows.reduce((value, item) => Math.max(value, item.monthUse || 0), 0) || 1
  return rows.map((item) => ({
    materialId: item.materialId,
    materialName: item.materialName,
    categoryName: item.categoryName || '',
    monthUse: item.monthUse || 0,
    unit: item.unit || '',
    ratio: Math.max(6, Math.round(((item.monthUse || 0) / max) * 100)),
  }))
})

/** 图层按钮数字：全部图层取已上图资源总数，仓库图层取仓库锚点数，单图层取该类已上图条数 */
function layerCount(key: string) {
  const totals = distribution.value.layerTotals
  if (!key) return mountedTotal.value
  if (key === 'warehouse') return totals.warehouse
  return isWarehouseSingleLayer(key) ? totals[key] : 0
}

function currentLayerStyle() {
  return resourceLayerStyle(isWarehouseSingleLayer(activeLayer.value) ? activeLayer.value : 'warehouse')
}

function openWarehouse(hub: WarehouseMapHub) {
  selectedWarehouse.value = hub
  drawerTab.value = defaultTabOf(hub)
  drawerVisible.value = true
  mapRef.value?.focus(Number(hub.lng), Number(hub.lat))
}

/** 抽屉默认页签：单图层优先定位该类，否则取首个有数量的类型，全空回退物资 */
function defaultTabOf(hub: WarehouseMapHub): WarehouseSingleLayer {
  if (isWarehouseSingleLayer(activeLayer.value)) return activeLayer.value
  const order: WarehouseSingleLayer[] = ['material', 'org', 'team', 'vehicle', 'expert']
  return order.find((key) => hub.counts[key] > 0) || 'material'
}

onMounted(load)
watch(
  () => authStore.scopeVersion,
  () => {
    summary.value = { kpi: {}, todo: {}, categories: [], warehouses: [] }
    distribution.value = emptyDistribution()
    monthUseRows.value = []
    selectedWarehouse.value = undefined
    drawerVisible.value = false
    searchKeyword.value = ''
    void load()
  },
)

async function load() {
  loading.value = true
  try {
    const [summaryData, distributionData] = await Promise.all([getResourceSummary(), getResourceDistribution()])
    summary.value = summaryData
    distribution.value = distributionData
  } catch {
    summary.value = { kpi: {}, todo: {}, categories: [], warehouses: [] }
    distribution.value = emptyDistribution()
  } finally {
    loading.value = false
    loaded.value = true
  }
  void loadMonthUse()
}

/** 物资热度取物资列表 monthUse 字段；无物资查看权限时静默跳过 */
async function loadMonthUse() {
  if (!canMaterialList.value) {
    monthUseRows.value = []
    return
  }
  try {
    monthUseRows.value = await listMaterials({})
  } catch {
    monthUseRows.value = []
  }
}

function go(path: string, query: Record<string, string | undefined>) {
  void router.push({ path, query })
}

function openQuickCreate() {
  void router.push({ path: '/resource/materials', query: { tab: 'material', create: '1' } })
}

async function exportCsv() {
  try {
    const blob = await exportResourceOverview()
    downloadBlob(blob, '应急资源清单.csv')
  } catch {
    /* request 层统一提示 */
  }
}

function teamStatusLabel(status: string | null) {
  return { ON_DUTY: '在岗', STANDBY: '备勤', TRAINING: '培训' }[status || ''] || status || '—'
}

function vehicleStatusLabel(status: string | null) {
  return { AVAILABLE: '可用', IN_USE: '在用', REPAIR: '维修', DISABLED: '停用' }[status || ''] || status || '—'
}

function iotTag(status: string) {
  return status === 'ONLINE' ? 'success' : status === 'ALARM' ? 'warning' : 'info'
}
</script>

<template>
  <section class="resource-page app-page--scroll">
    <AppPageHeader title="资源总览">
      <template #actions>
        <el-button :icon="Refresh" :loading="loading" circle title="刷新" aria-label="刷新" @click="load" />
        <el-button v-if="canExport" :icon="Download" @click="exportCsv">导出资源</el-button>
        <el-button v-if="canCreateMaterial" type="primary" :icon="Plus" @click="openQuickCreate"
          >快速录入资源</el-button
        >
      </template>
    </AppPageHeader>

    <ReadOnlyAlert v-if="readOnly" />

    <template v-if="showSkeleton">
      <AppSkeleton variant="kpi" :rows="6" />
      <AppSkeleton variant="card" :rows="6" />
      <div class="content-grid">
        <AppSkeleton variant="card" :rows="4" />
        <AppSkeleton variant="table" :rows="4" />
      </div>
      <AppSkeleton variant="list" :rows="4" />
      <AppSkeleton variant="table" :rows="4" />
    </template>

    <template v-else>
    <AppKpiStrip v-loading="loading" compact :items="kpiItems" />

    <section class="page-card map-panel">
      <div class="res-map-stage">
        <ResourceMap
          ref="mapRef"
          :warehouses="visibleWarehouses"
          :active-layer="activeLayer"
          :active-warehouse-id="selectedWarehouse?.warehouseId ?? null"
          @select="openWarehouse"
        />

        <div class="res-topbar">
          <div class="res-topbar__title">
            <b>应急资源空间分布</b>
            <span>
              河北省 · {{ distribution.layerTotals.warehouse }} 个仓库点位 · 已上图资源 {{ mountedTotal }} 项
            </span>
          </div>
          <div class="res-topbar__actions">
            <el-popover v-if="hasUnmounted" placement="bottom-end" :width="292" trigger="click">
              <template #reference>
                <span class="res-unmounted">
                  <el-icon aria-hidden="true"><WarningFilled /></el-icon>
                  另有 {{ unmountedTotal }} 项未上图
                </span>
              </template>
              <div class="res-unmounted__panel">
                <div class="res-unmounted__row">
                  <span>未标坐标仓库</span>
                  <b>{{ distribution.unmounted.warehouseWithoutCoord }} 个</b>
                </div>
                <div class="res-unmounted__row">
                  <span>物资</span><b>{{ distribution.unmounted.material }} 项</b>
                </div>
                <div class="res-unmounted__row">
                  <span>应急机构</span><b>{{ distribution.unmounted.org }} 项</b>
                </div>
                <div class="res-unmounted__row">
                  <span>救援队伍</span><b>{{ distribution.unmounted.team }} 项</b>
                </div>
                <div class="res-unmounted__row">
                  <span>应急运力</span><b>{{ distribution.unmounted.vehicle }} 项</b>
                </div>
                <div class="res-unmounted__row">
                  <span>应急专家</span><b>{{ distribution.unmounted.expert }} 项</b>
                </div>
                <p class="res-unmounted__note">
                  未绑定仓库、所属仓库停用或无坐标的资源不上图，请在物资管理或资源台账中补齐所属仓库。
                </p>
              </div>
            </el-popover>
            <el-button size="small" :icon="Aim" @click="mapRef?.fit()">复位视野</el-button>
          </div>
        </div>

        <div class="res-layers">
          <div class="res-layers__head">
            <span>资源图层</span>
            <small>{{ visibleWarehouses.length }} 个仓库</small>
          </div>
          <button
            type="button"
            class="res-layer-row"
            :class="{ 'is-active': !activeLayer }"
            @click="activeLayer = ''"
          >
            <i class="res-layer-dot res-layer-dot--all" />
            <span class="res-layer-name">全部图层</span>
            <em>{{ layerCount('') }}</em>
          </button>
          <button
            v-for="layer in layers"
            :key="layer.key"
            type="button"
            class="res-layer-row"
            :class="{ 'is-active': activeLayer === layer.key }"
            @click="activeLayer = activeLayer === layer.key ? '' : layer.key"
          >
            <i class="res-layer-dot" :style="{ background: layer.color }">{{ layer.char }}</i>
            <span class="res-layer-name">{{ layer.label }}</span>
            <em>{{ layerCount(layer.key) }}</em>
          </button>
        </div>

        <aside class="res-side">
          <div class="res-side__head">
            <span>仓库点位</span>
            <em>{{ visibleWarehouses.length }}</em>
          </div>
          <el-input
            v-model="searchKeyword"
            class="res-side__search"
            size="small"
            clearable
            :prefix-icon="Search"
            placeholder="仓库名 / 资源名"
          />
          <ul v-if="visibleWarehouses.length" class="res-list">
            <li
              v-for="hub in visibleWarehouses"
              :key="hub.warehouseId"
              :class="{ 'is-active': selectedWarehouse?.warehouseId === hub.warehouseId }"
              @click="openWarehouse(hub)"
            >
              <i :style="{ background: currentLayerStyle().color }">{{ currentLayerStyle().char }}</i>
              <div class="res-list__main">
                <b>{{ hub.warehouseName }}</b>
                <span>{{ hub.orgName }} · {{ warehouseLayerSummary(hub, activeLayer) }}</span>
              </div>
              <em v-if="hub.warn" class="res-warn">预警</em>
            </li>
          </ul>
          <AppEmptyState v-else compact description="当前图层与搜索条件下暂无仓库" />
        </aside>

        <div class="res-foot">按仓库坐标汇聚展示</div>
      </div>
    </section>

    <div class="content-grid">
      <section class="page-card">
        <div class="card-title">
          <span>资源待办</span>
          <small>点击直达对应单据</small>
        </div>
        <div class="todo-grid">
          <button
            v-for="item in todoItems"
            :key="item.label"
            class="todo-item"
            :class="{ active: item.value > 0 }"
            @click="go(item.path, item.query)"
          >
            <span>{{ item.label }}</span>
            <b>{{ item.value }}</b>
          </button>
        </div>
      </section>

      <section class="page-card">
        <div class="card-title">
          <span>物资分类统计</span>
          <small>按分类汇总台账与库存</small>
        </div>
        <el-table :data="summary.categories" size="small" height="260">
          <el-table-column prop="categoryName" label="分类" min-width="120" />
          <el-table-column prop="materialCount" label="台账数" width="90" align="center" />
          <el-table-column prop="totalQuantity" label="库存合计" width="110" align="right" />
          <template #empty>
            <AppEmptyState compact description="暂无物资数据" />
          </template>
        </el-table>
      </section>
    </div>

    <section v-if="canMaterialList" class="page-card">
      <div class="card-title">
        <span>物资调度使用热度排行 Top 8</span>
        <small>本月出库与调拨消耗量</small>
      </div>
      <div v-if="topUsage.length" class="usage-list">
        <div v-for="(item, index) in topUsage" :key="item.materialId" class="usage-row">
          <span class="usage-rank" :class="{ 'is-top': index < 3 }">{{ index + 1 }}</span>
          <span class="usage-name">
            {{ item.materialName }}
            <small>{{ item.categoryName }}</small>
          </span>
          <span class="usage-bar"><i :style="{ width: `${item.ratio}%` }" /></span>
          <b class="usage-count">{{ item.monthUse }} {{ item.unit || '' }}</b>
        </div>
      </div>
      <AppEmptyState
        v-else
        compact
        class="app-inline-empty"
        description="本月暂无物资调度使用记录"
      />
    </section>

    <section class="page-card">
      <div class="card-title">
        <span>仓库与物联接入状态</span>
        <small>自动同步仓储物联网状态，未接入时库存以手工台账为准</small>
      </div>
      <el-table :data="summary.warehouses" size="small" row-key="warehouseId">
        <el-table-column prop="warehouseName" label="仓库" min-width="180" />
        <el-table-column prop="orgName" label="所属单位" width="140" />
        <el-table-column prop="address" label="地址" min-width="220" show-overflow-tooltip />
        <el-table-column label="物联网" width="100" align="center">
          <template #default="{ row }">
            <AppStatusTag :status="row.iotStatus" :label="row.iotStatusLabel" :type="iotTag(row.iotStatus)" />
          </template>
        </el-table-column>
        <el-table-column prop="lastSync" label="最后同步" width="150" />
        <el-table-column label="坐标" width="160" align="center">
          <template #default="{ row }">
            <span v-if="row.longitude && row.latitude">{{ row.longitude }}, {{ row.latitude }}</span>
            <span v-else class="muted">未标注</span>
          </template>
        </el-table-column>
        <template #empty>
          <AppEmptyState compact description="暂无仓库" />
        </template>
      </el-table>
      <p class="map-note">
        <el-icon aria-hidden="true"><Box /></el-icon>
        未接入仓储物联网的仓库以手工录入或导入库存为准，接入后自动同步最新状态。
      </p>
    </section>
    </template>

    <el-drawer
      v-model="drawerVisible"
      :title="selectedWarehouse ? `${selectedWarehouse.warehouseName} · 仓库资源明细` : '仓库资源明细'"
      size="var(--drawer-md)"
      append-to-body
    >
      <template v-if="selectedWarehouse">
        <el-descriptions :column="2" size="small" border class="w-drawer__profile">
          <el-descriptions-item label="仓库类型">
            {{ selectedWarehouse.warehouseType || '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="所属单位">{{ selectedWarehouse.orgName }}</el-descriptions-item>
          <el-descriptions-item label="负责人 / 电话">
            {{ selectedWarehouse.manager || '—' }} / {{ selectedWarehouse.phone || '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="物联状态">
            <AppStatusTag
              :status="selectedWarehouse.iotStatus"
              :label="selectedWarehouse.iotStatusLabel"
              :type="iotTag(selectedWarehouse.iotStatus)"
            />
          </el-descriptions-item>
          <el-descriptions-item label="坐标">
            {{ Number(selectedWarehouse.lng).toFixed(6) }}, {{ Number(selectedWarehouse.lat).toFixed(6) }}
          </el-descriptions-item>
          <el-descriptions-item label="详细地址">
            {{ selectedWarehouse.address || '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="挂载合计" :span="2">
            {{ warehouseSummary(selectedWarehouse.counts) }}
            <AppStatusTag v-if="selectedWarehouse.warn" status="预警" type="danger" />
          </el-descriptions-item>
        </el-descriptions>

        <el-tabs v-model="drawerTab" class="w-drawer__tabs">
          <el-tab-pane :label="`物资 ${selectedWarehouse.counts.material}`" name="material">
            <el-table
              v-if="selectedWarehouse.items.materials.length"
              :data="selectedWarehouse.items.materials"
              size="small"
              row-key="id"
            >
              <el-table-column prop="name" label="物资名称" min-width="150" show-overflow-tooltip />
              <el-table-column prop="categoryName" label="分类" width="110" />
              <el-table-column prop="spec" label="规格" width="100" show-overflow-tooltip />
              <el-table-column label="库存" width="96" align="right">
                <template #default="{ row }">{{ row.quantity ?? '—' }} {{ row.unit || '' }}</template>
              </el-table-column>
              <el-table-column prop="location" label="货位" width="100" show-overflow-tooltip />
              <el-table-column label="状态" width="80" align="center">
                <template #default="{ row }">
                  <AppStatusTag v-if="row.warn" status="预警" type="danger" />
                  <span v-else class="muted">正常</span>
                </template>
              </el-table-column>
            </el-table>
            <AppEmptyState v-else compact class="app-inline-empty" description="暂无挂载物资" />
          </el-tab-pane>

          <el-tab-pane :label="`应急机构 ${selectedWarehouse.counts.org}`" name="org">
            <el-table
              v-if="selectedWarehouse.items.orgs.length"
              :data="selectedWarehouse.items.orgs"
              size="small"
              row-key="id"
            >
              <el-table-column prop="name" label="机构名称" min-width="170" show-overflow-tooltip />
              <el-table-column prop="type" label="类型" width="110" />
              <el-table-column prop="leader" label="负责人" width="100" />
              <el-table-column prop="phone" label="联系电话" width="130" />
              <el-table-column prop="staffCount" label="人员规模" width="90" align="center" />
            </el-table>
            <AppEmptyState v-else compact class="app-inline-empty" description="暂无挂载应急机构" />
          </el-tab-pane>

          <el-tab-pane :label="`救援队伍 ${selectedWarehouse.counts.team}`" name="team">
            <el-table
              v-if="selectedWarehouse.items.teams.length"
              :data="selectedWarehouse.items.teams"
              size="small"
              row-key="id"
            >
              <el-table-column prop="name" label="队伍名称" min-width="160" show-overflow-tooltip />
              <el-table-column prop="type" label="类型" width="100" />
              <el-table-column prop="leader" label="队长" width="90" />
              <el-table-column prop="phone" label="联系电话" width="130" />
              <el-table-column prop="peopleCount" label="规模" width="70" align="center" />
              <el-table-column label="状态" width="80" align="center">
                <template #default="{ row }">{{ teamStatusLabel(row.status) }}</template>
              </el-table-column>
            </el-table>
            <AppEmptyState v-else compact class="app-inline-empty" description="暂无挂载救援队伍" />
          </el-tab-pane>

          <el-tab-pane :label="`应急运力 ${selectedWarehouse.counts.vehicle}`" name="vehicle">
            <el-table
              v-if="selectedWarehouse.items.vehicles.length"
              :data="selectedWarehouse.items.vehicles"
              size="small"
              row-key="id"
            >
              <el-table-column prop="plate" label="车牌" width="110" />
              <el-table-column prop="type" label="车辆类型" min-width="140" show-overflow-tooltip />
              <el-table-column prop="capacity" label="载重/能力" width="110" />
              <el-table-column prop="driver" label="驾驶员" width="90" />
              <el-table-column label="状态" width="80" align="center">
                <template #default="{ row }">{{ vehicleStatusLabel(row.status) }}</template>
              </el-table-column>
              <el-table-column prop="location" label="当前位置" min-width="130" show-overflow-tooltip />
            </el-table>
            <AppEmptyState v-else compact class="app-inline-empty" description="暂无挂载应急运力" />
          </el-tab-pane>

          <el-tab-pane :label="`应急专家 ${selectedWarehouse.counts.expert}`" name="expert">
            <el-table
              v-if="selectedWarehouse.items.experts.length"
              :data="selectedWarehouse.items.experts"
              size="small"
              row-key="id"
            >
              <el-table-column prop="name" label="姓名" width="100" />
              <el-table-column prop="unit" label="所属单位" min-width="150" show-overflow-tooltip />
              <el-table-column prop="title" label="职称" width="100" />
              <el-table-column prop="field" label="专业领域" width="120" />
              <el-table-column prop="phone" label="联系电话" width="130" />
            </el-table>
            <AppEmptyState v-else compact class="app-inline-empty" description="暂无挂载应急专家" />
          </el-tab-pane>
        </el-tabs>
      </template>

      <template #footer>
        <div class="w-drawer__foot">
          <el-button v-if="canMaterialList" @click="go('/resource/materials', {})">前往物资管理</el-button>
          <el-button v-if="canLedgerView" @click="go('/resource/ledger', {})">前往资源台账</el-button>
          <el-button type="primary" @click="drawerVisible = false">关闭</el-button>
        </div>
      </template>
    </el-drawer>
  </section>
</template>

<style scoped>
.resource-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.header-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.page-card {
  position: relative;
  padding: 16px 18px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow-card);
}
.map-panel {
  position: relative;
  overflow: hidden;
  padding: 0;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow-card);
}
.res-map-stage {
  position: relative;
  height: max(680px, calc(100vh - 190px));
}
.res-map-stage :deep(.map-canvas) {
  height: 100%;
  border-radius: 0;
}
.res-map-stage :deep(.map-canvas__controls) {
  top: 70px;
  right: 344px;
}
.res-map-stage :deep(.amap3d-control-scale) {
  right: 344px !important;
  bottom: 14px !important;
  left: auto !important;
}
.res-topbar {
  position: absolute;
  z-index: 515;
  top: 12px;
  right: 12px;
  left: 12px;
  display: flex;
  min-height: 46px;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 6px 10px 6px 14px;
  border: 1px solid rgb(229 234 242 / 90%);
  border-radius: 12px;
  background: rgb(255 255 255 / 92%);
  box-shadow: 0 16px 40px -26px rgb(15 23 42 / 48%);
  backdrop-filter: blur(12px);
}
.res-topbar__title {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 1px;
}
.res-topbar__title b {
  color: var(--ink);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.25;
}
.res-topbar__title span {
  color: var(--ink-4);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.res-topbar__actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
}
.res-unmounted {
  display: inline-flex;
  height: 24px;
  align-items: center;
  gap: 4px;
  padding: 0 9px;
  border: 1px solid #f6d9a8;
  border-radius: 999px;
  background: #fff8ec;
  color: #a2650a;
  font-size: 11.5px;
  font-weight: 600;
  cursor: pointer;
}
.res-unmounted__panel {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.res-unmounted__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--ink-3);
  font-size: 12px;
}
.res-unmounted__row b {
  color: var(--ink);
  font-family: var(--num-font);
  font-variant-numeric: tabular-nums;
}
.res-unmounted__note {
  margin: 6px 0 0;
  padding-top: 6px;
  border-top: 1px dashed var(--line-3);
  color: var(--ink-4);
  font-size: 11px;
  line-height: 1.5;
}
.res-layers {
  position: absolute;
  z-index: 512;
  top: 70px;
  left: 14px;
  width: 190px;
  padding: 8px 10px 10px;
  border: 1px solid rgb(229 234 242 / 90%);
  border-radius: 10px;
  background: rgb(255 255 255 / 90%);
  box-shadow: 0 12px 30px -18px rgb(15 23 42 / 40%);
  backdrop-filter: blur(8px);
}
.res-layers__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 6px;
  padding: 2px 2px 6px;
}
.res-layers__head span {
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 600;
}
.res-layers__head small {
  color: var(--ink-4);
  font-size: 10.5px;
  white-space: nowrap;
}
.res-layer-row {
  display: flex;
  width: 100%;
  height: 30px;
  align-items: center;
  gap: 8px;
  padding: 0 5px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--ink-3);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease;
}
.res-layer-row:hover {
  background: #f4f8fd;
}
.res-layer-row.is-active {
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 600;
}
.res-layer-dot {
  display: grid;
  width: 18px;
  height: 18px;
  flex: none;
  place-items: center;
  border-radius: 50%;
  color: #fff;
  font-size: 10px;
  font-style: normal;
  font-weight: 700;
}
.res-layer-dot--all {
  background: linear-gradient(135deg, var(--primary), #7c5cfc);
}
.res-layer-name {
  flex: 1;
  white-space: nowrap;
}
.res-layer-row em {
  color: var(--ink-4);
  font-size: 11px;
  font-style: normal;
  font-variant-numeric: tabular-nums;
}
.res-layer-row.is-active em {
  color: var(--primary);
}
.res-side {
  position: absolute;
  z-index: 514;
  top: 70px;
  right: 14px;
  bottom: 14px;
  display: flex;
  width: 320px;
  flex-direction: column;
  padding: 10px 8px 8px 10px;
  border: 1px solid rgb(229 234 242 / 90%);
  border-radius: 12px;
  background: rgb(255 255 255 / 93%);
  box-shadow: 0 18px 44px -26px rgb(15 23 42 / 45%);
  backdrop-filter: blur(10px);
}
.res-side__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: 2px 4px 8px;
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
}
.res-side__head em {
  color: var(--ink-4);
  font-size: 11px;
  font-style: normal;
  font-weight: 400;
}
.res-side__search {
  margin-bottom: 6px;
}
.res-list {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0 2px 0 0;
  overflow-y: auto;
  list-style: none;
}
.res-list li {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px;
  border-radius: 8px;
  cursor: pointer;
  transition: background-color 0.15s ease;
}
.res-list li:hover {
  background: #f5f8fc;
}
.res-list li.is-active {
  background: var(--primary-soft);
}
.res-list li > i {
  display: grid;
  width: 22px;
  height: 22px;
  flex: none;
  place-items: center;
  border-radius: 50%;
  color: #fff;
  font-size: 10px;
  font-style: normal;
  font-weight: 700;
}
.res-list__main {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 1px;
}
.res-list__main b {
  overflow: hidden;
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.res-list__main span {
  overflow: hidden;
  color: var(--ink-4);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.res-warn {
  flex: none;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--danger-bg);
  color: var(--danger);
  font-size: 10.5px;
  font-style: normal;
  font-weight: 600;
}
.res-foot {
  position: absolute;
  z-index: 510;
  bottom: 14px;
  left: calc(50% - 167px);
  padding: 4px 9px;
  border-radius: 8px;
  background: rgb(255 255 255 / 78%);
  color: var(--ink-4);
  font-size: 10.5px;
  transform: translateX(-50%);
  backdrop-filter: blur(6px);
  pointer-events: none;
}
.w-drawer__profile {
  margin-bottom: 6px;
}
.w-drawer__foot {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}
.muted {
  color: var(--el-text-color-secondary);
}
/* 抽屉/卡片内统一空态：覆盖全局单行虚线空态样式，保持 AppEmptyState 居中紧凑 */
.app-inline-empty.app-empty-state {
  justify-content: center;
  min-height: 0;
  padding: 0;
  border: 0;
  background: transparent;
}
@media (max-width: 1100px) {
  .res-map-stage {
    height: 540px;
  }
  .res-side {
    width: 260px;
  }
  .res-map-stage :deep(.map-canvas__controls) {
    right: 284px;
  }
  .res-map-stage :deep(.amap3d-control-scale) {
    right: 284px !important;
    bottom: 14px !important;
    left: auto !important;
  }
}
.content-grid {
  display: grid;
  grid-template-columns: 1.1fr 1fr;
  gap: 16px;
}
.card-title {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 12px;
}
.card-title span {
  position: relative;
  padding-left: 10px;
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
}
.card-title span::before {
  position: absolute;
  top: 3px;
  bottom: 3px;
  left: 0;
  width: 3px;
  border-radius: 2px;
  background: linear-gradient(180deg, var(--brand), #7db9ff);
  content: '';
}
.card-title small {
  color: var(--ink-4);
  font-size: 11.5px;
}
.todo-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 8px;
}
.todo-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 11px 13px;
  border: 1px solid var(--line-2);
  border-radius: 10px;
  background: #fff;
  cursor: pointer;
  color: var(--ink-2);
  font-size: 12.5px;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease;
}
.todo-item:hover {
  border-color: var(--primary-line);
  background: #f7faff;
}
.todo-item b {
  font-family: var(--num-font);
  font-size: 18px;
  font-variant-numeric: tabular-nums;
}
.todo-item.active {
  border-color: var(--el-color-primary-light-5);
  background: var(--el-color-primary-light-9);
}
.todo-item.active b {
  color: var(--el-color-primary);
}
.map-note {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin: 12px 0 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.6;
}
.usage-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.usage-row {
  display: grid;
  grid-template-columns: 24px minmax(180px, 260px) minmax(0, 1fr) 64px;
  align-items: center;
  gap: 10px;
}
.usage-rank {
  display: grid;
  width: 22px;
  height: 22px;
  place-items: center;
  border-radius: 7px;
  background: var(--thead);
  color: var(--ink-3);
  font-family: var(--num-font);
  font-size: 11.5px;
  font-weight: 700;
}
.usage-rank.is-top {
  background: var(--el-color-primary-light-9);
  color: var(--el-color-primary);
}
.usage-name {
  overflow: hidden;
  color: var(--el-text-color-regular);
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.usage-name small {
  margin-left: 6px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.usage-bar {
  display: block;
  height: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: #eef2f7;
}
.usage-bar i {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, #69b1ff, var(--primary));
}
.usage-count {
  color: var(--el-text-color-regular);
  font-size: 13px;
  text-align: right;
}
@media (max-width: 960px) {
  .content-grid {
    grid-template-columns: 1fr;
  }
}
</style>
