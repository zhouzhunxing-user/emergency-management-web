<script setup lang="ts">
import { formatDateTime } from '@/utils/format'
import { exportCsvFile } from '@/utils/download'
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import {
  ArrowDown,
  ArrowUp,
  Check,
  MapLocation,
  Refresh,
  VideoPause,
  VideoPlay,
} from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import MapCanvas from '@/components/common/MapCanvas.vue'
import type { MapCityInfo, MapHeatPoint } from '@/components/common/MapCanvas.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppSkeleton from '@/components/common/AppSkeleton.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import EventListDrawer from '@/components/visualization/EventListDrawer.vue'
import StatFilterBar from '@/components/visualization/StatFilterBar.vue'
import WarehouseCoordPicker from '@/views/resource/WarehouseCoordPicker.vue'
import { validateWarehouseCoordPair } from '@/utils/resource'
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
  toStatQuery,
} from '@/utils/visualization'
import type {
  BaseMapMarker,
  EventStatQuery,
  EventStatRow,
  StatFilter,
  StatRegionRisk,
  StatSummary,
  VisualRegion,
} from '@/types/visualization'

const authStore = useAuthStore()
const filter = ref<StatFilter>(defaultStatFilter())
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
const mapRef = ref<InstanceType<typeof MapCanvas>>()
const filterBarRef = ref<InstanceType<typeof StatFilterBar>>()

const layers = reactive({
  risk: true,
  bubbles: true,
  events: true,
  heat: false,
})
const layersOpen = ref(true)

const cursorIndex = ref(0)
const playing = ref(false)
let playTimer: number | undefined

