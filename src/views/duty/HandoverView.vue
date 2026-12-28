<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox, type UploadRequestOptions } from 'element-plus'
import {
  ChatDotRound,
  Delete,
  Download,
  Plus,
  Printer,
  Refresh,
  RefreshLeft,
  Search,
  TrendCharts,
  Upload,
  User,
  View,
} from '@element-plus/icons-vue'
import {
  addDutyHandoverItem,
  assignDutyHandoverItem,
  closeDutyHandoverItem,
  confirmDutyHandover,
  createDutyHandoverDraft,
  decideDutyHandover,
  deleteDutyHandoverDraft,
  downloadDutyHandoverAttachment,
  getDutyHandover,
  getDutyHandoverAssigneeOptions,
  getDutyHandoverLeaderCandidates,
  getDutyHandoverShiftContext,
  getDutyHandoverStats,
  getDutyPendingShifts,
  pageDutyHandovers,
  pageDutyHandoverTracking,
  resyncDutyHandover,
  submitDutyHandover,
  submitDutyHandoverFeedback,
  uploadDutyHandoverAttachment,
  withdrawDutyHandover,
} from '@/api/duty'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppTableToolbar from '@/components/common/AppTableToolbar.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import { getSourceLabel, getStatusLabel } from '@/config/duty'
import { formatDateTime } from '@/utils/format'

type HandoverItemLike = {
  source: DutyHandoverItem['source'] | 'CALL'
  recordId: number | null
  sourceRefId: number | null
  manualFlag: boolean
  /** 待登记来电以 WAITING 标记状态 */
  recordStatus: string | null
}

const PATROL_TODO_STATUS: Record<string, string> = {
  TODO: '待执行',
  NORMAL: '已执行',
  RECTIFYING: '整改中',
  ACCEPTED: '已验收',
}
const CALL_STATUS_LABELS: Record<string, string> = {
  WAITING: '待登记',
  REGISTERED: '已登记',
}
const ASSURANCE_STATUS_LABELS: Record<string, string> = {
  ASSIGNED: '已派发',
  IN_PROGRESS: '处理中',
  PENDING_ACCEPT: '待验收',
  RETURNED: '已退回',
  COMPLETED: '已完成',
  ACCEPTED: '已验收',
  CANCELLED: '已取消',
}
const TRANSFER_STATUS_LABELS: Record<string, string> = {
  PENDING_APPROVAL: '待审批',
  RETURNED: '已退回',
  ASSIGNED: '待处理',
  IN_PROGRESS: '处理中',
  RESOLVED: '已解决',
  CLOSED: '已闭环',
  CANCELLED: '已取消',
}
const COMPLAINT_STATUS_LABELS: Record<string, string> = {
  ACCEPTED: '已受理',
  ASSIGNED: '已分派',
  INVESTIGATING: '核查中',
  RESOLVED: '待反馈',
  CLOSED: '已闭环',
  CANCELLED: '已取消',
}
const DOCUMENT_STATUS_LABELS: Record<string, string> = {
  DRAFT: '草稿',
  PENDING_APPROVAL: '待审批',
  APPROVED: '已审批',
  DISTRIBUTED: '已分发',
  RETURNED: '已退回',
  ARCHIVED: '已归档',
  CANCELLED: '已取消',
}

/** 已到时未执行的巡查任务也会进交接单：来源是巡查且没有台账记录，用任务ID回指。 */
function isPatrolTodo(item: HandoverItemLike) {
  return item.source === 'PATROL' && !item.recordId && !!item.sourceRefId
}

function itemSourceLabel(item: HandoverItemLike) {
  if (item.manualFlag) return '手工补充'
  return isPatrolTodo(item) ? '待巡查' : getSourceLabel(item.source)
}

function itemStatusLabel(item: HandoverItemLike) {
  if (item.source === 'CALL' && item.recordStatus === 'WAITING') return '待登记'
  return isPatrolTodo(item)
    ? (PATROL_TODO_STATUS[item.recordStatus ?? ''] ?? item.recordStatus ?? '-')
    : getStatusLabel(item.recordStatus)
}
import { useAuthStore } from '@/stores/auth'
import { printDocument } from '@/utils/printDocument'
import type { UserOption } from '@/types/system'
import type {
  DutyHandover,
  DutyHandoverAttachment,
  DutyHandoverItem,
  DutyHandoverStatus,
  DutyHandoverStats,
  DutyHandoverTrack,
  DutyPendingShift,
  DutyShiftContext,
} from '@/types/duty'
import { downloadBlob } from '@/utils/download'

const authStore = useAuthStore()
const router = useRouter()
const route = useRoute()
const loading = ref(false)
const active = ref<DutyHandover>()
const history = ref<DutyHandover[]>([])
const notesDraft = ref('')
const checkedIds = ref<number[]>([])
const users = ref<UserOption[]>([])
const leaders = ref<UserOption[]>([])
const shiftContext = ref<DutyShiftContext>()
const submitting = ref(false)
const tab = ref<'desk' | 'track' | 'history'>('desk')
const trackRows = ref<DutyHandoverTrack[]>([])
const trackTotal = ref(0)
const trackPage = ref(1)
const trackSize = ref(20)
const trackStatus = ref<'open' | 'closed' | 'all'>('open')
const trackKeyword = ref('')
const trackLoading = ref(false)

const manualVisible = ref(false)
const submitVisible = ref(false)
const confirmVisible = ref(false)
const assignVisible = ref(false)
const detailVisible = ref(false)
const detailData = ref<DutyHandover>()
const pendingShifts = ref<DutyPendingShift[]>([])
const pendingLoading = ref(false)
const myHandovers = ref<DutyHandover[]>([])
const assignTargets = ref<DutyHandoverItem[]>([])
const selectedItems = ref<DutyHandoverItem[]>([])
const itemsTableRef = ref<{ clearSelection: () => void }>()
const statsVisible = ref(false)
const statsLoading = ref(false)
const stats = ref<DutyHandoverStats>()
const feedbackVisible = ref(false)
const feedbackText = ref('')
const feedbackSaving = ref(false)
const manualForm = reactive({ recordTitle: '', remark: '', focusFlag: false })
// 接班人与排班下一班组长不一致时，代班说明变为必填
const substituteIncoming = computed(() => {
  const expected = expectedIncomingLeaderId.value
  return Boolean(expected) && submitForm.incomingLeaderId !== expected
})
/** 本单应当接班的值班长：优先用后端按交接单日期班次下发的值，缺失才回退当前时刻上下文 */
const expectedIncomingLeaderId = computed(
  () => active.value?.expectedIncomingLeaderId ?? shiftContext.value?.nextLeaderId ?? null,
)
const submitForm = reactive({
  incomingLeaderId: undefined as number | undefined,
  handoverNote: '',
  notes: '',
})
const confirmForm = reactive({ signPassword: '', opinion: '', readNote: false })
const decisionVisible = ref(false)
const decisionForm = reactive({ action: 'approve' as 'approve' | 'return', opinion: '' })
const eventLabels: Record<string, string> = {
  CREATE: '发起交接',
  SUBMIT: '提交审核',
  RESUBMIT: '补正后重新提交',
  APPROVE: '审核通过',
  REVIEW_RETURN: '审核退回',
  RECEIVE_RETURN: '接班退回',
  WITHDRAW: '交班人撤回',
  CONFIRM: '账号密码确认',
  RESYNC: '重新汇总未闭环事项',
  FEEDBACK: '交接反馈',
  ITEM_CLOSE: '标记事项闭环',
}
const assignForm = reactive({ assigneeId: undefined as number | undefined })

const statusMeta: Record<
  DutyHandoverStatus,
  { label: string; type: 'info' | 'warning' | 'success' }
> = {
  DRAFT: { label: '草稿', type: 'info' },
  REVIEW: { label: '待审核', type: 'warning' },
  RETURNED: { label: '待补正', type: 'warning' },
  PENDING: { label: '待接班确认', type: 'warning' },
  CONFIRMED: { label: '已签字', type: 'success' },
}

const myId = computed(() => authStore.userInfo?.user.userId)
const canManageOwn = computed(
  () => !authStore.readOnly && authStore.hasPermission('emg:duty:handover:create'),
)
/** 交接班发起按钮由权限控制；排班就绪时还必须是当班值班长。 */
const canCreate = computed(() => {
  if (!canManageOwn.value) {
    return false
  }
  const context = shiftContext.value
  return !context || !context.ready || context.leaderId === myId.value
})
const legacyContract = computed(() => !!active.value && !active.value.urgency)
const canEdit = computed(
  () =>
    canManageOwn.value &&
    !legacyContract.value &&
    active.value?.outgoingLeaderId === myId.value &&
    ['DRAFT', 'RETURNED'].includes(active.value?.handoverStatus ?? ''),
)
const canSign = computed(() => !authStore.readOnly && active.value?.pendingAction === 'SIGN')
const canReview = computed(() => !authStore.readOnly && active.value?.pendingAction === 'REVIEW')
const canWithdraw = computed(
  () =>
    canManageOwn.value &&
    !legacyContract.value &&
    active.value?.outgoingLeaderId === myId.value &&
    (active.value?.handoverStatus === 'REVIEW' ||
      active.value?.handoverStatus === 'PENDING'),
)
const returnEvent = computed(() =>
  active.value?.events?.find((event) => event.action.endsWith('_RETURN')),
)
const historyPage = ref(1)
const historySize = ref(20)
const historyTotal = ref(0)
function canAssignHandover(handover?: DutyHandover) {
  return (
    !!handover?.urgency &&
    !authStore.readOnly &&
    authStore.hasPermission('emg:duty:handover:assign') &&
    handover.handoverStatus === 'CONFIRMED' &&
    handover.incomingLeaderId === myId.value
  )
}
const canAssign = computed(() => canAssignHandover(active.value))
const canDelete = computed(
  () =>
    !authStore.readOnly &&
    canEdit.value &&
    authStore.hasPermission('emg:duty:handover:delete') &&
    active.value?.handoverStatus === 'DRAFT',
)
const canExport = computed(() => authStore.hasPermission('emg:duty:handover:export'))
const canStats = computed(() => authStore.hasPermission('emg:duty:handover:stats'))
const canFeedback = computed(() => canFeedbackFor(active.value))
function canFeedbackFor(handover?: DutyHandover) {
  return (
    !!handover &&
    !authStore.readOnly &&
    authStore.hasPermission('emg:duty:handover:feedback') &&
    handover.handoverStatus === 'CONFIRMED' &&
    (handover.outgoingLeaderId === myId.value || handover.incomingLeaderId === myId.value)
  )
}
const shiftContextTitle = computed(() => {
  const context = shiftContext.value
  if (!context) return ''
  if (!context.ready) return context.hint || '排班未就绪'
  const next = context.nextLeaderName || context.nextHint || '未排班'
  return `当班 ${context.shiftName} ${context.shiftTime} · 值班长 ${context.leaderName || '未设置'}  →  下一班 ${context.nextShiftName} ${context.nextShiftTime} · ${next}`
})
// 审核开关优先取本单所属班次的开关，回退到当前班次上下文，避免值班长调管理员配置接口而 403
const reviewRequired = computed(
  () => active.value?.reviewRequired ?? shiftContext.value?.reviewRequired ?? false,
)

