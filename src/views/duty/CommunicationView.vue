<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DutyComplaintsPanel from './DutyComplaintsPanel.vue'
import DutyDirectoryPanel from './DutyDirectoryPanel.vue'
import DutyTransferPanel from './DutyTransferPanel.vue'
import DutyVoiceStatsDrawer from './DutyVoiceStatsDrawer.vue'
import DutyCommBar from './components/DutyCommBar.vue'
import DutyActiveCalls from './components/DutyActiveCalls.vue'
import DutyIncomingPopup from './components/DutyIncomingPopup.vue'
import DutyVoiceDetailDrawer from './components/DutyVoiceDetailDrawer.vue'
import { clampPersonName } from './components/voiceUi'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowDown, DataAnalysis, Phone, Plus, Refresh, Search, View } from '@element-plus/icons-vue'
import {
  deleteDutyCall,
  getDutyAssigneeOptions,
  ignoreDutyCall,
  listDutyCalls,
  recordManualDutyCall,
  registerDutyCall,
} from '@/api/duty'
import { canOpenIntegrationImport, canSimulateComplaint } from './complaintUi'
import {
  answerVoiceCall,
  controlVoiceCall,
  createVoiceConference,
  createVoiceGroupCall,
  dialVoiceCall,
  getVoiceIntegrationMode,
  hangupVoiceCall,
  listActiveVoiceCalls,
  simulateInboundCall,
  transcribeVoiceCall,
  voiceDirections,
  type VoiceCall,
  type VoiceControlAction,
  type VoiceDetail,
  type VoiceIntegrationMode,
  type VoiceParticipant,
} from '@/api/dutyVoice'
import type { DutyCallCategory } from '@/types/duty'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import { formatDateTime } from '@/utils/format'
import { useAuthStore } from '@/stores/auth'
import { useCompactViewport } from '@/composables/useCompactViewport'
import {
  dutyCallCategories,
  type DutyCall,
  type DutyCallChannel,
  type DutyVoiceDrilldown,
} from '@/types/duty'
import type { UserOption } from '@/types/system'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const compact = useCompactViewport()
type CommTab = 'VOICE' | 'COMPLAINTS' | 'TRANSFER' | 'DIRECTORY'
const loading = ref(false)
const tab = ref<CommTab>('VOICE')
const channelFilter = ref<DutyCallChannel | ''>('')
const shiftOnly = ref(false)
const complaintFocus = ref<string>()
const complaintId = computed(() => {
  const value = Number(route.query.complaintId)
  return Number.isSafeInteger(value) && value > 0 ? value : undefined
})
const transferTaskId = computed(() => {
  const value = Number(route.query.taskId)
  return Number.isSafeInteger(value) && value > 0 ? value : undefined
})
const range = ref<[string, string]>([daysAgo(29), today()])
const keywordInput = ref('')
const keyword = ref('')
const statsVisible = ref(false)
const numberDrilldown = ref<Pick<DutyVoiceDrilldown, 'contactNumber' | 'missingNumber'>>()
const callStatus = ref<string>()
const page = ref(1)
const total = ref(0)
const pageSize = ref(20)
let sequence = 0
const calls = ref<DutyCall[]>([])
const complaintsPanel = ref<InstanceType<typeof DutyComplaintsPanel>>()
const transferPanel = ref<InstanceType<typeof DutyTransferPanel>>()
const users = ref<UserOption[]>([])

const registerVisible = ref(false)
const activeCall = ref<DutyCall>()
const manual = ref(false)
const manualForm = reactive({
  channel: 'VOICE' as DutyCallChannel,
  callTime: '',
  callerName: '',
  contactNumber: '',
  workOrderNo: '',
})
const submitting = ref(false)
const form = reactive({
  callerName: '',
  summary: '',
  category: 'OTHER' as DutyCallCategory,
  assigneeId: undefined as number | undefined,
  focusFlag: false,
  directClose: false,
})

