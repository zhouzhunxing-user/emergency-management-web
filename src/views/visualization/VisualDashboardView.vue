<script setup lang="ts">
import { formatDateTime } from '@/utils/format'
import { computed, onMounted, ref } from 'vue'
import { Refresh } from '@element-plus/icons-vue'
import { useRouter } from 'vue-router'
import type { EChartsOption } from 'echarts'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppKpiStrip from '@/components/common/AppKpiStrip.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppSkeleton from '@/components/common/AppSkeleton.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import ChartPanel from '@/components/common/ChartPanel.vue'
import EventListDrawer from '@/components/visualization/EventListDrawer.vue'
import StatFilterBar from '@/components/visualization/StatFilterBar.vue'
import { THEME_COLORS, primaryRgba } from '@/config/theme'
import {
  exportStatExcel,
  getRegionRisk,
  getStatGroup,
  getStatSummary,
  getStatTrend,
  getVisualPanorama,
  pageStatEvents,
} from '@/api/visualization'
import { useAuthStore } from '@/stores/auth'
import { flattenMenus } from '@/utils/menu'
import {
  defaultStatFilter,
  formatDate,
  formatMinutes,
  formatMoney,
  levelTone,
  riskTone,
  saveBlob,
  toStatQuery,
} from '@/utils/visualization'
import type {
  EventStatQuery,
  EventStatRow,
  StatFilter,
  StatGroupRow,
  StatRegionRisk,
  StatSummary,
  StatTrendPoint,
  VisualPanorama,
} from '@/types/visualization'

const router = useRouter()
const authStore = useAuthStore()

const filter = ref<StatFilter>(defaultStatFilter())
const loading = ref(false)
const exporting = ref(false)
const summary = ref<StatSummary | null>(null)
const panorama = ref<VisualPanorama>({})
const trend = ref<StatTrendPoint[]>([])
const typeGroups = ref<StatGroupRow[]>([])
const levelGroups = ref<StatGroupRow[]>([])
const regions = ref<StatRegionRisk[]>([])
const recentMajor = ref<EventStatRow[]>([])
const drawerVisible = ref(false)
const drillQuery = ref<EventStatQuery>({})

const canExport = computed(() => authStore.hasPermission('visual:export'))
/** 历史事件导入依赖业务配置页与其集成菜单，缺任一条件直接隐藏入 */
const canImportHistory = computed(
  () =>
    !authStore.readOnly &&
    flattenMenus(authStore.userInfo?.menus || []).some(({ node }) => node.route === '/config') &&
    authStore.hasPermission('emg:config:integration:view') &&
    authStore.hasPermission('emg:config:integration:import'),
)
const isEmpty = computed(() => !loading.value && (summary.value?.eventCount ?? 0) === 0)
/** 首次加载且尚无汇总数据时展示骨架屏；筛选刷新保留旧图表，仅表格走 loading */
const showSkeleton = computed(() => loading.value && !summary.value)

const kpiItems = computed(() => {
  const data = summary.value
  return [
    { label: '事件总数', value: data?.eventCount ?? 0, tone: 'primary' as const, hint: '按发生时间归入期间' },
    { label: '较大及以上', value: data?.majorCount ?? 0, tone: 'danger' as const, hint: 'Ⅰ级、Ⅱ级、Ⅲ级事件' },
    {
      label: '平均上报时长',
      value: formatMinutes(data?.avgReportMinutes),
      hint: `样本 ${data?.reportSampleCount ?? 0} 起，目标不超过 10 分钟`,
    },
    {
      label: '平均处置时长',
      value: formatMinutes(data?.avgDisposeMinutes),
      hint: `恢复通行减发生，样本 ${data?.disposeSampleCount ?? 0} 起`,
    },
    {
      label: '直接经济损失',
      value: formatMoney(data?.directLoss),
      tone: 'warning' as const,
      hint: `处置结果已登记 ${data?.lossSampleCount ?? 0} 起`,
    },
  ]
})

