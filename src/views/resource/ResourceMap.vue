<script setup lang="ts">
import { computed, ref } from 'vue'
import MapCanvas from '@/components/common/MapCanvas.vue'
import { RESOURCE_WARN_COLOR, resourceLayerStyle } from '@/config/resourceLayers'
import { isWarehouseSingleLayer, warehouseLayerCount, warehouseLayerSummary } from '@/utils/resource'
import type { WarehouseMapHub } from '@/types/resource'
import type { BaseMapMarker } from '@/types/visualization'

/**
 * 资源总览地图：以仓库为唯一坐标锚点，每个仓库只绘制一个主标点，
 * 单图层按仓聚合数量过滤，全部图层展示五类资源合计。
 */
const props = withDefaults(
  defineProps<{
    warehouses: WarehouseMapHub[]
    activeLayer: string
    activeWarehouseId?: number | null
  }>(),
  { activeWarehouseId: null },
)
const emit = defineEmits<{ select: [warehouse: WarehouseMapHub] }>()

const mapRef = ref<InstanceType<typeof MapCanvas>>()

/** 当前可见仓库：全部/仓库图层展示全部锚点，单图层仅展示该图层计数大于 0 的仓库 */
const visibleWarehouses = computed(() => {
  const layer = props.activeLayer
  if (!isWarehouseSingleLayer(layer)) return props.warehouses
  return props.warehouses.filter((item) => item.counts[layer] > 0)
})

const markers = computed<BaseMapMarker[]>(() =>
  visibleWarehouses.value.map((hub) => {
    const single = isWarehouseSingleLayer(props.activeLayer)
    const style = resourceLayerStyle(single ? props.activeLayer : 'warehouse')
    const warn = single ? props.activeLayer === 'material' && hub.counts.materialWarn > 0 : hub.warn
    const color = warn ? RESOURCE_WARN_COLOR : style.color
    const count = warehouseLayerCount(hub, props.activeLayer)
    const active = props.activeWarehouseId === hub.warehouseId
    return {
      id: hub.warehouseId,
      lng: hub.lng,
      lat: hub.lat,
      shape: 'pin',
      color,
      html:
        `<span class="rm-pin${warn ? ' is-warn' : ''}${active ? ' is-active' : ''}" style="--rm-color:${color}">` +
        (warn ? '<span class="rm-pin__pulse"></span>' : '') +
        `<span class="rm-pin__dot">${style.char}</span>` +
        (count > 0 ? `<span class="rm-pin__badge">${count}</span>` : '') +
        '</span>',
      tooltipHtml:
        `<div class="bm-tip__title">${escapeHtml(hub.warehouseName)}</div>` +
        `<div class="bm-tip__sub">${escapeHtml(hub.orgName)}</div>` +
        `<div class="bm-tip__meta"><i class="atlas-dot" style="background:${color}"></i>` +
        `${escapeHtml(warehouseLayerSummary(hub, props.activeLayer))}</div>`,
      data: hub,
    }
  }),
)

function onSelect(marker: BaseMapMarker) {
  emit('select', marker.data as WarehouseMapHub)
}

function fit() {
  mapRef.value?.resetView()
}

function focus(lng: number, lat: number, zoom = 9) {
  mapRef.value?.flyTo(lng, lat, zoom)
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

defineExpose({ fit, focus })
</script>

<template>
  <MapCanvas
    ref="mapRef"
    theme="light"
    :markers="markers"
    height="100%"
    :fit-padding="[68, 384, 34, 204]"
    fit-on-render
    @select="onSelect"
  />
</template>

<style>
.rm-pin {
  position: relative;
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
  transition: transform 0.15s ease;
}

.rm-pin__pulse {
  position: absolute;
  inset: 1px;
  border-radius: 50%;
  background: var(--rm-color);
  opacity: 0.28;
  animation: rm-pulse 2.4s ease-out infinite;
}

.rm-pin__dot {
  position: relative;
  display: grid;
  width: 26px;
  height: 26px;
  place-items: center;
  border: 2px solid var(--rm-color);
  border-radius: 50%;
  background: rgb(255 255 255 / 96%);
  box-shadow:
    0 2px 8px rgb(15 23 42 / 20%),
    0 0 0 4px rgb(255 255 255 / 55%);
  color: var(--rm-color);
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
  transition:
    transform 0.15s ease,
    box-shadow 0.15s ease,
    background-color 0.15s ease,
    color 0.15s ease;
}

.rm-pin__badge {
  position: absolute;
  top: -6px;
  right: -9px;
  display: grid;
  min-width: 17px;
  height: 17px;
  padding: 0 4px;
  place-items: center;
  border: 1.5px solid #fff;
  border-radius: 999px;
  background: var(--rm-color);
  box-shadow: 0 2px 6px rgb(15 23 42 / 26%);
  color: #fff;
  font-family: var(--num-font);
  font-size: 10px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1;
}

.rm-pin:hover .rm-pin__dot {
  transform: scale(1.1);
}

.rm-pin.is-active .rm-pin__dot {
  background: var(--rm-color);
  box-shadow:
    0 4px 12px rgb(15 23 42 / 28%),
    0 0 0 5px rgb(var(--primary-rgb) / 16%);
  color: #fff;
}

.rm-pin.is-warn .rm-pin__dot {
  background: #fff6f5;
}

.rm-pin.is-warn.is-active .rm-pin__dot {
  background: var(--rm-color);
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
</style>
