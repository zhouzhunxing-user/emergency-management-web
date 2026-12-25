<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Refresh, Search } from '@element-plus/icons-vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppKpiStrip from '@/components/common/AppKpiStrip.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppSkeleton from '@/components/common/AppSkeleton.vue'
import { formatDateTime } from '@/utils/format'
import AppPagination from '@/components/common/AppPagination.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import { getEvalOverview, pageEvalTasks } from '@/api/evaluation'
import { pageReports } from '@/api/visualization'
import type { Report } from '@/types/visualization'
import { reportStatusLabel, reportTypeLabel } from '@/utils/visualization'
import { useAuthStore } from '@/stores/auth'
import {
  EVAL_STATUS_LABELS,
  EVAL_TYPE_LABELS,
  VERIFY_STATUS_LABELS,
  scoreText,
  statusTone,
} from '@/utils/evaluation'
import { buildEvalPeriodOptions } from '@/utils/evalPeriod'
import type { EvalOverview, EvalTask } from '@/types/evaluation'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const readOnly = computed(() => authStore.readOnly)

const periodOptions = buildEvalPeriodOptions()
const filter = reactive({ period: '', evalType: '' })
const loading = ref(false)
const overview = ref<EvalOverview | null>(null)
/** 首次加载且尚无总览数据时展示骨架屏；筛选查询保留旧数据，仅表格/按钮走 loading */
const showSkeleton = computed(() => loading.value && !overview.value)
const todoTasks = ref<EvalTask[]>([])
const coverageTasks = ref<EvalTask[]>([])
const coveragePage = reactive({ page: 1, pageSize: 20, total: 0 })
const onlyOverdue = ref(false)
const recentReports = ref<Report[]>([])
/** 灾害损失卡片数据：直接消费后端聚合的已核定任务数与损失总额（万元） */
const lossSummary = computed<{ confirmed: number; total: number | null }>(() => {
  if (!canOpenType('LOSS')) {
    return { confirmed: 0, total: null }
  }
  return {
    confirmed: overview.value?.lossConfirmed ?? 0,
    total: overview.value?.lossTotalAmount ?? null,
  }
})

const typeOrder = ['SYSTEM', 'CAPABILITY', 'PLAN', 'EFFECT', 'LOSS']

const kpiItems = computed(() => {
  const improvement = overview.value?.improvementSummary
  return [
    { label: '已闭环事件', value: overview.value?.closedEvents ?? 0 },
    { label: '应评估事件', value: overview.value?.shouldEvaluate ?? 0 },
    {
      label: '处置效果覆盖率',
      value:
        overview.value?.coverageRate === null || overview.value?.coverageRate === undefined
          ? '—'
          : `${overview.value.coverageRate}%`,
      tone: 'primary' as const,
    },
    {
      label: '平均评估得分',
      value:
        overview.value?.avgScore === null || overview.value?.avgScore === undefined
          ? '—'
          : Number(overview.value.avgScore).toFixed(1),
      tone: 'success' as const,
    },
    {
      label: '改进整改闭环率',
      value:
        improvement?.closureRate === null || improvement?.closureRate === undefined
          ? '—'
          : `${improvement.closureRate}%`,
      tone: 'success' as const,
      hint: improvement
        ? `已完成 ${improvement.completed} / ${improvement.total}，逾期 ${improvement.overdue}`
        : '暂无转办整改任务',
    },
    { label: '逾期任务', value: overview.value?.overdue ?? 0, tone: 'danger' as const },
  ]
})

function todoReason(task: EvalTask) {
  if (task.overdue) return '已逾期'
  if (task.replayStatus === 'NONE') return '待过程再现'
  if (task.costStatus === 'PENDING' || task.lossStatus === 'PENDING') return '待核定'
  if (task.conclusion) return '待确认结果'
  return '待评分'
}

const todoRows = computed(() =>
  todoTasks.value
    .filter((task) => (filter.evalType ? task.evalType === filter.evalType : true))
    .filter((task) => (onlyOverdue.value ? task.overdue === true : true))
    .map((task) => ({ ...task, reason: todoReason(task) })),
)

/** 打开评估任务并带 taskId 定位参数。 */
function openTask(task: EvalTask) {
  if (!canOpenType(task.evalType)) {
    ElMessage.warning('没有该评估页面的访问权限，请联系管理员授权')
    return
  }
  void router.push({ path: taskPath(task), query: { taskId: String(task.taskId) } })
}

