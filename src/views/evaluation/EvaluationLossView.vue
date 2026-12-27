<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowDown, Delete, Download, Plus, Refresh, Upload } from '@element-plus/icons-vue'
import type { EChartsOption } from 'echarts'
import {
  addEvalReward,
  editEvalReward,
  addEvalTask,
  adjustEvalReward,
  cancelEvalTask,
  confirmEvalCost,
  confirmEvalTask,
  confirmEvalLoss,
  confirmEvalReward,
  deleteEvalReward,
  deleteEvalTask,
  generateEvalReport,
  getEvalEffectSummary,
  getEvalLossDetail,
  getEvalLossLogs,
  getEvalObjects,
  getEvalReport,
  exportEvalRewardArchive,
  listEvalRewardArchive,
  listEvalRewardLogs,
  listEvalLossStandards,
  pageEvalTasks,
  prefillEvalCost,
  revokeEvalCost,
  revokeEvalLoss,
  revokeEvalTask,
  revokeEvalReward,
  saveEvalCost,
  saveEvalLoss,
  saveEvalScores,
  suggestEvalRewards,
} from '@/api/evaluation'
import { useAuthStore } from '@/stores/auth'
import { getDeptOptions, getOrgOptions, getUserOptions } from '@/api/system'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import { formatDateTime } from '@/utils/format'
import { exportCsvFile } from '@/utils/download'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import ChartPanel from '@/components/common/ChartPanel.vue'
import ImprovementDialog from '@/components/evaluation/ImprovementDialog.vue'
import ReplayDrawer from '@/components/evaluation/ReplayDrawer.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import {
  COST_CATEGORY_LABELS,
  EVAL_STATUS_LABELS,
  DEGREE_LABELS,
  LOSS_CATEGORY_LABELS,
  REWARD_KIND_LABELS,
  REWARD_STATUS_LABELS,
  REWARD_TARGET_LABELS,
  VERIFY_STATUS_LABELS,
  amountText,
  statusTone,
} from '@/utils/evaluation'
import type {
  EvalCostItem,
  EvalEffectSummary,
  EvalLossDetail,
  EvalLossItem,
  EvalLossLog,
  EvalLossStandard,
  EvalObject,
  EvalReward,
  EvalRewardDraft,
  EvalRewardLog,
  EvalTask,
} from '@/types/evaluation'

interface CostRow {
  costItemId?: number
  category: string
  itemName: string
  spec: string
  quantity: number
  unit: string
  unitPrice: number
  sourceType: string
  sourceRef: string
  editedFlag: number
  note: string
}

interface LossRow {
  lossItemId?: number
  category: string
  itemName: string
  degree: string
  quantity: number
  unit: string
  amount: number
  standardId?: number | null
  basis: string
  note: string
}

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()
const readOnly = computed(() => authStore.readOnly)
const loading = ref(false)
const tasks = ref<EvalTask[]>([])
const selectedId = ref<number>()
const detail = ref<EvalLossDetail | null>(null)
const activeTab = ref<'cost' | 'loss' | 'reward' | 'archive'>('cost')
const costRows = ref<CostRow[]>([])
const lossRows = ref<LossRow[]>([])
const costDirty = ref(false)
const lossDirty = ref(false)
let hydrating = false
const archiveLoading = ref(false)
const archiveRows = ref<Array<Record<string, unknown>>>([])
const archiveFilter = reactive({ kind: '', targetType: '', status: '', keyword: '' })
const standards = ref<EvalLossStandard[]>([])
const saving = ref(false)
const prefilling = ref(false)

const canCostEdit = computed(() => !readOnly.value && authStore.hasPermission('eval:cost:edit'))
const canCostConfirm = computed(() => !readOnly.value && authStore.hasPermission('eval:cost:confirm'))
const canLossEdit = computed(() => !readOnly.value && authStore.hasPermission('eval:loss:edit'))
const canLossConfirm = computed(() => !readOnly.value && authStore.hasPermission('eval:loss:confirm'))
const canRewardEdit = computed(() => !readOnly.value && authStore.hasPermission('eval:reward:edit'))
const canRewardConfirm = computed(() => !readOnly.value && authStore.hasPermission('eval:reward:confirm'))
const canReport = computed(() => !readOnly.value && authStore.hasPermission('eval:report:generate'))
const editable = computed(() => detail.value?.editable === true && !readOnly.value)
// 只授灾害损失权限的自定义角色也能补建任务、保存结论
const canScore = computed(
  () =>
    !readOnly.value &&
    (authStore.hasPermission('eval:task:score') ||
      authStore.hasPermission('eval:cost:edit') ||
      authStore.hasPermission('eval:loss:edit')),
)
// 只授成本/损失编辑权也要能补建 LOSS 任务，复用 canScore（已含 !readOnly）
const canCreateEventTask = computed(() => canScore.value)
const canConfirm = computed(() => !readOnly.value && authStore.hasPermission('eval:task:confirm'))
const canReplay = computed(() => !readOnly.value && authStore.hasPermission('eval:replay:edit'))
const canViewReport = computed(
  () =>
    authStore.hasPermission('visual:report:list') ||
    authStore.hasPermission('emg:visual:report:list'),
)
const replayDone = computed(() => detail.value?.task.replayStatus === 'REPLAYED')
const costEditable = computed(
  () => editable.value && canCostEdit.value && detail.value?.costStatus !== 'CONFIRMED',
)
const lossEditable = computed(
  () => editable.value && canLossEdit.value && detail.value?.lossStatus !== 'CONFIRMED',
)
const replayVisible = ref(false)
const improvementVisible = ref(false)
const conclusion = ref('')
const problems = ref('')
const suggestions = ref('')
const createVisible = ref(false)
const createSubmitting = ref(false)
const eventObjects = ref<EvalObject[]>([])
const createEventId = ref<number>()

const costTotal = computed(() =>
  costRows.value.reduce((sum, row) => sum + Number(row.quantity || 0) * Number(row.unitPrice || 0), 0),
)
const lossTotal = computed(() => lossRows.value.reduce((sum, row) => sum + Number(row.amount || 0), 0))
const rewardCount = computed(() => detail.value?.rewards.length ?? 0)
const rewards = computed(() => detail.value?.rewards ?? [])
const rewardGroupsList = computed(() => [
  {
    kind: 'REWARD' as const,
    label: REWARD_KIND_LABELS.REWARD,
    items: rewards.value.filter((item) => item.kind === 'REWARD'),
  },
  {
    kind: 'DUTY' as const,
    label: REWARD_KIND_LABELS.DUTY,
    items: rewards.value.filter((item) => item.kind === 'DUTY'),
  },
])

const costChartOption = computed<EChartsOption>(() => {
  const entries = Object.keys(COST_CATEGORY_LABELS)
    .map((code) => ({
      name: COST_CATEGORY_LABELS[code],
      value: costRows.value
        .filter((row) => row.category === code)
        .reduce((sum, row) => sum + Number(row.quantity || 0) * Number(row.unitPrice || 0), 0),
    }))
    .filter((item) => item.value > 0)
  return {
    tooltip: { trigger: 'axis' },
    grid: { left: 60, right: 20, top: 20, bottom: 40 },
    xAxis: { type: 'category', data: entries.map((item) => item.name) },
    yAxis: { type: 'value', name: '元' },
    series: [
      {
        type: 'bar',
        data: entries.map((item) => item.value),
        barMaxWidth: 40,
        itemStyle: { color: '#1668e3', borderRadius: [4, 4, 0, 0] },
      },
    ],
  }
})

const lossChartOption = computed<EChartsOption>(() => {
  const entries = Object.keys(LOSS_CATEGORY_LABELS)
    .map((code) => ({
      name: LOSS_CATEGORY_LABELS[code],
      value: lossRows.value
        .filter((row) => row.category === code)
        .reduce((sum, row) => sum + Number(row.amount || 0), 0),
    }))
    .filter((item) => item.value > 0)
  return {
    tooltip: { trigger: 'item' },
    legend: { bottom: 0 },
    series: [
      {
        type: 'pie',
        radius: ['45%', '65%'],
        center: ['50%', '45%'],
        data: entries,
        label: { formatter: '{b}\n{c} 万元' },
      },
    ],
  }
})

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
    void loadTasks()
  },
)

/** 站内信/总览带 taskId 进入时定位损失任务；列表没拉到就直接按 ID 加载详情并完整回填表单。 */
async function locateFromRoute() {
  const taskId = Number(route.query.taskId)
  if (!taskId || selectedId.value === taskId) return
  const target = tasks.value.find((item) => item.taskId === taskId)
  if (target) {
    await selectTask(target)
    return
  }
  await loadDetail(taskId)
}

async function loadTasks() {
  loading.value = true
  try {
    const page = await pageEvalTasks({ page: 1, pageSize: 200, evalType: 'LOSS' })
    tasks.value = page.records
    const queryEventId = Number(route.query.eventId)
    const current =
      tasks.value.find((item) => item.taskId === selectedId.value) ??
      (queryEventId ? tasks.value.find((item) => item.eventId === queryEventId) : undefined) ??
      tasks.value[0]
    if (current?.taskId) await selectTask(current)
  } catch {
    tasks.value = []
  } finally {
    loading.value = false
  }
}

