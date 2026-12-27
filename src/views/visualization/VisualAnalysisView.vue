<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Refresh, Search } from '@element-plus/icons-vue'
import type { EChartsOption } from 'echarts'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppKpiStrip from '@/components/common/AppKpiStrip.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import ChartPanel from '@/components/common/ChartPanel.vue'
import { ElMessage } from 'element-plus'
import { THEME_COLORS, primaryRgba } from '@/config/theme'
import { analyzeVisual } from '@/api/visualization'
import {
  changeText,
  endOfDay,
  formatDate,
  formatMoney,
  formatRate,
  startOfDay,
} from '@/utils/visualization'
import { exportCsvFile } from '@/utils/download'
import { useAuthStore } from '@/stores/auth'
import type { AnalysisResult, AnalysisRequest, MetricCompare } from '@/types/visualization'

const authStore = useAuthStore()
const currentYear = new Date().getFullYear()
const period = ref<[string, string]>([`${currentYear}-01-01`, formatDate(new Date())])
const baselineMode = ref<'PREVIOUS' | 'YEAR_AGO'>('PREVIOUS')
const dimension = ref<AnalysisRequest['dimension']>('TYPE')
const loading = ref(false)
const result = ref<AnalysisResult | null>(null)

const dimensionOptions: Array<{ label: string; value: AnalysisRequest['dimension'] }> = [
  { label: '事件类型', value: 'TYPE' },
  { label: '时间周期', value: 'TIME' },
  { label: '地域', value: 'REGION' },
  { label: '事件等级', value: 'LEVEL' },
  { label: '责任单位（下级机构）', value: 'ORG' },
  { label: '损失等级', value: 'LOSS' },
]

/** 指标值统一格式化：无样本（null/undefined）一律「—」，杜绝 null 分钟 / 0.0 分钟 */
function metricValue(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined) return '—'
  if (unit === '万元') return formatMoney(value)
  if (unit === '分钟') return `${Number(value).toFixed(1)} 分钟`
  return `${value} ${unit}`
}

/** 差值格式化：空值保持「—」，正数补 + 号 */
function diffValue(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return `${value > 0 ? '+' : ''}${value}`
}

const kpiItems = computed(() => {
  const metrics = result.value?.metrics || []
  return metrics.map((item: MetricCompare) => ({
    label: item.label,
    value: metricValue(item.currentValue, item.unit),
    tone:
      item.key === 'majorCount' || item.key === 'directLoss' || item.key === 'casualtyCount'
        ? ('danger' as const)
        : ('default' as const),
    hint: `基准期 ${metricValue(item.baselineValue, item.unit)}，变化 ${changeText(item)}`,
  }))
})

const compareOption = computed<EChartsOption>(() => {
  const rows = result.value?.groupCompare || []
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { data: ['本期', '基准期'], right: 0, top: 0, textStyle: { fontSize: 12 } },
    grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
    xAxis: {
      type: 'category',
      data: rows.map((row) => row.group),
      axisLine: { lineStyle: { color: '#d7e0ec' } },
      axisLabel: { color: '#5c687a', fontSize: 11, interval: 0, rotate: rows.length > 6 ? 20 : 0 },
    },
    yAxis: {
      type: 'value',
      name: '起',
      splitLine: { lineStyle: { color: '#eff3f8' } },
      axisLabel: { color: '#5c687a', fontSize: 11 },
    },
    series: [
      {
        name: '本期',
        type: 'bar',
        barMaxWidth: 26,
        data: rows.map((row) => row.currentCount),
        itemStyle: { color: '#1668e3', borderRadius: [4, 4, 0, 0] },
      },
      {
        name: '基准期',
        type: 'bar',
        barMaxWidth: 26,
        data: rows.map((row) => row.baselineCount),
        itemStyle: { color: '#bfd9ff', borderRadius: [4, 4, 0, 0] },
      },
    ],
  }
})