const stepActive = computed(() => {
  const status = active.value?.handoverStatus
  if (status === 'CONFIRMED') return 4
  // 免审模式下提交后直接进入「待接班确认」，步骤条不应跳到主管审核
  if (status === 'PENDING') return reviewRequired.value ? 2 : 1
  if (status === 'REVIEW') return 1
  return 0
})

onMounted(() => {
  void loadAll()
  if (authStore.hasPermission('emg:duty:handover:assign')) void loadUsers()
  void loadShiftContext()
})

async function loadShiftContext() {
  try {
    shiftContext.value = await getDutyHandoverShiftContext()
  } catch {
    shiftContext.value = undefined
  }
}

async function loadUsers(handoverId?: number) {
  try {
    users.value = await getDutyHandoverAssigneeOptions(handoverId ?? active.value?.handoverId)
  } catch {
    users.value = []
  }
}

async function loadLeaders(handoverId?: number) {
  try {
    leaders.value = await getDutyHandoverLeaderCandidates(handoverId)
  } catch {
    leaders.value = []
  }
}

async function loadAll() {
  loading.value = true
  try {
    void loadPendingShifts()
    await loadHistory()
    const requested = Number(route.query.handoverId)
    const myPage = authStore.readOnly
      ? undefined
      : await pageDutyHandovers({ myPending: true, pageNum: 1, pageSize: 20 })
    myHandovers.value = myPage?.records ?? []
    const page = Number.isSafeInteger(requested) && requested > 0 ? undefined : myPage
    const current =
      page?.records.find((item) => item.pendingAction) ??
      page?.records.find(
        (item) => item.incomingLeaderId === myId.value && item.handoverStatus === 'REVIEW',
      ) ??
      history.value.find(
        (item) => item.outgoingLeaderId === myId.value && item.handoverStatus === 'DRAFT',
      )
    const id = Number.isSafeInteger(requested) && requested > 0 ? requested : current?.handoverId
    if (id) {
      await selectActive(id)
    } else {
      active.value = undefined
      notesDraft.value = ''
      checkedIds.value = []
    }
  } catch {
    active.value = undefined
  } finally {
    loading.value = false
  }
}

async function selectActive(id: number) {
  active.value = await getDutyHandover(id)
  notesDraft.value = active.value.notes || ''
  checkedIds.value = active.value.items
    .filter((item) => item.checkedFlag)
    .map((item) => item.itemId)
}

async function loadPendingShifts() {
  pendingLoading.value = true
  try {
    pendingShifts.value = await getDutyPendingShifts()
  } catch {
    pendingShifts.value = []
  } finally {
    pendingLoading.value = false
  }
}

async function loadMyHandovers() {
  if (authStore.readOnly) {
    myHandovers.value = []
    return
  }
  try {
    const page = await pageDutyHandovers({ myPending: true, pageNum: 1, pageSize: 20 })
    myHandovers.value = page.records
  } catch {
    myHandovers.value = []
  }
}

async function openFromHistory(id: number) {
  await selectActive(id)
  tab.value = 'desk'
}

async function loadHistory() {
  const page = await pageDutyHandovers({
    includeChildren: authStore.includeChildren,
    pageNum: historyPage.value,
    pageSize: historySize.value,
  })
  history.value = page.records
  historyTotal.value = page.total
}

async function closeTrackItem(row: DutyHandoverTrack) {
  try {
    await ElMessageBox.confirm(`确认将「${row.recordTitle}」标记为已闭环？`, '标记闭环', {
      type: 'warning',
    })
  } catch {
    return
  }
  await closeDutyHandoverItem(row.handoverId, row.itemId)
  ElMessage.success('已标记闭环')
  await loadTracking()
}

async function loadTracking() {
  trackLoading.value = true
  try {
    const page = await pageDutyHandoverTracking({
      status: trackStatus.value === 'all' ? undefined : trackStatus.value,
      keyword: trackKeyword.value.trim() || undefined,
      page: trackPage.value,
      size: trackSize.value,
    })
    trackRows.value = page.records
    trackTotal.value = page.total
  } catch {
    trackRows.value = []
    trackTotal.value = 0
  } finally {
    trackLoading.value = false
  }
}

function switchTab(name: string | number | boolean | undefined) {
  if (name === 'track') {
    void loadTracking()
  }
}

function changeTrackStatus() {
  trackPage.value = 1
  void loadTracking()
}

function searchTracking() {
  trackPage.value = 1
  void loadTracking()
}

function resetTracking() {
  trackStatus.value = 'open'
  trackKeyword.value = ''
  trackPage.value = 1
  void loadTracking()
}

function openTrackRecord(row: DutyHandoverTrack) {
  if (row.recordId) {
    void router.push({ path: '/duty/records', query: { recordId: String(row.recordId) } })
    return
  }
  if (row.source === 'CALL') {
    void router.push({ path: '/duty/communications', query: { tab: 'VOICE', callStatus: 'WAITING' } })
    return
  }
  if (row.source === 'ASSURANCE') {
    void router.push({ path: '/duty/assurance', query: { taskId: String(row.sourceRefId ?? '') } })
    return
  }
  if (row.source === 'TRANSFER') {
    void router.push({
      path: '/duty/communications',
      query: row.sourceRefId ? { tab: 'TRANSFER', taskId: String(row.sourceRefId) } : { tab: 'TRANSFER' },
    })
    return
  }
  if (row.source === 'COMPLAINT') {
    void router.push({
      path: '/duty/communications',
      query: row.sourceRefId ? { tab: 'COMPLAINTS', complaintId: String(row.sourceRefId) } : { tab: 'COMPLAINTS' },
    })
    return
  }
  if (row.source === 'DOCUMENT') {
    void router.push({ path: '/duty/records', query: { documents: '1' } })
    return
  }
  if (row.source === 'PATROL') {
    void router.push({ path: '/duty/patrols' })
  }
}

function trackHasSourceJump(row: DutyHandoverTrack) {
  return Boolean(row.recordId) ||
    ['CALL', 'ASSURANCE', 'TRANSFER', 'COMPLAINT', 'DOCUMENT', 'PATROL'].includes(row.source ?? '')
}

async function createDraft() {
  try {
    const draft = await createDutyHandoverDraft()
    await selectActive(draft.handoverId)
    await loadHistory()
    await loadPendingShifts()
    ElMessage.success(`已汇总未闭环事项，交接单 ${draft.handoverNo} 已生成`)
  } catch {
    return
  }
}

async function handlePendingShift(shift: DutyPendingShift) {
  if (shift.handoverId) {
    await selectActive(shift.handoverId)
    return
  }
  try {
    const draft = await createDutyHandoverDraft({
      dutyDate: shift.dutyDate,
      shiftId: shift.shiftId,
    })
    await selectActive(draft.handoverId)
    await loadHistory()
    await loadPendingShifts()
    ElMessage.success(`已生成 ${shift.dutyDate} ${shift.shiftName} 交接单，请核对后提交`)
  } catch {
    return
  }
}

function pendingRowKey(shift: DutyPendingShift) {
  return `${shift.dutyDate}-${shift.shiftId}`
}

function pendingActionLabel(shift: DutyPendingShift) {
  if (!shift.handoverId) {
    return '交班'
  }
  return ['DRAFT', 'RETURNED'].includes(shift.handoverStatus ?? '') ? '继续办理' : '查看'
}

function pendingStatusLabel(status: DutyHandoverStatus | null) {
  return status ? statusMeta[status]?.label ?? status : '未交班'
}

function pendingStatusType(status: DutyHandoverStatus | null): 'info' | 'warning' | 'success' {
  return status ? statusMeta[status]?.type ?? 'info' : 'warning'
}

function myActionLabel(record: DutyHandover) {
  if (record.pendingAction === 'SIGN') return '待接班确认'
  if (record.pendingAction === 'REVIEW') return '待我审核'
  if (record.pendingAction === 'REVISE') return '待我补正'
  if (record.incomingLeaderId === myId.value && record.handoverStatus === 'REVIEW') {
    return '待主管审核（通过后你接班确认）'
  }
  if (record.outgoingLeaderId === myId.value && record.handoverStatus === 'REVIEW') {
    return '待主管审核'
  }
  return '查看'
}

function handoverStatusLabel(status: DutyHandoverStatus) {
  return statusMeta[status]?.label ?? status
}

function handoverStatusType(status: DutyHandoverStatus): 'info' | 'warning' | 'success' {
  return statusMeta[status]?.type ?? 'info'
}

function openManual() {
  manualForm.recordTitle = ''
  manualForm.remark = ''
  manualForm.focusFlag = false
  manualVisible.value = true
}

async function addManual() {
  if (!active.value) return
  if (!manualForm.recordTitle.trim()) {
    ElMessage.warning('请填写事项标题')
    return
  }
  submitting.value = true
  try {
    active.value = await addDutyHandoverItem(active.value.handoverId, {
      recordTitle: manualForm.recordTitle.trim(),
      remark: manualForm.remark.trim() || undefined,
      focusFlag: manualForm.focusFlag,
    })
    notesDraft.value = active.value.notes || notesDraft.value
    manualVisible.value = false
    await loadHistory()
    ElMessage.success('手工事项已补充')
  } catch {
    return
  } finally {
    submitting.value = false
  }
}