async function selectTask(task: EvalTask) {
  selectedId.value = task.taskId
  await loadDetail()
}

async function loadDetail(taskId?: number) {
  const id = taskId ?? selectedId.value
  if (!id) return
  loading.value = true
  try {
    const data = await getEvalLossDetail(id)
    selectedId.value = id
    applyDetail(data)
    if (!standards.value.length) {
      standards.value = await listEvalLossStandards()
    }
  } catch {
    detail.value = null
  } finally {
    loading.value = false
  }
  void loadEffectSummary()
}

/** 详情统一回填：成本/损失明细行、结论问题建议一次同步，避免只换 detail 漏刷表单。 */
function applyDetail(data: EvalLossDetail) {
  hydrating = true
  detail.value = data
  costRows.value = data.costItems.map(mapCost)
  lossRows.value = data.lossItems.map(mapLoss)
  costDirty.value = false
  lossDirty.value = false
  conclusion.value = data.task.conclusion ?? ''
  problems.value = data.task.problems ?? ''
  suggestions.value = data.task.suggestions ?? ''
  void Promise.resolve().then(() => {
    hydrating = false
  })
}

watch(
  costRows,
  () => {
    if (!hydrating && costEditable.value) costDirty.value = true
  },
  { deep: true },
)

watch(
  lossRows,
  () => {
    if (!hydrating && lossEditable.value) lossDirty.value = true
  },
  { deep: true },
)

async function loadArchive() {
  archiveLoading.value = true
  try {
    archiveRows.value = await listEvalRewardArchive({
      kind: archiveFilter.kind || undefined,
      targetType: archiveFilter.targetType || undefined,
      status: archiveFilter.status || undefined,
      keyword: archiveFilter.keyword.trim() || undefined,
    })
  } catch {
    archiveRows.value = []
  } finally {
    archiveLoading.value = false
  }
}

