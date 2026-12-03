<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Refresh, Search } from '@element-plus/icons-vue'
import {
  addPlanEvent,
  addPlanReview,
  adjustPlanDisposal,
  closePlanEvent,
  confirmPlanEvent,
  startPlanEvent,
  generatePlanDisposal,
  getPlanEvent,
  getPlanEventMatches,
  getPlanScopeSummary,
  listPlanEventReviews,
  listPlanEvents,
  planEventToCase,
  planEventToTemplate,
  pushPlanEvent,
} from '@/api/plan'
import { createMovesFromEvent } from '@/api/resource'
import { useAuthStore } from '@/stores/auth'
import { confirmEventOutcome, getEventOutcome, saveEventOutcome } from '@/api/event'
import type { EventOutcome } from '@/types/event'
import type {
  PlanEvent,
  PlanEventDetail,
  PlanEventMatches,
  PlanMatchCandidate,
  PlanReview,
} from '@/types/plan'

const authStore = useAuthStore()
const route = useRoute()
const loading = ref(false)
const detailLoading = ref(false)
const matchesLoading = ref(false)
const submitting = ref(false)

const EVENT_TYPES = [
  '恶劣天气',
  '交通事故',
  '交通拥堵',
  '施工养护',
  '隧道事故',
  '水毁灾害',
  '危险货物运输',
  '设施故障',
  '综合',
  '其他',
]
const LEVELS = ['Ⅰ级', 'Ⅱ级', 'Ⅲ级', 'Ⅳ级']
const IMPACTS = ['严重', '较严重', '一般']
const SCOPES = ['全公司', '路段级', '区域级', '点位级']
const DIRECTIONS = ['双向', '北京方向', '石家庄方向', '上行', '下行', '出入口', '单幅']
const EVENT_STATUS: Record<string, string> = {
  PENDING: '待生成方案',
  GENERATED: '已生成初稿',
  PUSHED: '已推送',
  HANDLING: '处置中',
  CLOSED: '已闭环',
}
const DISPOSAL_STATUS: Record<string, string> = {
  DRAFT: '草稿',
  PUSHED: '已推送',
  CLOSED: '已闭环',
}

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
const pushChannel = computed(() => detail.value?.pushChannel)

const can = (permission: string) => authStore.hasPermission(permission)
const writable = computed(() => !authStore.readOnly)
const canCreateEvent = computed(() => writable.value && can('plan:event:create'))
const canConfirm = computed(() => writable.value && can('plan:event:confirm'))
const canGenerate = computed(() => writable.value && can('plan:event:generate'))
const canPush = computed(() => writable.value && can('plan:event:push'))
const canStockRequest = computed(() => writable.value && can('resource:stock:out'))
const canClose = computed(() => writable.value && can('plan:event:close'))
const canEditOutcome = computed(() => writable.value && can('event:outcome:edit'))
const outcome = ref<EventOutcome>()
const outcomeDialog = ref(false)
const outcomeSaving = ref(false)
const outcomeForm = reactive<EventOutcome>({ eventId: 0 })
const canReview = computed(() => writable.value && can('plan:event:review'))
const canCase = computed(() => writable.value && can('plan:case:edit'))
const canTemplate = computed(() => writable.value && can('plan:template:create'))

const filters = reactive({ status: '', category: '', keyword: '' })
const events = ref<PlanEvent[]>([])
const allEvents = ref<PlanEvent[]>([])
const currentEvent = ref<PlanEvent>()
const detail = ref<PlanEventDetail>()
const matches = ref<PlanEventMatches>()
const reviews = ref<PlanReview[]>([])
const selectedTemplateId = ref<number>()

const confirmForm = reactive({ level: '', impactDegree: '' })
const adjustNote = ref('')
const reviewForm = reactive<PlanReview>({
  eventId: 0,
  expertName: '',
  expertField: '',
  score: 90,
  opinion: '',
  reviewDate: today(),
})

const registerVisible = ref(false)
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

const kpi = computed(() => ({
  pending: allEvents.value.filter((item) => item.status === 'PENDING').length,
  generated: allEvents.value.filter((item) => item.status === 'GENERATED').length,
  pushed: allEvents.value.filter((item) => item.status === 'PUSHED' || item.status === 'HANDLING')
    .length,
  closed: allEvents.value.filter((item) => item.status === 'CLOSED').length,
}))

