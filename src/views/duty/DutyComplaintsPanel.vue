<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Refresh, Search } from '@element-plus/icons-vue'
import AppPagination from '@/components/common/AppPagination.vue'
import DutyComplaintStatusBar from './components/DutyComplaintStatusBar.vue'
import {
  actOnComplaint,
  complaintActions,
  complaintStatuses,
  deleteComplaint,
  getComplaint,
  getComplaintCandidates,
  getComplaintSummary,
  listComplaints,
  registerDirectComplaint,
  simulateComplaintPush,
  type Complaint,
  type ComplaintAction,
  type ComplaintCandidate,
  type ComplaintDetail,
  type ComplaintDirectInput,
  type ComplaintSummary,
} from '@/api/dutyComplaint'
import { getVoiceIntegrationMode, type VoiceIntegrationMode } from '@/api/dutyVoice'
import {
  canOpenIntegrationImport,
  canResync,
  canSimulateComplaint,
  callbackLabel,
  callbackTagType,
  complaintIntegrationBadge,
  complaintSla,
  hasCallback,
  hasRevisit,
  revisitReady,
  satisfactionText,
  showRevisit as revisitVisible,
  sourceLabel,
} from './complaintUi'
import { formatDateTime } from '@/utils/format'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ focus?: string; complaintId?: number }>()
const router = useRouter()
const auth = useAuthStore()
const rows = ref<Complaint[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const status = ref('')
const slaFilter = ref<'' | 'SOON' | 'OVERDUE'>('')
const keywordInput = ref('')
const keyword = ref('')
const mine = ref(false)
const summary = ref<ComplaintSummary>({
  all: 0,
  pending: 0,
  processing: 0,
  soon: 0,
  overdue: 0,
  closed: 0,
})
const loading = ref(false)
let listRequest = 0
let detailRequest = 0
const drawer = ref(false)
const detailLoading = ref(false)
const detail = ref<ComplaintDetail>()
const action = ref<ComplaintAction>()
const assigneeId = ref<number>()
const note = ref('')
const candidates = ref<ComplaintCandidate[]>([])
const saving = ref(false)
const lookupCode = ref('')
const mode = ref<VoiceIntegrationMode>()
const simulateBusy = ref(false)
/** SLA 倒计时刷新锚点，每分钟推进一次即可 */
const slaNow = ref(Date.now())
let slaTimer: number | undefined
type StatKey = 'ALL' | 'PENDING' | 'PROCESSING' | 'SOON' | 'OVERDUE' | 'CLOSED'
const statFilter = ref<StatKey>('ALL')

/* --------------------------------------------------------- 模拟收单回执 */
const receipt = ref<Complaint>()
const receiptSeconds = ref(10)
let receiptTimer: number | undefined

/* ------------------------------------------------------------- 直接登记 */
const directVisible = ref(false)
const directSaving = ref(false)
const directCandidates = ref<ComplaintCandidate[]>([])
const directForm = reactive<ComplaintDirectInput & { focusFlag: boolean }>({
  callerName: '',
  contactNumber: '',
  title: '',
  content: '',
  callId: undefined,
  sourceOrderNo: '',
  assigneeId: undefined,
  focusFlag: false,
})

/* ------------------------------------------------------------- 满意度回访 */
const revisitScore = ref(0)
const revisitNote = ref('')
const revisitSaving = ref(false)

const canDispatch = computed(
  () => !auth.readOnly && auth.hasPermission('emg:duty:complaint:dispatch'),
)
const canRegister = computed(
  () =>
    !auth.readOnly &&
    (auth.hasPermission('emg:duty:comm:register') ||
      auth.hasPermission('emg:duty:complaint:dispatch')),
)
// /config 需要 config:view，页签与状态接口需要 integration:view，导入需要 integration:import
const canImport = computed(() => canOpenIntegrationImport(auth.readOnly, auth.hasPermission))
const badge = computed(() => complaintIntegrationBadge(mode.value))
const canSimulate = computed(() =>
  canSimulateComplaint(mode.value, canDispatch.value, auth.readOnly),
)
const canWork = computed(
  () =>
    !auth.readOnly &&
    auth.hasPermission('emg:duty:complaint:work') &&
    auth.userInfo?.user.userId === detail.value?.ticket.assigneeId,
)
const canDelete = computed(
  () => !auth.readOnly && auth.hasPermission('emg:duty:complaint:delete'),
)
function canDeleteComplaint(ticket: Complaint) {
  return canDelete.value && ['ACCEPTED', 'CANCELLED'].includes(ticket.status)
}
async function removeComplaint(ticket: Complaint) {
  if (saving.value) return
  try {
    await ElMessageBox.confirm(
      `确认删除客服工单「${ticket.title}」？删除后将无法恢复。`,
      '删除确认',
      { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  saving.value = true
  try {
    await deleteComplaint(ticket.complaintId, ticket.version)
    if (drawer.value && detail.value?.ticket.complaintId === ticket.complaintId) {
      drawer.value = false
      detail.value = undefined
    }
    if (rows.value.length === 1 && page.value > 1) {
      page.value -= 1
    }
    ElMessage.success('已删除客服工单')
    await load()
  } catch {
    /* 统一提示 */
  } finally {
    saving.value = false
  }
}

/** 单条工单 SLA 展示态 */
function slaOf(row: Complaint) {
  return complaintSla(row, slaNow.value)
}

/** 顶部统计条：直接消费服务端全量统计，与列表/分页同源 */
const statItems = computed(() => [
  { key: 'ALL' as StatKey, label: '全部', count: summary.value.all },
  { key: 'PENDING' as StatKey, label: '待受理', count: summary.value.pending },
  { key: 'PROCESSING' as StatKey, label: '办理中', count: summary.value.processing },
  { key: 'SOON' as StatKey, label: '即将超时', count: summary.value.soon },
  { key: 'OVERDUE' as StatKey, label: '已超时', count: summary.value.overdue },
  { key: 'CLOSED' as StatKey, label: '已办结', count: summary.value.closed },
])

const statusOptions = computed(() => ({
  PENDING: '待受理',
  PROCESSING: '办理中',
  ...complaintStatuses,
}))

function applyStat(key: StatKey) {
  statFilter.value = key
  slaFilter.value = ''
  if (key === 'ALL') {
    status.value = ''
  } else if (key === 'SOON' || key === 'OVERDUE') {
    status.value = ''
    slaFilter.value = key
  } else {
    status.value = key
  }
  page.value = 1
  void load()
}

function onStatusChange() {
  statFilter.value = 'ALL'
  slaFilter.value = ''
  search()
}

const availableActions = computed<ComplaintAction[]>(() => {
  const state = detail.value?.ticket.status
  const actions: ComplaintAction[] = []
  if (canDispatch.value && state && ['ACCEPTED', 'ASSIGNED', 'INVESTIGATING'].includes(state))
    actions.push('ASSIGN')
  if (canWork.value && state === 'ASSIGNED') actions.push('START')
  if (canWork.value && state === 'INVESTIGATING') actions.push('PROGRESS', 'RESOLVE')
  if (canDispatch.value && state === 'RESOLVED') actions.push('FEEDBACK', 'RETURN')
  if (
    canDispatch.value &&
    state &&
    ['ACCEPTED', 'ASSIGNED', 'INVESTIGATING', 'RESOLVED'].includes(state)
  )
    actions.push('CANCEL')
  return actions
})
const showRevisit = computed(() =>
  revisitVisible(detail.value?.ticket.status, canDispatch.value),
)
const showCallback = computed(() => {
  const ticket = detail.value?.ticket
  if (!ticket) return false
  // 历史已闭环但从未回写的工单也要能发起首次回写
  return hasCallback(ticket) || (canDispatch.value && ticket.status === 'CLOSED')
})
const canResyncNow = computed(() =>
  detail.value ? canResync(detail.value.ticket, canDispatch.value) : false,
)
const noteLabel = computed(() => {
  const state = detail.value?.ticket.status
  if (action.value === 'ASSIGN') return state === 'ACCEPTED' ? '分派说明（选填）' : '改派原因'
  if (action.value === 'START') return '备注（选填）'
  if (action.value === 'PROGRESS') return '调查进展'
  if (action.value === 'RESOLVE') return '内部处理结果'
  if (action.value === 'RETURN') return '退回重查原因'
  if (action.value === 'CANCEL') return '作废原因'
  return '对投诉人的反馈'
})

async function load() {
  const id = ++listRequest
  loading.value = true
  try {
    const [result, stats] = await Promise.all([
      listComplaints(
        page.value,
        pageSize,
        status.value || '',
        keyword.value,
        mine.value,
        slaFilter.value || undefined,
      ),
      getComplaintSummary({ keyword: keyword.value, mine: mine.value }),
    ])
    if (id !== listRequest) return
    rows.value = result.records
    total.value = result.total
    summary.value = stats
  } catch {
    if (id !== listRequest) return
    rows.value = []
    total.value = 0
  } finally {
    if (id === listRequest) loading.value = false
  }
}
function search() {
  keyword.value = keywordInput.value.trim()
  page.value = 1
  void load()
}

function resetFilters() {
  status.value = ''
  slaFilter.value = ''
  keywordInput.value = ''
  keyword.value = ''
  statFilter.value = 'ALL'
  page.value = 1
  void load()
}

async function loadMode() {
  try {
    mode.value = await getVoiceIntegrationMode()
  } catch {
    mode.value = undefined
  }
}

async function loadDetail(id: number) {
  const token = ++detailRequest
  detailLoading.value = true
  try {
    const data = await getComplaint(id)
    if (token === detailRequest && drawer.value) {
      detail.value = data
      revisitScore.value = data.ticket.satisfactionScore ?? 0
      revisitNote.value = data.ticket.satisfactionNote ?? ''
    }
  } catch {
    if (token === detailRequest) detail.value = undefined
  } finally {
    if (token === detailRequest) detailLoading.value = false
  }
}
function resetAction() {
  action.value = undefined
  note.value = ''
  assigneeId.value = undefined
  candidates.value = []
}
function open(row: Complaint) {
  lookupCode.value = ''
  detail.value = undefined
  resetAction()
  revisitScore.value = 0
  revisitNote.value = ''
  drawer.value = true
  void loadDetail(row.complaintId)
}

/** 按工单ID直接打开详情抽屉（通知/路由 query 跳转） */
function openById(id: number) {
  lookupCode.value = ''
  detail.value = undefined
  resetAction()
  revisitScore.value = 0
  revisitNote.value = ''
  drawer.value = true
  void loadDetail(id)
}
async function selectAction(next: ComplaintAction) {
  resetAction()
  action.value = next
  if (next !== 'ASSIGN') return
  const token = detailRequest
  try {
    const data = await getComplaintCandidates()
    if (token === detailRequest && action.value === 'ASSIGN') candidates.value = data
  } catch {
    /* API 提示 */
  }
}
async function issueLookup() {
  const ticket = detail.value?.ticket
  if (!ticket || saving.value) return
  const scope = auth.scopeVersion
  try {
    await ElMessageBox.confirm(
      '新查询码生成后，任何之前发给投诉人的旧码立即失效。确定继续？',
      '签发查询码',
      {
        confirmButtonText: '签发',
        cancelButtonText: '取消',
        type: 'warning',
      },
    )
  } catch {
    return
  }
  if (auth.scopeVersion !== scope || detail.value?.ticket !== ticket || saving.value) return
  await submit('ISSUE_LOOKUP')
}
async function submit(next = action.value) {
  const ticket = detail.value?.ticket
  if (!ticket || !next || saving.value) return
  const text = note.value.trim()
  if (next === 'ASSIGN' && !assigneeId.value) return ElMessage.warning('请选择承办人')
  if (
    (['PROGRESS', 'RESOLVE', 'FEEDBACK', 'RETURN', 'CANCEL'].includes(next) ||
      (next === 'ASSIGN' && ticket.status !== 'ACCEPTED')) &&
    !text
  ) {
    return ElMessage.warning(`请填写${noteLabel.value}`)
  }
  const scope = auth.scopeVersion
  if (next === 'CANCEL' || next === 'FEEDBACK') {
    try {
      await ElMessageBox.confirm(
        next === 'CANCEL'
          ? '作废后工单将不再进入办理且不可恢复，确认作废？'
          : '确认已完成对外反馈并办结该工单？',
        next === 'CANCEL' ? '作废确认' : '办结确认',
        { type: 'warning' },
      )
    } catch {
      return
    }
  }
  if (scope !== auth.scopeVersion || saving.value) return
  saving.value = true
  try {
    const response = await actOnComplaint(ticket.complaintId, next, ticket.version, {
      assigneeId: next === 'ASSIGN' ? assigneeId.value : undefined,
      note: ['ISSUE_LOOKUP', 'FEEDBACK'].includes(next) ? undefined : text || undefined,
      publicFeedback: next === 'FEEDBACK' ? text : undefined,
    })
    if (scope !== auth.scopeVersion || !drawer.value) return
    if (response.lookupCode) lookupCode.value = response.lookupCode
    resetAction()
    ElMessage.success('已保存处理流水')
    await Promise.all([loadDetail(ticket.complaintId), load()])
  } catch {
    /* API 提示；保留未提交内容 */
  } finally {
    saving.value = false
  }
}

/** 满意度回访：仅已反馈工单可填，1~5 星与回访意见必填 */
async function submitRevisit() {
  const ticket = detail.value?.ticket
  if (!ticket || revisitSaving.value || saving.value || !showRevisit.value) return
  if (!revisitReady(revisitScore.value, revisitNote.value)) {
    return ElMessage.warning(
      revisitScore.value >= 1 && revisitScore.value <= 5
        ? '请填写回访意见'
        : '请选择 1~5 星满意度',
    )
  }
  const scope = auth.scopeVersion
  revisitSaving.value = true
  try {
    await actOnComplaint(ticket.complaintId, 'REVISIT', ticket.version, {
      satisfactionScore: revisitScore.value,
      satisfactionNote: revisitNote.value.trim(),
    })
    if (scope !== auth.scopeVersion || !drawer.value) return
    ElMessage.success('回访结果已记录')
    await Promise.all([loadDetail(ticket.complaintId), load()])
  } catch {
    /* API 提示 */
  } finally {
    revisitSaving.value = false
  }
}

/** 重试回写外部客服系统：结果如实落库，模拟模式标注为已模拟回写 */
async function resyncCallback() {
  const ticket = detail.value?.ticket
  // 与回访共享忙碌态：同一 version 并发提交会触发乐观锁冲突
  if (!ticket || saving.value || revisitSaving.value) return
  if (!canResync(ticket, canDispatch.value)) return
  const scope = auth.scopeVersion
  saving.value = true
  try {
    await actOnComplaint(ticket.complaintId, 'RESYNC_CALLBACK', ticket.version, {})
    if (scope !== auth.scopeVersion || !drawer.value) return
    ElMessage.success('已重新发起回写')
    await Promise.all([loadDetail(ticket.complaintId), load()])
  } catch {
    /* API 提示 */
  } finally {
    saving.value = false
  }
}

/* ------------------------------------------------------- 登记投诉工单 */
/**
 * 打开投诉登记弹窗。
 *
 * @param prefill 从通信受理一键转投诉时带入的来电信息与 callId
 */
async function openDirect(prefill?: Partial<ComplaintDirectInput> & { focusFlag?: boolean }) {
  if (!canRegister.value) return
  Object.assign(directForm, {
    callerName: '',
    contactNumber: '',
    title: '',
    content: '',
    callId: undefined,
    sourceOrderNo: '',
    assigneeId: undefined,
    focusFlag: false,
    ...(prefill || {}),
  })
  directVisible.value = true
  directCandidates.value = []
  if (!canDispatch.value) return
  try {
    directCandidates.value = await getComplaintCandidates()
  } catch {
    directCandidates.value = []
  }
}

async function saveDirect() {
  if (!canRegister.value || directSaving.value) return
  if (!directForm.callerName.trim()) return ElMessage.warning('请填写投诉人')
  if (!directForm.title.trim()) return ElMessage.warning('请填写投诉事项')
  if (!directForm.content.trim()) return ElMessage.warning('请填写详情说明')
  const scope = auth.scopeVersion
  directSaving.value = true
  try {
    const detailResult = await registerDirectComplaint({
      callerName: directForm.callerName.trim(),
      contactNumber: directForm.contactNumber?.trim() || undefined,
      title: directForm.title.trim(),
      content: directForm.content.trim(),
      callId: directForm.callId,
      sourceOrderNo: directForm.sourceOrderNo?.trim() || undefined,
      assigneeId: canDispatch.value ? directForm.assigneeId : undefined,
      focusFlag: directForm.focusFlag,
    })
    if (scope !== auth.scopeVersion) return
    ElMessage.success('投诉工单已登记，并同步生成信息记录')
    directVisible.value = false
    await load()
    if (detailResult?.ticket) open(detailResult.ticket)
  } catch {
    /* API 提示 */
  } finally {
    directSaving.value = false
  }
}

/** 模拟接收客服工单：仅模拟模式可用，落库来源如实标注为模拟 */
async function simulatePush() {
  if (!canSimulate.value || simulateBusy.value) return
  simulateBusy.value = true
  try {
    const result = await simulateComplaintPush()
    ElMessage.success('已模拟接收客服工单，未真正对接客服系统')
    await load()
    if (result?.ticket) showReceipt(result.ticket)
  } catch {
    /* API 提示 */
  } finally {
    simulateBusy.value = false
  }
}

/** 轻量收单回执：10 秒倒计时，期间可直接受理查看 */
function showReceipt(ticket: Complaint) {
  clearReceiptTimer()
  receipt.value = ticket
  receiptSeconds.value = 10
  receiptTimer = window.setInterval(() => {
    receiptSeconds.value -= 1
    if (receiptSeconds.value <= 0) clearReceipt()
  }, 1000)
}

function clearReceiptTimer() {
  if (receiptTimer) window.clearInterval(receiptTimer)
  receiptTimer = undefined
}

function clearReceipt() {
  clearReceiptTimer()
  receipt.value = undefined
  receiptSeconds.value = 10
}

/** 回执「立即受理查看」：关闭回执并直接打开详情抽屉 */
function openReceipt() {
  const ticket = receipt.value
  if (!ticket) return
  clearReceipt()
  open(ticket)
}

function openIntegrationImport() {
  void router.push('/config?tab=integration')
}

function openRecord(id: number) {
  void router.push({ path: '/duty/records', query: { recordId: String(id) } })
}
function syncFocus() {
  if (props.focus) keywordInput.value = props.focus
  search()
}
watch(() => props.focus, syncFocus)
watch(
  () => props.complaintId,
  (id) => {
    if (id && Number.isSafeInteger(id) && id > 0) {
      openById(id)
    }
  },
  { immediate: true },
)
watch(
  () => auth.scopeVersion,
  () => {
    drawer.value = false
    detail.value = undefined
    lookupCode.value = ''
    directVisible.value = false
    statFilter.value = 'ALL'
    slaFilter.value = ''
    summary.value = { all: 0, pending: 0, processing: 0, soon: 0, overdue: 0, closed: 0 }
    clearReceipt()
    ++detailRequest
    resetAction()
    rows.value = []
    total.value = 0
    search()
    void loadMode()
  },
)
onMounted(() => {
  syncFocus()
  void loadMode()
  slaTimer = window.setInterval(() => {
    slaNow.value = Date.now()
  }, 60_000)
})
onBeforeUnmount(() => {
  if (slaTimer) window.clearInterval(slaTimer)
  slaTimer = undefined
  clearReceiptTimer()
})

// 供外部（含单测）按工单打开详情抽屉、或从通信受理带入来电信息直接转投诉
defineExpose({ open, openDirect, openById })
</script>

<template>
  <section class="complaints-panel">
    <DutyComplaintStatusBar
      :badge="badge"
      :can-simulate="canSimulate"
      :can-import="canImport"
      :loading="simulateBusy"
      :read-only="auth.readOnly"
      @simulate="simulatePush"
      @import="openIntegrationImport"
    />
    <div class="complaint-intro">
      <div class="intro-main">
        <strong>客服工单</strong>
        <p>外部客服工单接收（模拟/导入/直接登记）、SLA 监控与调查反馈统一在此办理，原始受理内容可追溯至信息台账。</p>
      </div>
      <RouterLink to="/complaints/progress" target="_blank" rel="noopener"
        >投诉人进度查询 ↗</RouterLink
      >
    </div>
    <div class="stat-strip" role="group" aria-label="客服工单状态统计">
      <button
        v-for="item in statItems"
        :key="item.key"
        type="button"
        class="stat-chip"
        :class="[`stat-${item.key.toLowerCase()}`, { active: statFilter === item.key }]"
        @click="applyStat(item.key)"
      >
        <span>{{ item.label }}</span>
        <strong>{{ item.count }}</strong>
      </button>
    </div>
    <div class="filters">
      <el-button v-if="canRegister" type="primary" :icon="Plus" @click="openDirect"
        >登记投诉工单</el-button
      >
      <el-select
        v-model="status"
        aria-label="工单状态"
        clearable
        placeholder="全部状态"
        style="width: 132px"
        @change="onStatusChange"
      >
        <el-option
          v-for="(label, value) in statusOptions"
          :key="value"
          :label="label"
          :value="value"
        />
      </el-select>
      <el-input
        v-model="keywordInput"
        aria-label="工单关键词"
        placeholder="工单号 / 原工单号 / 事项"
        clearable
        maxlength="100"
        style="width: 215px"
        @keyup.enter="search"
        @clear="search"
      />
      <el-checkbox v-model="mine" @change="search">仅看我承办</el-checkbox>
      <el-button type="primary" plain :icon="Search" @click="search">查询</el-button>
      <el-button @click="resetFilters">重置</el-button>
      <el-button :icon="Refresh" circle title="刷新" @click="load" />
    </div>
    <div class="complaint-table">
      <el-table
        v-loading="loading"
        :data="rows"
        row-key="complaintId"
        height="100%"
        stripe
        empty-text="没有符合条件的投诉工单"
      >
        <el-table-column label="投诉事项" min-width="200" show-overflow-tooltip>
          <template #default="{ row }"
            ><strong>{{ row.title }}</strong>
            <div class="subtle">{{ row.complaintNo }}</div></template
          >
        </el-table-column>
        <el-table-column v-if="auth.includeChildren" label="所属机构" min-width="130">
          <template #default="{ row }">{{
            auth.userInfo?.orgOptions.find((org) => org.orgId === row.orgId)?.orgName ?? '—'
          }}</template>
        </el-table-column>
        <el-table-column label="受理时间" width="148"
          ><template #default="{ row }">{{
            formatDateTime(row.complaintTime)
          }}</template></el-table-column
        >
        <el-table-column label="SLA" width="112">
          <template #default="{ row }">
            <el-tag size="small" effect="light" :type="slaOf(row).tone">{{
              slaOf(row).label
            }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="来源" width="112">
          <template #default="{ row }">
            <span>{{ sourceLabel(row) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="当前进度" width="100">
          <template #default="{ row }"
            ><el-tag
              effect="light"
              :type="
                row.status === 'CLOSED'
                  ? 'success'
                  : row.status === 'ACCEPTED' || row.status === 'RESOLVED'
                    ? 'warning'
                    : 'info'
              "
              >{{ complaintStatuses[row.status as keyof typeof complaintStatuses] }}</el-tag
            ></template
          >
        </el-table-column>
        <el-table-column label="客服回写" width="118">
          <template #default="{ row }">
            <el-tag
              v-if="row.callbackStatus && row.callbackStatus !== 'NONE'"
              size="small"
              effect="light"
              :type="callbackTagType(row)"
              >{{ callbackLabel(row) }}</el-tag
            >
            <span v-else class="subtle">—</span>
          </template>
        </el-table-column>
        <el-table-column label="满意度" width="96">
          <template #default="{ row }">
            <span v-if="row.satisfactionScore" class="satisfaction">{{ satisfactionText(row) }}</span>
            <span v-else class="subtle">{{ satisfactionText(row) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="承办人" width="104"
          ><template #default="{ row }">{{ row.assigneeName || '—' }}</template></el-table-column
        >
        <el-table-column label="操作" width="190" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="open(row)">查看</el-button>
            <el-button
              v-if="row.recordId && auth.hasPermission('emg:duty:record:list')"
              link
              type="primary"
              @click="openRecord(row.recordId)"
              >查看记录</el-button
            >
            <el-button
              v-if="canDeleteComplaint(row)"
              link
              type="danger"
              @click="removeComplaint(row)"
              >删除</el-button
            >
          </template>
        </el-table-column>
      </el-table>
    </div>
    <div class="pagination">
      <AppPagination
        v-model:page="page"
        :page-size="pageSize"
        :total="total"
        layout="total, prev, pager, next"
        @change="load"
      />
    </div>

    <transition name="receipt-slide">
      <div v-if="receipt" class="receipt-card" role="status" aria-live="polite">
        <div class="receipt-head">
          <span class="receipt-dot"></span>
          <strong>收到新的客服工单</strong>
          <span class="receipt-count">{{ receiptSeconds }}s</span>
        </div>
        <div class="receipt-no">{{ receipt.complaintNo }}</div>
        <p class="receipt-title">{{ receipt.title }}</p>
        <div class="receipt-actions">
          <el-button size="small" text @click="clearReceipt">稍后处理</el-button>
          <el-button size="small" type="primary" @click="openReceipt">立即受理查看</el-button>
        </div>
      </div>
    </transition>

    <el-dialog
      v-model="directVisible"
      title="登记投诉工单"
      width="min(600px, 94vw)"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <el-form label-position="top">
        <div class="form-grid">
          <el-form-item label="投诉人" required>
            <el-input v-model="directForm.callerName" maxlength="50" />
          </el-form-item>
          <el-form-item label="联系电话">
            <el-input v-model="directForm.contactNumber" maxlength="50" />
          </el-form-item>
        </div>
        <el-form-item label="投诉事项" required>
          <el-input v-model="directForm.title" maxlength="120" show-word-limit />
        </el-form-item>
        <el-form-item label="详情说明" required>
          <el-input
            v-model="directForm.content"
            type="textarea"
            :rows="4"
            maxlength="1000"
            show-word-limit
            placeholder="记录投诉人反映的完整情况，保存后展示在工单详情与信息台账中"
          />
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="原客服工单号">
            <el-input v-model="directForm.sourceOrderNo" maxlength="100" placeholder="选填" />
          </el-form-item>
          <el-form-item v-if="canDispatch" label="直接分派承办人">
            <el-select
              v-model="directForm.assigneeId"
              clearable
              filterable
              placeholder="选填，登记后可直接分派"
              style="width: 100%"
            >
              <el-option
                v-for="user in directCandidates"
                :key="user.userId"
                :label="user.nickName"
                :value="user.userId"
              />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item label="重点关注">
          <el-switch v-model="directForm.focusFlag" />
        </el-form-item>
      </el-form>
      <p class="subtle">
        保存后同时生成来电、信息记录与投诉工单；直接登记的来源统一记为「手工登记」，原客服工单号仅用于关联查询。
      </p>
      <template #footer>
        <el-button @click="directVisible = false">取消</el-button>
        <el-button type="primary" :loading="directSaving" @click="saveDirect"
          >登记并生成工单</el-button
        >
      </template>
    </el-dialog>

    <el-drawer
      v-model="drawer"
      title="投诉工单详情"
      size="var(--drawer-md)"
      :close-on-click-modal="false"
      :before-close="
        (done: () => void) => {
          if (!saving && !revisitSaving) done()
        }
      "
      destroy-on-close
      @closed="lookupCode = ''"
    >
      <div v-loading="detailLoading" class="detail">
        <template v-if="detail">
          <div class="ticket-heading">
            <div>
              <span class="subtle">{{ detail.ticket.complaintNo }}</span>
              <h3>{{ detail.ticket.title }}</h3>
            </div>
            <el-tag effect="light">{{ complaintStatuses[detail.ticket.status] }}</el-tag>
          </div>
          <el-descriptions :column="2" size="small" border>
            <el-descriptions-item label="投诉时间">{{
              formatDateTime(detail.ticket.complaintTime)
            }}</el-descriptions-item>
            <el-descriptions-item label="来源">{{ sourceLabel(detail.ticket) }}</el-descriptions-item>
            <el-descriptions-item label="投诉人 / 联系方式"
              >{{ detail.callerName || '—' }} /
              {{ detail.contactNumber || '—' }}</el-descriptions-item
            >
            <el-descriptions-item label="受理 / 承办"
              >{{ detail.receiverName || '—' }} /
              {{ detail.ticket.assigneeName || '待分派' }}</el-descriptions-item
            >
            <el-descriptions-item v-if="detail.ticket.sourceOrderNo" label="原客服工单号">{{
              detail.ticket.sourceOrderNo
            }}</el-descriptions-item>
            <el-descriptions-item label="投诉内容"
              ><span class="long-text">{{ detail.summary }}</span></el-descriptions-item
            >
            <el-descriptions-item v-if="detail.ticket.resolution" label="内部结果"
              ><span class="long-text">{{ detail.ticket.resolution }}</span></el-descriptions-item
            >
            <el-descriptions-item v-if="detail.ticket.publicFeedback" label="对外反馈"
              ><span class="long-text">{{
                detail.ticket.publicFeedback
              }}</span></el-descriptions-item
            >
          </el-descriptions>

          <div v-if="showCallback" class="callback-box">
            <div class="callback-head">
              <strong>外部客服回写</strong>
              <el-tag
                size="small"
                effect="light"
                :type="callbackTagType(detail.ticket)"
                >{{ callbackLabel(detail.ticket) }}</el-tag
              >
              <span class="subtle">{{ formatDateTime(detail.ticket.callbackTime, 'second') }}</span>
              <el-button
                v-if="canResyncNow"
                class="callback-retry"
                link
                type="primary"
                :loading="saving"
                @click="resyncCallback"
                >重试回写</el-button
              >
            </div>
            <p v-if="detail.ticket.callbackRemark" class="subtle long-text">
              {{ detail.ticket.callbackRemark }}
            </p>
            <p v-else class="subtle">
              {{
                detail.ticket.status === 'CLOSED'
                  ? '该工单尚未回写客服系统，可点击「重试回写」发起首次回写。'
                  : '暂无回写说明。'
              }}
            </p>
          </div>

          <div v-if="lookupCode" class="lookup-box">
            <strong>请复制查询码并告知投诉人</strong
            ><el-input :model-value="lookupCode" readonly aria-label="本次查询码" />
            <small
              >关闭详情后不再显示。对外查询只展示进度和已确认的对外反馈，不展示联系方式和内部处理记录。</small
            >
          </div>
          <el-form v-if="action" class="work-form" label-position="top" @submit.prevent="submit()">
            <el-form-item v-if="action === 'ASSIGN'" label="承办人" required>
              <el-select
                v-model="assigneeId"
                filterable
                placeholder="选择本级承办人"
                style="width: 100%"
              >
                <el-option
                  v-for="user in candidates.filter(
                    (item) => item.userId !== detail?.ticket.assigneeId,
                  )"
                  :key="user.userId"
                  :label="user.nickName"
                  :value="user.userId"
                />
              </el-select>
            </el-form-item>
            <el-form-item :label="noteLabel">
              <el-input
                v-model="note"
                type="textarea"
                :rows="3"
                :maxlength="action === 'FEEDBACK' ? 500 : 1000"
                show-word-limit
              />
            </el-form-item>
            <p v-if="action === 'FEEDBACK'" class="subtle">
              请先向投诉人反馈；提交即记为已反馈，并将这段文字显示在查询页，不会自动发送短信。请勿填写个人信息。
            </p>
            <div class="ticket-actions">
              <el-button type="primary" native-type="submit" :loading="saving"
                >确认{{ complaintActions[action] }}</el-button
              ><el-button :disabled="saving" @click="resetAction">取消</el-button>
            </div>
          </el-form>

          <div v-if="hasRevisit(detail.ticket) || showRevisit" class="revisit-box">
            <div class="revisit-head">
              <strong>满意度回访</strong>
              <span v-if="detail.ticket.revisitTime" class="subtle">
                {{ detail.ticket.revisitByName || '—' }} 于
                {{ formatDateTime(detail.ticket.revisitTime) }} 回访
              </span>
            </div>
            <!-- 只读展示：承办人与含下级只读视图都能看到已填结果 -->
            <template v-if="hasRevisit(detail.ticket)">
              <div class="revisit-row">
                <span>满意度</span>
                <span class="satisfaction"
                  >{{ '★'.repeat(detail.ticket.satisfactionScore || 0) }}（{{
                    detail.ticket.satisfactionScore
                  }}
                  分）</span
                >
              </div>
              <p class="subtle long-text">
                {{ detail.ticket.satisfactionNote || '未填写回访意见' }}
              </p>
            </template>
            <!-- 编辑：仅已反馈 + 分派权限 -->
            <template v-if="showRevisit">
              <p v-if="hasRevisit(detail.ticket)" class="subtle">如需更新，重新打分并保存即可覆盖。</p>
              <div class="revisit-row">
                <span>{{ hasRevisit(detail.ticket) ? '更新满意度' : '满意度' }}</span>
                <el-rate v-model="revisitScore" :max="5" show-score score-template="{value} 星" />
              </div>
              <el-input
                v-model="revisitNote"
                type="textarea"
                :rows="2"
                maxlength="500"
                show-word-limit
                placeholder="回访意见（必填），如对处置结果的评价与后续诉求"
              />
              <div class="ticket-actions">
                <el-button
                  type="primary"
                  :loading="revisitSaving"
                  :disabled="revisitSaving || saving"
                  @click="submitRevisit"
                  >{{ hasRevisit(detail.ticket) ? '更新回访结果' : '保存回访结果' }}</el-button
                >
              </div>
            </template>
          </div>

          <section class="app-drawer-section">
            <div class="app-drawer-section__head">
              <h4 class="app-drawer-section__title">处理流水</h4>
            </div>
            <div v-if="!detail.timeline.length" class="app-inline-empty">暂无处理流水</div>
            <div v-else class="app-compact-timeline">
              <el-timeline>
                <el-timeline-item v-for="event in detail.timeline" :key="event.logId">
                  <div class="log-head">
                    <strong>
                      {{ complaintActions[event.action] }} · {{ event.actorName }}
                      <span v-if="event.action === 'ASSIGN'"> → {{ event.assigneeName }}</span>
                    </strong>
                    <span class="log-time">{{ formatDateTime(event.createTime) }}</span>
                  </div>
                  <p v-if="event.remark" class="log-remark">{{ event.remark }}</p>
                </el-timeline-item>
              </el-timeline>
            </div>
          </section>
        </template>
        <el-empty v-else-if="!detailLoading" description="无法读取工单" />
      </div>
      <template v-if="detail" #footer>
        <div class="drawer-footer-side">
          <el-button
            v-if="auth.hasPermission('emg:duty:record:list')"
            link
            type="primary"
            @click="openRecord(detail.ticket.recordId)"
            >查看信息记录</el-button
          >
          <el-button
            v-if="canDispatch && detail.ticket.status !== 'CANCELLED'"
            :disabled="saving"
            @click="issueLookup"
            >签发查询码</el-button
          >
          <el-button
            v-if="canDeleteComplaint(detail.ticket)"
            type="danger"
            text
            :disabled="saving"
            @click="removeComplaint(detail.ticket)"
            >删除工单</el-button
          >
        </div>
        <div class="drawer-footer-side">
          <el-button @click="drawer = false">关闭</el-button>
          <el-button
            v-for="(item, index) in availableActions"
            :key="item"
            :type="index === 0 ? 'primary' : 'default'"
            :disabled="saving"
            @click="selectAction(item)"
          >
            {{ item === 'ASSIGN' && detail.ticket.assigneeId ? '改派承办' : complaintActions[item] }}
          </el-button>
        </div>
      </template>
    </el-drawer>
  </section>
</template>

<style scoped>
.complaints-panel {
  min-height: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
}
.complaint-intro,
.filters,
.pagination {
  padding: 10px 16px;
}
.complaint-intro {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  color: var(--ink);
}
.complaint-intro p,
.subtle {
  margin: 3px 0 0;
  color: #64748b;
  font-size: 12.5px;
}
.intro-main {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.mode-pill {
  padding: 0 8px;
  height: 22px;
  line-height: 22px;
  border-radius: 11px;
  font-size: 12px;
}
.mode-pill.tone-success {
  color: var(--success);
  border: 1px solid #86efac;
  background: var(--success-bg);
}
.mode-pill.tone-primary {
  color: var(--brand);
  border: 1px solid #bfdbfe;
  background: var(--primary-soft, #eef5ff);
}
.mode-pill.tone-warning {
  color: var(--warning);
  border: 1px solid #fcd34d;
  background: var(--warning-bg);
}
.mode-pill.tone-info {
  color: var(--ink-3);
  border: 1px solid var(--line-2);
  background: #f8fafc;
}
.complaint-intro a {
  color: var(--el-color-primary);
  font-size: 13px;
}
.filters,
.ticket-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.filters :deep(.el-button + .el-button),
.ticket-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
.stat-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 0 16px 10px;
}
.stat-chip {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--line-2);
  border-radius: 999px;
  background: #fff;
  color: var(--ink-3);
  font-size: 12.5px;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;
}
.stat-chip strong {
  color: var(--ink-2);
  font-size: 13px;
}
.stat-chip:hover {
  border-color: #93c5fd;
}
.stat-chip.active {
  border-color: var(--brand);
  background: var(--primary-soft, #eef5ff);
  color: var(--brand);
}
.stat-chip.active strong {
  color: var(--brand);
}
.stat-chip.stat-soon {
  border-color: #fcd34d;
  background: #fffbeb;
}
.stat-chip.stat-overdue {
  border-color: #fca5a5;
  background: #fef2f2;
}
.stat-chip.stat-overdue strong,
.stat-chip.stat-overdue span {
  color: #b91c1c;
}
.receipt-card {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 2200;
  width: min(340px, calc(100vw - 32px));
  padding: 14px 16px;
  border: 1px solid #bfdbfe;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 18px 42px rgb(15 33 59 / 18%);
}
.receipt-head {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--ink-2);
  font-size: 13px;
}
.receipt-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #10b981;
  box-shadow: 0 0 0 4px rgb(16 185 129 / 16%);
}
.receipt-count {
  margin-left: auto;
  color: #b45309;
  font-variant-numeric: tabular-nums;
  font-size: 12px;
}
.receipt-no {
  margin-top: 8px;
  color: #64748b;
  font-family: 'JetBrains Mono', Consolas, monospace;
  font-size: 12px;
}
.receipt-title {
  margin: 4px 0 10px;
  color: var(--ink);
  font-size: 13.5px;
  line-height: 1.45;
}
.receipt-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.receipt-slide-enter-active,
.receipt-slide-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}
.receipt-slide-enter-from,
.receipt-slide-leave-to {
  opacity: 0;
  transform: translateY(10px);
}
.complaint-table {
  flex: 1;
  min-height: 230px;
  padding: 0 16px;
}
.pagination {
  border-top: 1px solid var(--line-2);
}
.satisfaction {
  color: var(--warning);
  font-weight: 500;
}
.detail {
  min-height: 180px;
  color: var(--ink);
}
.ticket-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.ticket-heading h3 {
  margin: 4px 0 16px;
  overflow-wrap: anywhere;
}
.long-text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.ticket-actions {
  margin: 16px 0;
}
.work-form,
.lookup-box,
.callback-box,
.revisit-box {
  padding: 14px;
  border: 1px solid #e2e8f0;
  border-radius: var(--r-card);
  background: #f8fafc;
}
.callback-box,
.revisit-box {
  display: grid;
  gap: 8px;
  margin-top: 12px;
}
.callback-head,
.revisit-head,
.revisit-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.callback-retry {
  margin-left: auto;
}
.revisit-row span {
  color: var(--ink-3);
  font-size: 13px;
}
.lookup-box {
  display: grid;
  gap: 8px;
  margin-bottom: 12px;
}
.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}
.drawer-footer-side {
  display: flex;
  align-items: center;
  gap: 8px;
}
.log-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.log-time {
  color: var(--ink-4);
  font-size: 11.5px;
  font-weight: 400;
  white-space: nowrap;
}
@media (max-width: 900px) {
  .complaint-table {
    height: 410px;
    flex: auto;
  }
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
