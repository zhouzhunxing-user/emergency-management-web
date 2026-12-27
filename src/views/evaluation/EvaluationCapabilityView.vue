<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowDown, Download, Plus, Refresh, Search } from '@element-plus/icons-vue'
import type { EChartsOption } from 'echarts'
import {
  addEvalTask,
  calculateEvalTask,
  cancelEvalTask,
  confirmEvalTask,
  deleteEvalTask,
  downloadEvalTask,
  generateEvalReport,
  getEvalReport,
  getEvalTaskDetail,
  getPreviousEvalTask,
  pageEvalTasks,
  revokeEvalTask,
  saveEvalScores,
} from '@/api/evaluation'
import { generateReport as createSpecialtyReport } from '@/api/visualization'
import { useAuthStore } from '@/stores/auth'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import ChartPanel from '@/components/common/ChartPanel.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import EvaluationWorkspace from '@/components/evaluation/EvaluationWorkspace.vue'
import ImprovementDialog from '@/components/evaluation/ImprovementDialog.vue'
import ScoreTable from '@/components/evaluation/ScoreTable.vue'
import { EVAL_STATUS_LABELS, periodText, scoreText, statusTone } from '@/utils/evaluation'
import { buildEvalPeriodOptions, defaultEvalPeriod } from '@/utils/evalPeriod'
import type {
  EvalIndicatorNode,
  EvalScore,
  EvalScoreInput,
  EvalTask,
  EvalTaskDetail,
} from '@/types/evaluation'
import { downloadBlob } from '@/utils/download'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const readOnly = computed(() => authStore.readOnly)
const filter = reactive({ period: '', status: '', keyword: '' })
const tasks = ref<EvalTask[]>([])
const taskPage = reactive({ page: 1, pageSize: 20, total: 0 })
const loading = ref(false)
const selectedId = ref<number>()
const detail = ref<EvalTaskDetail | null>(null)
const previousTask = ref<EvalTask | null>(null)
const previousScores = ref<Map<number, EvalScore>>(new Map())
const conclusion = ref('')
const problems = ref('')
const suggestions = ref('')
const dirty = ref(false)
const saving = ref(false)
const activeDimensionId = ref<number>()

const editable = computed(() => detail.value?.editable === true && !readOnly.value)
const canScore = computed(() => !readOnly.value && authStore.hasPermission('eval:task:score'))
const canConfirm = computed(() => !readOnly.value && authStore.hasPermission('eval:task:confirm'))
const canExport = computed(() => authStore.hasPermission('eval:export'))
const canReport = computed(() => !readOnly.value && authStore.hasPermission('eval:report:generate'))
const canViewReport = computed(
  () =>
    authStore.hasPermission('visual:report:list') ||
    authStore.hasPermission('emg:visual:report:list'),
)
const lastReportId = ref<number>()
const currentReportId = computed(
  () => lastReportId.value ?? detail.value?.task.reportId ?? undefined,
)
const improvementVisible = ref(false)
const dimensions = computed(() => detail.value?.dimensions ?? [])
const activeDimensions = computed(() =>
  activeDimensionId.value
    ? dimensions.value.filter((item) => item.indicatorId === activeDimensionId.value)
    : dimensions.value,
)

const createVisible = ref(false)
const createPeriod = ref(defaultEvalPeriod())
/** 半年评估期间候选 */
const periodOptions = buildEvalPeriodOptions()

onMounted(async () => {
  await loadTasks()
  void locateFromRoute()
})

watch(
  () => route.query.taskId,
  () => void locateFromRoute(),
)

watch(
  () => authStore.scopeVersion,
  () => {
    selectedId.value = undefined
    detail.value = null
    lastReportId.value = undefined
    void loadTasks()
  },
)

/** 站内信/总览带 taskId 进入时定位任务；列表没拉到就直接按 ID 加载详情并完整回填表单。 */
async function locateFromRoute() {
  const taskId = Number(route.query.taskId)
  if (!taskId || selectedId.value === taskId) return
  const target = tasks.value.find((item) => item.taskId === taskId)
  if (target) {
    await selectTask(target, true)
    return
  }
  await loadDetail(taskId)
}

