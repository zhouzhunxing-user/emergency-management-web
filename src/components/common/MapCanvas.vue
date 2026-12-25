<script setup lang="ts">
/* eslint-disable @typescript-eslint/no-explicit-any */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Aim, FullScreen, Minus, Plus } from '@element-plus/icons-vue'
import type { BaseMapMarker } from '@/types/visualization'

export interface MapCityInfo {
  sub?: string
  meta?: string
  level?: 'high' | 'mid' | 'low' | 'none'
}

export interface MapHeatPoint {
  lng: number
  lat: number
  value: number
  level?: string
}

const props = withDefaults(
  defineProps<{
    markers?: BaseMapMarker[]
    theme?: 'light' | 'dark'
    height?: string
    showLabels?: boolean
    fitOnRender?: boolean
    cityInfo?: Record<string, MapCityInfo>
    activeCity?: string
    activeMarkerId?: string
    showHeat?: boolean
    heatPoints?: MapHeatPoint[]
    customControls?: boolean
    /** 适配浮层留白：[上, 右, 下, 左] */
    fitPadding?: [number, number, number, number]
    /** 选点模式：十字准星并回调点击坐标 */
    pickCoordinate?: boolean
  }>(),
  {
    markers: () => [],
    theme: 'light',
    height: '520px',
    showLabels: true,
    fitOnRender: false,
    cityInfo: () => ({}),
    activeCity: '',
    activeMarkerId: '',
    showHeat: false,
    heatPoints: () => [],
    customControls: true,
    fitPadding: () => [24, 24, 24, 24],
    pickCoordinate: false,
  },
)

const emit = defineEmits<{
  select: [marker: BaseMapMarker]
  'select-city': [city: string]
  pick: [coords: { lng: number; lat: number }]
}>()

const stage = ref<HTMLDivElement | null>(null)
const container = ref<HTMLDivElement | null>(null)
const error = ref('')
const ready = ref(false)
const fullscreen = ref(false)

let map: any = null
let leaflet: any = null
let provinceBounds: any = null
let resizeObserver: ResizeObserver | null = null
let userInteracted = false
/** 组件卸载守卫：异步加载完成后不再初始化地图，避免对已销毁实例操作 */
let disposed = false
/** 已绑定交互事件的视口元素，卸载时逐一移除监听 */
let viewportEl: HTMLDivElement | null = null
let fitTimer: number | undefined
let fullscreenTimer: number | undefined

let neighborsLayer: any = null
let countyLayer: any = null
let cityLayer: any = null
let provinceHaloLayer: any = null
let provinceLineLayer: any = null
let riverLayer: any = null
let lakeLayer: any = null
let roadCasingLayer: any = null
let roadFillLayer: any = null
let reliefLayer: any = null
let labelLayer: any = null
let markerLayer: any = null
let heatLayer: any = null

const cityLayers = new Map<string, any>()

const PALETTE = {
  light: {
    neighborFill: '#e5ebf3',
    neighborStroke: '#f8fafc',
    neighborLabel: '#a3aebe',
    provinceLine: '#6d8fb8',
    provinceHalo: '#1668e3',
    river: '#a6c7e2',
    lakeFill: '#c7e0f3',
    lakeStroke: '#a6c7e2',
    roadCasing: '#cfdae7',
    roadFill: '#ffffff',
    countyStroke: '#cbd7e5',
    label: '#5f6f85',
    labelActive: '#1668e3',
    reliefOpacity: 0.42,
  },
  dark: {
    neighborFill: '#0e2337',
    neighborStroke: '#16334c',
    neighborLabel: '#3f607c',
    provinceLine: '#4a86b4',
    provinceHalo: '#38bdf8',
    river: '#1e4f72',
    lakeFill: '#17415f',
    lakeStroke: '#1e4f72',
    roadCasing: '#183a54',
    roadFill: '#2a5a7a',
    countyStroke: '#1b3e59',
    label: '#8fb6d4',
    labelActive: '#7fd4ff',
    reliefOpacity: 0.07,
  },
}

const RISK_FILL = {
  light: {
    high: { fill: '#f9dfda', stroke: '#dfa39a' },
    mid: { fill: '#fbefdb', stroke: '#e0c28d' },
    low: { fill: '#e4f1eb', stroke: '#a3cbb8' },
    none: { fill: '#f8fafc', stroke: '#c8d4e3' },
  },
  dark: {
    high: { fill: '#472625', stroke: '#a65951' },
    mid: { fill: '#44351f', stroke: '#9a7a44' },
    low: { fill: '#163a33', stroke: '#3f7c6a' },
    none: { fill: '#0f2a40', stroke: '#28506c' },
  },
}

const NEIGHBOR_LABELS: Array<{ name: string; lng: number; lat: number }> = [
  { name: '内蒙古', lng: 113.9, lat: 42.35 },
  { name: '辽宁', lng: 119.35, lat: 41.95 },
  { name: '山西', lng: 112.9, lat: 38.85 },
  { name: '山东', lng: 118.3, lat: 36.55 },
  { name: '河南', lng: 114.25, lat: 35.85 },
]

