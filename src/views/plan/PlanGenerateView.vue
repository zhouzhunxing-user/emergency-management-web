<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Plus, Promotion } from '@element-plus/icons-vue'
import {
  getPlanEvent,
  getPlanEventStats,
  getPlanScopeSummary,
  listPlanEvents,
} from '@/api/plan'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppKpiStrip from '@/components/common/AppKpiStrip.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import { useAuthStore } from '@/stores/auth'
import { useDictOptions } from '@/composables/useDictOptions'
import PlanAttachmentDrawer from './PlanAttachmentDrawer.vue'
import { useVisualRegions } from '@/composables/useVisualRegions'
import { usePlanGenerateActions } from '@/composables/usePlanGenerateActions'
import { usePlanGenerateConfirm } from '@/composables/usePlanGenerateConfirm'
import { usePlanGenerateMatch } from '@/composables/usePlanGenerateMatch'
import { usePlanGenerateOutcome } from '@/composables/usePlanGenerateOutcome'
import { usePlanGeneratePermissions } from '@/composables/usePlanGeneratePermissions'
import type {
  PlanEvent,
  PlanEventDetail,
  PlanEventStats,
  PlanLinkOptions,
  PlanPush,
  PlanScopeSummary,
} from '@/types/plan'
import PlanGenerateAdjustDialog from './components/PlanGenerateAdjustDialog.vue'
import PlanGenerateDisposalSection from './components/PlanGenerateDisposalSection.vue'
import PlanGenerateEventDialog from './components/PlanGenerateEventDialog.vue'
import PlanGenerateEventInfo from './components/PlanGenerateEventInfo.vue'
import PlanGenerateEventList from './components/PlanGenerateEventList.vue'
import PlanGenerateLevelDialog from './components/PlanGenerateLevelDialog.vue'
import PlanGenerateMatchSection from './components/PlanGenerateMatchSection.vue'
import PlanGenerateOutcomeDialog from './components/PlanGenerateOutcomeDialog.vue'
import PlanGenerateOutcomeSection from './components/PlanGenerateOutcomeSection.vue'
import PlanGeneratePayloadDialog from './components/PlanGeneratePayloadDialog.vue'
import PlanGenerateSimulateDialog from './components/PlanGenerateSimulateDialog.vue'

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
const loading = ref(false)
const detailLoading = ref(false)
const submitting = ref(false)

const EVENT_TYPES = computed(() => (dictOptions.emg_event_type || []).map((item) => item.value))
const LEVELS = computed(() => (dictOptions.emg_event_level || []).map((item) => item.value))
const IMPACTS = computed(() => (dictOptions.emg_impact_degree || []).map((item) => item.value))
const SCOPES = computed(() => (dictOptions.emg_impact_scope || []).map((item) => item.value))
const DIRECTIONS = computed(() => (dictOptions.emg_road_direction || []).map((item) => item.value))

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

const {
  canCreateEvent,
  canSimulatePush,
  canEditEvent,
  canConfirm,
  canGenerate,
  canPush,
  canStartEvent,
  canCancelEvent,
  canClose,
  canEditOutcome,
  canEventUpload,
  canTraceView,
} = usePlanGeneratePermissions(scopeSummary)

const attachmentVisible = ref(false)

const filters = reactive({ status: '', category: '', keyword: '' })
const events = ref<PlanEvent[]>([])
const eventStats = ref<PlanEventStats>()
const currentEvent = ref<PlanEvent>()
const detail = ref<PlanEventDetail>()
const linkOptions = ref<PlanLinkOptions>({ materials: [], staff: [], teams: [] })
/** 处置方案页签：流程节点 / 执行任务 / 联动人员 / 保障物资 / 调整与推送记录 */
const disposalTab = ref('nodes')

const confirmForm = reactive({ level: '', impactDegree: '' })
const levelDialogVisible = ref(false)
const adjustNote = ref('')
const adjustDialogVisible = ref(false)

const registerVisible = ref(false)
const editingEvent = ref<PlanEvent>()

const simulateVisible = ref(false)
const payloadDialogVisible = ref(false)
const payloadRow = ref<PlanPush>()

const { matches, matchesLoading, selectedCandidateKey, selectedCandidate, loadMatches } =
  usePlanGenerateMatch(currentEvent)