const canRegister = computed(
  () => !authStore.readOnly && authStore.hasPermission('emg:duty:comm:register'),
)
const canCall = computed(
  () => !authStore.readOnly && authStore.hasPermission('emg:duty:comm:call'),
)
const canMonitor = computed(
  () => !authStore.readOnly && authStore.hasPermission('emg:duty:comm:monitor'),
)
const canDeleteCall = computed(
  () => !authStore.readOnly && authStore.hasPermission('emg:duty:comm:delete'),
)
function isCallInProgress(row: DutyCall) {
  return (
    row.voiceState === 'RINGING' ||
    row.voiceState === 'ACTIVE' ||
    (row.voiceState as string) === 'IN_CALL'
  )
}
function isUnrecordedDispatcherCall(row: DutyCall) {
  return (
    row.callStatus === 'REGISTERED' &&
    !row.recordId &&
    !!row.callDirection &&
    ['OUTBOUND', 'CONFERENCE', 'GROUP_CALL'].includes(row.callDirection)
  )
}
function canSupplementCallRow(row: DutyCall) {
  return (
    canRegister.value &&
    row.channel === 'VOICE' &&
    !isCallInProgress(row) &&
    isUnrecordedDispatcherCall(row)
  )
}
function callDirectionLabel(direction?: DutyCall['callDirection']) {
  if (direction === 'OUTBOUND') return '外呼'
  if (direction === 'CONFERENCE') return '多人会议'
  if (direction === 'GROUP_CALL') return '电话群呼'
  return '呼入'
}
function canDeleteCallRow(row: DutyCall) {
  if (!canDeleteCall.value) return false
  if (isCallInProgress(row)) return false
  return row.callStatus === 'IGNORED' || !row.recordId
}
async function removeCall(row: DutyCall) {
  try {
    await ElMessageBox.confirm(
      `确认删除来电记录「${row.callerName || row.contactNumber || row.callId}」？删除后将无法恢复。`,
      '删除确认',
      { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await deleteDutyCall(row.callId)
    if (detailVisible.value && detailCallId.value === row.callId) {
      detailVisible.value = false
    }
    if (calls.value.length === 1 && page.value > 1) {
      page.value -= 1
    }
    ElMessage.success('已删除来电记录')
    await loadCalls()
  } catch {
    /* 统一提示 */
  }
}
/** 客服工单相关权限：控制页头操作与更多下拉 */
const canDispatch = computed(
  () => !authStore.readOnly && authStore.hasPermission('emg:duty:complaint:dispatch'),
)
const canRegisterComplaint = computed(
  () =>
    !authStore.readOnly &&
    (authStore.hasPermission('emg:duty:comm:register') ||
      authStore.hasPermission('emg:duty:complaint:dispatch')),
)
const canSimulateComplaintNow = computed(() =>
  canSimulateComplaint(voiceMode.value, canDispatch.value, authStore.readOnly),
)
const canImportComplaint = computed(() =>
  canOpenIntegrationImport(authStore.readOnly, authStore.hasPermission),
)

const canViewDirectory = computed(() => authStore.hasPermission('emg:duty:directory:list'))
const canViewCalls = computed(() => authStore.hasPermission('emg:duty:comm:list'))
const canViewComplaints = computed(
  () =>
    authStore.hasPermission('emg:duty:comm:list') ||
    authStore.hasPermission('emg:duty:complaint:dispatch') ||
    authStore.hasPermission('emg:duty:complaint:work'),
)
const canViewTransfers = computed(
  () =>
    authStore.hasPermission('emg:duty:comm:list') ||
    authStore.hasPermission('emg:duty:transfer:dispatch') ||
    authStore.hasPermission('emg:duty:transfer:approve') ||
    authStore.hasPermission('emg:duty:transfer:work'),
)
const isCallTab = computed(() => tab.value === 'VOICE')
const allowedTabs = computed<CommTab[]>(() => {
  const list: CommTab[] = []
  if (canViewCalls.value) list.push('VOICE')
  if (canViewComplaints.value) list.push('COMPLAINTS')
  if (canViewTransfers.value) list.push('TRANSFER')
  if (canViewDirectory.value) list.push('DIRECTORY')
  return list
})


/* ------------------------------------------------------- 融合语音调度状态 */
const voiceMode = ref<VoiceIntegrationMode>()
const activeCalls = ref<VoiceCall[]>([])
const popupCall = ref<VoiceCall | null>(null)
const popupDetail = ref<VoiceDetail | null>(null)
const transcribing = ref(false)
const popupRegistering = ref(false)
const detailVisible = ref(false)
const detailCallId = ref<number | null>(null)
const now = ref(Date.now())
let pollTimer: number | undefined
let clockTimer: number | undefined
let simulateBusy = false
/** 正在等待接口返回的通话ID，防连点重复接听/挂断/强拆 */
const pendingCalls = new Set<number>()
let dialBusy = false

watch(canViewDirectory, (allowed) => {
  if (!allowed && tab.value === 'DIRECTORY') {
    tab.value = 'VOICE'
    changeTab()
  }
})

watch(allowedTabs, (tabs) => {
  if (!tabs.includes(tab.value)) {
    tab.value = tabs[0] || 'VOICE'
    changeTab()
  }
})

onMounted(() => {
  const tabQuery = String(route.query.tab || '')
  // 兼容旧链接：?tab=CUSTOMER 归并到客服工单；带 complaintId 直接落到客服工单
  const mapped =
    complaintId.value !== undefined
      ? 'COMPLAINTS'
      : transferTaskId.value !== undefined
        ? 'TRANSFER'
        : tabQuery === 'CUSTOMER'
          ? 'COMPLAINTS'
          : tabQuery
  if (canViewCalls.value && route.query.callStatus) {
    callStatus.value = String(route.query.callStatus)
  }
  if (allowedTabs.value.includes(mapped as CommTab)) {
    tab.value = mapped as CommTab
  } else {
    if (mapped === 'COMPLAINTS' || mapped === 'TRANSFER') {
      ElMessage.warning('当前账号没有该业务模块的查看权限')
    }
    tab.value = allowedTabs.value[0] || 'VOICE'
  }
  changeTab()
  if (canViewCalls.value || canViewComplaints.value) {
    void loadVoiceMode()
  }
  startRealtime()
  document.addEventListener('visibilitychange', onVisibilityChange)
})

onBeforeUnmount(() => {
  stopRealtime()
  document.removeEventListener('visibilitychange', onVisibilityChange)
})

watch(
  () => route.query.complaintId,
  (value) => {
    const id = Number(value)
    if (!Number.isSafeInteger(id) || id <= 0) return
    if (!canViewComplaints.value) {
      ElMessage.warning('当前账号没有投诉工单的查看权限')
      return
    }
    tab.value = 'COMPLAINTS'
    changeTab()
  },
)

watch(
  () => route.query.taskId,
  (value) => {
    const id = Number(value)
    if (!Number.isSafeInteger(id) || id <= 0) return
    if (!canViewTransfers.value) {
      ElMessage.warning('当前账号没有转接咨诉的查看权限')
      return
    }
    tab.value = 'TRANSFER'
    changeTab()
  },
)

watch(
  () => authStore.scopeVersion,
  () => {
    closeRegister()
    statsVisible.value = false
    numberDrilldown.value = undefined
    calls.value = []
    users.value = []
    total.value = 0
    activeCalls.value = []
    popupCall.value = null
    popupDetail.value = null
    detailVisible.value = false
    detailCallId.value = null
    void loadVoiceMode()
    void loadActive()
    resetPage()
  },
)

function today() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
}

/** 近 N 天起始日期，默认筛选区间用近 30 天，避免首屏空表 */
function daysAgo(days: number) {
  const base = new Date(`${today()}T00:00:00+08:00`).getTime() - days * 86400000
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date(base))
}

function nowString() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(new Date())
}

/* --------------------------------------------------------------- 实时监控 */
function startRealtime() {
  stopRealtime()
  pollTimer = window.setInterval(() => {
    if (document.hidden || !canViewCalls.value || tab.value !== 'VOICE') return
    void loadActive()
  }, 5000)
  clockTimer = window.setInterval(() => {
    now.value = Date.now()
  }, 1000)
}

function stopRealtime() {
  if (pollTimer) window.clearInterval(pollTimer)
  if (clockTimer) window.clearInterval(clockTimer)
  pollTimer = undefined
  clockTimer = undefined
}

function onVisibilityChange() {
  // 页面隐藏时彻底停掉轮询与秒表，回到前台再恢复，避免后台空跑请求
  if (document.hidden) {
    stopRealtime()
    return
  }
  startRealtime()
  if (tab.value === 'VOICE' && canViewCalls.value) void loadActive()
}

async function loadVoiceMode() {
  try {
    voiceMode.value = await getVoiceIntegrationMode()
  } catch {
    voiceMode.value = undefined
  }
}

async function loadActive() {
  // 只读视图（含下级监管）也能看在线通话，只要有查看权限即可拉取
  if (!canViewCalls.value || tab.value !== 'VOICE') {
    activeCalls.value = []
    return
  }
  const scope = authStore.scopeVersion
  try {
    const list = await listActiveVoiceCalls()
    if (scope !== authStore.scopeVersion) return
    activeCalls.value = list
    syncPopup(list)
  } catch {
    if (scope === authStore.scopeVersion) activeCalls.value = []
  }
}