async function exportArchive() {
  try {
    const blob = await exportEvalRewardArchive({
      kind: archiveFilter.kind || undefined,
      targetType: archiveFilter.targetType || undefined,
      status: archiveFilter.status || undefined,
      keyword: archiveFilter.keyword.trim() || undefined,
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = '奖惩评估档案.csv'
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
  } catch {
    /* request 层提示 */
  }
}

watch(activeTab, (tab) => {
  if (tab === 'archive') void loadArchive()
})

// ------------------------------------------------------------------ 处置效果摘要与辅助建议
const effectSummary = ref<EvalEffectSummary | null>(null)
const suggesting = ref(false)
const draftVisible = ref(false)
const rewardDrafts = ref<EvalRewardDraft[]>([])

async function loadEffectSummary() {
  if (!selectedId.value) {
    effectSummary.value = null
    return
  }
  try {
    effectSummary.value = await getEvalEffectSummary(selectedId.value)
  } catch {
    effectSummary.value = null
  }
}

async function openSuggestDrafts() {
  if (!selectedId.value) return
  suggesting.value = true
  try {
    const drafts = await suggestEvalRewards(selectedId.value)
    if (!drafts.length) {
      ElMessage.info('当前事件暂无可自动提取的奖惩建议（请先完成处置效果评估或补充处置方案参与人员），可手工新增')
      return
    }
    rewardDrafts.value = drafts
    draftVisible.value = true
  } catch {
    /* request 层提示 */
  } finally {
    suggesting.value = false
  }
}

/** 把草案逐条填入现有新增建议表单，人工修改确认后才保存入库 */
function fillDraft(draft: EvalRewardDraft) {
  draftVisible.value = false
  openRewardDialog(draft.kind)
  rewardForm.targetType = draft.targetType
  rewardForm.targetId = null
  rewardForm.targetName = draft.targetName
  rewardForm.deed = draft.deed
  rewardForm.basis = draft.basis || ''
  rewardForm.measure = draft.measure || ''
  void loadRewardTargetOptions().then(resolveRewardTargetId)
}

function mapCost(item: EvalCostItem): CostRow {
  return {
    costItemId: item.costItemId,
    category: item.category,
    itemName: item.itemName,
    spec: item.spec ?? '',
    quantity: Number(item.quantity ?? 0),
    unit: item.unit ?? '',
    unitPrice: Number(item.unitPrice ?? 0),
    sourceType: item.sourceType ?? 'MANUAL',
    sourceRef: item.sourceRef ?? '',
    editedFlag: item.editedFlag ?? 0,
    note: item.note ?? '',
  }
}

function mapLoss(item: EvalLossItem): LossRow {
  return {
    lossItemId: item.lossItemId,
    category: item.category,
    itemName: item.itemName,
    degree: item.degree ?? '',
    quantity: Number(item.quantity ?? 0),
    unit: item.unit ?? '',
    amount: Number(item.amount ?? 0),
    standardId: item.standardId ?? null,
    basis: item.basis ?? '',
    note: item.note ?? '',
  }
}

function addCostRow() {
  costRows.value.push({
    category: 'OTHER',
    itemName: '',
    spec: '',
    quantity: 1,
    unit: '',
    unitPrice: 0,
    sourceType: 'MANUAL',
    sourceRef: '',
    editedFlag: 0,
    note: '',
  })
}

function removeCostRow(index: number) {
  costRows.value.splice(index, 1)
}

function rowAmount(row: CostRow) {
  return Number(row.quantity || 0) * Number(row.unitPrice || 0)
}

async function prefill() {
  if (!selectedId.value) return
  prefilling.value = true
  try {
    await prefillEvalCost(selectedId.value)
    ElMessage.success('已自动带入成本明细，人工录入的行已保留')
    await loadDetail()
  } catch {
    /* request 层提示 */
  } finally {
    prefilling.value = false
  }
}

async function costReason() {
  if (detail.value?.costStatus !== 'CONFIRMED') return null
  const result = await ElMessageBox.prompt('成本已核定，修改明细必须填写说明', '修改说明', {
    inputValidator: (value) => (value && value.trim() ? true : '请填写修改说明'),
  }).catch(() => null)
  return result ? result.value.trim() : null
}

/** 可空文本：空白统一转 null，编辑清空后后端可真正置空落库。 */
function nullableText(value?: string | null) {
  return value && value.trim() ? value : null
}

async function saveCost(): Promise<boolean> {
  if (!selectedId.value) return false
  const reason = await costReason()
  if (reason === null && detail.value?.costStatus === 'CONFIRMED') return false
  saving.value = true
  try {
    await saveEvalCost(selectedId.value, {
      items: costRows.value.map((row) => ({
        costItemId: row.costItemId,
        category: row.category,
        itemName: row.itemName,
        spec: nullableText(row.spec),
        quantity: row.quantity,
        unit: nullableText(row.unit),
        unitPrice: row.unitPrice,
        amount: Number(rowAmount(row).toFixed(2)),
        sourceType: (row.sourceType || 'MANUAL') as 'AUTO' | 'MANUAL',
        sourceRef: nullableText(row.sourceRef),
        editedFlag: row.editedFlag,
        note: nullableText(row.note),
      })),
      reason,
    })
    costDirty.value = false
    ElMessage.success('处置成本已保存')
    await loadDetail()
    return true
  } catch {
    /* request 层提示 */
    return false
  } finally {
    saving.value = false
  }
}

async function confirmCost() {
  if (!selectedId.value) return
  if (costDirty.value) {
    const saveFirst = await ElMessageBox.confirm(
      '检测到处置成本明细有未保存修改，将先保存修改再核定，是否继续？',
      '存在未保存修改',
      { type: 'warning', confirmButtonText: '保存并核定', cancelButtonText: '取消' },
    ).catch(() => false)
    if (!saveFirst) return
    const saved = await saveCost()
    if (!saved) return
  } else {
    const confirmed = await ElMessageBox.confirm(
      '核定后作为事件评估和报告的依据，确认核定处置成本？',
      '确认核定',
      { type: 'warning' },
    ).catch(() => false)
    if (!confirmed) return
  }
  try {
    await confirmEvalCost(selectedId.value)
    ElMessage.success('处置成本已核定')
    await loadDetail()
  } catch {
    /* request 层提示 */
  }
}

async function revokeCost() {
  if (!selectedId.value) return
  const result = await ElMessageBox.prompt('请填写撤销原因', '撤销核定', {
    inputValidator: (value) => (value && value.trim() ? true : '请填写撤销原因'),
  }).catch(() => null)
  if (!result) return
  try {
    await revokeEvalCost(selectedId.value, result.value.trim())
    ElMessage.success('已撤销核定')
    await loadDetail()
  } catch {
    /* request 层提示 */
  }
}

// ------------------------------------------------------------------ 灾害损失
const lossDialogVisible = ref(false)
const lossForm = reactive({
  category: 'CASUALTY',
  itemName: '',
  degree: '',
  quantity: 1,
  unit: '',
  amount: 0,
  standardId: undefined as number | undefined,
  basis: '',
  note: '',
})

function openLossDialog() {
  lossForm.category = 'CASUALTY'
  lossForm.itemName = ''
  lossForm.degree = ''
  lossForm.quantity = 1
  lossForm.unit = ''
  lossForm.amount = 0
  lossForm.standardId = undefined
  lossForm.basis = ''
  lossForm.note = ''
  lossDialogVisible.value = true
}

/** 选中参考标准的单价，数量变化时按 数量 × 单价 联动重算金额。 */
const selectedStandardUnitAmount = ref(0)

function applyStandard(standardId?: number) {
  const standard = standards.value.find((item) => item.standardId === standardId)
  if (!standard) {
    selectedStandardUnitAmount.value = 0
    return
  }
  lossForm.category = standard.category
  lossForm.itemName = standard.itemName
  lossForm.unit = standard.unit ?? ''
  selectedStandardUnitAmount.value = Number(standard.unitAmount ?? 0)
  // 参考标准按 数量 × 单价 计价：数量缺省按 1 件套用
  if (Number(lossForm.quantity) <= 0) lossForm.quantity = 1
  lossForm.amount = Number((selectedStandardUnitAmount.value * Number(lossForm.quantity || 0)).toFixed(2))
  lossForm.basis = standard.basisDesc ?? ''
}

function onLossQuantityChange() {
  if (lossForm.standardId && selectedStandardUnitAmount.value > 0) {
    lossForm.amount = Number((selectedStandardUnitAmount.value * Number(lossForm.quantity || 0)).toFixed(2))
  }
}

async function addLossRow() {
  if (!lossForm.itemName.trim()) {
    ElMessage.warning('请填写损失项目')
    return
  }
  lossRows.value.push({
    category: lossForm.category,
    itemName: lossForm.itemName.trim(),
    degree: lossForm.degree,
    quantity: Number(lossForm.quantity || 0),
    unit: lossForm.unit,
    amount: Number(lossForm.amount || 0),
    standardId: lossForm.standardId ?? null,
    basis: lossForm.basis,
    note: lossForm.note,
  })
  lossDialogVisible.value = false
  await saveLoss()
}

function removeLossRow(index: number) {
  lossRows.value.splice(index, 1)
}

async function saveLoss(): Promise<boolean> {
  if (!selectedId.value) return false
  let reason: string | null = null
  if (detail.value?.lossStatus === 'CONFIRMED') {
    const result = await ElMessageBox.prompt('损失已核定，修改明细必须填写说明', '修改说明', {
      inputValidator: (value) => (value && value.trim() ? true : '请填写修改说明'),
    }).catch(() => null)
    if (!result) return false
    reason = result.value.trim()
  }
  saving.value = true
  try {
    await saveEvalLoss(selectedId.value, {
      items: lossRows.value.map((row) => ({
        lossItemId: row.lossItemId,
        category: row.category,
        itemName: row.itemName,
        degree: nullableText(row.degree),
        quantity: row.quantity,
        unit: nullableText(row.unit),
        amount: row.amount,
        standardId: row.standardId ?? null,
        basis: nullableText(row.basis),
        note: nullableText(row.note),
      })),
      reason,
    })
    lossDirty.value = false
    ElMessage.success('灾害损失已保存')
    await loadDetail()
    return true
  } catch {
    /* request 层提示 */
    return false
  } finally {
    saving.value = false
  }
}

async function confirmLoss() {
  if (!selectedId.value) return
  if (lossDirty.value) {
    const saveFirst = await ElMessageBox.confirm(
      '检测到灾害损失明细有未保存修改，将先保存修改再核定，是否继续？',
      '存在未保存修改',
      { type: 'warning', confirmButtonText: '保存并核定', cancelButtonText: '取消' },
    ).catch(() => false)
    if (!saveFirst) return
    const saved = await saveLoss()
    if (!saved) return
  } else {
    const confirmed = await ElMessageBox.confirm(
      '核定后作为事件评估和报告的依据，确认核定灾害损失？',
      '确认核定',
      { type: 'warning' },
    ).catch(() => false)
    if (!confirmed) return
  }
  try {
    await confirmEvalLoss(selectedId.value)
    ElMessage.success('灾害损失已核定')
    await loadDetail()
  } catch {
    /* request 层提示 */
  }
}

async function revokeLoss() {
  if (!selectedId.value) return
  const result = await ElMessageBox.prompt('请填写撤销原因', '撤销核定', {
    inputValidator: (value) => (value && value.trim() ? true : '请填写撤销原因'),
  }).catch(() => null)
  if (!result) return
  try {
    await revokeEvalLoss(selectedId.value, result.value.trim())
    ElMessage.success('已撤销核定')
    await loadDetail()
  } catch {
    /* request 层提示 */
  }
}

/** 保存评估结论/问题/建议：灾害损失任务不传评分行，只保存文本。 */
async function saveConclusion() {
  if (!selectedId.value || !editable.value) return
  saving.value = true
  try {
    await saveEvalScores(selectedId.value, {
      scores: [],
      conclusion: conclusion.value,
      problems: problems.value,
      suggestions: suggestions.value,
    })
    ElMessage.success('评估结论已保存')
    await loadDetail()
  } catch {
    /* request 层提示 */
  } finally {
    saving.value = false
  }
}

async function confirmTask() {
  if (!selectedId.value) return
  if (costDirty.value || lossDirty.value) {
    const saveFirst = await ElMessageBox.confirm(
      '检测到成本或损失明细有未保存修改，将先自动保存后再确认评估结果，是否继续？',
      '存在未保存修改',
      { type: 'warning', confirmButtonText: '保存并确认', cancelButtonText: '取消' },
    ).catch(() => false)
    if (!saveFirst) return
    if (costDirty.value && !(await saveCost())) return
    if (lossDirty.value && !(await saveLoss())) return
  } else {
    const confirmed = await ElMessageBox.confirm(
      '确认前请确保成本与损失均已核定，确认后评分与结论将冻结，是否继续？',
      '确认评估结果',
      { type: 'warning' },
    ).catch(() => false)
    if (!confirmed) return
  }
  try {
    await confirmEvalTask(selectedId.value)
    ElMessage.success('评估结果已确认')
    await loadTasks()
  } catch {
    /* request 层提示 */
  }
}

async function revokeTask() {
  if (!selectedId.value) return
  const confirmed = await ElMessageBox.confirm('撤回后任务回到草稿状态，可继续修改，确认撤回？', '撤回确认', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await revokeEvalTask(selectedId.value)
    ElMessage.success('已撤回确认')
    await loadTasks()
  } catch {
    /* request 层提示 */
  }
}

async function cancelTask() {
  if (!selectedId.value) return
  const result = await ElMessageBox.prompt('请填写取消原因', '取消评估任务', {
    inputValidator: (value) => (value && value.trim() ? true : '请填写取消原因'),
  }).catch(() => null)
  if (!result) return
  try {
    await cancelEvalTask(selectedId.value, result.value.trim())
    ElMessage.success('评估任务已取消')
    await loadTasks()
  } catch {
    /* request 层提示 */
  }
}

async function removeTask() {
  if (!selectedId.value) return
  const confirmed = await ElMessageBox.confirm('删除后该评估任务将从列表移除，确定删除吗？', '删除评估任务', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteEvalTask(selectedId.value)
    selectedId.value = undefined
    detail.value = null
    ElMessage.success('评估任务已删除')
    await loadTasks()
  } catch {
    /* request 层提示 */
  }
}

function exportCostCsv() {
  if (!costRows.value.length) {
    ElMessage.info('暂无处置成本明细可导出')
    return
  }
  const title = detail.value?.task.objectName || detail.value?.task.taskNo || '处置成本'
  exportCsvFile(
    ['类别', '名称', '规格/说明', '数量', '单位', '单价（元）', '金额（元）', '来源', '说明'],
    costRows.value.map((row) => [
      COST_CATEGORY_LABELS[row.category] || row.category,
      row.itemName || '',
      row.spec || '',
      row.quantity ?? 0,
      row.unit || '',
      row.unitPrice ?? 0,
      amountText(rowAmount(row)),
      row.sourceType === 'AUTO' ? (row.editedFlag ? '自动·已修改' : '自动') : '人工',
      row.note || '',
    ]),
    `${title}-处置成本清单.csv`,
  )
}

function exportLossCsv() {
  if (!lossRows.value.length) {
    ElMessage.info('暂无灾害损失明细可导出')
    return
  }
  const title = detail.value?.task.objectName || detail.value?.task.taskNo || '灾害损失'
  exportCsvFile(
    ['类别', '损失项目', '损失程度', '数量', '单位', '金额（万元）', '核定依据', '说明'],
    lossRows.value.map((row) => [
      LOSS_CATEGORY_LABELS[row.category] || row.category,
      row.itemName || '',
      DEGREE_LABELS[row.degree || ''] || '',
      row.quantity ?? 0,
      row.unit || '',
      row.amount ?? 0,
      row.basis || '',
      row.note || '',
    ]),
    `${title}-灾害损失清单.csv`,
  )
}

function exportRewardCsv() {
  const allRewards = rewardGroupsList.value.flatMap((group) =>
    group.items.map((item) => ({ ...item, groupLabel: group.label })),
  )
  if (!allRewards.length) {
    ElMessage.info('暂无奖励与责任记录可导出')
    return
  }
  const title = detail.value?.task.objectName || detail.value?.task.taskNo || '奖励与责任'
  exportCsvFile(
    ['类型', '对象名称', '对象类别', '状态', '事迹/情形', '建议措施', '认定依据'],
    allRewards.map((item) => [
      item.groupLabel,
      item.targetName || '',
      REWARD_TARGET_LABELS[item.targetType] || item.targetType || '',
      REWARD_STATUS_LABELS[item.status] || item.status || '',
      item.deed || '',
      item.measure || '',
      item.basis || '',
    ]),
    `${title}-奖励与责任清单.csv`,
  )
}

async function replayChanged() {
  if (!selectedId.value) return
  await loadDetail()
  await loadTasks()
}

function viewReport() {
  const reportId = detail.value?.task.reportId
  if (!reportId) return
  if (
    !authStore.hasPermission('emg:visual:report:list') &&
    !authStore.hasPermission('visual:report:list')
  ) {
    ElMessage.warning('没有报告管理页面的访问权限，请联系管理员授权')
    return
  }
  void router.push({ path: '/visualization/reports', query: { tab: 'report', reportId: String(reportId) } })
}

async function generateReport() {
  if (!selectedId.value) return
  try {
    const reportId = await generateEvalReport(selectedId.value)
    const report = await getEvalReport(reportId)
    ElMessage.success(`报告草稿 ${report.reportNo} 已生成`)
    await loadTasks()
  } catch {
    /* request 层提示 */
  }
}

// ------------------------------------------------------------------ 奖励与责任
const rewardDialogVisible = ref(false)
const rewardKind = ref<'REWARD' | 'DUTY'>('REWARD')
const rewardForm = reactive({
  targetType: 'UNIT' as 'UNIT' | 'PERSON',
  /** 选中系统内机构/部门/人员时写入主键，自由录入时为 null */
  targetId: null as number | null,
  targetName: '',
  deed: '',
  basis: '',
  measure: '',
})
/** 奖励对象候选：机构、本机构部门、本机构用户 */
const rewardOrgOptions = ref<{ orgId: number; orgName: string }[]>([])
const rewardDeptOptions = ref<{ deptId: number; deptName: string }[]>([])
const rewardUserOptions = ref<{ userId: number; nickName: string }[]>([])

/** 奖励对象候选按对象类型加载：单位取系统内机构 + 本机构部门，个人取本机构用户 */
async function loadRewardTargetOptions() {
  const currentOrgId = authStore.userInfo?.currentOrgId
  if (rewardForm.targetType === 'UNIT') {
    await Promise.all([
      getOrgOptions()
        .then((rows) => {
          rewardOrgOptions.value = rows || []
        })
        .catch(() => {
          rewardOrgOptions.value = []
        }),
      currentOrgId
        ? getDeptOptions(currentOrgId)
            .then((rows) => {
              rewardDeptOptions.value = rows || []
            })
            .catch(() => {
              rewardDeptOptions.value = []
            })
        : Promise.resolve(),
    ])
    return
  }
  await getUserOptions()
    .then((rows) => {
      rewardUserOptions.value = rows || []
    })
    .catch(() => {
      rewardUserOptions.value = []
    })
}

/** 按对象名称反查系统主键：命中机构/部门/人员时写入 targetId，自由录入保持为空 */
function resolveRewardTargetId() {
  const name = rewardForm.targetName.trim()
  if (!name) {
    rewardForm.targetId = null
    return
  }
  if (rewardForm.targetType === 'UNIT') {
    const org = rewardOrgOptions.value.find((item) => item.orgName === name)
    if (org) {
      rewardForm.targetId = org.orgId
      return
    }
    const dept = rewardDeptOptions.value.find((item) => item.deptName === name)
    rewardForm.targetId = dept ? dept.deptId : null
    return
  }
  const user = rewardUserOptions.value.find((item) => item.nickName === name)
  rewardForm.targetId = user ? user.userId : null
}

/** 切换对象类型时清空已选对象，避免机构ID被当作人员ID提交 */
function onRewardTargetTypeChange() {
  rewardForm.targetId = null
  rewardForm.targetName = ''
  void loadRewardTargetOptions()
}
const adjustVisible = ref(false)
const adjustForm = reactive({ rewardId: 0, measure: '', basis: '', note: '' })
const logVisible = ref(false)
// 与后端 requireRewardWritable 口径一致：CONFIRMED 任务也能维护奖励
const rewardEditable = computed(() => detail.value?.rewardEditable === true && !readOnly.value)
const rewardLogs = ref<EvalRewardLog[]>([])
const logTitle = ref('')
const lossLogVisible = ref(false)
const lossLogTitle = ref('')
const lossLogs = ref<EvalLossLog[]>([])
const REWARD_LOG_ACTION_LABELS: Record<string, string> = {
  CREATE: '新建',
  EDIT: '编辑',
  CONFIRM: '确认',
  ADJUST: '调整',
  REVOKE: '撤销',
}
const LOSS_LOG_ACTION_LABELS: Record<string, string> = {
  SAVE: '保存',
  CONFIRM: '核定',
  REVOKE: '撤销核定',
}

/** 打开成本/损失核定日志弹窗。 */
async function showLossLogs(bizType: 'COST' | 'LOSS') {
  if (!selectedId.value) return
  lossLogTitle.value = bizType === 'COST' ? '处置成本核定日志' : '灾害损失核定日志'
  try {
    lossLogs.value = await getEvalLossLogs(selectedId.value, bizType)
    lossLogVisible.value = true
  } catch {
    lossLogs.value = []
  }
}

const editingRewardId = ref<number | null>(null)

function openRewardDialog(kind: 'REWARD' | 'DUTY') {
  rewardKind.value = kind
  editingRewardId.value = null
  rewardForm.targetType = kind === 'REWARD' ? 'UNIT' : 'PERSON'
  rewardForm.targetId = null
  rewardForm.targetName = ''
  rewardForm.deed = ''
  rewardForm.basis = ''
  rewardForm.measure = ''
  rewardDialogVisible.value = true
  void loadRewardTargetOptions()
}

/** 编辑待确认奖励：复用新增弹窗，提交时按 editingRewardId 分流。 */
function openEditReward(item: EvalReward) {
  if (!item.rewardId) return
  rewardKind.value = item.kind === 'DUTY' ? 'DUTY' : 'REWARD'
  editingRewardId.value = item.rewardId
  rewardForm.targetType = item.targetType === 'PERSON' ? 'PERSON' : 'UNIT'
  rewardForm.targetId = item.targetId ?? null
  rewardForm.targetName = item.targetName ?? ''
  rewardForm.deed = item.deed ?? ''
  rewardForm.basis = item.basis ?? ''
  rewardForm.measure = item.measure ?? ''
  rewardDialogVisible.value = true
  // 历史手工录入记录没有 targetId，名称命中系统对象时补全关联，便于后续追溯
  void loadRewardTargetOptions().then(() => {
    if (rewardForm.targetId == null) {
      resolveRewardTargetId()
    }
  })
}

async function submitReward() {
  if (!selectedId.value) return
  if (!rewardForm.targetName.trim() || !rewardForm.deed.trim()) {
    ElMessage.warning('请填写对象和主要事迹或主要问题')
    return
  }
  try {
    const payload = {
      kind: rewardKind.value,
      targetType: rewardForm.targetType,
      targetId: rewardForm.targetId,
      targetName: rewardForm.targetName.trim(),
      deed: rewardForm.deed.trim(),
      basis: rewardForm.basis || null,
      measure: rewardForm.measure || null,
    }
    if (editingRewardId.value) {
      await editEvalReward(editingRewardId.value, payload)
      ElMessage.success('建议已更新')
    } else {
      await addEvalReward(selectedId.value, payload)
      ElMessage.success('建议已登记')
    }
    rewardDialogVisible.value = false
    await loadDetail()
  } catch {
    /* request 层提示 */
  }
}

async function confirmReward(reward: EvalReward) {
  if (!reward.rewardId) return
  const confirmed = await ElMessageBox.confirm(
    `确认${REWARD_KIND_LABELS[reward.kind] || '建议'}「${reward.targetName}」？确认后将作为奖惩依据。`,
    '确认建议',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  try {
    await confirmEvalReward(reward.rewardId)
    ElMessage.success('建议已确认')
    await loadDetail()
  } catch {
    /* request 层提示 */
  }
}

async function removeReward(reward: EvalReward) {
  if (!reward.rewardId) return
  const confirmed = await ElMessageBox.confirm(
    `确定删除待确认的${REWARD_KIND_LABELS[reward.kind] || '建议'}「${reward.targetName}」吗？`,
    '删除建议',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  try {
    await deleteEvalReward(reward.rewardId)
    ElMessage.success('建议已删除')
    await loadDetail()
  } catch {
    /* request 层提示 */
  }
}

function openAdjust(reward: EvalReward) {
  if (!reward.rewardId) return
  adjustForm.rewardId = reward.rewardId
  adjustForm.measure = reward.measure ?? ''
  adjustForm.basis = reward.basis ?? ''
  adjustForm.note = ''
  adjustVisible.value = true
}

async function submitAdjust() {
  if (!adjustForm.measure.trim() || !adjustForm.basis.trim()) {
    ElMessage.warning('请填写调整后的建议措施和依据')
    return
  }
  try {
    await adjustEvalReward(adjustForm.rewardId, {
      measure: adjustForm.measure.trim(),
      basis: adjustForm.basis.trim(),
      note: adjustForm.note || null,
    })
    adjustVisible.value = false
    ElMessage.success('建议已调整')
    await loadDetail()
  } catch {
    /* request 层提示 */
  }
}

async function revokeReward(reward: EvalReward) {
  if (!reward.rewardId) return
  const result = await ElMessageBox.prompt('请填写撤销原因', '撤销建议', {
    inputValidator: (value) => (value && value.trim() ? true : '请填写撤销原因'),
  }).catch(() => null)
  if (!result) return
  try {
    await revokeEvalReward(reward.rewardId, result.value.trim())
    ElMessage.success('建议已撤销')
    await loadDetail()
  } catch {
    /* request 层提示 */
  }
}

async function showLogs(reward: EvalReward) {
  if (!reward.rewardId) return
  logTitle.value = `${REWARD_KIND_LABELS[reward.kind]} · ${reward.targetName}`
  try {
    rewardLogs.value = await listEvalRewardLogs(reward.rewardId)
    logVisible.value = true
  } catch {
    rewardLogs.value = []
  }
}

function statusLabel(status: string) {
  return VERIFY_STATUS_LABELS[status] || status
}

async function openCreateEventTask() {
  createEventId.value = undefined
  createVisible.value = true
  try {
    // 服务端直接排除已评估事件，避免受当前筛选与分页影响漏判
    eventObjects.value = await getEvalObjects('LOSS', undefined, true)
  } catch {
    eventObjects.value = []
  }
}

async function submitCreateEventTask() {
  if (!createEventId.value) {
    ElMessage.warning('请选择需要发起评估的已闭环事件')
    return
  }
  createSubmitting.value = true
  try {
    const taskId = await addEvalTask({ evalType: 'LOSS', objectId: createEventId.value })
    ElMessage.success('事件评估任务已创建')
    createVisible.value = false
    selectedId.value = taskId
    await loadTasks()
  } catch {
    /* request 层提示 */
  } finally {
    createSubmitting.value = false
  }
}
function handleLossMore(command: string) {
  if (command === 'create') void openCreateEventTask()
  else if (command === 'replay') replayVisible.value = true
  else if (command === 'revoke') void revokeTask()
  else if (command === 'cancel') void cancelTask()
  else if (command === 'delete') void removeTask()
  else if (command === 'improve') improvementVisible.value = true
  else if (command === 'report') void generateReport()
}
</script>

<template>
  <section class="eval-page app-page--scroll">
    <AppPageHeader title="灾害损失评估">
      <template #actions>
        <el-button :icon="Refresh" :loading="loading" circle title="刷新" aria-label="刷新" @click="loadDetail" />
        <el-dropdown v-if="detail" trigger="click" @command="handleLossMore">
          <el-button>更多<el-icon class="el-icon--right"><ArrowDown /></el-icon></el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item command="replay">
                过程再现{{ replayDone ? '（已完成）' : '（未再现）' }}
              </el-dropdown-item>
              <el-dropdown-item
                v-if="canConfirm && ['CONFIRMED', 'REPORTED', 'ARCHIVED'].includes(detail.task.status)"
                command="improve"
              >
                改进建议转办
              </el-dropdown-item>
              <el-dropdown-item
                v-if="canConfirm && ['DRAFT', 'CONFIRMED'].includes(detail.task.status)"
                command="cancel"
                divided
              >
                取消评估任务
              </el-dropdown-item>
              <el-dropdown-item
                v-if="canConfirm && !readOnly && ['DRAFT', 'CANCELLED'].includes(detail.task.status)"
                command="delete"
              >
                删除评估任务
              </el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <template v-if="detail">
          <el-button v-if="canViewReport && detail.task.reportId" @click="viewReport">
            查看报告
          </el-button>
          <el-button
            v-if="canConfirm && ['CONFIRMED', 'REPORTED'].includes(detail.task.status)"
            @click="revokeTask"
          >
            撤回确认
          </el-button>
          <el-button
            v-if="canReport && ['CONFIRMED', 'REPORTED'].includes(detail.task.status)"
            type="primary"
            @click="generateReport"
          >
            生成报告
          </el-button>
          <el-button
            v-if="canConfirm && detail.task.status === 'DRAFT'"
            :disabled="!editable"
            @click="confirmTask"
          >
            确认结果
          </el-button>
        </template>
        <el-button v-if="canCreateEventTask" :icon="Plus" type="primary" @click="openCreateEventTask">
          发起评估
        </el-button>
      </template>
    </AppPageHeader>

    <ReadOnlyAlert v-if="readOnly" />

    <div class="page-card">
      <AppFilterBar class="event-bar">
        <span class="event-bar__label">评估事件</span>
        <el-select
          v-model="selectedId"
          filterable
          placeholder="选择已闭环事件"
          style="width: 250px"
          @change="loadDetail"
        >
          <el-option
            v-for="task in tasks"
            :key="task.taskId"
            :label="`${task.objectName || task.title}${task.eventLevel ? ` · ${task.eventLevel}` : ''}`"
            :value="task.taskId!"
          />
        </el-select>
        <span v-if="detail" class="event-bar__meta">
          {{ detail.event?.eventNo || '—' }} · 结束时间 {{ formatDateTime(detail.event?.closedAt || detail.task.eventClosedAt) }}
        </span>
      </AppFilterBar>

      <div v-if="detail" class="loss-body">
        <div class="kpi-row">
          <div class="kpi"><span>处置成本（元）</span><strong>{{ amountText(costTotal) }}</strong></div>
          <div class="kpi"><span>灾害损失（万元）</span><strong>{{ amountText(lossTotal) }}</strong></div>
          <div class="kpi"><span>两者合计（万元）</span><strong>{{ amountText(costTotal / 10000 + lossTotal) }}</strong></div>
          <div class="kpi"><span>奖励与责任</span><strong>{{ rewardCount }} 条</strong></div>
        </div>

        <el-tabs v-model="activeTab">
          <el-tab-pane name="cost">
            <template #label>
              处置成本
              <AppStatusTag
                :status="statusLabel(detail.costStatus)"
                :type="statusTone(detail.costStatus)"
              />
            </template>
            <div class="tab-toolbar">
              <el-button v-if="costEditable" :icon="Upload" :loading="prefilling" @click="prefill">
                自动带入
              </el-button>
              <el-button v-if="costEditable" :icon="Plus" @click="addCostRow">新增明细</el-button>
              <el-button v-if="costEditable" type="primary" :loading="saving" @click="saveCost">
                保存
              </el-button>
              <span v-if="detail.costStatus === 'CONFIRMED'" class="locked-tip">
                已核定，如需修改请先撤销核定
              </span>
              <el-button
                v-if="canCostConfirm && editable && detail.costStatus !== 'CONFIRMED'"
                @click="confirmCost"
              >
                确认核定
              </el-button>
              <el-button
                v-if="canCostConfirm && editable && detail.costStatus === 'CONFIRMED'"
                @click="revokeCost"
              >
                撤销核定
              </el-button>
              <el-button :icon="Download" @click="exportCostCsv">导出成本</el-button>
              <el-button @click="showLossLogs('COST')">核定日志</el-button>
            </div>
            <el-table :data="costRows" size="small">
              <template #empty>
                <AppEmptyState compact description="暂无处置成本明细" />
              </template>
              <el-table-column label="类别" width="110">
                <template #default="{ row }">
                  <el-select v-if="costEditable" v-model="row.category" size="small">
                    <el-option
                      v-for="(label, code) in COST_CATEGORY_LABELS"
                      :key="code"
                      :label="label"
                      :value="code"
                    />
                  </el-select>
                  <span v-else>{{ COST_CATEGORY_LABELS[row.category] || row.category }}</span>
                </template>
              </el-table-column>
              <el-table-column label="名称" min-width="170">
                <template #default="{ row }">
                  <el-input v-model="row.itemName" size="small" :disabled="!costEditable" />
                </template>
              </el-table-column>
              <el-table-column label="规格 / 说明" min-width="120">
                <template #default="{ row }">
                  <el-input v-model="row.spec" size="small" :disabled="!costEditable" />
                </template>
              </el-table-column>
              <el-table-column label="数量" width="120">
                <template #default="{ row }">
                  <el-input-number v-model="row.quantity" :min="0" :precision="2" size="small" controls-position="right" :disabled="!costEditable" />
                </template>
              </el-table-column>
              <el-table-column label="单位" width="80">
                <template #default="{ row }">
                  <el-input v-model="row.unit" size="small" :disabled="!costEditable" />
                </template>
              </el-table-column>
              <el-table-column label="单价（元）" width="130">
                <template #default="{ row }">
                  <el-input-number v-model="row.unitPrice" :min="0" :precision="2" size="small" controls-position="right" :disabled="!costEditable" />
                </template>
              </el-table-column>
              <el-table-column label="金额（元）" width="120" align="right">
                <template #default="{ row }">{{ amountText(rowAmount(row)) }}</template>
              </el-table-column>
              <el-table-column label="来源" width="110">
                <template #default="{ row }">
                  <el-tag v-if="row.sourceType === 'AUTO'" size="small" type="info">
                    自动{{ row.editedFlag ? '·已修改' : '' }}
                  </el-tag>
                  <el-tag v-else size="small">人工</el-tag>
                  <div v-if="row.sourceRef" class="source-ref">{{ row.sourceRef }}</div>
                </template>
              </el-table-column>
              <el-table-column label="说明" min-width="130">
                <template #default="{ row }">
                  <el-input v-model="row.note" size="small" :disabled="!costEditable" />
                </template>
              </el-table-column>
              <el-table-column v-if="costEditable" label="操作" width="70" fixed="right" align="center">
                <template #default="{ $index }">
                  <el-button
                    link
                    type="danger"
                    :icon="Delete"
                    aria-label="删除"
                    @click="removeCostRow($index)"
                  />
                </template>
              </el-table-column>
            </el-table>
            <div v-if="costRows.length" class="chart-block">
              <div class="chart-title">各类别成本占比</div>
              <ChartPanel :option="costChartOption" height="240px" />
            </div>
          </el-tab-pane>

          <el-tab-pane name="loss">
            <template #label>
              灾害损失
              <AppStatusTag
                :status="statusLabel(detail.lossStatus)"
                :type="statusTone(detail.lossStatus)"
              />
            </template>
            <div class="tab-toolbar">
              <el-button v-if="lossEditable" :icon="Plus" @click="openLossDialog">
                新增损失项
              </el-button>
              <el-button v-if="lossEditable" type="primary" :loading="saving" @click="saveLoss">
                保存
              </el-button>
              <span v-if="detail.lossStatus === 'CONFIRMED'" class="locked-tip">
                已核定，如需修改请先撤销核定
              </span>
              <el-button
                v-if="canLossConfirm && editable && detail.lossStatus !== 'CONFIRMED'"
                @click="confirmLoss"
              >
                确认核定
              </el-button>
              <el-button
                v-if="canLossConfirm && editable && detail.lossStatus === 'CONFIRMED'"
                @click="revokeLoss"
              >
                撤销核定
              </el-button>
              <el-button :icon="Download" @click="exportLossCsv">导出损失</el-button>
              <el-button @click="showLossLogs('LOSS')">核定日志</el-button>
            </div>
            <el-table :data="lossRows" size="small">
              <template #empty>
                <AppEmptyState compact description="暂无灾害损失明细" />
              </template>
              <el-table-column label="类别" width="130">
                <template #default="{ row }">
                  <el-select v-if="lossEditable" v-model="row.category" size="small">
                    <el-option
                      v-for="(label, code) in LOSS_CATEGORY_LABELS"
                      :key="code"
                      :label="label"
                      :value="code"
                    />
                  </el-select>
                  <span v-else>{{ LOSS_CATEGORY_LABELS[row.category] || row.category }}</span>
                </template>
              </el-table-column>
              <el-table-column label="损失项目" min-width="170">
                <template #default="{ row }">
                  <el-input v-model="row.itemName" size="small" :disabled="!lossEditable" />
                </template>
              </el-table-column>
              <el-table-column label="损失程度" width="120">
                <template #default="{ row }">
                  <el-select v-if="lossEditable" v-model="row.degree" size="small" clearable>
                    <el-option
                      v-for="(label, code) in DEGREE_LABELS"
                      :key="code"
                      :label="label"
                      :value="code"
                    />
                  </el-select>
                  <span v-else>{{ DEGREE_LABELS[row.degree] || '—' }}</span>
                </template>
              </el-table-column>
              <el-table-column label="数量" width="120">
                <template #default="{ row }">
                  <el-input-number v-model="row.quantity" :min="0" :precision="2" size="small" controls-position="right" :disabled="!lossEditable" />
                </template>
              </el-table-column>
              <el-table-column label="单位" width="80">
                <template #default="{ row }">
                  <el-input v-model="row.unit" size="small" :disabled="!lossEditable" />
                </template>
              </el-table-column>
              <el-table-column label="金额（万元）" width="130">
                <template #default="{ row }">
                  <el-input-number v-model="row.amount" :min="0" :precision="2" size="small" controls-position="right" :disabled="!lossEditable" />
                </template>
              </el-table-column>
              <el-table-column label="核定依据" min-width="160">
                <template #default="{ row }">
                  <el-input v-model="row.basis" size="small" :disabled="!lossEditable" />
                </template>
              </el-table-column>
              <el-table-column label="说明" min-width="130">
                <template #default="{ row }">
                  <el-input v-model="row.note" size="small" :disabled="!lossEditable" />
                </template>
              </el-table-column>
              <el-table-column v-if="lossEditable" label="操作" width="70" fixed="right" align="center">
                <template #default="{ $index }">
                  <el-button
                    link
                    type="danger"
                    :icon="Delete"
                    aria-label="删除"
                    @click="removeLossRow($index)"
                  />
                </template>
              </el-table-column>
            </el-table>
            <div v-if="detail.outcome" class="loss-hint">
              处置结果登记：直接经济损失 {{ amountText(detail.outcome.directLoss) }} 万元，
              通行费损失 {{ amountText(detail.outcome.tollLoss) }} 万元，
              死亡 {{ detail.outcome.deathCount ?? 0 }} 人、受伤 {{ detail.outcome.injuryCount ?? 0 }} 人。
              <span
                v-if="
                  detail.outcome.directLoss !== null &&
                  detail.outcome.directLoss !== undefined &&
                  Math.abs(Number(detail.outcome.directLoss) - (detail.directLossAmount ?? 0)) > 0.01
                "
                class="warn"
              >
                直接损失（路产/车辆/伤亡 {{ detail.directLossAmount }} 万元）与处置结果登记
                {{ detail.outcome.directLoss }} 万元不一致，请核对。
              </span>
              <span
                v-if="
                  detail.outcome.tollLoss !== null &&
                  detail.outcome.tollLoss !== undefined &&
                  Math.abs(Number(detail.outcome.tollLoss) - (detail.tollLossAmount ?? 0)) > 0.01
                "
                class="warn"
              >
                通行费损失（{{ detail.tollLossAmount }} 万元）与处置结果登记
                {{ detail.outcome.tollLoss }} 万元不一致，请核对。
              </span>
            </div>
            <div v-if="lossRows.length" class="chart-block">
              <div class="chart-title">各类别损失占比</div>
              <ChartPanel :option="lossChartOption" height="240px" />
            </div>
          </el-tab-pane>

          <el-tab-pane label="奖励与责任" name="reward">
            <div v-if="effectSummary?.available" class="effect-summary">
              <div class="effect-summary__score">
                <span class="effect-summary__label">同事件处置效果</span>
                <strong>{{ effectSummary.totalScore ?? '—' }}<small>分</small></strong>
                <el-tag size="small" effect="light" type="primary">{{
                  effectSummary.grade || '未定级'
                }}</el-tag>
                <span class="muted">{{ effectSummary.taskNo || '' }} {{ effectSummary.title || '' }}</span>
              </div>
              <div class="effect-summary__weak">
                <template v-if="effectSummary.dimensions?.length">
                  <template v-if="effectSummary.weakDimensions?.length">
                    <span class="muted">薄弱维度</span>
                    <el-tag
                      v-for="name in effectSummary.weakDimensions"
                      :key="name"
                      size="small"
                      type="danger"
                      effect="light"
                      >{{ name }}</el-tag
                    >
                  </template>
                  <span v-else class="muted">各维度均达到 70% 以上</span>
                </template>
                <span v-else class="muted">暂无维度评分</span>
              </div>
            </div>
            <div class="tab-toolbar">
              <el-button
                v-if="canRewardEdit && rewardEditable"
                :loading="suggesting"
                @click="openSuggestDrafts"
              >
                按效果评估辅助生成建议
              </el-button>
              <el-button v-if="canRewardEdit && rewardEditable" :icon="Plus" @click="openRewardDialog('REWARD')">
                新增奖励建议
              </el-button>
              <el-button v-if="canRewardEdit && rewardEditable" :icon="Plus" @click="openRewardDialog('DUTY')">
                新增责任认定建议
              </el-button>
              <el-button :icon="Download" @click="exportRewardCsv">导出奖惩</el-button>
            </div>
            <div class="reward-columns">
              <div v-for="group in rewardGroupsList" :key="group.kind" class="reward-column">
                <div class="reward-column__title">{{ group.label }}</div>
                <div v-for="item in group.items" :key="item.rewardId" class="reward-card">
                  <div class="reward-card__head">
                    <strong>{{ item.targetName }}</strong>
                    <AppStatusTag
                      :status="REWARD_STATUS_LABELS[item.status] || item.status"
                      :type="statusTone(item.status)"
                    />
                  </div>
                  <div class="reward-card__meta">
                    {{ REWARD_TARGET_LABELS[item.targetType] || item.targetType }}
                    <span v-if="item.reviewedAt">· {{ formatDateTime(item.reviewedAt) }}</span>
                  </div>
                  <p class="reward-card__deed">{{ item.deed }}</p>
                  <div v-if="item.measure" class="reward-card__line">建议措施：{{ item.measure }}</div>
                  <div v-if="item.basis" class="reward-card__line">认定依据：{{ item.basis }}</div>
                  <div class="reward-card__actions">
                    <el-button
                      v-if="canRewardConfirm && rewardEditable && ['PENDING', 'ADJUSTED'].includes(item.status)"
                      link
                      type="primary"
                      @click="confirmReward(item)"
                    >
                      确认
                    </el-button>
                    <el-button
                      v-if="canRewardConfirm && rewardEditable && ['PENDING', 'CONFIRMED', 'ADJUSTED'].includes(item.status)"
                      link
                      type="primary"
                      @click="openAdjust(item)"
                    >
                      调整
                    </el-button>
                    <el-button
                      v-if="canRewardEdit && rewardEditable && item.status === 'PENDING'"
                      link
                      type="primary"
                      @click="openEditReward(item)"
                    >
                      编辑
                    </el-button>
                    <el-button
                      v-if="canRewardEdit && rewardEditable && item.status === 'PENDING'"
                      link
                      type="danger"
                      @click="removeReward(item)"
                    >
                      删除
                    </el-button>
                    <el-button
                      v-if="canRewardConfirm && rewardEditable && ['PENDING', 'CONFIRMED', 'ADJUSTED'].includes(item.status)"
                      link
                      type="danger"
                      @click="revokeReward(item)"
                    >
                      撤销
                    </el-button>
                    <el-button link @click="showLogs(item)">历史</el-button>
                  </div>
                </div>
                <AppEmptyState v-if="!group.items.length" description="暂无记录" />
              </div>
            </div>
          </el-tab-pane>

          <el-tab-pane label="奖惩评估档案" name="archive">
            <div class="tab-toolbar">
              <el-select v-model="archiveFilter.kind" clearable placeholder="奖惩类型" style="width: 120px" @change="loadArchive">
                <el-option label="奖励" value="REWARD" />
                <el-option label="责任" value="DUTY" />
              </el-select>
              <el-select v-model="archiveFilter.targetType" clearable placeholder="对象类型" style="width: 120px" @change="loadArchive">
                <el-option label="单位" value="UNIT" />
                <el-option label="个人" value="PERSON" />
              </el-select>
              <el-select v-model="archiveFilter.status" clearable placeholder="状态" style="width: 120px" @change="loadArchive">
                <el-option label="待确认" value="PENDING" />
                <el-option label="已确认" value="CONFIRMED" />
                <el-option label="已调整" value="ADJUSTED" />
                <el-option label="已撤销" value="REVOKED" />
              </el-select>
              <el-input
                v-model="archiveFilter.keyword"
                clearable
                placeholder="搜索事件 / 对象 / 事迹 / 依据"
                style="width: 240px"
                @keyup.enter="loadArchive"
              />
              <el-button type="primary" :loading="archiveLoading" @click="loadArchive">查询</el-button>
              <el-button :icon="Download" @click="exportArchive">导出档案</el-button>
            </div>
            <el-table v-loading="archiveLoading" :data="archiveRows" size="small">
              <template #empty>
                <AppEmptyState compact description="暂无奖惩评估档案记录" />
              </template>
              <el-table-column prop="orgName" label="所属机构" min-width="120" show-overflow-tooltip />
              <el-table-column prop="eventTitle" label="关联事件" min-width="160" show-overflow-tooltip />
              <el-table-column label="类型" width="76" align="center">
                <template #default="{ row }">
                  <el-tag size="small" :type="row.kind === 'REWARD' ? 'success' : 'danger'">
                    {{ row.kind === 'REWARD' ? '奖励' : '责任' }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="对象类型" width="84" align="center">
                <template #default="{ row }">{{ row.targetType === 'PERSON' ? '个人' : '单位' }}</template>
              </el-table-column>
              <el-table-column prop="targetName" label="对象名称" min-width="120" show-overflow-tooltip />
              <el-table-column prop="deed" label="主要事迹或问题" min-width="180" show-overflow-tooltip />
              <el-table-column prop="measure" label="建议措施" min-width="140" show-overflow-tooltip />
              <el-table-column label="状态" width="86" align="center">
                <template #default="{ row }">
                  <AppStatusTag
                    :status="REWARD_STATUS_LABELS[String(row.status)] || String(row.status)"
                    :type="statusTone(String(row.status))"
                  />
                </template>
              </el-table-column>
              <el-table-column label="确认时间" width="150" align="center">
                <template #default="{ row }">{{ formatDateTime(row.confirmedAt as string | undefined) }}</template>
              </el-table-column>
            </el-table>
          </el-tab-pane>
        </el-tabs>

        <el-card shadow="never" class="conclusion-card">
          <template #header>
            <div class="conclusion-card__head">
              <span>评估结论</span>
              <AppStatusTag
                :status="EVAL_STATUS_LABELS[detail.task.status] || detail.task.status"
                :type="statusTone(detail.task.status)"
              />
            </div>
          </template>
          <el-form label-position="top">
            <el-form-item label="评估结论（选填）">
              <el-input
                v-model="conclusion"
                type="textarea"
                :rows="3"
                maxlength="2000"
                show-word-limit
                :disabled="!editable || !canScore"
                placeholder="结合成本与损失核定结果填写评估结论"
              />
            </el-form-item>
            <el-form-item label="存在的问题（一行一条）">
              <el-input v-model="problems" type="textarea" :rows="2" :disabled="!editable || !canScore" />
            </el-form-item>
            <el-form-item label="改进建议（一行一条）">
              <el-input v-model="suggestions" type="textarea" :rows="2" :disabled="!editable || !canScore" />
            </el-form-item>
          </el-form>
          <div class="conclusion-card__actions">
            <el-button v-if="editable && canScore" type="primary" :loading="saving" @click="saveConclusion">
              保存结论
            </el-button>
          </div>
        </el-card>
      </div>
      <AppEmptyState v-else description="请选择灾害损失评估任务" />
    </div>

    <el-dialog v-model="lossDialogVisible" title="新增损失项" width="560px">
      <el-form label-position="top">
        <el-form-item label="引用核定参考标准">
          <el-select
            :model-value="lossForm.standardId"
            clearable
            filterable
            placeholder="选择标准后自动带出单位与参考金额"
            style="width: 100%"
            @update:model-value="(value: number | undefined) => { lossForm.standardId = value; applyStandard(value) }"
          >
            <el-option
              v-for="standard in standards"
              :key="standard.standardId"
              :label="`${LOSS_CATEGORY_LABELS[standard.category] || standard.category} · ${standard.itemName}`"
              :value="standard.standardId!"
            />
          </el-select>
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="类别" required>
            <el-select v-model="lossForm.category" style="width: 100%">
              <el-option
                v-for="(label, code) in LOSS_CATEGORY_LABELS"
                :key="code"
                :label="label"
                :value="code"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="损失项目" required>
            <el-input v-model="lossForm.itemName" maxlength="100" />
          </el-form-item>
          <el-form-item label="损失程度">
            <el-select v-model="lossForm.degree" clearable style="width: 100%">
              <el-option
                v-for="(label, code) in DEGREE_LABELS"
                :key="code"
                :label="label"
                :value="code"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="数量">
            <el-input-number
              v-model="lossForm.quantity"
              :min="0"
              :precision="2"
              style="width: 100%"
              @change="onLossQuantityChange"
            />
          </el-form-item>
          <el-form-item label="单位">
            <el-input v-model="lossForm.unit" maxlength="20" />
          </el-form-item>
          <el-form-item label="金额（万元）">
            <el-input-number v-model="lossForm.amount" :min="0" :precision="2" style="width: 100%" />
          </el-form-item>
        </div>
        <el-form-item label="核定依据">
          <el-input v-model="lossForm.basis" maxlength="500" />
        </el-form-item>
        <el-form-item label="说明">
          <el-input v-model="lossForm.note" maxlength="500" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="lossDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="addLossRow">添加并保存</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="rewardDialogVisible"
      :title="`${editingRewardId ? '编辑' : '新增'}${REWARD_KIND_LABELS[rewardKind]}`"
      width="560px"
    >
      <el-form label-position="top">
        <div class="form-grid">
          <el-form-item label="对象类型">
            <el-select v-model="rewardForm.targetType" style="width: 100%" @change="onRewardTargetTypeChange">
              <el-option label="单位" value="UNIT" />
              <el-option label="个人" value="PERSON" />
            </el-select>
          </el-form-item>
          <el-form-item label="对象名称" required>
            <el-select
              v-model="rewardForm.targetName"
              filterable
              clearable
              allow-create
              default-first-option
              placeholder="选择系统内对象，或直接录入"
              style="width: 100%"
              @change="resolveRewardTargetId"
            >
              <template v-if="rewardForm.targetType === 'UNIT'">
                <el-option-group v-if="rewardOrgOptions.length" label="系统内机构">
                  <el-option
                    v-for="item in rewardOrgOptions"
                    :key="`org-${item.orgId}`"
                    :label="item.orgName"
                    :value="item.orgName"
                  />
                </el-option-group>
                <el-option-group v-if="rewardDeptOptions.length" label="本机构部门">
                  <el-option
                    v-for="item in rewardDeptOptions"
                    :key="`dept-${item.deptId}`"
                    :label="item.deptName"
                    :value="item.deptName"
                  />
                </el-option-group>
              </template>
              <el-option-group v-else-if="rewardUserOptions.length" label="本机构人员">
                <el-option
                  v-for="item in rewardUserOptions"
                  :key="`user-${item.userId}`"
                  :label="item.nickName"
                  :value="item.nickName"
                />
              </el-option-group>
            </el-select>
          </el-form-item>
        </div>
        <el-form-item label="主要事迹或主要问题" required>
          <el-input v-model="rewardForm.deed" type="textarea" :rows="3" maxlength="1000" show-word-limit />
        </el-form-item>
        <el-form-item label="认定依据">
          <el-input v-model="rewardForm.basis" maxlength="500" />
        </el-form-item>
        <el-form-item label="建议措施">
          <el-input v-model="rewardForm.measure" maxlength="500" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="rewardDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitReward">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="draftVisible" title="按效果评估生成的建议草案" width="680px">
      <el-alert
        type="info"
        :closable="false"
        show-icon
        title="草案仅供参考：填入表单后可人工修改，确认保存后才写入奖励与责任记录。"
      />
      <div class="draft-list">
        <div v-for="(draft, index) in rewardDrafts" :key="index" class="draft-item">
          <div class="draft-item__head">
            <el-tag
              size="small"
              effect="light"
              :type="draft.kind === 'REWARD' ? 'success' : 'danger'"
              >{{ REWARD_KIND_LABELS[draft.kind] }}</el-tag
            >
            <strong>{{ draft.targetName }}</strong>
            <el-button link type="primary" @click="fillDraft(draft)">填入表单</el-button>
          </div>
          <p class="draft-item__deed">{{ draft.deed }}</p>
          <div class="muted">依据：{{ draft.basis || '—' }}</div>
          <div class="muted">建议措施：{{ draft.measure || '—' }}</div>
        </div>
      </div>
      <template #footer>
        <el-button @click="draftVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="adjustVisible" title="调整建议" width="520px">
      <el-form label-position="top">
        <el-form-item label="调整后的建议措施" required>
          <el-input v-model="adjustForm.measure" type="textarea" :rows="2" maxlength="500" />
        </el-form-item>
        <el-form-item label="调整依据" required>
          <el-input v-model="adjustForm.basis" type="textarea" :rows="2" maxlength="500" />
        </el-form-item>
        <el-form-item label="调整说明">
          <el-input v-model="adjustForm.note" maxlength="500" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="adjustVisible = false">取消</el-button>
        <el-button type="primary" @click="submitAdjust">确认调整</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="lossLogVisible" :title="lossLogTitle" width="680px">
      <el-table :data="lossLogs" size="small">
        <template #empty>
          <AppEmptyState compact description="暂无操作记录" />
        </template>
        <el-table-column label="时间" width="160">
          <template #default="{ row }">{{ formatDateTime(row.logTime) }}</template>
        </el-table-column>
        <el-table-column label="动作" width="100">
          <template #default="{ row }">{{ LOSS_LOG_ACTION_LABELS[row.action] || row.action }}</template>
        </el-table-column>
        <el-table-column prop="operator" label="操作人" width="100" />
        <el-table-column label="状态变化" width="170" align="center">
          <template #default="{ row }">
            {{ VERIFY_STATUS_LABELS[row.statusFrom] || row.statusFrom || '—' }} →
            {{ VERIFY_STATUS_LABELS[row.statusTo] || row.statusTo || '—' }}
          </template>
        </el-table-column>
        <el-table-column prop="note" label="说明" min-width="180" show-overflow-tooltip />
      </el-table>
      <template #footer>
        <el-button @click="lossLogVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="logVisible" :title="`变更历史 · ${logTitle}`" width="620px">
      <el-table :data="rewardLogs" size="small">
        <template #empty>
          <AppEmptyState compact description="暂无变更记录" />
        </template>
        <el-table-column label="时间" width="160">
          <template #default="{ row }">{{ formatDateTime(row.logTime) }}</template>
        </el-table-column>
        <el-table-column label="动作" width="100">
          <template #default="{ row }">{{ REWARD_LOG_ACTION_LABELS[row.action] || row.action }}</template>
        </el-table-column>
        <el-table-column label="状态变化" width="170" align="center">
          <template #default="{ row }">
            {{ REWARD_STATUS_LABELS[row.statusFrom] || row.statusFrom || '—' }} →
            {{ REWARD_STATUS_LABELS[row.statusTo] || row.statusTo || '—' }}
          </template>
        </el-table-column>
        <el-table-column prop="operator" label="操作人" width="90" />
        <el-table-column prop="note" label="说明" min-width="160" show-overflow-tooltip />
      </el-table>
    </el-dialog>

    <el-dialog v-model="createVisible" title="发起事件评估" width="480px">
      <el-form label-position="top">
        <el-form-item label="选择已闭环事件" required>
          <el-select
            v-model="createEventId"
            filterable
            placeholder="仅列出尚未建立灾害损失评估的已闭环事件"
            style="width: 100%"
          >
            <el-option
              v-for="item in eventObjects"
              :key="item.objectId"
              :label="`${item.name}（${item.sub || '—'}）`"
              :value="item.objectId"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="createSubmitting" @click="submitCreateEventTask">
          确认发起
        </el-button>
      </template>
    </el-dialog>

    <ReplayDrawer
      v-model="replayVisible"
      :task-id="selectedId"
      :editable="editable && canReplay"
      @changed="replayChanged"
    />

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
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.event-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border-divider);
}

.event-bar__label {
  color: var(--text-secondary);
  font-size: 13px;
}

.event-bar__meta {
  color: var(--text-muted);
  font-size: 12px;
}

.event-bar__refresh {
  margin-left: auto;
}

.loss-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-top: 12px;
}

.kpi-row {
  display: flex;
  min-height: 38px;
  flex-wrap: wrap;
  align-items: center;
  padding: 4px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: #fff;
}

.kpi {
  display: inline-flex;
  flex-direction: row;
  align-items: baseline;
  gap: 6px;
  padding: 2px 14px;
}

.kpi + .kpi {
  border-left: 1px solid var(--line-2);
}

.kpi span {
  color: var(--text-secondary);
  font-size: 12px;
}

.kpi strong {
  color: var(--text-primary);
  font-size: 22px;
  font-variant-numeric: tabular-nums;
}

.conclusion-card {
  border: 1px solid var(--border-light);
  border-radius: var(--r-card);
}

.conclusion-card__head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
}

.conclusion-card__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  justify-content: flex-end;
}