const {
  outcome,
  outcomeDialog,
  outcomeSaving,
  loadOutcome,
  openOutcome,
  confirmOutcome,
  onOutcomeSaved,
} = usePlanGenerateOutcome({ currentEvent, loadDetail, loadEvents })
const { openLevelDialog, submitConfirm } = usePlanGenerateConfirm({
  currentEvent,
  confirmForm,
  submitting,
  levelDialogVisible,
  reloadAfterConfirm,
})

const pushChannel = computed(() => detail.value?.pushChannel)
const kpiItems = computed(() => [
  { label: '待生成方案', value: eventStats.value?.pending || 0, tone: 'warning' as const },
  { label: '已生成初稿', value: eventStats.value?.generated || 0 },
  { label: '已推送', value: eventStats.value?.pushed || 0, tone: 'primary' as const },
  { label: '已闭环', value: eventStats.value?.closed || 0, tone: 'success' as const },
])

const disposal = computed(() => detail.value?.disposal || undefined)
const pushes = computed(() => detail.value?.pushes || [])
const stockMoves = computed(() => detail.value?.stockMoves || [])

const {
  onEventSaved,
  onSimulated,
  doGenerate,
  openAdjustDialog,
  submitAdjustDialog,
  submitAdjust,
  doPush,
  doStart,
  doCancelEvent,
  doDeleteEvent,
  doClose,
} = usePlanGenerateActions({
  currentEvent,
  detail,
  matches,
  events,
  outcome,
  selectedCandidateKey,
  selectedCandidate,
  disposal,
  canEditOutcome,
  submitting,
  adjustNote,
  adjustDialogVisible,
  linkOptions,
  loadDetail,
  loadMatches,
  loadEvents,
  loadKpi,
  selectEvent,
})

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
      return 1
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
    outcomeDialog.value = false
    levelDialogVisible.value = false
    registerVisible.value = false
    simulateVisible.value = false
    payloadDialogVisible.value = false
    attachmentVisible.value = false
    editingEvent.value = undefined
    disposalTab.value = 'nodes'
    linkOptions.value = { materials: [], staff: [], teams: [] }
    void reloadAll()
  },
)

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
  disposalTab.value = 'nodes'
  await loadDetail(row.eventId!)
  if (['PENDING', 'GENERATED'].includes(row.status || '')) {
    await loadMatches()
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
  } catch {
    detail.value = undefined
  } finally {
    detailLoading.value = false
  }
}

// ------------------------------------------------------------------ 登记 / 编辑事件

function openRegister() {
  editingEvent.value = undefined
  registerVisible.value = true
}

function openEditEvent() {
  const event = currentEvent.value
  if (!event?.eventId) return
  editingEvent.value = event
  registerVisible.value = true
}

// ------------------------------------------------------------------ 模拟外部推送（开发/演示环境）

function openSimulate() {
  simulateVisible.value = true
}

// ------------------------------------------------------------------ 推送完整报文预览

function openPushPayload(row: PlanPush) {
  payloadRow.value = row
  payloadDialogVisible.value = true
}

// ------------------------------------------------------------------ 级别确认