async function resyncItems() {
  if (!active.value) return
  submitting.value = true
  try {
    active.value = await resyncDutyHandover(active.value.handoverId)
    checkedIds.value = []
    await loadHistory()
    ElMessage.success(`已重新汇总未闭环事项，共 ${active.value.items.length} 项`)
  } catch {
    return
  } finally {
    submitting.value = false
  }
}

async function openSubmit() {
  if (!active.value) return
  submitForm.incomingLeaderId = active.value.incomingLeaderId ?? undefined
  submitForm.handoverNote = active.value.handoverNote || ''
  submitForm.notes = notesDraft.value
  leaders.value = []
  submitVisible.value = true
  await loadLeaders(active.value.handoverId)
  if (!submitForm.incomingLeaderId) {
    // 默认选中本单应当接班的值班长（过零点/补交时以交接单为准），其次在只有一个候选时直接带出
    const recommended = expectedIncomingLeaderId.value ?? undefined
    if (recommended && leaders.value.some((leader) => leader.userId === recommended)) {
      submitForm.incomingLeaderId = recommended
    } else if (leaders.value.length === 1) {
      submitForm.incomingLeaderId = leaders.value[0].userId
    }
  }
}

async function saveSubmit() {
  if (!active.value) return
  if (!submitForm.incomingLeaderId) {
    ElMessage.warning('请选择接班值班长')
    return
  }
  if (substituteIncoming.value && !submitForm.handoverNote.trim()) {
    ElMessage.warning('所选接班人与排班下一班组长不一致，请填写代班说明')
    return
  }
  if (!active.value.items.length && !submitForm.notes.trim()) {
    ElMessage.warning('没有未闭环事项时，请填写值班记事后再提交')
    return
  }
  submitting.value = true
  try {
    active.value = await submitDutyHandover(active.value.handoverId, {
      incomingLeaderId: submitForm.incomingLeaderId,
      handoverNote: submitForm.handoverNote.trim() || undefined,
      notes: submitForm.notes.trim() || undefined,
    })
    notesDraft.value = active.value.notes || ''
    submitVisible.value = false
    await loadHistory()
    await loadPendingShifts()
    await loadMyHandovers()
    checkedIds.value = []
    ElMessage.success(
      active.value.handoverStatus === 'REVIEW' ? '交接单已提交，等待审核' : '交接单已提交',
    )
  } catch {
    return
  } finally {
    submitting.value = false
  }
}

function openConfirm() {
  confirmForm.signPassword = ''
  confirmForm.opinion = ''
  confirmForm.readNote = false
  confirmVisible.value = true
}

async function saveConfirm() {
  if (!active.value) return
  if (!active.value.items.length && !confirmForm.readNote) {
    ElMessage.warning('请先阅读值班记事并勾选确认')
    return
  }
  if (!active.value.items.every((item) => checkedIds.value.includes(item.itemId))) {
    ElMessage.warning('请逐项核对全部交接事项')
    return
  }
  submitting.value = true
  try {
    active.value = await confirmDutyHandover(active.value.handoverId, {
      signPassword: confirmForm.signPassword || undefined,
      opinion: confirmForm.opinion.trim() || undefined,
      checkedItemIds: checkedIds.value,
    })
    confirmVisible.value = false
    confirmForm.signPassword = ''
    await loadHistory()
    await loadPendingShifts()
    await loadMyHandovers()
    ElMessage.success('交接单已签字归档，可开始接班指派')
  } catch {
    return
  } finally {
    submitting.value = false
  }
}

function openDecision(action: 'approve' | 'return') {
  decisionForm.action = action
  decisionForm.opinion = ''
  decisionVisible.value = true
}

async function saveDecision() {
  if (!active.value) return
  const returning = decisionForm.action === 'return'
  const opinion = decisionForm.opinion.trim()
  if (returning && !opinion) {
    ElMessage.warning('请填写退回原因')
    return
  }
  submitting.value = true
  try {
    active.value = await decideDutyHandover(active.value.handoverId, decisionForm.action, opinion)
    notesDraft.value = active.value.notes || ''
    decisionVisible.value = false
    await loadHistory()
    await loadMyHandovers()
    await loadPendingShifts()
    ElMessage.success(returning ? '已退回交班人补正' : '审核通过，等待接班人确认')
  } catch {
    return
  } finally {
    submitting.value = false
  }
}