/** 查看报告：无报告菜单权时提示而非跳 403。 */
function openReport(row: Report) {
  if (
    !authStore.hasPermission('emg:visual:report:list') &&
    !authStore.hasPermission('visual:report:list')
  ) {
    ElMessage.warning('没有报告管理页面的访问权限，请联系管理员授权')
    return
  }
  void router.push({ path: '/visualization/reports', query: { reportId: String(row.reportId) } })
}

/** 各评估子页对应的菜单权限，未授权时不允许跳转，避免点开即 403。 */
const TARGET_PERMISSIONS: Record<string, string> = {
  SYSTEM: 'emg:evaluation:system:list',
  CAPABILITY: 'emg:evaluation:capability:list',
  PLAN: 'emg:evaluation:plan:list',
  EFFECT: 'emg:evaluation:effect:list',
  LOSS: 'emg:evaluation:loss:list',
}

function canOpenType(evalType: string) {
  const permission = TARGET_PERMISSIONS[evalType]
  return !permission || authStore.hasPermission(permission)
}

function taskPath(task: EvalTask) {
  return taskPathForType(task.evalType)
}

function taskPathForType(evalType: string) {
  return {
    SYSTEM: '/evaluation/system',
    CAPABILITY: '/evaluation/capability',
    PLAN: '/evaluation/plan',
    EFFECT: '/evaluation/effect',
    LOSS: '/evaluation/loss',
  }[evalType] || '/evaluation/overview'
}

onMounted(() => {
  if (route.query.overdue === '1') {
    onlyOverdue.value = true
  }
  void load()
})

// 工作台「评估任务已逾期」跳转带 ?overdue=1，页面内切换参数也要同步筛选
watch(
  () => route.query.overdue,
  (value) => {
    onlyOverdue.value = value === '1'
  },
)

watch(
  () => authStore.scopeVersion,
  () => void load(),
)

async function load() {
  loading.value = true
  try {
    const [summary, todoPage, reportPage] = await Promise.all([
      getEvalOverview(filter.period || undefined),
      pageEvalTasks({ page: 1, pageSize: 100, status: 'DRAFT', period: filter.period || undefined }),
      pageReports({ pageNum: 1, pageSize: 5 }),
    ])
    overview.value = summary
    todoTasks.value = todoPage.records
    recentReports.value = reportPage.records
    await loadCoverage()
  } catch {
    overview.value = null
    todoTasks.value = []
    coverageTasks.value = []
    coveragePage.total = 0
    recentReports.value = []
  } finally {
    loading.value = false
  }
}

/** 事件评估覆盖明细：服务端分页，每页 20 条。 */
async function loadCoverage() {
  const result = await pageEvalTasks({
    page: coveragePage.page,
    pageSize: coveragePage.pageSize,
    evalType: filter.evalType || 'EFFECT',
    period: filter.period || undefined,
  })
  coverageTasks.value = result.records
  coveragePage.total = result.total ?? 0
}

function onCoveragePageChange() {
  void loadCoverage()
}

/** 顶部查询：条件变化后回到第一页，避免停在越界页。 */
function onQuery() {
  coveragePage.page = 1
  void load()
}

function reset() {
  filter.period = ''
  filter.evalType = ''
  onlyOverdue.value = false
  coveragePage.page = 1
  void load()
}
</script>