/** 周边城市参考点：让河北之外的区域不显得空白 */
const NEIGHBOR_CITIES: Array<{ name: string; lng: number; lat: number; strong?: boolean }> = [
  { name: '北京', lng: 116.4, lat: 39.92, strong: true },
  { name: '天津', lng: 117.2, lat: 39.13, strong: true },
  { name: '太原', lng: 112.55, lat: 37.87 },
  { name: '大同', lng: 113.3, lat: 40.08 },
  { name: '长治', lng: 113.12, lat: 36.2 },
  { name: '晋城', lng: 112.85, lat: 35.5 },
  { name: '济南', lng: 117.0, lat: 36.65, strong: true },
  { name: '德州', lng: 116.36, lat: 37.44 },
  { name: '滨州', lng: 118.02, lat: 37.38 },
  { name: '东营', lng: 118.67, lat: 37.43 },
  { name: '郑州', lng: 113.63, lat: 34.75, strong: true },
  { name: '安阳', lng: 114.35, lat: 36.1 },
  { name: '新乡', lng: 113.93, lat: 35.3 },
  { name: '濮阳', lng: 115.03, lat: 35.76 },
  { name: '呼和浩特', lng: 111.75, lat: 40.84, strong: true },
  { name: '乌兰察布', lng: 113.13, lat: 41.03 },
  { name: '赤峰', lng: 118.89, lat: 42.26 },
  { name: '朝阳', lng: 120.45, lat: 41.57 },
  { name: '锦州', lng: 121.13, lat: 41.1 },
]

/** 个别城市中心与区域气泡重叠时，把市名挪到市内较空的一侧 */
const CITY_LABEL_POINTS: Record<string, [number, number]> = {
  石家庄市: [114.02, 38.24],
}

const HEAT_COLOR: Record<string, string> = {
  high: '#e5484d',
  mid: '#f59e0b',
  low: '#2f9e7a',
  none: '#94a3b8',
}

onMounted(async () => {
  try {
    await loadAssets()
    if (disposed) return
    leaflet = window.L
    const el = container.value
    if (!leaflet || !window.HEBEI_GEO || !el) {
      error.value = '地图资源未加载'
      return
    }
    initMap(el)
    viewportEl = el
    ready.value = true
    restyleAll()
    renderLabels()
    renderMarkers()
    renderHeat()
    el.addEventListener('mousedown', markInteract)
    el.addEventListener('wheel', markInteract, { passive: true })
    el.addEventListener('touchstart', markInteract, { passive: true })
    document.addEventListener('fullscreenchange', onFullscreenChange)
    if (window.ResizeObserver) {
      resizeObserver = new globalThis.ResizeObserver(() => {
        map?.invalidateSize({ animate: false })
        if (!userInteracted) fit()
      })
      resizeObserver.observe(el)
    }
    if (props.fitOnRender) {
      fit()
      fitTimer = window.setTimeout(() => {
        map?.invalidateSize({ animate: false })
        fit()
      }, 60)
    }
  } catch {
    if (!disposed) error.value = '地图资源加载失败'
  }
})

watch(
  () => props.markers,
  () => renderMarkers(),
  { deep: true },
)
watch(
  () => props.cityInfo,
  () => {
    restyleAll()
    // 市名标签的 has-data 避让偏移依赖 cityInfo，异步取数后要重绘标签才会生效
    renderLabels()
    updateCityTooltips()
  },
  { deep: true },
)
watch(
  () => props.activeCity,
  () => {
    restyleAll()
    renderLabels()
  },
)
watch(
  () => props.activeMarkerId,
  () => renderMarkers(),
)
watch(
  () => [props.showHeat, props.heatPoints],
  () => renderHeat(),
  { deep: true },
)

onBeforeUnmount(() => {
  disposed = true
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  if (fitTimer) window.clearTimeout(fitTimer)
  if (fullscreenTimer) window.clearTimeout(fullscreenTimer)
  if (viewportEl) {
    viewportEl.removeEventListener('mousedown', markInteract)
    viewportEl.removeEventListener('wheel', markInteract)
    viewportEl.removeEventListener('touchstart', markInteract)
    viewportEl = null
  }
  resizeObserver?.disconnect()
  resizeObserver = null
  map?.off('click', onMapPick)
  map?.remove()
  map = null
  cityLayers.clear()
})

function palette() {
  return props.theme === 'dark' ? PALETTE.dark : PALETTE.light
}

function markInteract() {
  userInteracted = true
}

