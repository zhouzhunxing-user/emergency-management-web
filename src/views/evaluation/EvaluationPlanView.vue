<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowDown, Download, Plus, Refresh } from '@element-plus/icons-vue'
import {
  addEvalTask,
  calculateEvalTask,
  cancelEvalTask,
  confirmEvalTask,
  deleteEvalTask,
  downloadEvalTask,
  generateEvalReport,
  getEvalObjects,
  getEvalReport,
  getEvalTaskDetail,
  listEvalPlanEvents,
  pageEvalTasks,
  revokeEvalTask,
  saveEvalScores,
} from '@/api/evaluation'
import { getPlanDoc } from '@/api/plan'
import { useAuthStore } from '@/stores/auth'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import { formatDateTime } from '@/utils/format'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import EvaluationWorkspace from '@/components/evaluation/EvaluationWorkspace.vue'
import ImprovementDialog from '@/components/evaluation/ImprovementDialog.vue'
import ScoreTable from '@/components/evaluation/ScoreTable.vue'
import { EVAL_STATUS_LABELS, periodText, scoreText, statusTone } from '@/utils/evaluation'
import { buildEvalPeriodOptions, defaultEvalPeriod } from '@/utils/evalPeriod'
import type { EvalIndicatorNode, EvalObject, EvalScoreInput, EvalTask, EvalTaskDetail } from '@/types/evaluation'
import type { PlanDoc } from '@/types/plan'
import { downloadBlob } from '@/utils/download'

const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()
const readOnly = computed(() => authStore.readOnly)
const loading = ref(false)
const plans = ref<EvalObject[]>([])
const tasks = ref<EvalTask[]>([])
const selectedPlanId = ref<number>()
const planDoc = ref<PlanDoc | null>(null)
const detail = ref<EvalTaskDetail | null>(null)
const relatedEvents = ref<Array<{ eventId: number; title: string; level: string | null; occurredAt: string | null; closedAt: string | null }>>([])
const conclusion = ref('')
const problems = ref('')
const suggestions = ref('')
const dirty = ref(false)
const saving = ref(false)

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
const editable = computed(() => detail.value?.editable === true && !readOnly.value)
const selectedPlan = computed(() => plans.value.find((item) => item.objectId === selectedPlanId.value))
const dimensions = computed(() => detail.value?.dimensions ?? [])

onMounted(() => void bootstrap())

watch(
  () => route.query.taskId,
  (value) => {
    const taskId = Number(value)
    if (taskId) void locateTask(taskId)
  },
)

watch(
  () => authStore.scopeVersion,
  () => {
    selectedPlanId.value = undefined
    detail.value = null
    lastReportId.value = undefined
    void loadAll()
  },
)

// 该预案全部非取消任务（多期复评切换用）
const planTasks = computed(() => {
  if (!selectedPlanId.value) return []
  return tasks.value.filter(
    (item) =>
      (item.planId === selectedPlanId.value || item.objectId === selectedPlanId.value)
      && item.status !== 'CANCELLED',
  )
})

/** 工作台/总览跳转带 ?taskId=：先定位任务所属预案，再加载该期详情。 */
async function bootstrap() {
  await loadAll()
  const taskId = Number(route.query.taskId)
  if (taskId) await locateTask(taskId)
}

async function locateTask(taskId: number) {
  const task = tasks.value.find((item) => item.taskId === taskId)
  if (!task) return
  const planId = task.planId ?? task.objectId
  const plan = plans.value.find((item) => item.objectId === planId)
  if (plan) {
    await selectPlan(plan, taskId)
    return
  }
  // 已修订/废止预案不在已发布预案列表中：清空其他预案的选中态与关联信息，
  // 按任务对应预案加载历史快照抬头，避免把别的预案信息和当前任务得分混在一起
  selectedPlanId.value = undefined
  planDoc.value = null
  relatedEvents.value = []
  lastReportId.value = undefined
  dirty.value = false
  if (planId != null) {
    try {
      planDoc.value = await getPlanDoc(planId)
    } catch {
      planDoc.value = null
    }
    try {
      relatedEvents.value = await listEvalPlanEvents(planId)
    } catch {
      relatedEvents.value = []
    }
  }
  await loadDetail(taskId)
}

