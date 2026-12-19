<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Refresh } from '@element-plus/icons-vue'
import type { EChartsOption } from 'echarts'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppKpiStrip from '@/components/common/AppKpiStrip.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import ChartPanel from '@/components/common/ChartPanel.vue'
import { ElMessage } from 'element-plus'
import { analyzeVisual } from '@/api/visualization'
import {
  changeText,
  changeTone,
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
      axisLine: { lineStyle: { color: '#d8dfea' } },
      axisLabel: { color: '#5c687a', fontSize: 11, interval: 0, rotate: rows.length > 4 ? 20 : 0 },
    },
    yAxis: {
      type: 'value',
      name: '起',
      splitLine: { lineStyle: { color: '#eef1f6' } },
      axisLabel: { color: '#5c687a', fontSize: 11 },
    },
    series: [
      {
        name: '本期',
        type: 'bar',
        barMaxWidth: 26,
        data: rows.map((row) => row.currentCount),
        itemStyle: { color: '#1677ff', borderRadius: [4, 4, 0, 0] },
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
      itemStyle: { color: '#1677ff' },
      areaStyle: { color: 'rgba(22,119,255,0.08)' },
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
      axisLine: { lineStyle: { color: '#d8dfea' } },
      axisLabel: { color: '#5c687a', fontSize: 11 },
    },
    yAxis: {
      type: 'value',
      name: '起',
      splitLine: { lineStyle: { color: '#eef1f6' } },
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
    const from = new Date(`${fromText}T00:00:00`)
    const to = new Date(`${toText}T00:00:00`)
    from.setFullYear(from.getFullYear() - 1)
    to.setFullYear(to.getFullYear() - 1)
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
  rows.push(['对比指标', '本期', '基准期', '差值', '变化率', '新增'])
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
  rows.push(['趋势期间', '实际值', '预测值', '回归趋势值'])
  result.value.trend.forEach((point) =>
    rows.push([
      point.period,
      point.actual ?? '',
      point.forecast ?? '',
      point.regression ?? '',
    ]),
  )
  exportCsvFile(['分析导出'], rows, `数据分析-${formatDate(new Date())}.csv`)
}
</script>

<template>
  <section class="visual-page app-page--scroll">
    <AppPageHeader title="数据分析">
      <template #actions>
        <el-button :icon="Refresh" :loading="loading" circle title="刷新" @click="load" />
        <el-button
          v-if="authStore.hasPermission('visual:export')"
          :disabled="!result"
          @click="exportAnalysis"
          >导出分析结果</el-button
        >
      </template>
    </AppPageHeader>

    <div class="page-card">
      <AppFilterBar>
        <el-date-picker
          v-model="period"
          type="daterange"
          value-format="YYYY-MM-DD"
          :clearable="false"
          start-placeholder="当期开始"
          end-placeholder="当期结束"
          style="width: 260px"
        />
        <el-select v-model="baselineMode" style="width: 190px" @change="load">
          <el-option label="上一个同长度期间" value="PREVIOUS" />
          <el-option label="上一年度同期" value="YEAR_AGO" />
        </el-select>
        <el-select v-model="dimension" style="width: 140px" @change="load">
          <el-option v-for="item in dimensionOptions" :key="item.value" :label="item.label" :value="item.value" />
        </el-select>
        <template #actions>
          <el-button type="primary" :loading="loading" @click="load">查询</el-button>
          <el-button @click="reset">重置</el-button>
        </template>
      </AppFilterBar>
    </div>

    <AppKpiStrip v-if="result" :items="kpiItems" />

    <div class="page-card">
      <div class="section-head">
        <span>对比图</span>
        <span class="muted">按{{ dimensionOptions.find((item) => item.value === dimension)?.label }}分组，最多显示六组</span>
      </div>
      <ChartPanel v-if="result && result.groupCompare.length" :option="compareOption" height="280px" />
      <el-empty v-else :description="result ? '暂无统计数据' : '请选择分析周期后查询'" :image-size="60" />
    </div>

    <div class="page-card">
      <div class="section-head">
        <span>趋势与预测</span>
        <span class="muted">{{ result?.forecastMethod || '一次指数平滑（α=0.3）' }}</span>
      </div>
      <ChartPanel
        v-if="result?.trend?.some((item) => item.actual !== null)"
        :option="trendOption"
        height="280px"
      />
      <el-empty v-else :description="result ? '暂无统计数据' : '请选择分析周期后查询'" :image-size="60" />
      <p v-if="result?.trend?.some((item) => item.actual !== null)" class="chart-note">
        {{ trendNote }}
      </p>
      <p
        v-if="result?.trend?.some((item) => item.actual !== null) && result?.regression"
        class="chart-note regression-note"
      >
        线性回归研判：{{ result.regression.direction }}（月均变化
        {{ result.regression.slope > 0 ? '+' : '' }}{{ result.regression.slope }} 起/月，拟合度 R² =
        {{ result.regression.r2 }}，样本 {{ result.regression.sampleMonths }} 个月）
      </p>
    </div>

    <div v-if="result" class="two-column">
      <div class="page-card">
        <div class="section-head">
          <span>类型结构变化</span>
          <span class="muted">本期与基准期各类别占比</span>
        </div>
        <el-table :data="result.structure" size="small" empty-text="暂无结构数据">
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
        <el-table :data="result.regionTrend" size="small" empty-text="暂无区域数据">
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
      <el-empty v-else description="当前数据不足以生成结论" :image-size="60" />
    </div>

    <div v-if="result" class="page-card">
      <div class="section-head">
        <span>指标对比明细</span>
        <span class="muted">本期与基准期的数值、差值与变化率</span>
      </div>
      <el-table :data="result.metrics" size="small">
        <el-table-column prop="label" label="指标" min-width="140" />
        <el-table-column label="本期" width="130" align="right">
          <template #default="{ row }">{{ metricValue(row.currentValue, row.unit) }}</template>
        </el-table-column>
        <el-table-column label="基准期" width="130" align="right">
          <template #default="{ row }">{{ metricValue(row.baselineValue, row.unit) }}</template>
        </el-table-column>
        <el-table-column label="差值" width="110" align="right">
          <template #default="{ row }">{{ diffValue(row.diff) }}</template>
        </el-table-column>
        <el-table-column label="变化率" width="110" align="right">
          <template #default="{ row }">
            <el-tag size="small" :type="changeTone(row.changeRate)">{{ changeText(row) }}</el-tag>
          </template>
        </el-table-column>
      </el-table>
    </div>
  </section>
</template>

<style scoped>
.visual-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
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
  border-left: 3px solid var(--primary);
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
