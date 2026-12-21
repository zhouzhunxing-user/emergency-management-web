<script setup lang="ts">
import { computed, ref } from 'vue'
import MapCanvas from '@/components/common/MapCanvas.vue'
import { RESOURCE_WARN_COLOR, resourceLayerStyle } from '@/config/resourceLayers'
import type { ResourceMapPoint } from '@/types/resource'
import type { BaseMapMarker } from '@/types/visualization'

const props = withDefaults(
  defineProps<{
    points: ResourceMapPoint[]
    activeLayer: string
    activeId?: string
  }>(),
  { activeId: '' },
)
const emit = defineEmits<{ select: [point: ResourceMapPoint] }>()

const mapRef = ref<InstanceType<typeof MapCanvas>>()

const visiblePoints = computed(() =>
  props.points.filter((point) => !props.activeLayer || point.layer === props.activeLayer),
)

function pointKey(point: ResourceMapPoint) {
  return `${point.layer}-${point.id}`
}

/** 同一坐标有多个点位时按像素扇形错开，避免完全重叠 */
function spreadOffsets(points: ResourceMapPoint[]) {
  const groups = new Map<string, ResourceMapPoint[]>()
  for (const point of points) {
    const key = `${Number(point.lng).toFixed(4)},${Number(point.lat).toFixed(4)}`
    const list = groups.get(key) || []
    list.push(point)
    groups.set(key, list)
  }
  const offsets = new Map<string, [number, number]>()
  for (const list of groups.values()) {
    if (list.length === 1) {
      offsets.set(pointKey(list[0]), [0, 0])
      continue
    }
    list.forEach((point, index) => {
      const angle = (Math.PI * 2 * index) / list.length - Math.PI / 2
      const radius = list.length === 2 ? 17 : 20
      offsets.set(pointKey(point), [
        Math.round(Math.cos(angle) * radius),
        Math.round(Math.sin(angle) * radius),
      ])
    })
  }
  return offsets
}

const markers = computed<BaseMapMarker[]>(() => {
  const offsets = spreadOffsets(visiblePoints.value)
  return visiblePoints.value.map((point) => {
    const style = resourceLayerStyle(point.layer)
    const color = point.warn ? RESOURCE_WARN_COLOR : style.color
    const key = pointKey(point)
    const [dx, dy] = offsets.get(key) || [0, 0]
    const active = props.activeId === key
    const warnText = point.warn
      ? point.layer === 'warehouse'
        ? '仓库告警'
        : '库存预警'
      : ''
    return {
      id: key,
      lng: point.lng,
      lat: point.lat,
      shape: 'pin',
      color,
      html:
        `<span class="rm-pin${point.warn ? ' is-warn' : ''}${active ? ' is-active' : ''}" ` +
        `style="--rm-color:${color};transform:translate(${dx}px, ${dy}px)">` +
        (point.warn ? '<span class="rm-pin__pulse"></span>' : '') +
        `<span class="rm-pin__dot">${style.char}</span>` +
        '</span>',
      tooltipHtml:
        `<div class="bm-tip__title">${escapeHtml(point.name)}</div>` +
        `<div class="bm-tip__sub">${escapeHtml(point.sub)}</div>` +
        `<div class="bm-tip__meta"><i class="atlas-dot" style="background:${color}"></i>${style.label}${warnText ? ` · ${warnText}` : ''}</div>`,
      data: point,
    }
  })
})

function onSelect(marker: BaseMapMarker) {
  emit('select', marker.data as ResourceMapPoint)
}

function fit() {
  mapRef.value?.fit()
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
    :fit-padding="[76, 350, 36, 206]"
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

.rm-pin:hover .rm-pin__dot {
  transform: scale(1.1);
}

.rm-pin.is-active .rm-pin__dot {
  background: var(--rm-color);
  box-shadow:
    0 4px 12px rgb(15 23 42 / 28%),
    0 0 0 5px rgb(22 119 255 / 16%);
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