function loadAssets() {
  if (!globalThis.document.querySelector('link[data-atlas-map]')) {
    const link = globalThis.document.createElement('link')
    link.rel = 'stylesheet'
    link.href = '/map/leaflet.css'
    link.dataset.atlasMap = '1'
    globalThis.document.head.appendChild(link)
  }
  return Promise.all([
    window.L ? Promise.resolve() : loadScript('/map/leaflet.js'),
    window.HEBEI_GEO ? Promise.resolve() : loadScript('/map/hebei-geo.js'),
    window.HEBEI_CONTEXT ? Promise.resolve() : loadScript('/map/hebei-context.js'),
  ]).then(() => undefined)
}

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const existing = globalThis.document.querySelector<globalThis.HTMLScriptElement>(
      `script[src="${src}"]`,
    )
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true })
      if (src.includes('leaflet') ? window.L : src.includes('context') ? window.HEBEI_CONTEXT : window.HEBEI_GEO) {
        resolve()
      }
      return
    }
    const script = globalThis.document.createElement('script')
    script.src = src
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error(`加载失败：${src}`))
    globalThis.document.head.appendChild(script)
  })
}

function initMap(el: HTMLDivElement) {
  const ctx = window.HEBEI_CONTEXT
  map = leaflet.map(el, {
    center: [39.1, 115.7],
    zoom: 7,
    minZoom: 5.5,
    maxZoom: 12,
    zoomControl: false,
    attributionControl: false,
    zoomSnap: 0.25,
    zoomDelta: 0.5,
    wheelPxPerZoomLevel: 110,
    preferCanvas: false,
    maxBounds: [
      [32.5, 109.5],
      [47.5, 123.5],
    ],
    maxBoundsViscosity: 0.85,
  })

  createPane('atlas-relief', 450, 'atlas-relief-pane')
  createPane('atlas-heat', 460, 'atlas-heat-pane')
  createPane('atlas-label', 590, 'atlas-label-pane')

  if (ctx?.neighbors) {
    neighborsLayer = leaflet
      .geoJSON(ctx.neighbors, {
        interactive: false,
        style: () => neighborStyle(),
      })
      .addTo(map)
  }

  if (ctx?.counties) {
    countyLayer = leaflet
      .geoJSON(ctx.counties, {
        interactive: false,
        style: () => countyStyle(),
      })
      .addTo(map)
  }

  cityLayer = leaflet
    .geoJSON(window.HEBEI_GEO, {
      style: (feature: any) => cityStyleFor(feature?.properties?.name || ''),
      onEachFeature: bindCity,
    })
    .addTo(map)
  cityLayer.eachLayer((layer: any) => {
    const name = layer.feature?.properties?.name
    if (name) cityLayers.set(name, layer)
  })
  provinceBounds = cityLayer.getBounds()

  if (window.HEBEI_GEO.province) {
    provinceHaloLayer = leaflet
      .geoJSON(window.HEBEI_GEO.province, {
        interactive: false,
        style: { fill: false, color: palette().provinceHalo, weight: 8, opacity: 0.08 },
      })
      .addTo(map)
    provinceLineLayer = leaflet
      .geoJSON(window.HEBEI_GEO.province, {
        interactive: false,
        style: { fill: false, color: palette().provinceLine, weight: 1.25, opacity: 0.95 },
      })
      .addTo(map)
  }

  if (ctx?.rivers) {
    riverLayer = leaflet
      .geoJSON(ctx.rivers, {
        interactive: false,
        style: { color: palette().river, weight: 1.1, opacity: 0.85 },
      })
      .addTo(map)
  }
  if (ctx?.lakes) {
    lakeLayer = leaflet
      .geoJSON(ctx.lakes, {
        interactive: false,
        style: {
          color: palette().lakeStroke,
          weight: 0.8,
          fillColor: palette().lakeFill,
          fillOpacity: 0.9,
        },
      })
      .addTo(map)
  }
  if (ctx?.roads) {
    roadCasingLayer = leaflet
      .geoJSON(ctx.roads, {
        interactive: false,
        style: (feature: any) => ({
          color: palette().roadCasing,
          weight: feature?.properties?.kind === 'highway' ? 2.2 : 1.5,
          opacity: 0.55,
        }),
      })
      .addTo(map)
    roadFillLayer = leaflet
      .geoJSON(ctx.roads, {
        interactive: false,
        style: (feature: any) => ({
          color: palette().roadFill,
          weight: feature?.properties?.kind === 'highway' ? 1.2 : 0.8,
          opacity: 0.95,
        }),
      })
      .addTo(map)
  }

  if (ctx?.relief && props.theme === 'light') {
    reliefLayer = leaflet
      .imageOverlay(ctx.relief.image, ctx.relief.bounds, {
        pane: 'atlas-relief',
        interactive: false,
        opacity: palette().reliefOpacity,
        className: 'atlas-relief-img',
      })
      .addTo(map)
  }

  labelLayer = leaflet.layerGroup().addTo(map)
  heatLayer = leaflet.layerGroup().addTo(map)
  markerLayer = leaflet.layerGroup().addTo(map)

  leaflet.control.scale({ position: 'bottomright', metric: true, imperial: false }).addTo(map)

  // 选点模式：点击地图回传坐标，光标由 is-picking 样式统一为十字准星
  map.on('click', onMapPick)
  map.on('zoomend', updateCountyVisibility)
  updateCountyVisibility()
}

/** 地图点击选点回调：经纬度保留 6 位小数 */
function onMapPick(event: any) {
  if (!props.pickCoordinate || !event?.latlng) return
  emit('pick', {
    lng: Number(Number(event.latlng.lng).toFixed(6)),
    lat: Number(Number(event.latlng.lat).toFixed(6)),
  })
}