/**
 * 弹屏跟随在线通话状态：
 * - 通话仍在 /active：同步最新状态；
 * - 已离开 /active 但尚未登记：保留弹屏并转入「已挂断 · 待登记」，允许继续补录；
 * - 响铃中消失（被他人接走/拒接）或已登记：关闭弹屏。
 */
function syncPopup(list: VoiceCall[]) {
  const current = popupCall.value
  if (!current) return
  const latest = list.find((item) => item.callId === current.callId)
  if (latest) {
    popupCall.value = latest
    return
  }
  // 响铃中消失说明已被拒接或在别处接走，直接关闭
  if (current.voiceState === 'RINGING') {
    popupCall.value = null
    popupDetail.value = null
    return
  }
  // 已接听（含已挂断）但还没登记：停表保留弹屏，等值班员补录完成
  if (current.callStatus === 'WAITING') {
    const endedAt = new Date(now.value).toISOString()
    const duration = current.answeredAt
      ? Math.max(
          1,
          Math.floor((now.value - new Date(current.answeredAt.replace(' ', 'T')).getTime()) / 1000),
        )
      : current.durationSeconds
    popupCall.value = {
      ...current,
      voiceState: 'ENDED',
      endedAt: current.endedAt ?? endedAt,
      durationSeconds: current.durationSeconds || duration,
    }
    return
  }
  popupCall.value = null
  popupDetail.value = null
}

async function refreshAfterAction() {
  await Promise.all([loadActive(), loadCalls()])
}

/* ------------------------------------------------------------------ 外呼 */
async function handleDial(payload: { targetName: string; contactNumber: string; note?: string }) {
  if (dialBusy || !canCall.value) return false
  dialBusy = true
  try {
    await dialVoiceCall({
      ...payload,
      targetName: clampPersonName(payload.targetName),
    })
    ElMessage.success(
      voiceMode.value?.fusionCommMode === 'LIVE'
        ? '外呼已发起'
        : '模拟外呼已创建，未真实拨号',
    )
    await refreshAfterAction()
    return true
  } catch {
    /* 请求层统一提示 */
    return false
  } finally {
    dialBusy = false
  }
}

async function handleConference(payload: { topic: string; participants: VoiceParticipant[] }) {
  if (!canMonitor.value) return false
  try {
    await createVoiceConference({
      topic: payload.topic,
      participants: payload.participants.map((item) => ({
        ...item,
        name: clampPersonName(item.name),
      })),
    })
    ElMessage.success('多人会议已发起，可在在线通话中查看')
    await refreshAfterAction()
    return true
  } catch {
    /* 请求层统一提示 */
    return false
  }
}

async function handleGroupCall(payload: {
  topic: string
  announcement?: string
  participants: VoiceParticipant[]
}) {
  if (!canMonitor.value) return false
  try {
    await createVoiceGroupCall({
      ...payload,
      participants: payload.participants.map((item) => ({
        ...item,
        name: clampPersonName(item.name),
      })),
    })
    ElMessage.success('电话群呼已发起，可在在线通话中查看')
    await refreshAfterAction()
    return true
  } catch {
    /* 请求层统一提示 */
    return false
  }
}

async function handleSimulate() {
  if (!canCall.value || simulateBusy) return
  simulateBusy = true
  try {
    // 传空对象让后端 5 套高速业务场景自然轮换，避免每条模拟来电都是同一句事由
    const call = await simulateInboundCall({})
    // 先刷新在线列表再打开弹屏：避免刚打开的响铃弹屏被一次稍旧的 /active 结果立即关掉
    await refreshAfterAction()
    popupCall.value = call
    popupDetail.value = null
    ElMessage.success('模拟来电已创建，未接入真实语音网关')
  } catch {
    /* 请求层统一提示 */
  } finally {
    simulateBusy = false
  }
}

function openComplaintProgress() {
  window.open('/complaints/progress', '_blank', 'noopener')
}

async function handleAnswer(callId: number) {
  if (pendingCalls.has(callId) || !canCall.value) return
  pendingCalls.add(callId)
  try {
    const call = await answerVoiceCall(callId)
    if (popupCall.value?.callId === callId) popupCall.value = call
    await refreshAfterAction()
  } catch {
    /* 请求层统一提示 */
  } finally {
    pendingCalls.delete(callId)
  }
}

async function handleHangup(callId: number) {
  if (pendingCalls.has(callId) || !canCall.value) return
  pendingCalls.add(callId)
  try {
    // 先记下挂断前的状态：只有「接听后挂断」才保留弹屏，响铃态拒接仍直接关闭
    const previous = popupCall.value?.callId === callId ? popupCall.value : undefined
    const wasAnswered = previous?.voiceState === 'ACTIVE'
    const call = await hangupVoiceCall(callId)
    if (previous) {
      // 已接听且尚未登记：保留弹屏转「已挂断 · 待登记」，允许挂断后继续补录
      if (wasAnswered && call.callStatus === 'WAITING') {
        popupCall.value = { ...call, voiceState: 'ENDED' }
      } else {
        closePopup()
      }
    }
    await refreshAfterAction()
  } catch {
    /* 请求层统一提示 */
  } finally {
    pendingCalls.delete(callId)
  }
}

async function handleControl(payload: {
  callId: number
  action: VoiceControlAction
  remark?: string
}) {
  if (pendingCalls.has(payload.callId) || !canMonitor.value) return
  pendingCalls.add(payload.callId)
  try {
    await controlVoiceCall(payload.callId, { action: payload.action, remark: payload.remark })
    ElMessage.success(
      payload.action === 'MONITOR'
        ? '已建立监听，原通话保持'
        : payload.action === 'BARGE_IN'
          ? '已强插通话'
          : '已强制拆除通话',
    )
    await refreshAfterAction()
  } catch {
    /* 请求层统一提示 */
  } finally {
    pendingCalls.delete(payload.callId)
  }
}

async function handleTranscribe(callId: number) {
  if (transcribing.value) return
  transcribing.value = true
  try {
    popupDetail.value = await transcribeVoiceCall(callId)
    ElMessage.success('已完成 AI 转写归纳，摘要已带入登记区')
  } catch {
    /* 请求层统一提示 */
  } finally {
    transcribing.value = false
  }
}