const regionDialogVisible = ref(false)
const regionFormVisible = ref(false)
const regionCoordPickerVisible = ref(false)
const editingRegion = ref<VisualRegion | null>(null)
/** 河北 11 地市：与底图 GeoJSON 城市名精确对齐 */
const HEBEI_CITIES = [
  '石家庄市',
  '唐山市',
  '秦皇岛市',
  '邯郸市',
  '邢台市',
  '保定市',
  '张家口市',
  '承德市',
  '沧州市',
  '廊坊市',
  '衡水市',
]
const regionForm = ref<{
  regionName: string
  road: string
  cityName: string
  lng: number | null
  lat: number | null
  sortOrder: number
}>({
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
const mappedRegions = computed(() => regions.value.filter((item) => coordMap.value.has(item.region)))
const cityCount = computed(() => Object.keys(cityInfo.value).length)

/** 按月回放：把事件按发生月份排序，滑块控制“截至某月” */
const months = computed(() => {
  const set = new Set<string>()
  for (const event of eventRows.value) {
    const value = event.occurredAt || ''
    if (value.length >= 7) set.add(value.slice(0, 7))
  }
  return [...set].sort()
})
const cursorMonth = computed(() => months.value[cursorIndex.value] || '')
const visibleEvents = computed(() => {
  if (!months.value.length) return eventRows.value
  const cursor = cursorMonth.value
  return eventRows.value.filter((event) => {
    const value = event.occurredAt || ''
    return value.length < 7 || value.slice(0, 7) <= cursor
  })
})
const visibleEventsOnMap = computed(() =>
  visibleEvents.value.filter((event) => event.region && coordMap.value.has(event.region)),
)

/** 市级风险聚合：把区域坐标表里的城市名映射到河北 11 个市，用于分级设色 */
const cityInfo = computed<Record<string, MapCityInfo>>(() => {
  const buckets = new Map<
    string,
    { events: number; major: number; index: number; level: string; regions: number }
  >()
  for (const region of regions.value) {
    const city = coordMap.value.get(region.region)?.cityName
    if (!city) continue
    const bucket = buckets.get(city) || {
      events: 0,
      major: 0,
      index: 0,
      level: '低风险',
      regions: 0,
    }
    bucket.events += region.eventCount
    bucket.major += region.majorCount
    bucket.index = Math.max(bucket.index, region.riskIndex)
    bucket.regions += 1
    if (riskRank(region.riskLevel) > riskRank(bucket.level)) {
      bucket.level = region.riskLevel
    }
    buckets.set(city, bucket)
  }
  const result: Record<string, MapCityInfo> = {}
  for (const [city, bucket] of buckets) {
    result[city] = {
      sub: `${bucket.regions} 个区域 · ${bucket.events} 起事件 · 较大及以上 ${bucket.major}`,
      meta: `${bucket.level} · 风险指数 ${bucket.index}`,
      level: riskKey(bucket.level),
    }
  }
  return result
})

const activeCity = computed(() => coordMap.value.get(selectedRegion.value)?.cityName || '')
const activeMarkerId = computed(() => (selectedRegion.value ? `bubble-${selectedRegion.value}` : ''))

const isReplayingPartial = computed(
  () => months.value.length > 1 && cursorIndex.value < months.value.length - 1,
)

const activeRegionCounts = computed(() => {
  const counts = new Map<string, number>()
  for (const event of visibleEvents.value) {
    if (!event.region) continue
    counts.set(event.region, (counts.get(event.region) || 0) + 1)
  }
  return counts
})

const heatPoints = computed<MapHeatPoint[]>(() => {
  // 优先使用事件真实经纬度，无经纬度事件聚合回区域中心点；随时间轴回放动态联动
  const points: MapHeatPoint[] = []
  const fallbackCounts = new Map<string, number>()
  for (const event of visibleEvents.value) {
    const lng = Number((event as { longitude?: number | null }).longitude)
    const lat = Number((event as { latitude?: number | null }).latitude)
    if (Number.isFinite(lng) && Number.isFinite(lat) && lng !== 0 && lat !== 0) {
      points.push({ lng, lat, value: isMajor(event.level) ? 3 : 1 })
    } else if (event.region && coordMap.value.has(event.region)) {
      fallbackCounts.set(event.region, (fallbackCounts.get(event.region) || 0) + 1)
    }
  }
  for (const [regionName, count] of fallbackCounts) {
    const center = coordMap.value.get(regionName)!
    points.push({ lng: Number(center.lng), lat: Number(center.lat), value: count })
  }
  if (!points.length && !isReplayingPartial.value) {
    return mappedRegions.value.map((region) => {
      const point = coordMap.value.get(region.region)!
      return {
        lng: Number(point.lng),
        lat: Number(point.lat),
        value: region.eventCount,
        level: riskKey(region.riskLevel),
      }
    })
  }
  return points
})

const markers = computed<BaseMapMarker[]>(() => {
  const result: BaseMapMarker[] = []
  if (layers.bubbles) {
    for (const region of regions.value) {
      const point = coordMap.value.get(region.region)
      if (!point) continue
      const displayCount = isReplayingPartial.value
        ? activeRegionCounts.value.get(region.region) || 0
        : region.eventCount
      if (isReplayingPartial.value && displayCount === 0) continue
      result.push({
        id: `bubble-${region.region}`,
        lng: Number(point.lng),
        lat: Number(point.lat),
        shape: 'bubble',
        color: riskColor(region.riskLevel),
        size: Math.min(44, 28 + Math.round(displayCount * 1.5)),
        label: String(displayCount),
        tooltipHtml:
          `<div class="bm-tip__title">${escapeHtml(region.region)} · ${displayCount} 起</div>` +
          `<div class="bm-tip__sub">${escapeHtml(point.cityName || '')}${point.road ? ` · ${escapeHtml(point.road)}` : ''}</div>` +
          `<div class="bm-tip__meta"><i class="atlas-dot atlas-dot--${riskKey(region.riskLevel)}"></i>${escapeHtml(region.riskLevel)} · 风险指数 ${region.riskIndex}</div>`,
        data: region.region,
      })
    }
  }
  if (layers.events) {
    const offsets = new Map<string, number>()
    for (const event of visibleEvents.value) {
      const rawLng = Number((event as { longitude?: number | null }).longitude)
      const rawLat = Number((event as { latitude?: number | null }).latitude)
      const hasExact = Number.isFinite(rawLng) && Number.isFinite(rawLat) && rawLng !== 0 && rawLat !== 0
      let lng = rawLng
      let lat = rawLat
      if (!hasExact) {
        const point = event.region ? coordMap.value.get(event.region) : undefined
        if (!point) continue
        const index = offsets.get(point.regionName) || 0
        offsets.set(point.regionName, index + 1)
        const angle = (index * 137.5 * Math.PI) / 180
        const radius = 0.042 + (index % 3) * 0.02
        lng = Number(point.lng) + Math.cos(angle) * radius
        lat = Number(point.lat) + Math.sin(angle) * radius
      }
      result.push({
        id: `event-${event.eventId}`,
        lng,
        lat,
        shape: 'dot',
        color: levelColor(event.level),
        size: 12,
        pulse: isMajor(event.level),
        label: event.title,
        sub: `${event.eventNo} · ${formatDateTime(event.occurredAt)}`,
        meta: `${event.level || '待确认'} · ${event.category}`,
        data: event,
      })
    }
  }
  return result
})

const selectedRisk = computed(
  () => regions.value.find((item) => item.region === selectedRegion.value) || null,
)
const showEmpty = computed(
  () => !loading.value && regions.value.length === 0 && eventRows.value.length === 0,
)
const showNoCoord = computed(
  () => !loading.value && regions.value.length > 0 && mappedRegions.value.length === 0,
)

const legendRisk = [
  { label: '高', cls: 'high' },
  { label: '中', cls: 'mid' },
  { label: '低', cls: 'low' },
]
const legendLevels = [
  { label: 'Ⅰ', color: '#dc2626' },
  { label: 'Ⅱ', color: '#ea580c' },
  { label: 'Ⅲ', color: '#1668e3' },
  { label: 'Ⅳ', color: '#64748b' },
]

onMounted(() => void load())

onBeforeUnmount(stopPlay)

async function load() {
  stopPlay()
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
    cursorIndex.value = Math.max(0, months.value.length - 1)
    if (riskRows.length) {
      const firstMapped = riskRows.find((item) => coordMap.value.has(item.region))
      selectRegion((firstMapped || riskRows[0]).region, false)
    } else {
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

function clearRegionDetail() {
  selectedRegion.value = ''
  regionSummary.value = null
  regionEvents.value = []
}

function riskRank(level: string) {
  if (level === '高风险') return 3
  if (level === '中风险') return 2
  return 1
}

function riskKey(level: string): 'high' | 'mid' | 'low' {
  if (level === '高风险') return 'high'
  if (level === '中风险') return 'mid'
  return 'low'
}

function riskColor(level: string) {
  if (level === '高风险') return '#dc5a52'
  if (level === '中风险') return '#d98b2b'
  return '#2f9e7a'
}

function isMajor(level: string | null) {
  return level === 'Ⅰ级' || level === 'Ⅱ级' || level === 'Ⅲ级'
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
    mapRef.value?.flyTo(Number(point.lng), Number(point.lat), 9.2)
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

function onCitySelect(city: string) {
  const inCity = regions.value
    .filter((item) => coordMap.value.get(item.region)?.cityName === city)
    .sort((left, right) => right.riskIndex - left.riskIndex)
  if (inCity.length) {
    void selectRegion(inCity[0].region, false)
  }
  mapRef.value?.focusCity(city)
}

function onMarkerSelect(marker: BaseMapMarker) {
  if (typeof marker.data === 'string') {
    void selectRegion(marker.data, true)
    return
  }
  selectedEvent.value = marker.data as EventStatRow
}

function resetView() {
  stopPlay()
  filter.value = defaultStatFilter()
  selectedRegion.value = ''
  void load()
  mapRef.value?.resetView()
}

function togglePlay() {
  if (playing.value) {
    stopPlay()
    return
  }
  if (months.value.length < 2) return
  if (cursorIndex.value >= months.value.length - 1) cursorIndex.value = 0
  playing.value = true
  playTimer = window.setInterval(() => {
    if (cursorIndex.value >= months.value.length - 1) {
      stopPlay()
      return
    }
    cursorIndex.value += 1
  }, 950)
}

function stopPlay() {
  playing.value = false
  if (playTimer) {
    window.clearInterval(playTimer)
    playTimer = undefined
  }
}

function onSliderChange(value: number | number[]) {
  stopPlay()
  cursorIndex.value = Array.isArray(value) ? value[0] : value
}

function toggleLayer(key: keyof typeof layers) {
  layers[key] = !layers[key]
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
  exportCsvFile(header, rows, `事件点位数据-${formatDate(new Date())}.csv`)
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

/** 地图选点回填：保留 6 位小数，与手动输入口径一致 */
function onRegionCoordPicked(coords: { lng: number | null; lat: number | null }) {
  regionForm.value.lng = coords.lng
  regionForm.value.lat = coords.lat
}

function clearRegionCoord() {
  regionForm.value.lng = null
  regionForm.value.lat = null
}

async function saveRegion() {
  if (!regionForm.value.regionName.trim()) {
    ElMessage.warning('请填写区域名称')
    return
  }
  const coordinate = validateWarehouseCoordPair(regionForm.value.lng, regionForm.value.lat)
  if (!coordinate.ok) {
    ElMessage.warning(coordinate.message)
    return
  }
  if (coordinate.longitude === null || coordinate.latitude === null) {
    ElMessage.warning('请填写经度与纬度，或使用地图选点')
    return
  }
  // 城市清空时显式提交 null，交由后端可空更新真正清空
  const payload = {
    ...regionForm.value,
    cityName: regionForm.value.cityName || null,
    lng: coordinate.longitude,
    lat: coordinate.latitude,
  }
  try {
    if (editingRegion.value) {
      await editVisualRegion(editingRegion.value.regionId, payload)
      ElMessage.success('区域坐标已更新')
    } else {
      await addVisualRegion(payload)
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
  <section class="visual-page atlas-page app-page--fixed">
    <div class="atlas-stage">
      <MapCanvas
        ref="mapRef"
        theme="light"
        :markers="markers"
        :city-info="layers.risk ? cityInfo : {}"
        :active-city="activeCity"
        :active-marker-id="activeMarkerId"
        :heat-points="heatPoints"
        :show-heat="layers.heat"
        :fit-padding="[78, 366, 92, 208]"
        height="100%"
        fit-on-render
        @select="onMarkerSelect"
        @select-city="onCitySelect"
      >
        <template #overlay>
          <div class="atlas-topbar">
            <div class="atlas-title">
              <b>一张图</b>
              <span
                :title="eventTotal > eventRows.length ? `仅展示最近 200 起，共 ${eventTotal} 起` : ''"
              >
                {{ mappedRegions.length }} 个区域 · 已定位 {{ visibleEventsOnMap.length }} 起 / 共
                {{ visibleEvents.length }} 起事件
                <template v-if="eventTotal > eventRows.length">（总计 {{ eventTotal }} 起）</template>
              </span>
            </div>
            <div class="atlas-filters">
              <StatFilterBar
                ref="filterBarRef"
                v-model="filter"
                :loading="loading"
                @search="load"
                @reset="resetView"
              />
            </div>
            <div class="atlas-actions">
              <el-button :icon="Refresh" :loading="loading" circle title="刷新" aria-label="刷新" @click="load" />
              <el-button v-if="canExport" @click="exportPoints">导出</el-button>
              <el-button v-if="canEditRegion" type="primary" @click="openRegionDialog">维护坐标</el-button>
            </div>
          </div>
          <ReadOnlyAlert v-if="authStore.readOnly" class="atlas-readonly" />
          <div class="atlas-left">
              <div class="atlas-layers">
                <button
                  type="button"
                  class="atlas-layers__head"
                  :aria-expanded="layersOpen"
                  @click="layersOpen = !layersOpen"
                >
                  <span>图层</span>
                  <small>{{ cityCount }} 市 · {{ visibleEventsOnMap.length }} 事件</small>
                  <el-icon class="atlas-layers__caret" aria-hidden="true">
                    <ArrowUp v-if="layersOpen" />
                    <ArrowDown v-else />
                  </el-icon>
                </button>
                <template v-if="layersOpen">
                  <button
                    type="button"
                    class="layer-row"
                    :class="{ 'is-on': layers.risk }"
                    @click="toggleLayer('risk')"
                  >
                    <span class="layer-check"><el-icon v-if="layers.risk"><Check /></el-icon></span>
                    <i class="layer-swatch layer-swatch--risk" />
                    <span class="layer-name">区域风险</span>
                    <em>{{ cityCount }}</em>
                  </button>
                  <button
                    type="button"
                    class="layer-row"
                    :class="{ 'is-on': layers.bubbles }"
                    @click="toggleLayer('bubbles')"
                  >
                    <span class="layer-check"><el-icon v-if="layers.bubbles"><Check /></el-icon></span>
                    <i class="layer-swatch layer-swatch--bubble" />
                    <span class="layer-name">区域事件数</span>
                    <em>{{ mappedRegions.length }}</em>
                  </button>
                  <button
                    type="button"
                    class="layer-row"
                    :class="{ 'is-on': layers.events }"
                    @click="toggleLayer('events')"
                  >
                    <span class="layer-check"><el-icon v-if="layers.events"><Check /></el-icon></span>
                    <i class="layer-swatch layer-swatch--event" />
                    <span class="layer-name">事件点位</span>
                    <em>{{ visibleEventsOnMap.length }}</em>
                  </button>
                  <button
                    type="button"
                    class="layer-row"
                    :class="{ 'is-on': layers.heat }"
                    @click="toggleLayer('heat')"
                  >
                    <span class="layer-check"><el-icon v-if="layers.heat"><Check /></el-icon></span>
                    <i class="layer-swatch layer-swatch--heat" />
                    <span class="layer-name">风险热力</span>
                    <em>{{ mappedRegions.length }}</em>
                  </button>
                </template>
              </div>

              <div class="atlas-legend">
                <div class="legend-row">
                  <span class="legend-title">区域风险</span>
                  <span v-for="item in legendRisk" :key="item.cls" class="legend-item">
                    <i class="legend-swatch" :class="`legend-swatch--${item.cls}`" />{{ item.label }}
                  </span>
                </div>
                <div class="legend-row">
                  <span class="legend-title">事件级别</span>
                  <span v-for="item in legendLevels" :key="item.label" class="legend-item">
                    <i class="legend-dot" :style="{ background: item.color }" />{{ item.label }}
                  </span>
                </div>
                <div class="legend-row">
                  <span class="legend-title">热力密度</span>
                  <span class="legend-heat-wrap">
                    <span>低</span>
                    <i class="legend-heat-bar" />
                    <span>高</span>
                  </span>
                </div>
                <div class="legend-foot">按事件所属区域汇聚展示</div>
              </div>
            </div>

            <div v-if="months.length > 1" class="atlas-timeline">
              <el-button
                type="primary"
                circle
                size="small"
                class="timeline-play"
                :icon="playing ? VideoPause : VideoPlay"
                :title="playing ? '暂停回放' : '按发生时间回放'"
                :aria-label="playing ? '暂停回放' : '按发生时间回放'"
                @click="togglePlay"
              />
              <div class="timeline-main">
                <div class="timeline-head">
                  <span>事件回放</span>
                  <b>{{ cursorMonth }}</b>
                </div>
                <el-slider
                  :model-value="cursorIndex"
                  :min="0"
                  :max="Math.max(0, months.length - 1)"
                  :step="1"
                  :show-tooltip="false"
                  class="timeline-range"
                  aria-label="事件回放时间"
                  @update:model-value="onSliderChange"
                />
              </div>
            </div>

            <div v-if="showEmpty || showNoCoord" class="atlas-empty">
              <div class="atlas-empty__card">
                <span class="atlas-empty__icon" aria-hidden="true"><el-icon :size="22"><MapLocation /></el-icon></span>
                <b>{{ showEmpty ? '当前筛选条件下暂无事件' : '区域尚未维护地图坐标' }}</b>
                <p>
                  {{
                    showEmpty
                      ? '调整时间范围或事件类别后再看看，也可以直接重置筛选。'
                      : '在“区域坐标维护”里为区域补充城市与经纬度，就能在地图上看到风险分布。'
                  }}
                </p>
                <div class="atlas-empty__actions">
                  <el-button v-if="showEmpty" size="small" @click="resetView">重置筛选</el-button>
                  <el-button
                    v-if="canEditRegion && showNoCoord"
                    size="small"
                    type="primary"
                    @click="openRegionDialog"
                  >
                    维护区域坐标
                  </el-button>
                </div>
              </div>
            </div>
          </template>
        </MapCanvas>

        <aside class="atlas-side">
        <section class="side-card">
          <div class="section-head">
            <span>区域风险排行</span>
            <span class="section-hint">点击定位</span>
          </div>
          <AppSkeleton v-if="loading && !regions.length" variant="list" :rows="5" />
          <ul v-else-if="regions.length" class="risk-list">
            <li
              v-for="(item, index) in regions"
              :key="item.region"
              :class="{
                'is-active': item.region === selectedRegion,
                'is-unmapped': !coordMap.has(item.region),
              }"
              @click="selectRegion(item.region, coordMap.has(item.region))"
            >
              <span class="risk-rank" :class="{ 'is-top': index < 3 }">{{ index + 1 }}</span>
              <div class="risk-main">
                <div class="risk-line">
                  <span class="risk-name">{{ item.region }}</span>
                  <AppStatusTag :status="item.riskLevel" :type="riskTone(item.riskLevel)" />
                </div>
                <div class="risk-bar">
                  <i
                    :style="{
                      width: `${Math.max(6, Math.min(100, item.riskIndex))}%`,
                      background: riskColor(item.riskLevel),
                    }"
                  />
                </div>
                <div class="risk-meta">
                  {{ item.eventCount }} 起 · 较大及以上 {{ item.majorCount }} · 指数
                  {{ item.riskIndex }}
                  <template v-if="!coordMap.has(item.region)"> · 无坐标</template>
                </div>
              </div>
            </li>
          </ul>
          <AppEmptyState v-else description="当前条件下没有区域数据" />
        </section>

        <section class="side-card side-card--detail">
          <div class="section-head">
            <span>区域明细</span>
            <span class="section-hint">{{ selectedRegion || '未选择区域' }}</span>
          </div>
          <div v-loading="detailLoading && !!regionSummary" class="detail-body">
            <AppSkeleton v-if="detailLoading && !regionSummary" variant="list" :rows="3" />
            <template v-else-if="regionSummary">
              <div class="detail-grid">
                <div>
                  <b>{{ regionSummary.eventCount }}</b>
                  <span>事件数</span>
                </div>
                <div>
                  <b>{{ regionSummary.majorCount }}</b>
                  <span>较大及以上</span>
                </div>
                <div>
                  <b>{{ selectedRisk?.riskIndex ?? '—' }}</b>
                  <span>风险指数</span>
                </div>
                <div>
                  <b>{{ formatMinutes(regionSummary.avgReportMinutes) }}</b>
                  <span>平均上报</span>
                </div>
              </div>
              <dl class="detail-lines">
                <div>
                  <dt>风险等级</dt>
                  <dd>
                    <AppStatusTag
                      v-if="selectedRisk"
                      :status="selectedRisk.riskLevel"
                      :type="riskTone(selectedRisk.riskLevel)"
                    />
                    <template v-else>—</template>
                  </dd>
                </div>
                <div>
                  <dt>直接损失</dt>
                  <dd>{{ formatMoney(regionSummary.directLoss) }}</dd>
                </div>
                <div>
                  <dt>首要类别</dt>
                  <dd>{{ selectedRisk?.topCategory || '—' }}</dd>
                </div>
              </dl>
              <ul v-if="regionEvents.length" class="event-mini">
                <li
                  v-for="row in regionEvents"
                  :key="row.eventId"
                  @click="selectedEvent = row"
                >
                  <AppStatusTag :status="row.level || '待确认'" :type="levelTone(row.level)" />
                  <span class="event-mini__title">{{ row.title }}</span>
                </li>
              </ul>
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
            </template>
            <AppEmptyState v-else description="点击地图气泡或右侧排行查看区域明细" />
          </div>
        </section>
      </aside>
    </div>

    <EventListDrawer v-model="eventDrawerVisible" :query="drawerQuery" />

    <el-dialog
      :model-value="Boolean(selectedEvent)"
      title="事件详情"
      width="600px"
      @update:model-value="selectedEvent = null"
    >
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
        <template #empty>
          <AppEmptyState compact description="暂无区域坐标" />
        </template>
        <el-table-column prop="regionName" label="区域名称" width="120" />
        <el-table-column prop="cityName" label="城市" width="110" />
        <el-table-column prop="road" label="路段" min-width="120" />
        <el-table-column prop="lng" label="经度" width="100" align="right" />
        <el-table-column prop="lat" label="纬度" width="100" align="right" />
        <el-table-column label="所属" width="90">
          <template #default="{ row }">{{ row.orgId === 0 ? '全省' : '本机构' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="120" fixed="right" align="center">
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

    <el-dialog
      v-model="regionFormVisible"
      :title="editingRegion ? '编辑区域坐标' : '新增区域坐标'"
      width="480px"
    >
      <el-form :model="regionForm" label-position="top">
        <el-form-item label="区域名称" required>
          <el-input v-model="regionForm.regionName" maxlength="50" placeholder="与事件上的区域字段一致" />
        </el-form-item>
        <el-form-item label="所在城市">
          <el-select
            v-model="regionForm.cityName"
            filterable
            clearable
            placeholder="选择河北地市"
            style="width: 100%"
          >
            <el-option v-for="city in HEBEI_CITIES" :key="city" :label="city" :value="city" />
          </el-select>
        </el-form-item>
        <el-form-item label="所在路段">
          <el-input v-model="regionForm.road" maxlength="100" />
        </el-form-item>
        <div class="coord-grid">
          <el-form-item label="经度">
            <el-input-number
              v-model="regionForm.lng"
              :precision="6"
              :min="-180"
              :max="180"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="纬度">
            <el-input-number
              v-model="regionForm.lat"
              :precision="6"
              :min="-90"
              :max="90"
              style="width: 100%"
            />
          </el-form-item>
        </div>
        <div class="coord-actions">
          <el-button size="small" :icon="MapLocation" @click="regionCoordPickerVisible = true"
            >地图选点</el-button
          >
          <el-button size="small" @click="clearRegionCoord">清空坐标</el-button>
        </div>
        <el-form-item label="排序">
          <el-input-number v-model="regionForm.sortOrder" :min="0" :max="999" style="width: 100%" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="regionFormVisible = false">取消</el-button>
        <el-button type="primary" @click="saveRegion">保存</el-button>
      </template>
    </el-dialog>

    <WarehouseCoordPicker
      v-model="regionCoordPickerVisible"
      title="区域坐标选点"
      :lng="regionForm.lng"
      :lat="regionForm.lat"
      :subject-name="regionForm.regionName"
      @confirm="onRegionCoordPicked"
    />
  </section>
</template>

<style scoped>
.visual-page.atlas-page {
  margin: -12px -16px;
  height: calc(100% + 24px);
  gap: 0;
}

.coord-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.coord-actions {
  display: flex;
  gap: 8px;
  margin: -8px 0 14px;
}

.atlas-stage {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  background: #eef2f7;
}

.atlas-stage :deep(.map-canvas) {
  height: 100%;
  border-radius: 0;
}

.atlas-stage :deep(.map-canvas__controls) {
  top: 76px;
  right: 372px;
}

.atlas-stage :deep(.amap3d-control-scale) {
  right: 368px !important;
  bottom: 14px !important;
  left: auto !important;
}

.atlas-topbar {
  position: absolute;
  z-index: 515;
  top: 12px;
  right: 12px;
  left: 12px;
  display: flex;
  min-height: 48px;
  align-items: center;
  gap: 12px;
  padding: 6px 10px 6px 14px;
  border: 1px solid rgb(229 234 242 / 90%);
  border-radius: 12px;
  background: rgb(255 255 255 / 92%);
  box-shadow: 0 16px 40px -26px rgb(15 23 42 / 48%);
  backdrop-filter: blur(12px);
}

.atlas-title {
  display: flex;
  flex: none;
  flex-direction: column;
  gap: 1px;
  padding-right: 4px;
}

.atlas-title b {
  color: var(--ink);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.25;
}

.atlas-title span {
  color: var(--ink-4);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.atlas-filters {
  display: flex;
  min-width: 0;
  flex: 1;
  justify-content: center;
}

.atlas-filters :deep(.app-filter-bar) {
  flex-wrap: wrap;
  gap: 6px;
}

.atlas-filters :deep(.el-select) {
  width: 118px !important;
}

.atlas-filters :deep(.el-select__wrapper) {
  min-height: 30px;
  border-radius: 7px;
  background: var(--thead);
  box-shadow: 0 0 0 1px #e7ecf3 inset;
}

.atlas-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 7px;
}

.atlas-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.atlas-readonly {
  position: absolute;
  z-index: 516;
  top: 72px;
  left: calc(50% - 179px);
  width: auto;
  transform: translateX(-50%);
  pointer-events: none;
}

.atlas-left {
  position: absolute;
  z-index: 512;
  top: 76px;
  left: 14px;
  display: flex;
  width: 190px;
  flex-direction: column;
  gap: 10px;
}

.atlas-layers {
  width: 100%;
  padding: 8px 10px 10px;
  border: 1px solid rgb(229 234 242 / 90%);
  border-radius: 10px;
  background: rgb(255 255 255 / 90%);
  box-shadow: 0 12px 30px -18px rgb(15 23 42 / 40%);
  backdrop-filter: blur(8px);
}

.atlas-layers__head {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: 5px;
  padding: 2px 2px 4px;
  border: 0;
  background: transparent;
  cursor: pointer;
  text-align: left;
}

.atlas-layers__head span {
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 600;
}

.atlas-layers__head small {
  margin-left: auto;
  color: var(--ink-4);
  font-size: 10.5px;
  white-space: nowrap;
}

.atlas-layers__caret {
  flex: none;
  color: var(--ink-4);
  font-size: 11px;
}

.layer-row {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 7px;
  height: 30px;
  padding: 0 4px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--ink-3);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.layer-row:hover {
  background: #f4f8fd;
}

.layer-row.is-on {
  color: var(--ink);
}

.layer-check {
  display: grid;
  width: 15px;
  height: 15px;
  flex: none;
  place-items: center;
  border: 1px solid #c8d4e3;
  border-radius: 4px;
  background: #fff;
  color: #fff;
  font-size: 11px;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease;
}

.layer-row.is-on .layer-check {
  border-color: var(--primary);
  background: var(--primary);
}

.layer-swatch {
  width: 10px;
  height: 10px;
  flex: none;
  border-radius: 3px;
}

.layer-swatch--risk {
  background: linear-gradient(135deg, #f9dfda 0%, #fbefdb 50%, #e4f1eb 100%);
  box-shadow: inset 0 0 0 1px rgb(120 140 165 / 28%);
}

.layer-swatch--bubble {
  border: 2px solid #dc5a52;
  border-radius: 50%;
  background: #fff;
}

.layer-swatch--event {
  border-radius: 50%;
  background: var(--primary);
  box-shadow: 0 0 0 2px rgb(37 99 235 / 18%);
}

.layer-swatch--heat {
  border-radius: 50%;
  background: radial-gradient(circle, #e5484d 0%, rgb(245 158 11 / 70%) 55%, transparent 78%);
}

.layer-name {
  flex: 1;
  white-space: nowrap;
}

.layer-row em {
  color: var(--ink-4);
  font-size: 11px;
  font-style: normal;
  font-variant-numeric: tabular-nums;
}

.atlas-legend {
  display: flex;
  width: 100%;
  box-sizing: border-box;
  flex-direction: column;
  gap: 6px;
  padding: 9px 10px;
  border: 1px solid rgb(229 234 242 / 90%);
  border-radius: 10px;
  background: rgb(255 255 255 / 90%);
  box-shadow: 0 12px 30px -18px rgb(15 23 42 / 40%);
  backdrop-filter: blur(8px);
}

.legend-row {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--ink-3);
  font-size: 11px;
  white-space: nowrap;
}

.legend-title {
  width: 48px;
  color: var(--ink);
  font-size: 11px;
  font-weight: 600;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

.legend-swatch {
  width: 10px;
  height: 10px;
  border-radius: 3px;
}

.legend-swatch--high {
  background: #f9dfda;
  box-shadow: inset 0 0 0 1px #dfa39a;
}

.legend-swatch--mid {
  background: #fbefdb;
  box-shadow: inset 0 0 0 1px #e0c28d;
}

.legend-swatch--low {
  background: #e4f1eb;
  box-shadow: inset 0 0 0 1px #a3cbb8;
}

.legend-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
}

.legend-foot {
  padding-top: 5px;
  border-top: 1px solid rgb(229 234 242 / 80%);
  color: var(--ink-4);
  font-size: 10px;
  letter-spacing: 0.2px;
}

.legend-heat-wrap {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 10px;
  color: var(--ink-3);
}

.legend-heat-bar {
  display: inline-block;
  width: 84px;
  height: 8px;
  border-radius: 4px;
  background: linear-gradient(90deg, #22c55e 0%, #eab308 40%, #f97316 70%, #dc2626 100%);
}

.atlas-timeline {
  position: absolute;
  z-index: 512;
  bottom: 14px;
  left: calc(50% - 179px);
  display: flex;
  width: min(310px, calc(100% - 460px));
  align-items: center;
  gap: 10px;
  padding: 8px 12px 8px 9px;
  border: 1px solid rgb(229 234 242 / 90%);
  border-radius: 12px;
  background: rgb(255 255 255 / 92%);
  box-shadow: 0 12px 30px -18px rgb(15 23 42 / 40%);
  transform: translateX(-50%);
  backdrop-filter: blur(8px);
}

.timeline-play {
  flex: none;
}

.timeline-main {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 3px;
}

.timeline-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  color: var(--ink-3);
  font-size: 11px;
}

.timeline-head b {
  color: var(--ink);
  font-family: var(--num-font);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}

.timeline-range {
  width: 100%;
  --el-slider-height: 4px;
  --el-slider-button-size: 12px;
}

.atlas-empty {
  position: absolute;
  z-index: 508;
  top: 0;
  bottom: 0;
  left: 0;
  right: 372px;
  display: grid;
  place-items: center;
  padding: 24px;
  pointer-events: none;
}

.atlas-empty__card {
  display: flex;
  width: min(340px, 100%);
  flex-direction: column;
  align-items: center;
  padding: 22px 24px 18px;
  border: 1px solid rgb(229 234 242 / 92%);
  border-radius: 14px;
  background: rgb(255 255 255 / 92%);
  box-shadow: 0 22px 48px -26px rgb(15 23 42 / 45%);
  text-align: center;
  pointer-events: auto;
  backdrop-filter: blur(10px);
}

.atlas-empty__icon {
  display: grid;
  width: 44px;
  height: 44px;
  margin-bottom: 10px;
  place-items: center;
  border-radius: 12px;
  background: var(--primary-soft);
  color: var(--primary);
}

.atlas-empty__card b {
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
}

.atlas-empty__card p {
  margin: 6px 0 14px;
  color: var(--ink-3);
  font-size: 12px;
  line-height: 1.65;
}

.atlas-empty__actions {
  display: flex;
  gap: 8px;
}

.atlas-side {
  position: absolute;
  z-index: 514;
  top: 76px;
  right: 14px;
  bottom: 14px;
  display: flex;
  width: 344px;
  flex-direction: column;
  gap: 10px;
  overflow: hidden;
}

.side-card {
  flex: 0 1 auto;
  min-height: 0;
  max-height: 50%;
  padding: 10px 12px;
  overflow-y: auto;
  border: 1px solid rgb(229 235 243 / 90%);
  border-radius: 12px;
  background: rgb(255 255 255 / 93%);
  box-shadow: 0 18px 44px -26px rgb(15 23 42 / 45%);
  backdrop-filter: blur(10px);
}

.side-card--detail {
  flex: 1 1 auto;
  max-height: none;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
}

.section-hint {
  color: var(--ink-4);
  font-size: 11.5px;
  font-weight: 400;
}

.risk-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.risk-list li {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 6px 8px;
  border-radius: 8px;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.risk-list li:hover {
  background: #f5f8fc;
}

.risk-list li.is-active {
  background: var(--primary-soft);
}

.risk-list li.is-unmapped {
  opacity: 0.72;
}

.risk-rank {
  display: grid;
  width: 20px;
  height: 20px;
  flex: none;
  margin-top: 1px;
  place-items: center;
  border-radius: 6px;
  background: var(--thead);
  color: var(--ink-3);
  font-family: var(--num-font);
  font-size: 11px;
  font-weight: 700;
}

.risk-rank.is-top {
  background: #fff1e6;
  color: #c2410c;
}

.risk-list li.is-active .risk-rank {
  background: var(--primary);
  color: #fff;
}

.risk-main {
  min-width: 0;
  flex: 1;
}

.risk-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.risk-name {
  color: var(--ink);
  font-size: 13px;
  font-weight: 500;
}

.risk-bar {
  height: 4px;
  margin: 4px 0 3px;
  overflow: hidden;
  border-radius: 999px;
  background: #edf1f6;
}

.risk-bar i {
  display: block;
  height: 100%;
  border-radius: 999px;
  opacity: 0.75;
  transition: width 0.3s ease;
}

.risk-meta {
  color: var(--ink-4);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.detail-body {
  min-height: 100px;
}

.detail-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.detail-grid > div {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--thead);
}

.detail-grid b {
  color: var(--ink);
  font-family: var(--num-font);
  font-size: 17px;
  font-weight: 700;
  line-height: 1.25;
  font-variant-numeric: tabular-nums;
}

.detail-grid span {
  color: var(--ink-4);
  font-size: 11px;
}

.detail-lines {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin: 9px 0 0;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--surface-subtle);
}

.detail-lines > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.detail-lines dt {
  color: var(--ink-4);
  font-size: 11.5px;
}

.detail-lines dd {
  margin: 0;
  color: var(--ink);
  font-size: 12px;
  font-weight: 500;
  text-align: right;
}

.event-mini {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 10px 0 0;
  padding: 0;
  list-style: none;
}

.event-mini li {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 6px;
  border-radius: 6px;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.event-mini li:hover {
  background: #f5f8fc;
}

.event-mini__title {
  overflow: hidden;
  color: var(--ink-2);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.side-more {
  margin-top: 4px;
  text-align: right;
}

.side-empty {
  display: flex;
  min-height: 64px;
  align-items: center;
  justify-content: center;
  padding: 10px;
  border: 1px dashed var(--line);
  border-radius: 8px;
  background: var(--surface-subtle);
  color: var(--ink-4);
  font-size: 12px;
  text-align: center;
}

.dialog-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.muted {
  color: var(--text-muted);
  font-size: 12px;
}

@media (max-width: 1500px) {
  .atlas-title span {
    display: none;
  }
}

@media (max-width: 1280px) {
  .atlas-actions :deep(.el-button:not(.el-button--primary):not(.is-circle)) {
    display: none;
  }
}

@media (max-width: 1100px) {
  .visual-page.atlas-page {
    margin: 0;
    height: auto;
    overflow: visible;
  }

  .atlas-stage {
    display: flex;
    overflow: visible;
    flex-direction: column;
  }

  .atlas-stage :deep(.map-canvas) {
    height: 560px;
    flex: none;
  }

  .atlas-topbar {
    position: static;
    margin: 10px;
    flex-wrap: wrap;
  }

  .atlas-left {
    top: 76px;
  }

  .atlas-side {
    position: static;
    width: auto;
    margin: 12px;
    overflow: visible;
  }

  .atlas-timeline {
    left: 50%;
    width: min(310px, calc(100% - 40px));
  }

  .atlas-empty {
    right: 0;
  }
}
</style>