function createPane(name: string, zIndex: number, className: string) {
  const pane = map.createPane(name)
  pane.style.zIndex = String(zIndex)
  pane.style.pointerEvents = 'none'
  pane.classList.add(className)
}

function updateCountyVisibility() {
  if (!countyLayer || !map) return
  const zoom = map.getZoom()
  if (zoom >= 8.2) {
    if (!map.hasLayer(countyLayer)) countyLayer.addTo(map)
  } else if (map.hasLayer(countyLayer)) {
    map.removeLayer(countyLayer)
  }
}

function neighborStyle() {
  return {
    color: palette().neighborStroke,
    weight: 1.2,
    opacity: 1,
    fillColor: palette().neighborFill,
    fillOpacity: 1,
  }
}

function countyStyle() {
  return {
    color: palette().countyStroke,
    weight: 0.7,
    opacity: 0.85,
    fill: false,
  }
}

function cityStyleFor(name: string) {
  const level = props.cityInfo?.[name]?.level || 'none'
  const risk = RISK_FILL[props.theme][level] || RISK_FILL[props.theme].none
  const active = props.activeCity === name
  const dim = Boolean(props.activeCity) && !active
  return {
    color: active ? palette().labelActive : risk.stroke,
    weight: active ? 2 : 1,
    opacity: dim ? 0.55 : 0.95,
    fillColor: risk.fill,
    fillOpacity: dim ? 0.5 : 1,
    lineJoin: 'round',
  }
}

function bindCity(feature: any, layer: any) {
  const name = feature?.properties?.name || ''
  layer.bindTooltip(cityTooltip(name), {
    sticky: true,
    direction: 'top',
    offset: [0, -8],
    className: props.theme === 'dark' ? 'bm-tip bm-tip--dark atlas-tip' : 'bm-tip atlas-tip',
    opacity: 1,
  })
  layer.on({
    mouseover: () => {
      if (props.activeCity === name) return
      layer.setStyle({
        fillColor: props.theme === 'dark' ? '#163a58' : '#edf4ff',
        color: props.theme === 'dark' ? '#5aa8d8' : '#7fb0f2',
        weight: 1.3,
        fillOpacity: props.activeCity ? 0.75 : 1,
      })
    },
    mouseout: () => layer.setStyle(cityStyleFor(name)),
    click: () => emit('select-city', name),
  })
}

function cityTooltip(name: string) {
  const info = props.cityInfo?.[name]
  if (!info) {
    return `<div class="bm-tip__title">${escapeHtml(name)}</div>`
  }
  const level = info.level || 'none'
  return (
    `<div class="bm-tip__title">${escapeHtml(name)}</div>` +
    (info.sub ? `<div class="bm-tip__sub">${escapeHtml(info.sub)}</div>` : '') +
    (info.meta
      ? `<div class="bm-tip__meta"><i class="atlas-dot atlas-dot--${level}"></i>${escapeHtml(info.meta)}</div>`
      : '')
  )
}

function updateCityTooltips() {
  cityLayers.forEach((layer, name) => {
    layer.setTooltipContent(cityTooltip(name))
  })
}

function restyleAll() {
  if (!ready.value || !map) return
  const pal = palette()
  neighborsLayer?.setStyle(neighborStyle())
  countyLayer?.setStyle(countyStyle())
  cityLayers.forEach((layer, name) => layer.setStyle(cityStyleFor(name)))
  const activeLayer = props.activeCity ? cityLayers.get(props.activeCity) : null
  activeLayer?.bringToFront()
  provinceLineLayer?.setStyle({ fill: false, color: pal.provinceLine, weight: 1.25, opacity: 0.95 })
  provinceHaloLayer?.setStyle({ fill: false, color: pal.provinceHalo, weight: 8, opacity: 0.08 })
  riverLayer?.setStyle({ color: pal.river, weight: 1.1, opacity: 0.85 })
  lakeLayer?.setStyle({
    color: pal.lakeStroke,
    weight: 0.8,
    fillColor: pal.lakeFill,
    fillOpacity: 0.9,
  })
  roadCasingLayer?.setStyle((feature: any) => ({
    color: pal.roadCasing,
    weight: feature?.properties?.kind === 'highway' ? 2.2 : 1.5,
    opacity: 0.55,
  }))
  roadFillLayer?.setStyle((feature: any) => ({
    color: pal.roadFill,
    weight: feature?.properties?.kind === 'highway' ? 1.2 : 0.8,
    opacity: 0.95,
  }))
  if (reliefLayer) {
    reliefLayer.setOpacity(pal.reliefOpacity)
    const pane = map.getPane('atlas-relief')
    if (pane) {
      pane.classList.toggle('is-dark', props.theme === 'dark')
    }
  }
}