function dimensionScore(dimension: EvalIndicatorNode) {
  const children = dimension.children ?? []
  const applicable = children.filter(
    (item) =>
      item.score &&
      item.score.notApplicable !== 1 &&
      item.score.score !== null &&
      item.score.score !== undefined,
  )
  const weight = applicable.reduce((sum, item) => sum + Number(item.weight || 0), 0)
  if (!applicable.length || !weight) return null
  return (
    applicable.reduce(
      (sum, item) => sum + Number(item.score?.score ?? 0) * Number(item.weight || 0),
      0,
    ) / weight
  )
}

function previousDimensionScore(dimension: EvalIndicatorNode) {
  const children = dimension.children ?? []
  const applicable = children.filter((item) => {
    const score = previousScores.value.get(item.indicatorId)
    return score && score.notApplicable !== 1 && score.score !== null && score.score !== undefined
  })
  const weight = applicable.reduce((sum, item) => sum + Number(item.weight || 0), 0)
  if (!applicable.length || !weight) return 0
  return (
    applicable.reduce(
      (sum, item) =>
        sum + Number(previousScores.value.get(item.indicatorId)?.score ?? 0) * Number(item.weight || 0),
      0,
    ) / weight
  )
}

function scoreToneColor(val?: number | null) {
  if (val === null || val === undefined) return '#94a3b8'
  const num = Number(val)
  if (num >= 90) return '#16a34a'
  if (num >= 75) return 'var(--primary)'
  if (num >= 50) return '#d97706'
  if (num > 0) return '#dc2626'
  return '#94a3b8'
}

function gradeTagType(grade?: string | null): 'success' | 'primary' | 'warning' | 'danger' | 'info' {
  if (!grade) return 'info'
  if (['优秀', '良好'].includes(grade)) return 'success'
  if (['合格', '达标'].includes(grade)) return 'primary'
  if (['待提升', '基本合格'].includes(grade)) return 'warning'
  return 'danger'
}

function progressWidth(val?: number | null) {
  if (val === null || val === undefined) return '0%'
  return `${Math.max(0, Math.min(100, Number(val)))}%`
}

const hasRadarData = computed(() =>
  dimensions.value.some((item) => scoreText(dimensionScore(item)) !== '—'),
)

const radarOption = computed<EChartsOption>(() => {
  const series: Array<{
    value: number[]
    name: string
    symbolSize?: number
    lineStyle?: object
    itemStyle?: object
    areaStyle?: object
  }> = [
    {
      value: dimensions.value.map((item) =>
        Number(scoreText(dimensionScore(item)) === '—' ? 0 : dimensionScore(item)),
      ),
      name: '本期',
      symbolSize: 6,
      lineStyle: { color: '#1668e3', width: 2 },
      itemStyle: { color: '#1668e3' },
      areaStyle: { color: 'rgba(22, 104, 227, 0.16)' },
    },
  ]
  if (previousTask.value) {
    series.push({
      value: dimensions.value.map((item) => Number(previousDimensionScore(item).toFixed(1))),
      name: '上期',
      symbolSize: 4,
      lineStyle: { color: '#94a3b8', width: 1.5, type: 'dashed' },
      itemStyle: { color: '#94a3b8' },
      areaStyle: { color: 'rgba(148, 163, 184, 0.08)' },
    })
  }
  return {
    tooltip: { confine: true },
    legend: {
      show: Boolean(previousTask.value),
      top: 0,
      right: 0,
      itemWidth: 10,
      itemHeight: 10,
      data: previousTask.value ? ['本期', '上期'] : ['本期'],
    },
    radar: {
      center: ['50%', '54%'],
      radius: '62%',
      axisNameGap: 10,
      axisName: { color: '#4b5563', fontSize: 12 },
      splitLine: { lineStyle: { color: '#e5ebf3' } },
      splitArea: { areaStyle: { color: ['transparent'] } },
      axisLine: { lineStyle: { color: '#e5ebf3' } },
      indicator: dimensions.value.map((item) => ({ name: item.indicatorName, max: 100 })),
    },
    series: [{ type: 'radar', data: series }],
  }
})

