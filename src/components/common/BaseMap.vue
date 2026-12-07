<script setup lang="ts">
/* eslint-disable @typescript-eslint/no-explicit-any */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { BaseMapMarker } from '@/types/visualization'

const props = withDefaults(
  defineProps<{
    markers?: BaseMapMarker[]
    theme?: 'light' | 'dark'
    height?: string
    showLabels?: boolean
    fitOnRender?: boolean
  }>(),
  {
    markers: () => [],
    theme: 'light',
    height: '520px',
    showLabels: true,
    fitOnRender: false,
  },
)

const emit = defineEmits<{ select: [marker: BaseMapMarker] }>()

const container = ref<HTMLDivElement | null>(null)
const error = ref('')
const ready = ref(false)

let map: any = null
let markerLayer: any = null
let labelLayer: any = null
let leaflet: any = null
let provinceBounds: any = null
let resizeObserver: ResizeObserver | null = null
let userInteracted = false

const THEME = {
  light: {
    cityBorder: '#c2d4e8',
    cityFill: '#f3f7fc',
    cityHoverFill: '#e8f2ff',
    cityHoverBorder: '#1677ff',
    province: '#1677ff',
    label: '#5c687a',
  },
  dark: {
    cityBorder: '#2f7aa8',
    cityFill: '#0d3352',
    cityHoverFill: '#154a70',
    cityHoverBorder: '#63c8ff',
    province: '#67d3ff',
    label: '#a8d8f6',
  },
}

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
          style: { fill: false, color: palette().province, weight: 11, opacity: 0.14 },
        })
        .addTo(map)
      leaflet
        .geoJSON(window.HEBEI_GEO.province, {
          interactive: false,
          style: { fill: false, color: palette().province, weight: 3.5, opacity: 0.32 },
        })
        .addTo(map)
      leaflet
        .geoJSON(window.HEBEI_GEO.province, {
          interactive: false,
          style: { fill: false, color: palette().province, weight: 1.4, opacity: 0.95 },
        })
        .addTo(map)
    }
    labelLayer = leaflet.layerGroup().addTo(map)
    if (props.showLabels) {
      buildCityLabels()
    }
    markerLayer = leaflet.layerGroup().addTo(map)
    ready.value = true
    render()
    el.addEventListener('mousedown', markInteract)
    el.addEventListener('wheel', markInteract, { passive: true })
    el.addEventListener('touchstart', markInteract, { passive: true })
    if (window.ResizeObserver) {
      resizeObserver = new globalThis.ResizeObserver(() => {
        map?.invalidateSize({ animate: false })
        if (!userInteracted) {
          fit()
        }
      })
      resizeObserver.observe(el)
    }
    if (props.fitOnRender) {
      fit()
    }
  } catch {
    error.value = '地图资源加载失败'
  }
})

watch(
  () => props.markers,
  () => render(),
  { deep: true },
)

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  map?.remove()
  map = null
  markerLayer = null
  labelLayer = null
})

function palette() {
  return props.theme === 'dark' ? THEME.dark : THEME.light
}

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
  if (!window.L) {
    await loadScript('/map/leaflet.js')
  }
  if (!window.HEBEI_GEO) {
    await loadScript('/map/hebei-geo.js')
  }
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
  const colors = palette()
  return {
    color: colors.cityBorder,
    weight: 1,
    opacity: 0.85,
    fillColor: colors.cityFill,
    fillOpacity: props.theme === 'dark' ? 0.94 : 1,
  }
}

