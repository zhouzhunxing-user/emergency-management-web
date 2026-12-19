<script setup lang="ts">
import { formatDateTime } from '@/utils/format'
/* global Blob */
import { computed, onMounted, ref } from 'vue'
import { Refresh } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import BaseMap from '@/components/common/BaseMap.vue'
import GeoHeatMap from '@/components/visualization/GeoHeatMap.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import EventListDrawer from '@/components/visualization/EventListDrawer.vue'
import StatFilterBar from '@/components/visualization/StatFilterBar.vue'
import {
  addVisualRegion,
  deleteVisualRegion,
  editVisualRegion,
  getRegionRisk,
  getStatSummary,
  listVisualRegions,
  pageStatEvents,
} from '@/api/visualization'
import { useAuthStore } from '@/stores/auth'
import {
  defaultStatFilter,
  formatDate,
  formatMinutes,
  formatMoney,
  levelColor,
  levelTone,
  riskTone,
  saveBlob,
  toStatQuery,
} from '@/utils/visualization'
import type {
  BaseMapMarker,
  EventStatQuery,
  EventStatRow,
  GeoHeatPoint,
  StatFilter,
  StatRegionRisk,
  StatSummary,
  VisualRegion,
} from '@/types/visualization'

type LayerKey = 'ALL' | 'HEAT' | 'EVENTS'

const authStore = useAuthStore()
const filter = ref<StatFilter>(defaultStatFilter())
const layer = ref<LayerKey>('ALL')
const loading = ref(false)
const regions = ref<StatRegionRisk[]>([])
const eventRows = ref<EventStatRow[]>([])
/** 事件总数：列表只取前 200 条，顶栏需说明“仅展示最近 200 起” */
const eventTotal = ref(0)
const coords = ref<VisualRegion[]>([])
const selectedRegion = ref('')
const regionSummary = ref<StatSummary | null>(null)
const regionEvents = ref<EventStatRow[]>([])
const detailLoading = ref(false)
const eventDrawerVisible = ref(false)
const drawerQuery = ref<EventStatQuery>({})
const selectedEvent = ref<EventStatRow | null>(null)
const mapRef = ref<InstanceType<typeof BaseMap>>()
const filterBarRef = ref<InstanceType<typeof StatFilterBar>>()

const regionDialogVisible = ref(false)
const regionFormVisible = ref(false)
const editingRegion = ref<VisualRegion | null>(null)
const regionForm = ref({
  regionName: '',
  road: '',
  cityName: '',
  lng: 115.5,
  lat: 39.2,
  sortOrder: 0,
})

const canEditRegion = computed(() => authStore.hasPermission('visual:region:edit') && !authStore.readOnly)
const canExport = computed(() => authStore.hasPermission('visual:export'))
const query = computed(() => toStatQuery(filter.value))
const coordMap = computed(() => {
  const map = new Map<string, VisualRegion>()
  for (const item of coords.value) {
    if (!map.has(item.regionName)) {
      map.set(item.regionName, item)
    }
  }
  return map
})

const markers = computed<BaseMapMarker[]>(() => {
  const result: BaseMapMarker[] = []
  if (layer.value === 'ALL') {
    for (const region of regions.value) {
      const point = coordMap.value.get(region.region)
      if (!point) continue
      result.push({
        id: `bubble-${region.region}`,
        lng: point.lng,
        lat: point.lat,
        shape: 'bubble',
        color: regionColor(region.riskLevel),
        size: Math.min(64, 26 + region.eventCount * 2),
        label: String(region.eventCount),
        tooltipHtml:
          `<div class="bm-tip__title">${escapeHtml(region.region)} · ${region.eventCount} 起</div>` +
          `<div class="bm-tip__sub">风险指数 ${region.riskIndex}（${region.riskLevel}）</div>` +
          `<div class="bm-tip__meta">首要类别：${escapeHtml(region.topCategory || '—')}</div>`,
        data: region.region,
      })
    }
  }
  if (layer.value === 'ALL' || layer.value === 'EVENTS') {
    const offsets = new Map<string, number>()
    for (const event of eventRows.value) {
      const point = event.region ? coordMap.value.get(event.region) : undefined
      if (!point) continue
      const index = offsets.get(point.regionName) || 0
      offsets.set(point.regionName, index + 1)
      const angle = (index * 137.5 * Math.PI) / 180
      const radius = 0.035 + (index % 3) * 0.018
      result.push({
        id: `event-${event.eventId}`,
        lng: Number(point.lng) + Math.cos(angle) * radius,
        lat: Number(point.lat) + Math.sin(angle) * radius,
        shape: 'dot',
        color: levelColor(event.level),
        size: 12,
        label: event.title,
        sub: `${event.eventNo} · ${event.occurredAt}`,
        meta: `${event.level || '待确认'} · ${event.category}`,
        data: event,
      })
    }
  }
  return result
})

