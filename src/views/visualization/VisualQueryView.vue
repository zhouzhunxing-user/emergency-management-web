<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Download } from '@element-plus/icons-vue'
import type { EChartsOption } from 'echarts'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppKpiStrip from '@/components/common/AppKpiStrip.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppTableToolbar from '@/components/common/AppTableToolbar.vue'
import ChartPanel from '@/components/common/ChartPanel.vue'
import EventListDrawer from '@/components/visualization/EventListDrawer.vue'
import StatFilterBar from '@/components/visualization/StatFilterBar.vue'
import { THEME_COLORS, primaryRgba } from '@/config/theme'
import {
  exportStatExcel,
  getStatGroup,
  getStatSummary,
} from '@/api/visualization'
import { useAuthStore } from '@/stores/auth'
import {
  GROUP_BY_OPTIONS,
  defaultStatFilter,
  formatDate,
  formatMinutes,
  formatMoney,
  periodRange,
  saveBlob,
  toStatQuery,
} from '@/utils/visualization'
import type {
  EventStatQuery,
  StatFilter,
  StatGroupRow,
  StatSummary,
} from '@/types/visualization'

const authStore = useAuthStore()

const filter = ref<StatFilter>(defaultStatFilter())
const dimensionIndex = ref(0)
const loading = ref(false)
const exporting = ref(false)
const summary = ref<StatSummary | null>(null)
const rows = ref<StatGroupRow[]>([])
const drawerVisible = ref(false)
const drillQuery = ref<EventStatQuery>({})

const selected = computed(() => GROUP_BY_OPTIONS[dimensionIndex.value])
const canExport = computed(() => authStore.hasPermission('visual:export'))
const isEmpty = computed(() => !loading.value && rows.value.length === 0)

/** 图表类型自由切换：柱状图 / 折线图 / 饼图 */
const chartType = ref<'bar' | 'line' | 'pie'>('pie')

function defaultChartOf(index: number): 'bar' | 'line' | 'pie' {
  const chart = GROUP_BY_OPTIONS[index]?.chart
  return chart === 'line' ? 'line' : chart === 'bar' || chart === 'stack' ? 'bar' : 'pie'
}

function onDimensionChange() {
  chartType.value = defaultChartOf(dimensionIndex.value)
  void load()
}

/** 组合维度下按主维度聚合，供折线/饼图复用 */
const aggregatedRows = computed(() => {
  const map = new Map<string, number>()
  rows.value.forEach((row) => map.set(row.group, (map.get(row.group) || 0) + row.eventCount))
  return [...map.entries()].map(([group, eventCount]) => ({ group, eventCount }))
})

const kpiItems = computed(() => {
  const data = summary.value
  return [
    { label: '事件总数', value: data?.eventCount ?? 0, tone: 'primary' as const, hint: '当前筛选条件下的全部事件' },
    { label: '较大及以上', value: data?.majorCount ?? 0, tone: 'danger' as const, hint: 'Ⅰ级、Ⅱ级、Ⅲ级' },
    { label: '直接经济损失', value: formatMoney(data?.directLoss), hint: `样本 ${data?.lossSampleCount ?? 0} 起` },
    { label: '已核定处置成本', value: formatMoney(data?.disposalCost), hint: `样本 ${data?.costSampleCount ?? 0} 起` },
  ]
})