const trendOption = computed<EChartsOption>(() => ({
  tooltip: { trigger: 'axis' },
  legend: { data: ['事件总数', '较大及以上'], right: 0, top: 0, textStyle: { fontSize: 12 } },
  grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
  xAxis: {
    type: 'category',
    data: trend.value.map((item) => item.period),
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
      name: '事件总数',
      type: 'line',
      smooth: true,
      symbolSize: 6,
      data: trend.value.map((item) => item.eventCount),
      itemStyle: { color: THEME_COLORS.primary },
      areaStyle: { color: primaryRgba(0.1) },
    },
    {
      name: '较大及以上',
      type: 'line',
      smooth: true,
      symbolSize: 6,
      data: trend.value.map((item) => item.majorCount),
      itemStyle: { color: '#dc2626' },
    },
  ],
}))

const typeOption = computed<EChartsOption>(() => {
  const sorted = [...typeGroups.value].sort((left, right) => right.eventCount - left.eventCount)
  const top = sorted.slice(0, 6)
  const rest = sorted.slice(6)
  const restCount = rest.reduce((total, item) => total + item.eventCount, 0)
  const data = top.map((item) => ({ name: item.group, value: item.eventCount }))
  if (restCount > 0) {
    data.push({ name: '其他', value: restCount })
  }
  return {
    tooltip: { trigger: 'item', formatter: '{b}：{c} 起（{d}%）' },
    legend: { orient: 'vertical', right: 0, top: 'center', textStyle: { fontSize: 12 } },
    series: [
      {
        type: 'pie',
        radius: ['46%', '72%'],
        center: ['38%', '50%'],
        itemStyle: { borderColor: '#fff', borderWidth: 2, borderRadius: 4 },
        label: { show: false },
        data,
      },
    ],
  }
})

const regionOption = computed<EChartsOption>(() => {
  const rows = [...regions.value].reverse()
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 8, right: 40, top: 12, bottom: 8, containLabel: true },
    xAxis: {
      type: 'value',
      max: 100,
      splitLine: { lineStyle: { color: '#eff3f8' } },
      axisLabel: { color: '#5c687a', fontSize: 11 },
    },
    yAxis: {
      type: 'category',
      data: rows.map((item) => item.region),
      axisLine: { lineStyle: { color: '#d7e0ec' } },
      axisLabel: { color: '#5c687a', fontSize: 11 },
    },
    series: [
      {
        type: 'bar',
        barWidth: 12,
        label: { show: true, position: 'right', fontSize: 11, formatter: '{c}' },
        data: rows.map((item) => ({
          value: item.riskIndex,
          itemStyle: {
            color: item.riskLevel === '高风险' ? '#dc2626' : item.riskLevel === '中风险' ? '#d97706' : '#16a34a',
            borderRadius: [0, 6, 6, 0],
          },
        })),
      },
    ],
  }
})

const levelOption = computed<EChartsOption>(() => {
  const order = ['Ⅰ级', 'Ⅱ级', 'Ⅲ级', 'Ⅳ级', '未定级']
  const rows = order
    .map((level) => ({
      level,
      count: levelGroups.value.find((item) => item.group === level)?.eventCount || 0,
    }))
    .filter((item) => item.count > 0)
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 8, right: 12, top: 12, bottom: 8, containLabel: true },
    xAxis: {
      type: 'category',
      data: rows.map((item) => item.level),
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
        type: 'bar',
        barWidth: 22,
        data: rows.map((item) => ({
          value: item.count,
          itemStyle: {
            color:
              item.level === 'Ⅰ级'
                ? '#dc2626'
                : item.level === 'Ⅱ级'
                  ? '#d97706'
                  : item.level === 'Ⅲ级'
                    ? '#1668e3'
                    : '#94a3b8',
            borderRadius: [4, 4, 0, 0],
          },
        })),
      },
    ],
  }
})