function renderLabels() {
  if (!labelLayer || !leaflet) return
  labelLayer.clearLayers()
  if (props.showLabels) {
    const features = window.HEBEI_GEO?.features || []
    for (const feature of features) {
      const center = feature?.properties?.center
      const name = feature?.properties?.name
      if (!center || !name) continue
      const active = props.activeCity === name
      const hasData = Boolean(props.cityInfo?.[name])
      const custom = CITY_LABEL_POINTS[name]
      const point = custom ? [custom[0], custom[1]] : [center[0], center[1]]
      const icon = leaflet.divIcon({
        className: `atlas-city-label${active ? ' is-active' : ''}${hasData && !custom ? ' has-data' : ''}`,
        html: `<span>${escapeHtml(name.replace(/市$/, ''))}</span>`,
        iconSize: [0, 0],
      })
      leaflet
        .marker([point[1], point[0]], {
          icon,
          interactive: false,
          keyboard: false,
          pane: 'atlas-label',
        })
        .addTo(labelLayer)
    }
    for (const item of NEIGHBOR_LABELS) {
      const icon = leaflet.divIcon({
        className: 'atlas-neighbor-label',
        html: `<span>${escapeHtml(item.name)}</span>`,
        iconSize: [0, 0],
      })
      leaflet
        .marker([item.lat, item.lng], {
          icon,
          interactive: false,
          keyboard: false,
          pane: 'atlas-label',
        })
        .addTo(labelLayer)
    }
    for (const city of NEIGHBOR_CITIES) {
      const icon = leaflet.divIcon({
        className: `atlas-place-label${city.strong ? ' is-strong' : ''}`,
        html: `<i></i><span>${escapeHtml(city.name)}</span>`,
        iconSize: [0, 0],
      })
      leaflet
        .marker([city.lat, city.lng], {
          icon,
          interactive: false,
          keyboard: false,
          pane: 'atlas-label',
        })
        .addTo(labelLayer)
    }
  }
}