const trendOption = computed<EChartsOption>(() => {
  const rows = result.value?.trend || []
  // 找到最后一个实际值下标，把预测序列在衔接点填成同一个值，使实线与虚线相连
  let lastActualIdx = -1
  rows.forEach((row, index) => {
    if (row.actual !== null && row.actual !== undefined) lastActualIdx = index
  })
  const forecastData = rows.map((row, index) =>
    index === lastActualIdx ? row.actual : (row.forecast ?? null),
  )
  const bridgePeriod = lastActualIdx >= 0 ? rows[lastActualIdx].period : ''
  // 样本不足时后端不下发 regression，此时不画回归线也不改图例
  const hasRegression = rows.some((row) => row.regression !== null && row.regression !== undefined)
  const series: NonNullable<EChartsOption['series']> = [
    {
      name: '实际值',
      type: 'line',
      smooth: true,
      symbolSize: 5,
      data: rows.map((row) => row.actual),
      itemStyle: { color: THEME_COLORS.primary },
      areaStyle: { color: primaryRgba(0.08) },
    },
    {
      name: '预测值',
      type: 'line',
      smooth: true,
      symbolSize: 6,
      data: forecastData,
      itemStyle: { color: '#d97706' },
      lineStyle: { type: 'dashed', width: 2 },
      connectNulls: true,
    },
  ]
  if (hasRegression) {
    series.push({
      name: '线性回归趋势',
      type: 'line',
      smooth: false,
      symbol: 'none',
      data: rows.map((row) => row.regression ?? null),
      itemStyle: { color: '#10b981' },
      lineStyle: { type: 'dotted', width: 2 },
      connectNulls: true,
    })
  }
  return {
    tooltip: {
      trigger: 'axis',
      formatter: (params: unknown) => {
        const list = Array.isArray(params) ? params : [params]
        const first = list[0] as { axisValue?: string } | undefined
        const periodText = first?.axisValue || ''
        const lines = (list as { marker?: string; seriesName?: string; data?: unknown }[])
          .filter((item) => {
            // 衔接点只显示“实际值”，避免同一月份重复出现一条预测
            if (periodText === bridgePeriod && item.seriesName === '预测值') return false
            return item.data !== null && item.data !== undefined
          })
          .map((item) => `${item.marker || ''}${item.seriesName}：${item.data}`)
        return [periodText, ...lines].join('<br/>')
      },
    },
    legend: {
      data: hasRegression ? ['实际值', '预测值', '线性回归趋势'] : ['实际值', '预测值'],
      right: 0,
      top: 0,
      textStyle: { fontSize: 12 },
    },
    grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
    xAxis: {
      type: 'category',
      data: rows.map((row) => row.period),
      axisLine: { lineStyle: { color: '#d7e0ec' } },
      axisLabel: { color: '#5c687a', fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      name: '起',
      splitLine: { lineStyle: { color: '#eff3f8' } },
      axisLabel: { color: '#5c687a', fontSize: 11 },
    },
    series,
  }
})

/** 趋势图图注：没有回归数据时不提「绿色点划线」，避免图文不符 */
const trendNote = computed(() =>
  result.value?.regression
    ? '实线为最近二十四个月的实际事件数，虚线为未来三个月的预测值，绿色点划线为线性回归趋势线；预测值不等于实际结果，仅供研判参考。'
    : '实线为最近二十四个月的实际事件数，虚线为未来三个月的预测值；预测值不等于实际结果，仅供研判参考。',
)

onMounted(() => void load())

function shiftOneYearAgo(dateText: string) {
  const [y, m, d] = dateText.split('-').map(Number)
  const targetYear = y - 1
  const maxDay = new Date(targetYear, m, 0).getDate()
  return new Date(targetYear, m - 1, Math.min(d, maxDay))
}

function request(): AnalysisRequest | null {
  if (!period.value || period.value.length !== 2) {
    // 清空日期时直接阻断，避免 undefined 拼接出 Invalid Date 导致请求 400
    ElMessage.warning('请选择分析期间')
    return null
  }
  const [fromText, toText] = period.value
  const currentFrom = `${fromText} 00:00:00`
  const currentTo = `${toText} 23:59:59`
  let baselineFrom: string
  let baselineTo: string
  if (baselineMode.value === 'YEAR_AGO') {
    const from = shiftOneYearAgo(fromText)
    const to = shiftOneYearAgo(toText)
    baselineFrom = startOfDay(from)
    baselineTo = endOfDay(to)
  } else {
    const from = new Date(`${fromText}T00:00:00`)
    const to = new Date(`${toText}T00:00:00`)
    const days = Math.round((to.getTime() - from.getTime()) / 86400000) + 1
    const baseTo = new Date(from.getTime() - 86400000)
    const baseFrom = new Date(baseTo.getTime() - (days - 1) * 86400000)
    baselineFrom = startOfDay(baseFrom)
    baselineTo = endOfDay(baseTo)
  }
  return {
    currentFrom,
    currentTo,
    baselineFrom,
    baselineTo,
    dimension: dimension.value,
  }
}

async function load() {
  const payload = request()
  if (!payload) {
    return
  }
  loading.value = true
  try {
    result.value = await analyzeVisual(payload)
  } catch {
    result.value = null
  } finally {
    loading.value = false
  }
}

function reset() {
  period.value = [`${currentYear}-01-01`, formatDate(new Date())]
  baselineMode.value = 'PREVIOUS'
  dimension.value = 'TYPE'
  void load()
}

/** 导出对比指标与趋势预测明细 */
function exportAnalysis() {
  if (!result.value) {
    ElMessage.warning('请先查询分析结果再导出')
    return
  }
  const rows: unknown[][] = []
  result.value.metrics.forEach((item) =>
    rows.push([
      item.label,
      metricValue(item.currentValue, item.unit),
      metricValue(item.baselineValue, item.unit),
      diffValue(item.diff),
      item.changeRate == null ? '—' : `${item.changeRate}%`,
      item.newAdded ? '新增' : '',
    ]),
  )
  rows.push([])
  rows.push(['趋势期间', '实际值', '预测值', '回归趋势值', '', ''])
  result.value.trend.forEach((point) =>
    rows.push([
      point.period,
      point.actual ?? '',
      point.forecast ?? '',
      point.regression ?? '',
      '',
      '',
    ]),
  )
  if (result.value.shortTermForecast) {
    rows.push([])
    rows.push(['短期高发预测项', '内容', '', '', '', ''])
    const stf = result.value.shortTermForecast
    rows.push(['预测窗口', String(stf.horizon ?? '未来1-3个月'), '', '', '', ''])
    rows.push(['预计总量', String(stf.forecastTotal ?? '—'), '', '', '', ''])
    rows.push(['高发事件类型', Array.isArray(stf.topCategories) ? stf.topCategories.join('、') : '—', '', '', '', ''])
    rows.push(['高发区域', Array.isArray(stf.topRegions) ? stf.topRegions.join('、') : '—', '', '', '', ''])
    rows.push(['高发时段', Array.isArray(stf.peakHours) ? stf.peakHours.join('、') : '—', '', '', '', ''])
  }
  if (result.value.spatialDiffusion?.length) {
    rows.push([])
    rows.push(['空间扩散区域', '本期起数', '基准期起数', '本期占比', '趋势判定', '应对建议'])
    result.value.spatialDiffusion.forEach((item) =>
      rows.push([
        item.region,
        item.currentCount,
        item.baselineCount,
        item.currentShare == null ? '—' : `${item.currentShare}%`,
        item.status,
        item.advice,
      ]),
    )
  }
  exportCsvFile(
    ['对比指标', '本期', '基准期', '差值', '变化率', '新增'],
    rows,
    `数据分析-${formatDate(new Date())}.csv`,
  )
}
</script>

<template>
  <section class="visual-page app-page--scroll">
    <AppPageHeader title="数据分析">
      <template #actions>
        <el-button
          v-if="authStore.hasPermission('visual:export')"
          :disabled="!result"
          @click="exportAnalysis"
          >导出分析结果</el-button
        >
      </template>
    </AppPageHeader>

    <section class="page-card overview-board">
      <div class="overview-board__filter">
        <AppFilterBar actions-end>
          <el-date-picker
            v-model="period"
            type="daterange"
            value-format="YYYY-MM-DD"
            :clearable="false"
            start-placeholder="当期开始"
            end-placeholder="当期结束"
          />
          <el-select v-model="baselineMode" @change="load">
            <el-option label="上一个同长度期间" value="PREVIOUS" />
            <el-option label="上一年度同期" value="YEAR_AGO" />
          </el-select>
          <el-select v-model="dimension" @change="load">
            <el-option v-for="item in dimensionOptions" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
          <template #actions>
            <el-button type="primary" :icon="Search" :loading="loading" @click="load">查询</el-button>
            <el-button @click="reset">重置</el-button>
            <el-button :icon="Refresh" :loading="loading" circle title="刷新" aria-label="刷新" @click="load" />
          </template>
        </AppFilterBar>
      </div>
      <AppKpiStrip v-if="result" compact :items="kpiItems" class="overview-kpi-strip" />
    </section>

    <div class="page-card">
      <div class="section-head">
        <span>对比图</span>
        <span class="muted">按{{ dimensionOptions.find((item) => item.value === dimension)?.label }}分组，最多显示六组</span>
      </div>
      <ChartPanel v-if="result && result.groupCompare.length" :option="compareOption" height="280px" />
      <AppEmptyState v-else :description="result ? '暂无统计数据' : '请选择分析周期后查询'" />
    </div>

    <div class="page-card">
      <div class="section-head">
        <span>趋势与预测</span>
        <span class="muted">{{ result?.forecastMethod || '基于历史事件走势自动推演' }}</span>
      </div>
      <ChartPanel
        v-if="result?.trend?.some((item) => item.actual !== null)"
        :option="trendOption"
        height="280px"
      />
      <AppEmptyState v-else :description="result ? '暂无统计数据' : '请选择分析周期后查询'" />
      <p v-if="result?.trend?.some((item) => item.actual !== null)" class="chart-note">
        {{ trendNote }}
      </p>
      <p
        v-if="result?.trend?.some((item) => item.actual !== null) && result?.regression"
        class="chart-note regression-note"
      >
        趋势研判：{{ result.regression.direction }}（近 {{ result.regression.sampleMonths }} 个月月均变化
        {{ result.regression.slope > 0 ? '+' : '' }}{{ result.regression.slope }} 起，拟合度 R² =
        {{ result.regression.r2 }}）
      </p>
    </div>

    <div v-if="result?.shortTermForecast || result?.spatialDiffusion?.length" class="two-column">
      <div v-if="result.shortTermForecast" class="page-card">
        <div class="section-head">
          <span>短期高发预测</span>
          <span class="muted">{{ String(result.shortTermForecast.horizon || '未来 1-3 个月') }}</span>
        </div>
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="预计总起数">
            {{ result.shortTermForecast.forecastTotal ?? '—' }} 起
          </el-descriptions-item>
          <el-descriptions-item label="风险等级">
            {{ result.shortTermForecast.riskLevel || '平稳' }}
          </el-descriptions-item>
          <el-descriptions-item label="高发事件类型" :span="2">
            {{
              Array.isArray(result.shortTermForecast.topCategories) && result.shortTermForecast.topCategories.length
                ? result.shortTermForecast.topCategories.join('、')
                : '暂无明显集中类型'
            }}
          </el-descriptions-item>
          <el-descriptions-item label="高发区域" :span="2">
            {{
              Array.isArray(result.shortTermForecast.topRegions) && result.shortTermForecast.topRegions.length
                ? result.shortTermForecast.topRegions.join('、')
                : '暂无明显集中区域'
            }}
          </el-descriptions-item>
          <el-descriptions-item label="高发时段" :span="2">
            {{
              Array.isArray(result.shortTermForecast.peakHours) && result.shortTermForecast.peakHours.length
                ? result.shortTermForecast.peakHours.join('、')
                : '分布相对均衡'
            }}
          </el-descriptions-item>
        </el-descriptions>
      </div>

      <div v-if="result.spatialDiffusion?.length" class="page-card">
        <div class="section-head">
          <span>空间区域扩散趋势</span>
          <span class="muted">占比变动与应对提示</span>
        </div>
        <el-table :data="result.spatialDiffusion" size="small">
          <el-table-column prop="region" label="区域" min-width="96" />
          <el-table-column prop="currentCount" label="本期" width="66" align="right" />
          <el-table-column prop="baselineCount" label="基准" width="66" align="right" />
          <el-table-column label="占比变动" width="90" align="right">
            <template #default="{ row }">
              {{ row.shareChange == null ? '—' : `${row.shareChange > 0 ? '+' : ''}${row.shareChange}%` }}
            </template>
          </el-table-column>
          <el-table-column label="态势" width="88" align="center">
            <template #default="{ row }">
              <el-tag
                size="small"
                :type="row.status?.includes('扩散') || row.status?.includes('集中') ? 'warning' : 'info'"
              >
                {{ row.status }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="advice" label="提示" min-width="140" show-overflow-tooltip />
        </el-table>
      </div>
    </div>

    <div v-if="result" class="two-column">
      <div class="page-card">
        <div class="section-head">
          <span>类型结构变化</span>
          <span class="muted">本期与基准期各类别占比</span>
        </div>
        <el-table :data="result.structure" size="small">
          <template #empty>
            <AppEmptyState compact description="暂无结构数据" />
          </template>
          <el-table-column prop="group" label="事件类别" min-width="120" />
          <el-table-column label="本期占比" width="100" align="right">
            <template #default="{ row }">{{ formatRate(row.currentRate) }}</template>
          </el-table-column>
          <el-table-column label="基准期占比" width="110" align="right">
            <template #default="{ row }">{{ formatRate(row.baselineRate) }}</template>
          </el-table-column>
          <el-table-column label="标记" width="90">
            <template #default="{ row }">
              <el-tag v-if="row.newType" size="small" type="warning">新类型</el-tag>
              <span v-else class="muted">—</span>
            </template>
          </el-table-column>
        </el-table>
      </div>

      <div class="page-card">
        <div class="section-head">
          <span>区域风险趋势</span>
          <span class="muted">与基准期相比，升降 10 及以上视为加剧或缓解</span>
        </div>
        <el-table :data="result.regionTrend" size="small">
          <template #empty>
            <AppEmptyState compact description="暂无区域数据" />
          </template>
          <el-table-column prop="region" label="区域" min-width="100" />
          <el-table-column prop="currentRisk" label="本期风险" width="90" align="right" />
          <el-table-column prop="baselineRisk" label="基准期" width="90" align="right" />
          <el-table-column label="变化" width="80" align="right">
            <template #default="{ row }">
              {{ Number(row.change) > 0 ? '+' : '' }}{{ row.change }}
            </template>
          </el-table-column>
          <el-table-column label="趋势" width="90">
            <template #default="{ row }">
              <AppStatusTag
                :status="row.trend"
                :type="row.trend === '风险加剧' ? 'danger' : row.trend === '风险缓解' ? 'success' : 'info'"
              />
            </template>
          </el-table-column>
        </el-table>
      </div>
    </div>

    <div v-if="result" class="page-card conclusion-card">
      <div class="section-head">
        <span>分析结论</span>
        <span class="muted">按事件数量、上升速度、区域风险与新类型自动生成</span>
      </div>
      <ol v-if="result.conclusions.length" class="conclusion-list">
        <li v-for="(item, index) in result.conclusions" :key="index">{{ item }}</li>
      </ol>
      <AppEmptyState v-else description="当前数据不足以生成结论" />
    </div>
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

.two-column {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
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

.chart-note {
  margin: 8px 0 0;
  color: var(--text-muted);
  font-size: 12px;
}

.regression-note {
  color: #0f766e;
}

.conclusion-card {
  background: #fcfdfe;
}

.conclusion-list {
  margin: 0;
  padding-left: 20px;
  color: var(--text-regular);
  font-size: 13px;
  line-height: 24px;
}

@media (max-width: 1100px) {
  .two-column {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