/** 风险热力：ECharts 原生 geo heatmap 点位，权重取真实事件数 */
const heatPoints = computed<GeoHeatPoint[]>(() =>
  regions.value.flatMap((region) => {
    const point = coordMap.value.get(region.region)
    if (!point) return []
    return [
      {
        name: region.region,
        lng: Number(point.lng),
        lat: Number(point.lat),
        value: region.eventCount,
        sub: `风险指数 ${region.riskIndex}（${region.riskLevel}）· 较大及以上 ${region.majorCount}`,
      },
    ]
  }),
)

const legendItems = [
  { label: 'Ⅰ级', color: '#dc2626' },
  { label: 'Ⅱ级', color: '#d97706' },
  { label: 'Ⅲ级', color: '#1677ff' },
  { label: 'Ⅳ级', color: '#94a3b8' },
]

onMounted(() => void load())

async function load() {
  loading.value = true
  try {
    const [riskRows, points, eventPage] = await Promise.all([
      getRegionRisk(query.value),
      listVisualRegions(),
      pageStatEvents(query.value, 1, 200),
    ])
    regions.value = riskRows
    coords.value = points
    eventRows.value = eventPage.records
    eventTotal.value = eventPage.total
    if (riskRows.length) {
      selectRegion(riskRows[0]?.region || '', false)
    } else {
      // 空结果时清空右侧旧明细，避免残留上一次筛选的区域数据
      clearRegionDetail()
    }
  } catch {
    regions.value = []
    coords.value = []
    eventRows.value = []
    eventTotal.value = 0
    clearRegionDetail()
  } finally {
    loading.value = false
  }
}

/** 清空右侧区域明细与选中态 */
function clearRegionDetail() {
  selectedRegion.value = ''
  regionSummary.value = null
  regionEvents.value = []
}

function regionColor(level: string): string {
  if (level === '高风险') return '#dc2626'
  if (level === '中风险') return '#d97706'
  return '#16a34a'
}

/** 区域特殊分组转服务端哨兵，“其他”/“未填写”不能置 undefined（否则会查全量） */
function sentinelRegion(region: string | null | undefined): string | undefined {
  if (!region) return undefined
  if (region === '其他') return '__OTHER__'
  if (region === '未填写') return '__EMPTY__'
  return region
}

async function selectRegion(region: string, fly = true) {
  if (!region) return
  selectedRegion.value = region
  const point = coordMap.value.get(region)
  if (point && fly) {
    mapRef.value?.flyTo(Number(point.lng), Number(point.lat), 9)
  }
  detailLoading.value = true
  try {
    const regionQuery = { ...query.value, region: sentinelRegion(region) }
    const [summary, page] = await Promise.all([
      getStatSummary(regionQuery),
      pageStatEvents(regionQuery, 1, 10),
    ])
    regionSummary.value = summary
    regionEvents.value = page.records
  } catch {
    regionSummary.value = null
    regionEvents.value = []
  } finally {
    detailLoading.value = false
  }
}

function onMarkerSelect(marker: BaseMapMarker) {
  if (typeof marker.data === 'string') {
    void selectRegion(marker.data)
    return
  }
  selectedEvent.value = marker.data as EventStatRow
}

function resetView() {
  filter.value = defaultStatFilter()
  selectedRegion.value = ''
  void load()
  mapRef.value?.fit()
}

