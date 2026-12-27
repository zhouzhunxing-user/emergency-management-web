<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowDown, Download, Plus, Refresh, Search } from '@element-plus/icons-vue'
import {
  addEvalTask,
  calculateEvalTask,
  cancelEvalTask,
  confirmEvalTask,
  deleteEvalTask,
  downloadEvalTask,
  generateEvalReport,
  generateReplayReport,
  getEvalReport,
  getEvalReplay,
  getEvalTaskDetail,
  getPreviousEvalTask,
  pageEvalTasks,
  revokeEvalTask,
  saveEvalScores,
} from '@/api/evaluation'
import { useAuthStore } from '@/stores/auth'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import { formatDateTime } from '@/utils/format'
import AppPagination from '@/components/common/AppPagination.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import EvaluationWorkspace from '@/components/evaluation/EvaluationWorkspace.vue'
import ImprovementDialog from '@/components/evaluation/ImprovementDialog.vue'
import ReplayDrawer from '@/components/evaluation/ReplayDrawer.vue'
import ScoreTable from '@/components/evaluation/ScoreTable.vue'
import StrategyPanel from '@/components/evaluation/StrategyPanel.vue'
import {
  EVAL_STATUS_LABELS,
  REPLAY_STATUS_LABELS,
  periodText,
  scoreText,
  statusTone,
} from '@/utils/evaluation'
import type {
  EvalReplayDetail,
  EvalScoreInput,
  EvalTask,
  EvalTaskDetail,
} from '@/types/evaluation'
import { downloadBlob } from '@/utils/download'
import { buildEvalPeriodOptions, defaultEvalPeriod } from '@/utils/evalPeriod'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const readOnly = computed(() => authStore.readOnly)
const activeTab = ref<'system' | 'replay' | 'strategy'>('system')

const hasAny = (permissions: string[]) =>
  permissions.some((permission) => authStore.hasPermission(permission))
/** 专题页签按权限显隐：无评估类读取权限的角色只看组织体系评估 */
const canViewReplay = computed(() =>
  hasAny([
    'eval:task:view',
    'emg:evaluation:overview:list',
    'emg:evaluation:effect:list',
    'emg:evaluation:loss:list',
    'eval:replay:edit',
  ]),
)
const canViewStrategy = computed(() =>
  hasAny(['eval:task:view', 'emg:evaluation:overview:list', 'eval:strategy:edit']),
)
const canViewReport = computed(
  () =>
    authStore.hasPermission('visual:report:list') ||
    authStore.hasPermission('emg:visual:report:list'),
)
const lastReportId = ref<number>()

const filter = reactive({ period: '', status: '', keyword: '' })
const tasks = ref<EvalTask[]>([])
const taskPage = reactive({ page: 1, pageSize: 20, total: 0 })
const loading = ref(false)
const detailLoading = ref(false)
const selectedId = ref<number>()
const detail = ref<EvalTaskDetail | null>(null)
const previous = ref<EvalTask | null>(null)
const conclusion = ref('')
const problems = ref('')
const suggestions = ref('')
const dirty = ref(false)
const saving = ref(false)

const editable = computed(() => detail.value?.editable === true && !readOnly.value)
const selectedTask = computed(() => detail.value?.task ?? null)
const currentReportId = computed(
  () => lastReportId.value ?? detail.value?.task.reportId ?? undefined,
)
const canScore = computed(() => !readOnly.value && authStore.hasPermission('eval:task:score'))
const canConfirm = computed(() => !readOnly.value && authStore.hasPermission('eval:task:confirm'))
const canExport = computed(() => authStore.hasPermission('eval:export'))
const canReport = computed(() => !readOnly.value && authStore.hasPermission('eval:report:generate'))
const improvementVisible = ref(false)

const changeText = computed(() => {
  if (
    detail.value?.task.totalScore === null ||
    detail.value?.task.totalScore === undefined ||
    previous.value?.totalScore === null ||
    previous.value?.totalScore === undefined
  ) {
    return '—'
  }
  const diff = Number(detail.value.task.totalScore) - Number(previous.value.totalScore)
  return `${diff > 0 ? '+' : ''}${diff.toFixed(1)}`
})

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
    replayTasks.value = []
    replayTask.value = null
    replayDetail.value = null
    void loadTasks()
    if (activeTab.value === 'replay') void loadReplayTasks()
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

