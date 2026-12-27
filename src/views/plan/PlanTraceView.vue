<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Connection, Download, Plus, Refresh, Search } from '@element-plus/icons-vue'
import {
  addPlanCase,
  addPlanReview,
  compareDirect,
  deletePlanCase,
  editPlanCase,
  exportCompareDirect,
  exportPlanCases,
  exportPlanEventTrace,
  getPlanCase,
  getPlanEvent,
  getPlanScopeSummary,
  listPlanCases,
  listPlanDocs,
  listPlanEventTimeline,
  listPlanEvents,
  listPlanTemplates,
  planEventToCase,
  planEventToTemplate,
} from '@/api/plan'
import { listExperts } from '@/api/resource'
import type { EmergencyExpert } from '@/types/resource'
import { useAuthStore } from '@/stores/auth'
import { useDictOptions } from '@/composables/useDictOptions'
import { getEventOutcome } from '@/api/event'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import { formatDateTime } from '@/utils/format'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import PlanAttachmentDrawer from './PlanAttachmentDrawer.vue'
import {
  type DirectCompareResult,
  type PlanCase,
  type PlanCaseStep,
  type PlanDoc,
  type PlanEvent,
  type PlanEventDetail,
  type PlanEventLog,
  type PlanReview,
  type PlanTemplate,
} from '@/types/plan'
import { downloadBlob } from '@/utils/download'
import type { EventOutcome } from '@/types/event'

const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()
const readOnly = computed(() => authStore.readOnly)
const can = (permission: string) => authStore.hasPermission(permission)
const canTraceExport = computed(() => can('plan:trace:export'))
const canCaseExport = computed(() => can('plan:case:export'))
const canCaseEdit = computed(() => !readOnly.value && can('plan:case:edit'))
const canTemplateCreate = computed(() => !readOnly.value && can('plan:template:create'))
const canReview = computed(() => !readOnly.value && can('plan:event:review'))
const canHandleEvent = computed(
  () =>
    !readOnly.value &&
    can('plan:event:list') &&
    (can('plan:event:close') || can('plan:event:push') || can('plan:event:generate')),
)
const canEventUpload = computed(
  () =>
    !readOnly.value &&
    (can('plan:event:generate') || can('plan:event:push') || can('plan:event:close')),
)
const scopeSummary = ref<{ localCount: number; childCount: number; includeChildren: boolean }>()
const showSwitchChildren = computed(
  () => (scopeSummary.value?.childCount || 0) > 0 && !scopeSummary.value?.includeChildren,
)
const emptyDescription = computed(() => {
  const childCount = scopeSummary.value?.childCount || 0
  if (showSwitchChildren.value) {
    return `本级暂无事件，下级单位有 ${childCount} 条事件`
  }
  return scopeSummary.value?.includeChildren ? '含下级范围内暂无事件' : '本级暂无事件'
})

const { dictOptions, loadDictOptions } = useDictOptions(['emg_event_type', 'emg_event_level'])
const EVENT_TYPES = computed(() => (dictOptions.emg_event_type || []).map((item) => item.value))
const LEVELS = computed(() => (dictOptions.emg_event_level || []).map((item) => item.value))
const TRACE_STATUSES = ['PUSHED', 'HANDLING', 'CLOSED']
const EVENT_STATUS: Record<string, string> = {
  PENDING: '待生成',
  GENERATED: '已生成方案',
  PUSHED: '已推送',
  HANDLING: '处置中',
  CLOSED: '已闭环',
  CANCELED: '已作废',
}

const pageTab = ref<'trace' | 'compare' | 'case'>('trace')
/** 事件回溯内部页签：处置全过程 / 资源与结果 / 专家评价 */
const detailTab = ref('timeline')
const loading = ref(false)
const submitting = ref(false)

// ------------------------------------------------------------------ 事件
const events = ref<PlanEvent[]>([])
const eventsLoading = ref(false)
const statusFilter = ref('')
const categoryFilter = ref('')
const eventKeyword = ref('')
const planDocs = ref<PlanDoc[]>([])
const templates = ref<PlanTemplate[]>([])

const selectedEventId = ref<number>()
/** 深链定位的非常规状态事件：即使不在默认回溯状态列表中也固定展示 */
const pinnedEventId = ref<number>()
const eventDetail = ref<PlanEventDetail>()
const eventOutcome = ref<EventOutcome | null>(null)
const timelineRows = ref<PlanEventLog[]>([])
const detailLoading = ref(false)

const STOCK_MOVE_STATUS: Record<string, string> = {
  PENDING: '待审批',
  ACCEPTED: '已验收',
  REJECTED: '已驳回',
}
const TRACE_ACTION_LABELS: Record<string, string> = {
  REPORT: '事件上报',
  EDIT: '编辑事件',
  CONFIRM: '人工确认',
  GENERATE: '生成处置方案',
  PUSH: '推送协同调度',
  PUSH_UPDATE: '外部事件更新',
  START: '启动处置',
  CLOSE: '事件闭环',
  CANCEL: '事件作废',
  TO_CASE: '沉淀历史案例',
  TO_TEMPLATE: '沉淀预案模板',
  UPGRADE: '调整事件级别',
  ADJUST: '调整处置方案',
  EXEC_FEEDBACK: '执行反馈',
  OUTCOME_CONFIRM: '确认处置结果',
  REVIEW: '专家评价',
  AUTO_MATCH_EMPTY: '自动匹配未命中',
}

function traceActionLabel(action?: string) {
  if (!action) return '—'
  return TRACE_ACTION_LABELS[action] || action
}
const disposalStaffList = computed(() => eventDetail.value?.disposal?.staff || [])
const disposalResources = computed(() => eventDetail.value?.disposal?.resources || [])
const eventStockMoves = computed(() => eventDetail.value?.stockMoves || [])

/** 处置时长（分钟）：用于到场/恢复耗时展示，无法计算时返回「—」 */
function outcomeMinutes(end?: string | null) {
  const start = eventDetail.value?.event.occurredAt
  if (!start || !end) return '—'
  const startMs = new Date(start.replace(' ', 'T')).getTime()
  const endMs = new Date(end.replace(' ', 'T')).getTime()
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs < startMs) return '—'
  return `${Math.round((endMs - startMs) / 60000)} 分钟`
}

// ------------------------------------------------------------------ 预案与案例独立比对
const directEventType = ref('')
const directLevel = ref('')
const directKeyword = ref('')
const directPlanId = ref<number>()
const directCaseId = ref<number>()
const directCompare = ref<DirectCompareResult>()
const directCompareLoading = ref(false)
/** 左栏预案响应流程：优先读取预案节点明细，兜底从比对行提取 */
const directPlanNodes = computed(() => {
  const nodes = directCompare.value?.plan?.nodes
  if (nodes && nodes.length) {
    return nodes.map((item, idx) => ({
      no: item.no ?? idx + 1,
      name: item.name,
      duration: item.duration,
      owner: item.owner,
      standard: item.standard,
    }))
  }
  return (directCompare.value?.rows || [])
    .filter((row) => row.planName && row.planName !== '—')
    .map((row, idx) => ({
      no: idx + 1,
      name: row.planName,
      duration: '',
      owner: row.planOwner,
      standard: '',
    }))
})
/** 右栏案例处置步骤：优先读取案例步骤明细，兜底从比对行提取 */
const directCaseSteps = computed(() => {
  const steps = directCompare.value?.planCase?.steps
  if (steps && steps.length) {
    return steps.map((item, idx) => ({
      no: item.no ?? idx + 1,
      name: item.name,
      time: item.time,
      action: item.action,
    }))
  }
  return (directCompare.value?.rows || [])
    .filter((row) => row.caseName && row.caseName !== '—')
    .map((row, idx) => ({
      no: idx + 1,
      name: row.caseName,
      time: row.caseTime,
      action: row.caseAction,
    }))
})
function splitCompareItems(raw?: string | null) {
  const value = (raw || '').trim()
  if (
    !value ||
    value === '—' ||
    value.startsWith('未配置') ||
    value.startsWith('未记录')
  ) {
    return []
  }
  return value
    .split(/[；;、，,]/)
    .map((item) => item.trim())
    .filter(Boolean)
}
const directPlanResources = computed(() =>
  splitCompareItems(directCompare.value?.resourceCompare?.planResources),
)
const directPlanStaff = computed(() =>
  splitCompareItems(directCompare.value?.resourceCompare?.planStaff),
)
const directCaseResources = computed(() =>
  splitCompareItems(directCompare.value?.resourceCompare?.caseResources),
)
const directPlanStandards = computed(() => {
  const nodes = directCompare.value?.plan?.nodes || []
  const structured = nodes
    .filter((node) => node.name || node.standard)
    .map((node, idx) => ({
      no: node.no ?? idx + 1,
      name: node.name || `节点 ${idx + 1}`,
      duration: node.duration || '',
      standard: node.standard || '—',
    }))
  if (structured.length) return structured
  return splitCompareItems(directCompare.value?.effectivenessCompare?.planStandards).map(
    (line, idx) => ({
      no: idx + 1,
      name: '',
      duration: '',
      standard: line,
    }),
  )
})

