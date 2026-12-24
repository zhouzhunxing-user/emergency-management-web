<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  Edit,
  MapLocation,
  Paperclip,
  Plus,
  Promotion,
  Refresh,
  Search,
  View,
} from '@element-plus/icons-vue'
import {
  addPlanEvent,
  adjustPlanDisposal,
  cancelPlanEvent,
  closePlanEvent,
  confirmPlanEvent,
  deletePlanEvent,
  editPlanEvent,
  startPlanEvent,
  generatePlanDisposal,
  getPlanEvent,
  getPlanEventMatches,
  getPlanEventStats,
  getPlanLinkOptions,
  getPlanScopeSummary,
  listPlanEvents,
  listPlanSynergyLinks,
  pushPlanEvent,
  recordExecutionFeedback,
  simulateExternalPush,
} from '@/api/plan'
import { createMovesFromEvent } from '@/api/resource'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppKpiStrip from '@/components/common/AppKpiStrip.vue'
import { formatDateTime } from '@/utils/format'
import { calcExecStats, execStatusLabel, execStatusTag } from '@/utils/planExecution'
import { useAuthStore } from '@/stores/auth'
import { useDictOptions } from '@/composables/useDictOptions'
import PlanAttachmentDrawer from './PlanAttachmentDrawer.vue'
import { buildTransferRoute, materialOptionLabel } from '@/utils/share'
import { validateWarehouseCoordPair } from '@/utils/resource'
import WarehouseCoordPicker from '@/views/resource/WarehouseCoordPicker.vue'
import { useVisualRegions } from '@/composables/useVisualRegions'
import { confirmEventOutcome, getEventOutcome, saveEventOutcome } from '@/api/event'
import type { EventOutcome } from '@/types/event'
import {
  type PlanEvent,
  type PlanEventDetail,
  type PlanEventMatches,
  type PlanEventStats,
  type PlanLinkOptions,
  type PlanMatchCandidate,
  type PlanPush,
  type PlanScopeSummary,
  type PlanSimulatePushRequest,
  type PlanSnapshotRow,
  type PlanSynergyLink,
} from '@/types/plan'

const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()
/** 流程节点责任岗位、事件类别与预案业务字典候选：统一取系统字典 */
const { dictOptions, loadDictOptions } = useDictOptions([
  'emg_rescue_post',
  'emg_event_type',
  'emg_event_level',
  'emg_impact_degree',
  'emg_impact_scope',
  'emg_road_direction',
])
/** 标准区域与路线候选：一张图区域坐标跨模块复用 */
const { regions: visualRegions, regionOptions, roadOptions } = useVisualRegions()
const eventCoordPickerVisible = ref(false)
const loading = ref(false)
const detailLoading = ref(false)
const matchesLoading = ref(false)
const submitting = ref(false)

const EVENT_TYPES = computed(() => (dictOptions.emg_event_type || []).map((item) => item.value))
const LEVELS = computed(() => (dictOptions.emg_event_level || []).map((item) => item.value))
const IMPACTS = computed(() => (dictOptions.emg_impact_degree || []).map((item) => item.value))
const SCOPES = computed(() => (dictOptions.emg_impact_scope || []).map((item) => item.value))
const DIRECTIONS = computed(() => (dictOptions.emg_road_direction || []).map((item) => item.value))
const EVENT_STATUS: Record<string, string> = {
  PENDING: '待生成方案',
  GENERATED: '已生成初稿',
  PUSHED: '已推送',
  HANDLING: '处置中',
  CLOSED: '已闭环',
  CANCELED: '已作废',
}
const DISPOSAL_STATUS: Record<string, string> = {
  DRAFT: '草稿',
  PUSHED: '已推送',
  CLOSED: '已闭环',
  CANCELED: '已作废',
}
const MOVE_STATUS: Record<string, string> = {
  PENDING: '待审批',
  ACCEPTED: '已出库',
  REJECTED: '已驳回',
}

const scopeSummary = ref<PlanScopeSummary>()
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
const pushChannel = computed(() => detail.value?.pushChannel)

const can = (permission: string) => authStore.hasPermission(permission)
const writable = computed(() => !authStore.readOnly)
const canCreateEvent = computed(() => writable.value && can('plan:event:create'))
/** 模拟外部推送入口：仅开发/演示环境开启且具备登记事件权限时显示 */
const canSimulatePush = computed(() => canCreateEvent.value && !!scopeSummary.value?.demoEnabled)
const canEditEvent = computed(
  () =>
    writable.value &&
    (can('plan:event:create') || can('plan:event:confirm') || can('plan:event:generate')),
)
const canConfirm = computed(() => writable.value && can('plan:event:confirm'))
const canGenerate = computed(() => writable.value && can('plan:event:generate'))
const canPush = computed(() => writable.value && can('plan:event:push'))
const canStartEvent = computed(
  () =>
    writable.value &&
    (can('plan:event:close') || can('plan:event:push') || can('plan:event:generate')),
)
const canCancelEvent = computed(
  () =>
    writable.value &&
    (can('plan:event:close') || can('plan:event:confirm') || can('plan:event:create')),
)
const canStockRequest = computed(
  () =>
    writable.value &&
    (can('resource:stock:out') || can('plan:event:push') || can('plan:event:generate')),
)
const canStockRequestForCurrent = computed(
  () =>
    canStockRequest.value &&
    ['GENERATED', 'PUSHED', 'HANDLING'].includes(currentEvent.value?.status || ''),
)
/** 缺口调拨入口权限：预案岗位无物资权限时直接隐藏，避免点进去撞 /403 */
const canTransferCreate = computed(
  () => writable.value && can('resource:material:list') && can('resource:transfer:create'),
)
const canClose = computed(() => writable.value && can('plan:event:close'))
const canEditOutcome = computed(() => writable.value && can('event:outcome:edit'))
const outcome = ref<EventOutcome>()
const outcomeDialog = ref(false)
const outcomeSaving = ref(false)
const outcomeForm = reactive<EventOutcome>({ eventId: 0 })
/** 过程附件上传权限：战时处置与调度环节均可上传现场视频、调度指令、轨迹等附件 */
const canEventUpload = computed(
  () =>
    writable.value &&
    (can('plan:event:generate') || can('plan:event:push') || can('plan:event:close')),
)
const canTraceView = computed(() => can('plan:trace:view'))
const attachmentVisible = ref(false)

const filters = reactive({ status: '', category: '', keyword: '' })
const events = ref<PlanEvent[]>([])
const eventStats = ref<PlanEventStats>()
const currentEvent = ref<PlanEvent>()
const detail = ref<PlanEventDetail>()
const matches = ref<PlanEventMatches>()
const synergyLinks = ref<PlanSynergyLink[]>([])
const selectedCandidateKey = ref<string>()
const linkOptions = ref<PlanLinkOptions>({ materials: [], staff: [], teams: [] })
/** 候选预案预览页签：流程节点 / 执行任务 / 联动人员 / 保障物资 */
const candidateTab = ref('nodes')
/** 处置方案页签：流程节点 / 执行任务 / 联动人员 / 保障物资与出库 / 调整与推送记录 */
const disposalTab = ref('nodes')
/** 匹配区折叠面板：PENDING 直接展开，GENERATED 默认收起 */
const matchCollapse = ref<string[]>(['match'])
/** 协同联动参考折叠面板：默认收起为单行条 */
const synergyCollapse = ref<string[]>([])
// 生成方案后状态由 PENDING 变为 GENERATED，自动把匹配区收进折叠面板
watch(
  () => currentEvent.value?.status,
  (status) => {
    matchCollapse.value = status === 'PENDING' ? ['match'] : []
  },
)

const confirmForm = reactive({ level: '', impactDegree: '' })
const levelDialogVisible = ref(false)
const adjustNote = ref('')
const adjustDialogVisible = ref(false)
const adjustTab = ref('nodes')
const adjustDraft = reactive<{
  note: string
  nodes: PlanSnapshotRow[]
  tasks: PlanSnapshotRow[]
  resources: PlanSnapshotRow[]
  staff: PlanSnapshotRow[]
}>({
  note: '',
  nodes: [],
  tasks: [],
  resources: [],
  staff: [],
})

const registerVisible = ref(false)
const editingEventId = ref<number | null>(null)
const registerForm = reactive({
  title: '',
  category: '',
  eventType: '',
  level: '',
  impactDegree: '',
  impactScope: '',
  road: '',
  direction: '',
  region: '',
  regionId: null as number | null,
  longitude: null as number | null,
  latitude: null as number | null,
  location: '',
  occurredAt: '',
  sourceSystem: '',
  reporter: '',
  description: '',
  keywords: '',
  casualties: '',
  weather: '',
  vehicles: '',
})

const simulateVisible = ref(false)
const simulateSubmitting = ref(false)
const simulateForm = reactive({
  title: '',
  category: '交通事故',
  level: 'Ⅲ级',
  impactDegree: '较严重',
  impactScope: '点位级',
  road: '',
  location: '',
  description: '',
  externalEventNo: '',
})
const payloadDialogVisible = ref(false)
const payloadViewText = ref('')

const kpiItems = computed(() => [
  { label: '待生成方案', value: eventStats.value?.pending || 0, tone: 'warning' as const },
  { label: '已生成初稿', value: eventStats.value?.generated || 0 },
  { label: '已推送', value: eventStats.value?.pushed || 0, tone: 'primary' as const },
  { label: '已闭环', value: eventStats.value?.closed || 0, tone: 'success' as const },
])

const selectedCandidate = computed<PlanMatchCandidate | undefined>(() =>
  matches.value?.candidates.find((item) => item.candidateKey === selectedCandidateKey.value),
)

const disposal = computed(() => detail.value?.disposal || undefined)
const disposalNodes = computed(() => disposal.value?.nodes || [])
const disposalTasks = computed(() => disposal.value?.tasks || [])
const disposalResources = computed(() => disposal.value?.resources || [])
const disposalStaff = computed(() => disposal.value?.staff || [])
const disposalAdjustments = computed(() => disposal.value?.adjustments || [])
const pushes = computed(() => detail.value?.pushes || [])
const stockMoves = computed(() => detail.value?.stockMoves || [])

const needConfirm = computed(() => {
  const event = currentEvent.value
  if (!event || event.status === 'CLOSED' || event.status === 'CANCELED') return false
  return (
    !event.level ||
    !event.impactDegree ||
    event.levelSource === '待人工确认' ||
    event.impactSource === '待人工确认'
  )
})

/** 四步业务状态条当前进度：接报定级 → 匹配生成方案 → 推送与现场处置 → 结果与闭环 */
const stepActive = computed(() => {
  const event = currentEvent.value
  if (!event) return 0
  switch (event.status) {
    case 'PENDING':
      // 已定级（级别与影响程度齐备）进入第 2 步，否则停留在接报定级
      return needConfirm.value ? 0 : 1
    case 'GENERATED':
    case 'PUSHED':
    case 'HANDLING':
      return 2
    case 'CLOSED':
      return 4
    default:
      return 0
  }
})

/** 预案匹配区仅在待定级或已生成初稿（可切换预案）阶段展示 */
const showMatchArea = computed(() =>
  ['PENDING', 'GENERATED'].includes(currentEvent.value?.status || ''),
)
/** 处置结果区仅进入推送/处置/闭环阶段或已登记结果时展示 */
const showOutcomeSection = computed(
  () =>
    ['PUSHED', 'HANDLING', 'CLOSED'].includes(currentEvent.value?.status || '') || !!outcome.value,
)
/** 回溯与复盘入口：具备查看权限且事件已进入推送、处置或闭环阶段 */
const showTraceEntry = computed(
  () =>
    canTraceView.value &&
    ['PUSHED', 'HANDLING', 'CLOSED'].includes(currentEvent.value?.status || ''),
)
/** 协同联动参考命中条数 */
const synergyMatchedCount = computed(() => synergyLinks.value.filter((item) => item.matched).length)

const canRegenerate = computed(
  () =>
    canGenerate.value &&
    !!disposal.value &&
    disposal.value.status === 'DRAFT' &&
    currentEvent.value?.status !== 'PUSHED' &&
    currentEvent.value?.status !== 'HANDLING' &&
    currentEvent.value?.status !== 'CLOSED' &&
    currentEvent.value?.status !== 'CANCELED',
)

const showExecProgress = computed(() =>
  ['PUSHED', 'HANDLING', 'CLOSED'].includes(currentEvent.value?.status || ''),
)
const canFeedbackCurrent = computed(
  () =>
    canStartEvent.value &&
    !!disposal.value &&
    ['PUSHED', 'HANDLING'].includes(currentEvent.value?.status || ''),
)
const nodeExecStats = computed(() => calcExecStats(disposalNodes.value))
const taskExecStats = computed(() => calcExecStats(disposalTasks.value))

const feedbackDialogVisible = ref(false)
const feedbackSaving = ref(false)
const feedbackForm = reactive<{
  targetType: 'NODE' | 'TASK'
  no: number
  targetName: string
  execStatus: 'PENDING' | 'IN_PROGRESS' | 'DONE' | 'ABNORMAL'
  feedback: string
}>({
  targetType: 'NODE',
  no: 1,
  targetName: '',
  execStatus: 'DONE',
  feedback: '',
})

