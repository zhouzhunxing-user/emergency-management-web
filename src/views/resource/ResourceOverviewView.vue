<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Box, Download, OfficeBuilding, Plus, Refresh, WarningFilled } from '@element-plus/icons-vue'
import { exportResourceOverview, getResourceDistribution, getResourceSummary, listMaterials } from '@/api/resource'
import ResourceMap from './ResourceMap.vue'
import { useAuthStore } from '@/stores/auth'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import type { ResourceMapPoint, ResourceMaterial, ResourceSummary } from '@/types/resource'
import { downloadBlob } from '@/utils/download'

const router = useRouter()
const authStore = useAuthStore()
const loading = ref(false)
const summary = ref<ResourceSummary>({ kpi: {}, todo: {}, categories: [], warehouses: [] })
const distribution = ref<ResourceMapPoint[]>([])
const monthUseRows = ref<ResourceMaterial[]>([])
const activeLayer = ref('')
const mapRef = ref<InstanceType<typeof ResourceMap>>()
const selectedPoint = ref<ResourceMapPoint>()
const layers = [
  { key: 'material', label: '物资', char: '物', color: '#38bdf8' },
  { key: 'warehouse', label: '仓库', char: '仓', color: '#34d399' },
  { key: 'org', label: '机构', char: '机', color: '#a78bfa' },
  { key: 'team', label: '队伍', char: '队', color: '#fbbf24' },
  { key: 'vehicle', label: '运力', char: '运', color: '#22d3ee' },
  { key: 'expert', label: '专家', char: '专', color: '#f472b6' },
]

const canExport = computed(() => authStore.hasPermission('resource:overview:export'))
const readOnly = computed(() => authStore.readOnly)
const canMaterialList = computed(() => authStore.hasPermission('resource:material:list'))
const canCreateMaterial = computed(
  () => !readOnly.value && canMaterialList.value && authStore.hasPermission('resource:material:create'),
)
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
const todoTotal = computed(() => todoItems.value.reduce((sum, item) => sum + (item.value || 0), 0))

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

onMounted(load)
watch(
  () => authStore.scopeVersion,
  () => {
    summary.value = { kpi: {}, todo: {}, categories: [], warehouses: [] }
    distribution.value = []
    monthUseRows.value = []
    selectedPoint.value = undefined
    void load()
  },
)