async function runDirectCompare() {
  if (!directPlanId.value || !directCaseId.value) {
    ElMessage.warning('请同时选择应急预案与历史案例')
    return
  }
  directCompareLoading.value = true
  try {
    directCompare.value = await compareDirect(directPlanId.value, directCaseId.value)
  } catch {
    directCompare.value = undefined
  } finally {
    directCompareLoading.value = false
  }
}

async function exportDirect() {
  if (!directPlanId.value || !directCaseId.value) return
  try {
    const blob = await exportCompareDirect(directPlanId.value, directCaseId.value)
    saveBlob(blob, '预案与案例比对.csv')
  } catch {
    /* request 层提示 */
  }
}

/**
 * 从事件回溯一键发起比对：切到独立比对页签并清空旧筛选，
 * 自动带出关联/同类别已发布预案与沉淀/同类别最新案例，两侧齐全时直接出结果。
 */
function startDirectCompare() {
  const event = currentEvent.value
  if (!event?.eventId) return
  pageTab.value = 'compare'
  directEventType.value = ''
  directLevel.value = ''
  directKeyword.value = ''
  directCompare.value = undefined
  const plans = publishedPlans.value
  const linkedPlan = event.linkedPlanId
    ? plans.find((item) => item.planId === event.linkedPlanId)
    : undefined
  const matchedPlan = linkedPlan || plans.find((item) => item.eventType === event.category)
  directPlanId.value = matchedPlan?.planId
  const cases = allCases.value
  const linkedCase = cases.find((item) => item.sourceEventId === event.eventId)
  const sameTypeCase = cases
    .filter((item) => item.eventType === event.category)
    .slice()
    .sort((a, b) => String(b.caseDate || '').localeCompare(String(a.caseDate || '')))[0]
  const matchedCase = linkedCase || sameTypeCase
  directCaseId.value = matchedCase?.caseId
  if (directPlanId.value && directCaseId.value) {
    void runDirectCompare()
    return
  }
  if (!directPlanId.value && !directCaseId.value) {
    ElMessage.info('未自动匹配到同类别已发布预案与历史案例，请手动选择后开始比对')
  } else if (!directPlanId.value) {
    ElMessage.info('已带出历史案例，但未找到同类别已发布预案，请手动补选预案后开始比对')
  } else {
    ElMessage.info('已带出已发布预案，但未找到关联或同类别历史案例，请手动补选案例后开始比对')
  }
}

// ------------------------------------------------------------------ 案例库
const allCases = ref<PlanCase[]>([])
const cases = ref<PlanCase[]>([])
const casePage = ref(1)
const casePageSize = ref(20)
const pagedCases = computed(() =>
  cases.value.slice((casePage.value - 1) * casePageSize.value, casePage.value * casePageSize.value),
)
const casesLoading = ref(false)
const caseKeyword = ref('')
const caseEventType = ref('')
const caseDialog = ref(false)
const caseForm = reactive<Partial<PlanCase>>({})
const caseSteps = ref<PlanCaseStep[]>([])

// ------------------------------------------------------------------ 附件
const attachmentVisible = ref(false)
const attachmentBizId = ref<number>()
const attachmentCanUpload = ref(false)

const publishedPlans = computed(() => planDocs.value.filter((item) => item.status === 'PUBLISHED'))
const filteredDirectPlans = computed(() => {
  const kw = directKeyword.value.trim().toLowerCase()
  return publishedPlans.value.filter((p) => {
    if (directEventType.value && p.eventType !== directEventType.value) return false
    if (directLevel.value && !(p.levels || '').includes(directLevel.value)) return false
    if (
      kw &&
      !`${p.planName || ''} ${p.planCode || ''} ${p.keywords || ''}`.toLowerCase().includes(kw)
    ) {
      return false
    }
    return true
  })
})
const filteredDirectCases = computed(() => {
  const kw = directKeyword.value.trim().toLowerCase()
  return allCases.value.filter((c) => {
    if (directEventType.value && c.eventType !== directEventType.value) return false
    if (directLevel.value && c.level !== directLevel.value) return false
    if (
      kw &&
      !`${c.title || ''} ${c.summary || ''} ${c.keywords || ''}`.toLowerCase().includes(kw)
    ) {
      return false
    }
    return true
  })
})
watch(filteredDirectPlans, (list) => {
  if (directPlanId.value !== undefined && !list.some((p) => p.planId === directPlanId.value)) {
    directPlanId.value = undefined
  }
})
watch(filteredDirectCases, (list) => {
  if (directCaseId.value !== undefined && !list.some((c) => c.caseId === directCaseId.value)) {
    directCaseId.value = undefined
  }
})
const visibleEvents = computed(() => {
  const base = statusFilter.value
    ? events.value
    : events.value.filter((item) => TRACE_STATUSES.includes(item.status || ''))
  // 深链定位的非默认状态事件固定置顶展示，避免被状态过滤隐藏
  if (pinnedEventId.value && !base.some((item) => item.eventId === pinnedEventId.value)) {
    const pinned = events.value.find((item) => item.eventId === pinnedEventId.value)
    if (pinned) return [pinned, ...base]
  }
  return base
})
const currentEvent = computed(() => eventDetail.value?.event)
const disposalTasks = computed(() => eventDetail.value?.disposal?.tasks || [])
const disposalNodes = computed(() => eventDetail.value?.disposal?.nodes || [])

onMounted(async () => {
  void loadDictOptions()
  await reload()
  await locateEventFromQuery()
})

// 外部（方案生成、站内信）带 ?eventId= 跳转时直达对应事件
watch(
  () => route.query.eventId,
  (value) => {
    if (value) void locateEventFromQuery(value)
  },
)

/** 按 ?eventId= 定位事件：已在回溯列表则直接选中，否则单独拉取事件详情并纳入列表 */
async function locateEventFromQuery(rawId?: string | number | null | (string | null)[]) {
  const raw = rawId ?? route.query.eventId
  const value = Array.isArray(raw) ? raw[0] : raw
  const eventId = Number(value)
  if (!eventId) return
  pageTab.value = 'trace'
  if (selectedEventId.value === eventId) return
  const inVisible = visibleEvents.value.find((item) => item.eventId === eventId)
  if (inVisible) {
    await selectEvent(inVisible)
    return
  }
  try {
    const detail = await getPlanEvent(eventId)
    const row = detail.event
    if (!row?.eventId) return
    pinnedEventId.value = row.eventId
    events.value = [row, ...events.value.filter((item) => item.eventId !== row.eventId)]
    await selectEvent(row)
  } catch {
    /* 事件不存在或无权查看时保持当前选择 */
  }
}

watch(
  () => authStore.scopeVersion,
  () => {
    events.value = []
    allCases.value = []
    cases.value = []
    planDocs.value = []
    templates.value = []
    selectedEventId.value = undefined
    pinnedEventId.value = undefined
    eventDetail.value = undefined
    eventOutcome.value = null
    directPlanId.value = undefined
    directCaseId.value = undefined
    directCompare.value = undefined
    timelineRows.value = []
    detailTab.value = 'timeline'
    caseDialog.value = false
    attachmentVisible.value = false
    casePage.value = 1
    void reload()
  },
)

function today() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
}

async function reload() {
  loading.value = true
  try {
    await Promise.all([loadBaseData(), loadEvents(), loadCases(), loadScope()])
  } finally {
    loading.value = false
  }
}

async function loadBaseData() {
  // 基础列表互相独立：一方 403/失败不冲空另一方
  const [planResult, templateResult, caseResult] = await Promise.allSettled([
    listPlanDocs({}),
    listPlanTemplates({}),
    listPlanCases({}),
  ])
  planDocs.value = planResult.status === 'fulfilled' ? planResult.value : []
  templates.value = templateResult.status === 'fulfilled' ? templateResult.value : []
  allCases.value = caseResult.status === 'fulfilled' ? caseResult.value : []
}

async function loadAllCases() {
  try {
    allCases.value = await listPlanCases({})
  } catch {
    /* 保持现有全量缓存 */
  }
}

