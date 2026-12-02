<script setup lang="ts">
/* eslint-disable @typescript-eslint/no-explicit-any */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { ResourceMapPoint } from '@/types/resource'

const props = defineProps<{ points: ResourceMapPoint[]; activeLayer: string }>()
const emit = defineEmits<{ select: [point: ResourceMapPoint] }>()

const container = ref()
const error = ref('')
const ready = ref(false)
let map: any = null
let markerLayer: any = null
let labelLayer: any = null
let leaflet: any = null
let provinceBounds: any = null
let resizeObserver: any
let userInteracted = false

const LAYER_STYLE: Record<string, { char: string; color: string; label: string }> = {
  material: { char: '物', color: '#38bdf8', label: '物资' },
  warehouse: { char: '仓', color: '#34d399', label: '仓库' },
  org: { char: '机', color: '#a78bfa', label: '机构' },
  team: { char: '队', color: '#fbbf24', label: '队伍' },
  vehicle: { char: '运', color: '#22d3ee', label: '运力' },
  expert: { char: '专', color: '#f472b6', label: '专家' },
}

const visibleCount = computed(
  () => props.points.filter((point) => !props.activeLayer || point.layer === props.activeLayer).length,
)

onMounted(async () => {
  try {
    await loadAssets()
    leaflet = window.L
    const el = container.value
    if (!leaflet || !window.HEBEI_GEO || !el) {
      error.value = '地图资源未加载'
      return
    }
    map = leaflet.map(el, {
      center: [39.2, 115.6],
      zoom: 7,
      minZoom: 5,
      maxZoom: 13,
      zoomControl: false,
      attributionControl: false,
      zoomSnap: 0.5,
      preferCanvas: false,
    })
    leaflet.control.zoom({ position: 'bottomright', zoomInTitle: '放大', zoomOutTitle: '缩小' }).addTo(map)
    leaflet.control.scale({ position: 'bottomleft', metric: true, imperial: false }).addTo(map)

    const cityLayer = leaflet.geoJSON(window.HEBEI_GEO, {
      style: cityStyle,
      onEachFeature: bindCityHover,
    })
    cityLayer.addTo(map)
    provinceBounds = cityLayer.getBounds()
    if (window.HEBEI_GEO.province) {
      leaflet
        .geoJSON(window.HEBEI_GEO.province, {
          interactive: false,
          style: { fill: false, color: '#38bdf8', weight: 11, opacity: 0.14 },
        })
        .addTo(map)
      leaflet
        .geoJSON(window.HEBEI_GEO.province, {
          interactive: false,
          style: { fill: false, color: '#67d3ff', weight: 3.5, opacity: 0.32 },
        })
        .addTo(map)
      leaflet
        .geoJSON(window.HEBEI_GEO.province, {
          interactive: false,
          style: { fill: false, color: '#a5e6ff', weight: 1.4, opacity: 0.95 },
        })
        .addTo(map)
    }
    labelLayer = leaflet.layerGroup().addTo(map)
    buildCityLabels()
    markerLayer = leaflet.layerGroup().addTo(map)
    ready.value = true
    render()
    fit()
    el.addEventListener('mousedown', markInteract)
    el.addEventListener('wheel', markInteract, { passive: true })
    el.addEventListener('touchstart', markInteract, { passive: true })
    if (window.ResizeObserver) {
      resizeObserver = new globalThis.ResizeObserver(() => {
        map?.invalidateSize({ animate: false })
        if (!userInteracted) fit()
      })
      resizeObserver.observe(el)
    }
  } catch {
    error.value = '地图资源加载失败'
  }
})

watch(
  () => [props.points, props.activeLayer],
  () => render(),
)

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  map?.remove()
  map = null
  markerLayer = null
  labelLayer = null
})

function markInteract() {
  userInteracted = true
}

async function loadAssets() {
  if (!globalThis.document.querySelector('link[data-resource-map]')) {
    const link = globalThis.document.createElement('link')
    link.rel = 'stylesheet'
    link.href = '/map/leaflet.css'
    link.dataset.resourceMap = '1'
    globalThis.document.head.appendChild(link)
  }
  if (!window.L) await loadScript('/map/leaflet.js')
  if (!window.HEBEI_GEO) await loadScript('/map/hebei-geo.js')
}

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    const existing = globalThis.document.querySelector<globalThis.HTMLScriptElement>(
      `script[src="${src}"]`,
    )
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true })
      if (window.L || window.HEBEI_GEO) resolve()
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

function cityStyle() {
  return {
    color: '#2f7aa8',
    weight: 1,
    opacity: 0.85,
    fillColor: '#0d3352',
    fillOpacity: 0.94,
  }
}

