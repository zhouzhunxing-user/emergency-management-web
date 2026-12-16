<script setup lang="ts">
import { computed, ref } from 'vue'
import BaseMap from '@/components/common/BaseMap.vue'
import type { ResourceMapPoint } from '@/types/resource'
import type { BaseMapMarker } from '@/types/visualization'

const props = defineProps<{ points: ResourceMapPoint[]; activeLayer: string }>()
const emit = defineEmits<{ select: [point: ResourceMapPoint] }>()

const mapRef = ref<InstanceType<typeof BaseMap>>()

const LAYER_STYLE: Record<string, { char: string; color: string; label: string }> = {
  material: { char: '物', color: '#38bdf8', label: '物资' },
  warehouse: { char: '仓', color: '#34d399', label: '仓库' },
  org: { char: '机', color: '#a78bfa', label: '机构' },
  team: { char: '队', color: '#fbbf24', label: '队伍' },
  vehicle: { char: '运', color: '#22d3ee', label: '运力' },
  expert: { char: '专', color: '#f472b6', label: '专家' },
}

const visiblePoints = computed(() =>
  props.points.filter((point) => !props.activeLayer || point.layer === props.activeLayer),
)

const markers = computed<BaseMapMarker[]>(() =>
  visiblePoints.value.map((point) => {
    const style = LAYER_STYLE[point.layer] || LAYER_STYLE.material
    const color = point.warn ? '#f59e0b' : style.color
    return {
      id: `${point.layer}-${point.id}`,
      lng: point.lng,
      lat: point.lat,
      shape: 'pin',
      color,
      html:
        `<span class="rm-pin${point.warn ? ' is-warn' : ''}" style="--rm-color:${color}">` +
        '<span class="rm-pin__pulse"></span>' +
        `<span class="rm-pin__dot">${style.char}</span>` +
        '</span>',
      tooltipHtml:
        `<div class="rm-tip__title">${escapeHtml(point.name)}</div>` +
        `<div class="rm-tip__sub">${escapeHtml(point.sub)}</div>` +
        `<div class="rm-tip__meta">${style.label}${point.warn ? ` · ${point.layer === 'warehouse' ? '仓库告警' : '库存预警'}` : ''}</div>`,
      data: point,
    }
  }),
)

function onSelect(marker: BaseMapMarker) {
  emit('select', marker.data as ResourceMapPoint)
}

function fit() {
  mapRef.value?.fit()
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
  <BaseMap ref="mapRef" theme="dark" :markers="markers" height="520px" @select="onSelect">
    <template #overlay>
      <div class="map-hud map-hud--tl">
        <span class="map-hud__dot" />
        <b>河北省 · 应急资源分布</b>
        <em>{{ visiblePoints.length }} 个点位</em>
      </div>
      <div class="map-hud map-hud--br">离线行政区划底图 · 非实时</div>
      <div class="map-corner map-corner--tl" />
      <div class="map-corner map-corner--tr" />
      <div class="map-corner map-corner--bl" />
      <div class="map-corner map-corner--br" />
    </template>
  </BaseMap>
</template>

<style scoped>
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
</style>

<style>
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