async function loadEvents() {
  eventsLoading.value = true
  try {
    events.value = await listPlanEvents({
      status: statusFilter.value,
      category: categoryFilter.value,
      keyword: eventKeyword.value.trim(),
    })
    const first = visibleEvents.value[0]
    const stillVisible = visibleEvents.value.some((item) => item.eventId === selectedEventId.value)
    if (!stillVisible) {
      selectedEventId.value = undefined
      eventDetail.value = undefined
      eventOutcome.value = null
      timelineRows.value = []
      if (first?.eventId) await selectEvent(first)
    }
  } catch {
    events.value = []
  } finally {
    eventsLoading.value = false
  }
}

async function selectEvent(event: PlanEvent) {
  const eventId = event.eventId
  if (!eventId) return
  selectedEventId.value = eventId
  detailLoading.value = true
  try {
    const [detail, timeline, outcome] = await Promise.all([
      getPlanEvent(eventId),
      listPlanEventTimeline(eventId),
      getEventOutcome(eventId).catch(() => null),
    ])
    eventDetail.value = detail
    timelineRows.value = timeline
    eventOutcome.value = outcome
  } catch {
    eventDetail.value = undefined
    eventOutcome.value = null
    timelineRows.value = []
  } finally {
    detailLoading.value = false
  }
}

async function reloadDetail() {
  const event = events.value.find((item) => item.eventId === selectedEventId.value)
  if (event) await selectEvent(event)
}

// ------------------------------------------------------------------ 专家评价（内嵌于「专家评价与复盘」页签）
const reviewForm = reactive<PlanReview>({
  eventId: 0,
  expertName: '',
  expertField: '',
  score: 90,
  opinion: '',
  reviewDate: today(),
})
const expertOptions = ref<EmergencyExpert[]>([])
const expertLoading = ref(false)

/** 聚焦时懒加载已审专家：失败静默兜底，不影响手工录入外部专家 */
async function loadExpertOptions() {
  if (expertLoading.value) return
  expertLoading.value = true
  try {
    const data = await listExperts({ auditStatus: 'APPROVED', page: 1, pageSize: 200 })
    expertOptions.value = data.records || []
  } catch {
    expertOptions.value = []
  } finally {
    expertLoading.value = false
  }
}

/** 选中专家后自动带出专业领域与专家库ID，手工录入外部专家不传 expertId */
function onExpertPicked(name: string) {
  const hit = expertOptions.value.find((item) => item.expertName === name)
  if (!hit) {
    reviewForm.expertId = undefined
    return
  }
  reviewForm.expertId = hit.expertId
  reviewForm.expertField = hit.field || hit.specialties || ''
}

function resetReviewForm() {
  reviewForm.expertId = undefined
  reviewForm.expertName = ''
  reviewForm.expertField = ''
  reviewForm.opinion = ''
  reviewForm.score = 90
  reviewForm.reviewDate = today()
}