<template>
  <section class="eval-page app-page--scroll">
    <AppPageHeader title="评估总览" />

    <ReadOnlyAlert v-if="readOnly" />

    <section class="page-card overview-board">
      <div class="overview-board__filter">
        <AppFilterBar actions-end>
          <el-select v-model="filter.period" placeholder="评估期间">
            <el-option label="全部期间" value="" />
            <el-option
              v-for="item in periodOptions"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
          <el-checkbox v-model="onlyOverdue">仅看逾期任务</el-checkbox>
          <el-select v-model="filter.evalType" placeholder="评估类型" clearable>
            <el-option
              v-for="type in typeOrder"
              :key="type"
              :label="EVAL_TYPE_LABELS[type]"
              :value="type"
            />
          </el-select>
          <template #actions>
            <el-button type="primary" :icon="Search" :loading="loading" @click="onQuery">查询</el-button>
            <el-button @click="reset">重置</el-button>
            <el-button :icon="Refresh" :loading="loading" circle title="刷新" aria-label="刷新" @click="load" />
          </template>
        </AppFilterBar>
      </div>

      <!-- 筛选区常驻，仅指标与卡片区在首次加载时切换为骨架屏 -->
      <template v-if="showSkeleton">
        <div class="overview-board__skeleton">
          <AppSkeleton variant="kpi" :rows="6" />
          <AppSkeleton variant="card" :rows="3" />
        </div>
      </template>

      <template v-else>
      <AppKpiStrip compact :items="kpiItems" class="overview-kpi-strip" />

      <div class="type-cards">
        <div
          v-for="type in filter.evalType ? [filter.evalType] : typeOrder"
          :key="type"
          class="type-card"
          :class="{ 'is-disabled': !canOpenType(type) }"
          @click="canOpenType(type) && router.push(taskPathForType(type))"
        >
          <div class="type-card__info">
            <div class="type-card__name">{{ EVAL_TYPE_LABELS[type] }}</div>
            <div class="type-card__meta">
              <template v-if="type === 'LOSS'">
                损失 {{ lossSummary.total == null ? '暂无核定' : `${lossSummary.total.toFixed(2)} 万` }}
              </template>
              <template v-else>已评估 {{ overview?.byType?.[type] ?? 0 }} 条</template>
            </div>
          </div>
          <div
            class="type-card__value"
            :class="{
              'is-muted':
                type === 'LOSS'
                  ? lossSummary.confirmed === 0
                  : scoreText(overview?.byTypeAvg?.[type]) === '—',
            }"
          >
            <template v-if="type === 'LOSS'">
              {{ lossSummary.confirmed }}<small> 条</small>
            </template>
            <template v-else>{{ scoreText(overview?.byTypeAvg?.[type]) }}</template>
          </div>
        </div>
      </div>
      </template>
    </section>

    <template v-if="showSkeleton">
      <AppSkeleton variant="table" :rows="4" />
      <AppSkeleton variant="table" :rows="5" />
    </template>

    <template v-else>
    <div v-if="(overview?.orgRankings?.length || 0) > 1" class="page-card">
      <div class="section-head">
        <span>分机构评估对比排行</span>
        <span class="muted">按评估均分倒序（无分机构排后），含下级视角自然展开</span>
      </div>
      <el-table v-loading="loading" :data="overview?.orgRankings || []" size="small">
        <el-table-column prop="orgName" label="机构" min-width="180" show-overflow-tooltip />
        <el-table-column prop="total" label="任务数" width="90" align="right" />
        <el-table-column prop="completed" label="已完成" width="90" align="right" />
        <el-table-column label="完成率" width="100" align="right">
          <template #default="{ row }">{{
            row.completionRate == null ? '—' : `${row.completionRate}%`
          }}</template>
        </el-table-column>
        <el-table-column label="均分" width="90" align="right">
          <template #default="{ row }">{{ scoreText(row.avgScore) }}</template>
        </el-table-column>
        <el-table-column label="逾期数" width="90" align="right">
          <template #default="{ row }">
            <span :class="{ 'text-danger': row.overdue > 0 }">{{ row.overdue }}</span>
          </template>
        </el-table-column>
        <template #empty>
          <AppEmptyState compact description="暂无分机构评估数据" />
        </template>
      </el-table>
    </div>

    <div class="page-card">
      <div class="section-head">
        <span>评估待办</span>
        <span class="muted">共 {{ todoRows.length }} 条</span>
      </div>
      <el-table v-loading="loading" :data="todoRows" size="small">
        <el-table-column prop="title" label="评估任务" min-width="240" show-overflow-tooltip />
        <el-table-column label="类型" width="140">
          <template #default="{ row }">{{ EVAL_TYPE_LABELS[row.evalType] || row.evalType }}</template>
        </el-table-column>
        <el-table-column label="状态" width="90" align="center">
          <template #default="{ row }">
            <AppStatusTag
              :status="EVAL_STATUS_LABELS[row.status] || row.status"
              :type="statusTone(row.status)"
            />
          </template>
        </el-table-column>
        <el-table-column label="待办原因" width="120" align="center">
          <template #default="{ row }">
            <AppStatusTag
              :status="row.reason"
              :type="row.reason === '已逾期' ? 'danger' : 'warning'"
            />
          </template>
        </el-table-column>
        <el-table-column prop="deadline" label="截止时间" width="160" />
        <el-table-column label="操作" width="80" fixed="right" align="center">
          <template #default="{ row }">
            <el-button link type="primary" @click="openTask(row)">办理</el-button>
          </template>
        </el-table-column>
        <template #empty>
          <AppEmptyState compact description="暂无待办评估任务" />
        </template>
      </el-table>
    </div>

    <div class="page-card">
      <div class="section-head">
        <span>事件评估覆盖明细</span>
        <span class="muted">处置效果评估与灾害损失核定状态</span>
      </div>
      <el-table v-loading="loading" :data="coverageTasks" size="small">
        <el-table-column prop="objectName" label="事件" min-width="220" show-overflow-tooltip />
        <el-table-column prop="eventLevel" label="级别" width="80" />
        <el-table-column label="结束时间" width="160">
          <template #default="{ row }">{{ formatDateTime(row.eventClosedAt) }}</template>
        </el-table-column>
        <el-table-column label="处置效果得分" width="130" align="right">
          <template #default="{ row }">{{ scoreText(row.totalScore) }}</template>
        </el-table-column>
        <el-table-column label="处置效果状态" width="120" align="center">
          <template #default="{ row }">
            <AppStatusTag
              :status="EVAL_STATUS_LABELS[row.status] || row.status"
              :type="statusTone(row.status)"
            />
          </template>
        </el-table-column>
        <el-table-column label="灾害损失核定" width="148">
          <template #default="{ row }">
            <AppStatusTag
              :status="VERIFY_STATUS_LABELS[row.relatedLossStatus] || '未建账'"
              :type="statusTone(row.relatedLossStatus || 'NONE')"
            />
          </template>
        </el-table-column>
        <el-table-column label="操作" width="90" fixed="right" align="center">
          <template #default="{ row }">
            <el-button link type="primary" @click="openTask(row)">查看</el-button>
          </template>
        </el-table-column>
        <template #empty>
          <AppEmptyState compact description="暂无事件评估任务" />
        </template>
      </el-table>
      <AppPagination
        v-if="coveragePage.total > 0"
        v-model:page="coveragePage.page"
        v-model:page-size="coveragePage.pageSize"
        :total="coveragePage.total"
        @change="onCoveragePageChange"
      />
    </div>

    <div class="page-card">
      <div class="section-head">
        <span>最近评估报告</span>
        <span class="muted">报告生成与归档在报告管理中查看</span>
      </div>
      <el-table
        v-if="recentReports.length"
        :data="recentReports"
        size="small"
      >
        <el-table-column prop="reportNo" label="报告编号" width="180" />
        <el-table-column prop="title" label="标题" min-width="220" show-overflow-tooltip />
        <el-table-column label="类型" width="170">
          <template #default="{ row }">{{ reportTypeLabel(row.reportType) }}</template>
        </el-table-column>
        <el-table-column label="状态" width="120" align="center">
          <template #default="{ row }">
            <AppStatusTag :status="reportStatusLabel(row.status)" :type="statusTone(row.status)" />
          </template>
        </el-table-column>
        <el-table-column label="更新时间" width="170">
          <template #default="{ row }">{{ formatDateTime(row.updateTime) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="80" fixed="right" align="center">
          <template #default="{ row }">
            <el-button link type="primary" @click="openReport(row)">查看</el-button>
          </template>
        </el-table-column>
      </el-table>
      <AppEmptyState v-else compact description="暂无评估报告" />
    </div>
    </template>
  </section>