const changeText = computed(() => {
  if (
    detail.value?.task.totalScore === null ||
    detail.value?.task.totalScore === undefined ||
    previousTask.value?.totalScore === null ||
    previousTask.value?.totalScore === undefined
  ) {
    return '—'
  }
  const diff = Number(detail.value.task.totalScore) - Number(previousTask.value.totalScore)
  return `${diff > 0 ? '+' : ''}${diff.toFixed(1)}`
})

async function loadTasks() {
  loading.value = true
  try {
    const result = await pageEvalTasks({
      page: taskPage.page,
      pageSize: taskPage.pageSize,
      evalType: 'CAPABILITY',
      period: filter.period || undefined,
      status: filter.status || undefined,
      keyword: filter.keyword || undefined,
    })
    tasks.value = result.records
    taskPage.total = result.total ?? 0
    if (!tasks.value.length) {
      selectedId.value = undefined
      detail.value = null
      return
    }
    const current = tasks.value.find((item) => item.taskId === selectedId.value)
    await selectTask(current ?? tasks.value[0], true)
  } catch {
    tasks.value = []
    taskPage.total = 0
  } finally {
    loading.value = false
  }
}

/** 分页切换：按新页重拉任务并自动选中首条。 */
function onTaskPageChange() {
  selectedId.value = undefined
  void loadTasks()
}

/** 查询条件变化后回到第一页，避免停在越界页。 */
function searchTasks() {
  taskPage.page = 1
  void loadTasks()
}

async function selectTask(task: EvalTask, force = false) {
  if (!force && dirty.value) {
    const leave = await ElMessageBox.confirm('当前评估有未保存内容，确认切换任务？', '未保存提示', {
      type: 'warning',
    }).catch(() => false)
    if (!leave) return
  }
  await loadDetail(task.taskId!)
}

/** 按任务ID加载详情并统一回填页面表单、维度页签与上期对比。 */
async function loadDetail(taskId: number) {
  selectedId.value = taskId
  lastReportId.value = undefined
  try {
    const data = await getEvalTaskDetail(taskId)
    applyDetail(data)
    const prev = await getPreviousEvalTask(taskId)
    previousTask.value = prev.task ?? null
    previousScores.value = new Map(
      ((prev.scores as EvalScore[] | undefined) ?? []).map((item) => [item.indicatorId, item]),
    )
  } catch {
    detail.value = null
  }
}

/** 详情统一回填：结论/问题/建议、当前维度页签与未保存标记同步刷新。 */
function applyDetail(data: EvalTaskDetail) {
  detail.value = data
  conclusion.value = data.task.conclusion ?? ''
  problems.value = data.task.problems ?? ''
  suggestions.value = data.task.suggestions ?? ''
  activeDimensionId.value = data.dimensions[0]?.indicatorId
  dirty.value = false
}

function markDirty() {
  dirty.value = true
}

function scorePayload(): EvalScoreInput[] {
  const rows: EvalScoreInput[] = []
  for (const dimension of detail.value?.dimensions ?? []) {
    for (const indicator of dimension.children ?? []) {
      const score = indicator.score
      rows.push({
        indicatorId: indicator.indicatorId,
        score: score?.score ?? null,
        manualFlag: score?.manualFlag ?? 0,
        overrideReason: score?.overrideReason ?? null,
        notApplicable: score?.notApplicable ?? 0,
        naReason: score?.naReason ?? null,
        gradeLabel: score?.gradeLabel ?? null,
        targetText: score?.targetText ?? null,
        actualText: score?.actualText ?? null,
        diffText: score?.diffText ?? null,
        evidenceAttachmentIds: score?.evidenceAttachmentIds ?? null,
        remark: score?.remark ?? null,
      })
    }
  }
  return rows
}