function bindCityHover(_feature: any, layer: any) {
  layer.on({
    mouseover: () => {
      layer.setStyle({ fillColor: '#154a70', color: '#63c8ff', weight: 1.4 })
    },
    mouseout: () => {
      layer.setStyle(cityStyle())
    },
  })
}

function buildCityLabels() {
  if (!labelLayer || !leaflet) return
  labelLayer.clearLayers()
  const features = window.HEBEI_GEO?.features || []
  for (const feature of features) {
    const center = feature?.properties?.center
    const name = feature?.properties?.name
    if (!center || !name) continue
    const icon = leaflet.divIcon({
      className: 'resource-map-city',
      html: `<span>${escapeHtml(name)}</span>`,
      iconSize: [0, 0],
    })
    leaflet
      .marker([center[1], center[0]], { icon, interactive: false, keyboard: false })
      .addTo(labelLayer)
  }
}

function render() {
  if (!ready.value || !markerLayer || !leaflet) return
  markerLayer.clearLayers()
  const rows = props.points.filter((point) => !props.activeLayer || point.layer === props.activeLayer)
  for (const point of rows) {
    const style = LAYER_STYLE[point.layer] || LAYER_STYLE.material
    const color = point.warn ? '#f59e0b' : style.color
    const icon = leaflet.divIcon({
      className: 'resource-map-pin',
      html:
        `<span class="rm-pin${point.warn ? ' is-warn' : ''}" style="--rm-color:${color}">` +
        `<span class="rm-pin__pulse"></span>` +
        `<span class="rm-pin__dot">${style.char}</span>` +
        `</span>`,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
    })
    leaflet
      .marker([point.lat, point.lng], { icon })
      .bindTooltip(
        `<div class="rm-tip__title">${escapeHtml(point.name)}</div>` +
          `<div class="rm-tip__sub">${escapeHtml(point.sub)}</div>` +
          `<div class="rm-tip__meta">${style.label}${point.warn ? ' · 库存预警' : ''}</div>`,
        { direction: 'top', offset: [0, -14], className: 'rm-tip', opacity: 1 },
      )
      .on('click', () => emit('select', point))
      .addTo(markerLayer)
  }
}