.tab-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.effect-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 12px;
  padding: 10px 14px;
  border: 1px solid var(--primary-line);
  border-radius: var(--r-card);
  background: var(--primary-soft);
}

.effect-summary__score {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 10px;
}

.effect-summary__label {
  color: var(--text-secondary);
  font-size: 12px;
}

.effect-summary__score strong {
  color: var(--primary);
  font-size: 22px;
  font-variant-numeric: tabular-nums;
}

.effect-summary__score strong small {
  margin-left: 2px;
  font-size: 12px;
  font-weight: 500;
}

.effect-summary__weak {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.draft-list {
  display: flex;
  max-height: 46vh;
  flex-direction: column;
  gap: 10px;
  margin-top: 12px;
  overflow: auto;
}

.draft-item {
  padding: 10px 12px;
  border: 1px solid var(--border-light);
  border-radius: var(--r-card);
  background: var(--bg-card);
}

.draft-item__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.draft-item__deed {
  margin: 6px 0;
  color: var(--text-regular);
  font-size: 13px;
  line-height: 20px;
}

.locked-tip {
  color: var(--text-muted);
  font-size: 12px;
}

.chart-block {
  margin-top: 12px;
}

.chart-title {
  margin-bottom: 8px;
  color: var(--text-primary);
  font-size: 14px;
  font-weight: 600;
}

.source-ref {
  color: var(--text-muted);
  font-size: 11px;
}

.loss-hint {
  margin-top: 10px;
  padding: 8px 12px;
  border-radius: var(--r-sm);
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font-size: 12px;
}

.warn {
  color: var(--warning);
}

.reward-columns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.reward-column {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
}

.reward-column__title {
  color: var(--text-primary);
  font-size: 14px;
  font-weight: 600;
}

.reward-card {
  padding: 12px 14px;
  border: 1px solid var(--border-light);
  border-radius: var(--r-card);
}

.reward-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.reward-card__meta {
  margin-top: 4px;
  color: var(--text-muted);
  font-size: 12px;
}

.reward-card__deed {
  margin: 8px 0 4px;
  color: var(--text-regular);
  font-size: 13px;
  line-height: 20px;
}

.reward-card__line {
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 18px;
}

.reward-card__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 8px;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}

@media (max-width: 900px) {
  .reward-columns,
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