async function save(silent = false) {
  if (!selectedId.value || !editable.value) return false
  saving.value = true
  try {
    detail.value = await saveEvalScores(selectedId.value, {
      scores: scorePayload(),
      conclusion: conclusion.value,
      problems: problems.value,
      suggestions: suggestions.value,
    })
    dirty.value = false
    const index = tasks.value.findIndex((item) => item.taskId === selectedId.value)
    if (index >= 0 && detail.value) tasks.value[index] = detail.value.task
    if (!silent) ElMessage.success('评估已保存')
    return true
  } catch {
    return false
  } finally {
    saving.value = false
  }
}

async function calculate() {
  if (!selectedId.value) return
  try {
    detail.value = await calculateEvalTask(selectedId.value)
    dirty.value = false
    ElMessage.success('自动取数指标已重新计算')
  } catch {
    /* request 层提示 */
  }
}

async function confirm() {
  if (!selectedId.value) return
  // 纯审批角色没有评分权，不能触发 PUT /scores，否则 403
  if (canScore.value && dirty.value && !(await save(true))) return
  const confirmed = await ElMessageBox.confirm('确认后评分与结论将冻结，确认结果？', '确认评估结果', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await confirmEvalTask(selectedId.value)
    ElMessage.success('评估结果已确认')
    await loadTasks()
  } catch {
    /* request 层提示 */
  }
}

async function revoke() {
  if (!selectedId.value) return
  const confirmed = await ElMessageBox.confirm('撤回后任务回到草稿状态，可继续修改，确认撤回？', '撤回确认', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await revokeEvalTask(selectedId.value)
    lastReportId.value = undefined
    ElMessage.success('已撤回确认')
    await loadTasks()
  } catch {
    /* request 层提示 */
  }
}

async function cancel() {
  if (!selectedId.value) return
  const result = await ElMessageBox.prompt('请填写取消原因', '取消评估任务', {
    inputValidator: (value) => (value && value.trim() ? true : '请填写取消原因'),
  }).catch(() => null)
  if (!result) return
  try {
    await cancelEvalTask(selectedId.value, result.value.trim())
    lastReportId.value = undefined
    ElMessage.success('评估任务已取消')
    await loadTasks()
  } catch {
    /* request 层提示 */
  }
}

async function removeTask() {
  if (!selectedId.value) return
  const confirmed = await ElMessageBox.confirm('删除后该任务将从列表移除，确定删除吗？', '删除评估任务', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteEvalTask(selectedId.value)
    selectedId.value = undefined
    detail.value = null
    lastReportId.value = undefined
    ElMessage.success('评估任务已删除')
    await loadTasks()
  } catch {
    /* request 层提示 */
  }
}

async function exportTask() {
  if (!selectedId.value) return
  try {
    const blob = await downloadEvalTask(selectedId.value)
    downloadBlob(blob, `${detail.value?.task.taskNo || 'eval-task'}.csv`)
  } catch {
    /* request 层提示 */
  }
}

async function generateReport() {
  if (!selectedId.value) return
  try {
    const reportId = await generateEvalReport(selectedId.value)
    const report = await getEvalReport(reportId)
    lastReportId.value = reportId
    ElMessage.success(`报告草稿 ${report.reportNo} 已生成`)
    await loadTasks()
  } catch {
    /* request 层提示 */
  }
}

async function generateSpecialtyReport(reportType: string) {
  if (!selectedId.value) return
  try {
    const reportId =
      reportType === 'EVAL_CAPABILITY'
        ? await generateEvalReport(selectedId.value)
        : await createSpecialtyReport({ taskId: selectedId.value, reportType })
    const report = await getEvalReport(reportId)
    lastReportId.value = reportId
    ElMessage.success(`报告草稿 ${report.reportNo} 已生成`)
    await loadTasks()
    if (canViewReport.value) {
      void router.push({
        path: '/visualization/reports',
        query: { tab: 'report', reportId: String(reportId) },
      })
    }
  } catch {
    /* request 层提示 */
  }
}