async function handleWithdraw() {
  if (!active.value) return
  try {
    await ElMessageBox.confirm(
      '撤回后交接单将退回草稿状态，需修改后重新提交，确认撤回？',
      '撤回交接单',
      { type: 'warning', confirmButtonText: '确认撤回', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  submitting.value = true
  try {
    active.value = await withdrawDutyHandover(active.value.handoverId)
    notesDraft.value = active.value.notes || notesDraft.value
    await loadHistory()
    await loadMyHandovers()
    await loadPendingShifts()
    ElMessage.success('已撤回为草稿，请修改后重新提交')
  } catch {
    return
  } finally {
    submitting.value = false
  }
}

// 候选人按「本单接班班组」生成，切换交接单后必须用本单 handoverId 重新拉取，
// 否则下拉里出现的是上一单（或空上下文）的候选人，选中后会被后端 assignItem 拦截。
async function ensureAssignUsers() {
  if (!authStore.hasPermission('emg:duty:handover:assign')) return
  const handoverId = active.value?.handoverId
  if (!handoverId) return
  await loadUsers(handoverId)
}

async function openAssign(item: DutyHandoverItem) {
  assignTargets.value = [item]
  assignForm.assigneeId = item.assignedToId ?? undefined
  await ensureAssignUsers()
  assignVisible.value = true
}

async function openBatchAssign() {
  if (!selectedItems.value.length) {
    ElMessage.warning('请先勾选要指派的事项')
    return
  }
  assignTargets.value = [...selectedItems.value]
  assignForm.assigneeId = undefined
  await ensureAssignUsers()
  assignVisible.value = true
}

function handleAssignSelection(rows: DutyHandoverItem[]) {
  selectedItems.value = rows
}

async function openStats() {
  statsVisible.value = true
  statsLoading.value = true
  try {
    stats.value = await getDutyHandoverStats()
  } catch {
    stats.value = undefined
  } finally {
    statsLoading.value = false
  }
}

function openFeedback() {
  feedbackText.value = ''
  feedbackVisible.value = true
}

async function submitFeedback() {
  if (!active.value || !feedbackText.value.trim()) {
    ElMessage.warning('请填写反馈内容')
    return
  }
  feedbackSaving.value = true
  try {
    active.value = await submitDutyHandoverFeedback(
      active.value.handoverId,
      feedbackText.value.trim(),
    )
    feedbackVisible.value = false
    ElMessage.success('反馈已记录')
  } catch {
    return
  } finally {
    feedbackSaving.value = false
  }
}

async function saveAssign() {
  if (!active.value || !assignTargets.value.length || !assignForm.assigneeId) {
    ElMessage.warning('请选择组员')
    return
  }
  submitting.value = true
  const handoverId = active.value.handoverId
  const targets = [...assignTargets.value]
  const failed: string[] = []
  let assigned = 0
  try {
    // 批量指派逐条执行：单条失败（如巡查任务已执行）不中断其余事项，结束后统一刷新详情
    for (const item of targets) {
      try {
        await assignDutyHandoverItem(handoverId, item.itemId, { assigneeId: assignForm.assigneeId })
        assigned += 1
      } catch {
        failed.push(item.recordTitle || item.recordNo || `事项#${item.itemId}`)
      }
    }
    assignVisible.value = false
    assignTargets.value = []
    assignForm.assigneeId = undefined
    active.value = await getDutyHandover(handoverId)
    itemsTableRef.value?.clearSelection()
    selectedItems.value = []
    await loadHistory()
    if (failed.length) {
      ElMessage.warning(
        `已指派 ${assigned} 项，${failed.length} 项未成功（${failed.slice(0, 3).join('、')}${failed.length > 3 ? ' 等' : ''}）`,
      )
    } else {
      ElMessage.success(`已指派 ${assigned} 项给组员，事项同步更新责任人`)
    }
  } finally {
    submitting.value = false
  }
}

async function handleDelete() {
  if (!active.value) return
  try {
    await ElMessageBox.confirm(
      `确定删除交接单 ${active.value.handoverNo} 吗？草稿删除后无法恢复。`,
      '删除草稿',
      { type: 'warning', confirmButtonText: '确定删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  await deleteDutyHandoverDraft(active.value.handoverId)
  ElMessage.success('交接草稿已删除')
  active.value = undefined
  if (route.query.handoverId) await router.replace({ query: {} })
  else await loadAll()
}

async function handleUpload(options: UploadRequestOptions) {
  if (!active.value) return
  try {
    const attachment = await uploadDutyHandoverAttachment(
      active.value.handoverId,
      options.file as globalThis.File,
    )
    active.value.attachments.push(attachment)
    ElMessage.success('附件已上传')
  } catch {
    return
  }
}

async function downloadAttachment(attachment: DutyHandoverAttachment) {
  const blob = await downloadDutyHandoverAttachment(attachment.attachmentId)
  downloadBlob(blob, attachment.fileName)
}

async function openDetail(id: number) {
  detailData.value = await getDutyHandover(id)
  detailVisible.value = true
}

function currentStatusText(item: DutyHandoverItem) {
  if (item.manualFlag) {
    return item.currentRecordStatus ? getStatusLabel(item.currentRecordStatus) : '手工补充，无关联台账'
  }
  if (item.source === 'CALL') {
    return item.currentRecordStatus
      ? (CALL_STATUS_LABELS[item.currentRecordStatus] ?? getStatusLabel(item.currentRecordStatus))
      : '待登记来电'
  }
  if (item.source === 'ASSURANCE') {
    return item.currentRecordStatus
      ? (ASSURANCE_STATUS_LABELS[item.currentRecordStatus] ?? item.currentRecordStatus)
      : '关联任务不可用'
  }
  if (item.source === 'TRANSFER') {
    return item.currentRecordStatus
      ? (TRANSFER_STATUS_LABELS[item.currentRecordStatus] ?? item.currentRecordStatus)
      : '关联任务不可用'
  }
  if (item.source === 'COMPLAINT') {
    return item.currentRecordStatus
      ? (COMPLAINT_STATUS_LABELS[item.currentRecordStatus] ?? item.currentRecordStatus)
      : '关联工单不可用'
  }
  if (item.source === 'DOCUMENT') {
    return item.currentRecordStatus
      ? (DOCUMENT_STATUS_LABELS[item.currentRecordStatus] ?? item.currentRecordStatus)
      : '关联公文不可用'
  }
  if (item.source === 'PATROL' && !item.recordId) {
    return item.currentRecordStatus
      ? (PATROL_TODO_STATUS[item.currentRecordStatus] ?? item.currentRecordStatus)
      : '关联巡查不可用'
  }
  if (!item.recordId) return '关联台账不可用'
  if (!item.currentRecordStatus) return '关联台账不可用'
  return item.currentReviewStatus === 'RETURNED'
    ? '退回整改'
    : getStatusLabel(item.currentRecordStatus)
}

function isAssignable(item: DutyHandoverItem) {
  // 与后端可指派口径严格对齐：待登记来电/收发文只能前往原模块办理
  if (item.source === 'CALL' || item.source === 'DOCUMENT') {
    return false
  }
  // 巡查类事项未生成信息记录时，只有待处理状态才可勾选指派，避免批量指派整单失败
  if (item.source === 'PATROL' && !item.recordId) {
    return item.currentRecordStatus === 'TODO'
  }
  if (item.source === 'ASSURANCE') {
    return ['ASSIGNED', 'IN_PROGRESS', 'RETURNED'].includes(item.currentRecordStatus || '')
  }
  if (item.source === 'TRANSFER') {
    return ['ASSIGNED', 'IN_PROGRESS'].includes(item.currentRecordStatus || '')
  }
  if (item.source === 'COMPLAINT') {
    return ['ACCEPTED', 'ASSIGNED', 'INVESTIGATING'].includes(item.currentRecordStatus || '')
  }
  return (
    item.manualFlag ||
    ['PENDING', 'PROCESSING'].includes(item.currentRecordStatus || '')
  )
}

/**
 * 待交接事项一键跳转核查：值守记录/巡查/保障任务/转接咨诉/待办公文各回各家，
 * 交接时不用再翻菜单找入口。
 *
 * @param item 交接事项
 */
function openRecord(item: DutyHandoverItem) {
  if (item.source === 'ASSURANCE') {
    void router.push({ path: '/duty/assurance', query: { taskId: String(item.sourceRefId ?? '') } })
    return
  }
  if (item.source === 'TRANSFER') {
    void router.push({
      path: '/duty/communications',
      query: item.sourceRefId ? { tab: 'TRANSFER', taskId: String(item.sourceRefId) } : { tab: 'TRANSFER' },
    })
    return
  }
  if (item.source === 'COMPLAINT') {
    void router.push({
      path: '/duty/communications',
      query: item.sourceRefId ? { tab: 'COMPLAINTS', complaintId: String(item.sourceRefId) } : { tab: 'COMPLAINTS' },
    })
    return
  }
  if (item.source === 'DOCUMENT') {
    void router.push({ path: '/duty/records', query: { documents: '1' } })
    return
  }
  if (item.source === 'PATROL' && !item.recordId) {
    void router.push({ path: '/duty/patrols' })
    return
  }
  if (item.source === 'CALL') {
    void router.push({ path: '/duty/communications', query: { tab: 'VOICE', callStatus: 'WAITING' } })
    return
  }
  if (item.recordId && item.currentRecordStatus) {
    void router.push({ path: '/duty/records', query: { recordId: String(item.recordId) } })
  }
}

/** 待交接业务事项分组统计：值守记录 / 未巡查 / 保障任务 / 转接咨诉 / 待办公文 */
const handoverGroups = computed(() => {
  const groups = [
    { key: 'RECORD', label: '值守记录', count: 0, path: '/duty/records' },
    { key: 'PATROL', label: '未巡查', count: 0, path: '/duty/patrols' },
    { key: 'ASSURANCE', label: '保障任务', count: 0, path: '/duty/assurance' },
    { key: 'TRANSFER', label: '转接咨诉', count: 0, path: '/duty/communications?tab=TRANSFER' },
    { key: 'COMPLAINT', label: '投诉工单', count: 0, path: '/duty/communications?tab=COMPLAINTS' },
    {
      key: 'CALL',
      label: '待登记来电',
      count: 0,
      path: '/duty/communications?tab=VOICE&callStatus=WAITING',
    },
    { key: 'DOCUMENT', label: '待办公文', count: 0, path: '/duty/records?documents=1' },
  ]
  const map = new Map(groups.map((group) => [group.key, group]))
  for (const item of detailData.value?.items || []) {
    const key = item.source === 'PATROL' ? 'PATROL' : (item.source || 'RECORD')
    const group = map.get(key) ?? map.get('RECORD')!
    group.count += 1
  }
  return groups.filter((group) => group.count > 0)
})

function goHandoverGroup(path: string) {
  void router.push(path)
}

function printHandover(handover: DutyHandover) {
  const printed = printDocument(`交接班单 · ${handover.handoverNo}`, [
    {
      heading: '交接与签字',
      rows: [
        [
          '交出班次',
          `${handover.handoverDate} ${handover.shiftName || ''}`,
          '交接状态',
          statusMeta[handover.handoverStatus].label,
        ],
        [
          '交班值班长',
          handover.outgoingLeaderName || '—',
          '接班值班长',
          handover.incomingLeaderName || '—',
        ],
        [
          '提交时间',
          formatDateTime(handover.submittedAt),
          '接班签字时间',
          formatDateTime(handover.confirmedAt),
        ],
        [
          '核对事项',
          `${handover.checkedTotal ?? 0} / ${handover.itemTotal}`,
          '重点关注',
          String(handover.focusTotal),
        ],
      ],
    },
    {
      heading: '交接事项（快照）',
      text: handover.items.length ? undefined : '无交接事项',
      columns: ['编号 / 分组', '事项 / 来源', '交接时状态', '记录人 / 责任人', '核对', '备注'],
      rows: handover.items.map((item) => [
        `${item.recordNo || '—'}\n${item.itemGroup === 'FOCUS' ? '重点关注' : item.manualFlag ? '手工补充' : '未闭环'}`,
        `${item.recordTitle || '—'}\n${itemSourceLabel(item)}`,
        itemStatusLabel(item),
        `${item.ownerName || '—'} / ${item.assigneeName || '未指派'}`,
        item.checkedFlag ? '已核对' : '未核对',
        item.remark || '—',
      ]),
    },
    { heading: '值班记事', text: handover.notes || '无' },
    {
      heading: '附件目录',
      text: handover.attachments.map((attachment) => attachment.fileName).join('\n') || '无',
    },
  ])
  if (!printed) ElMessage.warning('浏览器阻止了打印窗口，请允许弹窗后重试')
}

function toggleChecked(item: DutyHandoverItem) {
  if (!active.value) return
  const index = checkedIds.value.indexOf(item.itemId)
  if (index >= 0) {
    checkedIds.value.splice(index, 1)
  } else {
    checkedIds.value.push(item.itemId)
  }
}

const allChecked = computed(
  () =>
    !!active.value?.items.length &&
    active.value.items.every((item) => checkedIds.value.includes(item.itemId)),
)
const someChecked = computed(() => checkedIds.value.length > 0 && !allChecked.value)

function toggleCheckAll(value: boolean | string | number) {
  if (!active.value) return
  checkedIds.value = value ? active.value.items.map((item) => item.itemId) : []
}

function exportActive() {
  if (!active.value) return
  const rows = [
    ['交接单号', active.value.handoverNo],
    ['交出班次', `${active.value.handoverDate} ${active.value.shiftName || ''}`],
    ['交班值班长', active.value.outgoingLeaderName || ''],
    ['接班值班长', active.value.incomingLeaderName || ''],
    ['状态', statusMeta[active.value.handoverStatus].label],
    [],
    ['分组', '事项编号', '事项标题', '来源', '状态', '记录人', '责任人', '接班指派'],
    ...active.value.items.map((item) => [
      item.itemGroup === 'FOCUS' ? '重点关注' : item.manualFlag ? '手工补充' : '未闭环',
      item.recordNo || '',
      item.recordTitle || '',
      item.manualFlag ? '手工' : itemSourceLabel(item),
      item.recordStatus ? itemStatusLabel(item) : '',
      item.ownerName || '',
      item.assigneeName || '',
      item.assignedToName || '',
    ]),
  ]
  const csv = rows
    .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
    .join('\n')
  const blob = new globalThis.Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' })
  downloadBlob(blob, `交接班-${active.value.handoverNo}.csv`)
}

function formatFileSize(size: number) {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}
</script>

<template>
  <section v-loading="loading" class="handover-page app-page--fixed">
    <AppPageHeader title="交接班">
      <template #tabs>
        <el-radio-group v-model="tab" aria-label="交接班视图" @change="switchTab">
          <el-radio-button value="desk">交接办理</el-radio-button>
          <el-radio-button value="track">事项跟踪</el-radio-button>
          <el-radio-button value="history">任务归档</el-radio-button>
        </el-radio-group>
      </template>
      <template #actions>
        <el-button v-if="canStats" :icon="TrendCharts" @click="openStats">统计分析</el-button>
        <el-button v-if="canCreate" type="primary" :icon="Plus" @click="createDraft"
          >发起交接</el-button
        >
      </template>
    </AppPageHeader>
    <ReadOnlyAlert v-if="authStore.readOnly" />

    <div class="app-page__body">
    <div class="handover-tabs">
      <div v-show="tab === 'desk'" class="handover-pane">
    <el-alert
      v-if="shiftContext && shiftContextTitle"
      :type="shiftContext.ready ? 'info' : 'warning'"
      :closable="false"
      show-icon
      class="workflow-alert shift-context-alert"
      :title="shiftContextTitle"
    />
    <section v-if="myHandovers.length" class="page-card pending-shifts">
      <div class="pending-head">
        <div>
          <h3>待我办理</h3>
          <p>待我审核、待我接班确认、待我补正的交接单都在这里。</p>
        </div>
        <el-tag type="warning" effect="plain">{{ myHandovers.length }} 张</el-tag>
      </div>
      <el-table :data="myHandovers" row-key="handoverId" size="small">
        <el-table-column prop="handoverNo" label="交接单号" width="170" />
        <el-table-column label="日期 / 班次" width="150">
          <template #default="{ row }">
            {{ row.handoverDate }} · {{ row.shiftName || '-' }}
          </template>
        </el-table-column>
        <el-table-column label="交接双方" min-width="150">
          <template #default="{ row }">
            {{ row.outgoingLeaderName || '-' }} → {{ row.incomingLeaderName || '-' }}
          </template>
        </el-table-column>
        <el-table-column label="状态" width="110" align="center">
          <template #default="{ row }">
            <AppStatusTag
              :status="handoverStatusLabel(row.handoverStatus)"
              :type="handoverStatusType(row.handoverStatus)"
            />
          </template>
        </el-table-column>
        <el-table-column label="我的事项" min-width="190">
          <template #default="{ row }">{{ myActionLabel(row) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="90" align="center" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="selectActive(row.handoverId)">打开</el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>
    <section v-if="pendingShifts.length" v-loading="pendingLoading" class="page-card pending-shifts">
      <div class="pending-head">
        <div>
          <h3>待交班班次</h3>
          <p>这些班次已经结束但还没有交班，点“交班”补交。</p>
        </div>
        <el-tag type="warning" effect="plain">{{ pendingShifts.length }} 个</el-tag>
      </div>
      <el-table :data="pendingShifts" :row-key="pendingRowKey" size="small">
        <el-table-column prop="dutyDate" label="值班日期" width="120" />
        <el-table-column prop="shiftName" label="班次" width="100" />
        <el-table-column prop="shiftTime" label="时间" width="120" />
        <el-table-column label="接班人" min-width="140">
          <template #default="{ row }">
            <span v-if="row.nextLeaderName">{{ row.nextLeaderName }}</span>
            <span v-else class="muted">{{ row.nextHint || '未排班' }}</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="110" align="center">
          <template #default="{ row }">
            <AppStatusTag
              :status="pendingStatusLabel(row.handoverStatus)"
              :type="pendingStatusType(row.handoverStatus)"
            />
          </template>
        </el-table-column>
        <el-table-column label="操作" width="100" align="center" fixed="right">
          <template #default="{ row }">
            <el-button v-if="row.handoverId || canManageOwn" link type="primary" @click="handlePendingShift(row)">
              {{ pendingActionLabel(row) }}
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>
    <div v-if="active" class="page-card active-card">
      <div class="handover-head">
        <div>
          <div class="handover-no">{{ active.handoverNo }}</div>
          <div class="handover-meta">
            {{ active.handoverDate }} · {{ active.shiftName || '-' }} ·
            {{ active.outgoingLeaderName || '-' }} → {{ active.incomingLeaderName || '待选择' }}
          </div>
        </div>
        <AppStatusTag
          :status="statusMeta[active.handoverStatus].label"
          :type="statusMeta[active.handoverStatus].type"
        />
      </div>

      <el-steps :active="stepActive" simple class="handover-steps">
        <el-step title="交班提交" />
        <el-step v-if="reviewRequired" title="主管审核" />
        <el-step title="接班核对" />
        <el-step title="归档与指派" />
      </el-steps>
      <el-alert
        v-if="active.handoverStatus === 'RETURNED' && returnEvent"
        type="warning"
        :closable="false"
        show-icon
        class="workflow-alert"
        title="已退回交班人补正"
        :description="returnEvent.opinion || ''"
      />
      <el-alert
        v-else-if="active.dueAt && ['REVIEW', 'PENDING'].includes(active.handoverStatus)"
        :type="
          active.urgency === 'OVERDUE'
            ? 'error'
            : active.urgency === 'DUE_SOON'
              ? 'warning'
              : 'info'
        "
        :closable="false"
        show-icon
        class="workflow-alert"
        :title="`${active.urgency === 'OVERDUE' ? '已逾期 · ' : active.urgency === 'DUE_SOON' ? '即将到期 · ' : ''}确认截止：${formatDateTime(active.dueAt)}（北京时间）`"
      />

      <div class="handover-grid">
        <section class="items-panel">
          <AppTableToolbar class="panel-toolbar" :loading="loading" @refresh="loadAll">
            <template #left>
              <div class="panel-title">
                交接事项
                <span class="counts"
                  >共 {{ active.itemTotal }} 项 · 重点关注 {{ active.focusTotal }} 项</span
                >
              </div>
            </template>
            <template #right>
              <div class="toolbar-actions">
                <el-button
                  v-if="canSign && active.items.length"
                  size="small"
                  type="primary"
                  plain
                  @click="toggleCheckAll(!allChecked)"
                  >{{ allChecked ? '取消全选' : '一键全选已核对' }}</el-button
                >
                <el-button v-if="canEdit" size="small" :icon="Plus" @click="openManual"
                  >手工补充</el-button
                >
                <el-button
                  v-if="canAssign"
                  size="small"
                  type="primary"
                  plain
                  :disabled="!selectedItems.length"
                  @click="openBatchAssign"
                  >批量指派{{ selectedItems.length ? `（${selectedItems.length}）` : '' }}</el-button
                >
                <el-button v-if="canExport" size="small" :icon="Download" @click="exportActive"
                  >导出</el-button
                >
              </div>
            </template>
          </AppTableToolbar>

          <el-table
            ref="itemsTableRef"
            :data="active.items"
            row-key="itemId"
            @selection-change="handleAssignSelection"
          >
            <template #empty>
              <AppEmptyState compact description="当前没有未闭环事项" />
            </template>
            <el-table-column
              v-if="canAssign"
              type="selection"
              width="44"
              :selectable="isAssignable"
            />
            <el-table-column label="分组" width="110">
              <template #default="{ row }">
                <el-tag :type="row.itemGroup === 'FOCUS' ? 'warning' : 'info'" effect="plain">
                  {{ row.itemGroup === 'FOCUS' ? '重点关注' : '未闭环' }}
                </el-tag>
                <el-tag v-if="row.manualFlag" size="small" effect="plain" class="manual-tag"
                  >手工</el-tag
                >
              </template>
            </el-table-column>
            <el-table-column label="事项" min-width="230">
              <template #default="{ row }">
                <div class="item-title">
                  <strong>{{ row.recordTitle }}</strong>
                  <span>
                    {{ row.recordNo || '手工补充' }}
                    <template v-if="row.recordStatus">
                      · {{ itemStatusLabel(row) }}
                    </template>
                    <template v-if="row.source"> · {{ itemSourceLabel(row) }}</template>
                  </span>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="记录 / 责任人" width="140">
              <template #default="{ row }">
                {{ row.ownerName || '-' }} / {{ row.assigneeName || '未指派' }}
              </template>
            </el-table-column>
            <el-table-column v-if="canSign" label="核对" width="90" align="center">
              <template #header>
                <div class="check-all">
                  <el-checkbox
                    :model-value="allChecked"
                    :indeterminate="someChecked"
                    @change="toggleCheckAll"
                  />
                  <span>全选</span>
                </div>
              </template>
              <template #default="{ row }">
                <el-checkbox
                  :model-value="checkedIds.includes(row.itemId)"
                  @change="toggleChecked(row)"
                />
              </template>
            </el-table-column>
            <el-table-column
              v-if="active.handoverStatus === 'CONFIRMED'"
              label="接班指派"
              width="170"
            >
              <template #default="{ row }">
                <div v-if="row.assignedToName" class="assigned">
                  <strong>{{ row.assignedToName }}</strong>
                  <small>{{ formatDateTime(row.assignedAt) }}</small>
                </div>
                <div v-else-if="canAssign && isAssignable(row)" class="assigned">
                  <el-button
                    link
                    type="primary"
                    :icon="User"
                    @click="openAssign(row)"
                    >指派</el-button
                  >
                  <small v-if="isPatrolTodo(row) && row.ownerName" class="muted"
                    >原执行人：{{ row.ownerName }}（可改派）</small
                  >
                </div>
                <span v-else class="muted">{{
                  isAssignable(row) ? '未指派' : currentStatusText(row)
                }}</span>
              </template>
            </el-table-column>
          </el-table>
        </section>

        <aside class="side-panel">
          <section class="side-section">
            <h4>值班记事</h4>
            <el-input
              v-if="canEdit"
              v-model="notesDraft"
              type="textarea"
              :rows="6"
              maxlength="1000"
              show-word-limit
              placeholder="当班整体情况、系统运行、设备状况等"
            />
            <p v-else class="notes-text">{{ active.notes || '无值班记事' }}</p>
          </section>

          <section class="side-section">
            <div class="section-title">
              <h4>附件</h4>
              <el-upload v-if="canEdit" :show-file-list="false" :http-request="handleUpload">
                <el-button link type="primary" :icon="Upload">上传</el-button>
              </el-upload>
            </div>
            <div v-if="active.attachments.length" class="attachment-list">
              <div
                v-for="attachment in active.attachments"
                :key="attachment.attachmentId"
                class="attachment-item"
              >
                <span>{{ attachment.fileName }}</span>
                <small>{{ formatFileSize(attachment.fileSize) }}</small>
                <el-button link type="primary" size="small" @click="downloadAttachment(attachment)"
                  >下载</el-button
                >
              </div>
            </div>
            <AppEmptyState v-else description="暂无附件" />
          </section>

          <section class="side-actions">
            <el-button v-if="canFeedback" :icon="ChatDotRound" @click="openFeedback"
              >提交交接反馈</el-button
            >
            <el-text v-if="legacyContract" type="warning">
              当前服务仅支持查看旧版交接单，待升级后可办理。
            </el-text>
            <template v-else-if="canEdit">
              <el-button v-if="canDelete" :icon="Delete" @click="handleDelete">删除草稿</el-button>
              <el-button :icon="Refresh" :loading="submitting" @click="resyncItems"
                >重新汇总</el-button
              >
              <el-button type="primary" @click="openSubmit">
                {{
                  active.handoverStatus === 'RETURNED'
                    ? '重新提交'
                    : reviewRequired
                      ? '提交审核'
                      : '提交交接'
                }}
              </el-button>
            </template>
            <template v-else>
              <template v-if="canReview || canSign">
                <el-button @click="openDecision('return')">{{
                  canSign ? '接班退回' : '退回补正'
                }}</el-button>
                <el-button v-if="canReview" type="primary" @click="openDecision('approve')"
                  >审核通过</el-button
                >
                <el-button v-else type="primary" @click="openConfirm">确认并归档</el-button>
              </template>
              <div v-if="canWithdraw" class="withdraw-actions">
                <p class="muted">
                  {{
                    active.handoverStatus === 'REVIEW'
                      ? '等待授权主管审核，签字前可撤回修改。'
                      : '已提交待接班确认，签字前可撤回修改。'
                  }}
                </p>
                <el-button :icon="RefreshLeft" :loading="submitting" @click="handleWithdraw"
                  >撤回修改</el-button
                >
              </div>
              <p
                v-if="!canReview && !canSign && !canWithdraw && active.handoverStatus === 'REVIEW'"
                class="muted"
              >
                {{
                  active.incomingLeaderId === myId
                    ? '待主管审核，通过后由你接班确认。'
                    : '等待授权主管审核；你无需操作。'
                }}
              </p>
              <p
                v-else-if="!canReview && !canSign && !canWithdraw && active.handoverStatus === 'PENDING'"
                class="muted"
              >
                等待接班人 {{ active.incomingLeaderName || '指定人员' }} 核对签字；你无需操作。
              </p>
              <p v-else-if="active.handoverStatus === 'CONFIRMED'" class="muted">
                {{
                  canAssign
                    ? '已确认归档，可继续指派未闭环事项。'
                    : '已确认归档，事项由接班值班长指派处理。'
                }}
              </p>
            </template>
          </section>
        </aside>
      </div>
      <el-collapse v-if="active.events?.length" class="workflow-history">
        <el-collapse-item title="办理记录" name="events">
          <div v-for="event in active.events" :key="event.eventId" class="workflow-event">
            <strong>{{ eventLabels[event.action] || event.action }}</strong>
            <span>{{ event.actorName || '系统' }} · {{ formatDateTime(event.occurredAt) }}</span>
            <p v-if="event.opinion">{{ event.opinion }}</p>
          </div>
        </el-collapse-item>
      </el-collapse>
    </div>

    <div v-else class="page-card empty-card">
      <AppEmptyState description="当前没有需要你办理的交接单">
        <p>发起交接后，系统会自动汇总本单位全部未闭环事项；已办结、已归档事项不会进入交接。</p>
        <el-button v-if="canCreate" type="primary" :icon="Plus" @click="createDraft"
          >发起交接</el-button
        >
      </AppEmptyState>
    </div>
      </div>

      <div v-show="tab === 'track'" class="handover-pane">
        <AppWorkspaceCard :padded="false">
          <template #toolbar>
            <div class="panel-title">
              交接事项跟踪
              <span class="counts">已签字交接单的事项 · 状态以台账当前值为准</span>
            </div>
          </template>
          <div class="pane-filter-wrap">
            <AppFilterBar
              actions-end
              :loading="trackLoading"
            >
              <el-input
                v-model="trackKeyword"
                class="app-filter-keyword"
                clearable
                placeholder="搜索事项编号 / 标题"
                @keyup.enter="searchTracking"
              />
              <el-select v-model="trackStatus" placeholder="闭环状态" @change="changeTrackStatus">
                <el-option label="未闭环" value="open" />
                <el-option label="已闭环" value="closed" />
                <el-option label="全部" value="all" />
              </el-select>
              <template #actions>
                <el-button type="primary" :icon="Search" :loading="trackLoading" @click="searchTracking">查询</el-button>
                <el-button @click="resetTracking">重置</el-button>
                <el-button :icon="Refresh" circle title="刷新" aria-label="刷新" :loading="trackLoading" @click="loadTracking" />
              </template>
            </AppFilterBar>
          </div>
          <div class="table-body">
            <el-table v-loading="trackLoading" :data="trackRows" row-key="itemId" height="100%">
              <template #empty>
                <AppEmptyState compact description="暂无交接事项" />
              </template>
              <el-table-column label="事项" min-width="240" show-overflow-tooltip>
                <template #default="{ row }">
                  <div class="item-title">
                    <strong>{{ row.recordTitle }}</strong>
                    <span>
                      {{ row.recordNo || '手工补充' }} · {{ row.handoverNo }} ·
                      {{ row.shiftName || '-' }}
                    </span>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="来源 / 分组" width="130">
                <template #default="{ row }">
                  <el-tag size="small" effect="plain">{{
                    row.source ? itemSourceLabel(row) : '手工'
                  }}</el-tag>
                  <el-tag
                    v-if="row.itemGroup === 'FOCUS'"
                    size="small"
                    type="warning"
                    effect="plain"
                    style="margin-left: 4px"
                    >关注</el-tag
                  >
                </template>
              </el-table-column>
              <el-table-column label="责任人" width="130" show-overflow-tooltip>
                <template #default="{ row }">
                  <div class="track-person">
                    <span>{{
                      row.currentAssigneeName || row.assignedToName || row.assigneeName || '未指派'
                    }}</span>
                    <small v-if="row.assignedToName">接班指派</small>
                  </div>
                </template>
              </el-table-column>
              <el-table-column label="整改时限" width="150">
                <template #default="{ row }">
                  <span :class="{ 'track-overdue': row.overdue }">
                    {{ row.correctionDeadline ? formatDateTime(row.correctionDeadline) : '—' }}
                  </span>
                  <el-tag v-if="row.overdue" size="small" type="danger" style="margin-left: 4px"
                    >超时</el-tag
                  >
                </template>
              </el-table-column>
              <el-table-column label="当前状态" width="100" align="center">
                <template #default="{ row }">
                  <AppStatusTag
                    :status="row.closed ? '已闭环' : getStatusLabel(row.currentStatus || row.snapshotStatus)"
                    :type="row.closed ? 'success' : 'warning'"
                  />
                </template>
              </el-table-column>
              <el-table-column label="签字时间" width="145">
                <template #default="{ row }">{{ formatDateTime(row.confirmedAt) }}</template>
              </el-table-column>
              <el-table-column label="操作" width="105" fixed="right" align="center">
                <template #default="{ row }">
                  <el-button
                    v-if="trackHasSourceJump(row)"
                    link
                    type="primary"
                    @click="openTrackRecord(row)"
                    >{{ row.recordId ? '查看台账' : '查看原单' }}</el-button
                  >
                  <el-button
                    v-if="
                      row.manualFlag &&
                      !row.closed &&
                      !authStore.readOnly &&
                      (authStore.hasPermission('emg:duty:handover:create') ||
                        authStore.hasPermission('emg:duty:handover:review'))
                    "
                    link
                    type="primary"
                    @click="closeTrackItem(row)"
                    >标记闭环</el-button
                  >
                  <span v-if="!trackHasSourceJump(row) && !(row.manualFlag && !row.closed)" class="muted">{{
                    row.closed ? '已闭环' : '—'
                  }}</span>
                </template>
              </el-table-column>
            </el-table>
          </div>
          <template #footer>
            <AppPagination
              v-model:page="trackPage"
              v-model:page-size="trackSize"
              :total="trackTotal"
              @change="loadTracking"
            />
          </template>
        </AppWorkspaceCard>
      </div>

      <div v-show="tab === 'history'" class="handover-pane">
    <AppWorkspaceCard :padded="false">
      <template #toolbar>
        <div class="panel-title">交接记录</div>
        <el-button
          class="history-refresh"
          :icon="Refresh"
          circle
          title="刷新"
          aria-label="刷新"
          :loading="loading"
          @click="loadAll"
        />
      </template>
      <div class="table-body">
      <el-table :data="history" row-key="handoverId" height="100%">
        <template #empty>
          <AppEmptyState compact description="暂无交接记录" />
        </template>
        <el-table-column prop="handoverNo" label="交接单号" width="155" />
        <el-table-column label="交接日期" width="105">
          <template #default="{ row }">{{ row.handoverDate }}</template>
        </el-table-column>
        <el-table-column label="班次" width="96">
          <template #default="{ row }">{{ row.shiftName || '-' }}</template>
        </el-table-column>
        <el-table-column label="交班 → 接班" min-width="180" show-overflow-tooltip>
          <template #default="{ row }">
            {{ row.outgoingLeaderName || '-' }} → {{ row.incomingLeaderName || '待选择' }}
          </template>
        </el-table-column>
        <el-table-column label="事项" width="115">
          <template #default="{ row }">
            {{ row.itemTotal }} 项 / 关注 {{ row.focusTotal }}
          </template>
        </el-table-column>
        <el-table-column label="状态" width="96" align="center">
          <template #default="{ row }">
            <AppStatusTag
              :status="statusMeta[row.handoverStatus as DutyHandoverStatus].label"
              :type="statusMeta[row.handoverStatus as DutyHandoverStatus].type"
            />
          </template>
        </el-table-column>
        <el-table-column label="签字时间" width="160">
          <template #default="{ row }">{{ formatDateTime(row.confirmedAt) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="108" fixed="right" align="center">
          <template #default="{ row }">
            <el-button
              v-if="
                !authStore.readOnly &&
                (row.pendingAction ||
                  canAssignHandover(row) ||
                  canFeedbackFor(row) ||
                  (canManageOwn &&
                    ['DRAFT', 'REVIEW', 'PENDING'].includes(row.handoverStatus) &&
                    row.outgoingLeaderId === myId))
              "
              link
              type="primary"
              @click="openFromHistory(row.handoverId)"
              >{{
                row.handoverStatus === 'CONFIRMED'
                  ? canAssignHandover(row)
                    ? '查看指派'
                    : '查看反馈'
                  : '办理'
              }}</el-button
            >
            <el-button v-else link type="primary" :icon="View" @click="openDetail(row.handoverId)"
              >查看</el-button
            >
          </template>
        </el-table-column>
      </el-table>
      </div>
      <template #footer>
        <AppPagination
          v-model:page="historyPage"
          v-model:page-size="historySize"
          :total="historyTotal"
          @change="loadHistory"
        />
      </template>
    </AppWorkspaceCard>
      </div>
    </div>
    </div>

    <el-dialog v-model="manualVisible" title="手工补充交接事项" width="520px">
      <el-form label-position="top">
        <el-form-item label="事项标题" required>
          <el-input v-model="manualForm.recordTitle" maxlength="200" />
        </el-form-item>
        <el-form-item label="交接说明">
          <el-input v-model="manualForm.remark" type="textarea" :rows="3" maxlength="500" />
        </el-form-item>
        <el-form-item label="重点关注">
          <el-switch v-model="manualForm.focusFlag" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="manualVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="addManual">保存补充</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="submitVisible"
      :title="reviewRequired ? '提交交接审核' : '提交交接确认'"
      width="520px"
    >
      <el-form label-position="top">
        <el-form-item label="接班值班长" required>
          <el-select
            v-model="submitForm.incomingLeaderId"
            class="full-width"
            placeholder="选择接班值班长"
          >
            <el-option
              v-for="leader in leaders"
              :key="leader.userId"
              :label="
                leader.userId === expectedIncomingLeaderId
                  ? `${leader.nickName}（排班下一班组长）`
                  : leader.nickName
              "
              :value="leader.userId"
            />
          </el-select>
          <div class="dialog-hint">
            默认推荐排班下一班组长；可改选本机构其他有接班权人员，改选后须填写代班说明。
          </div>
        </el-form-item>
        <el-form-item label="代班说明（接班人与排班下一班组长不同时填写）" :required="substituteIncoming">
          <el-input
            v-model="submitForm.handoverNote"
            type="textarea"
            :rows="2"
            maxlength="500"
            show-word-limit
            placeholder="如：下一班组长请假，由 XX 代班"
          />
        </el-form-item>
        <el-form-item label="值班记事（交班说明）" :required="!active?.items.length">
          <el-input
            v-model="submitForm.notes"
            type="textarea"
            :rows="5"
            maxlength="1000"
            show-word-limit
            placeholder="当班运行情况、遗留问题、需接班人关注的事项"
          />
          <div v-if="!active?.items.length" class="dialog-hint">
            当前没有未闭环事项，请填写值班记事后再提交。
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="submitVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="saveSubmit">{{
          reviewRequired ? '提交审核' : '提交交接'
        }}</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="decisionVisible"
      :title="decisionForm.action === 'return' ? '退回交接单' : '批准交接单'"
      width="520px"
    >
      <el-form label-position="top">
        <el-form-item
          :label="decisionForm.action === 'return' ? '退回原因' : '审核意见'"
          :required="decisionForm.action === 'return'"
        >
          <el-input
            v-model="decisionForm.opinion"
            type="textarea"
            :rows="4"
            maxlength="500"
            show-word-limit
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="decisionVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="saveDecision">
          {{ decisionForm.action === 'return' ? '确认退回' : '确认批准' }}
        </el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="confirmVisible"
      title="接班确认"
      width="520px"
      @closed="confirmForm.signPassword = ''"
    >
      <el-alert
        type="info"
        :closable="false"
        show-icon
        title="请逐项核对交接事项后确认接班并归档。"
        class="dialog-alert"
      />
      <div class="confirm-summary">
        <p><span>交班人</span><strong>{{ active?.outgoingLeaderName || '-' }}</strong></p>
        <p><span>交接事项</span><strong>{{ active?.items.length || 0 }} 项</strong></p>
        <p class="confirm-notes">
          <span>值班记事</span><em>{{ active?.notes || '无' }}</em>
        </p>
      </div>
      <el-checkbox v-if="!active?.items.length" v-model="confirmForm.readNote" class="confirm-check">
        已阅读值班记事，确认接班
      </el-checkbox>
      <el-form label-position="top">
        <el-form-item label="接班反馈（选填）">
          <el-input
            v-model="confirmForm.opinion"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
          />
        </el-form-item>
        <div class="confirm-tip-row">
          <p class="confirm-tip">
            已核对 {{ checkedIds.length }} / {{ active?.items.length || 0 }} 项
          </p>
          <el-button
            v-if="(active?.items.length || 0) > 0 && !allChecked"
            link
            type="primary"
            @click="toggleCheckAll(true)"
          >
            一键全选已核对
          </el-button>
        </div>
      </el-form>
      <template #footer>
        <el-button @click="confirmVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="saveConfirm">签字归档</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="assignVisible" title="接班指派" width="480px">
      <div v-if="assignTargets.length">
        <div class="assign-card">
          <strong>{{
            assignTargets.length === 1 ? assignTargets[0].recordTitle : `已选 ${assignTargets.length} 项`
          }}</strong>
          <span>{{
            assignTargets.length === 1
              ? assignTargets[0].recordNo || '手工补充'
              : '批量指派给同一名组员'
          }}</span>
        </div>
        <el-form label-position="top">
          <el-form-item label="指派给组员" required>
            <el-select
              v-model="assignForm.assigneeId"
              class="full-width"
              placeholder="选择组员"
              :disabled="!users.length"
            >
              <el-option
                v-for="user in users"
                :key="user.userId"
                :label="user.nickName"
                :value="user.userId"
              />
            </el-select>
            <p v-if="!users.length" class="assign-hint">
              你所在的班组还没有组员，请先在“业务配置 → 班组与人员”里配置。
            </p>
          </el-form-item>
        </el-form>
      </div>
      <template #footer>
        <el-button @click="assignVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="saveAssign">确定指派</el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="detailVisible" title="交接单详情" size="var(--drawer-lg)">
      <div v-if="detailData" class="detail-panel">
        <div class="handover-head">
          <div>
            <div class="handover-no">{{ detailData.handoverNo }}</div>
            <div class="handover-meta">
              {{ detailData.handoverDate }} · {{ detailData.shiftName || '-' }} ·
              {{ detailData.outgoingLeaderName || '-' }} →
              {{ detailData.incomingLeaderName || '-' }}
            </div>
          </div>
          <AppStatusTag
            :status="statusMeta[detailData.handoverStatus].label"
            :type="statusMeta[detailData.handoverStatus].type"
          />
        </div>
        <el-descriptions :column="2" size="small" border class="detail-desc">
          <el-descriptions-item label="交接项">{{ detailData.itemTotal }} 项</el-descriptions-item>
          <el-descriptions-item label="重点关注"
            >{{ detailData.focusTotal }} 项</el-descriptions-item
          >
          <el-descriptions-item label="核对情况"
            >{{ detailData.checkedTotal ?? 0 }} /
            {{ detailData.itemTotal }} 项</el-descriptions-item
          >
          <el-descriptions-item label="提交时间">{{
            formatDateTime(detailData.submittedAt)
          }}</el-descriptions-item>
          <el-descriptions-item label="签字时间">{{
            formatDateTime(detailData.confirmedAt)
          }}</el-descriptions-item>
        </el-descriptions>
        <section v-if="handoverGroups.length" class="app-drawer-section">
          <div class="app-drawer-section__head">
            <h4 class="app-drawer-section__title">待交接业务事项</h4>
            <span class="muted">点击分组直达对应业务核查</span>
          </div>
          <div class="handover-groups">
            <button
              v-for="group in handoverGroups"
              :key="group.key"
              type="button"
              class="handover-group"
              @click="goHandoverGroup(group.path)"
            >
              <span class="handover-group__label">{{ group.label }}</span>
              <b class="handover-group__count">{{ group.count }}</b>
            </button>
          </div>
        </section>
        <section class="app-drawer-section">
          <div class="app-drawer-section__head">
            <h4 class="app-drawer-section__title">值班记事</h4>
          </div>
          <p class="notes-text">{{ detailData.notes || '无值班记事' }}</p>
        </section>
        <section class="app-drawer-section">
          <div class="app-drawer-section__head">
            <h4 class="app-drawer-section__title">
              {{ detailData.handoverStatus === 'CONFIRMED' ? '交接底账' : '交接事项' }}
            </h4>
          </div>
          <el-table :data="detailData.items" size="small">
            <el-table-column label="分组" width="100">
              <template #default="{ row }">
                {{ row.itemGroup === 'FOCUS' ? '重点关注' : '未闭环' }}
              </template>
            </el-table-column>
            <el-table-column label="事项" min-width="175">
              <template #default="{ row }">
                <div class="item-title">
                  <strong>{{ row.recordTitle }}</strong><span>{{
                    row.recordNo || '手工补充'
                  }}</span>
                </div>
              </template>
            </el-table-column>
            <el-table-column label="交接时 状态 / 责任人" min-width="145" align="center">
              <template #default="{ row }"
                >{{ itemStatusLabel(row) }} /
                {{ row.assigneeName || '未指派' }}</template
              >
            </el-table-column>
            <el-table-column
              v-if="detailData.handoverStatus === 'CONFIRMED'"
              label="当前 状态 / 责任人"
              min-width="162" align="center">
              <template #default="{ row }">
                <div>
                  {{ currentStatusText(row)
                  }}<template v-if="row.currentRecordStatus">
                    / {{ row.currentAssigneeName || '未指派' }}</template
                  >
                </div>
                <el-button
                  v-if="
                    row.recordId &&
                    row.currentRecordStatus &&
                    authStore.hasPermission('emg:duty:record:list') &&
                    authStore.hasPermission('emg:duty:record:view')
                  "
                  link
                  type="primary"
                  @click="openRecord(row)"
                  >查看台账</el-button
                >
              </template>
            </el-table-column>
            <el-table-column label="核对" width="78">
              <template #default="{ row }">{{ row.checkedFlag ? '已核对' : '未核对' }}</template>
            </el-table-column>
          </el-table>
        </section>
        <section v-if="detailData.events?.length" class="app-drawer-section">
          <div class="app-drawer-section__head">
            <h4 class="app-drawer-section__title">办理记录</h4>
          </div>
          <div class="app-compact-timeline">
            <el-timeline>
              <el-timeline-item v-for="event in detailData.events" :key="event.eventId">
                <div class="log-head">
                  <b>{{ eventLabels[event.action] || event.action }}</b>
                  <span class="log-time">{{ formatDateTime(event.occurredAt) }}</span>
                </div>
                <p class="log-remark">
                  {{ event.actorName || '系统' }}<template v-if="event.opinion"> · {{ event.opinion }}</template>
                </p>
              </el-timeline-item>
            </el-timeline>
          </div>
        </section>
        <section class="app-drawer-section">
          <div class="app-drawer-section__head">
            <h4 class="app-drawer-section__title">附件（{{ detailData.attachments.length }}）</h4>
          </div>
          <div v-if="!detailData.attachments.length" class="app-inline-empty">暂无附件</div>
          <div v-else class="app-attachment-chips">
            <div
              v-for="attachment in detailData.attachments"
              :key="attachment.attachmentId"
              class="app-attachment-chip"
            >
              <span class="app-attachment-chip__name">{{ attachment.fileName }}</span>
              <span class="app-attachment-chip__size">{{ formatFileSize(attachment.fileSize) }}</span>
              <el-button link type="primary" size="small" @click="downloadAttachment(attachment)"
                >下载</el-button
              >
            </div>
          </div>
        </section>
      </div>
      <template #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
        <el-button
          v-if="canExport && detailData?.handoverStatus === 'CONFIRMED'"
          type="primary"
          :icon="Printer"
          @click="printHandover(detailData)"
          >打印整单</el-button
        >
      </template>
    </el-drawer>

    <el-drawer v-model="statsVisible" title="交接班统计（近 6 个月统计）" size="var(--drawer-md)">
      <div v-loading="statsLoading" class="handover-stats">
        <template v-if="stats">
          <div class="stats-grid">
            <div><span>交接单总数（近 6 个月）</span><strong>{{ stats.total }}</strong></div>
            <div><span>已签字归档</span><strong>{{ stats.confirmed }}</strong></div>
            <div><span>待审核</span><strong>{{ stats.pendingReview }}</strong></div>
            <div><span>待接班确认</span><strong>{{ stats.pendingConfirm || 0 }}</strong></div>
            <div><span>退回补正</span><strong>{{ stats.returned }}</strong></div>
            <div><span>草稿</span><strong>{{ stats.draft || 0 }}</strong></div>
            <div><span>超期未确认</span><strong class="danger">{{ stats.overdue }}</strong></div>
            <div><span>平均确认耗时</span><strong>{{ stats.avgConfirmHours == null ? '—' : stats.avgConfirmHours + ' 小时' }}</strong></div>
          </div>
          <h4>近 6 个月趋势</h4>
          <el-table :data="stats.monthly" size="small" row-key="month">
            <el-table-column prop="month" label="月份" width="120" />
            <el-table-column prop="total" label="交接单数" width="110" />
            <el-table-column prop="confirmed" label="已确认" width="100" />
            <el-table-column label="确认率">
              <template #default="{ row }">{{
                row.total > 0 ? ((row.confirmed * 100) / row.total).toFixed(1) + '%' : '—'
              }}</template>
            </el-table-column>
          </el-table>
          <AppEmptyState v-if="!stats.total" description="暂无可统计的交接单" />
        </template>
        <AppEmptyState v-else-if="!statsLoading" description="统计加载失败，请刷新" />
      </div>
    </el-drawer>

    <el-dialog v-model="feedbackVisible" title="提交交接反馈" width="520px" append-to-body>
      <p class="muted">反馈会记录到交接单流转记录，用于交接问题跟踪和改进。</p>
      <el-input
        v-model="feedbackText"
        type="textarea"
        :rows="4"
        maxlength="1000"
        show-word-limit
        placeholder="填写交接问题、建议或需改进的事项"
      />
      <template #footer>
        <el-button @click="feedbackVisible = false">取消</el-button>
        <el-button type="primary" :loading="feedbackSaving" @click="submitFeedback">提交反馈</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.handover-groups {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.handover-group {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  border: 1px solid var(--line-2);
  border-radius: 999px;
  background: var(--panel);
  color: var(--ink-2);
  font-size: 12px;
  cursor: pointer;
  transition:
    border-color 0.15s,
    background 0.15s;
}

.handover-group:hover {
  border-color: var(--brand);
  background: var(--brand-soft, var(--primary-soft-2));
}

.handover-group__count {
  color: var(--brand);
  font-family: var(--num-font);
  font-size: 13px;
}

.workflow-alert {
  margin-bottom: 16px;
}
.shift-context-alert :deep(.el-alert__title) {
  font-size: 13px;
  letter-spacing: 0.2px;
}
.workflow-history {
  margin-top: 20px;
}
.workflow-event {
  padding: 8px 0;
  overflow-wrap: anywhere;
}
.workflow-event span {
  margin-left: 10px;
  color: var(--el-text-color-secondary);
}
.workflow-event p {
  margin: 4px 0 0;
  white-space: pre-wrap;
}
.handover-page {
  gap: var(--space-3);
}

.page-card {
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow);
}

.active-card {
  padding: 16px 18px;
}

.pending-shifts {
  margin-bottom: 12px;
  padding: 14px 18px 6px;
}

.pending-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 8px;
}

.pending-head h3 {
  margin: 0 0 4px;
  color: var(--ink);
  font-size: 15px;
}

.pending-head p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 12px;
}