function openFeedbackDialog(targetType: 'NODE' | 'TASK', row: PlanSnapshotRow) {
  feedbackForm.targetType = targetType
  feedbackForm.no = Number(row.no) || 1
  feedbackForm.targetName = String(targetType === 'NODE' ? row.name || '' : row.task || '')
  const cur = String(row.execStatus || 'PENDING')
  feedbackForm.execStatus = (
    ['PENDING', 'IN_PROGRESS', 'DONE', 'ABNORMAL'].includes(cur) ? cur : 'PENDING'
  ) as 'PENDING' | 'IN_PROGRESS' | 'DONE' | 'ABNORMAL'
  feedbackForm.feedback = String(row.feedback || '')
  feedbackDialogVisible.value = true
}

async function submitExecutionFeedback() {
  const event = currentEvent.value
  if (!event?.eventId || feedbackSaving.value) return
  feedbackSaving.value = true
  try {
    await recordExecutionFeedback(event.eventId, {
      targetType: feedbackForm.targetType,
      no: feedbackForm.no,
      execStatus: feedbackForm.execStatus,
      feedback: feedbackForm.feedback.trim(),
    })
    ElMessage.success('执行反馈已记录')
    feedbackDialogVisible.value = false
    await selectEvent(event)
  } catch {
    /* request 层提示 */
  } finally {
    feedbackSaving.value = false
  }
}

onMounted(async () => {
  void loadDictOptions()
  await reloadAll()
})

// 站内信/回溯跳转同页切换事件时，直接切目标事件
watch(
  () => route.query.eventId,
  async (value) => {
    const eventId = Number(value)
    if (!eventId) return
    if (currentEvent.value?.eventId === eventId) return
    const row = events.value.find((item) => item.eventId === eventId)
    if (row) {
      await selectEvent(row)
    } else {
      await reloadAll()
    }
  },
)

watch(
  () => authStore.scopeVersion,
  () => {
    // 切机构后旧机构的选中态、结果与打开中的弹窗一律作废
    currentEvent.value = undefined
    detail.value = undefined
    matches.value = undefined
    outcome.value = undefined
    selectedCandidateKey.value = ''
    adjustNote.value = ''
    adjustDialogVisible.value = false
    feedbackDialogVisible.value = false
    outcomeDialog.value = false
    levelDialogVisible.value = false
    registerVisible.value = false
    simulateVisible.value = false
    payloadDialogVisible.value = false
    attachmentVisible.value = false
    editingEventId.value = null
    synergyLinks.value = []
    candidateTab.value = 'nodes'
    disposalTab.value = 'nodes'
    matchCollapse.value = ['match']
    synergyCollapse.value = []
    linkOptions.value = { materials: [], staff: [], teams: [] }
    void reloadAll()
  },
)

function nowText() {
  // 只取一次当前时刻，避免跨零点时日期与时分秒来自不同瞬间拼出差一天的时间
  const now = new Date()
  const dateText = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(now)
  // 用 h23 而非 hour12:false，杜绝零点被格式化成 24:xx 导致后端拒收
  const timeText = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai',
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(now)
  return `${dateText} ${timeText}`
}

function statusLabel(status: string | undefined) {
  return EVENT_STATUS[status || ''] || status || '—'
}

function disposalStatusLabel(status: string | undefined) {
  return DISPOSAL_STATUS[status || ''] || status || '—'
}

function statusTag(status: string | undefined) {
  if (status === 'CLOSED') return 'success'
  if (status === 'PUSHED' || status === 'HANDLING') return 'primary'
  if (status === 'GENERATED') return 'warning'
  if (status === 'CANCELED') return 'danger'
  return 'info'
}

function moveStatusLabel(status: string | undefined) {
  return MOVE_STATUS[status || ''] || status || '—'
}

function moveStatusTag(status: string | undefined) {
  if (status === 'ACCEPTED') return 'success'
  if (status === 'REJECTED') return 'danger'
  return 'warning'
}

async function reloadAll() {
  await Promise.all([loadEvents(), loadKpi(), loadScope()])
  if (currentEvent.value) return
  if (!events.value.length) return
  // 首次带 eventId 进入时直接选中目标事件，避免先白拉 events[0] 全套详情
  const queryEventId = Number(route.query.eventId)
  const target = queryEventId
    ? events.value.find((item) => item.eventId === queryEventId)
    : undefined
  await selectEvent(target || events.value[0])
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
  // switchCurrentOrg 会递增 scopeVersion，watcher 已负责清态与重载，不再重复请求
  await authStore.switchCurrentOrg(orgId, true)
}

async function loadEvents() {
  loading.value = true
  try {
    events.value = await listPlanEvents({
      status: filters.status || undefined,
      category: filters.category || undefined,
      keyword: filters.keyword.trim() || undefined,
    })
  } catch {
    events.value = []
  } finally {
    loading.value = false
  }
}

/** 重置左侧事件筛选并重载列表 */
async function resetFilters() {
  filters.status = ''
  filters.category = ''
  filters.keyword = ''
  await loadEvents()
}

async function loadKpi() {
  try {
    eventStats.value = await getPlanEventStats()
  } catch {
    eventStats.value = undefined
  }
}

async function selectEvent(row: PlanEvent) {
  currentEvent.value = row
  detail.value = undefined
  matches.value = undefined
  selectedCandidateKey.value = undefined
  adjustNote.value = ''
  candidateTab.value = 'nodes'
  disposalTab.value = 'nodes'
  synergyCollapse.value = []
  matchCollapse.value = row.status === 'PENDING' ? ['match'] : []
  await loadDetail(row.eventId!)
  await loadMatches()
}

// ------------------------------------------------------------------ 协同联动参考
async function loadSynergyLinks(eventId: number) {
  try {
    synergyLinks.value = await listPlanSynergyLinks(eventId)
  } catch {
    synergyLinks.value = []
  }
}

async function loadDetail(eventId: number) {
  detailLoading.value = true
  try {
    const data = await getPlanEvent(eventId)
    detail.value = data
    currentEvent.value = data.event
    confirmForm.level = data.event.level || ''
    confirmForm.impactDegree = data.event.impactDegree || ''
    await loadOutcome(eventId)
    await loadSynergyLinks(eventId)
  } catch {
    detail.value = undefined
    synergyLinks.value = []
  } finally {
    detailLoading.value = false
  }
}

async function loadOutcome(eventId: number) {
  try {
    outcome.value = (await getEventOutcome(eventId)) || undefined
  } catch {
    outcome.value = undefined
  }
}

function openOutcome() {
  const event = currentEvent.value
  if (!event) return
  const base = outcome.value
  Object.assign(outcomeForm, {
    outcomeId: base?.outcomeId,
    eventId: event.eventId,
    // 首次登记才默认带出上报/发生时间；编辑已有结果严格保留原值，避免误触发重新确认
    reportedAt: base ? base.reportedAt || undefined : event.reportedAt || event.occurredAt,
    arrivedAt: base?.arrivedAt,
    recoveredAt: base?.recoveredAt,
    closedAt: base?.closedAt,
    targetArriveMinutes: base?.targetArriveMinutes,
    deathCount: base?.deathCount ?? 0,
    injuryCount: base?.injuryCount ?? 0,
    vehicleCount: base?.vehicleCount ?? 0,
    directLoss: base?.directLoss,
    indirectLoss: base?.indirectLoss,
    tollLoss: base?.tollLoss,
    affectedLanes: base?.affectedLanes,
    congestionKm: base?.congestionKm,
    causeJudged: base?.causeJudged,
    causeInvestigated: base?.causeInvestigated,
    trendForecast: base?.trendForecast,
    trendActual: base?.trendActual,
    secondaryForecast: base?.secondaryForecast,
    secondaryActual: base?.secondaryActual,
    monitoredBefore: base?.monitoredBefore ?? 0,
    monitoredDuring: base?.monitoredDuring,
    satisfaction: base?.satisfaction,
    disposalSummary: base?.disposalSummary,
    remark: '',
  })
  outcomeDialog.value = true
}

async function submitOutcome() {
  if (!outcomeForm.closedAt) {
    ElMessage.warning('请填写处置结束时间')
    return
  }
  outcomeSaving.value = true
  try {
    await saveEventOutcome({ ...outcomeForm })
    ElMessage.success('处置结果已保存')
    outcomeDialog.value = false
    await loadDetail(outcomeForm.eventId)
    await loadEvents()
  } catch {
    /* request 层提示 */
  } finally {
    outcomeSaving.value = false
  }
}

