<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import DutyComplaintsPanel from './DutyComplaintsPanel.vue'
import DutyDirectoryPanel from './DutyDirectoryPanel.vue'
import DutyVoiceStatsDrawer from './DutyVoiceStatsDrawer.vue'
import DutyCommBar from './components/DutyCommBar.vue'
import DutyActiveCalls from './components/DutyActiveCalls.vue'
import DutyIncomingPopup from './components/DutyIncomingPopup.vue'
import DutyVoiceDetailDrawer from './components/DutyVoiceDetailDrawer.vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { DataAnalysis, Phone, Plus, Refresh, Search, View } from '@element-plus/icons-vue'
import {
  getDutyAssigneeOptions,
  ignoreDutyCall,
  listDutyCalls,
  recordManualDutyCall,
  registerDutyCall,
} from '@/api/duty'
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
import AppPagination from '@/components/common/AppPagination.vue'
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
const loading = ref(false)
const tab = ref<DutyCallChannel | 'COMPLAINTS' | 'DIRECTORY'>('VOICE')
const activeChannel = ref<DutyCallChannel>('VOICE')
const complaintFocus = ref<string>()
const range = ref<[string, string]>([daysAgo(29), today()])
const keywordInput = ref('')
const keyword = ref('')
const statsVisible = ref(false)
const numberDrilldown = ref<Pick<DutyVoiceDrilldown, 'contactNumber' | 'missingNumber'>>()
const callStatus = ref<string>()
const page = ref(1)
const total = ref(0)
const pageSize = 20
let sequence = 0
const calls = ref<DutyCall[]>([])
const users = ref<UserOption[]>([])