/** 跳转报告管理并定位该报告 */
function viewReport() {
  const reportId = currentReportId.value
  if (!reportId) return
  if (!canViewReport.value) {
    ElMessage.warning('没有报告管理页面的访问权限，请联系管理员授权')
    return
  }
  void router.push({ path: '/visualization/reports', query: { tab: 'report', reportId: String(reportId) } })
}

async function createTask() {
  if (!createPeriod.value) {
    ElMessage.warning('请选择评估期间')
    return
  }
  try {
    await addEvalTask({ evalType: 'CAPABILITY', period: periodText(createPeriod.value) })
    createVisible.value = false
    ElMessage.success('评估任务已创建')
    taskPage.page = 1
    await loadTasks()
  } catch {
    /* request 层提示 */
  }
}

function handleMore(command: string) {
  if (command === 'calculate') void calculate()
  else if (command === 'cancel') void cancel()
  else if (command === 'delete') void removeTask()
  else if (command === 'export') void exportTask()
  else if (command === 'report') void generateReport()
}
</script>

<template>
  <section class="eval-page app-page--fixed">
    <AppPageHeader title="能力评估">
      <template #actions>
        <template v-if="detail">
          <el-dropdown trigger="click" @command="handleMore">
            <el-button>更多<el-icon class="el-icon--right"><ArrowDown /></el-icon></el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item v-if="canScore && editable" command="calculate">
                  重新计算
                </el-dropdown-item>
                <el-dropdown-item v-if="canExport" command="export" :icon="Download">
                  导出评估数据
                </el-dropdown-item>
                <el-dropdown-item
                  v-if="canReport && ['CONFIRMED', 'REPORTED'].includes(detail.task.status)"
                  command="report"
                >
                  生成报告
                </el-dropdown-item>
                <el-dropdown-item
                  v-if="canConfirm && detail.task.status === 'DRAFT'"
                  command="cancel"
                  divided
                >
                  取消评估任务
                </el-dropdown-item>
                <el-dropdown-item
                  v-if="canConfirm && !readOnly && ['DRAFT', 'CANCELLED'].includes(detail.task.status)"
                  command="delete"
                  divided
                >
                  删除评估任务
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <el-dropdown
            v-if="canReport && ['CONFIRMED', 'REPORTED'].includes(detail.task.status)"
            trigger="click"
            @command="generateSpecialtyReport"
          >
            <el-button>
              生成专项报告<el-icon class="el-icon--right"><ArrowDown /></el-icon>
            </el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="EVAL_CAPABILITY">综合能力评估报告</el-dropdown-item>
                <el-dropdown-item command="EVAL_TEAM">应急队伍专项报告</el-dropdown-item>
                <el-dropdown-item command="EVAL_RESOURCE">应急资源专项报告</el-dropdown-item>
                <el-dropdown-item command="EVAL_EQUIPMENT">应急装备专项报告</el-dropdown-item>
                <el-dropdown-item command="EVAL_TECH">应急技术专项报告</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <el-button v-if="currentReportId && canViewReport" @click="viewReport">查看报告</el-button>
          <el-button
            v-if="canConfirm && ['CONFIRMED', 'REPORTED'].includes(detail.task.status)"
            @click="revoke"
          >
            撤回确认
          </el-button>
          <el-button
            v-if="canConfirm && detail.task.status === 'DRAFT'"
            :disabled="!editable"
            @click="confirm"
          >
            确认结果
          </el-button>
        </template>
        <el-button
          v-if="canScore && !readOnly"
          :icon="Plus"
          @click="createVisible = true"
        >
          发起评估
        </el-button>
        <el-button v-if="detail && canScore && editable" type="primary" :loading="saving" @click="save()">
          保存草稿
        </el-button>
      </template>
    </AppPageHeader>

    <ReadOnlyAlert v-if="readOnly" />

    <AppWorkspaceCard :padded="false">
      <template #toolbar>
        <AppFilterBar actions-end>
          <el-select
            v-model="filter.period"
            clearable
            filterable
            placeholder="评估期间"
          >
            <el-option
              v-for="item in periodOptions"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
          <el-select v-model="filter.status" placeholder="状态" clearable>
            <el-option label="草稿" value="DRAFT" />
            <el-option label="已确认" value="CONFIRMED" />
            <el-option label="已生成报告" value="REPORTED" />
            <el-option label="已归档" value="ARCHIVED" />
            <el-option label="已取消" value="CANCELLED" />
          </el-select>
          <el-input
            v-model="filter.keyword"
            class="app-filter-keyword"
            placeholder="任务编号 / 评估对象"
            clearable
            @keyup.enter="searchTasks"
          />
          <template #actions>
            <el-button type="primary" :icon="Search" @click="searchTasks">查询</el-button>
            <el-button
              @click="
                filter.period = '';
                filter.status = '';
                filter.keyword = '';
                searchTasks();
              "
            >
              重置
            </el-button>
            <el-button :icon="Refresh" :loading="loading" circle title="刷新" aria-label="刷新" @click="loadTasks" />
          </template>
        </AppFilterBar>
      </template>

      <div class="card-body">
        <EvaluationWorkspace aside-title="能力评估任务" :loading="loading" flat>
          <template #list>
            <div
              v-for="task in tasks"
              :key="task.taskId"
              class="task-item"
              :class="{ 'is-active': task.taskId === selectedId }"
              @click="selectTask(task)"
            >
              <div class="task-item__title">
                <span>{{ task.period || '未设期间' }}</span>
                <AppStatusTag
                  :status="EVAL_STATUS_LABELS[task.status] || task.status"
                  :type="statusTone(task.status)"
                />
              </div>
              <div class="task-item__meta">
                <span>得分 {{ scoreText(task.totalScore) }}</span>
                <span v-if="task.overdue" class="text-danger">已逾期</span>
              </div>
            </div>
            <AppEmptyState v-if="!loading && !tasks.length" description="暂无评估任务" />
          </template>
          <template #footer>
            <AppPagination
              v-model:page="taskPage.page"
              v-model:page-size="taskPage.pageSize"
              :total="taskPage.total"
              :page-sizes="[20, 50, 100]"
              layout="prev, pager, next"
              small
              @change="onTaskPageChange"
            />
          </template>

          <div v-if="detail" class="task-detail">
            <div class="summary">
              <div class="summary-main">
                <div class="summary-title">
                  {{ detail.task.objectName }}
                  <AppStatusTag
                    :status="EVAL_STATUS_LABELS[detail.task.status] || detail.task.status"
                    :type="statusTone(detail.task.status)"
                  />
                </div>
                <div class="summary-meta">
                  <span>评估期间：{{ detail.task.period || '—' }}</span>
                  <span>评估人：{{ detail.task.evaluatorName || '—' }}</span>
                  <span>截止：{{ detail.task.deadline || '—' }}</span>
                </div>
              </div>
              <div class="summary-score">
                <div>
                  <span>总分</span>
                  <strong class="summary-total" :style="{ color: scoreToneColor(detail.task.totalScore) }">
                    {{ scoreText(detail.task.totalScore) }}
                  </strong>
                </div>
                <div>
                  <span>等级</span>
                  <AppStatusTag
                    v-if="detail.task.grade"
                    :status="detail.task.grade"
                    :type="gradeTagType(detail.task.grade)"
                  />
                  <strong v-else class="is-muted">—</strong>
                </div>
                <div>
                  <span>上期</span>
                  <strong :class="{ 'is-muted': !previousTask || previousTask.totalScore == null }">
                    {{ previousTask ? scoreText(previousTask.totalScore) : '—' }}
                  </strong>
                </div>
                <div>
                  <span>变化</span>
                  <strong
                    :class="{
                      'is-muted': changeText === '—',
                      'text-success': changeText.startsWith('+'),
                      'text-danger': changeText.startsWith('-'),
                    }"
                  >
                    {{ changeText }}
                  </strong>
                </div>
              </div>
            </div>

            <div class="capability-overview">
              <div class="dimension-cards">
                <button
                  v-for="dimension in dimensions"
                  :key="dimension.indicatorId"
                  type="button"
                  class="dimension-card"
                  :class="{ 'is-active': activeDimensionId === dimension.indicatorId }"
                  @click="activeDimensionId = dimension.indicatorId"
                >
                  <div class="dimension-card__top">
                    <span>{{ dimension.indicatorName }}</span>
                    <strong :style="{ color: scoreToneColor(dimensionScore(dimension)) }">
                      {{ scoreText(dimensionScore(dimension)) }}
                    </strong>
                  </div>
                  <div class="dimension-card__track">
                    <div
                      class="dimension-card__fill"
                      :style="{
                        width: progressWidth(dimensionScore(dimension)),
                        background: scoreToneColor(dimensionScore(dimension)),
                      }"
                    />
                  </div>
                  <div class="dimension-card__meta">
                    <span>权重 {{ dimension.weight ?? 0 }}%</span>
                    <small>
                      上期 {{ previousTask ? previousDimensionScore(dimension).toFixed(1) : '—' }}
                    </small>
                  </div>
                </button>
              </div>
              <div class="radar-panel">
                <ChartPanel v-if="hasRadarData" :option="radarOption" height="196px" />
                <AppEmptyState
                  v-else
                  compact
                  description="暂未评分，完成任意维度评分后将自动生成能力画像雷达图"
                />
              </div>
            </div>

            <el-tabs
              :model-value="String(activeDimensionId ?? '')"
              @update:model-value="(value: string | number) => (activeDimensionId = Number(value))"
            >
              <el-tab-pane
                v-for="dimension in dimensions"
                :key="dimension.indicatorId"
                :label="dimension.indicatorName"
                :name="String(dimension.indicatorId)"
              />
            </el-tabs>

            <ScoreTable :dimensions="activeDimensions" :editable="editable && canScore" @change="markDirty" />

            <div class="conclusion">
              <el-form label-position="top">
                <el-form-item label="评估结论" required>
                  <el-input
                    v-model="conclusion"
                    type="textarea"
                    :rows="2"
                    maxlength="2000"
                    show-word-limit
                    :disabled="!editable || !canScore"
                    placeholder="填写评估结论"
                    @input="markDirty"
                  />
                </el-form-item>
                <el-form-item label="存在的问题（一行一条）">
                  <el-input
                    v-model="problems"
                    type="textarea"
                    :rows="2"
                    :disabled="!editable || !canScore"
                    placeholder="每行一条问题"
                    @input="markDirty"
                  />
                </el-form-item>
                <el-form-item label="改进建议（一行一条）">
                  <el-input
                    v-model="suggestions"
                    type="textarea"
                    :rows="2"
                    :disabled="!editable || !canScore"
                    placeholder="每行一条建议"
                    @input="markDirty"
                  />
                </el-form-item>
              </el-form>
              <div class="conclusion-actions">
                <el-button
                  v-if="canConfirm && ['CONFIRMED', 'REPORTED', 'ARCHIVED'].includes(detail.task.status)"
                  @click="improvementVisible = true"
                >
                  转办改进建议
                </el-button>
              </div>
            </div>
          </div>
          <AppEmptyState v-else description="请选择评估任务" />
        </EvaluationWorkspace>
      </div>
    </AppWorkspaceCard>

    <el-dialog v-model="createVisible" title="发起能力评估" width="460px">
      <el-form label-position="top">
        <el-form-item label="评估期间" required>
          <el-select v-model="createPeriod" filterable placeholder="选择半年评估期间" style="width: 100%">
            <el-option
              v-for="item in periodOptions"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" @click="createTask">发起评估</el-button>
      </template>
    </el-dialog>

    <ImprovementDialog
      v-model="improvementVisible"
      :task-id="selectedId"
      :suggestions="suggestions"
      :can-transfer="canConfirm"
    />
  </section>