function bindCityHover(_feature: unknown, layer: any) {
  layer.on({
    mouseover: () => {
      layer.setStyle({
        fillColor: palette().cityHoverFill,
        color: palette().cityHoverBorder,
        weight: 1.4,
      })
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
      className: 'base-map-city',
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
  for (const marker of props.markers) {
    const lng = Number(marker.lng)
    const lat = Number(marker.lat)
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue
    const color = marker.color || '#1677ff'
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
      const icon = leaflet.divIcon({
        className: 'base-map-bubble-icon',
        html:
          `<span class="base-map-bubble" style="--bm-color:${color};width:${size}px;height:${size}px">` +
          `${escapeHtml(marker.label || '')}</span>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      })
      bindMarker(leaflet.marker([lat, lng], { icon }), marker)
    } else {
      const radius = (marker.size || 14) / 2
      const layer = leaflet.circleMarker([lat, lng], {
        radius,
        color: marker.shape === 'heat' ? color : '#ffffff',
        weight: marker.shape === 'heat' ? 0 : 1.5,
        fillColor: color,
        fillOpacity: marker.shape === 'heat' ? 0.35 : 0.9,
      })
      bindMarker(layer, marker)
    }
  }
}

function bindMarker(layer: any, marker: BaseMapMarker) {
  const tooltip = marker.tooltipHtml || defaultTooltip(marker)
  if (tooltip) {
    layer.bindTooltip(tooltip, {
      direction: 'top',
      offset: [0, -12],
      className: props.theme === 'dark' ? 'bm-tip bm-tip--dark' : 'bm-tip',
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
  if (provinceBounds?.isValid?.()) {
    map.fitBounds(provinceBounds, { padding: [14, 14], animate: false })
    return
  }
  const points = props.markers.filter((marker) => marker.lng && marker.lat)
  if (!points.length) return
  const bounds = leaflet.latLngBounds(points.map((marker) => [marker.lat, marker.lng]))
  map.fitBounds(bounds, { padding: [40, 40], maxZoom: 9 })
}

function flyTo(lng: number, lat: number, zoom = 9) {
  map?.flyTo([lat, lng], zoom, { duration: 0.6 })
}

defineExpose({ fit, flyTo })
</script>

<template>
  <div class="base-map" :class="`is-${theme}`">
    <div ref="container" class="base-map__canvas" :style="{ height }" />
    <slot name="overlay" />
    <el-alert v-if="error" :title="error" type="warning" :closable="false" />
    <div v-if="!ready && !error" class="base-map__loading">正在加载离线行政区底图…</div>
  </div>
</template>

<style scoped>
.base-map {
  position: relative;
  display: flex;
  height: 100%;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
  border-radius: var(--r-card);
}

.base-map__canvas {
  min-height: 360px;
  flex: 1;
}

.base-map.is-light {
  border: 1px solid var(--border-light);
  background: linear-gradient(180deg, #fbfdff 0%, #eef4fb 100%);
}

.base-map.is-dark {
  border: 1px solid rgb(56 189 248 / 22%);
  background:
    radial-gradient(120% 90% at 50% 0%, rgb(23 78 120 / 55%) 0%, rgb(6 24 40 / 92%) 62%),
    linear-gradient(180deg, #06182a 0%, #04121f 100%);
  box-shadow:
    inset 0 0 60px rgb(2 10 20 / 85%),
    0 10px 30px -18px rgb(2 10 20 / 65%);
}

.base-map.is-dark::before {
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

.base-map__canvas {
  position: relative;
  z-index: 1;
  width: 100%;
  background: transparent;
}

.base-map__loading {
  position: absolute;
  z-index: 3;
  inset: 0;
  display: grid;
  place-items: center;
  color: var(--text-muted);
  font-size: 13px;
  letter-spacing: 1px;
  pointer-events: none;
}

.base-map.is-dark .base-map__loading {
  color: rgb(174 214 240 / 85%);
}

@media (max-width: 900px) {
  .base-map__canvas {
    height: 400px !important;
  }
}
</style>

<style>
.base-map-pin,
.base-map-city,
.base-map-bubble-icon {
  background: transparent;
  border: none;
}

.base-map .leaflet-container {
  background: transparent;
  font-family: inherit;
}

.base-map.is-light .leaflet-control-zoom {
  border: none !important;
  box-shadow: 0 6px 18px -10px rgb(15 23 42 / 30%);
}

.base-map.is-light .leaflet-control-zoom a {
  border: 1px solid var(--border-base) !important;
  background: #fff !important;
  color: var(--text-secondary) !important;
}

.base-map.is-light .leaflet-control-zoom a:hover {
  background: var(--primary-soft) !important;
  color: var(--primary) !important;
}

.base-map.is-dark .leaflet-control-zoom {
  border: none !important;
  box-shadow: 0 6px 18px -8px rgb(2 10 20 / 80%);
}

.base-map.is-dark .leaflet-control-zoom a {
  width: 30px;
  height: 30px;
  border: 1px solid rgb(56 189 248 / 25%) !important;
  background: rgb(7 28 46 / 88%) !important;
  color: #a9e2ff !important;
  font-size: 16px;
  line-height: 28px;
}

.base-map.is-dark .leaflet-control-zoom a:hover {
  background: rgb(16 52 78 / 95%) !important;
  color: #e6f7ff !important;
}

.base-map .leaflet-control-scale-line {
  border-color: rgb(120 180 220 / 45%);
  background: rgb(255 255 255 / 78%);
  color: var(--text-secondary);
  font-size: 10px;
}

.base-map.is-dark .leaflet-control-scale-line {
  background: rgb(6 24 40 / 62%);
  color: rgb(190 226 250 / 85%);
}

.base-map-city span {
  display: block;
  color: #5c687a;
  font-size: 11px;
  letter-spacing: 1px;
  text-shadow: 0 1px 4px rgb(255 255 255 / 90%);
  white-space: nowrap;
  transform: translate(-50%, -50%);
}

.base-map.is-dark .base-map-city span {
  color: rgb(168 216 246 / 75%);
  text-shadow: 0 1px 6px rgb(2 10 20 / 90%);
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
  color: #04202f;
  font-size: 10px;
  font-weight: 700;
  box-shadow: 0 0 12px var(--bm-color);
}

.base-map-bubble {
  display: grid;
  height: 30px;
  width: 30px;
  place-items: center;
  border: 2px solid rgb(255 255 255 / 92%);
  border-radius: 50%;
  background: var(--bm-color);
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  box-shadow: 0 6px 16px -6px rgb(15 23 42 / 55%);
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

.leaflet-tooltip.bm-tip {
  padding: 8px 12px;
  border: 1px solid var(--border-light);
  border-radius: 8px;
  background: rgb(255 255 255 / 96%);
  box-shadow: 0 10px 26px -14px rgb(15 23 42 / 45%);
  color: var(--text-regular);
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
  font-size: 13px;
  font-weight: 600;
}

.bm-tip__sub {
  margin-top: 2px;
  color: var(--text-secondary);
  font-size: 12px;
}

.bm-tip--dark .bm-tip__sub {
  color: rgb(166 205 232 / 90%);
}

.bm-tip__meta {
  margin-top: 4px;
  color: var(--primary);
  font-size: 11px;
}

.bm-tip--dark .bm-tip__meta {
  color: #5fd0ff;
}
</style>