const registerVisible = ref(false)
const activeCall = ref<DutyCall>()
const manual = ref(false)
const manualForm = reactive({ callTime: '', callerName: '', contactNumber: '', workOrderNo: '' })
const submitting = ref(false)
const form = reactive({
  summary: '',
  category: 'OTHER' as DutyCallCategory,
  assigneeId: undefined as number | undefined,
  focusFlag: false,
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

const canViewDirectory = computed(() => authStore.hasPermission('emg:duty:directory:list'))
const isCallTab = computed(() => tab.value === 'VOICE' || tab.value === 'CUSTOMER')

/* ------------------------------------------------------- 融合语音调度状态 */
const voiceMode = ref<VoiceIntegrationMode>()
const activeCalls = ref<VoiceCall[]>([])
const popupCall = ref<VoiceCall | null>(null)
const popupDetail = ref<VoiceDetail | null>(null)
const transcribing = ref(false)
const detailVisible = ref(false)
const detailCallId = ref<number | null>(null)
const now = ref(Date.now())
let pollTimer: number | undefined
let clockTimer: number | undefined
let simulateBusy = false

watch(canViewDirectory, (allowed) => {
  if (!allowed && tab.value === 'DIRECTORY') {
    tab.value = 'VOICE'
    changeTab()
  }
})

onMounted(() => {
  const tabQuery = String(route.query.tab || '')
  const allowed =
    ['VOICE', 'CUSTOMER', 'COMPLAINTS'].includes(tabQuery) ||
    (tabQuery === 'DIRECTORY' && canViewDirectory.value)
  if (allowed) {
    tab.value = tabQuery as typeof tab.value
    changeTab()
  }
  void loadCalls()
  void loadVoiceMode()
  void loadActive()
  startRealtime()
  document.addEventListener('visibilitychange', onVisibilityChange)
})

onBeforeUnmount(() => {
  stopRealtime()
  document.removeEventListener('visibilitychange', onVisibilityChange)
})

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
    if (document.hidden || tab.value !== 'VOICE') return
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
  if (tab.value === 'VOICE') void loadActive()
}

async function loadVoiceMode() {
  try {
    voiceMode.value = await getVoiceIntegrationMode()
  } catch {
    voiceMode.value = undefined
  }
}

async function loadActive() {
  if (!canMonitor.value && !canCall.value) {
    activeCalls.value = []
    return
  }
  try {
    activeCalls.value = await listActiveVoiceCalls()
    syncPopup(activeCalls.value)
  } catch {
    activeCalls.value = []
  }
}

/** 弹屏跟随在线通话状态：被他人接听/挂断后同步状态，结束后关闭 */
function syncPopup(list: VoiceCall[]) {
  const current = popupCall.value
  if (!current) return
  const latest = list.find((item) => item.callId === current.callId)
  if (!latest) {
    popupCall.value = null
    popupDetail.value = null
    return
  }
  popupCall.value = latest
}

async function refreshAfterAction() {
  await Promise.all([loadActive(), loadCalls()])
}

/* ------------------------------------------------------------------ 外呼 */
async function handleDial(payload: { targetName: string; contactNumber: string; note?: string }) {
  try {
    await dialVoiceCall(payload)
    ElMessage.success(
      voiceMode.value?.fusionCommMode === 'LIVE'
        ? '外呼已发起'
        : '模拟外呼已创建，未真实拨号',
    )
    await refreshAfterAction()
  } catch {
    /* 请求层统一提示 */
  }
}

async function handleConference(payload: { topic: string; participants: VoiceParticipant[] }) {
  try {
    await createVoiceConference(payload)
    ElMessage.success('多人会议已发起，可在在线通话中查看')
    await refreshAfterAction()
  } catch {
    /* 请求层统一提示 */
  }
}

async function handleGroupCall(payload: {
  topic: string
  announcement?: string
  participants: VoiceParticipant[]
}) {
  try {
    await createVoiceGroupCall(payload)
    ElMessage.success('电话群呼已发起，可在在线通话中查看')
    await refreshAfterAction()
  } catch {
    /* 请求层统一提示 */
  }
}

async function handleSimulate() {
  if (!canCall.value || simulateBusy) return
  simulateBusy = true
  try {
    const call = await simulateInboundCall({ reason: '通信受理模拟演练：司乘咨询通行政策' })
    popupCall.value = call
    popupDetail.value = null
    ElMessage.success('模拟来电已创建，未接入真实语音网关')
    await refreshAfterAction()
  } catch {
    /* 请求层统一提示 */
  } finally {
    simulateBusy = false
  }
}

async function handleAnswer(callId: number) {
  try {
    const call = await answerVoiceCall(callId)
    if (popupCall.value?.callId === callId) popupCall.value = call
    await refreshAfterAction()
  } catch {
    /* 请求层统一提示 */
  }
}

async function handleHangup(callId: number) {
  try {
    await hangupVoiceCall(callId)
    if (popupCall.value?.callId === callId) closePopup()
    await refreshAfterAction()
  } catch {
    /* 请求层统一提示 */
  }
}

async function handleControl(payload: {
  callId: number
  action: VoiceControlAction
  remark?: string
}) {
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
  const scope = authStore.scopeVersion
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
    closePopup()
    await refreshAfterAction()
  } catch {
    /* 请求层统一提示 */
  }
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

/* ----------------------------------------------------------- 通讯录联动 */
async function handleDirectoryCall(payload: { name: string; phone: string }) {
  switchToVoice()
  await handleDial({ targetName: payload.name, contactNumber: payload.phone })
}

async function handleDirectoryBulk(payload: {
  kind: 'conference' | 'group'
  participants: VoiceParticipant[]
}) {
  switchToVoice()
  const topic = `通讯录快捷${payload.kind === 'conference' ? '会议' : '群呼'}（${payload.participants.length} 人）`
  if (payload.kind === 'conference') {
    await handleConference({ topic, participants: payload.participants })
  } else {
    await handleGroupCall({ topic, participants: payload.participants })
  }
}

function switchToVoice() {
  tab.value = 'VOICE'
  activeChannel.value = 'VOICE'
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
  callStatus.value = undefined
  keywordInput.value = ''
  numberDrilldown.value = undefined
  search()
}

function changeTab() {
  closeRegister()
  numberDrilldown.value = undefined
  if (tab.value === 'COMPLAINTS' || tab.value === 'DIRECTORY') {
    ++sequence
    loading.value = false
    return
  }
  complaintFocus.value = undefined
  activeChannel.value = tab.value
  resetPage()
  if (tab.value === 'VOICE') void loadActive()
}

function resetPage() {
  page.value = 1
  void loadCalls()
}

async function loadCalls() {
  if (!isCallTab.value) return
  const version = ++sequence
  loading.value = true
  try {
    const [date, endDate] = range.value
    const data = await listDutyCalls({
      channel: activeChannel.value,
      date,
      endDate,
      keyword: keyword.value,
      callStatus: callStatus.value,
      ...numberDrilldown.value,
      page: page.value,
      size: pageSize,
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
  form.summary = call?.callSummary || ''
  form.category =
    call?.eventCategory ??
    (manual.value && activeChannel.value === 'CUSTOMER' ? 'COMPLAINT' : 'OTHER')
  form.assigneeId = undefined
  form.focusFlag = false
  Object.assign(manualForm, {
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
  if (
    isManual &&
    (!manualForm.callTime ||
      (!manualForm.contactNumber.trim() &&
        (activeChannel.value !== 'CUSTOMER' || !manualForm.workOrderNo.trim())))
  ) {
    ElMessage.warning('请选择来电时间，并填写来电号码或客服工单号')
    return
  }
  submitting.value = true
  const scope = authStore.scopeVersion
  try {
    const registration = {
      callSummary: form.summary.trim(),
      eventCategory: form.category,
      assigneeId: form.assigneeId,
      focusFlag: form.focusFlag,
    }
    const record = call
      ? await registerDutyCall(call.callId, registration)
      : await recordManualDutyCall({ channel: activeChannel.value, ...manualForm, registration })
    if (scope !== authStore.scopeVersion) return
    ElMessage.success(
      form.category === 'COMPLAINT'
        ? '已生成投诉工单并同步信息台账'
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
</script>

<template>
  <section class="comm-page app-page--fixed">
    <AppPageHeader
      title="通信受理"
      :description="
        tab === 'DIRECTORY'
          ? '按机构范围查找企业人员，在个人通讯录中保存常用联络方式'
          : '统一查询来电与客服转办，登记后自动同步信息台账'
      "
    >
      <template #actions>
        <el-button
          v-if="canRegister && isCallTab"
          type="primary"
          :icon="Plus"
          @click="openRegister()"
          >手工补录</el-button
        >
        <el-button v-if="tab === 'VOICE'" :icon="DataAnalysis" @click="statsVisible = true">
          语音统计
        </el-button>
      </template>
    </AppPageHeader>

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
        :read-only="authStore.readOnly"
        :now="now"
        @answer="handleAnswer"
        @hangup="handleHangup"
        @control="handleControl"
      />

      <AppWorkspaceCard :padded="false">
        <template #tabs>
          <el-tabs v-model="tab" class="channel-tabs" @tab-change="changeTab">
            <el-tab-pane label="语音记录" name="VOICE" />
            <el-tab-pane label="客服受理" name="CUSTOMER" />
            <el-tab-pane label="投诉工单" name="COMPLAINTS" />
            <el-tab-pane v-if="canViewDirectory" label="通讯录" name="DIRECTORY" />
          </el-tabs>
        </template>
        <template v-if="isCallTab" #toolbar>
          <div class="call-filters">
            <el-date-picker
              v-model="range"
              class="date-filter"
              type="daterange"
              value-format="YYYY-MM-DD"
              start-placeholder="开始日期"
              end-placeholder="结束日期"
              :clearable="false"
              @change="resetPage"
            />
            <el-select
              v-model="callStatus"
              clearable
              placeholder="全部登记状态"
              aria-label="登记状态"
              style="width: 140px"
              @change="resetPage"
            >
              <el-option label="待登记" value="WAITING" /><el-option
                label="已登记"
                value="REGISTERED"
              /><el-option label="已忽略" value="IGNORED" />
            </el-select>
            <el-input
              v-model="keywordInput"
              clearable
              maxlength="100"
              placeholder="号码 / 工单 / 来电方"
              aria-label="通信检索关键词"
              style="width: 205px"
              @clear="search"
              @keyup.enter="search"
            />
            <el-button type="primary" plain :icon="Search" @click="search">查询</el-button>
            <el-button @click="resetFilters">重置</el-button>
            <el-tag v-if="numberDrilldown" closable @close="search">
              {{
                numberDrilldown.missingNumber
                  ? '未提供号码'
                  : `精确号码：${numberDrilldown.contactNumber}`
              }}
            </el-tag>
          </div>
        </template>

        <DutyComplaintsPanel v-if="tab === 'COMPLAINTS'" :focus="complaintFocus" />
        <DutyDirectoryPanel
          v-else-if="tab === 'DIRECTORY' && canViewDirectory"
          @call="handleDirectoryCall"
          @bulk="handleDirectoryBulk"
        />
        <template v-else-if="isCallTab"
          ><div class="table-body">
            <el-table v-loading="loading" :data="calls" row-key="callId" height="100%" stripe>
              <el-table-column v-if="authStore.includeChildren" label="所属机构" min-width="130">
                <template #default="{ row }">{{
                  authStore.userInfo?.orgOptions.find((org) => org.orgId === row.orgId)?.orgName ??
                  '—'
                }}</template>
              </el-table-column>
              <el-table-column v-if="!compact" label="呼入时间" width="145">
                <template #default="{ row }">{{ formatDateTime(row.callTime) }}</template>
              </el-table-column>
              <el-table-column label="来电方 / 号码" min-width="190">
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
              <el-table-column label="方向 / 类型" width="112">
                <template #default="{ row }">
                  <el-tag size="small" effect="plain" :type="directionTagType(row)">{{
                    directionLabel(row)
                  }}</el-tag>
                </template>
              </el-table-column>
              <el-table-column label="分类 / 来源" width="118">
                <template #default="{ row }">
                  <div>
                    {{
                      row.eventCategory
                        ? dutyCallCategories[row.eventCategory as DutyCallCategory]
                        : '未分类'
                    }}
                  </div>
                  <small>{{
                    row.intakeMode === 'MANUAL'
                      ? '手工补录'
                      : row.intakeMode === 'DEMO'
                        ? '初始化数据'
                        : row.intakeMode === 'SIMULATED'
                          ? '模拟演练'
                          : row.intakeMode === 'EXTERNAL' || row.intakeMode === 'IMPORT'
                            ? '外部接入'
                            : '既有记录'
                  }}</small>
                </template>
              </el-table-column>
              <el-table-column label="摘要" min-width="190" show-overflow-tooltip>
                <template #default="{ row }">
                  <div>{{ row.callSummary || '-' }}</div>
                  <small v-if="row.channel === 'VOICE'" class="media-flags">
                    <span v-if="row.recordingRef" class="flag">录音</span>
                    <span v-if="row.aiSummary" class="flag">已转写</span>
                  </small>
                </template>
              </el-table-column>
              <el-table-column v-if="!compact" label="受理人" width="85">
                <template #default="{ row }">{{ row.receiverName || '-' }}</template>
              </el-table-column>
              <el-table-column v-if="!compact" label="时长" width="80" align="center">
                <template #default="{ row }">{{
                  row.durationSeconds ? formatDuration(row.durationSeconds) : '—'
                }}</template>
              </el-table-column>
              <el-table-column label="状态" width="92">
                <template #default="{ row }">
                  <el-tag
                    :type="
                      row.callStatus === 'WAITING'
                        ? 'danger'
                        : row.callStatus === 'IGNORED'
                          ? 'info'
                          : 'success'
                    "
                    effect="light"
                  >
                    {{
                      row.callStatus === 'WAITING'
                        ? '待登记'
                        : row.callStatus === 'IGNORED'
                          ? '已忽略'
                          : '已登记'
                    }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="操作" width="210" fixed="right" align="center">
                <template #default="{ row }">
                  <template v-if="row.callStatus === 'WAITING' && canRegister">
                    <el-button
                      link
                      type="primary"
                      size="small"
                      :icon="Phone"
                      @click="openRegister(row)"
                      >登记</el-button
                    >
                    <el-button link type="info" size="small" @click="ignoreCall(row)"
                      >忽略</el-button
                    >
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
                  <span v-else-if="row.callStatus === 'IGNORED'" class="muted">已忽略</span>
                  <el-button
                    v-if="row.channel === 'VOICE'"
                    link
                    type="primary"
                    size="small"
                    @click="openVoiceDetail(row.callId)"
                    >详情 / 录音</el-button
                  >
                </template>
              </el-table-column>
            </el-table>
          </div>
        </template>
        <template v-if="isCallTab" #footer>
          <span>投诉在「投诉工单」办理，其他来电可通过信息记录追溯</span>
          <div class="footer-right">
            <el-button :icon="Refresh" circle text title="刷新" @click="loadCalls" />
            <AppPagination
              v-model:page="page"
              :page-size="pageSize"
              :total="total"
              layout="total, prev, pager, next"
              @change="loadCalls"
            />
          </div>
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
      :can-call="canCall"
      :can-register="canRegister"
      :read-only="authStore.readOnly"
      :now="now"
      @answer="handleAnswer"
      @hangup="handleHangup"
      @transcribe="handleTranscribe"
      @register="handlePopupRegister"
      @close="closePopup"
    />

    <DutyVoiceDetailDrawer
      v-model="detailVisible"
      :call-id="detailCallId"
      :can-transcribe="canCall"
      :read-only="authStore.readOnly"
      @transcribed="loadCalls"
    />

    <el-dialog
      v-model="registerVisible"
      :title="manual ? '手工补录' : '登记来电'"
      width="min(560px, 94vw)"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <div class="dialog-body">
        <div v-if="activeCall" class="call-card">
          <div>
            <strong>{{ activeCall.callerName || '-' }}</strong>
            <span>{{ activeCall.workOrderNo || activeCall.contactNumber || '-' }}</span>
          </div>
          <small>
            {{ formatDateTime(activeCall.callTime) }} ·
            {{ activeCall.channel === 'VOICE' ? '语音记录' : '客服受理' }}
          </small>
        </div>
        <el-form label-position="top">
          <template v-if="manual">
            <p class="auto-fill">
              当前渠道：{{
                activeChannel === 'VOICE' ? '语音记录' : '客服受理'
              }}。补录只保存本地，不向外部系统回传。
            </p>
            <div class="form-grid">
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
              <el-form-item label="来电号码" :required="activeChannel === 'VOICE'"
                ><el-input v-model="manualForm.contactNumber" maxlength="50"
              /></el-form-item>
              <el-form-item v-if="activeChannel === 'CUSTOMER'" label="客服工单号"
                ><el-input v-model="manualForm.workOrderNo" maxlength="100"
              /></el-form-item>
            </div>
          </template>
          <el-form-item label="受理分类" required>
            <el-select v-model="form.category" class="full-width"
              ><el-option
                v-for="(label, value) in dutyCallCategories"
                :key="value"
                :label="label"
                :value="value"
            /></el-select>
          </el-form-item>
          <el-form-item label="来电摘要 / 受理内容" required>
            <el-input
              v-model="form.summary"
              type="textarea"
              :rows="4"
              maxlength="500"
              show-word-limit
              placeholder="边接听边记录，登记后自动同步到信息记录"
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
              <el-switch v-model="form.focusFlag" />
            </el-form-item>
          </div>
        </el-form>
        <p class="auto-fill">
          记录人和所属班次由系统自动填写。{{
            form.category === 'COMPLAINT'
              ? '保存后生成投诉工单，承办人由负责人在工单中分派。'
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

.call-filters {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.comm-page {
  gap: var(--space-3);
}

.date-filter {
  width: 250px;
}

.channel-tabs :deep(.el-tabs__header) {
  margin: 0;
}

.channel-tabs :deep(.el-tabs__nav-wrap::after) {
  display: none;
}

.table-body {
  flex: 1;
  min-height: 0;
  padding: 0 16px;
}

.table-body :deep(.el-table th.el-table__cell) {
  height: 42px;
  color: var(--ink-3);
  font-size: 12px;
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

.media-flags {
  display: inline-flex;
  gap: 6px;
  margin-top: 2px;
}

.media-flags .flag {
  padding: 0 4px;
  border-radius: 3px;
  background: var(--brand-soft, #eef6ff);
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
  background: #f7fafb;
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