async function loadTasks() {
  loading.value = true
  try {
    const result = await pageEvalTasks({
      page: taskPage.page,
      pageSize: taskPage.pageSize,
      evalType: 'SYSTEM',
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

/** 按任务ID加载详情并统一回填页面表单与上期对比。 */
async function loadDetail(taskId: number) {
  selectedId.value = taskId
  lastReportId.value = undefined
  detailLoading.value = true
  try {
    const data = await getEvalTaskDetail(taskId)
    applyDetail(data)
    const prev = await getPreviousEvalTask(taskId)
    previous.value = prev.task ?? null
  } catch {
    detail.value = null
  } finally {
    detailLoading.value = false
  }
}

/** 详情统一回填：结论/问题/建议与未保存标记同步刷新。 */
function applyDetail(data: EvalTaskDetail) {
  detail.value = data
  conclusion.value = data.task.conclusion ?? ''
  problems.value = data.task.problems ?? ''
  suggestions.value = data.task.suggestions ?? ''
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
    await reloadCurrent()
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
    await reloadCurrent()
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
    await reloadCurrent()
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
    await reloadCurrent()
  } catch {
    /* request 层提示 */
  }
}

async function exportTask() {
  if (!selectedId.value) return
  try {
    const blob = await downloadEvalTask(selectedId.value)
    downloadBlob(blob, `${selectedTask.value?.taskNo || 'eval-task'}.csv`)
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
    await reloadCurrent()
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

async function generateReplayReportAction() {
  if (!replayTask.value?.taskId) return
  try {
    const reportId = await generateReplayReport(replayTask.value.taskId)
    const report = await getEvalReport(reportId)
    ElMessage.success(`再现报告草稿 ${report.reportNo} 已生成`)
    await replayChanged()
  } catch {
    /* request 层提示 */
  }
}

async function reloadCurrent() {
  if (selectedId.value) {
    const task = tasks.value.find((item) => item.taskId === selectedId.value)
    if (task) await selectTask(task, true)
  }
  await loadTasks()
}

async function createTask() {
  if (!createPeriod.value) {
    ElMessage.warning('请选择评估期间')
    return
  }
  try {
    const id = await addEvalTask({ evalType: 'SYSTEM', period: periodText(createPeriod.value) })
    createVisible.value = false
    ElMessage.success('评估任务已创建')
    taskPage.page = 1
    await loadTasks()
    const task = tasks.value.find((item) => item.taskId === id)
    if (task) await selectTask(task, true)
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

// ------------------------------------------------------------------ 再现页签
const replayTasks = ref<EvalTask[]>([])
const replayLoading = ref(false)
const replayTask = ref<EvalTask | null>(null)
const replayDetail = ref<EvalReplayDetail | null>(null)
const replayVisible = ref(false)

async function loadReplayTasks() {
  // 每次切入都重新拉取：原来的「有缓存直接 return」会让新闭环事件永远出不来
  replayLoading.value = true
  try {
    const [effectPage, lossPage] = await Promise.all([
      pageEvalTasks({ page: 1, pageSize: 100, evalType: 'EFFECT' }),
      pageEvalTasks({ page: 1, pageSize: 100, evalType: 'LOSS' }),
    ])
    const merged = new Map<number, EvalTask>()
    // 同一事件优先用处置效果任务代表，纯损失事件单独保留，不遗漏也不重复
    for (const task of [...effectPage.records, ...lossPage.records]) {
      // 已取消任务不进再现列表，也不能按 eventId 把同事件的有效任务顶掉
      if (task.status === 'CANCELLED') continue
      const key = task.eventId ?? task.taskId ?? 0
      if (!merged.has(key)) merged.set(key, task)
    }
    replayTasks.value = [...merged.values()]
    const keep = replayTasks.value.find((item) => item.taskId === replayTask.value?.taskId)
    await selectReplay(keep ?? replayTasks.value[0])
  } catch {
    replayTasks.value = []
  } finally {
    replayLoading.value = false
  }
}

async function selectReplay(task?: EvalTask) {
  if (!task) {
    replayTask.value = null
    replayDetail.value = null
    return
  }
  replayTask.value = task
  try {
    replayDetail.value = await getEvalReplay(task.taskId!)
  } catch {
    replayDetail.value = null
  }
}

function openReplay() {
  if (!replayTask.value?.taskId) return
  replayVisible.value = true
}

async function replayChanged() {
  if (!replayTask.value?.taskId) return
  // 重新拉取列表并保持当前事件选中，同步刷新状态标签与「生成再现报告」按钮
  await loadReplayTasks()
}

function switchTab(name: string | number | boolean | undefined) {
  activeTab.value = String(name) as 'system' | 'replay' | 'strategy'
  if (name === 'replay') void loadReplayTasks()
}
</script>

<template>
  <section class="eval-page app-page--fixed">
    <AppPageHeader title="体系评估">
      <template #tabs>
        <el-radio-group :model-value="activeTab" aria-label="体系评估视图" @update:model-value="switchTab">
          <el-radio-button value="system">组织体系评估</el-radio-button>
          <el-radio-button v-if="canViewReplay" value="replay">应急流程再现</el-radio-button>
          <el-radio-button v-if="canViewStrategy" value="strategy">策略效果评估</el-radio-button>
        </el-radio-group>
      </template>
      <template #actions>
        <el-button
          :icon="Refresh"
          :loading="loading"
          circle
          title="刷新"
          aria-label="刷新"
          @click="activeTab === 'replay' ? loadReplayTasks() : loadTasks()"
        />
        <template v-if="activeTab === 'system' && selectedTask">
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
                  v-if="canReport && ['CONFIRMED', 'REPORTED'].includes(detail?.task.status || '')"
                  command="report"
                >
                  生成报告
                </el-dropdown-item>
                <el-dropdown-item
                  v-if="canConfirm && detail?.task.status === 'DRAFT'"
                  command="cancel"
                  divided
                >
                  取消评估任务
                </el-dropdown-item>
                <el-dropdown-item
                  v-if="canConfirm && !readOnly && ['DRAFT', 'CANCELLED'].includes(detail?.task.status || '')"
                  command="delete"
                  divided
                >
                  删除评估任务
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <el-button v-if="currentReportId && canViewReport" @click="viewReport">查看报告</el-button>
          <el-button
            v-if="canConfirm && ['CONFIRMED', 'REPORTED'].includes(detail?.task.status || '')"
            @click="revoke"
          >
            撤回确认
          </el-button>
          <el-button
            v-if="canConfirm && detail?.task.status === 'DRAFT'"
            :disabled="!editable"
            @click="confirm"
          >
            确认结果
          </el-button>
        </template>
        <el-button
          v-if="activeTab === 'system' && canScore && !readOnly"
          :icon="Plus"
          @click="createVisible = true"
        >
          发起评估
        </el-button>
        <el-button
          v-if="activeTab === 'system' && detail && canScore && editable"
          type="primary"
          :loading="saving"
          @click="save()"
        >
          保存草稿
        </el-button>
      </template>
    </AppPageHeader>

    <ReadOnlyAlert v-if="readOnly" />

    <AppWorkspaceCard :padded="false">
      <template v-if="activeTab === 'system'" #toolbar>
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
          </template>
        </AppFilterBar>
      </template>

      <div v-if="activeTab === 'system'" class="card-body">
        <EvaluationWorkspace aside-title="体系评估任务" :loading="loading || detailLoading" flat>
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
                  <span>评估方式：资料核查与现场核验</span>
                  <span>评估人：{{ detail.task.evaluatorName || '—' }}</span>
                  <span>截止：{{ detail.task.deadline || '—' }}</span>
                </div>
              </div>
              <div class="summary-score">
                <div><span>总分</span><strong>{{ scoreText(detail.task.totalScore) }}</strong></div>
                <div><span>等级</span><strong>{{ detail.task.grade || '—' }}</strong></div>
                <div><span>上期</span><strong>{{ previous ? scoreText(previous.totalScore) : '—' }}</strong></div>
                <div><span>变化</span><strong>{{ changeText }}</strong></div>
              </div>
            </div>

            <ScoreTable
              :dimensions="detail.dimensions"
              :editable="editable && canScore"
              @change="markDirty"
            />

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

      <div v-else-if="activeTab === 'replay'" class="card-body">
        <EvaluationWorkspace aside-title="需再现的事件" :loading="replayLoading" flat>
          <template #list>
            <div
              v-for="task in replayTasks"
              :key="task.taskId"
              class="task-item"
              :class="{ 'is-active': task.taskId === replayTask?.taskId }"
              @click="selectReplay(task)"
            >
              <div class="task-item__title">
                <span>{{ task.objectName || task.title }}</span>
                <AppStatusTag
                  :status="REPLAY_STATUS_LABELS[task.replayStatus || ''] || '未再现'"
                  :type="task.replayStatus === 'REPLAYED' ? 'success' : 'info'"
                />
              </div>
              <div class="task-item__meta">
                <span>{{ task.eventLevel || '—' }}</span>
                <span>{{ formatDateTime(task.eventClosedAt) }}</span>
              </div>
            </div>
            <AppEmptyState v-if="!replayLoading && !replayTasks.length" description="暂无可再现事件" />
          </template>

          <div v-if="replayTask" class="replay-panel">
            <div class="summary-title">{{ replayTask.objectName || replayTask.title }}</div>
            <div class="summary-meta">
              <span>事件级别：{{ replayTask.eventLevel || '—' }}</span>
              <span>发生时间：{{ formatDateTime(replayTask.eventOccurredAt) }}</span>
              <span>结束时间：{{ formatDateTime(replayTask.eventClosedAt) }}</span>
              <span>再现状态：{{ REPLAY_STATUS_LABELS[replayTask.replayStatus || ''] || '未再现' }}</span>
            </div>
            <div class="replay-stats">
              <div><span>节点</span><strong>{{ replayDetail?.nodes?.length ?? 0 }}</strong></div>
              <div><span>关键节点</span><strong>{{ replayDetail?.nodes?.filter((node) => node.isKey).length ?? 0 }}</strong></div>
              <div><span>提取时间</span><strong>{{ formatDateTime(replayDetail?.replay?.extractedAt) }}</strong></div>
            </div>
            <div>
              <el-button type="primary" @click="openReplay">打开过程再现</el-button>
              <el-button
                v-if="canReport && replayTask.replayStatus === 'REPLAYED'"
                @click="generateReplayReportAction"
              >
                生成再现报告
              </el-button>
              <el-button
                v-if="replayTask.replayReportId && canViewReport"
                @click="
                  router.push({
                    path: '/visualization/reports',
                    query: { tab: 'report', reportId: String(replayTask.replayReportId) },
                  })
                "
              >
                查看再现报告
              </el-button>
            </div>
          </div>
          <AppEmptyState v-else description="请选择事件" />
        </EvaluationWorkspace>
      </div>

      <div v-else class="card-body strategy-body">
        <StrategyPanel />
      </div>
    </AppWorkspaceCard>

    <ReplayDrawer
      v-model="replayVisible"
      :task-id="replayTask?.taskId"
      @changed="replayChanged"
    />

    <ImprovementDialog
      v-model="improvementVisible"
      :task-id="selectedId"
      :suggestions="suggestions"
      :can-transfer="canConfirm"
    />

    <el-dialog v-model="createVisible" title="发起体系评估" width="460px">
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
  color: var(--danger);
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

.replay-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.replay-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 32px;
  padding: 12px 16px;
  border: 1px solid var(--border-light);
  border-radius: var(--r-card);
  background: var(--bg-subtle);
}

.replay-stats div {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.replay-stats span {
  color: var(--text-muted);
  font-size: 12px;
}

.replay-stats strong {
  color: var(--text-primary);
  font-size: 16px;
  font-variant-numeric: tabular-nums;
}

.strategy-body {
  padding: 0;
}
</style>
