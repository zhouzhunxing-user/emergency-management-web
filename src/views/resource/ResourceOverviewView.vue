<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Aim, Box, Download, Plus, Refresh } from '@element-plus/icons-vue'
import { exportResourceOverview, getResourceDistribution, getResourceSummary, listMaterials } from '@/api/resource'
import ResourceMap from './ResourceMap.vue'
import { RESOURCE_LAYERS, resourceLayerStyle } from '@/config/resourceLayers'
import { useAuthStore } from '@/stores/auth'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppKpiStrip from '@/components/common/AppKpiStrip.vue'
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
const layers = RESOURCE_LAYERS
const layerStyle = resourceLayerStyle
const visiblePoints = computed(() =>
  distribution.value.filter((point) => !activeLayer.value || point.layer === activeLayer.value),
)
const activePointKey = computed(() =>
  selectedPoint.value ? `${selectedPoint.value.layer}-${selectedPoint.value.id}` : '',
)

function selectPoint(point: ResourceMapPoint) {
  selectedPoint.value = point
  mapRef.value?.focus(Number(point.lng), Number(point.lat))
}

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

</script>

<template>
  <section class="resource-page app-page--scroll">
    <AppPageHeader title="资源总览">
      <template #actions>
        <el-button :icon="Refresh" :loading="loading" circle title="刷新" @click="load" />
        <el-button v-if="canExport" :icon="Download" @click="exportCsv">导出资源</el-button>
        <el-button v-if="canCreateMaterial" type="primary" :icon="Plus" @click="openQuickCreate"
          >快速录入资源</el-button
        >
      </template>
    </AppPageHeader>

    <ReadOnlyAlert v-if="readOnly" />

    <AppKpiStrip v-loading="loading" :items="kpiItems" />

    <section class="page-card map-panel">
      <div class="res-map-stage">
        <ResourceMap
          ref="mapRef"
          :points="distribution"
          :active-layer="activeLayer"
          :active-id="activePointKey"
          @select="selectPoint"
        />

        <div class="res-topbar">
          <div class="res-topbar__title">
            <b>应急资源空间分布</b>
            <span>河北省 · {{ visiblePoints.length }} 个点位 · 离线底图</span>
          </div>
          <el-button size="small" :icon="Aim" @click="mapRef?.fit()">复位视野</el-button>
        </div>

        <div class="res-layers">
          <div class="res-layers__head">
            <span>资源图层</span>
            <small>{{ visiblePoints.length }} 个点位</small>
          </div>
          <button
            type="button"
            class="res-layer-row"
            :class="{ 'is-active': !activeLayer }"
            @click="activeLayer = ''"
          >
            <i class="res-layer-dot res-layer-dot--all" />
            <span class="res-layer-name">全部图层</span>
            <em>{{ distribution.length }}</em>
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
            <span>资源点位</span>
            <em>{{ visiblePoints.length }}</em>
          </div>
          <ul v-if="visiblePoints.length" class="res-list">
            <li
              v-for="point in visiblePoints"
              :key="`${point.layer}-${point.id}`"
              :class="{
                'is-active':
                  selectedPoint &&
                  selectedPoint.layer === point.layer &&
                  selectedPoint.id === point.id,
              }"
              @click="selectPoint(point)"
            >
              <i :style="{ background: layerStyle(point.layer).color }">{{
                layerStyle(point.layer).char
              }}</i>
              <div class="res-list__main">
                <b>{{ point.name }}</b>
                <span>{{ point.sub }}</span>
              </div>
              <em v-if="point.warn" class="res-warn">预警</em>
            </li>
          </ul>
          <div v-else class="res-empty">当前图层暂无点位</div>
        </aside>

        <div v-if="selectedPoint" class="res-detail">
          <div class="res-detail__main">
            <i :style="{ background: layerStyle(selectedPoint.layer).color }">{{
              layerStyle(selectedPoint.layer).char
            }}</i>
            <div>
              <b>{{ selectedPoint.name }}</b>
              <span>{{ selectedPoint.sub }}</span>
            </div>
          </div>
          <div class="res-detail__foot">
            <span class="res-tag">{{ layerStyle(selectedPoint.layer).label }}</span>
            <span v-if="selectedPoint.warn" class="res-tag res-tag--warn">
              {{ selectedPoint.layer === 'warehouse' ? '仓库告警' : '库存预警' }}
            </span>
            <el-button link type="primary" @click="selectedPoint = undefined">关闭</el-button>
          </div>
        </div>

        <div class="res-foot">离线底图 · 非实时坐标</div>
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
  height: 600px;
}
.res-map-stage :deep(.map-canvas) {
  height: 100%;
  border-radius: 0;
}
.res-map-stage :deep(.map-canvas__controls) {
  top: 70px;
  right: 344px;
}
.res-map-stage :deep(.leaflet-bottom.leaflet-right) {
  right: 338px;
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
  background: linear-gradient(135deg, #1677ff, #7c5cfc);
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
.res-empty {
  padding: 24px 10px;
  color: var(--ink-4);
  font-size: 12px;
  text-align: center;
}
.res-detail {
  position: absolute;
  z-index: 513;
  bottom: 14px;
  left: 14px;
  width: 240px;
  padding: 10px 12px;
  border: 1px solid rgb(229 234 242 / 90%);
  border-radius: 10px;
  background: rgb(255 255 255 / 92%);
  box-shadow: 0 12px 30px -18px rgb(15 23 42 / 40%);
  backdrop-filter: blur(8px);
}
.res-detail__main {
  display: flex;
  align-items: center;
  gap: 9px;
}
.res-detail__main > i {
  display: grid;
  width: 26px;
  height: 26px;
  flex: none;
  place-items: center;
  border-radius: 50%;
  color: #fff;
  font-size: 11px;
  font-style: normal;
  font-weight: 700;
}
.res-detail__main b {
  display: block;
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
}
.res-detail__main span {
  display: block;
  margin-top: 2px;
  color: var(--ink-4);
  font-size: 11.5px;
  line-height: 1.5;
}
.res-detail__foot {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 9px;
  padding-top: 8px;
  border-top: 1px solid var(--line-3);
}
.res-tag {
  padding: 1px 7px;
  border-radius: 999px;
  background: var(--thead);
  color: var(--ink-3);
  font-size: 10.5px;
}
.res-tag--warn {
  background: var(--danger-bg);
  color: var(--danger);
  font-weight: 600;
}
.res-detail__foot .el-button {
  margin-left: auto;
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
  .res-map-stage :deep(.leaflet-bottom.leaflet-right) {
    right: 278px;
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