function renderMarkers() {
  if (!ready.value || !markerLayer || !leaflet) return
  markerLayer.clearLayers()
  for (const marker of props.markers) {
    const lng = Number(marker.lng)
    const lat = Number(marker.lat)
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue
    const color = marker.color || '#1668e3'
    if (marker.shape === 'pin') {
      const icon = leaflet.divIcon({
        className: 'base-map-pin',
        html: marker.html || defaultPin(marker, color),
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      })
      bindMarker(leaflet.marker([lat, lng], { icon }), marker)
    } else if (marker.shape === 'bubble') {
      const size = marker.size || 30
      const active = Boolean(props.activeMarkerId) && String(marker.id) === String(props.activeMarkerId)
      const icon = leaflet.divIcon({
        className: 'atlas-bubble-icon',
        html:
          `<span class="atlas-bubble${active ? ' is-active' : ''}" style="--c:${color};width:${size}px;height:${size}px">` +
          `<b>${escapeHtml(marker.label || '')}</b></span>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      })
      bindMarker(
        leaflet.marker([lat, lng], { icon, zIndexOffset: active ? 400 : 150 }),
        marker,
      )
    } else {
      const icon = leaflet.divIcon({
        className: 'atlas-event-icon',
        html:
          `<span class="atlas-event${marker.pulse ? ' is-pulse' : ''}" style="--c:${color}">` +
          '<i></i></span>',
        iconSize: [12, 12],
        iconAnchor: [6, 6],
      })
      bindMarker(leaflet.marker([lat, lng], { icon, zIndexOffset: 100 }), marker)
    }
  }
}

function renderHeat() {
  if (!ready.value || !heatLayer || !leaflet) return
  heatLayer.clearLayers()
  if (!props.showHeat) return
  for (const point of props.heatPoints) {
    const lng = Number(point.lng)
    const lat = Number(point.lat)
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue
    const value = Math.max(1, Number(point.value) || 1)
    const radius = Math.min(74, 26 + Math.sqrt(value) * 10)
    leaflet
      .circleMarker([lat, lng], {
        pane: 'atlas-heat',
        radius,
        stroke: false,
        fillColor: HEAT_COLOR[point.level || 'none'] || HEAT_COLOR.none,
        fillOpacity: 0.62,
        interactive: false,
      })
      .addTo(heatLayer)
  }
}

function bindMarker(layer: any, marker: BaseMapMarker) {
  const tooltip = marker.tooltipHtml || defaultTooltip(marker)
  if (tooltip) {
    layer.bindTooltip(tooltip, {
      direction: 'top',
      offset: [0, -12],
      className: props.theme === 'dark' ? 'bm-tip bm-tip--dark atlas-tip' : 'bm-tip atlas-tip',
      opacity: 1,
    })
  }
  layer.on('click', () => emit('select', marker))
  layer.addTo(markerLayer)
}

function defaultPin(marker: BaseMapMarker, color: string) {
  const text = escapeHtml((marker.label || '·').slice(0, 1))
  return (
    `<span class="bm-pin" style="--bm-color:${color}">` +
    '<span class="bm-pin__pulse"></span>' +
    `<span class="bm-pin__dot">${text}</span>` +
    '</span>'
  )
}

function defaultTooltip(marker: BaseMapMarker) {
  if (!marker.label && !marker.sub && !marker.meta) return ''
  return (
    (marker.label ? `<div class="bm-tip__title">${escapeHtml(marker.label)}</div>` : '') +
    (marker.sub ? `<div class="bm-tip__sub">${escapeHtml(marker.sub)}</div>` : '') +
    (marker.meta ? `<div class="bm-tip__meta">${escapeHtml(marker.meta)}</div>` : '')
  )
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function fit() {
  if (!map) return
  const [top, right, bottom, left] = props.fitPadding
  if (provinceBounds?.isValid?.()) {
    map.fitBounds(provinceBounds, {
      paddingTopLeft: [left, top],
      paddingBottomRight: [right, bottom],
      animate: false,
    })
    return
  }
  const points = props.markers.filter((marker) => marker.lng && marker.lat)
  if (!points.length) return
  const bounds = leaflet.latLngBounds(points.map((marker) => [marker.lat, marker.lng]))
  map.fitBounds(bounds, { padding: [40, 40], maxZoom: 9 })
}

function flyTo(lng: number, lat: number, zoom = 9) {
  map?.flyTo([lat, lng], zoom, { duration: 0.7 })
}

function focusCity(name: string, zoom = 8.4) {
  const layer = cityLayers.get(name)
  if (!layer || !map) return
  map.flyToBounds(layer.getBounds(), {
    padding: [48, 48],
    maxZoom: zoom,
    duration: 0.7,
  })
}

function resetView() {
  if (!map || !provinceBounds?.isValid?.()) return
  const [top, right, bottom, left] = props.fitPadding
  map.flyToBounds(provinceBounds, {
    paddingTopLeft: [left, top],
    paddingBottomRight: [right, bottom],
    duration: 0.6,
  })
}

function zoomIn() {
  map?.zoomIn(0.5)
}

function zoomOut() {
  map?.zoomOut(0.5)
}

function toggleFullscreen() {
  const el = stage.value
  if (!el) return
  if (document.fullscreenElement === el) {
    void document.exitFullscreen()
  } else {
    void el.requestFullscreen?.()
  }
}

function onFullscreenChange() {
  fullscreen.value = document.fullscreenElement === stage.value
  fullscreenTimer = window.setTimeout(() => {
    map?.invalidateSize({ animate: false })
    if (!userInteracted) fit()
  }, 80)
}

defineExpose({ fit, flyTo, focusCity, resetView, zoomIn, zoomOut, toggleFullscreen })
</script>

<template>
  <div
    ref="stage"
    class="map-canvas"
    :class="[`is-${theme}`, { 'is-fullscreen': fullscreen, 'is-picking': pickCoordinate }]"
  >
    <div ref="container" class="map-canvas__viewport" :style="{ height }" />
    <div v-if="customControls && ready" class="map-canvas__controls">
      <button type="button" title="放大" aria-label="放大" @click="zoomIn">
        <el-icon><Plus /></el-icon>
      </button>
      <button type="button" title="缩小" aria-label="缩小" @click="zoomOut">
        <el-icon><Minus /></el-icon>
      </button>
      <span class="map-canvas__sep" />
      <button type="button" title="复位视野" aria-label="复位视野" @click="resetView">
        <el-icon><Aim /></el-icon>
      </button>
      <button
        type="button"
        :title="fullscreen ? '退出全屏' : '全屏查看'"
        aria-label="全屏查看"
        @click="toggleFullscreen"
      >
        <el-icon><FullScreen /></el-icon>
      </button>
    </div>
    <slot name="overlay" />
    <el-alert v-if="error" :title="error" type="warning" :closable="false" />
    <div v-if="!ready && !error" class="map-canvas__loading">正在加载地图…</div>
  </div>
</template>

<style scoped>
.map-canvas {
  position: relative;
  display: flex;
  height: 100%;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
  border-radius: inherit;
  isolation: isolate;
}

.map-canvas__viewport {
  position: relative;
  z-index: 1;
  width: 100%;
  flex: 1 1 auto;
  min-height: 0;
}

/* 选点模式：容器与省内可交互图形（地市多边形等）统一保持十字准星 */
.map-canvas.is-picking,
.map-canvas.is-picking :deep(.leaflet-interactive) {
  cursor: crosshair;
}

.map-canvas.is-light .map-canvas__viewport {
  background:
    radial-gradient(120% 90% at 50% 38%, var(--thead) 0%, #e9eef5 72%, #e2e8f1 100%);
}

.map-canvas.is-dark .map-canvas__viewport {
  background: radial-gradient(120% 90% at 50% 30%, #12304a 0%, #0a1e30 60%, #071726 100%);
}

.map-canvas::after {
  position: absolute;
  z-index: 3;
  inset: 0;
  box-shadow: inset 0 0 70px rgb(15 23 42 / 7%);
  content: '';
  pointer-events: none;
}

.map-canvas.is-dark::after {
  box-shadow: inset 0 0 90px rgb(2 10 20 / 65%);
}

.map-canvas__controls {
  position: absolute;
  z-index: 520;
  top: 14px;
  right: 14px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px;
  border: 1px solid var(--line-2, var(--line-2));
  border-radius: 10px;
  background: rgb(255 255 255 / 92%);
  box-shadow: 0 10px 28px -16px rgb(15 23 42 / 38%);
  backdrop-filter: blur(8px);
}

.map-canvas__controls button {
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--ink-3, var(--ink-3));
  font-size: 15px;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.map-canvas__controls button:hover {
  background: var(--primary-soft, var(--primary-soft));
  color: var(--primary, var(--primary));
}

.map-canvas__sep {
  height: 1px;
  margin: 2px 4px;
  background: var(--line-2, var(--line-2));
}

.map-canvas.is-dark .map-canvas__controls {
  border-color: rgb(56 189 248 / 22%);
  background: rgb(7 28 46 / 86%);
}

.map-canvas.is-dark .map-canvas__controls button {
  color: #a9d8f5;
}

.map-canvas.is-dark .map-canvas__controls button:hover {
  background: rgb(22 70 104 / 85%);
  color: #e6f7ff;
}

.map-canvas.is-dark .map-canvas__sep {
  background: rgb(56 189 248 / 20%);
}

.map-canvas__loading {
  position: absolute;
  z-index: 4;
  inset: 0;
  display: grid;
  place-items: center;
  color: var(--ink-4, var(--ink-4));
  font-size: 13px;
  letter-spacing: 1px;
  pointer-events: none;
}

.map-canvas:fullscreen {
  width: 100vw;
  height: 100vh;
  border-radius: 0;
}

.map-canvas:fullscreen .map-canvas__viewport {
  height: 100% !important;
}

@media (max-width: 900px) {
  .map-canvas__viewport {
    height: 400px !important;
  }
}
</style>

<style>
.map-canvas .leaflet-container {
  background: transparent;
  font-family: inherit;
  outline: none;
}

.map-canvas .atlas-relief-pane {
  mix-blend-mode: multiply;
}

.map-canvas .atlas-relief-img {
  -webkit-mask-image:
    linear-gradient(to right, transparent 0%, #000 16%, #000 84%, transparent 100%),
    linear-gradient(to bottom, transparent 0%, #000 12%, #000 88%, transparent 100%);
  -webkit-mask-composite: source-in;
  mask-image:
    linear-gradient(to right, transparent 0%, #000 16%, #000 84%, transparent 100%),
    linear-gradient(to bottom, transparent 0%, #000 12%, #000 88%, transparent 100%);
  mask-composite: intersect;
}

.map-canvas .atlas-relief-pane.is-dark {
  mix-blend-mode: screen;
}

.map-canvas .atlas-heat-pane {
  filter: blur(26px) saturate(1.05);
  opacity: 0.82;
}

.map-canvas .leaflet-control-scale-line {
  padding: 1px 6px;
  border-color: rgb(120 140 165 / 45%);
  border-radius: 3px;
  background: rgb(255 255 255 / 72%);
  color: #6b7a90;
  font-size: 10px;
  backdrop-filter: blur(4px);
}

.map-canvas.is-dark .leaflet-control-scale-line {
  background: rgb(6 24 40 / 62%);
  color: rgb(190 226 250 / 85%);
}

.atlas-city-label,
.atlas-neighbor-label,
.atlas-place-label,
.atlas-bubble-icon,
.atlas-event-icon {
  background: transparent;
  border: none;
}

.atlas-city-label span {
  display: block;
  color: #5f6f85;
  font-size: 11.5px;
  font-weight: 500;
  letter-spacing: 1.5px;
  line-height: 1;
  text-shadow:
    0 1px 0 rgb(255 255 255 / 95%),
    0 0 7px rgb(255 255 255 / 95%);
  white-space: nowrap;
  transform: translate(-50%, -50%);
  transition: color 0.15s ease;
}

.atlas-city-label.is-active span {
  color: var(--primary);
  font-weight: 600;
}

.atlas-city-label.has-data span {
  transform: translate(calc(-50% + 15px), calc(-50% - 23px));
}

.map-canvas.is-dark .atlas-city-label span {
  color: rgb(160 205 235 / 82%);
  text-shadow: 0 1px 6px rgb(2 10 20 / 90%);
}

.atlas-neighbor-label span {
  display: block;
  color: #a3aebe;
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 4px;
  line-height: 1;
  text-shadow: 0 1px 0 rgb(255 255 255 / 70%);
  white-space: nowrap;
  transform: translate(-50%, -50%);
}

.map-canvas.is-dark .atlas-neighbor-label span {
  color: rgb(90 130 160 / 55%);
  text-shadow: none;
}

.atlas-place-label {
  display: flex;
  align-items: center;
  gap: 3px;
  transform: translate(-50%, -50%);
  white-space: nowrap;
}

.atlas-place-label i {
  display: block;
  width: 3px;
  height: 3px;
  flex: none;
  border-radius: 50%;
  background: #b3bfce;
}

.atlas-place-label span {
  color: #96a3b4;
  font-size: 10.5px;
  line-height: 1;
  text-shadow: 0 1px 0 rgb(255 255 255 / 70%);
}

.atlas-place-label.is-strong span {
  color: #7c8ba1;
  font-weight: 500;
}

.atlas-place-label.is-strong i {
  background: #8fa0b6;
}

.map-canvas.is-dark .atlas-place-label span {
  color: rgb(120 160 190 / 60%);
  text-shadow: none;
}

.map-canvas.is-dark .atlas-place-label i {
  background: rgb(100 145 180 / 60%);
}

.bm-pin {
  position: relative;
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
}

.bm-pin__pulse {
  position: absolute;
  inset: 1px;
  border-radius: 50%;
  background: var(--bm-color);
  opacity: 0.35;
  animation: bm-pulse 2.4s ease-out infinite;
}

.bm-pin__dot {
  position: relative;
  display: grid;
  width: 21px;
  height: 21px;
  place-items: center;
  border: 2px solid rgb(255 255 255 / 88%);
  border-radius: 50%;
  background: var(--bm-color);
  box-shadow: 0 0 12px var(--bm-color);
  color: #04202f;
  font-size: 10px;
  font-weight: 700;
}

@keyframes bm-pulse {
  0% {
    opacity: 0.45;
    transform: scale(0.7);
  }

  70% {
    opacity: 0;
    transform: scale(2.1);
  }

  100% {
    opacity: 0;
    transform: scale(2.1);
  }
}

.atlas-bubble {
  display: grid;
  place-items: center;
  border: 2px solid var(--c);
  border-radius: 50%;
  background: rgb(255 255 255 / 94%);
  box-shadow:
    0 2px 10px rgb(15 23 42 / 16%),
    0 0 0 4px rgb(255 255 255 / 55%);
  color: var(--c);
  font-family: var(--num-font, 'Bahnschrift', 'DIN Alternate', sans-serif);
  font-size: 12px;
  font-weight: 700;
  line-height: 1;
  transition:
    transform 0.15s ease,
    box-shadow 0.15s ease;
}

.atlas-bubble b {
  font-weight: 700;
  line-height: 1;
}

.atlas-bubble-icon:hover .atlas-bubble {
  transform: scale(1.08);
}

.atlas-bubble.is-active {
  background: var(--c);
  box-shadow:
    0 5px 16px -4px rgb(15 23 42 / 35%),
    0 0 0 5px rgb(var(--primary-rgb, 22 104 227) / 18%);
  color: #fff;
}

.atlas-event {
  position: relative;
  display: grid;
  width: 12px;
  height: 12px;
  place-items: center;
}

.atlas-event i {
  display: block;
  width: 9px;
  height: 9px;
  border: 1.5px solid #fff;
  border-radius: 50%;
  background: var(--c);
  box-shadow: 0 1px 4px rgb(15 23 42 / 35%);
}

.atlas-event.is-pulse::before {
  position: absolute;
  inset: -3px;
  border: 1.5px solid var(--c);
  border-radius: 50%;
  animation: atlas-pulse 2.2s ease-out infinite;
  content: '';
}

@keyframes atlas-pulse {
  0% {
    opacity: 0.65;
    transform: scale(0.6);
  }

  70% {
    opacity: 0;
    transform: scale(2.3);
  }

  100% {
    opacity: 0;
    transform: scale(2.3);
  }
}

.atlas-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  margin-right: 5px;
  border-radius: 50%;
  background: var(--ink-muted);
  vertical-align: 1px;
}

.atlas-dot--high {
  background: #dc5a52;
}

.atlas-dot--mid {
  background: #d98b2b;
}

.atlas-dot--low {
  background: #2f9e7a;
}

.leaflet-tooltip.bm-tip {
  padding: 9px 12px;
  border: 1px solid var(--line-2, var(--line-2));
  border-radius: 10px;
  background: rgb(255 255 255 / 96%);
  box-shadow: 0 14px 34px -16px rgb(15 23 42 / 45%);
  color: var(--ink-2, var(--ink-2));
  backdrop-filter: blur(6px);
}

.leaflet-tooltip-top.bm-tip::before {
  border-top-color: rgb(255 255 255 / 96%);
}

.leaflet-tooltip.bm-tip--dark {
  border-color: rgb(95 208 255 / 35%);
  background: rgb(6 24 40 / 94%);
  color: #d9efff;
}

.leaflet-tooltip-top.bm-tip--dark::before {
  border-top-color: rgb(6 24 40 / 94%);
}

.bm-tip__title {
  color: var(--ink, var(--ink));
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.35;
}

.bm-tip__sub {
  margin-top: 3px;
  color: var(--ink-3, var(--ink-3));
  font-size: 11.5px;
  line-height: 1.45;
}

.bm-tip--dark .bm-tip__title {
  color: #e6f7ff;
}

.bm-tip--dark .bm-tip__sub {
  color: rgb(166 205 232 / 90%);
}

.bm-tip__meta {
  margin-top: 5px;
  color: var(--primary, var(--primary));
  font-size: 11px;
  line-height: 1.4;
}

.bm-tip--dark .bm-tip__meta {
  color: #5fd0ff;
}
</style>