</template>

<style scoped>
.eval-page {
  gap: var(--space-3);
}

.card-body {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  padding: 0;
}

.task-detail {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 20px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--line-3);
}

.summary-title {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--ink);
  font-size: 16px;
  font-weight: 600;
}

.summary-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  margin-top: 4px;
  color: var(--ink-3);
  font-size: 12px;
}

.summary-score {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
}

.summary-score div {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  padding: 0 14px;
}

.summary-score div:last-child {
  padding-right: 0;
}

.summary-score div + div {
  border-left: 1px solid var(--line-2);
}

.summary-score span {
  color: var(--ink-4);
  font-size: 11.5px;
  line-height: 16px;
}

.summary-score strong {
  color: var(--ink);
  font-family: var(--num-font);
  font-size: 17px;
  font-weight: 700;
  line-height: 22px;
  font-variant-numeric: tabular-nums;
}

.summary-score .summary-total {
  font-size: 20px;
}

.summary-score strong.is-muted {
  color: var(--ink-4);
  font-weight: 600;
}

.text-success {
  color: var(--success) !important;
}

.capability-overview {
  display: grid;
  grid-template-columns: minmax(0, 1.25fr) minmax(260px, 1fr);
  align-items: center;
  gap: 16px;
  padding: 14px 16px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: #fcfdfe;
}