const chartOption = computed<EChartsOption>(() => {
  const dimension = selected.value
  if (chartType.value === 'pie') {
    return {
      tooltip: { trigger: 'item', formatter: '{b}：{c} 起（{d}%）' },
      legend: { orient: 'vertical', right: '6%', top: 'center', textStyle: { fontSize: 12 } },
      series: [
        {
          type: 'pie',
          radius: ['42%', '68%'],
          center: ['42%', '50%'],
          label: { show: false },
          itemStyle: { borderColor: '#fff', borderWidth: 2, borderRadius: 4 },
          data: aggregatedRows.value.map((row) => ({ name: row.group, value: row.eventCount })),
        },
      ],
    }
  }
  if (chartType.value === 'line') {
    return {
      tooltip: { trigger: 'axis' },
      grid: { left: 8, right: 16, top: 24, bottom: 8, containLabel: true },
      xAxis: {
        type: 'category',
        data: aggregatedRows.value.map((row) => row.group),
        axisLine: { lineStyle: { color: '#d7e0ec' } },
        axisLabel: { color: '#5c687a', fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        name: '起',
        splitLine: { lineStyle: { color: '#eff3f8' } },
        axisLabel: { color: '#5c687a', fontSize: 11 },
      },
      series: [
        {
          type: 'line',
          smooth: true,
          symbolSize: 6,
          data: aggregatedRows.value.map((row) => row.eventCount),
          itemStyle: { color: THEME_COLORS.primary },
          areaStyle: { color: primaryRgba(0.1) },
        },
      ],
    }
  }
  if (dimension.chart !== 'stack') {
    return {
      tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
      grid: { left: 8, right: 16, top: 24, bottom: 8, containLabel: true },
      xAxis: {
        type: 'category',
        data: aggregatedRows.value.map((row) => row.group),
        axisLine: { lineStyle: { color: '#d7e0ec' } },
        axisLabel: { color: '#5c687a', fontSize: 11, interval: 0, rotate: rows.value.length > 8 ? 30 : 0 },
      },
      yAxis: {
        type: 'value',
        name: '起',
        splitLine: { lineStyle: { color: '#eff3f8' } },
        axisLabel: { color: '#5c687a', fontSize: 11 },
      },
      series: [
        {
          type: 'bar',
          barMaxWidth: 26,
          data: aggregatedRows.value.map((row) => row.eventCount),
          itemStyle: { color: '#1668e3', borderRadius: [4, 4, 0, 0] },
        },
      ],
    }
  }
  const groups = [...new Set(rows.value.map((row) => row.group))]
  const subGroups = [...new Set(rows.value.map((row) => row.subGroup || '未分类'))]
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { data: subGroups, top: 0, textStyle: { fontSize: 11 } },
    grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
    xAxis: {
      type: 'category',
      data: groups,
      axisLine: { lineStyle: { color: '#d7e0ec' } },
      axisLabel: { color: '#5c687a', fontSize: 11, interval: 0, rotate: groups.length > 8 ? 30 : 0 },
    },
    yAxis: {
      type: 'value',
      name: '起',
      splitLine: { lineStyle: { color: '#eff3f8' } },
      axisLabel: { color: '#5c687a', fontSize: 11 },
    },
    series: subGroups.map((subGroup) => ({
      name: subGroup,
      type: 'bar',
      stack: 'total',
      barMaxWidth: 30,
      data: groups.map(
        (group) =>
          rows.value.find((row) => row.group === group && (row.subGroup || '未分类') === subGroup)
            ?.eventCount || 0,
      ),
    })),
  }
})

onMounted(() => void load())

function currentQuery(): EventStatQuery {
  const dimension = selected.value
  return toStatQuery(filter.value, {
    groupBy: dimension.value,
    granularity: dimension.granularity || 'MONTH',
  })
}

async function load() {
  loading.value = true
  const query = currentQuery()
  try {
    const [summaryData, groupRows] = await Promise.all([getStatSummary(query), getStatGroup(query)])
    summary.value = summaryData
    rows.value = groupRows
  } catch {
    summary.value = null
    rows.value = []
  } finally {
    loading.value = false
  }
}

function search() {
  void load()
}

function reset() {
  filter.value = defaultStatFilter()
  dimensionIndex.value = 0
  chartType.value = defaultChartOf(0)
  void load()
}

/** 时间桶下钻与用户已选期间取交集，避免跨出筛选范围 */
function narrowPeriod(query: EventStatQuery, range: { from: string; to: string } | null) {
  if (!range) return
  query.from = query.from && query.from > range.from ? query.from : range.from
  query.to = query.to && query.to < range.to ? query.to : range.to
}

function openRow(row: StatGroupRow) {
  const dimension = selected.value
  // 时段维度没有对应的事件筛选条件，不做误导性下钻
  if (dimension.value === 'HOUR') return
  const query = toStatQuery(filter.value)
  if (dimension.value === 'TYPE') {
    // 特殊分组走服务端哨兵，不能置 undefined，否则会变成查全量
    query.category = row.group === '未填写' ? '__EMPTY__' : row.group
  } else if (dimension.value === 'TIME') {
    narrowPeriod(query, periodRange(row.group, dimension.granularity || 'MONTH'))
  } else if (dimension.value === 'REGION') {
    query.region = row.group === '未填写' ? '__EMPTY__' : row.group
  } else if (dimension.value === 'LEVEL') {
    query.level = row.group === '未定级' ? '__UNGRADED__' : row.group
  } else if (dimension.value === 'TIME_TYPE') {
    narrowPeriod(query, periodRange(row.group, 'MONTH'))
    // TIME_TYPE 下 subGroup 恒为事件类别，null/'' 专指未填写类别，必须走哨兵而不是查全量
    query.category = row.subGroup && row.subGroup !== '未填写' ? row.subGroup : '__EMPTY__'
  } else if (dimension.value === 'REGION_LEVEL') {
    query.region = row.group === '未填写' ? '__EMPTY__' : row.group
    query.level = row.subGroup
      ? row.subGroup === '未定级'
        ? '__UNGRADED__'
        : row.subGroup
      : undefined
  } else {
    query.category = row.group === '未填写' ? '__EMPTY__' : row.group
    query.lossBand = row.subGroup || undefined
  }
  drillQuery.value = query
  drawerVisible.value = true
}