.handover-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.handover-no {
  color: var(--brand);
  font-size: 13px;
  font-weight: 600;
}

.handover-meta {
  margin-top: 4px;
  color: var(--ink-4);
  font-size: 13px;
}

.handover-steps {
  margin: 14px 0 16px;
}

.handover-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: 16px;
}

.items-panel {
  min-width: 0;
  border: 1px solid var(--line-2);
  border-radius: 7px;
}

.check-all {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}

.panel-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 0;
  padding: 11px 14px;
  border-bottom: 1px solid var(--line-2);
}

.items-panel > .panel-toolbar {
  margin-bottom: 0;
}

.panel-title {
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
}

.counts {
  margin-left: 8px;
  color: var(--ink-4);
  font-size: 12px;
  font-weight: 400;
}

.toolbar-actions {
  display: flex;
  gap: 8px;
}

.item-title {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.item-title strong {
  color: var(--ink-2);
  font-size: 13px;
}

.item-title span {
  color: var(--ink-4);
  font-size: 11px;
}

.manual-tag {
  margin-left: 4px;
}

.assigned {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}

.assigned strong {
  color: var(--brand);
  font-size: 12px;
}

.assigned small {
  color: var(--ink-4);
  font-size: 11px;
}

.side-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.side-section {
  border: 1px solid var(--line-2);
  border-radius: 7px;
  padding: 12px;
}

.side-section h4 {
  margin: 0 0 9px;
  color: var(--ink-2);
  font-size: 13px;
}

.section-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.notes-text {
  margin: 0;
  color: var(--ink-3);
  font-size: 13px;
  line-height: 1.7;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.attachment-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.attachment-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 9px;
  border: 1px solid var(--line-2);
  border-radius: 6px;
  background: var(--panel);
  font-size: 12px;
}

.attachment-item span {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.attachment-item small {
  color: var(--ink-4);
}

.side-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.side-actions p {
  margin: 0;
  color: var(--ink-4);
  font-size: 12px;
  line-height: 1.6;
}

.withdraw-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
}

.empty-card {
  padding: 36px 20px;
  text-align: center;
}

.empty-card p {
  margin: 0 0 16px;
  color: var(--ink-4);
  font-size: 13px;
}

.full-width {
  width: 100%;
}

.muted {
  color: var(--ink-muted);
  font-size: 12px;
}

.dialog-alert {
  margin-bottom: 12px;
}

.confirm-tip-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.confirm-tip {
  margin: 0;
  color: var(--ink-4);
  font-size: 12px;
}

.dialog-hint {
  margin-top: 6px;
  color: var(--warning-ink);
  font-size: 12px;
  line-height: 1.5;
}

.confirm-summary {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
  padding: 10px 12px;
  border: 1px solid var(--line-2);
  border-radius: 7px;
  background: var(--surface-tint);
  font-size: 13px;
}

.confirm-summary p {
  display: flex;
  gap: 8px;
  margin: 0;
}

.confirm-summary span {
  flex: 0 0 64px;
  color: var(--ink-4);
}

.confirm-notes em {
  color: var(--ink-2);
  font-style: normal;
  white-space: pre-wrap;
}

.confirm-check {
  margin-bottom: 12px;
}

.assign-card {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin-bottom: 14px;
  padding: 10px 12px;
  border: 1px solid var(--line-2);
  border-radius: 7px;
  background: var(--surface-tint);
}

.assign-card strong {
  color: var(--ink-2);
}

.assign-card span {
  color: var(--ink-4);
  font-size: 12px;
}

.assign-hint {
  margin: 6px 0 0;
  color: var(--ink-4);
  font-size: 12px;
  line-height: 1.5;
}

.handover-stats {
  display: grid;
  gap: 16px;
}
.stats-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 10px;
}
.stats-grid > div {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px;
  background: var(--surface-tint);
  border-radius: 8px;
}
.stats-grid span {
  color: var(--ink-4);
  font-size: 12px;
}
.stats-grid strong {
  font-size: 20px;
  color: var(--ink);
}
.stats-grid .danger {
  color: var(--danger-ink);
}

.detail-desc {
  margin-bottom: 4px;
}

.handover-tabs {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  overflow: auto;
  padding-bottom: var(--space-2);
}

.handover-pane {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
}

.pane-filter-wrap,
.history-refresh {
  margin-left: auto;
}

.table-body {
  flex: 1;
  min-height: 0;
  padding: 0 16px;
}

.track-person {
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.track-person small {
  color: var(--ink-4);
  font-size: 10.5px;
}

.track-overdue {
  color: var(--danger-ink);
  font-weight: 600;
}

@media (max-width: 1100px) {
  .handover-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 800px) {
  .page-header {
    flex-direction: column;
  }
}
</style>