async function handlePopupRegister(payload: {
  callId: number
  category: DutyCallCategory
  content: string
}) {
  if (popupRegistering.value) return
  const scope = authStore.scopeVersion
  popupRegistering.value = true
  try {
    const record = await registerDutyCall(payload.callId, {
      callSummary: payload.content,
      eventCategory: payload.category,
    })
    if (scope !== authStore.scopeVersion) return
    ElMessage.success(
      payload.category === 'COMPLAINT'
        ? '已生成投诉工单并同步信息台账'
        : `已登记并同步至信息记录（${record.recordNo}）`,
    )
    // 只有接口成功才关闭弹屏；失败时保留内容允许直接重试
    closePopup()
    await refreshAfterAction()
  } catch {
    /* 请求层统一提示；弹屏保持打开，registered 不再由子组件本地锁死 */
  } finally {
    popupRegistering.value = false
  }
}

/** 弹屏一键转投诉：带入来电信息与 callId，关闭弹屏并切到投诉页签 */
function handlePopupToComplaint(payload: { callId: number; content: string }) {
  const call = popupCall.value
  if (!call || call.callId !== payload.callId) return
  closePopup()
  transferToComplaint({ ...(call as unknown as DutyCall), callSummary: payload.content })
}

/** 弹屏一键转接咨诉：带入来电信息与 callId，关闭弹屏并切到转接页签 */
function handlePopupToTransfer(payload: { callId: number; content: string }) {
  const call = popupCall.value
  if (!call || call.callId !== payload.callId) return
  closePopup()
  transferToTransfer({ ...(call as unknown as DutyCall), callSummary: payload.content })
}

function closePopup() {
  popupCall.value = null
  popupDetail.value = null
}

function openVoiceDetail(callId?: number | null) {
  if (!callId) return
  detailCallId.value = callId
  detailVisible.value = true
}

/** 在线通话卡片「弹屏」：复用悬浮来电弹屏查看/分流 */
function openCallPopup(call: VoiceCall) {
  popupCall.value = call
  popupDetail.value = null
}

/** 会商控制室「结束并登记」：优先使用子组件直接传入的通话对象，兼容按 callId 回查，避免挂断刷新后丢失 */
function openRegisterFromActive(callOrId: VoiceCall | number) {
  if (!canRegister.value) return
  const callId = typeof callOrId === 'number' ? callOrId : callOrId.callId
  const call =
    (typeof callOrId === 'number' ? undefined : callOrId) ??
    activeCalls.value.find((item) => item.callId === callId) ??
    (calls.value.find((item) => item.callId === callId) as unknown as VoiceCall | undefined)
  if (call) openRegister(call as unknown as DutyCall)
}

/** 录音抽屉「一键回拨」：交给统一外呼链路 */
async function handleCallBack(payload: { targetName: string; contactNumber: string }) {
  await handleDial({
    targetName: clampPersonName(payload.targetName),
    contactNumber: payload.contactNumber,
  })
}

/* ------------------------------------------------ 录音抽屉「带入登记」 */
/** 录音抽屉「带入登记」：直接打开登记弹窗并回填 AI 摘要 */
function handleBringToRegister(payload: { callId: number; summary: string }) {
  if (!canRegister.value) return
  const known = calls.value.find((item) => item.callId === payload.callId)
  activeCall.value = (known ?? {
    callId: payload.callId,
    channel: 'VOICE',
    callTime: '',
    callStatus: 'WAITING',
    callSummary: payload.summary,
  }) as DutyCall
  manual.value = false
  form.callerName = known?.callerName || ''
  form.summary = payload.summary
  form.category = (known?.eventCategory ?? 'OTHER') as DutyCallCategory
  form.assigneeId = undefined
  form.focusFlag = false
  form.directClose = false
  registerVisible.value = true
  void loadUsers()
}

/* ----------------------------------------------------------- 通讯录联动 */
// 先等接口成功再切页签：失败时停在通讯录，已勾选人员不丢
async function handleDirectoryCall(payload: { name: string; phone: string }) {
  const ok = await handleDial({
    targetName: clampPersonName(payload.name),
    contactNumber: payload.phone,
  })
  if (ok) switchToVoice()
}

async function handleDirectoryBulk(payload: {
  kind: 'conference' | 'group'
  participants: VoiceParticipant[]
}) {
  const participants = payload.participants.map((item) => ({
    ...item,
    name: clampPersonName(item.name),
  }))
  const topic = `通讯录快捷${payload.kind === 'conference' ? '会议' : '群呼'}（${participants.length} 人）`
  const ok =
    payload.kind === 'conference'
      ? await handleConference({ topic, participants })
      : await handleGroupCall({ topic, participants })
  if (ok) switchToVoice()
}

function switchToVoice() {
  if (!canViewCalls.value) return
  tab.value = 'VOICE'
  channelFilter.value = 'VOICE'
  changeTab()
}

/* ------------------------------------------------------------------ 列表 */
function search() {
  numberDrilldown.value = undefined
  keyword.value = keywordInput.value.trim()
  resetPage()
}

function resetFilters() {
  range.value = [daysAgo(29), today()]
  channelFilter.value = ''
  shiftOnly.value = false
  callStatus.value = undefined
  keywordInput.value = ''
  numberDrilldown.value = undefined
  search()
}

function toggleThisShift() {
  shiftOnly.value = !shiftOnly.value
  resetPage()
}

function changeTab() {
  closeRegister()
  numberDrilldown.value = undefined
  if (tab.value === 'COMPLAINTS' || tab.value === 'TRANSFER' || tab.value === 'DIRECTORY') {
    ++sequence
    loading.value = false
    return
  }
  complaintFocus.value = undefined
  resetPage()
  if (tab.value === 'VOICE' && canViewCalls.value) void loadActive()
}

function resetPage() {
  page.value = 1
  void loadCalls()
}

async function loadCalls() {
  if (!isCallTab.value || !canViewCalls.value) return
  const version = ++sequence
  loading.value = true
  try {
    const [date, endDate] = range.value
    const data = await listDutyCalls({
      channel: channelFilter.value || undefined,
      date,
      endDate,
      shiftDate: shiftOnly.value ? today() : undefined,
      keyword: keyword.value,
      callStatus: callStatus.value,
      ...numberDrilldown.value,
      page: page.value,
      size: pageSize.value,
    })
    if (version === sequence) {
      calls.value = data.records
      total.value = data.total
    }
  } catch {
    if (version === sequence) {
      calls.value = []
      total.value = 0
    }
  } finally {
    if (version === sequence) loading.value = false
  }
}

async function loadUsers() {
  const scope = authStore.scopeVersion
  try {
    const options = await getDutyAssigneeOptions()
    if (scope === authStore.scopeVersion) users.value = options
  } catch {
    if (scope === authStore.scopeVersion) users.value = []
  }
}