</template>

<style scoped>
.eval-page {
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

/* 概览看板内骨架：去掉独立卡片投影，与看板容器融为一体 */
.overview-board__skeleton {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px 14px;
}

.overview-board__skeleton :deep(.sk-kpi),
.overview-board__skeleton :deep(.sk-card) {
  box-shadow: none;
}

.overview-kpi-strip {
  border: 0;
  border-bottom: 1px solid var(--line-3);
  border-radius: 0;
  box-shadow: none;
}

.type-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 1px;
  background: var(--line-3);
}

.type-card.is-disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.type-card {
  display: flex;
  min-height: 50px;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 14px;
  background: #fff;
  cursor: pointer;
  transition: background-color 0.14s ease;
}

.type-card:hover {
  background: var(--hover);
}

.type-card__info {
  min-width: 0;
}

.type-card__name {
  color: var(--ink-2);
  font-size: 12.5px;
  font-weight: 500;
  line-height: 18px;
}

.type-card__value {
  flex: none;
  color: var(--ink);
  font-family: var(--num-font);
  font-size: 18px;
  font-weight: 700;
  line-height: 22px;
  font-variant-numeric: tabular-nums;
}

.type-card__value.is-muted {
  color: var(--ink-4);
  font-weight: 600;
}

.type-card__value small {
  font-size: 11.5px;
  font-weight: 500;
}

.text-danger {
  color: var(--danger);
  font-weight: 600;
}

.type-card__meta {
  color: var(--ink-4);
  font-size: 11.5px;
  line-height: 16px;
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
</style>