async function handleExport() {
  exporting.value = true
  try {
    const blob = await exportStatExcel(currentQuery())
    saveBlob(blob, `查询统计-${selected.value.label}-${formatDate(new Date())}.xlsx`)
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <section class="visual-page app-page--scroll">
    <AppPageHeader title="查询统计" />

    <section class="page-card overview-board">
      <div class="overview-board__filter">
        <StatFilterBar v-model="filter" :loading="loading" @search="search" @reset="reset">
          <template #extra>
            <el-select v-model="dimensionIndex" placeholder="统计维度" @change="onDimensionChange">
              <el-option
                v-for="(item, index) in GROUP_BY_OPTIONS"
                :key="`${item.value}-${item.granularity || ''}`"
                :label="item.label"
                :value="index"
              />
            </el-select>
          </template>
        </StatFilterBar>
      </div>
      <AppKpiStrip compact :items="kpiItems" class="overview-kpi-strip" />
    </section>

    <div v-if="isEmpty" class="page-card">
      <AppEmptyState description="当前统计维度下没有数据">
        <el-button @click="reset">清除筛选</el-button>
        <p class="empty-hint">可能的原因：统计期间内没有事件，或所选类别、等级、区域没有匹配记录。</p>
      </AppEmptyState>
    </div>

    <template v-else>
      <div class="page-card">
        <div class="section-head">
          <span>{{ selected.label }}汇总</span>
          <el-radio-group v-model="chartType" size="small" aria-label="图表类型">
            <el-radio-button value="bar">柱状图</el-radio-button>
            <el-radio-button value="line">折线图</el-radio-button>
            <el-radio-button value="pie">饼图</el-radio-button>
          </el-radio-group>
        </div>
        <ChartPanel :option="chartOption" height="280px" />
      </div>

      <div class="page-card">
        <div class="section-head">
          <span>统计结果</span>
          <span class="muted"
            >共 {{ rows.length }} 组{{
              selected.value === 'HOUR' ? '' : '，点击行查看事件明细'
            }}</span
          >
        </div>
        <AppTableToolbar :loading="loading" @refresh="load">
          <template #right>
            <el-button
              v-if="canExport"
              :icon="Download"
              :loading="exporting"
              @click="handleExport"
            >
              导出
            </el-button>
          </template>
        </AppTableToolbar>
        <el-table
          v-loading="loading"
          :data="rows"
          size="small"
          @row-click="openRow"
        >
          <template #empty>
            <AppEmptyState compact description="没有统计数据" />
          </template>
          <el-table-column prop="group" :label="selected.label.includes('时间') ? '期间' : '分组'" min-width="140" />
          <el-table-column v-if="rows.some((r) => r.subGroup)" label="子维度" width="120">
            <template #default="{ row }">{{ row.subGroup || '—' }}</template>
          </el-table-column>
          <el-table-column prop="eventCount" label="事件数" width="90" align="right" />
          <el-table-column prop="majorCount" label="较大及以上" width="110" align="right" />
          <el-table-column label="直接损失" width="120" align="right">
            <template #default="{ row }">{{ formatMoney(row.directLoss) }}</template>
          </el-table-column>
          <el-table-column label="处置成本" width="120" align="right">
            <template #default="{ row }">{{ formatMoney(row.disposalCost) }}</template>
          </el-table-column>
          <el-table-column label="平均上报" width="110" align="right">
            <template #default="{ row }">{{ formatMinutes(row.avgReportMinutes) }}</template>
          </el-table-column>
          <el-table-column label="平均处置" width="110" align="right">
            <template #default="{ row }">{{ formatMinutes(row.avgDisposeMinutes) }}</template>
          </el-table-column>
          <el-table-column prop="casualtyCount" label="伤亡人数" width="90" align="right" />
        </el-table>
      </div>
    </template>

    <EventListDrawer v-model="drawerVisible" :query="drillQuery" />
  </section>
</template>

<style scoped>
.visual-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.overview-board {
  padding: 0;
  overflow: hidden;
}

.overview-board__filter {
  padding: 8px 14px;
  border-bottom: 1px solid var(--line-3);
}

.overview-kpi-strip {
  border: 0;
  border-radius: 0;
  box-shadow: none;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
  color: var(--text-primary);
  font-size: 15px;
  font-weight: 600;
}

.muted {
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 400;
}

.empty-hint {
  margin-top: 12px;
  color: var(--text-muted);
  font-size: 12px;
}
</style>