const efficiencyOption = computed<EChartsOption>(() => ({
  tooltip: {
    trigger: 'axis',
    valueFormatter: (value) =>
      value === null || value === undefined || value === '' || value === '-'
        ? '—'
        : `${Number(value).toFixed(1)} 分钟`,
  },
  legend: { data: ['平均上报时长', '平均处置时长'], right: 0, top: 0, textStyle: { fontSize: 12 } },
  grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
  xAxis: {
    type: 'category',
    data: trend.value.map((item) => item.period),
    axisLine: { lineStyle: { color: '#d7e0ec' } },
    axisLabel: { color: '#5c687a', fontSize: 11 },
  },
  yAxis: {
    type: 'value',
    name: '分钟',
    splitLine: { lineStyle: { color: '#eff3f8' } },
    axisLabel: { color: '#5c687a', fontSize: 11 },
  },
  series: [
    {
      name: '平均上报时长',
      type: 'line',
      smooth: true,
      data: trend.value.map((item) => item.avgReportMinutes),
      itemStyle: { color: '#16a34a' },
      connectNulls: true,
    },
    {
      name: '平均处置时长',
      type: 'line',
      smooth: true,
      data: trend.value.map((item) => item.avgDisposeMinutes),
      itemStyle: { color: '#d97706' },
      connectNulls: true,
    },
  ],
}))

onMounted(() => {
  void load()
  void loadPanorama()
})

/** 应急资源与体系全景：跨模块指标独立容错，不影响态势主体 */
async function loadPanorama() {
  try {
    panorama.value = await getVisualPanorama()
  } catch {
    panorama.value = {}
  }
}

async function load() {
  loading.value = true
  const query = toStatQuery(filter.value)
  try {
    const [summaryData, trendData, typeData, levelData, regionData, recentPage] = await Promise.all([
      getStatSummary(query),
      getStatTrend(query),
      getStatGroup({ ...query, groupBy: 'TYPE' }),
      getStatGroup({ ...query, groupBy: 'LEVEL' }),
      getRegionRisk(query),
      pageStatEvents({ ...query, majorOnly: true }, 1, 5),
    ])
    summary.value = summaryData
    trend.value = trendData
    typeGroups.value = typeData
    levelGroups.value = levelData
    regions.value = regionData
    recentMajor.value = recentPage.records
  } catch {
    summary.value = null
    trend.value = []
    typeGroups.value = []
    levelGroups.value = []
    regions.value = []
    recentMajor.value = []
  } finally {
    loading.value = false
  }
}

function search() {
  void load()
}

function reset() {
  filter.value = defaultStatFilter()
  void load()
}

function openMajorDrawer(row: EventStatRow) {
  if (row.eventId && authStore.hasPermission('plan:trace:view')) {
    void router.push({ path: '/plan/trace', query: { eventId: String(row.eventId) } })
    return
  }
  drillQuery.value = {
    ...toStatQuery(filter.value),
    level: row.level || undefined,
  }
  drawerVisible.value = true
}

function openRegionDrawer(row: StatRegionRisk) {
  drillQuery.value = {
    ...toStatQuery(filter.value),
    region: row.region === '其他' ? '__OTHER__' : row.region === '未填写' ? '__EMPTY__' : row.region,
  }
  drawerVisible.value = true
}

async function handleExport() {
  exporting.value = true
  try {
    const blob = await exportStatExcel(toStatQuery(filter.value))
    saveBlob(blob, `综合态势统计-${formatDate(new Date())}.xlsx`)
  } finally {
    exporting.value = false
  }
}

function goImport() {
  void router.push({ path: '/config', query: { tab: 'integration' } })
}
</script>

