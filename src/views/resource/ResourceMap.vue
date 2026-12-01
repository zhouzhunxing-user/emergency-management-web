<script setup lang="ts">
/* eslint-disable @typescript-eslint/no-explicit-any */
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { ResourceMapPoint } from '@/types/resource'

const props = defineProps<{ points: ResourceMapPoint[]; activeLayer: string }>()
const emit = defineEmits<{ select: [point: ResourceMapPoint] }>()

const container = ref()
const error = ref('')
const ready = ref(false)
let map: any = null
let markerLayer: any = null
let leaflet: any = null
let resizeObserver: any

const LAYER_STYLE: Record<string, { char: string; color: string; label: string }> = {
  material: { char: '物', color: '#1487fe', label: '物资' },
  warehouse: { char: '仓', color: '#0e9f6e', label: '仓库' },
  org: { char: '机', color: '#7c3aed', label: '机构' },
  team: { char: '队', color: '#f59e0b', label: '队伍' },
  vehicle: { char: '运', color: '#0891b2', label: '运力' },
  expert: { char: '专', color: '#db2777', label: '专家' },
}

onMounted(async () => {
  try {
    await loadAssets()
    leaflet = window.L
    if (!leaflet || !window.HEBEI_GEO || !container.value) {
      error.value = '地图资源未加载'
      return
    }
    map = leaflet.map(container.value, {
      center: [38.35, 115.2],
      zoom: 7,
      minZoom: 6,
      maxZoom: 16,
      zoomControl: true,
      attributionControl: false,
    })
    leaflet
      .geoJSON(window.HEBEI_GEO, {
        interactive: false,
        style: { fillColor: '#f4f8fe', fillOpacity: 1, color: '#c9dbf2', weight: 1 },
      })
      .addTo(map)
    leaflet
      .geoJSON(window.HEBEI_GEO.province, {
        interactive: false,
        style: { fill: false, color: '#8fb3e0', weight: 2, opacity: 0.95 },
      })
      .addTo(map)
    markerLayer = leaflet.layerGroup().addTo(map)
    ready.value = true
    render()
    fit()
    if (window.ResizeObserver) {
      resizeObserver = new globalThis.ResizeObserver(() => map?.invalidateSize())
      resizeObserver.observe(container.value)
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
})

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

function render() {
  if (!ready.value || !markerLayer || !leaflet) return
  markerLayer.clearLayers()
  const rows = props.points.filter(
    (point) => !props.activeLayer || point.layer === props.activeLayer,
  )
  for (const point of rows) {
    const style = LAYER_STYLE[point.layer] || LAYER_STYLE.material
    const color = point.warn ? '#e6a23c' : style.color
    const icon = leaflet.divIcon({
      className: 'resource-map-marker',
      html:
        `<span style="display:grid;place-items:center;width:26px;height:26px;border-radius:50%;` +
        `background:${color};color:#fff;font-size:12px;font-weight:600;` +
        `border:2px solid #fff;box-shadow:0 2px 8px rgba(15,42,72,.35)">${style.char}</span>`,
      iconSize: [26, 26],
      iconAnchor: [13, 13],
    })
    leaflet
      .marker([point.lat, point.lng], { icon })
      .bindTooltip(
        `<b>${escapeHtml(point.name)}</b><br/><span>${escapeHtml(point.sub)}</span>`,
        { direction: 'top', offset: [0, -12] },
      )
      .on('click', () => emit('select', point))
      .addTo(markerLayer)
  }
}

function fit() {
  if (!map || !leaflet) return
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
    <el-alert v-if="error" :title="error" type="warning" :closable="false" />
    <div v-if="!ready && !error" class="map-loading">正在加载离线行政区底图…</div>
  </div>
</template>

<style scoped>
.resource-map-wrap {
  position: relative;
}
.resource-map {
  width: 100%;
  height: 440px;
  border-radius: 10px;
  overflow: hidden;
  background: #f4f8fe;
}
.map-loading {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  color: var(--el-text-color-secondary);
  font-size: 13px;
  pointer-events: none;
}
</style>

<style>
.resource-map-marker {
  background: transparent;
  border: none;
}
</style>