function openRegister(call?: DutyCall) {
  activeCall.value = call
  manual.value = !call
  form.callerName = call?.callerName || ''
  form.summary = call?.aiSummary?.trim() || call?.callSummary || ''
  form.category = call?.eventCategory ?? 'OTHER'
  form.assigneeId = undefined
  form.focusFlag = false
  form.directClose = false
  Object.assign(manualForm, {
    channel: 'VOICE',
    callTime: nowString(),
    callerName: '',
    contactNumber: '',
    workOrderNo: '',
  })
  registerVisible.value = true
  void loadUsers()
}

function closeRegister() {
  registerVisible.value = false
  activeCall.value = undefined
}

async function saveRegister() {
  const call = activeCall.value
  const isManual = manual.value
  if (!canRegister.value || submitting.value || (!isManual && !call)) return
  if (!form.summary.trim()) {
    ElMessage.warning('请填写通话摘要或受理内容')
    return
  }
  if (isManual && (!manualForm.callTime || !manualForm.contactNumber.trim())) {
    ElMessage.warning('请选择来电时间并填写来电号码')
    return
  }
  submitting.value = true
  const scope = authStore.scopeVersion
  try {
    const directClose = form.directClose && !form.focusFlag && form.category !== 'COMPLAINT'
    const registration = {
      callSummary: form.summary.trim(),
      callerName: !isManual && form.callerName.trim() ? form.callerName.trim() : undefined,
      eventCategory: form.category,
      assigneeId: form.assigneeId,
      focusFlag: form.focusFlag,
      directClose,
    }
    const record = call
      ? await registerDutyCall(call.callId, registration)
      : await recordManualDutyCall({ ...manualForm, channel: 'VOICE', workOrderNo: '', registration })
    if (scope !== authStore.scopeVersion) return
    ElMessage.success(
      registration.eventCategory === 'COMPLAINT'
        ? '已生成投诉工单并同步信息台账'
        : directClose
          ? `已登记并直接办结（${record.recordNo}）`
          : `已登记并同步至信息记录（${record.recordNo}）`,
    )
    closeRegister()
    if (isManual) {
      numberDrilldown.value = undefined
      const date = manualForm.callTime.slice(0, 10)
      range.value = [date, date]
      keyword.value = ''
      keywordInput.value = ''
      callStatus.value = undefined
    }
    if (registration.eventCategory === 'COMPLAINT') {
      complaintFocus.value = call?.workOrderNo || manualForm.workOrderNo.trim() || undefined
      tab.value = 'COMPLAINTS'
    } else resetPage()
    void loadActive()
  } catch {
    /* request 层统一提示 */
  } finally {
    submitting.value = false
  }
}

function openVoiceDetails(detail: DutyVoiceDrilldown) {
  range.value = detail.range
  shiftOnly.value = false
  channelFilter.value = ''
  callStatus.value = undefined
  keywordInput.value = ''
  keyword.value = ''
  numberDrilldown.value =
    detail.contactNumber || detail.missingNumber
      ? { contactNumber: detail.contactNumber, missingNumber: detail.missingNumber }
      : undefined
  resetPage()
}

function viewRecord(recordId: number | null) {
  if (!recordId) return
  void router.push({ path: '/duty/records', query: { recordId: String(recordId) } })
}

/* ------------------------------------------------ 来电一键分流（3 条标准路径） */
/** 转投诉工单：带入来电信息与 callId，复用原通话生成投诉工单 */
function transferToComplaint(row: DutyCall) {
  if (!canRegister.value) return
  tab.value = 'COMPLAINTS'
  changeTab()
  const summary = row.callSummary || row.aiSummary || ''
  void nextTick(() =>
    complaintsPanel.value?.openDirect({
      callerName: row.callerName || '来电人',
      contactNumber: row.contactNumber || undefined,
      title: summary.slice(0, 100) || '来电投诉',
      content: summary || '来电反映事项，请核实处理',
      callId: row.callId,
      sourceOrderNo: row.workOrderNo || undefined,
      focusFlag: false,
    }),
  )
}

/** 转接咨诉：带入来电信息与 callId，复用原通话生成转接任务 */
function transferToTransfer(row: DutyCall) {
  if (!canRegister.value || !authStore.hasPermission('emg:duty:transfer:dispatch')) return
  tab.value = 'TRANSFER'
  changeTab()
  const summary = row.callSummary || row.aiSummary || ''
  void nextTick(() =>
    transferPanel.value?.openCreate({
      title: summary.slice(0, 60) || '来电转接咨诉',
      description: summary || '来电反映事项，请核实后办理',
      callId: row.callId,
    }),
  )
}

async function ignoreCall(call: DutyCall) {
  if (!canRegister.value || call.callStatus !== 'WAITING') return
  const result = await ElMessageBox.prompt('可填写忽略说明（如误拨、骚扰来电，选填）', '忽略来电', {
    confirmButtonText: '确认忽略',
    cancelButtonText: '取消',
    inputPlaceholder: '选填忽略说明',
  }).catch(() => undefined)
  if (!result) return
  try {
    await ignoreDutyCall(call.callId, result.value?.trim() || undefined)
    ElMessage.success('已忽略该来电')
    await loadCalls()
    await loadActive()
  } catch {
    /* request 层统一提示 */
  }
}