<template>
  <section class="visual-page app-page--scroll">
    <AppPageHeader title="综合态势">
      <template #actions>
        <el-button :icon="Refresh" :loading="loading" circle title="刷新" aria-label="刷新" @click="load" />
        <el-button v-if="canExport" :loading="exporting" @click="handleExport">导出</el-button>
      </template>
    </AppPageHeader>

    <template v-if="showSkeleton">
      <AppSkeleton variant="kpi" :rows="5" />
      <div class="chart-grid">
        <AppSkeleton variant="card" :rows="4" />
        <AppSkeleton variant="card" :rows="4" />
      </div>
      <div class="chart-grid chart-grid--three">
        <AppSkeleton variant="card" :rows="3" />
        <AppSkeleton variant="card" :rows="3" />
        <AppSkeleton variant="card" :rows="3" />
      </div>
      <AppSkeleton variant="table" :rows="5" />
    </template>

    <template v-else>
    <section class="page-card overview-board">
      <div class="overview-board__filter">
        <StatFilterBar v-model="filter" :loading="loading" @search="search" @reset="reset" />
      </div>

      <div class="panorama-strip">
        <div class="panorama-strip__title">实时全景</div>
        <div class="panorama-item">
          <span>物资预警</span>
          <b class="is-warning">{{ panorama.materialWarningCount ?? 0 }}<small> 项</small></b>
        </div>
        <div class="panorama-item">
          <span>已审救援队伍</span>
          <b>{{ panorama.approvedTeamCount ?? 0 }}<small> 支</small></b>
        </div>
        <div class="panorama-item">
          <span>已发布预案</span>
          <b>{{ panorama.publishedPlanCount ?? 0 }}<small> 份</small></b>
        </div>
        <div class="panorama-item">
          <span>本年评估均分</span>
          <b :class="{ 'is-muted': panorama.yearAvgScore == null }">{{
            panorama.yearAvgScore == null ? '暂无' : Number(panorama.yearAvgScore).toFixed(1)
          }}</b>
          <small class="panorama-item__hint">{{ panorama.yearEvalCount ?? 0 }} 个任务</small>
        </div>
      </div>

      <AppKpiStrip compact :items="kpiItems" class="overview-kpi-strip" />
    </section>

    <div v-if="isEmpty" class="page-card">
      <AppEmptyState description="当前筛选条件下没有事件数据">
        <div class="empty-actions">
          <el-button @click="reset">清除筛选</el-button>
          <el-button v-if="canImportHistory" type="primary" @click="goImport">导入历史事件</el-button>
        </div>
        <p class="empty-hint">可能的原因：统计期间内没有事件，或所选类别、等级、区域没有匹配记录。</p>
      </AppEmptyState>
    </div>

    <template v-else>
      <div class="chart-grid">
        <div class="page-card chart-card chart-card--wide">
          <div class="section-head">
            <span>事件发生趋势</span>
            <span class="muted">按发生时间归入期间</span>
          </div>
          <ChartPanel :option="trendOption" height="260px" />
        </div>
        <div class="page-card chart-card">
          <div class="section-head">
            <span>事件类型构成</span>
            <span class="muted">数量最多的六类</span>
          </div>
          <ChartPanel :option="typeOption" height="260px" />
        </div>
      </div>

      <div class="chart-grid chart-grid--three">
        <div class="page-card chart-card">
          <div class="section-head">
            <span>区域风险排行</span>
            <span class="muted">风险指数最高 100</span>
          </div>
          <ChartPanel :option="regionOption" height="240px" />
        </div>
        <div class="page-card chart-card">
          <div class="section-head">
            <span>事件等级分布</span>
            <span class="muted">含未定级事件</span>
          </div>
          <ChartPanel :option="levelOption" height="240px" />
        </div>
        <div class="page-card chart-card">
          <div class="section-head">
            <span>近期较大及以上事件</span>
            <span class="muted">最近 {{ recentMajor.length }} 起</span>
          </div>
          <ul v-if="recentMajor.length" class="major-list">
            <li v-for="row in recentMajor" :key="row.eventId" @click="openMajorDrawer(row)">
              <div class="major-list__top">
                <AppStatusTag :status="row.level || '待确认'" :type="levelTone(row.level)" />
                <span class="major-list__time">{{ formatDateTime(row.occurredAt) }}</span>
              </div>
              <div class="major-list__title">{{ row.title }}</div>
              <div class="major-list__meta">{{ row.category }} · {{ row.region || '未填写区域' }}</div>
            </li>
          </ul>
          <AppEmptyState v-else compact description="期间内没有较大及以上事件" />
        </div>
      </div>

      <div class="page-card">
        <div class="section-head">
          <span>处置效率概览</span>
          <span class="muted">每月的平均上报时长与平均处置时长</span>
        </div>
        <ChartPanel :option="efficiencyOption" height="240px" />
      </div>

      <div class="page-card region-table-card">
        <div class="section-head">
          <span>区域风险明细</span>
          <span class="muted">点击“事件数”查看该区域事件</span>
        </div>
        <el-table v-loading="loading" :data="regions" size="small">
          <template #empty>
            <AppEmptyState compact description="暂无区域风险数据" />
          </template>
          <el-table-column prop="region" label="区域" min-width="120" />
          <el-table-column prop="eventCount" label="事件数" width="100">
            <template #default="{ row }">
              <el-button link type="primary" @click="openRegionDrawer(row)">{{ row.eventCount }}</el-button>
            </template>
          </el-table-column>
          <el-table-column prop="majorCount" label="较大及以上" width="110" />
          <el-table-column label="直接损失" width="120" align="right">
            <template #default="{ row }">{{ formatMoney(row.directLoss) }}</template>
          </el-table-column>
          <el-table-column prop="riskIndex" label="风险指数" width="100" align="right" />
          <el-table-column label="风险等级" width="100">
            <template #default="{ row }">
              <AppStatusTag :status="row.riskLevel" :type="riskTone(row.riskLevel)" />
            </template>
          </el-table-column>
          <el-table-column prop="topCategory" label="首要类别" width="130" />
        </el-table>
      </div>
    </template>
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