function exportPoints() {
  const header = ['区域', '城市', '经度', '纬度', '事件数', '较大及以上', '风险指数', '风险等级']
  const rows = regions.value.map((region) => {
    const point = coordMap.value.get(region.region)
    return [
      region.region,
      point?.cityName || '',
      point?.lng ?? '',
      point?.lat ?? '',
      region.eventCount,
      region.majorCount,
      region.riskIndex,
      region.riskLevel,
    ]
  })
  const csv = [header, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
    .join('\n')
  saveBlob(
    new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' }),
    `事件点位数据-${formatDate(new Date())}.csv`,
  )
}

async function openRegionDialog() {
  regionDialogVisible.value = true
  try {
    coords.value = await listVisualRegions()
  } catch {
    coords.value = []
  }
}

function openRegionForm(row?: VisualRegion) {
  editingRegion.value = row || null
  regionForm.value = row
    ? {
        regionName: row.regionName,
        road: row.road || '',
        cityName: row.cityName || '',
        lng: Number(row.lng),
        lat: Number(row.lat),
        sortOrder: row.sortOrder,
      }
    : { regionName: '', road: '', cityName: '', lng: 115.5, lat: 39.2, sortOrder: 0 }
  regionFormVisible.value = true
}

async function saveRegion() {
  if (!regionForm.value.regionName.trim()) {
    ElMessage.warning('请填写区域名称')
    return
  }
  try {
    if (editingRegion.value) {
      await editVisualRegion(editingRegion.value.regionId, regionForm.value)
      ElMessage.success('区域坐标已更新')
    } else {
      await addVisualRegion(regionForm.value)
      ElMessage.success('区域坐标已新增')
    }
    regionFormVisible.value = false
    coords.value = await listVisualRegions()
    filterBarRef.value?.refreshOptions()
    await load()
  } catch {
    // 错误提示由请求层统一处理
  }
}

async function removeRegion(row: VisualRegion) {
  try {
    await ElMessageBox.confirm(`确定删除“${row.regionName}”的区域坐标吗？`, '删除区域坐标', {
      type: 'warning',
    })
    await deleteVisualRegion(row.regionId)
    ElMessage.success('区域坐标已删除')
    coords.value = await listVisualRegions()
    filterBarRef.value?.refreshOptions()
    await load()
  } catch {
    // 取消或请求失败
  }
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}
</script>

<template>
  <section class="visual-page app-page--fixed">
    <AppPageHeader title="一张图">
      <template #actions>
        <el-button :icon="Refresh" :loading="loading" circle title="刷新" @click="load" />
        <el-button @click="resetView">重置视图</el-button>
        <el-button v-if="canExport" @click="exportPoints">导出点位数据</el-button>
        <el-button v-if="canEditRegion" type="primary" @click="openRegionDialog">维护区域坐标</el-button>
      </template>
    </AppPageHeader>

    <ReadOnlyAlert v-if="authStore.readOnly" />

    <div class="page-card filter-card">
      <StatFilterBar
        ref="filterBarRef"
        v-model="filter"
        :loading="loading"
        @search="load"
        @reset="resetView"
      />
    </div>

    <div class="map-layout">
      <div class="map-main">
        <div class="map-toolbar">
          <el-radio-group v-model="layer" size="small">
            <el-radio-button value="ALL">综合</el-radio-button>
            <el-radio-button value="HEAT">风险热力</el-radio-button>
            <el-radio-button value="EVENTS">事件点位</el-radio-button>
          </el-radio-group>
          <span class="muted">
            共 {{ regions.length }} 个区域、{{ eventRows.length }} 起事件参与展示<template
              v-if="eventTotal > eventRows.length"
            >
              （仅展示最近 200 起，共 {{ eventTotal }} 起）</template
            >
          </span>
        </div>
        <GeoHeatMap
          v-if="layer === 'HEAT'"
          :points="heatPoints"
          height="100%"
        />
        <BaseMap
          v-else
          ref="mapRef"
          theme="light"
          :markers="markers"
          height="100%"
          fit-on-render
          @select="onMarkerSelect"
        />
        <div class="map-legend">
          <template v-if="layer === 'HEAT'">
            <span class="legend-title">风险热力</span>
            <span class="legend-item"><i style="background: #16a34a" />低</span>
            <span class="legend-item"><i style="background: #eab308" />中</span>
            <span class="legend-item"><i style="background: #dc2626" />高</span>
            <span class="muted legend-note">权重取区域真实事件数，颜色越红表示事件越集中</span>
          </template>
          <template v-else>
            <span class="legend-title">事件级别</span>
            <span v-for="item in legendItems" :key="item.label" class="legend-item">
              <i :style="{ background: item.color }" />{{ item.label }}
            </span>
            <span class="legend-title legend-title--gap">区域风险</span>
            <span class="legend-item"><i style="background: #dc2626" />高风险</span>
            <span class="legend-item"><i style="background: #d97706" />中风险</span>
            <span class="legend-item"><i style="background: #16a34a" />低风险</span>
            <span class="muted legend-note">区域坐标表中没有的事件归入“其他”，不在图上显示点位</span>
          </template>
        </div>
      </div>

      <div class="map-side">
        <div class="page-card side-card">
          <div class="section-head">
            <span>区域风险排行</span>
            <span class="muted">点击定位</span>
          </div>
          <ul class="risk-list">
            <li
              v-for="item in regions"
              :key="item.region"
              :class="{ 'is-active': item.region === selectedRegion }"
              @click="selectRegion(item.region)"
            >
              <div class="risk-list__main">
                <span class="risk-list__name">{{ item.region }}</span>
                <AppStatusTag :status="item.riskLevel" :type="riskTone(item.riskLevel)" />
              </div>
              <div class="risk-list__meta">
                {{ item.eventCount }} 起 · 较大及以上 {{ item.majorCount }} · 指数 {{ item.riskIndex }}
              </div>
            </li>
          </ul>
          <el-empty v-if="!regions.length" description="当前条件下没有区域数据" :image-size="60" />
        </div>

        <div class="page-card side-card">
          <div class="section-head">
            <span>区域明细</span>
            <span class="muted">{{ selectedRegion || '未选择区域' }}</span>
          </div>
          <div v-loading="detailLoading">
            <el-descriptions v-if="regionSummary" :column="2" size="small" border>
              <el-descriptions-item label="事件数">{{ regionSummary.eventCount }}</el-descriptions-item>
              <el-descriptions-item label="较大及以上">{{ regionSummary.majorCount }}</el-descriptions-item>
              <el-descriptions-item label="平均上报">{{ formatMinutes(regionSummary.avgReportMinutes) }}</el-descriptions-item>
              <el-descriptions-item label="直接损失">{{ formatMoney(regionSummary.directLoss) }}</el-descriptions-item>
              <el-descriptions-item label="风险指数">
                {{ regions.find((item) => item.region === selectedRegion)?.riskIndex ?? '—' }}
              </el-descriptions-item>
              <el-descriptions-item label="风险等级">
                {{ regions.find((item) => item.region === selectedRegion)?.riskLevel ?? '—' }}
              </el-descriptions-item>
              <el-descriptions-item label="首要类别" :span="2">
                {{ regions.find((item) => item.region === selectedRegion)?.topCategory || '—' }}
              </el-descriptions-item>
            </el-descriptions>
            <el-empty v-else description="点击地图气泡或排行查看区域明细" :image-size="50" />
            <el-table
              v-if="regionEvents.length"
              :data="regionEvents"
              size="small"
              class="region-events"
              @row-click="(row: EventStatRow) => (selectedEvent = row)"
            >
              <el-table-column prop="eventNo" label="事件编号" width="140" />
              <el-table-column prop="title" label="事件" min-width="160" show-overflow-tooltip />
              <el-table-column label="级别" width="70">
                <template #default="{ row }">
                  <AppStatusTag :status="row.level || '待确认'" :type="levelTone(row.level)" />
                </template>
              </el-table-column>
            </el-table>
            <div v-if="regionEvents.length" class="side-more">
              <el-button
                link
                type="primary"
                @click="
                  drawerQuery = { ...query, region: sentinelRegion(selectedRegion) };
                  eventDrawerVisible = true
                "
              >
                查看全部事件
              </el-button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <EventListDrawer v-model="eventDrawerVisible" :query="drawerQuery" />

    <el-dialog :model-value="Boolean(selectedEvent)" title="事件详情" width="600px" @update:model-value="selectedEvent = null">
      <el-descriptions v-if="selectedEvent" :column="2" border size="small">
        <el-descriptions-item label="事件编号">{{ selectedEvent.eventNo }}</el-descriptions-item>
        <el-descriptions-item label="所属机构">{{ selectedEvent.orgName }}</el-descriptions-item>
        <el-descriptions-item label="事件标题" :span="2">{{ selectedEvent.title }}</el-descriptions-item>
        <el-descriptions-item label="类别">{{ selectedEvent.category }}</el-descriptions-item>
        <el-descriptions-item label="级别">{{ selectedEvent.level || '待确认' }}</el-descriptions-item>
        <el-descriptions-item label="区域">{{ selectedEvent.region || '—' }}</el-descriptions-item>
        <el-descriptions-item label="发生时间">{{ formatDateTime(selectedEvent.occurredAt) }}</el-descriptions-item>
        <el-descriptions-item label="结束时间">{{ formatDateTime(selectedEvent.closedAt) }}</el-descriptions-item>
        <el-descriptions-item label="直接损失">{{ formatMoney(selectedEvent.directLoss) }}</el-descriptions-item>
      </el-descriptions>
      <template #footer>
        <el-button @click="selectedEvent = null">关闭</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="regionDialogVisible" title="区域坐标维护" width="760px">
      <div class="dialog-toolbar">
        <span class="muted">全省通用坐标只读；本机构可新增、修改和删除自己的坐标。</span>
        <el-button type="primary" size="small" @click="openRegionForm()">新增区域坐标</el-button>
      </div>
      <el-table :data="coords" size="small" max-height="420">
        <el-table-column prop="regionName" label="区域名称" width="120" />
        <el-table-column prop="cityName" label="城市" width="110" />
        <el-table-column prop="road" label="路段" min-width="120" />
        <el-table-column prop="lng" label="经度" width="100" align="right" />
        <el-table-column prop="lat" label="纬度" width="100" align="right" />
        <el-table-column label="所属" width="90">
          <template #default="{ row }">{{ row.orgId === 0 ? '全省' : '本机构' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="120" fixed="right">
          <template #default="{ row }">
            <template v-if="row.orgId !== 0">
              <el-button link type="primary" @click="openRegionForm(row)">编辑</el-button>
              <el-button link type="danger" @click="removeRegion(row)">删除</el-button>
            </template>
            <span v-else class="muted">只读</span>
          </template>
        </el-table-column>
      </el-table>
      <template #footer>
        <el-button @click="regionDialogVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="regionFormVisible" :title="editingRegion ? '编辑区域坐标' : '新增区域坐标'" width="480px">
      <el-form :model="regionForm" label-position="top">
        <el-form-item label="区域名称" required>
          <el-input v-model="regionForm.regionName" maxlength="50" placeholder="与事件上的区域字段一致" />
        </el-form-item>
        <el-form-item label="所在城市">
          <el-input v-model="regionForm.cityName" maxlength="50" />
        </el-form-item>
        <el-form-item label="所在路段">
          <el-input v-model="regionForm.road" maxlength="100" />
        </el-form-item>
        <el-form-item label="经度">
          <el-input-number v-model="regionForm.lng" :precision="6" :min="-180" :max="180" style="width: 100%" />
        </el-form-item>
        <el-form-item label="纬度">
          <el-input-number v-model="regionForm.lat" :precision="6" :min="-90" :max="90" style="width: 100%" />
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="regionForm.sortOrder" :min="0" :max="999" style="width: 100%" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="regionFormVisible = false">取消</el-button>
        <el-button type="primary" @click="saveRegion">保存</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.visual-page {
  gap: var(--space-3);
}

.filter-card {
  flex: 0 0 auto;
  padding: 6px 12px;
}

.page-card {
  padding: 12px 16px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow);
}

