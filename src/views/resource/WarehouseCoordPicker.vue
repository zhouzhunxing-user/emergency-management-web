<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Delete, Location } from '@element-plus/icons-vue'
import MapCanvas from '@/components/common/MapCanvas.vue'
import { formatWarehouseCoord, normalizeCoord } from '@/utils/resource'
import type { BaseMapMarker } from '@/types/visualization'

/**
 * 公共地图选点弹窗：复用高德 AMap3D（2D 正射平面模式），点击地图实时预览坐标，确认后回传。
 * 物资仓库、区域坐标、突发事件与巡查点位共用，保证行为一致。
 */
const props = withDefaults(
  defineProps<{
    modelValue: boolean
    lng?: number | null
    lat?: number | null
    warehouseName?: string | null
    /** 弹窗标题前缀，默认按仓库坐标选点 */
    title?: string
    /** 选点主体名称，未传时回退仓库名称 */
    subjectName?: string | null
  }>(),
  {
    lng: null,
    lat: null,
    warehouseName: '',
    title: '仓库坐标选点',
    subjectName: null,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  confirm: [coords: { lng: number | null; lat: number | null }]
}>()

const mapRef = ref<InstanceType<typeof MapCanvas>>()
const previewLng = ref<number | null>(null)
const previewLat = ref<number | null>(null)
let focusTimer: number | undefined

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const hasPreview = computed(() => previewLng.value !== null && previewLat.value !== null)

/** 选点主体：优先 subjectName，兼容原 warehouseName 调用方 */
const subjectLabel = computed(() => (props.subjectName || props.warehouseName || '').trim())

const markers = computed<BaseMapMarker[]>(() => {
  if (!hasPreview.value) return []
  return [
    {
      id: 'warehouse-preview',
      lng: previewLng.value as number,
      lat: previewLat.value as number,
      shape: 'pin',
      color: '#0f9d76',
      html:
        '<span class="wcp-pin"><span class="wcp-pin__dot">仓</span></span>',
      label: subjectLabel.value || '选点坐标',
      sub: formatWarehouseCoord(previewLng.value, previewLat.value),
    },
  ]
})

function focusCurrentCoord() {
  if (!hasPreview.value) {
    mapRef.value?.fit()
    return
  }
  mapRef.value?.flyTo(previewLng.value as number, previewLat.value as number, 10)
}

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    previewLng.value = normalizeCoord(props.lng)
    previewLat.value = normalizeCoord(props.lat)
    // 兼容已加载完成时的再次打开（首次加载由 MapCanvas @ready 精准触发定位）
    if (focusTimer) window.clearTimeout(focusTimer)
    focusTimer = window.setTimeout(focusCurrentCoord, 200)
  },
)

onBeforeUnmount(() => {
  if (focusTimer) window.clearTimeout(focusTimer)
})

function onPick(coords: { lng: number; lat: number }) {
  previewLng.value = coords.lng
  previewLat.value = coords.lat
}

function confirmPick() {
  emit('confirm', { lng: previewLng.value, lat: previewLat.value })
  visible.value = false
}

function clearPick() {
  previewLng.value = null
  previewLat.value = null
  emit('confirm', { lng: null, lat: null })
  visible.value = false
}

defineExpose({ confirmPick })
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="subjectLabel ? `${title} · ${subjectLabel}` : title"
    width="760px"
    align-center
    destroy-on-close
    :close-on-click-modal="false"
    append-to-body
  >
    <div class="wcp-stage">
      <MapCanvas
        ref="mapRef"
        theme="light"
        height="380px"
        default-view-mode="2D"
        :show-mode-controls="false"
        :markers="markers"
        :fit-padding="[24, 24, 24, 24]"
        pick-coordinate
        @ready="focusCurrentCoord"
        @pick="onPick"
      />
    </div>
    <div class="wcp-hint">
      <el-icon aria-hidden="true"><Location /></el-icon>
      <span v-if="hasPreview" class="wcp-coord">
        经度 / 纬度 {{ formatWarehouseCoord(previewLng, previewLat) }}
      </span>
      <span v-else class="wcp-coord is-empty">点击地图任意位置拾取坐标</span>
    </div>
    <template #footer>
      <el-button :icon="Delete" :disabled="!hasPreview" @click="clearPick">清空坐标</el-button>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :disabled="!hasPreview" @click="confirmPick">确认坐标</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.wcp-stage {
  overflow: hidden;
  border: 1px solid var(--line-2);
  border-radius: 10px;
}

.wcp-hint {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 10px;
  color: var(--ink-3);
  font-size: 12.5px;
}

.wcp-coord {
  font-family: var(--num-font);
  font-variant-numeric: tabular-nums;
}

.wcp-coord.is-empty {
  color: var(--ink-4);
}
</style>

<style>
.wcp-pin {
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
}

.wcp-pin__dot {
  display: grid;
  width: 26px;
  height: 26px;
  place-items: center;
  border: 2px solid var(--success-ink);
  border-radius: 50%;
  background: rgb(255 255 255 / 96%);
  box-shadow:
    0 2px 8px rgb(15 23 42 / 20%),
    0 0 0 4px rgb(255 255 255 / 55%);
  color: var(--success-ink);
  font-size: 11px;
  font-weight: 700;
}
</style>