/** 多期复评：切换到该预案的其他评估期间。 */
async function switchPeriod(taskId?: number) {
  if (!taskId || taskId === detail.value?.task.taskId) return
  if (dirty.value) {
    const leave = await ElMessageBox.confirm('当前评估有未保存内容，确认切换期间？', '未保存提示', {
      type: 'warning',
    }).catch(() => false)
    if (!leave) return
  }
  await loadDetail(taskId)
}

/** 发起评估按钮：该预案没有进行中的 DRAFT 任务即可再发起新一期评估。 */
const canStartNewPeriod = computed(
  () => Boolean(selectedPlanId.value) && !planTasks.value.some((item) => item.status === 'DRAFT'),
)

function scoreToneColor(val?: number | null) {
  if (val === null || val === undefined) return '#94a3b8'
  const num = Number(val)
  if (num >= 90) return '#16a34a'
  if (num >= 75) return 'var(--primary)'
  if (num >= 50) return '#d97706'
  if (num > 0) return '#dc2626'
  return '#94a3b8'
}

function progressWidth(val?: number | null) {
  if (val === null || val === undefined) return '0%'
  return `${Math.max(0, Math.min(100, Number(val)))}%`
}

const PLAN_EVAL_STATUS_LABELS: Record<string, string> = {
  DRAFT: '评估草稿',
  CONFIRMED: '已评估',
  REPORTED: '已出报告',
  ARCHIVED: '已归档',
  CANCELLED: '已取消',
}

const periodDialogVisible = ref(false)
const newPeriod = ref('')
/** 半年评估期间候选 */
const periodOptions = buildEvalPeriodOptions()

function openPeriodDialog() {
  newPeriod.value = defaultEvalPeriod()
  periodDialogVisible.value = true
}

/** 多期复评：允许对同一预案发起新期间任务（后端按期间防重）。 */
async function createTaskForPeriod() {
  if (!selectedPlanId.value || !newPeriod.value) return
  try {
    const id = await addEvalTask({
      evalType: 'PLAN',
      objectId: selectedPlanId.value,
      period: periodText(newPeriod.value),
    })
    ElMessage.success('新一期评估任务已创建')
    periodDialogVisible.value = false
    const page = await pageEvalTasks({ page: 1, pageSize: 200, evalType: 'PLAN' })
    tasks.value = page.records
    await loadDetail(id)
  } catch {
    /* request 层提示 */
  }
}

async function loadAll() {
  loading.value = true
  try {
    const [planRows, taskPage] = await Promise.all([
      getEvalObjects('PLAN'),
      pageEvalTasks({ page: 1, pageSize: 200, evalType: 'PLAN' }),
    ])
    plans.value = planRows
    tasks.value = taskPage.records
    if (plans.value.length) {
      const current = plans.value.find((item) => item.objectId === selectedPlanId.value)
      await selectPlan(current ?? plans.value[0])
    }
  } catch {
    plans.value = []
  } finally {
    loading.value = false
  }
}

function latestTask(planId?: number) {
  return tasks.value
    .filter((item) => item.planId === planId && item.status !== 'CANCELLED')
    .sort((a, b) => Number(b.taskId) - Number(a.taskId))[0]
}

async function selectPlan(plan: EvalObject, preferredTaskId?: number) {
  if (dirty.value) {
    const leave = await ElMessageBox.confirm('当前评估有未保存内容，确认切换预案？', '未保存提示', {
      type: 'warning',
    }).catch(() => false)
    if (!leave) return
  }
  selectedPlanId.value = plan.objectId
  lastReportId.value = undefined
  dirty.value = false
  try {
    planDoc.value = await getPlanDoc(plan.objectId)
  } catch {
    planDoc.value = null
  }
  try {
    relatedEvents.value = await listEvalPlanEvents(plan.objectId)
  } catch {
    relatedEvents.value = []
  }
  const task = preferredTaskId
    ? tasks.value.find((item) => item.taskId === preferredTaskId)
    : latestTask(plan.objectId)
  if (task) {
    await loadDetail(task.taskId!)
  } else {
    detail.value = null
    conclusion.value = ''
    problems.value = ''
    suggestions.value = ''
  }
}