const selectedCandidate = computed<PlanMatchCandidate | undefined>(() =>
  matches.value?.candidates.find(
    (item) => item.template.templateId === selectedTemplateId.value,
  ),
)

const disposal = computed(() => detail.value?.disposal || undefined)
const disposalNodes = computed(() => disposal.value?.nodes || [])
const disposalTasks = computed(() => disposal.value?.tasks || [])
const disposalResources = computed(() => disposal.value?.resources || [])
const disposalStaff = computed(() => disposal.value?.staff || [])
const disposalAdjustments = computed(() => disposal.value?.adjustments || [])
const pushes = computed(() => detail.value?.pushes || [])

const needConfirm = computed(() => {
  const event = currentEvent.value
  if (!event) return false
  return (
    !event.level ||
    !event.impactDegree ||
    event.levelSource === '待人工确认' ||
    event.impactSource === '待人工确认'
  )
})

const canRegenerate = computed(
  () =>
    canGenerate.value &&
    !!disposal.value &&
    disposal.value.status === 'DRAFT' &&
    currentEvent.value?.status !== 'PUSHED' &&
    currentEvent.value?.status !== 'CLOSED',
)

onMounted(async () => {
  await reloadAll()
  const eventId = Number(route.query.eventId)
  if (eventId) {
    const row = events.value.find((item) => item.eventId === eventId)
    if (row) {
      await selectEvent(row)
    }
  }
})