async function submitReview() {
  const eventId = selectedEventId.value
  if (!eventId) return
  if (!reviewForm.expertName.trim() || !reviewForm.opinion.trim()) {
    ElMessage.warning('请填写专家姓名与评价意见')
    return
  }
  submitting.value = true
  try {
    await addPlanReview({
      eventId,
      expertId: reviewForm.expertId,
      expertName: reviewForm.expertName.trim(),
      expertField: reviewForm.expertField?.trim() || undefined,
      score: reviewForm.score,
      opinion: reviewForm.opinion.trim(),
      reviewDate: reviewForm.reviewDate || today(),
    })
    ElMessage.success('专家评价已提交')
    resetReviewForm()
    await reloadDetail()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

function openEventAttachments() {
  const eventId = selectedEventId.value
  if (!eventId) {
    ElMessage.warning('请先选择事件')
    return
  }
  attachmentBizId.value = eventId
  attachmentCanUpload.value = canEventUpload.value
  attachmentVisible.value = true
}

async function exportTrace() {
  const eventId = selectedEventId.value
  if (!eventId) {
    ElMessage.warning('请先选择事件')
    return
  }
  try {
    const blob = await exportPlanEventTrace(eventId)
    saveBlob(blob, `${currentEvent.value?.eventNo || '事件'}-回溯记录.csv`)
  } catch {
    /* request 层提示 */
  }
}

async function sinkCase() {
  const eventId = selectedEventId.value
  if (!eventId) return
  const confirmed = await ElMessageBox.confirm('确认将该事件处置过程沉淀为历史案例？', '沉淀案例', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await planEventToCase(eventId)
    ElMessage.success('已沉淀为历史案例')
    // 同步刷新案例库与比对用全量案例缓存，切到比对页签下拉立即可见新案例
    await Promise.all([loadCases(), loadAllCases()])
    await reloadDetail()
  } catch {
    /* request 层提示 */
  }
}

async function sinkTemplate() {
  const eventId = selectedEventId.value
  if (!eventId) return
  const confirmed = await ElMessageBox.confirm(
    '确认将该事件处置过程沉淀为预案模板草稿？',
    '沉淀模板',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  try {
    await planEventToTemplate(eventId)
    ElMessage.success('已沉淀为预案模板草稿')
    await loadBaseData()
    await reloadDetail()
  } catch {
    /* request 层提示 */
  }
}

function goGenerate() {
  const eventId = selectedEventId.value
  if (!eventId) {
    ElMessage.warning('请先选择事件')
    return
  }
  void router.push({ path: '/plan/generate', query: { eventId: String(eventId) } })
}

async function loadScope() {
  try {
    scopeSummary.value = await getPlanScopeSummary()
  } catch {
    scopeSummary.value = undefined
  }
}

async function switchToChildren() {
  const orgId = authStore.userInfo?.currentOrgId
  if (!orgId) return
  // switchCurrentOrg 已递增 scopeVersion，watcher 会清态并 reload，不再重复请求
  await authStore.switchCurrentOrg(orgId, true)
}

// ------------------------------------------------------------------ 案例库
function resetCases() {
  caseKeyword.value = ''
  caseEventType.value = ''
  casePage.value = 1
  void loadCases()
}

/** 案例查询：筛选变化后回到第一页再查，避免停在空页。 */
function searchCases() {
  casePage.value = 1
  void loadCases()
}

async function loadCases() {
  casesLoading.value = true
  try {
    cases.value = await listPlanCases({
      keyword: caseKeyword.value.trim(),
      eventType: caseEventType.value,
    })
  } catch {
    cases.value = []
  } finally {
    casesLoading.value = false
  }
}

async function openCase(row?: PlanCase) {
  let source = row
  if (row?.caseId) {
    // 列表行不含 steps，编辑必须先拉完整详情，否则保存会把步骤全部清空
    try {
      source = await getPlanCase(row.caseId)
    } catch {
      ElMessage.error('案例详情加载失败，请刷新后重试')
      return
    }
  }
  Object.assign(caseForm, {
    caseId: source?.caseId,
    title: source?.title || '',
    eventType: source?.eventType || '交通事故',
    level: source?.level || '',
    caseDate: source?.caseDate || today(),
    location: source?.location || '',
    planId: source?.planId,
    duration: source?.duration || '',
    summary: source?.summary || '',
    resources: source?.resources || '',
    evaluation: source?.evaluation || '',
    keywords: source?.keywords || '',
  })
  caseSteps.value = (source?.steps || []).map((step, index) => ({
    ...step,
    no: step.no || index + 1,
  }))
  caseDialog.value = true
}

function addCaseStep() {
  caseSteps.value.push({
    no: caseSteps.value.length + 1,
    name: '',
    time: '',
    action: '',
  })
}

function removeCaseStep(index: number) {
  caseSteps.value.splice(index, 1)
  caseSteps.value.forEach((step, i) => {
    step.no = i + 1
  })
}

async function submitCase() {
  if (!caseForm.title?.trim() || !caseForm.eventType) {
    ElMessage.warning('请填写案例标题并选择事件类别')
    return
  }
  const confirmed = await ElMessageBox.confirm(
    caseForm.caseId ? '确认保存案例修改？' : '确认新增该案例？',
    '保存案例',
  ).catch(() => false)
  if (!confirmed) return
  submitting.value = true
  try {
    const payload: PlanCase = {
      caseId: caseForm.caseId,
      title: caseForm.title?.trim() || '',
      eventType: caseForm.eventType || '',
      level: caseForm.level,
      caseDate: caseForm.caseDate,
      location: caseForm.location,
      planId: caseForm.planId ?? undefined,
      duration: caseForm.duration,
      summary: caseForm.summary,
      resources: caseForm.resources,
      evaluation: caseForm.evaluation,
      keywords: caseForm.keywords,
      steps: caseSteps.value.filter((step) => step.name?.trim()),
    }
    if (payload.caseId) await editPlanCase(payload)
    else await addPlanCase(payload)
    ElMessage.success(caseForm.caseId ? '案例已更新' : '案例已新增')
    caseDialog.value = false
    await Promise.all([loadCases(), loadAllCases()])
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function removeCase(row: PlanCase) {
  const caseId = row.caseId
  if (!caseId) return
  const confirmed = await ElMessageBox.confirm(`确认删除案例「${row.title}」？`, '删除案例', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deletePlanCase(caseId)
    ElMessage.success('已删除')
    await Promise.all([loadCases(), loadAllCases()])
  } catch {
    /* request 层提示 */
  }
}

async function exportCases() {
  try {
    const blob = await exportPlanCases({
      keyword: caseKeyword.value.trim(),
      eventType: caseEventType.value,
    })
    saveBlob(blob, '应急预案案例库.csv')
  } catch {
    /* request 层提示 */
  }
}

function saveBlob(blob: globalThis.Blob, fileName: string) {
  downloadBlob(blob, fileName)
}

// ------------------------------------------------------------------ 展示
function eventStatusLabel(status?: string) {
  return status ? EVENT_STATUS[status] || status : '—'
}
function eventStatusTag(status?: string) {
  if (status === 'CLOSED') return 'success'
  if (status === 'PUSHED' || status === 'HANDLING') return 'primary'
  if (status === 'GENERATED') return 'warning'
  return 'info'
}
function text(value?: string | number | boolean | null) {
  return value === undefined || value === null || value === '' ? '—' : String(value)
}
function planName(id?: number) {
  return planDocs.value.find((item) => item.planId === id)?.planName || '—'
}
function templateName(id?: number) {
  return templates.value.find((item) => item.templateId === id)?.templateName || '—'
}
</script>

<template>
  <section class="plan-page app-page--fixed">
    <AppPageHeader title="回溯与比对">
      <template #tabs>
        <el-radio-group v-model="pageTab" aria-label="回溯视图">
          <el-radio-button value="trace">事件回溯</el-radio-button>
          <el-radio-button value="compare">预案与案例比对</el-radio-button>
          <el-radio-button value="case">案例库</el-radio-button>
        </el-radio-group>
      </template>
      <template #actions>
        <el-button
          v-if="pageTab === 'case' && canCaseEdit"
          type="primary"
          :icon="Plus"
          @click="openCase()"
          >新增案例</el-button
        >
      </template>
    </AppPageHeader>

    <ReadOnlyAlert v-if="readOnly" />

    <div class="app-page__body">
      <div v-if="pageTab === 'trace'" class="trace-layout">
        <!-- 事件列表 -->
        <AppWorkspaceCard :padded="false" class="event-list">
          <div class="filter-stack">
            <AppFilterBar compact class="event-filter-bar">
              <el-input
                v-model="eventKeyword"
                class="app-filter-keyword"
                placeholder="事件标题 / 编号 / 关键字"
                clearable
                size="small"
                @keyup.enter="loadEvents"
              />
              <el-select
                v-model="statusFilter"
                placeholder="状态（待回溯）"
                clearable
                size="small"
                @change="loadEvents"
              >
                <el-option label="已推送" value="PUSHED" />
                <el-option label="处置中" value="HANDLING" />
                <el-option label="已闭环" value="CLOSED" />
              </el-select>
              <el-select
                v-model="categoryFilter"
                placeholder="事件类别"
                clearable
                filterable
                size="small"
                @change="loadEvents"
              >
                <el-option v-for="item in EVENT_TYPES" :key="item" :label="item" :value="item" />
              </el-select>
              <template #actions>
                <el-button
                  type="primary"
                  size="small"
                  :icon="Search"
                  :loading="eventsLoading"
                  @click="loadEvents"
                  >查询</el-button
                >
                <el-button
                  :icon="Refresh"
                  size="small"
                  circle
                  title="刷新"
                  aria-label="刷新"
                  :loading="loading"
                  @click="reload"
                />
              </template>
            </AppFilterBar>
            <p class="muted">默认展示已推送、处置中与已闭环事件。</p>
          </div>
          <div v-loading="eventsLoading" class="event-items">
            <div
              v-for="item in visibleEvents"
              :key="item.eventId"
              class="event-item"
              :class="{ active: item.eventId === selectedEventId }"
              @click="selectEvent(item)"
            >
              <div class="event-item-title">{{ item.title }}</div>
              <div class="event-item-meta">
                <AppStatusTag
                  :status="eventStatusLabel(item.status)"
                  :type="eventStatusTag(item.status)"
                />
                <span class="muted">{{ item.category }} · {{ text(item.level) }}</span>
              </div>
              <div class="muted">
                {{ text(item.eventNo) }} · {{ formatDateTime(item.occurredAt) }}
              </div>
            </div>
            <AppEmptyState
              v-if="!visibleEvents.length && !eventsLoading"
              :description="emptyDescription"
            >
              <el-button
                v-if="showSwitchChildren"
                size="small"
                type="primary"
                @click="switchToChildren"
                >切换为含下级查看</el-button
              >
            </AppEmptyState>
          </div>
        </AppWorkspaceCard>

        <!-- 事件详情 -->
        <AppWorkspaceCard v-loading="detailLoading" scrollable class="event-detail">
          <template v-if="eventDetail">
            <div class="detail-head">
              <div>
                <h3>{{ eventDetail.event.title }}</h3>
                <span class="muted">
                  {{ text(eventDetail.event.eventNo) }} · {{ eventDetail.event.category }} ·
                  {{ text(eventDetail.event.level) }} · {{ text(eventDetail.event.impactDegree) }}
                </span>
              </div>
              <div class="detail-actions">
                <AppStatusTag
                  :status="eventStatusLabel(eventDetail.event.status)"
                  :type="eventStatusTag(eventDetail.event.status)"
                />
                <el-button size="small" :icon="Connection" @click="startDirectCompare"
                  >发起比对</el-button
                >
                <el-button v-if="canTraceExport" size="small" :icon="Download" @click="exportTrace"
                  >导出回溯</el-button
                >
                <el-button
                  v-if="canCaseEdit && eventDetail.event.status === 'CLOSED'"
                  size="small"
                  :disabled="!!eventDetail.caseId"
                  @click="sinkCase"
                  >{{ eventDetail.caseId ? '已沉淀案例' : '沉淀案例' }}</el-button
                >
                <el-button
                  v-if="
                    canTemplateCreate &&
                    eventDetail.event.status === 'CLOSED' &&
                    eventDetail.disposal
                  "
                  size="small"
                  :disabled="!!eventDetail.templateId"
                  @click="sinkTemplate"
                  >{{ eventDetail.templateId ? '已沉淀模板' : '沉淀模板' }}</el-button
                >
                <el-button
                  v-if="canHandleEvent && eventDetail.event.status !== 'CLOSED'"
                  size="small"
                  type="primary"
                  @click="goGenerate"
                  >到方案生成办理</el-button
                >
              </div>
            </div>

            <el-descriptions :column="2" border size="small" class="event-desc">
              <el-descriptions-item label="事件标题">{{
                eventDetail.event.title
              }}</el-descriptions-item>
              <el-descriptions-item label="事件编号">{{
                text(eventDetail.event.eventNo)
              }}</el-descriptions-item>
              <el-descriptions-item label="类别 / 级别 / 影响">
                {{ eventDetail.event.category }}｜{{ text(eventDetail.event.level) }}｜{{
                  text(eventDetail.event.impactDegree)
                }}
              </el-descriptions-item>
              <el-descriptions-item label="发生地点">{{
                text(eventDetail.event.location)
              }}</el-descriptions-item>
              <el-descriptions-item label="发生时间">{{
                formatDateTime(eventDetail.event.occurredAt)
              }}</el-descriptions-item>
              <el-descriptions-item label="状态">{{
                eventStatusLabel(eventDetail.event.status)
              }}</el-descriptions-item>
              <el-descriptions-item label="关联预案">{{
                planName(eventDetail.event.linkedPlanId)
              }}</el-descriptions-item>
              <el-descriptions-item label="关联模板">{{
                templateName(eventDetail.event.linkedTemplateId)
              }}</el-descriptions-item>
              <el-descriptions-item label="方案生成时间">{{
                formatDateTime(eventDetail.event.generatedAt)
              }}</el-descriptions-item>
              <el-descriptions-item label="推送时间">{{
                formatDateTime(eventDetail.event.pushedAt)
              }}</el-descriptions-item>
              <el-descriptions-item label="推送回执" :span="2">{{
                text(eventDetail.event.receipt)
              }}</el-descriptions-item>
              <el-descriptions-item label="事件描述" :span="2">{{
                text(eventDetail.event.description)
              }}</el-descriptions-item>
            </el-descriptions>

            <el-tabs v-model="detailTab">
              <!-- 处置全过程：时间线、过程附件、任务与流程节点执行反馈 -->
              <el-tab-pane label="处置全过程" name="timeline">
                <div class="toolbar">
                  <span class="muted"
                    >时间线来自事件处置日志，附件归集现场视频、调度指令与轨迹。</span
                  >
                  <div class="toolbar-right">
                    <el-button size="small" @click="openEventAttachments">过程附件</el-button>
                  </div>
                </div>
                <el-timeline v-if="timelineRows.length">
                  <el-timeline-item
                    v-for="log in timelineRows"
                    :key="log.logId"
                    :timestamp="formatDateTime(log.logTime)"
                  >
                    <b>{{ log.title }}</b>
                    <span class="muted">
                      · {{ traceActionLabel(log.action) }} · {{ text(log.operator) }}</span
                    >
                    <div v-if="log.content" class="muted">{{ log.content }}</div>
                  </el-timeline-item>
                </el-timeline>
                <AppEmptyState v-else compact description="暂无过程记录" />

                <div class="section-head">
                  <span>处置方案任务</span>
                </div>
                <el-table
                  :data="disposalTasks"
                  size="small"
                >
                  <template #empty>
                    <AppEmptyState compact description="暂无处置任务（事件尚未生成方案）" />
                  </template>
                  <el-table-column label="#" width="50" align="center">
                    <template #default="{ row }">{{ text(row.no) }}</template>
                  </el-table-column>
                  <el-table-column label="任务" min-width="180">
                    <template #default="{ row }">{{ text(row.task) }}</template>
                  </el-table-column>
                  <el-table-column label="责任岗位" width="140">
                    <template #default="{ row }">{{ text(row.owner) }}</template>
                  </el-table-column>
                  <el-table-column label="时限" width="110">
                    <template #default="{ row }">{{ text(row.due) }}</template>
                  </el-table-column>
                  <el-table-column label="标准" min-width="220" show-overflow-tooltip>
                    <template #default="{ row }">{{ text(row.standard) }}</template>
                  </el-table-column>
                </el-table>

                <div class="section-head">
                  <span>处置流程节点</span>
                </div>
                <el-table
                  :data="disposalNodes"
                  size="small"
                >
                  <template #empty>
                    <AppEmptyState compact description="暂无流程节点（事件尚未生成方案）" />
                  </template>
                  <el-table-column label="#" width="50" align="center">
                    <template #default="{ row }">{{ text(row.no) }}</template>
                  </el-table-column>
                  <el-table-column label="节点" min-width="180">
                    <template #default="{ row }">{{ text(row.name) }}</template>
                  </el-table-column>
                  <el-table-column label="时限" width="110">
                    <template #default="{ row }">{{ text(row.duration) }}</template>
                  </el-table-column>
                  <el-table-column label="责任岗位" width="140">
                    <template #default="{ row }">{{ text(row.owner) }}</template>
                  </el-table-column>
                  <el-table-column label="输出" width="130">
                    <template #default="{ row }">{{ text(row.output) }}</template>
                  </el-table-column>
                  <el-table-column label="标准" min-width="220" show-overflow-tooltip>
                    <template #default="{ row }">{{ text(row.standard) }}</template>
                  </el-table-column>
                </el-table>
              </el-tab-pane>

              <!-- 资源调度与处置结果 -->
              <el-tab-pane label="资源与结果" name="outcome">
                <div class="section-head" style="margin-top: 0"><span>保障物资清单</span></div>
                <el-table :data="disposalResources" size="small">
                  <template #empty>
                    <AppEmptyState compact description="方案未配置保障物资" />
                  </template>
                  <el-table-column label="物资" min-width="180">
                    <template #default="{ row }">{{ text(row.name) }}</template>
                  </el-table-column>
                  <el-table-column label="需求" width="90" align="right">
                    <template #default="{ row }">{{ text(row.qty) }}</template>
                  </el-table-column>
                  <el-table-column label="单位" width="80">
                    <template #default="{ row }">{{ text(row.unit) }}</template>
                  </el-table-column>
                  <el-table-column label="库存" width="90" align="right">
                    <template #default="{ row }">{{ text(row.stock) }}</template>
                  </el-table-column>
                  <el-table-column label="缺口" width="90" align="right">
                    <template #default="{ row }">{{ text(row.gap) }}</template>
                  </el-table-column>
                  <el-table-column label="状态" width="100" align="center">
                    <template #default="{ row }">
                      <AppStatusTag
                        :status="text(row.status)"
                        :type="row.status === '可满足' ? 'success' : 'warning'"
                      />
                    </template>
                  </el-table-column>
                </el-table>

                <template v-if="eventStockMoves.length">
                  <div class="section-head"><span>关联物资出库进度</span></div>
                  <el-table :data="eventStockMoves" size="small">
                    <el-table-column prop="moveNo" label="单号" width="150" />
                    <el-table-column label="物资 / 数量" min-width="200">
                      <template #default="{ row }"
                        >{{ row.materialName }} {{ row.quantity }}{{ row.unit || '' }}</template
                      >
                    </el-table-column>
                    <el-table-column label="仓库" min-width="140">
                      <template #default="{ row }">{{ text(row.warehouseName) }}</template>
                    </el-table-column>
                    <el-table-column label="状态" width="100" align="center">
                      <template #default="{ row }">
                        <AppStatusTag
                          :status="STOCK_MOVE_STATUS[row.status] || row.status"
                          :type="
                            row.status === 'ACCEPTED'
                              ? 'success'
                              : row.status === 'REJECTED'
                                ? 'danger'
                                : 'warning'
                          "
                        />
                      </template>
                    </el-table-column>
                  </el-table>
                </template>

                <div class="section-head"><span>调度人员清单</span></div>
                <el-table :data="disposalStaffList" size="small">
                  <template #empty>
                    <AppEmptyState compact description="方案未匹配调度人员" />
                  </template>
                  <el-table-column label="姓名" width="110">
                    <template #default="{ row }">{{ text(row.name) }}</template>
                  </el-table-column>
                  <el-table-column label="角色" width="130">
                    <template #default="{ row }">{{ text(row.role) }}</template>
                  </el-table-column>
                  <el-table-column label="岗位" width="130">
                    <template #default="{ row }">{{ text(row.post) }}</template>
                  </el-table-column>
                  <el-table-column label="队伍" min-width="160">
                    <template #default="{ row }">{{ text(row.team) }}</template>
                  </el-table-column>
                  <el-table-column label="联系电话" width="150">
                    <template #default="{ row }">{{ text(row.phone) }}</template>
                  </el-table-column>
                </el-table>

                <div class="section-head"><span>处置结果摘要</span></div>
                <template v-if="eventOutcome">
                  <el-descriptions :column="3" border size="small">
                    <el-descriptions-item label="伤亡情况">
                      死亡 {{ eventOutcome.deathCount ?? 0 }} 人 / 受伤
                      {{ eventOutcome.injuryCount ?? 0 }} 人
                    </el-descriptions-item>
                    <el-descriptions-item label="直接经济损失">
                      {{
                        eventOutcome.directLoss == null ? '—' : `${eventOutcome.directLoss} 万元`
                      }}
                    </el-descriptions-item>
                    <el-descriptions-item label="间接经济损失">
                      {{
                        eventOutcome.indirectLoss == null ? '—' : `${eventOutcome.indirectLoss} 万元`
                      }}
                    </el-descriptions-item>
                    <el-descriptions-item label="到场时长">
                      {{ outcomeMinutes(eventOutcome.arrivedAt) }}
                    </el-descriptions-item>
                    <el-descriptions-item label="恢复时长">
                      {{ outcomeMinutes(eventOutcome.recoveredAt) }}
                    </el-descriptions-item>
                    <el-descriptions-item label="拥堵里程">
                      {{ eventOutcome.congestionKm == null ? '—' : `${eventOutcome.congestionKm} km` }}
                    </el-descriptions-item>
                    <el-descriptions-item label="影响车道">{{ text(eventOutcome.affectedLanes) }}</el-descriptions-item>
                    <el-descriptions-item label="涉及车辆">{{ eventOutcome.vehicleCount ?? '—' }}</el-descriptions-item>
                    <el-descriptions-item label="通行费减免/损失">
                      {{ eventOutcome.tollLoss == null ? '—' : `${eventOutcome.tollLoss} 万元` }}
                    </el-descriptions-item>
                    <el-descriptions-item label="研判原因 / 认定原因" :span="3">
                      {{ text(eventOutcome.causeJudged) }} / {{ text(eventOutcome.causeInvestigated) }}
                    </el-descriptions-item>
                    <el-descriptions-item label="态势预判 / 实际态势" :span="3">
                      {{ text(eventOutcome.trendForecast) }} / {{ text(eventOutcome.trendActual) }}
                    </el-descriptions-item>
                    <el-descriptions-item label="次生灾害预判 / 实际" :span="2">
                      {{ text(eventOutcome.secondaryForecast) }} / {{ text(eventOutcome.secondaryActual) }}
                    </el-descriptions-item>
                    <el-descriptions-item label="事前预警 / 事中监控">
                      {{ eventOutcome.monitoredBefore === 1 ? '有预警' : eventOutcome.monitoredBefore === 0 ? '无预警' : '—' }}
                      / {{ text(eventOutcome.monitoredDuring) }}
                    </el-descriptions-item>
                    <el-descriptions-item v-if="eventOutcome.disposalSummary" label="处置复盘摘要" :span="3">
                      {{ eventOutcome.disposalSummary }}
                    </el-descriptions-item>
                  </el-descriptions>
                </template>
                <div v-else class="app-inline-empty">暂无处置结果登记</div>
              </el-tab-pane>

              <!-- 专家评价：评价列表 + 内嵌提交表单 -->
              <el-tab-pane label="专家评价" name="reviews">
                <div class="section-head" style="margin-top: 0"><span>专家评价</span></div>
                <el-table
                  :data="eventDetail.reviews || []"
                  size="small"
                >
                  <template #empty>
                    <AppEmptyState compact description="该事件暂无专家评价" />
                  </template>
                  <el-table-column prop="expertName" label="专家" width="120" />
                  <el-table-column prop="expertField" label="领域" width="140" />
                  <el-table-column label="评分" width="90" align="right">
                    <template #default="{ row }">{{ row.score ?? '—' }}</template>
                  </el-table-column>
                  <el-table-column prop="reviewDate" label="评价日期" width="120" />
                  <el-table-column
                    prop="opinion"
                    label="评价意见"
                    min-width="280"
                    show-overflow-tooltip
                  />
                </el-table>

                <el-form
                  v-if="canReview && eventDetail.event.status !== 'CANCELED'"
                  label-position="top"
                  class="review-form"
                >
                  <el-row :gutter="12">
                    <el-col :span="6">
                      <el-form-item label="专家姓名">
                        <el-select
                          v-model="reviewForm.expertName"
                          filterable
                          allow-create
                          default-first-option
                          clearable
                          placeholder="选择已审专家，或直接手输外部专家"
                          style="width: 100%"
                          @focus="loadExpertOptions"
                          @change="onExpertPicked"
                        >
                          <el-option
                            v-for="item in expertOptions"
                            :key="item.expertId"
                            :label="item.expertName"
                            :value="item.expertName"
                          >
                            <span>{{ item.expertName }}</span>
                            <small class="expert-option-hint">{{
                              [item.field, item.unit].filter(Boolean).join(' · ')
                            }}</small>
                          </el-option>
                        </el-select>
                      </el-form-item>
                    </el-col>
                    <el-col :span="6">
                      <el-form-item label="专业领域">
                        <el-input v-model="reviewForm.expertField" maxlength="40" />
                      </el-form-item>
                    </el-col>
                    <el-col :span="5">
                      <el-form-item label="评分">
                        <el-input-number
                          v-model="reviewForm.score"
                          :min="1"
                          :max="100"
                          style="width: 100%"
                        />
                      </el-form-item>
                    </el-col>
                    <el-col :span="7">
                      <el-form-item label="评价日期">
                        <el-date-picker
                          v-model="reviewForm.reviewDate"
                          type="date"
                          value-format="YYYY-MM-DD"
                          style="width: 100%"
                        />
                      </el-form-item>
                    </el-col>
                    <el-col :span="24">
                      <el-form-item label="评价意见">
                        <el-input
                          v-model="reviewForm.opinion"
                          type="textarea"
                          :rows="2"
                          maxlength="500"
                          show-word-limit
                        />
                      </el-form-item>
                    </el-col>
                  </el-row>
                  <div class="form-actions">
                    <el-button type="primary" :loading="submitting" @click="submitReview"
                      >提交评价</el-button
                    >
                  </div>
                </el-form>
              </el-tab-pane>
            </el-tabs>
          </template>
          <AppEmptyState v-else description="请选择左侧事件查看回溯详情" />
        </AppWorkspaceCard>
      </div>

      <!-- 预案与案例独立比对 -->
      <AppWorkspaceCard v-else-if="pageTab === 'compare'" scrollable>
        <template #toolbar>
          <AppFilterBar actions-end>
            <el-select v-model="directEventType" placeholder="事件类别" clearable>
              <el-option v-for="item in EVENT_TYPES" :key="item" :label="item" :value="item" />
            </el-select>
            <el-select v-model="directLevel" placeholder="事件级别" clearable>
              <el-option v-for="item in LEVELS" :key="item" :label="item" :value="item" />
            </el-select>
            <el-input
              v-model="directKeyword"
              class="app-filter-keyword"
              placeholder="筛选预案 / 案例关键字"
              clearable
            />
            <el-select
              v-model="directPlanId"
              placeholder="选择已发布应急预案"
              filterable
              clearable
              style="width: 250px"
            >
              <el-option
                v-for="item in filteredDirectPlans"
                :key="item.planId"
                :label="
                  item.orgName
                    ? `${item.planName}（${item.version || 'V1.0'} · ${item.orgName}）`
                    : `${item.planName}（${item.version || 'V1.0'}）`
                "
                :value="item.planId"
              />
            </el-select>
            <el-select
              v-model="directCaseId"
              placeholder="选择历史案例"
              filterable
              clearable
              style="width: 250px"
            >
              <el-option
                v-for="item in filteredDirectCases"
                :key="item.caseId"
                :label="
                  item.orgName
                    ? `${item.title}（${text(item.caseDate)} · ${item.orgName}）`
                    : `${item.title}（${text(item.caseDate)}）`
                "
                :value="item.caseId"
              />
            </el-select>
            <template #actions>
              <el-button
                v-if="canTraceExport && directCompare"
                :icon="Download"
                @click="exportDirect"
                >导出比对结果</el-button
              >
              <el-button
                type="primary"
                :icon="Search"
                :loading="directCompareLoading"
                @click="runDirectCompare"
                >开始比对</el-button
              >
              <el-button
                :icon="Refresh"
                circle
                title="刷新"
                aria-label="刷新"
                :loading="loading"
                @click="reload"
              />
            </template>
          </AppFilterBar>
        </template>

        <div v-loading="directCompareLoading" class="direct-compare-body">
          <template v-if="directCompare">
            <!-- 顶部双主体对照头：左预案 / 右案例 -->
            <div class="compare-grid compare-hero-grid">
              <div class="compare-hero compare-hero--plan">
                <div class="compare-hero__top">
                  <span class="compare-badge compare-badge--plan">应急预案</span>
                  <el-tag size="small" effect="plain">{{
                    text(directCompare.plan.version)
                  }}</el-tag>
                  <el-tag size="small" type="primary" effect="light">{{
                    text(directCompare.plan.eventType)
                  }}</el-tag>
                </div>
                <div class="compare-hero__title">{{ directCompare.plan.planName }}</div>
                <div class="compare-hero__meta">
                  <span>适用级别：{{ text(directCompare.plan.levels) }}</span>
                  <span>·</span>
                  <span>响应流程 {{ directPlanNodes.length }} 步</span>
                </div>
              </div>
              <div class="compare-hero compare-hero--case">
                <div class="compare-hero__top">
                  <span class="compare-badge compare-badge--case">历史案例</span>
                  <el-tag size="small" effect="plain">{{
                    text(directCompare.planCase.caseDate)
                  }}</el-tag>
                  <el-tag size="small" type="success" effect="light">{{
                    text(directCompare.planCase.eventType)
                  }}</el-tag>
                </div>
                <div class="compare-hero__title">{{ directCompare.planCase.title }}</div>
                <div class="compare-hero__meta">
                  <span>实际处置时长：{{
                    text(directCompare.effectivenessCompare.caseDuration)
                  }}</span>
                  <span>·</span>
                  <span>处置步骤 {{ directCaseSteps.length }} 步</span>
                </div>
              </div>
            </div>

            <!-- 一、响应流程对照 -->
            <div class="compare-band-head">响应流程对比</div>
            <div class="compare-grid">
              <div class="compare-card compare-card--plan">
                <div class="compare-card__head">
                  <span>预案响应流程（{{ directPlanNodes.length }} 步）</span>
                </div>
                <el-table
                  :data="directPlanNodes"
                  size="small"
                >
                  <template #empty>
                    <AppEmptyState compact description="所选预案未配置流程节点" />
                  </template>
                  <el-table-column prop="no" label="#" width="44" align="center" />
                  <el-table-column label="节点名称" min-width="150">
                    <template #default="{ row }">{{ text(row.name) }}</template>
                  </el-table-column>
                  <el-table-column label="时限" width="118">
                    <template #default="{ row }">{{ text(row.duration) }}</template>
                  </el-table-column>
                  <el-table-column label="责任岗位" width="130" show-overflow-tooltip>
                    <template #default="{ row }">{{ text(row.owner) }}</template>
                  </el-table-column>
                </el-table>
              </div>
              <div class="compare-card compare-card--case">
                <div class="compare-card__head">
                  <span>案例处置步骤（{{ directCaseSteps.length }} 步）</span>
                </div>
                <el-table
                  :data="directCaseSteps"
                  size="small"
                >
                  <template #empty>
                    <AppEmptyState compact description="所选案例未记录处置步骤" />
                  </template>
                  <el-table-column prop="no" label="#" width="44" align="center" />
                  <el-table-column label="步骤名称" min-width="130">
                    <template #default="{ row }">{{ text(row.name) }}</template>
                  </el-table-column>
                  <el-table-column label="实际时间" width="110">
                    <template #default="{ row }">{{ formatDateTime(row.time) }}</template>
                  </el-table-column>
                  <el-table-column label="处置措施" min-width="170" show-overflow-tooltip>
                    <template #default="{ row }">{{ text(row.action) }}</template>
                  </el-table-column>
                </el-table>
              </div>
            </div>

            <!-- 二、资源调配对照 -->
            <div class="compare-band-head">资源调配对比</div>
            <div class="compare-grid">
              <div class="compare-card compare-card--plan">
                <div class="compare-card__head"><span>预案计划配置</span></div>
                <div class="compare-subblock">
                  <div class="compare-sublabel">联动物资</div>
                  <div v-if="directPlanResources.length" class="compare-chips">
                    <span
                      v-for="(item, idx) in directPlanResources"
                      :key="`pr-${idx}`"
                      class="compare-chip compare-chip--plan"
                      >{{ item }}</span
                    >
                  </div>
                  <div v-else class="muted">未配置联动物资</div>
                </div>
                <div class="compare-subblock">
                  <div class="compare-sublabel">联动人员</div>
                  <div v-if="directPlanStaff.length" class="compare-chips">
                    <span
                      v-for="(item, idx) in directPlanStaff"
                      :key="`ps-${idx}`"
                      class="compare-chip compare-chip--staff"
                      >{{ item }}</span
                    >
                  </div>
                  <div v-else class="muted">未配置联动人员规则</div>
                </div>
              </div>
              <div class="compare-card compare-card--case">
                <div class="compare-card__head"><span>案例实际投入</span></div>
                <div class="compare-subblock">
                  <div class="compare-sublabel">实际使用资源</div>
                  <div v-if="directCaseResources.length" class="compare-chips">
                    <span
                      v-for="(item, idx) in directCaseResources"
                      :key="`cr-${idx}`"
                      class="compare-chip compare-chip--case"
                      >{{ item }}</span
                    >
                  </div>
                  <div v-else class="muted">未记录实际资源调配</div>
                </div>
              </div>
            </div>

            <!-- 三、措施有效性对照 -->
            <div class="compare-band-head">措施有效性对比</div>
            <div class="compare-grid">
              <div class="compare-card compare-card--plan">
                <div class="compare-card__head"><span>预案执行标准</span></div>
                <ol v-if="directPlanStandards.length" class="standard-list">
                  <li v-for="item in directPlanStandards" :key="item.no" class="standard-item">
                    <span class="standard-no">{{ item.no }}</span>
                    <div class="standard-body">
                      <div v-if="item.name || item.duration" class="standard-title">
                        <span>{{ item.name }}</span>
                        <span v-if="item.duration" class="standard-time">{{ item.duration }}</span>
                      </div>
                      <div class="standard-desc">{{ item.standard }}</div>
                    </div>
                  </li>
                </ol>
                <div v-else class="muted">未配置执行标准</div>
              </div>
              <div class="compare-card compare-card--case">
                <div class="compare-card__head"><span>案例实际效果与复盘</span></div>
                <div class="effect-kpi">
                  <span class="effect-kpi__label">实际处置时长</span>
                  <span class="effect-kpi__value">{{
                    text(directCompare.effectivenessCompare.caseDuration)
                  }}</span>
                </div>
                <div class="compare-subblock">
                  <div class="compare-sublabel">案例摘要</div>
                  <p class="paragraph">
                    {{ text(directCompare.effectivenessCompare.caseSummary) }}
                  </p>
                </div>
                <div class="compare-subblock">
                  <div class="compare-sublabel">复盘评价</div>
                  <div class="evaluation-callout">
                    {{ text(directCompare.effectivenessCompare.caseEvaluation) }}
                  </div>
                </div>
              </div>
            </div>

            <template v-if="directCompare.rows?.length">
              <div class="compare-band-head">差异项明细对照</div>
              <el-table :data="directCompare.rows" size="small" border>
                <el-table-column prop="dimension" label="维度" width="110" />
                <el-table-column prop="planValue" label="预案要求" min-width="180" show-overflow-tooltip />
                <el-table-column prop="actualValue" label="案例实际" min-width="180" show-overflow-tooltip />
                <el-table-column label="差异判定" width="120" align="center">
                  <template #default="{ row }">
                    <el-tag
                      v-if="row.diff"
                      size="small"
                      :type="row.diff.includes('一致') || row.diff.includes('符合') ? 'success' : 'warning'"
                    >
                      {{ row.diff }}
                    </el-tag>
                    <span v-else class="muted">—</span>
                  </template>
                </el-table-column>
              </el-table>
            </template>
          </template>
          <AppEmptyState
            v-else
            description="请先选择一份已发布应急预案和一份历史案例，点击「开始比对」查看流程节点、资源调配与措施有效性对照"
          />
        </div>
      </AppWorkspaceCard>

      <!-- 案例库 -->
      <AppWorkspaceCard v-else :padded="false">
        <template #toolbar>
          <AppFilterBar
            actions-end
            :loading="casesLoading"
            @search="searchCases"
            @reset="resetCases"
          >
            <el-input
              v-model="caseKeyword"
              class="app-filter-keyword"
              placeholder="案例标题 / 摘要 / 关键字"
              clearable
              @keyup.enter="searchCases"
            />
            <el-select v-model="caseEventType" placeholder="事件类别" clearable filterable>
              <el-option v-for="item in EVENT_TYPES" :key="item" :label="item" :value="item" />
            </el-select>
            <template #actions>
              <el-button v-if="canCaseExport" :icon="Download" @click="exportCases"
                >导出案例</el-button
              >
              <el-button type="primary" :icon="Search" :loading="casesLoading" @click="searchCases"
                >查询</el-button
              >
              <el-button @click="resetCases">重置</el-button>
              <el-button
                :icon="Refresh"
                circle
                title="刷新"
                aria-label="刷新"
                :loading="loading"
                @click="reload"
              />
            </template>
          </AppFilterBar>
        </template>
        <el-table
          v-loading="casesLoading"
          :data="pagedCases"
          size="small"
          row-key="caseId"
          height="100%"
        >
          <el-table-column prop="title" label="案例标题" min-width="200" show-overflow-tooltip />
          <el-table-column prop="orgName" label="所属单位" width="110" show-overflow-tooltip />
          <el-table-column prop="eventType" label="事件类别" width="90" />
          <el-table-column label="级别" width="70" align="center">
            <template #default="{ row }">{{ text(row.level) }}</template>
          </el-table-column>
          <el-table-column label="日期" width="96" align="center">
            <template #default="{ row }">{{ text(row.caseDate) }}</template>
          </el-table-column>
          <el-table-column label="地点" width="120" show-overflow-tooltip>
            <template #default="{ row }">{{ text(row.location) }}</template>
          </el-table-column>
          <el-table-column label="关联预案" min-width="140" show-overflow-tooltip>
            <template #default="{ row }">{{ planName(row.planId) }}</template>
          </el-table-column>
          <el-table-column label="处置时长" width="90" align="center">
            <template #default="{ row }">{{ text(row.duration) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="120" fixed="right" align="center">
            <template #default="{ row }">
              <el-button v-if="canCaseEdit" link type="primary" @click="openCase(row)"
                >编辑</el-button
              >
              <el-button v-if="canCaseEdit" link type="danger" @click="removeCase(row)"
                >删除</el-button
              >
            </template>
          </el-table-column>
          <template #empty>
            <AppEmptyState compact description="暂无案例" />
          </template>
        </el-table>
        <template #footer>
          <AppPagination
            v-model:page="casePage"
            v-model:page-size="casePageSize"
            :total="cases.length"
          />
        </template>
      </AppWorkspaceCard>
    </div>

    <!-- 案例表单 -->
    <el-dialog
      v-model="caseDialog"
      :title="caseForm.caseId ? '编辑案例' : '新增案例'"
      width="860px"
    >
      <el-form label-position="top">
        <el-row :gutter="12">
          <el-col :span="16">
            <el-form-item label="案例标题" required>
              <el-input v-model="caseForm.title" maxlength="200" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="事件类别" required>
              <el-select v-model="caseForm.eventType" filterable style="width: 100%">
                <el-option v-for="item in EVENT_TYPES" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="级别">
              <el-select v-model="caseForm.level" clearable style="width: 100%">
                <el-option v-for="item in LEVELS" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="发生日期">
              <el-date-picker
                v-model="caseForm.caseDate"
                type="date"
                value-format="YYYY-MM-DD"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="处置时长">
              <el-input v-model="caseForm.duration" placeholder="如 3 小时 20 分" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="发生地点">
              <el-input v-model="caseForm.location" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="关联预案">
              <el-select v-model="caseForm.planId" clearable filterable style="width: 100%">
                <el-option
                  v-for="item in publishedPlans"
                  :key="item.planId"
                  :label="`${item.planName}（${item.version}）`"
                  :value="item.planId"
                />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="案例摘要">
              <el-input v-model="caseForm.summary" type="textarea" :rows="2" maxlength="1000" />
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="使用资源">
              <el-input v-model="caseForm.resources" placeholder="物资、队伍与运力使用情况" />
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="复盘结论">
              <el-input v-model="caseForm.evaluation" type="textarea" :rows="2" maxlength="1000" />
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="关键字">
              <el-input v-model="caseForm.keywords" placeholder="逗号分隔，用于匹配比对" />
            </el-form-item>
          </el-col>
        </el-row>

        <div class="section-head">
          <span>处置步骤</span>
          <el-button size="small" :icon="Plus" @click="addCaseStep">增加步骤</el-button>
        </div>
        <el-table :data="caseSteps" size="small">
          <template #empty>
            <AppEmptyState compact description="暂未登记处置步骤" />
          </template>
          <el-table-column label="#" width="50" align="center">
            <template #default="{ row }">{{ row.no }}</template>
          </el-table-column>
          <el-table-column label="步骤名称" min-width="150">
            <template #default="{ row }">
              <el-input v-model="row.name" size="small" maxlength="100" />
            </template>
          </el-table-column>
          <el-table-column label="时间" width="120">
            <template #default="{ row }">
              <el-input v-model="row.time" size="small" maxlength="50" />
            </template>
          </el-table-column>
          <el-table-column label="处置措施" min-width="220">
            <template #default="{ row }">
              <el-input v-model="row.action" size="small" maxlength="200" />
            </template>
          </el-table-column>
          <el-table-column label="操作" width="80" align="center">
            <template #default="{ $index }">
              <el-button link type="danger" @click="removeCaseStep($index)">删除</el-button>
            </template>
          </el-table-column>
        </el-table>
      </el-form>
      <template #footer>
        <el-button @click="caseDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitCase">保存</el-button>
      </template>
    </el-dialog>

    <PlanAttachmentDrawer
      v-model="attachmentVisible"
      biz-type="EVENT"
      :biz-id="attachmentBizId"
      :can-upload="attachmentCanUpload"
      title="事件过程附件"
    />
  </section>
</template>

<style scoped>
.plan-page {
  gap: var(--space-3);
}

.header-actions,
.toolbar,
.toolbar-right,
.detail-actions,
.filter-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.toolbar {
  flex: 0 0 auto;
  margin-bottom: 10px;
}

.case-toolbar {
  flex: 1;
  margin-bottom: 0;
}
.toolbar-right {
  margin-left: auto;
}
.trace-layout {
  display: grid;
  flex: 1;
  grid-template-columns: 320px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  min-height: 0;
  gap: var(--space-3);
}
.page-card {
  display: flex;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
  padding: 0;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow);
}
.event-list {
  min-height: 0;
}
.filter-stack {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  gap: 8px;
  padding: 12px 12px 10px;
  border-bottom: 1px solid var(--line-2);
}
.event-items {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  overflow: auto;
  padding: 10px 12px 12px;
}
.event-item {
  padding: 8px 10px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.15s;
}
.event-item:hover {
  border-color: var(--el-color-primary-light-5);
}
.event-item.active {
  border-color: var(--el-color-primary);
  background: var(--el-color-primary-light-9);
}
.event-item-title {
  margin-bottom: 4px;
  font-weight: 600;
  font-size: 13px;
}
.event-item-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 2px;
}
.event-detail {
  min-height: 0;
}
.event-filter-bar {
  width: 100%;
}
.detail-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.detail-head h3 {
  margin: 0 0 4px;
  font-size: 16px;
  font-weight: 650;
}
.event-desc {
  margin-bottom: 8px;
}
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 16px 0 8px;
  font-weight: 600;
}
.paragraph {
  margin: 0;
  color: var(--el-text-color-regular);
  font-size: 13px;
  line-height: 1.7;
}
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.direct-compare-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 220px;
}
.compare-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  align-items: stretch;
}
.compare-hero {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 14px 16px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: var(--r-card, 10px);
  background: #fff;
}
.compare-hero--plan {
  border-color: var(--primary-line);
  background: var(--surface-tint);
}
.compare-hero--case {
  border-color: var(--success-bg);
  background: var(--surface-tint);
}
.compare-hero__top {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.compare-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
}
.compare-badge--plan {
  background: var(--primary-soft);
  color: var(--primary-hover);
}
.compare-badge--case {
  background: var(--success-bg);
  color: var(--success-ink);
}
.compare-hero__title {
  color: var(--ink);
  font-size: 16px;
  font-weight: 650;
  line-height: 1.4;
}
.compare-hero__meta {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.compare-band-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 4px;
  color: var(--ink);
  font-size: 14px;
  font-weight: 650;
}
.compare-band-head::before {
  content: '';
  width: 3px;
  height: 14px;
  border-radius: 2px;
  background: var(--el-color-primary);
}
.compare-card {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 14px 16px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: var(--r-card, 10px);
  background: #fff;
  box-shadow: 0 2px 8px rgb(15 23 42 / 3%);
}
.compare-card--plan {
  border-top: 2px solid var(--primary-line);
}
.compare-card--case {
  border-top: 2px solid var(--success);
}
.compare-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
}
.compare-subblock {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.compare-sublabel {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  font-weight: 600;
}
.compare-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.compare-chip {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 6px;
  font-size: 12px;
  line-height: 1.5;
}
.compare-chip--plan {
  border: 1px solid var(--primary-line);
  background: var(--primary-soft);
  color: var(--brand-deep);
}
.compare-chip--staff {
  border: 1px solid var(--line-2);
  background: var(--surface-muted);
  color: var(--ink-2);
}
.compare-chip--case {
  border: 1px solid var(--success-bg);
  background: var(--success-bg);
  color: var(--success-ink);
}
.standard-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.standard-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--surface-muted);
}
.standard-no {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  margin-top: 1px;
  border-radius: 50%;
  background: var(--primary-soft);
  color: var(--primary-hover);
  font-size: 11px;
  font-weight: 600;
}
.standard-body {
  flex: 1;
  min-width: 0;
}
.standard-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 2px;
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
}
.standard-time {
  flex: none;
  padding: 1px 6px;
  border-radius: 4px;
  background: var(--line-2);
  color: var(--ink-3);
  font-size: 11px;
  font-weight: 500;
}
.standard-desc {
  color: var(--el-text-color-regular);
  font-size: 12px;
  line-height: 1.6;
}
.effect-kpi {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 14px;
  border-radius: 8px;
  background: var(--success-bg);
  border: 1px solid var(--success-bg);
}
.effect-kpi__label {
  color: var(--success-ink);
  font-size: 12px;
  font-weight: 600;
}
.effect-kpi__value {
  color: var(--success-ink);
  font-size: 16px;
  font-weight: 700;
}
.evaluation-callout {
  padding: 10px 12px;
  border: 1px solid var(--line-2);
  border-radius: 6px;
  background: var(--thead);
  color: var(--el-text-color-regular);
  font-size: 13px;
  line-height: 1.7;
}
.review-form {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px dashed var(--line);
}
.form-actions {
  display: flex;
  justify-content: flex-end;
}
.expert-option-hint {
  float: right;
  margin-left: 12px;
  color: var(--el-text-color-secondary);
  font-size: 11px;
}
@media (max-width: 1100px) {
  .trace-layout {
    grid-template-columns: 1fr;
    grid-template-rows: 280px minmax(0, 1fr);
    overflow: auto;
  }
  .compare-grid {
    grid-template-columns: 1fr;
  }
}
</style>