async function load() {
  loading.value = true
  try {
    const [summaryData, points] = await Promise.all([getResourceSummary(), getResourceDistribution()])
    summary.value = summaryData
    distribution.value = points
  } catch {
    summary.value = { kpi: {}, todo: {}, categories: [], warehouses: [] }
    distribution.value = []
  } finally {
    loading.value = false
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

function layerCount(key: string) {
  return distribution.value.filter((point) => point.layer === key).length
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

function iotLabel(status: string) {
  return { ONLINE: '已接入', ALARM: '告警', OFFLINE: '离线' }[status] || '未接入'
}

function iotTag(status: string) {
  return status === 'ONLINE' ? 'success' : status === 'ALARM' ? 'warning' : 'info'
}

function warningText() {
  ElMessage.info('当前使用离线行政区划底图展示仓库与资源分布，点位取自资源台账坐标；未接入在线 GIS 与实时坐标，接入后可叠加实时轨迹。')
}
</script>

<template>
  <section class="resource-page app-page--scroll">
    <AppPageHeader
      title="资源总览"
      description="汇总应急机构、队伍人员、专家、运力与物资库存，支撑快速调度"
    >
      <template #actions>
        <el-button :icon="Refresh" :loading="loading" circle title="刷新" @click="load" />
        <el-button v-if="canCreateMaterial" type="primary" :icon="Plus" @click="openQuickCreate"
          >快速录入资源</el-button
        >
        <el-button v-if="canExport" :icon="Download" @click="exportCsv">导出资源</el-button>
        <el-button :icon="OfficeBuilding" @click="warningText">地图说明</el-button>
      </template>
    </AppPageHeader>

    <ReadOnlyAlert v-if="readOnly" />

    <div v-loading="loading" class="kpi-grid">
      <div class="kpi-card">
        <span>资源品类</span>
        <b>{{ summary.categories.length }}<small>类</small></b>
      </div>
      <div class="kpi-card">
        <span>物资台账</span>
        <b>{{ summary.kpi.materialCount || 0 }}<small>条</small></b>
      </div>
      <div class="kpi-card warn">
        <span><el-icon><WarningFilled /></el-icon>库存预警</span>
        <b>{{ summary.kpi.warnCount || 0 }}<small>项</small></b>
      </div>
      <div class="kpi-card">
        <span>资源待办</span>
        <b>{{ todoTotal }}<small>项</small></b>
      </div>
      <div class="kpi-card">
        <span>物联接入</span>
        <b>{{ summary.kpi.warehouseIotConnected || 0 }}/{{ summary.kpi.warehouseIotTotal || 0 }}<small>仓</small></b>
      </div>
      <div class="kpi-card">
        <span>技术保障物资</span>
        <b>{{ summary.kpi.techSupportCount || 0 }}<small>项</small></b>
      </div>
      <div class="kpi-card">
        <span>救援力量</span>
        <b>{{ summary.kpi.teamCount || 0 }}<small>队</small> / {{ summary.kpi.staffCount || 0 }}<small>人</small></b>
      </div>
    </div>

    <section class="page-card map-panel">
      <div class="map-panel__head">
        <div>
          <span class="map-panel__title">应急资源空间分布</span>
          <small>离线行政区底图 · 点位来自资源台账 · 物联网实时坐标未接入</small>
        </div>
        <el-button class="map-reset" size="small" text @click="mapRef?.fit()">复位视野</el-button>
      </div>
      <div class="map-toolbar">
        <button
          v-for="layer in layers"
          :key="layer.key"
          class="map-layer"
          :class="{ active: activeLayer === layer.key }"
          @click="activeLayer = layer.key"
        >
          <i :style="{ background: layer.color }">{{ layer.char }}</i>
          <span>{{ layer.label }}</span>
          <b>{{ layerCount(layer.key) }}</b>
        </button>
        <button class="map-layer" :class="{ active: !activeLayer }" @click="activeLayer = ''">
          <span>全部图层</span>
          <b>{{ distribution.length }}</b>
        </button>
      </div>
      <ResourceMap
        ref="mapRef"
        :points="distribution"
        :active-layer="activeLayer"
        @select="selectedPoint = $event"
      />
      <div v-if="selectedPoint" class="map-detail">
        <div>
          <b>{{ selectedPoint.name }}</b>
          <span>{{ selectedPoint.sub }}</span>
        </div>
        <el-button link type="primary" @click="selectedPoint = undefined">关闭</el-button>
      </div>
      <p class="map-note">
        <el-icon><Box /></el-icon>
        底图为内嵌河北省行政区 GeoJSON，离线可用；物资与仓库按坐标打点，机构、队伍、运力、专家按台账位置展示。
        接入 GIS 服务后可替换为在线底图并叠加实时轨迹。
      </p>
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
        <el-table :data="summary.categories" size="small" height="260" empty-text="暂无物资数据">
          <el-table-column prop="categoryName" label="分类" min-width="120" />
          <el-table-column prop="materialCount" label="台账数" width="90" align="center" />
          <el-table-column prop="totalQuantity" label="库存合计" width="110" align="right" />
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
      <div v-else class="app-inline-empty">本月暂无物资调度使用记录</div>
    </section>

    <section class="page-card">
      <div class="card-title">
        <span>仓库与物联接入状态</span>
        <small>物联状态只由接入层更新，未接入时显示“未接入”</small>
      </div>
      <el-table :data="summary.warehouses" size="small" row-key="warehouseId" empty-text="暂无仓库">
        <el-table-column prop="warehouseName" label="仓库" min-width="180" />
        <el-table-column prop="orgName" label="所属单位" width="140" />
        <el-table-column prop="address" label="地址" min-width="220" show-overflow-tooltip />
        <el-table-column label="物联网" width="100" align="center">
          <template #default="{ row }">
            <el-tag :type="iotTag(row.iotStatus)" size="small">{{ iotLabel(row.iotStatus) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="lastSync" label="最后同步" width="150" />
        <el-table-column label="坐标" width="160" align="center">
          <template #default="{ row }">
            <span v-if="row.longitude && row.latitude">{{ row.longitude }}, {{ row.latitude }}</span>
            <span v-else class="muted">未标注</span>
          </template>
        </el-table-column>
      </el-table>
      <p class="map-note">
        <el-icon><Box /></el-icon>
        物联状态与最近同步时间只由仓储物联接入更新，页面不可手工填写；未接入时状态为“未接入”，库存以手工录入或导入为准。
      </p>
    </section>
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
  box-shadow: var(--shadow);
}
.map-panel {
  overflow: hidden;
  padding: 18px 18px 12px;
  border: 1px solid rgb(56 189 248 / 18%);
  border-radius: 12px;
  background:
    radial-gradient(90% 60% at 85% 0%, rgb(30 94 140 / 45%) 0%, transparent 60%),
    linear-gradient(160deg, #071a2c 0%, #0a2438 55%, #05131f 100%);
  box-shadow: 0 20px 44px -30px rgb(2 10 20 / 75%);
}
.map-panel__head {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.map-panel__title {
  color: #e6f6ff;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.5px;
}
.map-panel__head small {
  display: block;
  margin-top: 3px;
  color: rgb(148 190 220 / 75%);
  font-size: 12px;
}
.map-reset {
  flex: 0 0 auto;
  color: #7fd4ff !important;
}
.map-toolbar {
  position: relative;
  z-index: 1;
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}
.map-layer {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border: 1px solid rgb(56 189 248 / 22%);
  border-radius: 8px;
  background: rgb(255 255 255 / 4%);
  cursor: pointer;
  color: #b9d9ef;
  transition: all 0.15s ease;
}
.map-layer i {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #38bdf8;
  color: #04202f;
  font-size: 11px;
  font-style: normal;
  font-weight: 700;
}
.map-layer b {
  color: rgb(148 190 220 / 80%);
  font-size: 12px;
  font-weight: 500;
}
.map-layer:hover {
  border-color: rgb(95 208 255 / 55%);
  background: rgb(95 208 255 / 10%);
}
.map-layer.active {
  border-color: #5fd0ff;
  background: rgb(95 208 255 / 16%);
  box-shadow: inset 0 0 0 1px rgb(95 208 255 / 25%);
  color: #eaf8ff;
}
.map-layer.active b {
  color: #8fe1ff;
}
.map-detail {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 10px;
  padding: 10px 12px;
  border: 1px solid rgb(56 189 248 / 22%);
  border-radius: 8px;
  background: rgb(255 255 255 / 4%);
  color: #dff2ff;
}
.map-detail div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.map-detail span {
  color: rgb(166 205 232 / 80%);
  font-size: 12px;
}
.map-panel .map-note {
  color: rgb(140 180 210 / 72%);
}
.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 12px;
}
.kpi-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 14px 16px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  background: var(--el-bg-color);
}
.kpi-card span {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--el-text-color-secondary);
  font-size: 13px;
}
.kpi-card b {
  font-size: 24px;
  font-weight: 600;
}
.kpi-card b small {
  margin-left: 4px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}
.kpi-card.warn b {
  color: var(--el-color-warning);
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
  font-weight: 600;
}
.card-title small {
  color: var(--el-text-color-secondary);
  font-size: 12px;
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
  padding: 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: transparent;
  cursor: pointer;
  color: var(--el-text-color-regular);
}
.todo-item b {
  font-size: 18px;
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
.muted {
  color: var(--el-text-color-secondary);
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
  border-radius: 50%;
  background: var(--el-fill-color);
  color: var(--el-text-color-secondary);
  font-size: 12px;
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
  height: 10px;
  overflow: hidden;
  border-radius: 5px;
  background: var(--el-fill-color-light);
}
.usage-bar i {
  display: block;
  height: 100%;
  border-radius: 5px;
  background: linear-gradient(90deg, var(--el-color-primary-light-5), var(--el-color-primary));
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