async function loadDetail(taskId: number) {
  lastReportId.value = undefined
  try {
    detail.value = await getEvalTaskDetail(taskId)
    conclusion.value = detail.value.task.conclusion ?? ''
    problems.value = detail.value.task.problems ?? ''
    suggestions.value = detail.value.task.suggestions ?? ''
    dirty.value = false
  } catch {
    detail.value = null
  }
}

function dimensionScore(dimension: EvalIndicatorNode) {
  const children = dimension.children ?? []
  const applicable = children.filter(
    (item) => item.score && item.score.notApplicable !== 1 && item.score.score !== null && item.score.score !== undefined,
  )
  const weight = applicable.reduce((sum, item) => sum + Number(item.weight || 0), 0)
  if (!applicable.length || !weight) return null
  return (
    applicable.reduce((sum, item) => sum + Number(item.score?.score ?? 0) * Number(item.weight || 0), 0) /
    weight
  )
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
  if (!detail.value?.task.taskId || !editable.value) return false
  saving.value = true
  try {
    detail.value = await saveEvalScores(detail.value.task.taskId, {
      scores: scorePayload(),
      conclusion: conclusion.value,
      problems: problems.value,
      suggestions: suggestions.value,
    })
    dirty.value = false
    const index = tasks.value.findIndex((item) => item.taskId === detail.value?.task.taskId)
    if (index >= 0 && detail.value) tasks.value[index] = detail.value.task
    if (!silent) ElMessage.success('评估已保存')
    return true
  } catch {
    return false
  } finally {
    saving.value = false
  }
}

async function confirm() {
  if (!detail.value?.task.taskId) return
  // 纯审批角色没有评分权，不能触发 PUT /scores，否则 403
  if (canScore.value && dirty.value && !(await save(true))) return
  const confirmed = await ElMessageBox.confirm('确认后评分与结论将冻结，确认结果？', '确认评估结果', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await confirmEvalTask(detail.value.task.taskId)
    ElMessage.success('评估结果已确认')
    await loadAll()
  } catch {
    /* request 层提示 */
  }
}

async function revoke() {
  if (!detail.value?.task.taskId) return
  const confirmed = await ElMessageBox.confirm('撤回后任务回到草稿状态，可继续修改，确认撤回？', '撤回确认', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await revokeEvalTask(detail.value.task.taskId)
    lastReportId.value = undefined
    ElMessage.success('已撤回确认')
    await loadAll()
  } catch {
    /* request 层提示 */
  }
}

async function cancel() {
  if (!detail.value?.task.taskId) return
  const result = await ElMessageBox.prompt('请填写取消原因', '取消评估任务', {
    inputValidator: (value) => (value && value.trim() ? true : '请填写取消原因'),
  }).catch(() => null)
  if (!result) return
  try {
    await cancelEvalTask(detail.value.task.taskId, result.value.trim())
    lastReportId.value = undefined
    ElMessage.success('评估任务已取消')
    await loadAll()
  } catch {
    /* request 层提示 */
  }
}

async function removeTask() {
  if (!detail.value?.task.taskId) return
  const confirmed = await ElMessageBox.confirm('删除后该任务将从列表移除，确定删除吗？', '删除评估任务', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteEvalTask(detail.value.task.taskId)
    detail.value = null
    lastReportId.value = undefined
    ElMessage.success('评估任务已删除')
    await loadAll()
  } catch {
    /* request 层提示 */
  }
}

async function exportTask() {
  if (!detail.value?.task.taskId) return
  try {
    const blob = await downloadEvalTask(detail.value.task.taskId)
    downloadBlob(blob, `${detail.value.task.taskNo || 'eval-task'}.csv`)
  } catch {
    /* request 层提示 */
  }
}