.dimension-cards {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.dimension-card {
  display: flex;
  flex-direction: column;
  gap: 0;
  padding: 11px 13px;
  border: 1px solid var(--line-3);
  border-radius: 8px;
  background: #fff;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.dimension-card:hover {
  border-color: var(--primary-line);
}

.dimension-card.is-active {
  border-color: var(--primary-line);
  background: var(--primary-soft);
}

.dimension-card__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.dimension-card__top span {
  color: var(--ink-2);
  font-size: 12.5px;
  font-weight: 500;
}

.dimension-card__top strong {
  font-family: var(--num-font);
  font-size: 18px;
  font-weight: 700;
  line-height: 1.1;
  font-variant-numeric: tabular-nums;
}

.dimension-card__track {
  width: 100%;
  height: 5px;
  margin: 7px 0 6px;
  overflow: hidden;
  border-radius: 999px;
  background: #edf1f6;
}

.dimension-card__fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.25s ease;
}

.dimension-card__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--ink-4);
  font-size: 11.5px;
}

.dimension-card__meta small {
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}

.radar-panel {
  min-width: 0;
  padding-left: 12px;
  border-left: 1px dashed var(--line-2);
}

@media (max-width: 1080px) {
  .capability-overview {
    grid-template-columns: 1fr;
  }

  .radar-panel {
    padding-top: 12px;
    padding-left: 0;
    border-top: 1px dashed var(--line-2);
    border-left: 0;
  }
}

.task-item {
  position: relative;
  margin-bottom: 4px;
  padding: 10px 12px;
  border: 1px solid transparent;
  border-radius: 8px;
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease;
}

.task-item:hover {
  border-color: var(--line-2);
  background: #fff;
}

.task-item.is-active {
  border-color: var(--primary-line);
  background: #fff;
  box-shadow: 0 1px 4px rgb(15 23 42 / 5%);
}

.task-item.is-active::before {
  position: absolute;
  top: 10px;
  bottom: 10px;
  left: 0;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: var(--primary);
  content: '';
}

.task-item__title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
}

.task-item__meta {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-top: 4px;
  color: var(--ink-3);
  font-size: 12px;
}

.text-danger {
  color: var(--danger) !important;
}

.conclusion {
  padding: 12px 14px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: #fff;
}

.conclusion :deep(.el-form-item) {
  margin-bottom: 10px;
}

.conclusion :deep(.el-form-item:last-child) {
  margin-bottom: 0;
}

.conclusion-actions {
  display: flex;
  justify-content: flex-end;
}
</style>