.map-layout {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr) 360px;
  grid-template-rows: minmax(0, 1fr);
  min-height: 0;
  gap: var(--space-3);
}

.map-main {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  padding: 10px;
  overflow: hidden;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow);
}

.map-main :deep(.base-map) {
  min-height: 0;
  flex: 1;
}

.map-toolbar {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}

.map-legend {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 10px;
  color: var(--text-secondary);
  font-size: 12px;
}

.legend-title {
  color: var(--text-primary);
  font-weight: 600;
}

.legend-title--gap {
  margin-left: 8px;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}

.legend-item i {
  width: 9px;
  height: 9px;
  border-radius: 50%;
}

.legend-note {
  width: 100%;
}

.map-side {
  display: flex;
  min-height: 0;
  flex-direction: column;
  gap: var(--space-3);
  overflow: auto;
}

.side-card {
  flex: 0 0 auto;
  padding: 12px 14px;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
  color: var(--text-primary);
  font-size: 15px;
  font-weight: 600;
}

.muted {
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 400;
}

.risk-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.risk-list li {
  padding: 8px 10px;
  border-radius: 6px;
  cursor: pointer;
}

.risk-list li:hover,
.risk-list li.is-active {
  background: var(--primary-soft);
}

.risk-list__main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.risk-list__name {
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 500;
}

.risk-list__meta {
  margin-top: 2px;
  color: var(--text-muted);
  font-size: 12px;
}

.region-events {
  margin-top: 10px;
}

.side-more {
  margin-top: 4px;
  text-align: right;
}

.dialog-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

@media (max-width: 1200px) {
  .map-layout {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto;
    overflow: auto;
  }

  .map-side {
    overflow: visible;
  }
}
</style>