function formatDuration(seconds: number) {
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

function directionLabel(row: DutyCall) {
  const label = voiceDirections[row.callDirection || 'INBOUND'] || '呼入'
  return row.participantCount && row.participantCount > 1
    ? `${label} · ${row.participantCount} 人`
    : label
}

function directionTagType(row: DutyCall) {
  switch (row.callDirection) {
    case 'CONFERENCE':
    case 'GROUP_CALL':
      return 'warning'
    case 'OUTBOUND':
      return 'info'
    default:
      return undefined
  }
}

function callStatusLabel(row: DutyCall) {
  if (row.callStatus === 'WAITING') return '待登记'
  if (row.callStatus === 'IGNORED') return '已忽略'
  return isUnrecordedDispatcherCall(row) ? '已通话（未入账）' : '已登记'
}

function callStatusTagType(row: DutyCall): 'danger' | 'info' | 'success' {
  if (row.callStatus === 'WAITING') return 'danger'
  if (row.callStatus === 'IGNORED' || isUnrecordedDispatcherCall(row)) return 'info'
  return 'success'
}

function callCategoryLabel(row: DutyCall) {
  return row.eventCategory ? dutyCallCategories[row.eventCategory as DutyCallCategory] : '未分类'
}

function intakeModeLabel(row: DutyCall) {
  if (row.intakeMode === 'MANUAL') return '手工补录'
  if (row.intakeMode === 'DEMO') return '系统预置'
  if (row.intakeMode === 'SIMULATED') return '语音接入'
  if (row.intakeMode === 'EXTERNAL' || row.intakeMode === 'IMPORT') return '外部接入'
  return '语音记录'
}
</script>

<template>
  <section class="comm-page app-page--fixed">
    <AppPageHeader title="通信受理">
      <template #tabs>
        <el-radio-group v-model="tab" aria-label="通信受理视图" @change="changeTab">
          <el-radio-button v-if="canViewCalls" value="VOICE">语音调度</el-radio-button>
          <el-radio-button v-if="canViewComplaints" value="COMPLAINTS">客服工单</el-radio-button>
          <el-radio-button v-if="canViewTransfers" value="TRANSFER">转接咨诉</el-radio-button>
          <el-radio-button v-if="canViewDirectory" value="DIRECTORY">通讯录</el-radio-button>
        </el-radio-group>
      </template>
      <template #actions>
        <template v-if="tab === 'VOICE'">
          <el-button
            v-if="canRegister"
            type="primary"
            :icon="Plus"
            @click="openRegister()"
            >手工补录</el-button
          >
        </template>
        <template v-else-if="tab === 'COMPLAINTS'">
          <el-dropdown trigger="click">
            <el-button>
              更多<el-icon class="el-icon--right" aria-hidden="true"><ArrowDown /></el-icon>
            </el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item
                  v-if="canSimulateComplaintNow"
                  @click="complaintsPanel?.simulatePush()"
                  >模拟接收客服工单</el-dropdown-item
                >
                <el-dropdown-item
                  v-if="canImportComplaint"
                  @click="complaintsPanel?.openIntegrationImport()"
                  >外部接入批量导入</el-dropdown-item
                >
                <el-dropdown-item
                  :divided="canSimulateComplaintNow || canImportComplaint"
                  @click="openComplaintProgress"
                  >投诉人进度查询</el-dropdown-item
                >
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <el-button
            v-if="canRegisterComplaint"
            type="primary"
            :icon="Plus"
            @click="complaintsPanel?.openDirect()"
            >登记投诉工单</el-button
          >
        </template>
      </template>
    </AppPageHeader>
    <ReadOnlyAlert v-if="authStore.readOnly" />

    <div class="app-page__body comm-body">
      <DutyCommBar
        v-if="tab === 'VOICE'"
        :mode="voiceMode"
        :active-count="activeCalls.length"
        :can-call="canCall"
        :can-monitor="canMonitor"
        :read-only="authStore.readOnly"
        @dial="handleDial"
        @conference="handleConference"
        @group-call="handleGroupCall"
        @simulate="handleSimulate"
      />
      <DutyActiveCalls
        v-if="tab === 'VOICE' && activeCalls.length"
        :calls="activeCalls"
        :can-call="canCall"
        :can-monitor="canMonitor"
        :can-register="canRegister"
        :read-only="authStore.readOnly"
        :now="now"
        @answer="handleAnswer"
        @hangup="handleHangup"
        @control="handleControl"
        @popup="openCallPopup"
        @register="openRegisterFromActive"
      />

      <AppWorkspaceCard :padded="false">
        <template v-if="isCallTab" #toolbar>
          <AppFilterBar
            class="comm-filter"
            :loading="loading"
            actions-end
            @search="search"
            @reset="resetFilters"
          >
            <el-date-picker
              v-model="range"
              class="date-filter"
              type="daterange"
              value-format="YYYY-MM-DD"
              start-placeholder="开始日期"
              end-placeholder="结束日期"
              :clearable="false"
              aria-label="呼叫日期区间"
              @change="resetPage"
            />
            <el-select
              v-model="channelFilter"
              clearable
              placeholder="全部渠道"
              aria-label="来源渠道"
              @change="resetPage"
            >
              <el-option label="语音电话" value="VOICE" />
              <el-option label="客服转接" value="CUSTOMER" />
            </el-select>
            <el-button
              :type="shiftOnly ? 'primary' : 'default'"
              :plain="!shiftOnly"
              @click="toggleThisShift"
              >本班次</el-button
            >
            <el-select
              v-model="callStatus"
              clearable
              placeholder="全部登记状态"
              aria-label="登记状态"
              @change="resetPage"
            >
              <el-option label="待登记" value="WAITING" /><el-option
                label="已登记"
                value="REGISTERED"
              /><el-option label="已忽略" value="IGNORED" />
            </el-select>
            <el-input
              v-model="keywordInput"
              class="app-filter-keyword"
              clearable
              maxlength="100"
              placeholder="号码 / 工单 / 来电方"
              aria-label="通信检索关键词"
              @clear="search"
              @keyup.enter="search"
            />
            <el-tag v-if="shiftOnly" closable @close="toggleThisShift">本班次</el-tag>
            <el-tag v-if="numberDrilldown" closable @close="search">
              {{
                numberDrilldown.missingNumber
                  ? '未提供号码'
                  : `精确号码：${numberDrilldown.contactNumber}`
              }}
            </el-tag>
            <template #actions>
              <el-button :icon="DataAnalysis" @click="statsVisible = true">语音统计</el-button>
              <el-button type="primary" :icon="Search" :loading="loading" @click="search"
                >查询</el-button
              >
              <el-button @click="resetFilters">重置</el-button>
              <el-button
                :icon="Refresh"
                circle
                title="刷新"
                aria-label="刷新"
                :loading="loading"
                @click="loadCalls()"
              />
            </template>
          </AppFilterBar>
        </template>

        <DutyComplaintsPanel
          v-if="tab === 'COMPLAINTS'"
          ref="complaintsPanel"
          :focus="complaintFocus"
          :complaint-id="complaintId"
        />
        <DutyTransferPanel
          v-else-if="tab === 'TRANSFER'"
          ref="transferPanel"
          :initial-status="String(route.query.transferStatus || '')"
          :initial-mine="route.query.transferMine === '1'"
          :task-id="transferTaskId"
        />
        <DutyDirectoryPanel
          v-else-if="tab === 'DIRECTORY' && canViewDirectory"
          @call="handleDirectoryCall"
          @bulk="handleDirectoryBulk"
        />
        <template v-else-if="isCallTab">
          <div class="table-body">
            <el-table v-loading="loading" :data="calls" row-key="callId" height="100%">
              <el-table-column v-if="authStore.includeChildren" label="所属机构" min-width="100">
                <template #default="{ row }">{{
                  authStore.userInfo?.orgOptions.find((org) => org.orgId === row.orgId)?.orgName ??
                  '—'
                }}</template>
              </el-table-column>
              <el-table-column label="所属班次" width="96">
                <template #default="{ row }">
                  <span class="shift-capsule">{{ row.shiftName || '未匹配班次' }}</span>
                  <small v-if="row.shiftDate" class="shift-date">{{ row.shiftDate }}</small>
                </template>
              </el-table-column>
              <el-table-column label="来电方 / 号码" min-width="150">
                <template #default="{ row }">
                  <div class="call-party">
                    <strong>{{ row.callerName || '-' }}</strong>
                    <span>{{ row.workOrderNo || row.contactNumber || '—' }} </span><span
                      v-if="row.workOrderNo && row.contactNumber"
                      >{{ row.contactNumber }}</span
                    >
                    <span v-if="compact">{{ formatDateTime(row.callTime) }}</span>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="类型 / 来源" width="110">
                <template #default="{ row }">
                  <el-tag size="small" effect="plain" :type="directionTagType(row)">{{
                    directionLabel(row)
                  }}</el-tag>
                  <small class="category-line"
                    >{{ callCategoryLabel(row) }} · {{ intakeModeLabel(row) }}</small
                  >
                </template>
              </el-table-column>
              <el-table-column label="摘要" min-width="180" show-overflow-tooltip>
                <template #default="{ row }">
                  <span>{{ row.callSummary || '-' }}</span>
                  <small v-if="row.channel === 'VOICE'" class="media-flags">
                    <span v-if="row.recordingRef" class="flag">录音</span>
                    <span v-if="row.aiSummary" class="flag">已转写</span>
                  </small>
                </template>
              </el-table-column>
              <el-table-column v-if="!compact" label="受理 / 时间" width="206">
                <template #default="{ row }">
                  <div class="call-meta">
                    <span>{{ row.receiverName || '-' }}</span>
                    <small>{{ formatDateTime(row.callTime) }}</small>
                    <small v-if="row.durationSeconds">{{
                      formatDuration(row.durationSeconds)
                    }}</small>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="状态" width="96" align="center">
                <template #default="{ row }">
                  <AppStatusTag
                    :status="callStatusLabel(row)"
                    :type="callStatusTagType(row)"
                  />
                </template>
              </el-table-column>
              <el-table-column label="操作" width="186" fixed="right" align="center">
                <template #default="{ row }">
                  <div class="row-actions">
                    <template v-if="row.callStatus === 'WAITING' && canRegister">
                      <el-button
                        link
                        type="primary"
                        size="small"
                        :icon="Phone"
                        @click="openRegister(row)"
                        >登记值守记录</el-button
                      >
                      <el-dropdown trigger="click">
                        <el-button link type="primary" size="small"
                          >分流<el-icon aria-hidden="true"><ArrowDown /></el-icon></el-button
                        >
                        <template #dropdown>
                          <el-dropdown-menu>
                            <el-dropdown-item @click="transferToComplaint(row)"
                              >转投诉工单</el-dropdown-item
                            >
                            <el-dropdown-item
                              v-if="authStore.hasPermission('emg:duty:transfer:dispatch')"
                              @click="transferToTransfer(row)"
                              >转接咨诉</el-dropdown-item
                            >
                            <el-dropdown-item divided @click="ignoreCall(row)">忽略</el-dropdown-item>
                          </el-dropdown-menu>
                        </template>
                      </el-dropdown>
                    </template>
                    <el-button
                      v-else-if="row.recordId && authStore.hasPermission('emg:duty:record:list')"
                      link
                      type="primary"
                      size="small"
                      :icon="View"
                      @click="viewRecord(row.recordId)"
                      >查看记录</el-button
                    >
                    <el-button
                      v-else-if="canSupplementCallRow(row)"
                      link
                      type="primary"
                      size="small"
                      :icon="Phone"
                      @click="openRegister(row)"
                      >补登记录</el-button
                    >
                    <span v-else-if="row.callStatus === 'IGNORED'" class="muted">已忽略</span>
                    <el-dropdown
                      v-if="row.channel === 'VOICE' || canDeleteCallRow(row)"
                      trigger="click"
                    >
                      <el-button link type="primary" size="small"
                        >更多<el-icon aria-hidden="true"><ArrowDown /></el-icon></el-button
                      >
                      <template #dropdown>
                        <el-dropdown-menu>
                          <el-dropdown-item
                            v-if="row.channel === 'VOICE'"
                            @click="openVoiceDetail(row.callId)"
                            >详情 / 录音</el-dropdown-item
                          >
                          <el-dropdown-item
                            v-if="canDeleteCallRow(row)"
                            divided
                            @click="removeCall(row)"
                            >删除</el-dropdown-item
                          >
                        </el-dropdown-menu>
                      </template>
                    </el-dropdown>
                  </div>
                </template>
              </el-table-column>
              <template #empty>
                <AppEmptyState compact description="暂无通话记录" />
              </template>
            </el-table>
          </div>
        </template>
        <template v-if="isCallTab" #footer>
          <AppPagination
            v-model:page="page"
            v-model:page-size="pageSize"
            :total="total"
            @change="loadCalls"
          >
            语音电话与客服转接统一流水；投诉在「客服工单」办理，其他来电可通过信息记录追溯
          </AppPagination>
        </template>
      </AppWorkspaceCard>
    </div>

    <DutyVoiceStatsDrawer
      v-model="statsVisible"
      :detail-range="range"
      @details="openVoiceDetails"
    />

    <DutyIncomingPopup
      :call="popupCall"
      :detail="popupDetail"
      :transcribing="transcribing"
      :registering="popupRegistering"
      :can-call="canCall"
      :can-register="canRegister"
      :read-only="authStore.readOnly"
      :now="now"
      @answer="handleAnswer"
      @hangup="handleHangup"
      @transcribe="handleTranscribe"
      @register="handlePopupRegister"
      @to-complaint="handlePopupToComplaint"
      @to-transfer="handlePopupToTransfer"
      @close="closePopup"
    />

    <DutyVoiceDetailDrawer
      v-model="detailVisible"
      :call-id="detailCallId"
      :can-transcribe="canCall"
      :can-register="canRegister"
      :can-call="canCall"
      :read-only="authStore.readOnly"
      @transcribed="loadCalls"
      @bring-to-register="handleBringToRegister"
      @call-back="handleCallBack"
    />

    <el-dialog
      v-model="registerVisible"
      :title="
        manual
          ? '手工补录'
          : activeCall && isUnrecordedDispatcherCall(activeCall)
            ? '补登值守记录'
            : '登记来电'
      "
      width="min(560px, 94vw)"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <div class="dialog-body">
        <div v-if="activeCall" class="call-card">
          <div>
            <strong>{{ form.callerName.trim() || activeCall.callerName || '-' }}</strong>
            <span>{{ activeCall.workOrderNo || activeCall.contactNumber || '-' }}</span>
          </div>
          <small>
            {{ formatDateTime(activeCall.callTime) }} ·
            {{ activeCall.channel === 'VOICE' ? `语音电话（${callDirectionLabel(activeCall.callDirection)}）` : '客服转接' }}
          </small>
        </div>
        <el-form label-position="top">
          <template v-if="manual">
            <p class="auto-fill">
              补录仅保存本地语音来电，不向外部系统回传；客服转办或投诉工单请前往「投诉工单」页签登记。
            </p>
            <div class="form-grid">
              <el-form-item label="来源渠道" required>
                <el-select v-model="manualForm.channel" class="full-width" disabled>
                  <el-option label="语音电话" value="VOICE" />
                </el-select>
              </el-form-item>
              <el-form-item label="来电时间（北京时间）" required>
                <el-date-picker
                  v-model="manualForm.callTime"
                  type="datetime"
                  value-format="YYYY-MM-DD HH:mm:ss"
                  class="full-width"
                />
              </el-form-item>
              <el-form-item label="来电方"
                ><el-input v-model="manualForm.callerName" maxlength="100"
              /></el-form-item>
              <el-form-item label="来电号码" required
                ><el-input v-model="manualForm.contactNumber" maxlength="50"
              /></el-form-item>
            </div>
          </template>
          <div v-if="!manual" class="form-grid">
            <el-form-item label="对方称呼 / 来电方">
              <el-input
                v-model="form.callerName"
                maxlength="100"
                placeholder="自动带出，可按需补充联系人姓名或单位"
              />
            </el-form-item>
            <el-form-item label="受理分类" required>
              <el-select v-model="form.category" class="full-width"
                ><el-option
                  v-for="(label, value) in dutyCallCategories"
                  :key="value"
                  :label="label"
                  :value="value"
              /></el-select>
            </el-form-item>
          </div>
          <el-form-item v-else label="受理分类" required>
            <el-select v-model="form.category" class="full-width"
              ><el-option
                v-for="(label, value) in dutyCallCategories"
                :key="value"
                :label="label"
                :value="value"
            /></el-select>
          </el-form-item>
          <el-form-item label="通话摘要 / 受理内容" required>
            <el-input
              v-model="form.summary"
              type="textarea"
              :rows="4"
              maxlength="500"
              show-word-limit
              placeholder="边接听边记录或补登通话要点，保存后自动同步到信息记录"
            />
          </el-form-item>
          <div class="form-grid">
            <el-form-item label="信息台账责任人">
              <el-select v-model="form.assigneeId" clearable class="full-width" placeholder="可选">
                <el-option
                  v-for="user in users"
                  :key="user.userId"
                  :label="user.nickName"
                  :value="user.userId"
                />
              </el-select>
            </el-form-item>
            <el-form-item label="重点关注">
              <el-switch
                v-model="form.focusFlag"
                @change="() => { if (form.focusFlag) form.directClose = false }"
              />
            </el-form-item>
          </div>
          <el-form-item v-if="form.category !== 'COMPLAINT'" label="当场直接办结">
            <el-switch v-model="form.directClose" :disabled="form.focusFlag" />
            <span class="muted" style="margin-left: 8px; font-size: 12px">
              {{ form.focusFlag ? '重点关注事项需走复核流程' : '普通咨询或已现场答复的可直接闭环（免复核）' }}
            </span>
          </el-form-item>
        </el-form>
        <p class="auto-fill">
          记录人和所属班次由系统自动填写。{{
            form.category === 'COMPLAINT'
              ? '保存后生成投诉工单，承办人由负责人在工单中分派。'
              : form.directClose && !form.focusFlag
                ? '保存后同步生成信息记录并直接办结。'
                : '保存后同步生成信息记录。'
          }}
        </p>
      </div>
      <template #footer>
        <el-button @click="closeRegister">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="saveRegister">登记并同步</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.comm-body {
  gap: var(--space-2);
}