function fit() {
  if (!map) return
  if (provinceBounds?.isValid?.()) {
    map.fitBounds(provinceBounds, { padding: [14, 14], animate: false })
    return
  }
  const rows = props.points.filter((point) => point.lng && point.lat)
  if (!rows.length) return
  const bounds = leaflet.latLngBounds(rows.map((point) => [point.lat, point.lng]))
  map.fitBounds(bounds, { padding: [40, 40], maxZoom: 9 })
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

defineExpose({ fit })
</script>

<template>
  <div class="resource-map-wrap">
    <div ref="container" class="resource-map" />
    <div class="map-hud map-hud--tl">
      <span class="map-hud__dot" />
      <b>河北省 · 应急资源分布</b>
      <em>{{ visibleCount }} 个点位</em>
    </div>
    <div class="map-hud map-hud--br">离线行政区划底图 · 非实时</div>
    <div class="map-corner map-corner--tl" />
    <div class="map-corner map-corner--tr" />
    <div class="map-corner map-corner--bl" />
    <div class="map-corner map-corner--br" />
    <el-alert v-if="error" :title="error" type="warning" :closable="false" />
    <div v-if="!ready && !error" class="map-loading">正在加载离线行政区底图…</div>
  </div>
</template>

<style scoped>
.resource-map-wrap {
  position: relative;
  overflow: hidden;
  border: 1px solid rgb(56 189 248 / 22%);
  border-radius: 12px;
  background:
    radial-gradient(120% 90% at 50% 0%, rgb(23 78 120 / 55%) 0%, rgb(6 24 40 / 92%) 62%),
    linear-gradient(180deg, #06182a 0%, #04121f 100%);
  box-shadow:
    inset 0 0 60px rgb(2 10 20 / 85%),
    0 10px 30px -18px rgb(2 10 20 / 65%);
}

.resource-map-wrap::before {
  position: absolute;
  z-index: 0;
  inset: 0;
  background-image:
    linear-gradient(rgb(56 189 248 / 7%) 1px, transparent 1px),
    linear-gradient(90deg, rgb(56 189 248 / 7%) 1px, transparent 1px);
  background-size: 42px 42px;
  content: '';
  pointer-events: none;
}

.resource-map-wrap::after {
  position: absolute;
  z-index: 0;
  inset: 0;
  background: radial-gradient(70% 60% at 50% 50%, transparent 55%, rgb(2 10 20 / 55%) 100%);
  content: '';
  pointer-events: none;
}

.resource-map {
  position: relative;
  z-index: 1;
  width: 100%;
  height: 520px;
  background: transparent;
}

.map-loading {
  position: absolute;
  z-index: 3;
  inset: 0;
  display: grid;
  place-items: center;
  color: rgb(174 214 240 / 85%);
  font-size: 13px;
  letter-spacing: 1px;
  pointer-events: none;
}

.map-hud {
  position: absolute;
  z-index: 500;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  border: 1px solid rgb(56 189 248 / 25%);
  border-radius: 8px;
  background: rgb(6 24 40 / 72%);
  color: #cfeaff;
  font-size: 12px;
  backdrop-filter: blur(4px);
  pointer-events: none;
}

.map-hud--tl {
  top: 14px;
  left: 14px;
}

.map-hud--br {
  right: 14px;
  bottom: 14px;
  color: rgb(148 190 220 / 80%);
}

.map-hud__dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #34d399;
  box-shadow: 0 0 8px #34d399;
}

.map-hud em {
  color: #5fd0ff;
  font-style: normal;
  font-weight: 600;
}

.map-corner {
  position: absolute;
  z-index: 4;
  width: 18px;
  height: 18px;
  border-color: rgb(95 208 255 / 65%);
  border-style: solid;
  pointer-events: none;
}

.map-corner--tl {
  top: 8px;
  left: 8px;
  border-width: 1px 0 0 1px;
}

.map-corner--tr {
  top: 8px;
  right: 8px;
  border-width: 1px 1px 0 0;
}

.map-corner--bl {
  bottom: 8px;
  left: 8px;
  border-width: 0 0 1px 1px;
}

.map-corner--br {
  right: 8px;
  bottom: 8px;
  border-width: 0 1px 1px 0;
}

@media (max-width: 900px) {
  .resource-map {
    height: 400px;
  }
}
</style>

<style>
.resource-map-pin,
.resource-map-city {
  background: transparent;
  border: none;
}

.leaflet-container {
  background: transparent;
  font-family: inherit;
}

.leaflet-control-zoom {
  border: none !important;
  box-shadow: 0 6px 18px -8px rgb(2 10 20 / 80%);
}

.leaflet-control-zoom a {
  width: 30px;
  height: 30px;
  border: 1px solid rgb(56 189 248 / 25%) !important;
  background: rgb(7 28 46 / 88%) !important;
  color: #a9e2ff !important;
  font-size: 16px;
  line-height: 28px;
}

.leaflet-control-zoom a:hover {
  background: rgb(16 52 78 / 95%) !important;
  color: #e6f7ff !important;
}

.leaflet-control-scale-line {
  border-color: rgb(120 180 220 / 45%);
  background: rgb(6 24 40 / 62%);
  color: rgb(190 226 250 / 85%);
  font-size: 10px;
}

.resource-map-city span {
  display: block;
  color: rgb(168 216 246 / 75%);
  font-size: 11px;
  letter-spacing: 1px;
  text-shadow: 0 1px 6px rgb(2 10 20 / 90%);
  white-space: nowrap;
  transform: translate(-50%, -50%);
}

.rm-pin {
  position: relative;
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
}

.rm-pin__pulse {
  position: absolute;
  inset: 1px;
  border-radius: 50%;
  background: var(--rm-color);
  opacity: 0.35;
  animation: rm-pulse 2.4s ease-out infinite;
}

.rm-pin__dot {
  position: relative;
  display: grid;
  width: 21px;
  height: 21px;
  place-items: center;
  border: 2px solid rgb(255 255 255 / 88%);
  border-radius: 50%;
  background: var(--rm-color);
  color: #04202f;
  font-size: 10px;
  font-weight: 700;
  box-shadow: 0 0 12px var(--rm-color);
}

.rm-pin.is-warn .rm-pin__dot {
  color: #fff;
}

@keyframes rm-pulse {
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

.leaflet-tooltip.rm-tip {
  padding: 8px 12px;
  border: 1px solid rgb(95 208 255 / 35%);
  border-radius: 8px;
  background: rgb(6 24 40 / 94%);
  box-shadow: 0 10px 26px -12px rgb(2 10 20 / 80%);
  color: #d9efff;
}

.leaflet-tooltip-top.rm-tip::before {
  border-top-color: rgb(6 24 40 / 94%);
}

.rm-tip__title {
  font-size: 13px;
  font-weight: 600;
}

.rm-tip__sub {
  margin-top: 2px;
  color: rgb(166 205 232 / 90%);
  font-size: 12px;
}

.rm-tip__meta {
  margin-top: 4px;
  color: #5fd0ff;
  font-size: 11px;
}
</style>