async function generateReport() {
  if (!detail.value?.task.taskId) return
  try {
    const reportId = await generateEvalReport(detail.value.task.taskId)
    const report = await getEvalReport(reportId)
    lastReportId.value = reportId
    ElMessage.success(`报告草稿 ${report.reportNo} 已生成`)
    await loadAll()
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

function handleMore(command: string) {
  if (command === 'cancel') void cancel()
  else if (command === 'delete') void removeTask()
  else if (command === 'export') void exportTask()
  else if (command === 'report') void generateReport()
  else if (command === 'calculate') void recalculate()
}

/** 重新计算 3 项自动取数指标并刷新详情。 */
async function recalculate() {
  if (!detail.value?.task.taskId) return
  try {
    detail.value = await calculateEvalTask(detail.value.task.taskId)
    ElMessage.success('自动指标已重算')
  } catch {
    /* request 层提示 */
  }
}
</script>

<template>
  <section class="eval-page app-page--fixed">
    <AppPageHeader title="预案评估">
      <template #actions>
        <el-button :icon="Refresh" :loading="loading" circle title="刷新" aria-label="刷新" @click="loadAll" />
        <template v-if="detail">
          <el-dropdown trigger="click" @command="handleMore">
            <el-button>更多<el-icon class="el-icon--right"><ArrowDown /></el-icon></el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item
                  v-if="canScore && editable"
                  command="calculate"
                >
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
          v-if="canScore && !readOnly && selectedPlan && (canStartNewPeriod || !latestTask(selectedPlanId))"
          :icon="Plus"
          @click="openPeriodDialog"
        >
          发起评估
        </el-button>
        <el-button
          v-if="detail && canScore && editable"
          type="primary"
          :loading="saving"
          @click="save()"
        >
          保存草稿
        </el-button>
      </template>
    </AppPageHeader>

    <el-dialog v-model="periodDialogVisible" title="选择评估期间" width="420px">
      <el-form label-position="top">
        <el-form-item label="评估期间" required>
          <el-select v-model="newPeriod" style="width: 100%" placeholder="选择半年评估期间">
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
        <el-button @click="periodDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="createTaskForPeriod">发起评估</el-button>
      </template>
    </el-dialog>

    <ReadOnlyAlert v-if="readOnly" />

    <AppWorkspaceCard :padded="false">
      <div class="card-body">
        <EvaluationWorkspace aside-title="已发布预案" :loading="loading" flat>
          <template #list>
            <div
              v-for="plan in plans"
              :key="plan.objectId"
              class="plan-item"
              :class="{ 'is-active': plan.objectId === selectedPlanId }"
              @click="selectPlan(plan)"
            >
              <div class="plan-item__title">
                <span>{{ plan.name }}</span>
                <AppStatusTag
                  v-if="latestTask(plan.objectId)"
                  :status="PLAN_EVAL_STATUS_LABELS[latestTask(plan.objectId)?.status || ''] || '评估中'"
                  :type="statusTone(latestTask(plan.objectId)?.status || '')"
                />
              </div>
              <div class="plan-item__meta">
                <span>{{ plan.sub || '—' }}</span>
                <span>
                  得分
                  {{ latestTask(plan.objectId) ? scoreText(latestTask(plan.objectId)?.totalScore) : '未评估' }}
                </span>
              </div>
            </div>
            <AppEmptyState v-if="!loading && !plans.length" description="暂无已发布预案" />
          </template>

          <div v-if="selectedPlan || detail" class="plan-detail">
            <div class="summary">
              <div class="summary-main">
                <div class="summary-title">
                  {{ selectedPlan?.name || planDoc?.planName || detail?.task.title || '历史预案' }}
                </div>
                <div class="summary-meta">
                  <span>版本：{{ planDoc?.version || selectedPlan?.sub || '—' }}</span>
                  <span>编制人：{{ planDoc?.ownerName || '—' }}</span>
                  <span>适用类别：{{ planDoc?.category || '—' }}</span>
                  <span>适用级别：{{ planDoc?.levels || '—' }}</span>
                </div>
                <div v-if="planTasks.length > 1" class="summary-period">
                  <span class="summary-period__label">评估期间</span>
                  <el-select
                    :model-value="detail?.task.taskId"
                    size="small"
                    style="width: 220px"
                    @update:model-value="(value: number) => switchPeriod(value)"
                  >
                    <el-option
                      v-for="task in planTasks"
                      :key="task.taskId"
                      :label="`${task.period || '未设期间'} · ${EVAL_STATUS_LABELS[task.status] || task.status}`"
                      :value="task.taskId!"
                    />
                  </el-select>
                </div>
              </div>
              <div class="summary-score">
                <div><span>综合得分</span><strong>{{ scoreText(detail?.task.totalScore) }}</strong></div>
                <div><span>等级</span><strong>{{ detail?.task.grade || '—' }}</strong></div>
                <div><span>危害等级</span><strong>{{ detail?.task.harmLevel || '—' }}</strong></div>
              </div>
            </div>

            <template v-if="detail">
              <div class="dimension-cards">
                <div v-for="dimension in dimensions" :key="dimension.indicatorId" class="dimension-card">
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
                </div>
              </div>

              <ScoreTable :dimensions="dimensions" :editable="editable && canScore" @change="dirty = true" />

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
                      @input="dirty = true"
                    />
                  </el-form-item>
                  <el-form-item label="存在的问题（一行一条）">
                    <el-input v-model="problems" type="textarea" :rows="2" :disabled="!editable || !canScore" @input="dirty = true" />
                  </el-form-item>
                  <el-form-item label="改进建议（一行一条）">
                    <el-input v-model="suggestions" type="textarea" :rows="2" :disabled="!editable || !canScore" @input="dirty = true" />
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
            </template>
            <div v-else class="no-task">
              <AppEmptyState description="该预案尚未发起评估">
                <el-button v-if="canScore && !readOnly" type="primary" @click="openPeriodDialog">
                  发起评估
                </el-button>
              </AppEmptyState>
            </div>

            <div class="related">
              <div class="section-title">关联事件</div>
              <el-table :data="relatedEvents" size="small">
                <template #empty>
                  <AppEmptyState compact description="评估期间内没有使用该预案的事件" />
                </template>
                <el-table-column prop="title" label="事件" min-width="220" show-overflow-tooltip />
                <el-table-column prop="level" label="级别" width="80" />
                <el-table-column label="发生时间" width="160">
                  <template #default="{ row }">{{ formatDateTime(row.occurredAt) }}</template>
                </el-table-column>
                <el-table-column label="结束时间" width="160">
                  <template #default="{ row }">{{ formatDateTime(row.closedAt) }}</template>
                </el-table-column>
              </el-table>
            </div>
          </div>
          <AppEmptyState v-else description="请选择预案" />
        </EvaluationWorkspace>
      </div>
    </AppWorkspaceCard>

    <ImprovementDialog
      v-model="improvementVisible"
      :task-id="detail?.task.taskId"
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

.plan-detail {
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

.summary-period {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}

.summary-period__label {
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

.plan-item {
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

.plan-item:hover {
  border-color: var(--line-2);
  background: #fff;
}

.plan-item.is-active {
  border-color: var(--primary-line);
  background: #fff;
  box-shadow: 0 1px 4px rgb(15 23 42 / 5%);
}

.plan-item.is-active::before {
  position: absolute;
  top: 10px;
  bottom: 10px;
  left: 0;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: var(--primary);
  content: '';
}

.plan-item__title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
}

.plan-item__meta {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  margin-top: 4px;
  color: var(--ink-3);
  font-size: 12px;
}

.dimension-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 10px;
}

.dimension-card {
  display: flex;
  flex-direction: column;
  padding: 11px 13px;
  border: 1px solid var(--line-2);
  border-radius: 8px;
  background: #fcfdfe;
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
  margin-top: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: #edf1f6;
}

.dimension-card__fill {
  height: 100%;
  border-radius: 999px;
  transition: width 0.25s ease;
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

.related {
  padding-top: 12px;
  border-top: 1px solid var(--border-divider);
}

.section-title {
  margin-bottom: 8px;
  color: var(--text-primary);
  font-size: 15px;
  font-weight: 600;
}

.no-task {
  padding: 24px 0;
}
</style>