.comm-page {
  gap: var(--space-3);
}

.call-table-toolbar {
  padding: 10px 16px 0;
  margin-bottom: 8px;
}

.date-filter {
  width: 220px;
}

.comm-filter :deep(.el-date-editor--daterange) {
  width: 220px;
}

.comm-filter :deep(.el-select) {
  width: 120px;
}

.comm-filter :deep(.el-input.app-filter-keyword) {
  width: 160px;
}

.table-body {
  flex: 1;
  min-height: 0;
  padding: 0 16px;
}

.call-meta {
  display: flex;
  align-items: baseline;
  gap: 6px;
  line-height: 1.4;
  white-space: nowrap;
}

.call-meta span {
  color: var(--ink-2);
  font-size: 12.5px;
}

.call-meta small {
  color: var(--ink-4);
  font-size: 11.5px;
  white-space: nowrap;
}

.category-line {
  display: block;
  margin-top: 2px;
  overflow: hidden;
  color: var(--ink-4);
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  white-space: nowrap;
}

.row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.call-party {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.call-party strong {
  color: var(--ink-2);
  font-size: 13px;
  font-weight: 500;
}

.call-party span {
  color: var(--ink-4);
  font-size: 12px;
}

.shift-capsule {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--brand-soft, var(--primary-soft-2));
  color: var(--brand);
  font-size: 12px;
  white-space: nowrap;
}

.shift-date {
  display: block;
  margin-top: 2px;
  color: var(--ink-4);
  font-size: 11px;
}

.media-flags {
  display: inline-flex;
  gap: 6px;
  margin-left: 6px;
  vertical-align: middle;
}

.media-flags .flag {
  padding: 0 4px;
  border-radius: 3px;
  background: var(--brand-soft, var(--primary-soft-2));
  color: var(--brand);
  font-size: 11px;
}

.footer-right {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.call-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
  padding: 10px 12px;
  border: 1px solid var(--line-2);
  border-radius: 7px;
  background: var(--surface-tint);
}

.call-card div {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.call-card span,
.call-card small {
  color: var(--ink-4);
  font-size: 12px;
}

.form-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 120px;
  gap: 16px;
}

.full-width {
  width: 100%;
}

.auto-fill {
  margin: 0;
  color: var(--ink-4);
  font-size: 12px;
}

@media (max-width: 900px) {
  .comm-page {
    height: auto;
    min-height: 100%;
  }

  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