function today() {
  const date = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function nowText() {
  const date = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${today()} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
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
  return 'info'
}

async function reloadAll() {
  await Promise.all([loadEvents(), loadKpi(), loadScope()])
  if (!currentEvent.value && events.value.length) {
    await selectEvent(events.value[0])
  }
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
  await authStore.switchCurrentOrg(orgId, true)
  currentEvent.value = undefined
  detail.value = undefined
  await reloadAll()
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

async function loadKpi() {
  try {
    allEvents.value = await listPlanEvents({})
  } catch {
    allEvents.value = []
  }
}

async function selectEvent(row: PlanEvent) {
  currentEvent.value = row
  detail.value = undefined
  matches.value = undefined
  selectedTemplateId.value = undefined
  adjustNote.value = ''
  await loadDetail(row.eventId!)
  await loadMatches()
}

async function loadDetail(eventId: number) {
  detailLoading.value = true
  try {
    const data = await getPlanEvent(eventId)
    detail.value = data
    currentEvent.value = data.event
    confirmForm.level = data.event.level || ''
    confirmForm.impactDegree = data.event.impactDegree || ''
    await loadReviews(eventId)
    await loadOutcome(eventId)
  } catch {
    detail.value = undefined
  } finally {
    detailLoading.value = false
  }
}

async function loadReviews(eventId: number) {
  try {
    reviews.value = await listPlanEventReviews(eventId)
  } catch {
    reviews.value = []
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
    reportedAt: base?.reportedAt || event.reportedAt || event.occurredAt,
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
    const linked = data.event.linkedTemplateId
    const linkedCandidate = data.candidates.find(
      (item) => item.template.templateId === linked,
    )
    selectedTemplateId.value =
      linkedCandidate?.template.templateId ?? data.candidates[0]?.template.templateId
  } catch {
    matches.value = undefined
  } finally {
    matchesLoading.value = false
  }
}

// ------------------------------------------------------------------ 登记事件

function openRegister() {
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

async function submitRegister() {
  if (!registerForm.title.trim()) {
    ElMessage.warning('请填写事件标题')
    return
  }
  if (!registerForm.category) {
    ElMessage.warning('请选择事件类别')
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
    const eventId = await addPlanEvent(payload)
    ElMessage.success('事件已登记，请确认级别后匹配预案')
    registerVisible.value = false
    await loadEvents()
    await loadKpi()
    const created = events.value.find((item) => item.eventId === eventId)
    if (created) {
      await selectEvent(created)
    }
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

// ------------------------------------------------------------------ 级别确认

async function submitConfirm() {
  const eventId = currentEvent.value?.eventId
  if (!eventId) return
  if (!confirmForm.level && !confirmForm.impactDegree) {
    ElMessage.warning('请填写事件级别或影响程度')
    return
  }
  submitting.value = true
  try {
    await confirmPlanEvent(eventId, confirmForm.level || undefined, confirmForm.impactDegree || undefined)
    ElMessage.success('事件级别已确认，可重新匹配预案')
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
  if (!selectedTemplateId.value) {
    ElMessage.warning('请先选择匹配的预案模板')
    return
  }
  const confirmed = await ElMessageBox.confirm(
    regenerate
      ? '重新生成将覆盖当前草稿处置方案（节点、任务、人员与物资），是否继续？'
      : '将基于所选模板生成处置方案并自动关联人员与物资，是否继续？',
    regenerate ? '重新生成方案' : '生成处置方案',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  submitting.value = true
  try {
    await generatePlanDisposal(eventId, selectedTemplateId.value)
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

async function submitAdjust() {
  const eventId = currentEvent.value?.eventId
  if (!eventId) return
  if (!adjustNote.value.trim()) {
    ElMessage.warning('请填写调整说明')
    return
  }
  submitting.value = true
  try {
    await adjustPlanDisposal(eventId, adjustNote.value.trim())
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

async function requestStockMoves() {
  const eventId = currentEvent.value?.eventId
  if (!eventId) {
    ElMessage.warning('请先选择事件')
    return
  }
  submitting.value = true
  try {
    const result = await createMovesFromEvent(eventId)
    const skipped = result.skipped?.length ? `；未生成 ${result.skipped.length} 项：${result.skipped.join('，')}` : ''
    ElMessage.success(`已生成 ${result.count} 条待审批出库申请${skipped}`)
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

async function doStart() {
  const eventId = currentEvent.value?.eventId
  if (!eventId) return
  const confirmed = await ElMessageBox.confirm('确认现场处置已启动？', '开始处置', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  submitting.value = true
  try {
    await startPlanEvent(eventId)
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

async function doClose() {
  const eventId = currentEvent.value?.eventId
  if (!eventId) return
  if (!outcome.value) {
    ElMessage.warning('请先登记处置结果（到场、恢复、结束时间与伤亡损失）再闭环')
    openOutcome()
    return
  }
  const confirmed = await ElMessageBox.confirm(
    '确认事件处置完成并闭环？闭环后可沉淀历史案例或预案模板。',
    '事件闭环',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  submitting.value = true
  try {
    await closePlanEvent(eventId)
    ElMessage.success('事件已闭环')
    await loadDetail(eventId)
    await loadEvents()
    await loadKpi()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

// ------------------------------------------------------------------ 专家评价

async function submitReview() {
  const eventId = currentEvent.value?.eventId
  if (!eventId) return
  if (!reviewForm.expertName.trim() || !reviewForm.opinion.trim()) {
    ElMessage.warning('请填写专家姓名与评价意见')
    return
  }
  submitting.value = true
  try {
    await addPlanReview({
      eventId,
      expertName: reviewForm.expertName.trim(),
      expertField: reviewForm.expertField?.trim() || undefined,
      score: reviewForm.score,
      opinion: reviewForm.opinion.trim(),
      reviewDate: reviewForm.reviewDate || today(),
    })
    ElMessage.success('专家评价已提交')
    reviewForm.expertName = ''
    reviewForm.expertField = ''
    reviewForm.opinion = ''
    reviewForm.score = 90
    reviewForm.reviewDate = today()
    await loadReviews(eventId)
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

// ------------------------------------------------------------------ 沉淀案例 / 模板

async function sinkCase() {
  const eventId = currentEvent.value?.eventId
  if (!eventId) return
  const confirmed = await ElMessageBox.confirm(
    '确认将该事件沉淀为历史案例？案例将带入处置节点与评价结论。',
    '沉淀历史案例',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  submitting.value = true
  try {
    const caseId = await planEventToCase(eventId)
    ElMessage.success(`已生成案例（编号 ${caseId}）`)
    await loadDetail(eventId)
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function sinkTemplate() {
  const eventId = currentEvent.value?.eventId
  if (!eventId) return
  const confirmed = await ElMessageBox.confirm(
    '确认将该事件处置过程沉淀为预案模板草稿？生成后可到预案模板继续完善并发布。',
    '沉淀预案模板',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  submitting.value = true
  try {
    const templateId = await planEventToTemplate(eventId)
    ElMessage.success(`已生成模板草稿（ID ${templateId}），请到预案模板完善后发布`)
    await loadDetail(eventId)
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <section class="plan-page">
    <header class="page-header">
      <div>
        <h2>方案生成</h2>
        <p>登记或接收突发事件后确认级别、匹配预案模板，自动生成处置方案并推送协同调度，闭环后沉淀案例。</p>
      </div>
      <div class="header-actions">
        <el-button :icon="Refresh" :loading="loading" circle title="刷新" @click="reloadAll" />
        <el-button v-if="canCreateEvent" type="primary" :icon="Plus" @click="openRegister"
          >登记事件</el-button
        >
      </div>
    </header>

    <el-alert
      v-if="authStore.readOnly"
      type="warning"
      :closable="false"
      show-icon
      title="当前为含下级监管视图，事件处置为只读，如需办理请切换到本级。"
    />

    <div class="kpi-strip">
      <div class="kpi-item">
        <span>待生成方案</span><strong class="warning">{{ kpi.pending }}</strong>
      </div>
      <div class="kpi-item">
        <span>已生成初稿</span><strong>{{ kpi.generated }}</strong>
      </div>
      <div class="kpi-item">
        <span>已推送</span><strong>{{ kpi.pushed }}</strong>
      </div>
      <div class="kpi-item">
        <span>已闭环</span><strong>{{ kpi.closed }}</strong>
      </div>
      <span class="kpi-note">按当前可见机构范围统计</span>
    </div>

    <div class="workspace">
      <!-- 事件列表 -->
      <aside class="event-panel">
        <div class="panel-head">
          <span>事件列表（{{ events.length }}）</span>
        </div>
        <div class="event-filters">
          <el-select v-model="filters.status" placeholder="状态" clearable size="small" style="width: 100%" @change="loadEvents">
            <el-option
              v-for="(label, value) in EVENT_STATUS"
              :key="value"
              :label="label"
              :value="value"
            />
          </el-select>
          <el-select v-model="filters.category" placeholder="事件类别" clearable size="small" style="width: 100%" @change="loadEvents">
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
              <el-tag :type="statusTag(item.status)" size="small">{{ statusLabel(item.status) }}</el-tag>
              <span>{{ item.category }}</span>
              <span>{{ item.level || '级别待确认' }}</span>
            </div>
            <div class="event-sub">{{ item.eventNo }}｜{{ item.occurredAt || item.createTime }}</div>
          </button>
          <el-empty
            v-if="!loading && !events.length"
            :description="emptyDescription"
            :image-size="70"
          >
            <el-button v-if="showSwitchChildren" size="small" type="primary" @click="switchToChildren"
              >切换为含下级查看</el-button
            >
          </el-empty>
        </div>
      </aside>

      <!-- 事件详情 -->
      <div v-loading="detailLoading" class="detail-panel">
        <el-empty v-if="!currentEvent" description="请选择左侧事件查看匹配与处置方案" />

        <template v-else>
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
              <el-tag :type="statusTag(currentEvent.status)" size="small">{{
                statusLabel(currentEvent.status)
              }}</el-tag>
            </div>
            <el-descriptions :column="3" border size="small">
              <el-descriptions-item label="级别 / 来源">
                {{ currentEvent.level || '待确认' }} / {{ currentEvent.levelSource || '—' }}
              </el-descriptions-item>
              <el-descriptions-item label="影响程度 / 来源">
                {{ currentEvent.impactDegree || '待确认' }} / {{ currentEvent.impactSource || '—' }}
              </el-descriptions-item>
              <el-descriptions-item label="影响范围">{{ currentEvent.impactScope || '—' }}</el-descriptions-item>
              <el-descriptions-item label="位置">
                {{ currentEvent.location || '—' }}（{{ currentEvent.road || '—' }}）
              </el-descriptions-item>
              <el-descriptions-item label="方向 / 区域">
                {{ currentEvent.direction || '—' }} / {{ currentEvent.region || '—' }}
              </el-descriptions-item>
              <el-descriptions-item label="发生时间">{{ currentEvent.occurredAt || '—' }}</el-descriptions-item>
              <el-descriptions-item label="来源系统">{{ currentEvent.sourceSystem || '—' }}</el-descriptions-item>
              <el-descriptions-item label="上报人">{{ currentEvent.reporter || '—' }}</el-descriptions-item>
              <el-descriptions-item label="伤亡 / 天气 / 车辆">
                {{ currentEvent.casualties || '—' }} / {{ currentEvent.weather || '—' }} /
                {{ currentEvent.vehicles || '—' }}
              </el-descriptions-item>
            </el-descriptions>
            <p class="desc-text">{{ currentEvent.description || '暂无事件描述' }}</p>
            <p v-if="currentEvent.keywords" class="muted">关键字：{{ currentEvent.keywords }}</p>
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
              <el-select v-model="confirmForm.level" placeholder="事件级别" clearable style="width: 150px">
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

          <!-- 匹配结果 -->
          <div class="section">
            <div class="section-head">
              <span>预案匹配</span>
              <div class="section-actions">
                <el-button size="small" :loading="matchesLoading" @click="loadMatches">重新匹配</el-button>
                <el-button
                  v-if="canGenerate"
                  size="small"
                  type="primary"
                  :loading="submitting"
                  :disabled="!selectedTemplateId || currentEvent.status === 'PUSHED' || currentEvent.status === 'HANDLING' || currentEvent.status === 'CLOSED'"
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
              :title="`已排除 ${matches.excluded} 个模板（适用级别不含事件级别）`"
            />

            <el-table
              v-if="matches"
              :data="matches.candidates"
              size="small"
              row-key="template.templateId"
              empty-text="暂无匹配的已发布模板，请先发布预案模板"
            >
              <el-table-column width="60" align="center" label="选择">
                <template #default="{ row }">
                  <el-radio
                    v-model="selectedTemplateId"
                    :value="row.template.templateId"
                    :aria-label="row.template.templateName"
                  >
                    <span />
                  </el-radio>
                </template>
              </el-table-column>
              <el-table-column label="模板" min-width="230">
                <template #default="{ row }">
                  <div>{{ row.template.templateName }}</div>
                  <span class="muted">{{ row.template.templateCode || '—' }}｜{{ row.template.version }}</span>
                </template>
              </el-table-column>
              <el-table-column label="事件类别" width="110">
                <template #default="{ row }">{{ row.template.eventType }}</template>
              </el-table-column>
              <el-table-column label="适用级别" width="140">
                <template #default="{ row }">{{ row.template.levels || '—' }}</template>
              </el-table-column>
              <el-table-column label="影响程度" width="130">
                <template #default="{ row }">{{ row.template.impacts || '—' }}</template>
              </el-table-column>
              <el-table-column label="匹配分值" width="100" align="right">
                <template #default="{ row }">{{ row.score }}</template>
              </el-table-column>
            </el-table>

            <p v-if="matches?.plans?.length" class="muted">
              同时匹配到 {{ matches.plans.length }} 份已发布预案，生成方案时若所选模板已有发布预案将优先使用预案内容。
            </p>

            <div v-if="selectedCandidate" class="candidate-detail">
              <div class="sub-head">
                自动关联人员
                <el-tag
                  v-if="selectedCandidate.staffGap > 0"
                  type="warning"
                  size="small"
                  >人员缺口 {{ selectedCandidate.staffGap }} 人</el-tag
                >
                <el-tag v-else type="success" size="small">人员可满足</el-tag>
              </div>
              <el-table :data="selectedCandidate.staff" size="small" empty-text="未匹配到在岗人员">
                <el-table-column prop="name" label="姓名" width="100" />
                <el-table-column prop="role" label="角色" width="130" />
                <el-table-column prop="post" label="岗位" width="130" />
                <el-table-column prop="team" label="队伍" min-width="160" />
                <el-table-column prop="phone" label="联系方式（掩码）" width="150" />
              </el-table>

              <div class="sub-head">联动物资</div>
              <el-table :data="selectedCandidate.resources" size="small" empty-text="模板未配置联动物资">
                <el-table-column prop="name" label="物资" min-width="170" />
                <el-table-column prop="qty" label="需求" width="90" align="right" />
                <el-table-column prop="unit" label="单位" width="80" />
                <el-table-column prop="stock" label="库存" width="90" align="right" />
                <el-table-column prop="gap" label="缺口" width="90" align="right" />
                <el-table-column label="状态" width="100" align="center">
                  <template #default="{ row }">
                    <el-tag :type="row.status === '可满足' ? 'success' : 'warning'" size="small">{{
                      row.status
                    }}</el-tag>
                  </template>
                </el-table-column>
              </el-table>

              <div class="sub-head">流程节点预览</div>
              <el-table :data="selectedCandidate.nodes" size="small" empty-text="模板未配置流程节点">
                <el-table-column prop="no" label="#" width="50" align="center" />
                <el-table-column prop="name" label="节点" min-width="180" />
                <el-table-column prop="duration" label="时限" width="120" />
                <el-table-column prop="owner" label="责任岗位" width="150" />
                <el-table-column prop="output" label="输出物" width="130" />
                <el-table-column prop="standard" label="标准" min-width="200" show-overflow-tooltip />
              </el-table>

              <div class="sub-head">任务预览</div>
              <el-table :data="selectedCandidate.tasks" size="small" empty-text="模板未配置任务">
                <el-table-column prop="no" label="#" width="50" align="center" />
                <el-table-column prop="task" label="任务" min-width="180" />
                <el-table-column prop="owner" label="责任单位" width="150" />
                <el-table-column prop="due" label="时限" width="120" />
                <el-table-column prop="standard" label="标准" min-width="200" show-overflow-tooltip />
              </el-table>
            </div>
          </div>

          <!-- 处置方案 -->
          <div v-if="disposal" class="section">
            <div class="section-head">
              <span>处置方案</span>
              <div class="section-actions">
                <el-button
                  v-if="canStockRequest && disposalResources.length"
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
            <el-descriptions :column="4" border size="small">
              <el-descriptions-item label="处置单号">{{ disposal.disposalNo }}</el-descriptions-item>
              <el-descriptions-item label="状态">{{ disposalStatusLabel(disposal.status) }}</el-descriptions-item>
              <el-descriptions-item label="预案版本">{{ disposal.planVersion || '—' }}</el-descriptions-item>
              <el-descriptions-item label="编制人">{{ disposal.createdByName || '—' }}</el-descriptions-item>
            </el-descriptions>

            <div class="sub-head">流程节点</div>
            <el-table :data="disposalNodes" size="small" empty-text="暂无节点">
              <el-table-column prop="no" label="#" width="50" align="center" />
              <el-table-column prop="name" label="节点" min-width="180" />
              <el-table-column prop="duration" label="时限" width="120" />
              <el-table-column prop="owner" label="责任岗位" width="150" />
              <el-table-column prop="output" label="输出物" width="130" />
              <el-table-column prop="standard" label="标准" min-width="200" show-overflow-tooltip />
            </el-table>

            <div class="sub-head">任务</div>
            <el-table :data="disposalTasks" size="small" empty-text="暂无任务">
              <el-table-column prop="no" label="#" width="50" align="center" />
              <el-table-column prop="task" label="任务" min-width="180" />
              <el-table-column prop="owner" label="责任单位" width="150" />
              <el-table-column prop="due" label="时限" width="120" />
              <el-table-column prop="standard" label="标准" min-width="200" show-overflow-tooltip />
            </el-table>

            <div class="sub-head">人员</div>
            <el-table :data="disposalStaff" size="small" empty-text="暂无关联人员">
              <el-table-column prop="name" label="姓名" width="100" />
              <el-table-column prop="role" label="角色" width="130" />
              <el-table-column prop="post" label="岗位" width="130" />
              <el-table-column prop="team" label="队伍" min-width="160" />
              <el-table-column prop="phone" label="联系方式（掩码）" width="150" />
            </el-table>

            <div class="sub-head">物资</div>
            <el-table :data="disposalResources" size="small" empty-text="暂无联动物资">
              <el-table-column prop="name" label="物资" min-width="170" />
              <el-table-column prop="qty" label="需求" width="90" align="right" />
              <el-table-column prop="unit" label="单位" width="80" />
              <el-table-column prop="stock" label="库存" width="90" align="right" />
              <el-table-column prop="gap" label="缺口" width="90" align="right" />
              <el-table-column label="状态" width="100" align="center">
                <template #default="{ row }">
                  <el-tag :type="row.status === '可满足' ? 'success' : 'warning'" size="small">{{
                    row.status
                  }}</el-tag>
                </template>
              </el-table-column>
            </el-table>

            <div class="sub-head">人工调整记录</div>
            <el-table :data="disposalAdjustments" size="small" empty-text="暂无调整记录">
              <el-table-column prop="time" label="时间" width="100" />
              <el-table-column prop="user" label="操作人" width="110" />
              <el-table-column prop="content" label="调整说明" min-width="260" />
            </el-table>

            <div v-if="canGenerate && disposal.status === 'DRAFT'" class="adjust-box">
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
          </div>

          <!-- 推送与闭环 -->
          <div v-if="disposal" class="section">
            <div class="section-head">
              <span>推送与闭环</span>
              <div class="section-actions">
                <el-button
                  v-if="canPush && disposal.status === 'DRAFT'"
                  size="small"
                  type="primary"
                  :loading="submitting"
                  @click="doPush"
                  >推送协同调度</el-button
                >
                <el-button
                  v-if="canClose && currentEvent.status === 'PUSHED'"
                  size="small"
                  type="primary"
                  :loading="submitting"
                  @click="doStart"
                  >开始处置</el-button
                >
                <el-button
                  v-if="canClose && (currentEvent.status === 'PUSHED' || currentEvent.status === 'HANDLING')"
                  size="small"
                  type="warning"
                  :loading="submitting"
                  @click="doClose"
                  >事件闭环</el-button
                >
              </div>
            </div>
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
              <el-descriptions-item label="接入模式">{{ pushChannel?.mode || '—' }}</el-descriptions-item>
              <el-descriptions-item label="通道说明">{{
                pushChannel?.note || pushChannel?.lastMessage || '—'
              }}</el-descriptions-item>
            </el-descriptions>
            <el-descriptions v-if="disposal.receipt" :column="3" border size="small">
              <el-descriptions-item label="推送目标">{{ disposal.pushTarget || '—' }}</el-descriptions-item>
              <el-descriptions-item label="推送时间">{{ disposal.pushedAt || '—' }}</el-descriptions-item>
              <el-descriptions-item label="任务 / 节点">
                {{ disposal.pushTasks ?? 0 }} / {{ disposal.pushNodes ?? 0 }}
              </el-descriptions-item>
              <el-descriptions-item label="回执" :span="3">{{ disposal.receipt }}</el-descriptions-item>
            </el-descriptions>
            <p v-else class="muted">方案尚未推送，推送后由协同指挥调度接收并回传回执。</p>

            <el-table v-if="pushes.length" :data="pushes" size="small" class="push-table">
              <el-table-column prop="target" label="推送目标" min-width="150" />
              <el-table-column prop="tasks" label="任务" width="80" align="right" />
              <el-table-column prop="nodes" label="节点" width="80" align="right" />
              <el-table-column prop="operator" label="操作人" width="100" />
              <el-table-column prop="pushTime" label="推送时间" width="165" />
              <el-table-column prop="receipt" label="回执" min-width="220" show-overflow-tooltip />
            </el-table>
          </div>

          <!-- 处置结果 -->
          <div v-if="currentEvent" class="section">
            <div class="section-head">
              <span>处置结果</span>
              <div class="section-actions">
                <el-tag v-if="outcome?.confirmed === 1" type="success" size="small">已确认</el-tag>
                <el-button
                  v-if="canEditOutcome"
                  size="small"
                  type="primary"
                  plain
                  @click="openOutcome"
                  >{{ outcome ? '编辑处置结果' : '登记处置结果' }}</el-button
                >
                <el-button
                  v-if="canEditOutcome && outcome && outcome.confirmed !== 1"
                  size="small"
                  type="success"
                  :loading="outcomeSaving"
                  @click="confirmOutcome"
                  >确认处置结果</el-button
                >
              </div>
            </div>
            <el-descriptions v-if="outcome" :column="3" border size="small">
              <el-descriptions-item label="上报时间">{{ outcome.reportedAt || '—' }}</el-descriptions-item>
              <el-descriptions-item label="到场时间">{{ outcome.arrivedAt || '—' }}</el-descriptions-item>
              <el-descriptions-item label="恢复通行">{{ outcome.recoveredAt || '—' }}</el-descriptions-item>
              <el-descriptions-item label="处置结束">{{ outcome.closedAt || '—' }}</el-descriptions-item>
              <el-descriptions-item label="伤亡">
                死亡 {{ outcome.deathCount ?? 0 }} / 受伤 {{ outcome.injuryCount ?? 0 }}
              </el-descriptions-item>
              <el-descriptions-item label="直接损失">
                {{ outcome.directLoss ?? '—' }} 万元
              </el-descriptions-item>
              <el-descriptions-item label="初判原因" :span="2">
                {{ outcome.causeJudged || '—' }}
              </el-descriptions-item>
              <el-descriptions-item label="满意度">{{ outcome.satisfaction ?? '—' }}</el-descriptions-item>
              <el-descriptions-item label="处置摘要" :span="3">
                {{ outcome.disposalSummary || '—' }}
              </el-descriptions-item>
            </el-descriptions>
            <p v-else class="muted">
              事件闭环前必须登记处置结果（到场、恢复、结束时间与伤亡损失），登记后才能闭环并进入评估。
            </p>
          </div>

          <!-- 专家评价 -->
          <div class="section">
            <div class="section-head"><span>专家评价</span></div>
            <el-table :data="reviews" size="small" empty-text="暂无专家评价">
              <el-table-column prop="expertName" label="专家" width="100" />
              <el-table-column prop="expertField" label="领域" width="120" />
              <el-table-column label="评分" width="80" align="right">
                <template #default="{ row }">{{ row.score ?? '—' }}</template>
              </el-table-column>
              <el-table-column prop="reviewDate" label="日期" width="110" />
              <el-table-column prop="opinion" label="评价意见" min-width="260" show-overflow-tooltip />
            </el-table>
            <el-form v-if="canReview" label-position="top" class="review-form">
              <el-row :gutter="12">
                <el-col :span="6">
                  <el-form-item label="专家姓名">
                    <el-input v-model="reviewForm.expertName" maxlength="40" />
                  </el-form-item>
                </el-col>
                <el-col :span="6">
                  <el-form-item label="专业领域">
                    <el-input v-model="reviewForm.expertField" maxlength="40" />
                  </el-form-item>
                </el-col>
                <el-col :span="5">
                  <el-form-item label="评分">
                    <el-input-number v-model="reviewForm.score" :min="1" :max="100" style="width: 100%" />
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
          </div>

          <!-- 沉淀 -->
          <div v-if="currentEvent.status === 'CLOSED'" class="section">
            <div class="section-head"><span>沉淀复用</span></div>
            <div class="sink-actions">
              <el-button v-if="canCase" :loading="submitting" @click="sinkCase"
                >沉淀为历史案例</el-button
              >
              <el-button v-if="canTemplate" :loading="submitting" @click="sinkTemplate"
                >沉淀为预案模板</el-button
              >
              <span class="muted">已闭环事件可沉淀案例与模板，用于后续预案编制与回溯比对。</span>
            </div>
          </div>
        </template>
      </div>
    </div>

    <!-- 登记事件 -->
    <el-dialog v-model="registerVisible" title="登记事件" width="min(860px, 96vw)" top="8vh">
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
              <el-input v-model="registerForm.road" placeholder="如 G4 京港澳高速" />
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
              <el-input v-model="registerForm.region" placeholder="如 保定段" />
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
            <el-form-item label="事件描述">
              <el-input v-model="registerForm.description" type="textarea" :rows="3" maxlength="600" />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button @click="registerVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitRegister">登记</el-button>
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
              <el-select v-model="outcomeForm.monitoredDuring" placeholder="请选择" style="width: 100%">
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
          <el-col v-if="currentEvent?.status === 'CLOSED'" :span="24">
            <el-form-item label="修改说明（闭环后修改预判字段时必填）">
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
  </section>
</template>

<style scoped>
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
.kpi-strip {
  display: flex;
  align-items: center;
  gap: 28px;
  padding: 13px 18px;
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: #fff;
}
.kpi-item {
  display: flex;
  align-items: baseline;
  gap: 8px;
  color: var(--ink-4);
  font-size: 13px;
}
.kpi-item strong {
  color: var(--ink);
  font-family: var(--num-font);
  font-size: 21px;
}
.kpi-item strong.warning {
  color: var(--warning);
}
.kpi-note {
  margin-left: auto;
  color: var(--ink-4);
  font-size: 12px;
}
.workspace {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}
.event-panel {
  display: flex;
  width: 320px;
  flex: none;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: #fff;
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
  max-height: calc(100vh - 330px);
  min-height: 240px;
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
  flex-direction: column;
  gap: 14px;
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
.review-form {
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px dashed var(--line);
}
.form-actions {
  display: flex;
  justify-content: flex-end;
}
.sink-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.push-table {
  margin-top: 10px;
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
  }
  .event-list {
    max-height: 320px;
  }
}
</style>

<style>
.outcome-dialog .el-dialog__body {
  max-height: 62vh;
  overflow-y: auto;
}
</style>