async function confirmOutcome() {
  const outcomeId = outcome.value?.outcomeId
  const eventId = currentEvent.value?.eventId
  if (!outcomeId || !eventId) return
  const confirmed = await ElMessageBox.confirm(
    '确认处置结果？确认后可用于评估与统计。',
    '确认处置结果',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  outcomeSaving.value = true
  try {
    await confirmEventOutcome(outcomeId)
    ElMessage.success('处置结果已确认')
    await loadDetail(eventId)
  } catch {
    /* request 层提示 */
  } finally {
    outcomeSaving.value = false
  }
}

async function loadMatches() {
  const eventId = currentEvent.value?.eventId
  if (!eventId) return
  matchesLoading.value = true
  try {
    const data = await getPlanEventMatches(eventId)
    matches.value = data
    const linkedPlanId = data.event.linkedPlanId
    const linkedTemplateId = data.event.linkedTemplateId
    const byPlan = linkedPlanId
      ? data.candidates.find((item) => item.sourceType === 'PLAN' && item.planId === linkedPlanId)
      : undefined
    const byTemplate = linkedTemplateId
      ? data.candidates.find(
          (item) => item.sourceType === 'TEMPLATE' && item.templateId === linkedTemplateId,
        )
      : undefined
    selectedCandidateKey.value =
      byPlan?.candidateKey ?? byTemplate?.candidateKey ?? data.candidates[0]?.candidateKey
  } catch {
    matches.value = undefined
  } finally {
    matchesLoading.value = false
  }
}

// ------------------------------------------------------------------ 登记 / 编辑事件

function openRegister() {
  editingEventId.value = null
  Object.assign(registerForm, {
    title: '',
    category: '',
    eventType: '',
    level: '',
    impactDegree: '',
    impactScope: '',
    road: '',
    direction: '',
    region: '',
    regionId: null,
    longitude: null,
    latitude: null,
    location: '',
    occurredAt: nowText(),
    sourceSystem: '',
    reporter: '',
    description: '',
    keywords: '',
    casualties: '',
    weather: '',
    vehicles: '',
  })
  registerVisible.value = true
}

function openEditEvent() {
  const event = currentEvent.value
  if (!event?.eventId) return
  editingEventId.value = event.eventId
  Object.assign(registerForm, {
    title: event.title || '',
    category: event.category || '',
    eventType: event.eventType || '',
    level: event.level || '',
    impactDegree: event.impactDegree || '',
    impactScope: event.impactScope || '',
    road: event.road || '',
    direction: event.direction || '',
    region: event.region || '',
    regionId: event.regionId ?? null,
    longitude: event.longitude == null ? null : Number(event.longitude),
    latitude: event.latitude == null ? null : Number(event.latitude),
    location: event.location || '',
    occurredAt: event.occurredAt || '',
    sourceSystem: event.sourceSystem || '',
    reporter: event.reporter || '',
    description: event.description || '',
    keywords: event.keywords || '',
    casualties: event.casualties || '',
    weather: event.weather || '',
    vehicles: event.vehicles || '',
  })
  registerVisible.value = true
}

/** 选中标准区域：写入 regionId，路线为空时带出区域默认路线；手输名称不关联 */
function onRegionPicked(name: string) {
  const hit = regionOptions.value.find((item) => item.regionName === name)
  registerForm.regionId = hit ? hit.regionId : null
  if (hit?.road && !registerForm.road.trim()) {
    registerForm.road = hit.road
  }
}

/** 采用标准区域中心坐标，免去逐点录入 */
function applyRegionCoordinate() {
  const hit = visualRegions.value.find((item) => item.regionName === registerForm.region)
  if (!hit) {
    ElMessage.warning('请先选择标准区域')
    return
  }
  registerForm.longitude = Number(hit.lng)
  registerForm.latitude = Number(hit.lat)
}

function clearEventCoordinate() {
  registerForm.longitude = null
  registerForm.latitude = null
}

function onEventCoordPicked(coords: { lng: number | null; lat: number | null }) {
  registerForm.longitude = coords.lng
  registerForm.latitude = coords.lat
}

async function submitRegister() {
  if (!registerForm.title.trim()) {
    ElMessage.warning('请填写事件标题')
    return
  }
  if (!registerForm.category) {
    ElMessage.warning('请选择事件类别')
    return
  }
  const coordinate = validateWarehouseCoordPair(registerForm.longitude, registerForm.latitude)
  if (!coordinate.ok) {
    ElMessage.warning(coordinate.message)
    return
  }
  submitting.value = true
  try {
    const payload: PlanEvent = {
      title: registerForm.title.trim(),
      category: registerForm.category,
      eventType: registerForm.eventType || undefined,
      level: registerForm.level || undefined,
      impactDegree: registerForm.impactDegree || undefined,
      impactScope: registerForm.impactScope || undefined,
      road: registerForm.road.trim() || undefined,
      direction: registerForm.direction || undefined,
      region: registerForm.region.trim() || undefined,
      regionId: registerForm.regionId ?? undefined,
      longitude: coordinate.longitude ?? undefined,
      latitude: coordinate.latitude ?? undefined,
      location: registerForm.location.trim() || undefined,
      occurredAt: registerForm.occurredAt || undefined,
      sourceSystem: registerForm.sourceSystem.trim() || undefined,
      reporter: registerForm.reporter.trim() || undefined,
      description: registerForm.description.trim() || undefined,
      keywords: registerForm.keywords.trim() || undefined,
      casualties: registerForm.casualties.trim() || undefined,
      weather: registerForm.weather.trim() || undefined,
      vehicles: registerForm.vehicles.trim() || undefined,
    }
    if (editingEventId.value) {
      const targetId = editingEventId.value
      // 编辑时显式回传空白串：后端据此清空已确认的事件级别与影响程度
      payload.level = registerForm.level || ''
      payload.impactDegree = registerForm.impactDegree || ''
      await editPlanEvent(targetId, payload)
      ElMessage.success('事件信息已更新')
      registerVisible.value = false
      await loadEvents()
      await loadKpi()
      await loadDetail(targetId)
      await loadMatches()
    } else {
      const eventId = await addPlanEvent(payload)
      ElMessage.success('事件已登记，请确认级别后匹配预案')
      registerVisible.value = false
      await loadEvents()
      await loadKpi()
      const created = events.value.find((item) => item.eventId === eventId)
      if (created) {
        await selectEvent(created)
      }
    }
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

// ------------------------------------------------------------------ 模拟外部推送（开发/演示环境）

function openSimulate() {
  Object.assign(simulateForm, {
    title: '',
    category: '交通事故',
    level: 'Ⅲ级',
    impactDegree: '较严重',
    impactScope: '点位级',
    road: '',
    location: '',
    description: '',
    externalEventNo: '',
  })
  simulateVisible.value = true
}

async function submitSimulate() {
  if (simulateSubmitting.value) return
  simulateSubmitting.value = true
  try {
    const payload: PlanSimulatePushRequest = {
      title: simulateForm.title.trim() || undefined,
      category: simulateForm.category || undefined,
      level: simulateForm.level || undefined,
      impactDegree: simulateForm.impactDegree || undefined,
      impactScope: simulateForm.impactScope || undefined,
      road: simulateForm.road.trim() || undefined,
      location: simulateForm.location.trim() || undefined,
      description: simulateForm.description.trim() || undefined,
      externalEventNo: simulateForm.externalEventNo.trim() || undefined,
    }
    const result = await simulateExternalPush(payload)
    ElMessage({ type: result.autoGenerated ? 'success' : 'warning', message: result.message })
    simulateVisible.value = false
    // 站内提醒已投递，立即刷新右上角铃铛角标
    window.dispatchEvent(new window.CustomEvent('emg-notice-refresh'))
    await Promise.all([loadEvents(), loadKpi()])
    let created = events.value.find((item) => item.eventId === result.eventId)
    if (!created) {
      const fresh = await getPlanEvent(result.eventId)
      created = fresh.event
      events.value = [created, ...events.value.filter((item) => item.eventId !== result.eventId)]
    }
    await selectEvent(created)
  } catch {
    /* request 层提示 */
  } finally {
    simulateSubmitting.value = false
  }
}

// ------------------------------------------------------------------ 推送完整报文预览

function openPushPayload(row: PlanPush) {
  const raw = row.payloadJson || ''
  try {
    payloadViewText.value = JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    payloadViewText.value = raw
  }
  payloadDialogVisible.value = true
}

async function copyPushPayload() {
  const text = payloadViewText.value
  try {
    const clipboard = globalThis.navigator?.clipboard
    if (clipboard?.writeText) {
      await clipboard.writeText(text)
    } else {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      const copied = document.execCommand('copy')
      document.body.removeChild(textarea)
      if (!copied) throw new Error('copy failed')
    }
    ElMessage.success('已复制 JSON 报文')
  } catch {
    ElMessage.warning('复制失败，请手动选择文本复制')
  }
}

// ------------------------------------------------------------------ 级别确认

function openLevelDialog() {
  if (!currentEvent.value) return
  confirmForm.level = currentEvent.value.level || ''
  confirmForm.impactDegree = currentEvent.value.impactDegree || ''
  levelDialogVisible.value = true
}

async function submitConfirm() {
  const eventId = currentEvent.value?.eventId
  if (!eventId) return
  if (!confirmForm.level && !confirmForm.impactDegree) {
    ElMessage.warning('请填写事件级别或影响程度')
    return
  }
  submitting.value = true
  try {
    await confirmPlanEvent(
      eventId,
      confirmForm.level || undefined,
      confirmForm.impactDegree || undefined,
    )
    ElMessage.success(
      currentEvent.value?.status === 'PENDING'
        ? '事件级别已确认，可重新匹配预案'
        : '事件级别已调整并写入时间线留痕',
    )
    levelDialogVisible.value = false
    await loadDetail(eventId)
    await loadMatches()
    await loadEvents()
    await loadKpi()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

// ------------------------------------------------------------------ 生成 / 调整

async function doGenerate(regenerate: boolean) {
  const eventId = currentEvent.value?.eventId
  if (!eventId) return
  const candidate = selectedCandidate.value
  if (!candidate) {
    ElMessage.warning('请先选择匹配的已发布预案或模板')
    return
  }
  const sourceText = candidate.sourceType === 'PLAN' ? '已发布预案' : '已发布模板'
  const confirmed = await ElMessageBox.confirm(
    regenerate
      ? `重新生成将按所选${sourceText}「${candidate.name}」覆盖当前草稿方案，是否继续？`
      : `将基于所选${sourceText}「${candidate.name}」生成处置方案并自动关联人员与物资，是否继续？`,
    regenerate ? '重新生成方案' : '生成处置方案',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  submitting.value = true
  try {
    await generatePlanDisposal(eventId, {
      planId: candidate.sourceType === 'PLAN' ? candidate.planId : undefined,
      templateId: candidate.sourceType === 'TEMPLATE' ? candidate.templateId : undefined,
    })
    ElMessage.success('处置方案已生成')
    await loadDetail(eventId)
    await loadMatches()
    await loadEvents()
    await loadKpi()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function openAdjustDialog() {
  if (!disposal.value) return
  if (!linkOptions.value.materials.length && !linkOptions.value.staff.length) {
    try {
      linkOptions.value = await getPlanLinkOptions()
    } catch {
      linkOptions.value = { materials: [], staff: [], teams: [] }
    }
  }
  adjustDraft.note = ''
  adjustDraft.nodes = disposalNodes.value.map((row) => ({ ...row }))
  adjustDraft.tasks = disposalTasks.value.map((row) => ({ ...row }))
  adjustDraft.resources = disposalResources.value.map((row) => ({ ...row }))
  adjustDraft.staff = disposalStaff.value.map((row) => ({ ...row }))
  adjustTab.value = 'nodes'
  adjustDialogVisible.value = true
}

function addAdjustNode() {
  adjustDraft.nodes.push({ name: '', duration: '', owner: '', output: '', standard: '' })
}
function addAdjustTask() {
  adjustDraft.tasks.push({ task: '', owner: '', due: '', standard: '' })
}
function addAdjustResource() {
  adjustDraft.resources.push({ materialId: null, name: '', qty: 1, unit: '', note: '' })
}
function addAdjustStaff() {
  adjustDraft.staff.push({ staffId: null, name: '', role: '', post: '', team: '', phone: '' })
}
function onAdjustMaterialChange(row: PlanSnapshotRow) {
  const mat = linkOptions.value.materials.find((item) => item.materialId === row.materialId)
  if (mat) {
    row.name = mat.materialName
    row.unit = mat.unit
    return
  }
  // 清空台账关联后恢复自由录入自定义物资
  row.name = ''
  row.unit = ''
}
function onAdjustStaffChange(row: PlanSnapshotRow) {
  const person = linkOptions.value.staff.find((item) => item.staffId === row.staffId)
  if (person) {
    row.name = person.staffName
    row.post = person.post || ''
    row.teamId = person.teamId
    row.team = person.teamName
    // 换人必须清空上一位的明文手机号，改由后端按新台账人员回填
    row.phone = ''
    if (!row.role) row.role = person.post || '抢险队员'
  } else {
    row.phone = ''
  }
}

async function submitAdjustDialog() {
  const eventId = currentEvent.value?.eventId
  if (!eventId) return
  const badResource = adjustDraft.resources
    .filter((row) => String(row.name || '').trim())
    .find((row) => !Number(row.qty) || Number(row.qty) <= 0)
  if (badResource) {
    ElMessage.warning('请填写大于 0 的物资需求数量')
    return
  }
  submitting.value = true
  try {
    await adjustPlanDisposal(eventId, {
      note: adjustDraft.note.trim() || undefined,
      nodes: adjustDraft.nodes,
      tasks: adjustDraft.tasks,
      resources: adjustDraft.resources,
      staff: adjustDraft.staff,
    })
    ElMessage.success('方案调整已保存')
    adjustDialogVisible.value = false
    await loadDetail(eventId)
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function submitAdjust() {
  const eventId = currentEvent.value?.eventId
  if (!eventId) return
  if (!adjustNote.value.trim()) {
    ElMessage.warning('请填写调整说明')
    return
  }
  submitting.value = true
  try {
    await adjustPlanDisposal(eventId, { note: adjustNote.value.trim() })
    ElMessage.success('调整记录已保存')
    adjustNote.value = ''
    await loadDetail(eventId)
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

// ------------------------------------------------------------------ 出库申请

/** 物资缺口常驻清单：直接由方案联动物资推导，刷新页面或切换事件都不丢失 */
const persistentShortfalls = computed(() =>
  disposalResources.value
    .filter((row) => Number(row.gap) > 0)
    .map((row) => ({
      materialId: row.materialId == null ? null : Number(row.materialId),
      materialName: String(row.name || ''),
      unit: row.unit ? String(row.unit) : undefined,
      need: Number(row.qty ?? 0),
      gap: Number(row.gap ?? 0),
    })),
)

/**
 * 发起调拨：默认向外部机构发起调入申请；本机构其他仓库有可用余量时可按本机构内调拨跳转。
 *
 * @param shortfall 缺口明细
 * @param mode 调拨方式，默认 cross_in
 */
function goTransfer(
  shortfall: { materialId: number | null; gap: number; materialName?: string },
  mode: 'internal' | 'cross_in' = 'cross_in',
) {
  void router.push(
    buildTransferRoute({
      ...shortfall,
      mode,
      eventId: currentEvent.value?.eventId,
    }),
  )
}

/** 方案物资行转调拨入参：物资页按名称预填，无需用户再查找 */
function transferShortfallOf(row: PlanSnapshotRow) {
  return {
    materialId: row.materialId == null ? null : Number(row.materialId),
    materialName: String(row.name || ''),
    gap: Number(row.gap ?? 0),
  }
}

async function requestStockMoves() {
  const eventId = currentEvent.value?.eventId
  if (!eventId) {
    ElMessage.warning('请先选择事件')
    return
  }
  submitting.value = true
  try {
    const result = await createMovesFromEvent(eventId)
    const skipped = result.skipped?.length ? `；说明：${result.skipped.join('，')}` : ''
    const gapCount = (result.shortfalls || []).filter((item) => Number(item.gap) > 0).length
    const gapText = gapCount > 0 ? `，仍有 ${gapCount} 项缺口可在下方发起调拨` : ''
    ElMessage.success(`已生成 ${result.count} 条待审批出库申请${gapText}${skipped}`)
    await loadDetail(eventId)
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

// ------------------------------------------------------------------ 推送与闭环

async function doPush() {
  const eventId = currentEvent.value?.eventId
  if (!eventId) return
  const confirmed = await ElMessageBox.confirm(
    '确认推送至协同指挥调度？推送后方案不可再调整，并生成推送回执。',
    '推送协同调度',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  submitting.value = true
  try {
    const receipt = await pushPlanEvent(eventId)
    await ElMessageBox.alert(receipt || '已推送至协同指挥调度', '推送回执', {
      type: 'success',
    }).catch(() => undefined)
    await loadDetail(eventId)
    await loadEvents()
    await loadKpi()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function doStart(mode: 'direct' | 'offline' | 'normal' = 'normal') {
  const eventId = currentEvent.value?.eventId
  if (!eventId) return
  let note: string | undefined
  if (mode === 'direct') {
    const res = await ElMessageBox.prompt(
      '适用于小微或暂无模板的事件，跳过方案生成直接转入现场处置跟踪（选填处置说明）：',
      '快速直处',
      { inputPlaceholder: '如：路巡人员现场已放锥桶警戒并清障' },
    ).catch(() => null)
    if (!res) return
    note = res.value?.trim() || undefined
  } else if (mode === 'offline') {
    const res = await ElMessageBox.prompt(
      '外部调度通道未接入或推送失败时，可经电话/对讲机线下确认后转入处置中（选填确认说明）：',
      '线下确认处置',
      { inputPlaceholder: '如：已通过调度电话下达任务至养护工区与救援队伍' },
    ).catch(() => null)
    if (!res) return
    note = res.value?.trim() || undefined
  } else {
    const confirmed = await ElMessageBox.confirm('确认现场处置已启动？', '开始处置', {
      type: 'warning',
    }).catch(() => false)
    if (!confirmed) return
  }
  submitting.value = true
  try {
    await startPlanEvent(eventId, note)
    ElMessage.success('已进入处置中')
    await loadDetail(eventId)
    await loadEvents()
    await loadKpi()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function doCancelEvent() {
  const eventId = currentEvent.value?.eventId
  if (!eventId) return
  const res = await ElMessageBox.prompt(
    '作废后事件将标为「已作废」并释放占用人员、排除出统计与待办，请填写作废原因：',
    '误报作废',
    {
      type: 'warning',
      inputPlaceholder: '如：监控误报、重复登记',
      inputValidator: (value) => (value && value.trim() ? true : '请填写作废原因'),
    },
  ).catch(() => null)
  if (!res) return
  submitting.value = true
  try {
    await cancelPlanEvent(eventId, res.value.trim())
    ElMessage.success('事件已作废')
    await loadDetail(eventId)
    await loadEvents()
    await loadKpi()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function doDeleteEvent() {
  const event = currentEvent.value
  const eventId = event?.eventId
  if (!eventId) return
  const confirmed = await ElMessageBox.confirm(
    `确认删除已作废事件「${event.title}」？删除后将不再在列表中显示。`,
    '删除已作废事件',
    { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' },
  ).catch(() => false)
  if (!confirmed) return
  submitting.value = true
  try {
    await deletePlanEvent(eventId)
    ElMessage.success('已作废事件已删除')
    currentEvent.value = undefined
    detail.value = undefined
    matches.value = undefined
    selectedCandidateKey.value = undefined
    await Promise.all([loadEvents(), loadKpi()])
    if (events.value.length) {
      await selectEvent(events.value[0])
    }
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function doClose(confirmOutcomeFirst = false) {
  const eventId = currentEvent.value?.eventId
  if (!eventId) return
  if (!outcome.value) {
    ElMessage.warning('请先登记处置结果（到场、恢复、结束时间与伤亡损失）再闭环')
    openOutcome()
    return
  }
  if (outcome.value.confirmed !== 1 && !confirmOutcomeFirst) {
    ElMessage.warning('处置结果尚未确认，请先确认处置结果或点击「确认结果并闭环」')
    return
  }
  const confirmed = await ElMessageBox.confirm(
    confirmOutcomeFirst
      ? '将同步确认当前处置结果并完成事件闭环（闭环后自动触发评估并计入统计），是否继续？'
      : '确认事件处置完成并闭环？闭环后将触发评估任务并可沉淀历史案例或预案模板。',
    confirmOutcomeFirst ? '确认结果并闭环' : '事件闭环',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  submitting.value = true
  try {
    await closePlanEvent(eventId, confirmOutcomeFirst)
    ElMessage.success(confirmOutcomeFirst ? '已确认处置结果并完成事件闭环' : '事件已闭环')
    await loadDetail(eventId)
    await loadEvents()
    await loadKpi()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

// ------------------------------------------------------------------ 回溯与复盘直达

/** 跳转至「回溯与比对」并直达当前事件，承接全过程回溯、专家评价、比对与沉淀 */
function goTrace() {
  const eventId = currentEvent.value?.eventId
  if (!eventId) return
  void router.push({ path: '/plan/trace', query: { eventId: String(eventId) } })
}
</script>

<template>
  <section class="plan-page app-page--fixed">
    <AppPageHeader title="方案生成">
      <template #actions>
        <el-button :icon="Refresh" :loading="loading" circle title="刷新" @click="reloadAll" />
        <el-button v-if="canSimulatePush" :icon="Promotion" @click="openSimulate"
          >模拟外部推送</el-button
        >
        <el-button v-if="canCreateEvent" type="primary" :icon="Plus" @click="openRegister"
          >登记事件</el-button
        >
      </template>
    </AppPageHeader>

    <el-alert
      v-if="authStore.readOnly"
      type="warning"
      :closable="false"
      show-icon
      title="当前为含下级监管视图，事件处置为只读，如需办理请切换到本级。"
    />

    <AppKpiStrip compact :items="kpiItems" />

    <div class="workspace">
      <!-- 事件列表 -->
      <aside class="event-panel">
        <div class="panel-head">
          <span>事件列表（{{ events.length }}）</span>
        </div>
        <div class="event-filters">
          <el-select
            v-model="filters.status"
            placeholder="状态"
            clearable
            size="small"
            style="width: 100%"
            @change="loadEvents"
          >
            <el-option
              v-for="(label, value) in EVENT_STATUS"
              :key="value"
              :label="label"
              :value="value"
            />
          </el-select>
          <el-select
            v-model="filters.category"
            placeholder="事件类别"
            clearable
            size="small"
            style="width: 100%"
            @change="loadEvents"
          >
            <el-option v-for="item in EVENT_TYPES" :key="item" :label="item" :value="item" />
          </el-select>
          <div class="keyword-row">
            <el-input
              v-model="filters.keyword"
              placeholder="标题 / 位置 / 关键字"
              clearable
              size="small"
              @keyup.enter="loadEvents"
            />
            <el-button size="small" :icon="Search" @click="loadEvents">查询</el-button>
            <el-button size="small" :icon="Refresh" @click="resetFilters">重置</el-button>
          </div>
        </div>
        <div v-loading="loading" class="event-list">
          <button
            v-for="item in events"
            :key="item.eventId"
            type="button"
            class="event-item"
            :class="{ active: currentEvent?.eventId === item.eventId }"
            @click="selectEvent(item)"
          >
            <div class="event-title">{{ item.title }}</div>
            <div class="event-meta">
              <el-tag :type="statusTag(item.status)" size="small">{{
                statusLabel(item.status)
              }}</el-tag>
              <span>{{ item.category }}</span>
              <span>{{ item.level || '级别待确认' }}</span>
            </div>
            <div class="event-sub">
              {{ item.eventNo }}｜{{ formatDateTime(item.occurredAt || item.createTime) }}
            </div>
          </button>
          <el-empty
            v-if="!loading && !events.length"
            :description="emptyDescription"
            :image-size="70"
          >
            <el-button
              v-if="showSwitchChildren"
              size="small"
              type="primary"
              @click="switchToChildren"
              >切换为含下级查看</el-button
            >
          </el-empty>
        </div>
      </aside>

      <!-- 事件详情 -->
      <div v-loading="detailLoading" class="detail-panel">
        <el-empty v-if="!currentEvent" description="请选择左侧事件查看匹配与处置方案" />

        <template v-else>
          <!-- 四步业务状态条：接报定级 → 匹配生成方案 → 推送与现场处置 → 结果与闭环 -->
          <el-steps
            v-if="currentEvent.status !== 'CANCELED'"
            :active="stepActive"
            simple
            finish-status="success"
            class="event-steps"
          >
            <el-step title="接报定级" />
            <el-step title="匹配生成方案" />
            <el-step title="推送与现场处置" />
            <el-step title="结果与闭环" />
          </el-steps>
          <el-alert
            v-else
            type="error"
            :closable="false"
            show-icon
            class="canceled-tip"
            title="该事件已作废，不再参与预案匹配、推送与统计，可在事件头部删除。"
          />
          <div class="info-card">
            <div class="info-head">
              <div>
                <h3>{{ currentEvent.title }}</h3>
                <p class="muted">
                  {{ currentEvent.eventNo }}｜{{ currentEvent.category }}
                  <template v-if="currentEvent.eventType"> / {{ currentEvent.eventType }}</template>
                  ｜{{ currentEvent.orgName || '—' }}
                </p>
              </div>
              <div class="info-head-actions">
                <el-button
                  v-if="
                    canEditEvent &&
                    currentEvent.status !== 'CLOSED' &&
                    currentEvent.status !== 'CANCELED'
                  "
                  size="small"
                  :icon="Edit"
                  @click="openEditEvent"
                  >编辑事件</el-button
                >
                <el-button
                  v-if="
                    canConfirm &&
                    currentEvent.status !== 'CLOSED' &&
                    currentEvent.status !== 'CANCELED'
                  "
                  size="small"
                  @click="openLevelDialog"
                  >调整级别</el-button
                >
                <el-button
                  v-if="
                    canCancelEvent &&
                    currentEvent.status !== 'CLOSED' &&
                    currentEvent.status !== 'CANCELED'
                  "
                  size="small"
                  type="danger"
                  plain
                  :loading="submitting"
                  @click="doCancelEvent"
                  >误报作废</el-button
                >
                <el-button
                  v-if="canCancelEvent && currentEvent.status === 'CANCELED'"
                  size="small"
                  type="danger"
                  plain
                  :loading="submitting"
                  @click="doDeleteEvent"
                  >删除</el-button
                >
                <el-button size="small" :icon="Paperclip" @click="attachmentVisible = true"
                  >过程附件</el-button
                >
                <el-button
                  v-if="showTraceEntry"
                  size="small"
                  :icon="View"
                  :type="currentEvent.status === 'CLOSED' ? 'primary' : 'default'"
                  :plain="currentEvent.status === 'CLOSED'"
                  @click="goTrace"
                  >查看回溯与复盘</el-button
                >
                <el-tag :type="statusTag(currentEvent.status)" size="small">{{
                  statusLabel(currentEvent.status)
                }}</el-tag>
              </div>
            </div>
            <el-descriptions :column="3" border size="small">
              <el-descriptions-item label="级别 / 来源">
                {{ currentEvent.level || '待确认' }} / {{ currentEvent.levelSource || '—' }}
              </el-descriptions-item>
              <el-descriptions-item label="影响程度 / 来源">
                {{ currentEvent.impactDegree || '待确认' }} / {{ currentEvent.impactSource || '—' }}
              </el-descriptions-item>
              <el-descriptions-item label="影响范围">{{
                currentEvent.impactScope || '—'
              }}</el-descriptions-item>
              <el-descriptions-item label="位置">
                {{ currentEvent.location || '—' }}（{{ currentEvent.road || '—' }}）
              </el-descriptions-item>
              <el-descriptions-item label="方向 / 区域">
                {{ currentEvent.direction || '—' }} / {{ currentEvent.region || '—' }}
              </el-descriptions-item>
              <el-descriptions-item label="发生时间">{{
                formatDateTime(currentEvent.occurredAt)
              }}</el-descriptions-item>
              <el-descriptions-item label="来源系统">{{
                currentEvent.sourceSystem || '—'
              }}</el-descriptions-item>
              <el-descriptions-item label="上报人">{{
                currentEvent.reporter || '—'
              }}</el-descriptions-item>
              <el-descriptions-item label="伤亡 / 天气 / 车辆">
                {{ currentEvent.casualties || '—' }} / {{ currentEvent.weather || '—' }} /
                {{ currentEvent.vehicles || '—' }}
              </el-descriptions-item>
            </el-descriptions>
            <p class="desc-text">{{ currentEvent.description || '暂无事件描述' }}</p>
            <p v-if="currentEvent.keywords" class="muted">关键字：{{ currentEvent.keywords }}</p>
            <el-alert
              v-if="currentEvent.sourceType === 'SYSTEM_PUSH' && currentEvent.status === 'PENDING'"
              type="warning"
              :closable="false"
              show-icon
              class="auto-draft-tip"
              title="该事件由外部接口推送，暂未自动匹配到本机构已发布预案或模板，请人工定级或手动生成处置方案。"
            />
          </div>

          <!-- 级别确认 -->
          <div v-if="needConfirm" class="section confirm-section">
            <div class="section-head"><span>确认事件级别</span></div>
            <el-alert
              type="warning"
              :closable="false"
              show-icon
              title="事件级别或影响程度缺失，需人工确认后才能准确匹配预案模板。"
            />
            <div class="confirm-form">
              <el-select
                v-model="confirmForm.level"
                placeholder="事件级别"
                clearable
                style="width: 150px"
              >
                <el-option v-for="item in LEVELS" :key="item" :label="item" :value="item" />
              </el-select>
              <el-select
                v-model="confirmForm.impactDegree"
                placeholder="影响程度"
                clearable
                style="width: 150px"
              >
                <el-option v-for="item in IMPACTS" :key="item" :label="item" :value="item" />
              </el-select>
              <el-button
                v-if="canConfirm"
                type="primary"
                :loading="submitting"
                @click="submitConfirm"
                >确认事件级别</el-button
              >
              <span class="muted">确认后可重新匹配预案</span>
            </div>
          </div>

          <!-- 匹配结果：待定级直接展开；已生成初稿收进折叠面板，把处置方案顶到首屏；已推送后不再展示 -->
          <el-collapse
            v-if="showMatchArea"
            v-model="matchCollapse"
            class="section match-collapse"
            :class="{ 'match-collapse--plain': currentEvent.status === 'PENDING' }"
          >
            <el-collapse-item
              name="match"
              :title="currentEvent.status === 'GENERATED' ? '切换预案 / 重新匹配' : ''"
            >
              <div class="section-head">
                <span>预案与模板匹配（本机构已发布预案优先）</span>
                <div class="section-actions">
                  <el-button size="small" :loading="matchesLoading" @click="loadMatches"
                    >重新匹配</el-button
                  >
                  <el-button
                    v-if="canGenerate"
                    size="small"
                    type="primary"
                    :loading="submitting"
                    :disabled="
                      !selectedCandidateKey ||
                      currentEvent.status === 'PUSHED' ||
                      currentEvent.status === 'HANDLING' ||
                      currentEvent.status === 'CLOSED'
                    "
                    @click="doGenerate(false)"
                    >生成处置方案</el-button
                  >
                </div>
              </div>

              <el-alert
                v-if="matches && matches.excluded > 0"
                type="warning"
                :closable="false"
                show-icon
                :title="`已排除 ${matches.excluded} 份预案/模板（适用级别不含当前事件级别）`"
              />

              <el-table
                v-if="matches"
                :data="matches.candidates"
                size="small"
                row-key="candidateKey"
                empty-text="暂无匹配的已发布预案或模板，可使用「快速直处」或先发布预案/模板"
              >
                <el-table-column width="56" align="center" label="选择">
                  <template #default="{ row }">
                    <el-radio
                      v-model="selectedCandidateKey"
                      :value="row.candidateKey"
                      :aria-label="row.name"
                    >
                      <span />
                    </el-radio>
                  </template>
                </el-table-column>
                <el-table-column label="来源" width="115" align="center">
                  <template #default="{ row }">
                    <el-tag v-if="row.sourceType === 'PLAN'" type="success" size="small"
                      >已发布预案</el-tag
                    >
                    <el-tag v-else type="info" size="small">本机构模板</el-tag>
                  </template>
                </el-table-column>
                <el-table-column label="预案 / 模板名称" min-width="230">
                  <template #default="{ row }">
                    <div>{{ row.name }}</div>
                    <span class="muted">
                      {{ row.code || '—' }}｜{{ row.version || '—' }}｜{{ row.orgName || '—' }}
                    </span>
                  </template>
                </el-table-column>
                <el-table-column label="事件类别" width="110">
                  <template #default="{ row }">{{ row.eventType || '—' }}</template>
                </el-table-column>
                <el-table-column label="适用级别" width="130">
                  <template #default="{ row }">{{ row.levels || '—' }}</template>
                </el-table-column>
                <el-table-column label="影响程度" width="120">
                  <template #default="{ row }">{{ row.impacts || '—' }}</template>
                </el-table-column>
                <el-table-column label="匹配分值" width="90" align="right">
                  <template #default="{ row }">{{ row.score }}</template>
                </el-table-column>
              </el-table>

              <div v-if="selectedCandidate" class="candidate-detail">
                <el-tabs v-model="candidateTab" class="candidate-tabs">
                  <el-tab-pane label="流程节点" name="nodes">
                    <el-table
                      :data="selectedCandidate.nodes"
                      size="small"
                      empty-text="模板未配置流程节点"
                    >
                      <el-table-column prop="no" label="#" width="50" align="center" />
                      <el-table-column prop="name" label="节点" min-width="180" />
                      <el-table-column prop="duration" label="时限" width="120" />
                      <el-table-column prop="owner" label="责任岗位" width="150" />
                      <el-table-column prop="output" label="输出物" width="130" />
                      <el-table-column
                        prop="standard"
                        label="标准"
                        min-width="200"
                        show-overflow-tooltip
                      />
                    </el-table>
                  </el-tab-pane>

                  <el-tab-pane label="执行任务" name="tasks">
                    <el-table
                      :data="selectedCandidate.tasks"
                      size="small"
                      empty-text="模板未配置任务"
                    >
                      <el-table-column prop="no" label="#" width="50" align="center" />
                      <el-table-column prop="task" label="任务" min-width="180" />
                      <el-table-column prop="owner" label="责任单位" width="150" />
                      <el-table-column prop="due" label="时限" width="120" />
                      <el-table-column
                        prop="standard"
                        label="标准"
                        min-width="200"
                        show-overflow-tooltip
                      />
                    </el-table>
                  </el-tab-pane>

                  <el-tab-pane label="联动人员" name="staff">
                    <div class="sub-head" style="margin-top: 0">
                      自动关联人员
                      <el-tag v-if="selectedCandidate.staffGap > 0" type="warning" size="small"
                        >人员缺口 {{ selectedCandidate.staffGap }} 人</el-tag
                      >
                      <el-tag v-else type="success" size="small">人员可满足</el-tag>
                    </div>
                    <el-table
                      :data="selectedCandidate.staff"
                      size="small"
                      empty-text="未匹配到在岗人员"
                    >
                      <el-table-column prop="name" label="姓名" width="100" />
                      <el-table-column prop="role" label="角色" width="130" />
                      <el-table-column prop="post" label="岗位" width="130" />
                      <el-table-column prop="team" label="队伍" min-width="160" />
                      <el-table-column prop="phone" label="联系电话" width="150" />
                    </el-table>
                  </el-tab-pane>

                  <el-tab-pane label="保障物资" name="resources">
                    <el-table
                      :data="selectedCandidate.resources"
                      size="small"
                      empty-text="模板未配置联动物资"
                    >
                      <el-table-column prop="name" label="物资" min-width="170" />
                      <el-table-column prop="qty" label="需求" width="90" align="right" />
                      <el-table-column prop="unit" label="单位" width="80" />
                      <el-table-column prop="stock" label="库存" width="90" align="right" />
                      <el-table-column prop="gap" label="缺口" width="90" align="right" />
                      <el-table-column label="状态" width="100" align="center">
                        <template #default="{ row }">
                          <el-tag
                            :type="row.status === '可满足' ? 'success' : 'warning'"
                            size="small"
                            >{{ row.status }}</el-tag
                          >
                        </template>
                      </el-table-column>
                    </el-table>
                  </el-tab-pane>
                </el-tabs>
              </div>
            </el-collapse-item>
          </el-collapse>

          <!-- 协同联动参考 -->
          <el-collapse
            v-if="currentEvent && synergyLinks.length"
            v-model="synergyCollapse"
            class="section synergy-collapse"
          >
            <el-collapse-item
              name="synergy"
              :title="`协同联动参考（共 ${synergyLinks.length} 条，命中 ${synergyMatchedCount} 条）`"
            >
              <div class="synergy-list">
                <div
                  v-for="link in synergyLinks"
                  :key="link.linkId"
                  class="synergy-item"
                  :class="{ 'is-matched': link.matched }"
                >
                  <div class="synergy-item__head">
                    <strong>{{ link.linkName }}</strong>
                    <el-tag v-if="link.matched" size="small" type="warning" effect="light"
                      >命中触发条件</el-tag
                    >
                  </div>
                  <div class="synergy-item__orgs">
                    {{ link.fromOrgName }} → {{ link.toOrgName }}
                  </div>
                  <div class="synergy-item__meta">触发条件：{{ link.triggerCondition || '—' }}</div>
                  <div class="synergy-item__meta">协同动作：{{ link.actionDesc || '—' }}</div>
                </div>
              </div>
            </el-collapse-item>
          </el-collapse>

          <!-- 处置方案 -->
          <div v-if="disposal" class="section">
            <div class="section-head">
              <span>处置方案</span>
              <div class="section-actions">
                <el-button
                  v-if="
                    canGenerate && disposal.status === 'DRAFT' && currentEvent.status !== 'CANCELED'
                  "
                  size="small"
                  :icon="Edit"
                  @click="openAdjustDialog"
                  >编辑方案内容</el-button
                >
                <el-button
                  v-if="canStockRequestForCurrent && disposalResources.length"
                  size="small"
                  type="primary"
                  plain
                  :loading="submitting"
                  @click="requestStockMoves"
                  >生成出库申请</el-button
                >
                <el-button
                  v-if="canRegenerate"
                  size="small"
                  :loading="submitting"
                  @click="doGenerate(true)"
                  >重新生成</el-button
                >
              </div>
            </div>
            <el-alert
              v-if="currentEvent.sourceType === 'SYSTEM_PUSH' && disposal.status === 'DRAFT'"
              type="info"
              :closable="false"
              show-icon
              class="auto-draft-tip"
              title="该事件由外部接口推送，系统已自动生成处置方案初稿，请值班人员核对或编辑内容后点击下方「推送协同调度」发送给对方。"
            />
            <el-descriptions :column="4" border size="small">
              <el-descriptions-item label="处置单号">{{
                disposal.disposalNo
              }}</el-descriptions-item>
              <el-descriptions-item label="状态">{{
                disposalStatusLabel(disposal.status)
              }}</el-descriptions-item>
              <el-descriptions-item label="预案版本">{{
                disposal.planVersion || '—'
              }}</el-descriptions-item>
              <el-descriptions-item label="编制人">{{
                disposal.createdByName || '—'
              }}</el-descriptions-item>
            </el-descriptions>

            <div
              v-if="showExecProgress && (disposalNodes.length || disposalTasks.length)"
              class="exec-progress-bar"
            >
              <div class="exec-progress-item">
                <span class="muted"
                  >流程节点进度（{{ nodeExecStats.done }}/{{ nodeExecStats.total }}）</span
                >
                <el-progress
                  :percentage="nodeExecStats.percent"
                  :stroke-width="8"
                  style="width: 180px"
                />
              </div>
              <div class="exec-progress-item">
                <span class="muted"
                  >处置任务进度（{{ taskExecStats.done }}/{{ taskExecStats.total }}）</span
                >
                <el-progress
                  :percentage="taskExecStats.percent"
                  :stroke-width="8"
                  style="width: 180px"
                />
              </div>
            </div>

            <el-tabs v-model="disposalTab" class="disposal-tabs">
              <el-tab-pane label="流程节点" name="nodes">
                <el-table :data="disposalNodes" size="small" empty-text="暂无节点">
                  <el-table-column prop="no" label="#" width="50" align="center" />
                  <el-table-column prop="name" label="节点" min-width="160" />
                  <el-table-column prop="duration" label="时限" width="100" />
                  <el-table-column prop="owner" label="责任岗位" width="130" />
                  <el-table-column prop="output" label="输出物" width="120" />
                  <el-table-column
                    prop="standard"
                    label="标准"
                    min-width="170"
                    show-overflow-tooltip
                  />
                  <el-table-column
                    v-if="showExecProgress"
                    label="执行状态"
                    width="90"
                    align="center"
                  >
                    <template #default="{ row }">
                      <el-tag
                        :type="execStatusTag(String(row.execStatus || 'PENDING'))"
                        size="small"
                        >{{ execStatusLabel(String(row.execStatus || 'PENDING')) }}</el-tag
                      >
                    </template>
                  </el-table-column>
                  <el-table-column
                    v-if="showExecProgress"
                    label="执行反馈"
                    min-width="190"
                    show-overflow-tooltip
                  >
                    <template #default="{ row }">
                      <div>{{ row.feedback || '—' }}</div>
                      <span v-if="row.updatedBy || row.updatedAt" class="muted">
                        {{ row.updatedBy || '—' }} · {{ row.updatedAt || '' }}
                      </span>
                    </template>
                  </el-table-column>
                  <el-table-column
                    v-if="canFeedbackCurrent"
                    label="操作"
                    width="90"
                    align="center"
                    fixed="right"
                  >
                    <template #default="{ row }">
                      <el-button link type="primary" @click="openFeedbackDialog('NODE', row)"
                        >反馈进度</el-button
                      >
                    </template>
                  </el-table-column>
                </el-table>
              </el-tab-pane>

              <el-tab-pane label="执行任务" name="tasks">
                <el-table :data="disposalTasks" size="small" empty-text="暂无任务">
                  <el-table-column prop="no" label="#" width="50" align="center" />
                  <el-table-column prop="task" label="任务" min-width="160" />
                  <el-table-column prop="owner" label="责任单位" width="130" />
                  <el-table-column prop="due" label="时限" width="100" />
                  <el-table-column
                    prop="standard"
                    label="标准"
                    min-width="170"
                    show-overflow-tooltip
                  />
                  <el-table-column
                    v-if="showExecProgress"
                    label="执行状态"
                    width="90"
                    align="center"
                  >
                    <template #default="{ row }">
                      <el-tag
                        :type="execStatusTag(String(row.execStatus || 'PENDING'))"
                        size="small"
                        >{{ execStatusLabel(String(row.execStatus || 'PENDING')) }}</el-tag
                      >
                    </template>
                  </el-table-column>
                  <el-table-column
                    v-if="showExecProgress"
                    label="执行反馈"
                    min-width="190"
                    show-overflow-tooltip
                  >
                    <template #default="{ row }">
                      <div>{{ row.feedback || '—' }}</div>
                      <span v-if="row.updatedBy || row.updatedAt" class="muted">
                        {{ row.updatedBy || '—' }} · {{ row.updatedAt || '' }}
                      </span>
                    </template>
                  </el-table-column>
                  <el-table-column
                    v-if="canFeedbackCurrent"
                    label="操作"
                    width="90"
                    align="center"
                    fixed="right"
                  >
                    <template #default="{ row }">
                      <el-button link type="primary" @click="openFeedbackDialog('TASK', row)"
                        >反馈进度</el-button
                      >
                    </template>
                  </el-table-column>
                </el-table>
              </el-tab-pane>

              <el-tab-pane label="联动人员" name="staff">
                <el-table :data="disposalStaff" size="small" empty-text="暂无关联人员">
                  <el-table-column prop="name" label="姓名" width="100" />
                  <el-table-column prop="role" label="角色" width="130" />
                  <el-table-column prop="post" label="岗位" width="130" />
                  <el-table-column prop="team" label="队伍" min-width="160" />
                  <el-table-column prop="phone" label="联系电话" width="150" />
                </el-table>
              </el-tab-pane>

              <el-tab-pane label="保障物资与出库" name="resources">
                <el-table :data="disposalResources" size="small" empty-text="暂无联动物资">
                  <el-table-column prop="name" label="物资" min-width="170" />
                  <el-table-column prop="qty" label="需求" width="90" align="right" />
                  <el-table-column prop="unit" label="单位" width="80" />
                  <el-table-column prop="stock" label="库存" width="90" align="right" />
                  <el-table-column prop="gap" label="缺口" width="90" align="right" />
                  <el-table-column label="状态" width="100" align="center">
                    <template #default="{ row }">
                      <el-tag
                        :type="row.status === '可满足' ? 'success' : 'warning'"
                        size="small"
                        >{{ row.status }}</el-tag
                      >
                    </template>
                  </el-table-column>
                  <el-table-column v-if="canTransferCreate" label="操作" width="100" align="center">
                    <template #default="{ row }">
                      <el-button
                        v-if="Number(row.gap) > 0"
                        link
                        type="primary"
                        @click="goTransfer(transferShortfallOf(row))"
                        >发起调拨</el-button
                      >
                    </template>
                  </el-table-column>
                </el-table>

                <div v-if="persistentShortfalls.length" class="shortfall-panel">
                  <div class="shortfall-head">
                    <span>物资缺口提醒（{{ persistentShortfalls.length }} 项）</span>
                    <small>缺口不会自动补齐，可直接发起调拨或申请补充采购</small>
                  </div>
                  <div
                    v-for="(item, index) in persistentShortfalls"
                    :key="`${item.materialId}-${index}`"
                    class="shortfall-row"
                  >
                    <span class="shortfall-name">{{ item.materialName }}</span>
                    <span class="shortfall-meta"
                      >需求 {{ item.need }}{{ item.unit || '' }} · 缺口
                      <b>{{ item.gap }}{{ item.unit || '' }}</b></span
                    >
                    <div v-if="canTransferCreate" class="shortfall-actions">
                      <el-button size="small" type="primary" plain @click="goTransfer(item)"
                        >发起调拨</el-button
                      >
                      <el-button
                        v-if="item.materialId != null"
                        size="small"
                        text
                        type="primary"
                        @click="goTransfer(item, 'internal')"
                        >本机构内调拨</el-button
                      >
                    </div>
                  </div>
                </div>

                <template v-if="stockMoves.length">
                  <div class="sub-head">关联出库申请进度（{{ stockMoves.length }} 条）</div>
                  <el-table :data="stockMoves" size="small">
                    <el-table-column prop="moveNo" label="单号" width="150" />
                    <el-table-column prop="materialName" label="物资" min-width="140" />
                    <el-table-column label="数量" width="100" align="right">
                      <template #default="{ row }"
                        >{{ row.quantity }} {{ row.unit || '' }}</template
                      >
                    </el-table-column>
                    <el-table-column prop="warehouseName" label="仓库" width="130" />
                    <el-table-column label="状态" width="90" align="center">
                      <template #default="{ row }">
                        <el-tag :type="moveStatusTag(row.status)" size="small">{{
                          moveStatusLabel(row.status)
                        }}</el-tag>
                      </template>
                    </el-table-column>
                    <el-table-column prop="operator" label="申请人" width="90" />
                    <el-table-column label="申请时间" width="160">
                      <template #default="{ row }">{{ formatDateTime(row.moveTime) }}</template>
                    </el-table-column>
                    <el-table-column
                      prop="note"
                      label="备注"
                      min-width="160"
                      show-overflow-tooltip
                    />
                  </el-table>
                </template>
              </el-tab-pane>

              <el-tab-pane label="调整与推送记录" name="records">
                <div class="sub-head" style="margin-top: 0">人工调整记录</div>
                <el-table :data="disposalAdjustments" size="small" empty-text="暂无调整记录">
                  <el-table-column prop="time" label="时间" width="100" />
                  <el-table-column prop="user" label="操作人" width="110" />
                  <el-table-column prop="content" label="调整说明" min-width="260" />
                </el-table>

                <div
                  v-if="
                    canGenerate && disposal.status === 'DRAFT' && currentEvent.status !== 'CANCELED'
                  "
                  class="adjust-box"
                >
                  <el-input
                    v-model="adjustNote"
                    type="textarea"
                    :rows="2"
                    maxlength="300"
                    placeholder="填写人工调整说明，如调整巡查频次、增设值守点等"
                  />
                  <el-button type="primary" :loading="submitting" @click="submitAdjust"
                    >记录调整</el-button
                  >
                </div>

                <div class="sub-head">推送通道状态</div>
                <el-descriptions :column="3" border size="small" class="push-channel">
                  <el-descriptions-item label="推送通道">
                    <el-tag
                      :type="
                        pushChannel?.status === 'LIVE'
                          ? 'success'
                          : pushChannel?.status === 'MOCK'
                            ? 'warning'
                            : 'info'
                      "
                      size="small"
                      >{{ pushChannel?.statusText || '未接入' }}</el-tag
                    >
                  </el-descriptions-item>
                  <el-descriptions-item label="接入模式">{{
                    pushChannel?.mode || '—'
                  }}</el-descriptions-item>
                  <el-descriptions-item label="通道说明">{{
                    pushChannel?.note || pushChannel?.lastMessage || '—'
                  }}</el-descriptions-item>
                </el-descriptions>

                <template v-if="disposal.receipt">
                  <div class="sub-head">推送回执</div>
                  <el-descriptions :column="3" border size="small">
                    <el-descriptions-item label="推送目标">{{
                      disposal.pushTarget || '—'
                    }}</el-descriptions-item>
                    <el-descriptions-item label="推送时间">{{
                      formatDateTime(disposal.pushedAt)
                    }}</el-descriptions-item>
                    <el-descriptions-item label="任务 / 节点">
                      {{ disposal.pushTasks ?? 0 }} / {{ disposal.pushNodes ?? 0 }}
                    </el-descriptions-item>
                    <el-descriptions-item label="回执" :span="3">{{
                      disposal.receipt
                    }}</el-descriptions-item>
                  </el-descriptions>
                </template>

                <template v-if="pushes.length">
                  <div class="sub-head">推送历史（{{ pushes.length }} 条）</div>
                  <el-table :data="pushes" size="small" class="push-table">
                    <el-table-column prop="target" label="推送目标" min-width="150" />
                    <el-table-column prop="tasks" label="任务" width="80" align="right" />
                    <el-table-column prop="nodes" label="节点" width="80" align="right" />
                    <el-table-column prop="operator" label="操作人" width="100" />
                    <el-table-column label="推送时间" width="165">
                      <template #default="{ row }">{{ formatDateTime(row.pushTime) }}</template>
                    </el-table-column>
                    <el-table-column
                      prop="receipt"
                      label="回执"
                      min-width="220"
                      show-overflow-tooltip
                    />
                    <el-table-column label="操作" width="100" align="center">
                      <template #default="{ row }">
                        <el-button
                          v-if="row.payloadJson"
                          link
                          type="primary"
                          @click="openPushPayload(row)"
                          >查看报文</el-button
                        >
                        <span v-else class="muted">—</span>
                      </template>
                    </el-table-column>
                  </el-table>
                </template>
              </el-tab-pane>
            </el-tabs>
          </div>

          <!-- 调度执行与闭环 -->
          <div v-if="currentEvent.status !== 'CANCELED'" class="section">
            <div class="section-head">
              <span>调度执行与闭环</span>
              <div class="section-actions">
                <el-button
                  v-if="canStartEvent && currentEvent.status === 'PENDING'"
                  size="small"
                  type="primary"
                  plain
                  :loading="submitting"
                  @click="doStart('direct')"
                  >快速直处（无模板）</el-button
                >
                <el-button
                  v-if="canPush && disposal && disposal.status === 'DRAFT'"
                  size="small"
                  type="primary"
                  :loading="submitting"
                  @click="doPush"
                  >推送协同调度</el-button
                >
                <el-button
                  v-if="canStartEvent && currentEvent.status === 'GENERATED'"
                  size="small"
                  type="success"
                  plain
                  :loading="submitting"
                  @click="doStart('offline')"
                  >线下确认处置</el-button
                >
                <el-button
                  v-if="canStartEvent && currentEvent.status === 'PUSHED'"
                  size="small"
                  type="primary"
                  :loading="submitting"
                  @click="doStart('normal')"
                  >开始处置</el-button
                >
                <el-button
                  v-if="
                    canClose &&
                    canEditOutcome &&
                    outcome &&
                    outcome.confirmed !== 1 &&
                    (currentEvent.status === 'PUSHED' || currentEvent.status === 'HANDLING')
                  "
                  size="small"
                  type="success"
                  :loading="submitting"
                  @click="doClose(true)"
                  >确认结果并闭环</el-button
                >
                <el-button
                  v-if="
                    canClose &&
                    (currentEvent.status === 'PUSHED' || currentEvent.status === 'HANDLING')
                  "
                  size="small"
                  type="warning"
                  :loading="submitting"
                  @click="doClose(false)"
                  >事件闭环</el-button
                >
              </div>
            </div>
            <p v-if="currentEvent.status === 'HANDLING'" class="muted">
              当前处于现场处置中（{{
                disposal ? '已确认执行' : '无模板快速直处'
              }}），完成现场处置并登记结果后即可闭环。
            </p>
            <p v-else-if="!disposal?.receipt" class="muted">
              方案尚未推送，可推送协同指挥调度；若外部调度未接入或推送失败，可点击「线下确认处置」直接进入处置。
            </p>
          </div>

          <!-- 处置结果：仅进入推送、处置或闭环阶段（或已登记结果）时展示 -->
          <div v-if="showOutcomeSection" class="section">
            <div class="section-head">
              <span>处置结果</span>
              <div class="section-actions">
                <el-tag v-if="outcome?.confirmed === 1" type="success" size="small">已确认</el-tag>
                <el-tag v-else-if="outcome" type="warning" size="small">草稿待确认</el-tag>
                <el-tag v-else type="info" size="small">未登记</el-tag>
                <el-button
                  v-if="canEditOutcome && currentEvent.status !== 'CANCELED'"
                  size="small"
                  type="primary"
                  plain
                  @click="openOutcome"
                  >{{ outcome ? '编辑处置结果' : '登记处置结果' }}</el-button
                >
                <el-button
                  v-if="
                    canEditOutcome &&
                    outcome &&
                    outcome.confirmed !== 1 &&
                    currentEvent.status !== 'CANCELED'
                  "
                  size="small"
                  type="success"
                  :loading="outcomeSaving"
                  @click="confirmOutcome"
                  >确认处置结果</el-button
                >
              </div>
            </div>
            <el-descriptions v-if="outcome" :column="3" border size="small">
              <el-descriptions-item label="上报时间">{{
                formatDateTime(outcome.reportedAt)
              }}</el-descriptions-item>
              <el-descriptions-item label="到场时间">{{
                formatDateTime(outcome.arrivedAt)
              }}</el-descriptions-item>
              <el-descriptions-item label="恢复通行">{{
                formatDateTime(outcome.recoveredAt)
              }}</el-descriptions-item>
              <el-descriptions-item label="处置结束">{{
                formatDateTime(outcome.closedAt)
              }}</el-descriptions-item>
              <el-descriptions-item label="伤亡">
                死亡 {{ outcome.deathCount ?? 0 }} / 受伤 {{ outcome.injuryCount ?? 0 }}
              </el-descriptions-item>
              <el-descriptions-item label="直接损失">
                {{ outcome.directLoss ?? '—' }} 万元
              </el-descriptions-item>
              <el-descriptions-item label="初判原因" :span="2">
                {{ outcome.causeJudged || '—' }}
              </el-descriptions-item>
              <el-descriptions-item label="满意度">{{
                outcome.satisfaction ?? '—'
              }}</el-descriptions-item>
              <el-descriptions-item label="处置摘要" :span="3">
                {{ outcome.disposalSummary || '—' }}
              </el-descriptions-item>
            </el-descriptions>
            <p v-else class="muted">
              事件闭环前必须登记处置结果（到场、恢复、结束时间与伤亡损失），登记后才能闭环并进入评估。
            </p>
          </div>

          <!-- 闭环引导：评价、比对与沉淀统一到「回溯与比对」 -->
          <el-alert
            v-if="currentEvent.status === 'CLOSED'"
            type="success"
            :closable="false"
            show-icon
            class="closed-trace-tip"
            title="事件已闭环，可点击顶部「查看回溯与复盘」进行全过程回溯、专家评价、预案比对及沉淀历史案例/模板。"
          >
            <el-button v-if="canTraceView" link type="primary" @click="goTrace"
              >立即前往回溯与复盘</el-button
            >
          </el-alert>
        </template>
      </div>
    </div>

    <!-- 登记 / 编辑事件 -->
    <el-dialog
      v-model="registerVisible"
      :title="editingEventId ? '编辑事件信息' : '登记事件'"
      width="min(860px, 96vw)"
      top="8vh"
    >
      <el-form label-position="top">
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="事件标题" required>
              <el-input v-model="registerForm.title" maxlength="150" />
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="事件类别" required>
              <el-select v-model="registerForm.category" filterable style="width: 100%">
                <el-option v-for="item in EVENT_TYPES" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="事件细类">
              <el-input v-model="registerForm.eventType" placeholder="如 车辆追尾" />
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="事件级别">
              <el-select v-model="registerForm.level" clearable style="width: 100%">
                <el-option v-for="item in LEVELS" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="影响程度">
              <el-select v-model="registerForm.impactDegree" clearable style="width: 100%">
                <el-option v-for="item in IMPACTS" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="影响范围">
              <el-select v-model="registerForm.impactScope" clearable style="width: 100%">
                <el-option v-for="item in SCOPES" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="发生时间">
              <el-date-picker
                v-model="registerForm.occurredAt"
                type="datetime"
                value-format="YYYY-MM-DD HH:mm:ss"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="路线">
              <el-select
                v-model="registerForm.road"
                filterable
                clearable
                allow-create
                default-first-option
                placeholder="选择或录入路线"
                style="width: 100%"
              >
                <el-option v-for="item in roadOptions" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="5">
            <el-form-item label="方向">
              <el-select
                v-model="registerForm.direction"
                clearable
                filterable
                allow-create
                style="width: 100%"
              >
                <el-option v-for="item in DIRECTIONS" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="5">
            <el-form-item label="区域">
              <el-select
                v-model="registerForm.region"
                filterable
                clearable
                allow-create
                default-first-option
                placeholder="选择或录入区域"
                style="width: 100%"
                @change="onRegionPicked"
              >
                <el-option
                  v-for="item in regionOptions"
                  :key="item.regionId"
                  :label="item.regionName"
                  :value="item.regionName"
                />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="具体位置">
              <el-input v-model="registerForm.location" placeholder="如 K245+300" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="来源系统">
              <el-input v-model="registerForm.sourceSystem" placeholder="如 路网监测预警平台" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="上报人">
              <el-input v-model="registerForm.reporter" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="关键字（逗号分隔）">
              <el-input v-model="registerForm.keywords" placeholder="如 追尾,占道,缓行" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="伤亡情况">
              <el-input v-model="registerForm.casualties" placeholder="如 1 人轻伤" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="天气">
              <el-input v-model="registerForm.weather" placeholder="如 大雾 / 暴雨" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="车辆">
              <el-input v-model="registerForm.vehicles" placeholder="如 2 辆小客车" />
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="事发坐标（可选）">
              <div class="event-coord-row">
                <el-input-number
                  v-model="registerForm.longitude"
                  :precision="6"
                  :min="-180"
                  :max="180"
                  placeholder="经度"
                  controls-position="right"
                />
                <el-input-number
                  v-model="registerForm.latitude"
                  :precision="6"
                  :min="-90"
                  :max="90"
                  placeholder="纬度"
                  controls-position="right"
                />
                <el-button size="small" @click="applyRegionCoordinate">采用区域坐标</el-button>
                <el-button size="small" :icon="MapLocation" @click="eventCoordPickerVisible = true"
                  >地图选点</el-button
                >
                <el-button size="small" @click="clearEventCoordinate">清空坐标</el-button>
              </div>
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="事件描述">
              <el-input
                v-model="registerForm.description"
                type="textarea"
                :rows="3"
                maxlength="600"
              />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button @click="registerVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitRegister">{{
          editingEventId ? '保存修改' : '登记'
        }}</el-button>
      </template>
    </el-dialog>

    <!-- 模拟外部推送（开发/演示环境） -->
    <el-dialog v-model="simulateVisible" title="模拟外部推送" width="min(760px, 96vw)" top="8vh">
      <el-alert
        type="info"
        :closable="false"
        show-icon
        title="仅开发/演示环境可用：将按外部接口入站逻辑推送一条事件，命中本机构已发布预案或模板时自动生成处置方案初稿并发送站内提醒。"
      />
      <el-form label-position="top" class="simulate-form">
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="事件标题">
              <el-input
                v-model="simulateForm.title"
                maxlength="150"
                :placeholder="`留空自动生成：模拟外部推送：G4京港澳高速发生${simulateForm.category || '交通事故'}`"
              />
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="事件类别">
              <el-select v-model="simulateForm.category" style="width: 100%">
                <el-option v-for="item in EVENT_TYPES" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="事件级别">
              <el-select v-model="simulateForm.level" clearable style="width: 100%">
                <el-option v-for="item in LEVELS" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="影响程度">
              <el-select v-model="simulateForm.impactDegree" clearable style="width: 100%">
                <el-option v-for="item in IMPACTS" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="影响范围">
              <el-select v-model="simulateForm.impactScope" clearable style="width: 100%">
                <el-option v-for="item in SCOPES" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="路线">
              <el-select
                v-model="simulateForm.road"
                filterable
                clearable
                allow-create
                default-first-option
                placeholder="选择或录入路线"
                style="width: 100%"
              >
                <el-option v-for="item in roadOptions" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="发生位置">
              <el-input v-model="simulateForm.location" placeholder="如 K245+300" maxlength="120" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="外部事件编号">
              <el-input
                v-model="simulateForm.externalEventNo"
                placeholder="留空自动生成（EXT-SIM-日期时间-随机数）"
                maxlength="80"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="事件描述">
              <el-input
                v-model="simulateForm.description"
                type="textarea"
                :rows="2"
                maxlength="600"
              />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button @click="simulateVisible = false">取消</el-button>
        <el-button type="primary" :loading="simulateSubmitting" @click="submitSimulate"
          >模拟推送</el-button
        >
      </template>
    </el-dialog>

    <!-- 推送完整报文（JSON）预览 -->
    <el-dialog
      v-model="payloadDialogVisible"
      title="完整推送报文（JSON）"
      width="min(860px, 96vw)"
      top="6vh"
    >
      <pre class="payload-pre">{{ payloadViewText }}</pre>
      <template #footer>
        <el-button @click="payloadDialogVisible = false">关闭</el-button>
        <el-button type="primary" @click="copyPushPayload">一键复制 JSON</el-button>
      </template>
    </el-dialog>

    <WarehouseCoordPicker
      v-model="eventCoordPickerVisible"
      title="事发坐标选点"
      :lng="registerForm.longitude"
      :lat="registerForm.latitude"
      :subject-name="registerForm.title"
      @confirm="onEventCoordPicked"
    />

    <!-- 编辑草稿方案内容 -->
    <el-dialog
      v-model="adjustDialogVisible"
      title="编辑处置方案内容（草稿）"
      width="min(1080px, 96vw)"
      top="6vh"
    >
      <el-tabs v-model="adjustTab">
        <el-tab-pane label="流程节点" name="nodes">
          <div class="sub-head" style="margin-top: 0; justify-content: space-between">
            <span>流程节点</span>
            <el-button size="small" :icon="Plus" @click="addAdjustNode">新增节点</el-button>
          </div>
          <el-table :data="adjustDraft.nodes" size="small" empty-text="暂无节点">
            <el-table-column label="#" width="46" align="center">
              <template #default="{ $index }">{{ $index + 1 }}</template>
            </el-table-column>
            <el-table-column label="节点名称" min-width="170">
              <template #default="{ row }"><el-input v-model="row.name" size="small" /></template>
            </el-table-column>
            <el-table-column label="时限" width="120">
              <template #default="{ row }"
                ><el-input v-model="row.duration" size="small"
              /></template>
            </el-table-column>
            <el-table-column label="责任岗位" width="160">
              <template #default="{ row }">
                <el-select
                  v-model="row.owner"
                  size="small"
                  filterable
                  clearable
                  allow-create
                  default-first-option
                  placeholder="选择或录入岗位"
                  style="width: 100%"
                >
                  <el-option
                    v-for="item in dictOptions.emg_rescue_post"
                    :key="item.value"
                    :label="item.label"
                    :value="item.value"
                  />
                </el-select>
              </template>
            </el-table-column>
            <el-table-column label="输出物" width="130">
              <template #default="{ row }"><el-input v-model="row.output" size="small" /></template>
            </el-table-column>
            <el-table-column label="标准" min-width="180">
              <template #default="{ row }"
                ><el-input v-model="row.standard" size="small"
              /></template>
            </el-table-column>
            <el-table-column label="操作" width="70" align="center">
              <template #default="{ $index }">
                <el-button link type="danger" @click="adjustDraft.nodes.splice($index, 1)"
                  >删除</el-button
                >
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <el-tab-pane label="处置任务" name="tasks">
          <div class="sub-head" style="margin-top: 0; justify-content: space-between">
            <span>任务清单</span>
            <el-button size="small" :icon="Plus" @click="addAdjustTask">新增任务</el-button>
          </div>
          <el-table :data="adjustDraft.tasks" size="small" empty-text="暂无任务">
            <el-table-column label="#" width="46" align="center">
              <template #default="{ $index }">{{ $index + 1 }}</template>
            </el-table-column>
            <el-table-column label="任务内容" min-width="180">
              <template #default="{ row }"><el-input v-model="row.task" size="small" /></template>
            </el-table-column>
            <el-table-column label="责任单位" width="180">
              <template #default="{ row }">
                <el-select
                  v-model="row.owner"
                  size="small"
                  filterable
                  clearable
                  allow-create
                  default-first-option
                  placeholder="选择部门/队伍或录入"
                  style="width: 100%"
                >
                  <el-option-group v-if="linkOptions.departments?.length" label="本机构部门">
                    <el-option
                      v-for="item in linkOptions.departments"
                      :key="`dept-${item.deptId}`"
                      :label="item.deptName"
                      :value="item.deptName"
                    />
                  </el-option-group>
                  <el-option-group v-if="linkOptions.teams.length" label="应急队伍">
                    <el-option
                      v-for="item in linkOptions.teams"
                      :key="`team-${item.teamId}`"
                      :label="item.teamName"
                      :value="item.teamName"
                    />
                  </el-option-group>
                </el-select>
              </template>
            </el-table-column>
            <el-table-column label="时限" width="120">
              <template #default="{ row }"><el-input v-model="row.due" size="small" /></template>
            </el-table-column>
            <el-table-column label="标准" min-width="180">
              <template #default="{ row }"
                ><el-input v-model="row.standard" size="small"
              /></template>
            </el-table-column>
            <el-table-column label="操作" width="70" align="center">
              <template #default="{ $index }">
                <el-button link type="danger" @click="adjustDraft.tasks.splice($index, 1)"
                  >删除</el-button
                >
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <el-tab-pane label="联动物资" name="resources">
          <div class="sub-head" style="margin-top: 0; justify-content: space-between">
            <span>物资需求（保存后自动重算库存与缺口）</span>
            <el-button size="small" :icon="Plus" @click="addAdjustResource">新增物资</el-button>
          </div>
          <el-table :data="adjustDraft.resources" size="small" empty-text="暂无物资">
            <el-table-column label="台账物资" width="210">
              <template #default="{ row }">
                <el-select
                  v-model="row.materialId"
                  clearable
                  filterable
                  size="small"
                  placeholder="可选关联台账"
                  style="width: 100%"
                  @change="onAdjustMaterialChange(row)"
                >
                  <el-option
                    v-for="item in linkOptions.materials"
                    :key="item.materialId"
                    :label="materialOptionLabel(item)"
                    :value="item.materialId"
                  />
                </el-select>
              </template>
            </el-table-column>
            <el-table-column label="名称" min-width="160">
              <template #default="{ row }">
                <el-input v-model="row.name" size="small" :disabled="row.materialId != null" />
              </template>
            </el-table-column>
            <el-table-column label="需求数量" width="130">
              <template #default="{ row }">
                <el-input-number
                  v-model="row.qty"
                  :min="0.01"
                  :precision="2"
                  size="small"
                  style="width: 100%"
                />
              </template>
            </el-table-column>
            <el-table-column label="单位" width="90">
              <template #default="{ row }">
                <el-input v-model="row.unit" size="small" :disabled="row.materialId != null" />
              </template>
            </el-table-column>
            <el-table-column label="说明" min-width="150">
              <template #default="{ row }"><el-input v-model="row.note" size="small" /></template>
            </el-table-column>
            <el-table-column label="操作" width="70" align="center">
              <template #default="{ $index }">
                <el-button link type="danger" @click="adjustDraft.resources.splice($index, 1)"
                  >删除</el-button
                >
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <el-tab-pane label="联动人员" name="staff">
          <div class="sub-head" style="margin-top: 0; justify-content: space-between">
            <span>拟调度人员</span>
            <el-button size="small" :icon="Plus" @click="addAdjustStaff">新增人员</el-button>
          </div>
          <el-table :data="adjustDraft.staff" size="small" empty-text="暂无人员">
            <el-table-column label="从台账选人" width="200">
              <template #default="{ row }">
                <el-select
                  v-model="row.staffId"
                  clearable
                  filterable
                  size="small"
                  placeholder="选择在册救援人员"
                  style="width: 100%"
                  @change="onAdjustStaffChange(row)"
                >
                  <el-option
                    v-for="item in linkOptions.staff"
                    :key="item.staffId"
                    :label="`${item.staffName}（${item.teamName}）${item.available === false ? ` · ${item.unavailableReason || '不可用'}` : ''}`"
                    :value="item.staffId"
                  >
                    <span>{{ item.staffName }}（{{ item.teamName }}）</span>
                    <el-tag
                      v-if="item.available === false"
                      size="small"
                      type="warning"
                      effect="plain"
                      style="margin-left: 6px"
                      >{{ item.unavailableReason || '不可用' }}</el-tag
                    >
                  </el-option>
                </el-select>
              </template>
            </el-table-column>
            <el-table-column label="姓名" width="110">
              <template #default="{ row }"><el-input v-model="row.name" size="small" /></template>
            </el-table-column>
            <el-table-column label="角色" width="130">
              <template #default="{ row }"><el-input v-model="row.role" size="small" /></template>
            </el-table-column>
            <el-table-column label="岗位" width="120">
              <template #default="{ row }"><el-input v-model="row.post" size="small" /></template>
            </el-table-column>
            <el-table-column label="队伍" min-width="140">
              <template #default="{ row }"><el-input v-model="row.team" size="small" /></template>
            </el-table-column>
            <el-table-column label="联系电话" width="140">
              <template #default="{ row }"
                ><el-input v-model="row.phone" size="small" placeholder="留空按台账带入"
              /></template>
            </el-table-column>
            <el-table-column label="操作" width="70" align="center">
              <template #default="{ $index }">
                <el-button link type="danger" @click="adjustDraft.staff.splice($index, 1)"
                  >删除</el-button
                >
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>
      </el-tabs>

      <el-form label-position="top" style="margin-top: 12px">
        <el-form-item label="调整说明（选填，留空将自动汇总变更项）">
          <el-input
            v-model="adjustDraft.note"
            type="textarea"
            :rows="2"
            maxlength="300"
            placeholder="如：增派 2 名抢险队员并调增反光锥桶至 50 个"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="adjustDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitAdjustDialog"
          >保存调整</el-button
        >
      </template>
    </el-dialog>

    <!-- 节点 / 任务执行反馈 -->
    <el-dialog
      v-model="feedbackDialogVisible"
      :title="feedbackForm.targetType === 'NODE' ? '流程节点执行反馈' : '处置任务执行反馈'"
      width="520px"
    >
      <el-descriptions :column="2" border size="small" style="margin-bottom: 12px">
        <el-descriptions-item label="序号">#{{ feedbackForm.no }}</el-descriptions-item>
        <el-descriptions-item label="类型">{{
          feedbackForm.targetType === 'NODE' ? '流程节点' : '处置任务'
        }}</el-descriptions-item>
        <el-descriptions-item label="名称" :span="2">{{
          feedbackForm.targetName
        }}</el-descriptions-item>
      </el-descriptions>
      <el-form label-position="top">
        <el-form-item label="执行状态" required>
          <el-select v-model="feedbackForm.execStatus" style="width: 100%">
            <el-option label="待执行" value="PENDING" />
            <el-option label="执行中" value="IN_PROGRESS" />
            <el-option label="已完成" value="DONE" />
            <el-option label="异常" value="ABNORMAL" />
          </el-select>
        </el-form-item>
        <el-form-item label="执行反馈说明">
          <el-input
            v-model="feedbackForm.feedback"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
            placeholder="填写现场落实情况、耗时说明或异常原因"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="feedbackDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="feedbackSaving" @click="submitExecutionFeedback"
          >提交反馈</el-button
        >
      </template>
    </el-dialog>

    <el-dialog
      v-model="outcomeDialog"
      title="处置结果登记"
      width="760px"
      class="outcome-dialog"
      :close-on-click-modal="false"
    >
      <el-form label-position="top">
        <el-row :gutter="16">
          <el-col :span="6">
            <el-form-item label="上报时间">
              <el-date-picker
                v-model="outcomeForm.reportedAt"
                type="datetime"
                value-format="YYYY-MM-DD HH:mm:ss"
                placeholder="上报时间"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="救援力量到场">
              <el-date-picker
                v-model="outcomeForm.arrivedAt"
                type="datetime"
                value-format="YYYY-MM-DD HH:mm:ss"
                placeholder="到场时间"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="恢复通行">
              <el-date-picker
                v-model="outcomeForm.recoveredAt"
                type="datetime"
                value-format="YYYY-MM-DD HH:mm:ss"
                placeholder="恢复时间"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="6">
            <el-form-item label="处置结束" required>
              <el-date-picker
                v-model="outcomeForm.closedAt"
                type="datetime"
                value-format="YYYY-MM-DD HH:mm:ss"
                placeholder="结束时间"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="死亡人数">
              <el-input-number v-model="outcomeForm.deathCount" :min="0" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="受伤人数">
              <el-input-number v-model="outcomeForm.injuryCount" :min="0" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="涉及车辆数">
              <el-input-number v-model="outcomeForm.vehicleCount" :min="0" style="width: 100%" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="直接损失（万元）">
              <el-input-number
                v-model="outcomeForm.directLoss"
                :min="0"
                :precision="2"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="间接损失（万元）">
              <el-input-number
                v-model="outcomeForm.indirectLoss"
                :min="0"
                :precision="2"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="通行费损失（万元）">
              <el-input-number
                v-model="outcomeForm.tollLoss"
                :min="0"
                :precision="2"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="受影响车道">
              <el-input v-model="outcomeForm.affectedLanes" placeholder="如 北京方向 2 条" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="拥堵长度（公里）">
              <el-input-number
                v-model="outcomeForm.congestionKm"
                :min="0"
                :precision="1"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="公众满意度">
              <el-input-number
                v-model="outcomeForm.satisfaction"
                :min="0"
                :max="100"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="事前监测预警">
              <el-switch
                v-model="outcomeForm.monitoredBefore"
                :active-value="1"
                :inactive-value="0"
              />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="事中现场数据">
              <el-select
                v-model="outcomeForm.monitoredDuring"
                placeholder="请选择"
                style="width: 100%"
              >
                <el-option label="充分" value="FULL" />
                <el-option label="部分" value="PART" />
                <el-option label="无" value="NONE" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="到场时限目标（分钟）">
              <el-input-number
                v-model="outcomeForm.targetArriveMinutes"
                :min="0"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="处置时初判原因">
              <el-input v-model="outcomeForm.causeJudged" type="textarea" :rows="2" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="调查报告认定原因">
              <el-input v-model="outcomeForm.causeInvestigated" type="textarea" :rows="2" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="预测事态趋势">
              <el-input v-model="outcomeForm.trendForecast" type="textarea" :rows="2" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="实际事态趋势">
              <el-input v-model="outcomeForm.trendActual" type="textarea" :rows="2" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="预测次生灾害">
              <el-input v-model="outcomeForm.secondaryForecast" type="textarea" :rows="2" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="实际次生灾害">
              <el-input v-model="outcomeForm.secondaryActual" type="textarea" :rows="2" />
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="处置过程摘要">
              <el-input
                v-model="outcomeForm.disposalSummary"
                type="textarea"
                :rows="3"
                maxlength="2000"
                show-word-limit
              />
            </el-form-item>
          </el-col>
          <el-col v-if="outcome?.confirmed === 1 || currentEvent?.status === 'CLOSED'" :span="24">
            <el-form-item
              label="修改说明（结果已确认或事件已闭环后修改关键时间、伤亡损失或预判指标必填）"
            >
              <el-input v-model="outcomeForm.remark" type="textarea" :rows="2" />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button @click="outcomeDialog = false">取消</el-button>
        <el-button type="primary" :loading="outcomeSaving" @click="submitOutcome">保存</el-button>
      </template>
    </el-dialog>

    <!-- 调整/升级事件级别 -->
    <el-dialog v-model="levelDialogVisible" title="调整事件级别与影响程度" width="440px">
      <el-form label-position="top">
        <el-form-item label="事件级别">
          <el-select v-model="confirmForm.level" clearable style="width: 100%">
            <el-option v-for="item in LEVELS" :key="item" :label="item" :value="item" />
          </el-select>
        </el-form-item>
        <el-form-item label="影响程度">
          <el-select v-model="confirmForm.impactDegree" clearable style="width: 100%">
            <el-option v-for="item in IMPACTS" :key="item" :label="item" :value="item" />
          </el-select>
        </el-form-item>
      </el-form>
      <p class="muted">处置过程中事态升级或降级可随时调整，系统将自动写入事件时间线留痕。</p>
      <template #footer>
        <el-button @click="levelDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitConfirm">确认调整</el-button>
      </template>
    </el-dialog>

    <!-- 过程附件：现场视频、调度指令、轨迹等过程材料 -->
    <PlanAttachmentDrawer
      v-model="attachmentVisible"
      biz-type="EVENT"
      :biz-id="currentEvent?.eventId"
      :can-upload="canEventUpload"
      title="过程附件"
    />
  </section>
</template>

<style scoped>
.exec-progress-bar {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 12px;
  margin: 12px 0 4px;
  padding: 10px 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: var(--r-card, 8px);
  background: var(--el-fill-color-lighter);
}

.exec-progress-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.exec-progress-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-regular);
}

.shortfall-panel {
  margin: 10px 0;
  padding: 10px 12px;
  border: 1px solid #f6d7a8;
  border-radius: var(--r-card);
  background: #fff8ec;
}

.shortfall-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 8px;
  color: #a8610a;
  font-size: 13px;
  font-weight: 500;
}

.shortfall-head small {
  color: #b98a44;
  font-size: 11px;
  font-weight: 400;
}

.shortfall-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 0;
  border-top: 1px dashed #f0dcbc;
}

.shortfall-actions {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
}

.event-coord-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  width: 100%;
}

.event-coord-row :deep(.el-input-number) {
  width: 170px;
}

.shortfall-name {
  min-width: 160px;
  color: var(--ink-2);
  font-size: 13px;
}

.shortfall-meta {
  flex: 1;
  color: var(--ink-3);
  font-size: 12px;
}

.shortfall-meta b {
  color: #d97706;
  font-family: var(--num-font);
}

.plan-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
}
.page-header h2 {
  margin: 0 0 6px;
  color: var(--ink);
  font-size: 18px;
  font-weight: 600;
}
.page-header p {
  margin: 0;
  color: var(--ink-4);
  font-size: 13px;
}
.header-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.workspace {
  display: flex;
  flex: 1;
  min-height: 0;
  align-items: stretch;
  gap: var(--space-3);
}
.event-panel {
  display: flex;
  width: 320px;
  min-height: 0;
  flex: none;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
}
.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  border-bottom: 1px solid var(--line-2);
  font-weight: 600;
}
.event-filters {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--line-2);
}
.keyword-row {
  display: flex;
  gap: 6px;
}
.event-list {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
  padding: 6px;
}
.event-item {
  display: block;
  width: 100%;
  margin-bottom: 6px;
  padding: 10px 12px;
  border: 1px solid transparent;
  border-radius: var(--r-card);
  background: #fbfcfe;
  text-align: left;
  cursor: pointer;
  transition: all 0.15s;
}
.event-item:hover {
  border-color: var(--primary-line);
  background: var(--primary-soft);
}
.event-item.active {
  border-color: var(--primary);
  background: var(--primary-soft);
}
.event-title {
  color: var(--ink);
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.4;
}
.event-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  color: var(--ink-4);
  font-size: 12px;
}
.event-sub {
  margin-top: 4px;
  color: var(--ink-5);
  font-size: 11.5px;
}
.detail-panel {
  display: flex;
  flex: 1;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  gap: var(--space-3);
  overflow: auto;
}
.info-card,
.section {
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: #fff;
  box-shadow: 0 2px 8px rgb(15 23 42 / 3%);
}
.info-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 12px;
}
.info-head-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.info-head h3 {
  margin: 0 0 4px;
  color: var(--ink);
  font-size: 16px;
  font-weight: 650;
}
.desc-text {
  margin: 12px 0 4px;
  color: var(--ink-3);
  font-size: 13px;
  line-height: 1.7;
  white-space: pre-wrap;
}
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
  color: var(--ink);
  font-weight: 600;
}
.section-actions {
  display: flex;
  gap: 8px;
}
.sub-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 14px 0 8px;
  color: var(--ink-3);
  font-size: 13px;
  font-weight: 600;
}
.candidate-detail {
  margin-top: 4px;
}
.synergy-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 10px;
}
.synergy-item {
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: #f8fafc;
  font-size: 12px;
  line-height: 1.7;
}
.synergy-item.is-matched {
  border-color: var(--el-color-warning-light-5);
  background: var(--el-color-warning-light-9);
}
.synergy-item__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--ink);
  font-size: 13px;
}
.synergy-item__orgs {
  margin-top: 2px;
  color: var(--ink-2);
  font-weight: 500;
}
.synergy-item__meta {
  color: var(--ink-4);
}
.confirm-form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}
.adjust-box {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  margin-top: 12px;
}
/* 顶部四步业务状态条与作废提示 */
.event-steps {
  flex: none;
  padding: 10px 14px;
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: #fff;
  box-shadow: 0 2px 8px rgb(15 23 42 / 3%);
}
.canceled-tip {
  flex: none;
}
/* 预案匹配区折叠面板：PENDING 隐藏折叠头直接展开，GENERATED 默认收起 */
.match-collapse {
  padding: 0 16px;
  border: 1px solid var(--line);
}
.match-collapse :deep(.el-collapse-item__header) {
  height: 44px;
  border-bottom: none;
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
}
.match-collapse :deep(.el-collapse-item__wrap) {
  border-bottom: none;
}
.match-collapse :deep(.el-collapse-item__content) {
  padding-bottom: 14px;
}
.match-collapse--plain :deep(.el-collapse-item__header) {
  display: none;
}
.candidate-tabs {
  margin-top: 6px;
}
/* 协同联动参考折叠为单行条 */
.synergy-collapse {
  padding: 0 16px;
  border: 1px solid var(--line);
}
.synergy-collapse :deep(.el-collapse-item__header) {
  height: 42px;
  border-bottom: none;
  color: var(--ink-3);
  font-size: 13px;
  font-weight: 600;
}
.synergy-collapse :deep(.el-collapse-item__wrap) {
  border-bottom: none;
}
.synergy-collapse :deep(.el-collapse-item__content) {
  padding-bottom: 12px;
}
.disposal-tabs {
  margin-top: 10px;
}
.closed-trace-tip {
  flex: none;
}
.push-table {
  margin-top: 10px;
}
.auto-draft-tip {
  margin: 10px 0;
}
.simulate-form {
  margin-top: 12px;
}
.payload-pre {
  max-height: 60vh;
  margin: 0;
  padding: 12px 14px;
  overflow: auto;
  border-radius: 6px;
  background: var(--el-fill-color-light);
  color: var(--el-text-color-primary);
  font-family: Consolas, 'Courier New', monospace;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}
.muted {
  color: var(--ink-4);
  font-size: 12px;
}
@media (max-width: 1200px) {
  .workspace {
    flex-direction: column;
  }
  .event-panel {
    width: 100%;
    height: 320px;
  }
}
</style>

<style>
.outcome-dialog .el-dialog__body {
  max-height: 62vh;
  overflow-y: auto;
}
</style>
