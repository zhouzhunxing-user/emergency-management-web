<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as echarts from 'echarts/core'
import { HeatmapChart } from 'echarts/charts'
import { GeoComponent, TooltipComponent, VisualMapComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import type { EChartsOption } from 'echarts'
import type { GeoHeatPoint } from '@/types/visualization'

echarts.use([HeatmapChart, GeoComponent, TooltipComponent, VisualMapComponent, CanvasRenderer])

const props = withDefaults(
  defineProps<{
    points: GeoHeatPoint[]
    height?: string
  }>(),
  { height: '100%' },
)

const container = ref<HTMLDivElement | null>(null)
const error = ref('')
let chart: echarts.ECharts | null = null
let observer: ResizeObserver | null = null

const MAP_NAME = 'hebei-heat'

onMounted(async () => {
  try {
    await ensureGeo()
    if (!container.value) return
    chart = echarts.init(container.value)
    render()
    observer = new ResizeObserver(() => chart?.resize())
    observer.observe(container.value)
  } catch {
    error.value = '热力图底图资源加载失败'
  }
})

watch(
  () => props.points,
  () => render(),
  { deep: true },
)

onBeforeUnmount(() => {
  observer?.disconnect()
  chart?.dispose()
  chart = null
})

function ensureGeo() {
  if (echarts.getMap(MAP_NAME)) return Promise.resolve()
  if (window.HEBEI_GEO) {
    echarts.registerMap(MAP_NAME, window.HEBEI_GEO)
    return Promise.resolve()
  }
  return new Promise<void>((resolve, reject) => {
    const script = globalThis.document.createElement('script')
    script.src = '/map/hebei-geo.js'
    script.async = true
    script.onload = () => {
      if (window.HEBEI_GEO) {
        echarts.registerMap(MAP_NAME, window.HEBEI_GEO)
        resolve()
      } else {
        reject(new Error('底图资源缺失'))
      }
    }
    script.onerror = () => reject(new Error('底图资源加载失败'))
    globalThis.document.head.appendChild(script)
  })
}

function render() {
  if (!chart) return
  const valid = props.points.filter(
    (point) => Number.isFinite(point.lng) && Number.isFinite(point.lat),
  )
  const values = valid.map((point) => Number(point.value) || 0)
  const min = values.length ? Math.min(...values) : 0
  const rawMax = values.length ? Math.max(...values) : 1
  // 单点或同值时给 visualMap 一个有效区间，避免渐变失效
  const max = rawMax > min ? rawMax : min + 1
  const option: EChartsOption = {
    tooltip: {
      formatter: (params: unknown) => {
        const item = params as { name?: string; value?: [number, number, number] }
        const weight = item.value?.[2] ?? 0
        const point = valid.find((row) => row.name === item.name)
        return `${item.name || ''}<br/>事件权重：${weight} 起${point?.sub ? `<br/>${point.sub}` : ''}`
      },
    },
    geo: {
      map: MAP_NAME,
      roam: true,
      zoom: 1.05,
      itemStyle: {
        areaColor: '#f3f7fc',
        borderColor: '#c2d4e8',
        borderWidth: 1,
      },
      emphasis: {
        itemStyle: { areaColor: '#e8f2ff' },
        label: { show: false },
      },
    },
    visualMap: {
      min,
      max,
      calculable: true,
      orient: 'horizontal',
      left: 'center',
      bottom: 8,
      itemWidth: 12,
      itemHeight: 90,
      text: ['高', '低'],
      textStyle: { fontSize: 11, color: '#5c687a' },
      // 红-黄-绿连续渐变：权重越高越红
      inRange: { color: ['#16a34a', '#eab308', '#dc2626'] },
    },
    series: [
      {
        type: 'heatmap',
        coordinateSystem: 'geo',
        pointSize: 18,
        blurSize: 28,
        data: valid.map((point) => ({
          name: point.name,
          value: [Number(point.lng), Number(point.lat), Number(point.value) || 0],
        })),
      },
    ],
  }
  chart.setOption(option, true)
}
</script>

<template>
  <div class="geo-heat-map">
    <div ref="container" class="geo-heat-map__canvas" :style="{ height }" />
    <el-alert v-if="error" :title="error" type="warning" :closable="false" />
  </div>
</template>

<style scoped>
.geo-heat-map {
  display: flex;
  height: 100%;
  min-height: 0;
  flex-direction: column;
  gap: 8px;
}

.geo-heat-map__canvas {
  width: 100%;
  flex: 1 1 auto;
  min-height: 360px;
  border: 1px solid var(--border-light);
  border-radius: var(--r-card);
  background: linear-gradient(180deg, #fbfdff 0%, #eef4fb 100%);
}
</style>