/* 查询 / 重置作为一组整体右对齐，避免重置按钮单独掉行到左侧 */
.overview-board__filter :deep(.app-filter-bar__actions) {
  margin-left: auto;
}

.overview-kpi-strip {
  border: 0;
  border-radius: 0;
  box-shadow: none;
}

.panorama-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0;
  padding: 4px 10px;
  border-bottom: 1px solid var(--line-3);
  background: #f9fbfe;
}

.panorama-strip__title {
  padding-right: 10px;
  color: var(--ink-3);
  font-size: 12px;
  font-weight: 600;
  line-height: 18px;
  white-space: nowrap;
}

.panorama-item {
  display: flex;
  min-width: 120px;
  flex: 1 1 0;
  align-items: baseline;
  gap: 6px;
  padding: 3px 12px;
  border-left: 1px solid var(--line-2);
}

.panorama-item span {
  color: var(--ink-3);
  font-size: 12px;
  white-space: nowrap;
}

.panorama-item b {
  color: var(--ink);
  font-family: var(--num-font);
  font-size: 16px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.panorama-item b.is-warning {
  color: var(--warning);
}

.panorama-item b.is-muted {
  color: var(--text-muted);
  font-size: 14px;
}

.panorama-item b small {
  font-size: 11px;
  font-weight: 500;
}

.panorama-item__hint {
  color: var(--text-muted);
  font-size: 11px;
}

.chart-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr);
  gap: 12px;
}

.chart-grid--three {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}

.chart-card {
  min-width: 0;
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

.major-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.major-list li {
  padding: 8px 0;
  border-bottom: 1px solid var(--line-3);
  cursor: pointer;
}

.major-list li:last-child {
  border-bottom: none;
}

.major-list li:hover .major-list__title {
  color: var(--primary);
}

.major-list__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.major-list__time {
  color: var(--text-muted);
  font-size: 12px;
}

.major-list__title {
  margin-top: 4px;
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 500;
}

.major-list__meta {
  margin-top: 2px;
  color: var(--text-muted);
  font-size: 12px;
}

.region-table-card {
  overflow: hidden;
}

.empty-actions {
  display: flex;
  justify-content: center;
  gap: 8px;
}

.empty-hint {
  margin-top: 12px;
  color: var(--text-muted);
  font-size: 12px;
}

@media (max-width: 1100px) {
  .chart-grid,
  .chart-grid--three {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