async function reloadAfterConfirm(eventId: number) {
  await loadDetail(eventId)
  await loadMatches()
  await loadEvents()
  await loadKpi()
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
        <el-button v-if="canSimulatePush" :icon="Promotion" @click="openSimulate"
          >外部事件入站</el-button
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
      <PlanGenerateEventList
        v-model:status="filters.status"
        v-model:category="filters.category"
        v-model:keyword="filters.keyword"
        :events="events"
        :loading="loading"
        :current-event-id="currentEvent?.eventId"
        :event-types="EVENT_TYPES"
        :empty-description="emptyDescription"
        :show-switch-children="showSwitchChildren"
        @search="loadEvents"
        @reset="resetFilters"
        @refresh="reloadAll"
        @select="selectEvent"
        @switch-children="switchToChildren"
      />

      <!-- 事件详情 -->
      <div v-loading="detailLoading" class="detail-panel">
        <AppEmptyState v-if="!currentEvent" description="请选择左侧事件查看匹配与处置方案" />

        <template v-else>
          <PlanGenerateEventInfo
            v-model:level="confirmForm.level"
            v-model:impact="confirmForm.impactDegree"
            :event="currentEvent"
            :step-active="stepActive"
            :need-confirm="needConfirm"
            :submitting="submitting"
            :can-edit-event="canEditEvent"
            :can-confirm="canConfirm"
            :can-cancel-event="canCancelEvent"
            :show-trace-entry="showTraceEntry"
            :levels="LEVELS"
            :impacts="IMPACTS"
            @edit-event="openEditEvent"
            @open-level-dialog="openLevelDialog"
            @cancel-event="doCancelEvent"
            @delete-event="doDeleteEvent"
            @open-attachment="attachmentVisible = true"
            @trace="goTrace"
            @confirm="submitConfirm"
          />

          <PlanGenerateMatchSection
            v-if="showMatchArea"
            v-model:selected-key="selectedCandidateKey"
            :event="currentEvent"
            :matches="matches"
            :matches-loading="matchesLoading"
            :submitting="submitting"
            :can-start-event="canStartEvent"
            :can-generate="canGenerate"
            @rematch="loadMatches"
            @start="doStart"
            @generate="doGenerate"
          />

          <PlanGenerateDisposalSection
            v-if="disposal"
            v-model:tab="disposalTab"
            v-model:note="adjustNote"
            :event="currentEvent"
            :disposal="disposal"
            :pushes="pushes"
            :stock-moves="stockMoves"
            :push-channel="pushChannel"
            :can-generate="canGenerate"
            :can-push="canPush"
            :submitting="submitting"
            @edit="openAdjustDialog"
            @push="doPush"
            @save-adjust="submitAdjust"
            @view-payload="openPushPayload"
            @feedback-saved="currentEvent?.eventId && loadDetail(currentEvent.eventId)"
          />

          <PlanGenerateOutcomeSection
            v-if="showOutcomeSection"
            :event="currentEvent"
            :outcome="outcome"
            :can-edit-outcome="canEditOutcome"
            :can-close="canClose"
            :outcome-saving="outcomeSaving"
            :submitting="submitting"
            @open-outcome="openOutcome"
            @confirm-outcome="confirmOutcome"
            @close="doClose"
          />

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
    <PlanGenerateEventDialog
      v-model="registerVisible"
      :event="editingEvent"
      :event-types="EVENT_TYPES"
      :levels="LEVELS"
      :impacts="IMPACTS"
      :scopes="SCOPES"
      :directions="DIRECTIONS"
      :road-options="roadOptions"
      :region-options="regionOptions"
      :regions="visualRegions"
      @saved="onEventSaved"
    />

    <!-- 模拟外部推送（开发/演示环境） -->
    <PlanGenerateSimulateDialog
      v-model="simulateVisible"
      :event-types="EVENT_TYPES"
      :levels="LEVELS"
      :impacts="IMPACTS"
      :scopes="SCOPES"
      :road-options="roadOptions"
      @pushed="onSimulated"
    />

    <PlanGeneratePayloadDialog v-model="payloadDialogVisible" :payload="payloadRow" />

    <!-- 编辑草稿方案内容 -->
    <PlanGenerateAdjustDialog
      v-model="adjustDialogVisible"
      :disposal="disposal"
      :link-options="linkOptions"
      :rescue-posts="dictOptions.emg_rescue_post"
      :submitting="submitting"
      @save="submitAdjustDialog"
    />

    <PlanGenerateOutcomeDialog
      v-model="outcomeDialog"
      :event="currentEvent"
      :outcome="outcome"
      @saved="onOutcomeSaved"
    />

    <PlanGenerateLevelDialog
      v-model="levelDialogVisible"
      v-model:level="confirmForm.level"
      v-model:impact="confirmForm.impactDegree"
      :levels="LEVELS"
      :impacts="IMPACTS"
      :submitting="submitting"
      @confirm="submitConfirm"
    />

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
.plan-page {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.workspace {
  display: flex;
  flex: 1;
  min-height: 0;
  align-items: stretch;
  gap: var(--space-3);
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
.closed-trace-tip {
  flex: none;
}
@media (max-width: 1200px) {
  .workspace {
    flex-direction: column;
  }
}
</style>
