<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox, type UploadRequestOptions } from 'element-plus'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import {
  ArrowDown,
  MapLocation,
  Plus,
  Printer,
  Refresh,
  Search,
  Upload,
} from '@element-plus/icons-vue'
import {
  archiveDutyRecord,
  assignDutyRecord,
  addDutyRecord,
  deleteDutyRecord,
  downloadDutyRecordAttachment,
  editDutyRecord,
  focusDutyRecord,
  getDutyAssigneeOptions,
  getDutyRecord,
  getDutyRecordSummary,
  getDutyRecordTypeCounts,
  listDutyRecords,
  pageDutyRecords,
  processDutyRecord,
  reviewDutyRecord,
  uploadDutyRecordAttachment,
} from '@/api/duty'
import { exportDutyRecordsCsv } from '@/utils/dutyExport'
import { printDocument } from '@/utils/printDocument'
import {
  EXTRA_FIELD_LABELS,
  RECORD_TYPE_FIELDS,
  SOURCE_OPTIONS,
  STATUS_OPTIONS,
  TYPE_OPTIONS,
  formatDateTime,
  getSourceLabel,
  getStatusLabel,
  getStatusTagType,
  getTypeLabel,
} from '@/config/duty'
import DutyDocumentsPanel from './DutyDocumentsPanel.vue'
import { useAuthStore } from '@/stores/auth'
import { getOrgOptions } from '@/api/system'
import { useDictOptions } from '@/composables/useDictOptions'
import { useVisualRegions } from '@/composables/useVisualRegions'
import { validateWarehouseCoordPair } from '@/utils/resource'
import WarehouseCoordPicker from '@/views/resource/WarehouseCoordPicker.vue'
import { linkDutyRecordEvent } from '@/api/event'
import { listPlanEvents } from '@/api/plan'
import type { UserOption } from '@/types/system'
import { PLAN_EVENT_TYPES, type PlanEvent } from '@/types/plan'
import type {
  DutyRecord,
  DutyRecordAttachment,
  DutyRecordProcessRequest,
  DutyRecordReviewRequest,
  DutyRecordStatus,
  DutyRecordType,
  DutySourceType,
} from '@/types/duty'
import { downloadBlob } from '@/utils/download'

type ScopeKey = 'all' | 'group' | 'mine' | 'todo' | 'review' | 'focus'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
// 管理身份按权限码判定，自定义角色勾了对应权限即可生效
const isLeader = computed(() => authStore.hasPermission('emg:duty:record:review'))
const isAdmin = computed(() => authStore.hasPermission('emg:duty:record:archive'))
const showGroupTab = computed(() => !isLeader.value && !isAdmin.value)
const showReviewScope = computed(() => authStore.hasPermission('emg:duty:record:review'))

const documentsPanel = ref<InstanceType<typeof DutyDocumentsPanel>>()
/** 页面一级视图：值班台账 / 收发文 */
const viewTab = ref<'records' | 'documents'>('records')
const documentStatus = ref('')
const documentAck = ref(false)
const canViewDocuments = computed(
  () =>
    authStore.hasPermission('emg:duty:document:list') ||
    authStore.hasPermission('emg:duty:document:approve') ||
    authStore.hasPermission('emg:duty:document:create'),
)
const records = ref<DutyRecord[]>([])
const loading = ref(false)
const total = ref(0)
const scope = ref<ScopeKey>('all')
const openOnly = ref(false)
const users = ref<UserOption[]>([])
const summary = reactive({ today: 0, pending: 0, mine: 0, unclosed: 0, focus: 0 })
const typeCounts = reactive({
  total: 0,
  open: 0,
  focus: 0,
  reviewPending: 0,
  counts: {} as Record<string, number>,
})
const query = reactive({
  keyword: '',
  recordType: '' as DutyRecordType | '',
  source: '' as DutySourceType | '',
  recordStatus: '' as DutyRecordStatus | '',
  shiftDate: '' as string,
  pageNum: 1,
  pageSize: 20,
})

const detailVisible = ref(false)
const detailRecord = ref<DutyRecord>()
const linkDialog = ref(false)
const linkSaving = ref(false)
const linkEvents = ref<PlanEvent[]>([])
const linkForm = reactive({
  mode: 'existing' as 'existing' | 'new',
  eventId: undefined as number | undefined,
  title: '',
  category: '交通事故',
  level: '',
  impactDegree: '',
  road: '',
  direction: '',
  region: '',
  regionId: null as number | null,
  longitude: null as number | null,
  latitude: null as number | null,
  occurredAt: '',
  location: '',
  description: '',
})
/** 标准区域与路线候选：一张图区域坐标跨模块复用 */
const { regions: visualRegions, regionOptions, roadOptions } = useVisualRegions()
const linkCoordPickerVisible = ref(false)
const canLinkEvent = computed(() => !authStore.readOnly && authStore.hasPermission('event:link'))
const detailLoading = ref(false)

const formVisible = ref(false)
const formMode = ref<'create' | 'edit'>('create')
const editingId = ref<number>()
const submitting = ref(false)
const form = reactive({
  type: 'VISITOR' as DutyRecordType,
  title: '',
  content: '',
  happenTime: '',
  location: '',
  involvedUnit: '',
  contactName: '',
  contactPhone: '',
  assigneeId: undefined as number | undefined,
  focusFlag: false,
  directClose: false,
  remark: '',
  extraFields: {} as Record<string, string>,
  attachments: [] as DutyRecordAttachment[],
})

const processVisible = ref(false)
const processRecord = ref<DutyRecord>()
const processForm = reactive({ result: '', followUp: '' })
const reviewVisible = ref(false)
const reviewRecord = ref<DutyRecord>()
const reviewForm = reactive({ outcome: '' as '' | 'approve' | 'return', comment: '', correctionDeadline: '' })
const reviewing = ref(false)
const processing = ref(false)
const assignVisible = ref(false)
const assignRecord = ref<DutyRecord>()
const assignForm = reactive({ assigneeId: undefined as number | undefined, remark: '' })

const currentUserId = computed(() => authStore.userInfo?.user.userId)
const typeOptions = computed(() =>
  TYPE_OPTIONS.filter((item) => formMode.value === 'edit' || item.value !== 'PHONE'),
)
const currentTypeFields = computed(() => RECORD_TYPE_FIELDS[form.type] || [])
const { dictOptions, loadDictOptions } = useDictOptions([
  'emg_weather_warning_type',
  'emg_weather_warning_level',
])
const orgOptions = ref<{ orgId: number; orgName: string }[]>([])

async function loadOrgOptions() {
  try {
    // 走只读脱敏机构选项，普通业务角色无需 sys:org:list 菜单权限
    orgOptions.value = await getOrgOptions()
  } catch {
    orgOptions.value = []
  }
}
const fieldLabels = (() => {
  const labels: Record<string, string> = { ...EXTRA_FIELD_LABELS }
  Object.values(RECORD_TYPE_FIELDS).forEach((fields) => {
    fields.forEach((field) => {
      labels[field.key] = field.label
    })
  })
  return labels
})()

/** 无信息记录查看权时只允许通过 query 唤起收发文/转接咨诉抽屉，不拉取记录数据（避免 403） */
const canViewRecords = computed(() => authStore.hasPermission('emg:duty:record:list'))

function applyRouteQuery() {
  const scopeQuery = String(route.query.scope || '')
  if (['mine', 'group', 'todo', 'review', 'focus'].includes(scopeQuery)) {
    scope.value = scopeQuery as ScopeKey
  }
  // 历史站内信链接：转接咨诉已收口到通信受理页，收到 ?transfers=1 时无损重定向
  if (route.query.transfers === '1') {
    const query: Record<string, string> = { tab: 'TRANSFER' }
    if (route.query.transferStatus) query.transferStatus = String(route.query.transferStatus)
    if (route.query.transferMine === '1') query.transferMine = '1'
    void router.replace({ path: '/duty/communications', query })
    return
  }
  if (route.query.documents === '1' && canViewDocuments.value) {
    documentStatus.value = String(route.query.documentStatus || '')
    documentAck.value = route.query.documentScope === 'ack'
    viewTab.value = 'documents'
    void nextTick(() =>
      documentsPanel.value?.open({ status: documentStatus.value, ack: documentAck.value }),
    )
  }
  const recordId = Number(route.query.recordId)
  if (recordId && canViewRecords.value) {
    void openDetail(recordId)
  } else if (route.query.action === 'create' && !authStore.readOnly && canViewRecords.value) {
    openCreate()
  }
}

/** 切换一级页签：值班台账按权限加载数据，收发文直接铺满主工作区 */
function changeViewTab() {
  if (viewTab.value === 'documents') {
    void nextTick(() => documentsPanel.value?.open())
    return
  }
  if (canViewRecords.value) {
    void loadRecords()
    void loadSummary()
    void loadCounts()
  }
}

onMounted(() => {
  void loadDictOptions()
  void loadOrgOptions()
  if (!canViewRecords.value && canViewDocuments.value) {
    viewTab.value = 'documents'
  }
  if (canViewRecords.value) {
    void loadRecords()
    void loadSummary()
    void loadCounts()
    void loadUsers()
  }
  applyRouteQuery()
})

// 同一页面内从工作台待办/站内信再次跳转时也要立即唤起对应抽屉
watch(
  () => route.query,
  () => {
    if (canViewRecords.value) {
      void loadRecords()
      void loadSummary()
      void loadCounts()
    }
    applyRouteQuery()
  },
)

// 切换机构或进入只读监管视图时，关闭抽屉并清空旧机构缓存后重新拉取
watch(
  () => authStore.scopeVersion,
  () => {
    detailVisible.value = false
    formVisible.value = false
    linkDialog.value = false
    processVisible.value = false
    reviewVisible.value = false
    assignVisible.value = false
    detailRecord.value = undefined
    records.value = []
    total.value = 0
    Object.assign(summary, { today: 0, pending: 0, mine: 0, unclosed: 0, focus: 0 })
    Object.assign(typeCounts, { total: 0, open: 0, focus: 0, reviewPending: 0, counts: {} })
    if (viewTab.value === 'documents') {
      void documentsPanel.value?.refresh()
    }
    if (canViewRecords.value) {
      void loadRecords()
      void loadSummary()
      void loadCounts()
    }
  },
)

function todayString() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

function nowString() {
  const now = new Date()
  const hours = String(now.getHours()).padStart(2, '0')
  const minutes = String(now.getMinutes()).padStart(2, '0')
  return `${todayString()} ${hours}:${minutes}:00`
}

async function loadUsers() {
  try {
    users.value = await getDutyAssigneeOptions()
  } catch {
    users.value = []
  }
}

async function loadRecords() {
  loading.value = true
  try {
    const page = await pageDutyRecords({
      keyword: query.keyword.trim() || undefined,
      recordType: query.recordType || undefined,
      source: query.source || undefined,
      recordStatus: scope.value === 'review' ? 'PENDING_REVIEW' : query.recordStatus || undefined,
      reviewStatus: scope.value === 'review' ? 'PENDING' : undefined,
      openOnly: openOnly.value || undefined,
      shiftDate: query.shiftDate || undefined,
      mine: scope.value === 'mine' || undefined,
      todo: scope.value === 'todo' || undefined,
      groupView: scope.value === 'group' || undefined,
      focusFlag: scope.value === 'focus' ? true : undefined,
      includeChildren: authStore.includeChildren,
      pageNum: query.pageNum,
      pageSize: query.pageSize,
    })
    records.value = page.records
    total.value = page.total
  } catch {
    records.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

async function loadSummary() {
  try {
    Object.assign(summary, await getDutyRecordSummary(todayString()))
  } catch {
    Object.assign(summary, { today: 0, pending: 0, mine: 0, unclosed: 0, focus: 0 })
  }
}

async function loadCounts() {
  try {
    Object.assign(typeCounts, await getDutyRecordTypeCounts())
  } catch {
    Object.assign(typeCounts, {
      total: 0,
      open: 0,
      focus: 0,
      reviewPending: 0,
      counts: {},
    })
  }
}

function refreshAll() {
  void Promise.all([loadRecords(), loadSummary(), loadCounts()])
}

function handleSearch() {
  query.pageNum = 1
  void loadRecords()
}

function handleReset() {
  Object.assign(query, {
    keyword: '',
    recordType: '',
    source: '',
    recordStatus: '',
    shiftDate: '',
    pageNum: 1,
  })
  scope.value = 'all'
  openOnly.value = false
  void loadRecords()
}

function handleScopeChange() {
  openOnly.value = false
  query.pageNum = 1
  void loadRecords()
}

function pickType(type: DutyRecordType | '') {
  openOnly.value = false
  query.recordType = query.recordType === type ? '' : type
  query.pageNum = 1
  void loadRecords()
}

function pickOpen() {
  query.recordType = ''
  openOnly.value = !openOnly.value
  query.pageNum = 1
  void loadRecords()
}

function pickScope(key: ScopeKey) {
  scope.value = key
  openOnly.value = false
  query.pageNum = 1
  void loadRecords()
}

const dayGroups = computed(() => {
  const groups: { key: string; label: string; items: DutyRecord[] }[] = []
  const index = new Map<string, number>()
  for (const record of records.value) {
    const key = recordDate(record)
    let at = index.get(key)
    if (at === undefined) {
      at = groups.length
      index.set(key, at)
      groups.push({ key, label: dayLabel(key), items: [] })
    }
    groups[at].items.push(record)
  }
  return groups
})

const scopeLabel = computed(() => {
  if (openOnly.value) return '未闭环事项'
  if (scope.value === 'review') return '待我复核'
  if (scope.value === 'mine') return '我的记录'
  if (scope.value === 'todo') return '待我处理'
  if (scope.value === 'focus') return '重点关注'
  if (scope.value === 'group') return '本组全部'
  return query.recordType ? getTypeLabel(query.recordType) : '全部记录'
})

function handlePageChange(page: number) {
  query.pageNum = page
  void loadRecords()
}

async function openDetail(id: number) {
  detailVisible.value = true
  detailLoading.value = true
  try {
    detailRecord.value = await getDutyRecord(id)
  } catch {
    detailVisible.value = false
  } finally {
    detailLoading.value = false
  }
}

async function openLinkEvent() {
  const record = detailRecord.value
  if (!record) return
  linkForm.mode = 'existing'
  linkForm.eventId = undefined
  linkForm.title = record.recordTitle || ''
  linkForm.category = '交通事故'
  linkForm.level = ''
  linkForm.impactDegree = ''
  linkForm.road = ''
  linkForm.direction = ''
  linkForm.region = ''
  linkForm.regionId = null
  linkForm.longitude = null
  linkForm.latitude = null
  linkForm.occurredAt = record.happenTime || ''
  linkForm.location = record.location || ''
  linkForm.description = record.recordContent || ''
  linkDialog.value = true
  try {
    const rows = await listPlanEvents()
    linkEvents.value = sortLinkEventsBySimilarity(
      rows.filter((item) => item.status !== 'CANCELED'),
      record,
    )
  } catch {
    linkEvents.value = []
  }
}

/** 选中标准区域：写入 regionId，并在路线为空时带出默认路线 */
function onLinkRegionPicked(name: string) {
  const hit = regionOptions.value.find((item) => item.regionName === name)
  linkForm.regionId = hit ? hit.regionId : null
  if (hit?.road && !linkForm.road.trim()) {
    linkForm.road = hit.road
  }
}

/** 采用标准区域中心坐标 */
function applyLinkRegionCoordinate() {
  const hit = visualRegions.value.find((item) => item.regionName === linkForm.region)
  if (!hit) {
    ElMessage.warning('请先选择标准区域')
    return
  }
  linkForm.longitude = Number(hit.lng)
  linkForm.latitude = Number(hit.lat)
}

function clearLinkCoordinate() {
  linkForm.longitude = null
  linkForm.latitude = null
}

function onLinkCoordPicked(coords: { lng: number | null; lat: number | null }) {
  linkForm.longitude = coords.lng
  linkForm.latitude = coords.lat
}

async function submitLinkEvent() {
  const record = detailRecord.value
  if (!record) return
  if (linkForm.mode === 'existing' && !linkForm.eventId) {
    ElMessage.warning('请选择要关联的事件')
    return
  }
  if (linkForm.mode === 'new' && (!linkForm.title.trim() || !linkForm.category)) {
    ElMessage.warning('请填写事件标题与事件类别')
    return
  }
  const coordinate = validateWarehouseCoordPair(linkForm.longitude, linkForm.latitude)
  if (!coordinate.ok) {
    ElMessage.warning(coordinate.message)
    return
  }
  linkSaving.value = true
  try {
    await linkDutyRecordEvent(record.recordId, {
      eventId: linkForm.mode === 'existing' ? linkForm.eventId : undefined,
      title: linkForm.mode === 'new' ? linkForm.title.trim() : undefined,
      category: linkForm.mode === 'new' ? linkForm.category : undefined,
      level: linkForm.mode === 'new' ? linkForm.level || undefined : undefined,
      impactDegree: linkForm.mode === 'new' ? linkForm.impactDegree || undefined : undefined,
      road: linkForm.mode === 'new' ? linkForm.road.trim() || undefined : undefined,
      direction: linkForm.mode === 'new' ? linkForm.direction.trim() || undefined : undefined,
      region: linkForm.mode === 'new' ? linkForm.region.trim() || undefined : undefined,
      regionId: linkForm.mode === 'new' ? (linkForm.regionId ?? undefined) : undefined,
      longitude: linkForm.mode === 'new' ? (coordinate.longitude ?? undefined) : undefined,
      latitude: linkForm.mode === 'new' ? (coordinate.latitude ?? undefined) : undefined,
      occurredAt: linkForm.mode === 'new' ? linkForm.occurredAt || undefined : undefined,
      location: linkForm.mode === 'new' ? linkForm.location || undefined : undefined,
      description: linkForm.mode === 'new' ? linkForm.description || undefined : undefined,
    })
    ElMessage.success('已关联事件')
    linkDialog.value = false
    await openDetail(record.recordId)
    await loadRecords()
  } catch {
    /* request 层提示 */
  } finally {
    linkSaving.value = false
  }
}

function openCreate(type: DutyRecordType = 'VISITOR') {
  formMode.value = 'create'
  editingId.value = undefined
  const safeType: DutyRecordType = type === 'PHONE' ? 'VISITOR' : type
  Object.assign(form, {
    type: safeType,
    title: safeType === 'SHIFT_LOG' ? `值班日志 ${todayString()}` : '',
    content: '',
    happenTime: nowString(),
    location: '',
    involvedUnit: '',
    contactName: '',
    contactPhone: '',
    assigneeId: undefined,
    focusFlag: false,
    directClose: false,
    remark: '',
    extraFields: {},
    attachments: [],
  })
  formVisible.value = true
}

async function openEdit(record: DutyRecord) {
  formMode.value = 'edit'
  editingId.value = record.recordId
  const detail = await getDutyRecord(record.recordId)
  Object.assign(form, {
    type: detail.recordType || 'VISITOR',
    title: detail.recordTitle,
    content: detail.recordContent || '',
    happenTime: detail.happenTime || nowString(),
    location: detail.location || '',
    involvedUnit: detail.involvedUnit || '',
    contactName: detail.contactName || '',
    contactPhone: detail.contactPhone || '',
    assigneeId: detail.assigneeId ?? undefined,
    focusFlag: detail.focusFlag,
    directClose: false,
    remark: detail.remark || '',
    extraFields: { ...(detail.extraFields || {}) },
    attachments: [...(detail.attachments || [])],
  })
  formVisible.value = true
}

function handleTypeChange() {
  form.extraFields = {}
}

async function handleUpload(options: UploadRequestOptions) {
  try {
    const attachment = await uploadDutyRecordAttachment(options.file as globalThis.File)
    form.attachments.push(attachment)
    ElMessage.success('附件已上传，保存事项后生效')
  } catch {
    return
  }
}

function removeAttachment(index: number) {
  form.attachments.splice(index, 1)
}

async function submitForm() {
  if (!form.title.trim()) {
    ElMessage.warning('请填写事项标题')
    return
  }
  if (!form.content.trim()) {
    ElMessage.warning(form.type === 'SHIFT_LOG' ? '请填写当班工作内容' : '请填写事项内容')
    return
  }
  if (form.type === 'ASSURANCE_TASK') {
    if (!form.extraFields.taskCategory?.trim() || !form.extraFields.taskPriority) {
      ElMessage.warning('请填写任务类别并选择优先级')
      return
    }
    const deadline = form.extraFields.taskDeadline?.trim()
    if (!deadline || Number.isNaN(Date.parse(deadline.replace(' ', 'T')))) {
      ElMessage.warning('请填写有效的要求完成时间')
      return
    }
    if (!form.extraFields.taskAcceptanceCriteria?.trim()) {
      ElMessage.warning('请填写可核验的验收标准')
      return
    }
  }
  submitting.value = true
  const payload = {
    recordTitle: form.title.trim(),
    recordType: form.type,
    recordContent: form.content.trim(),
    assigneeId: form.assigneeId,
    happenTime: form.happenTime || undefined,
    location: form.location.trim() || undefined,
    involvedUnit: form.involvedUnit.trim() || undefined,
    contactName: form.contactName.trim() || undefined,
    contactPhone: form.contactPhone.trim() || undefined,
    focusFlag: form.focusFlag,
    directClose: formMode.value === 'create' ? form.directClose && !form.focusFlag : undefined,
    extraFields: form.extraFields,
    attachmentIds: form.attachments.map((item) => item.attachmentId),
    remark: form.remark.trim() || undefined,
  }
  try {
    if (formMode.value === 'create') {
      await addDutyRecord(payload)
      ElMessage.success(
        payload.directClose
          ? '事项已登记并直接办结'
          : form.type === 'SHIFT_LOG'
            ? '值班日志已保存并关联当前班次'
            : form.type === 'ASSURANCE_TASK'
              ? '保障任务已创建，未完成事项将纳入交班清单'
              : '事项已登记，已自动匹配所属班次',
      )
    } else if (editingId.value) {
      await editDutyRecord({ ...payload, recordId: editingId.value })
      ElMessage.success('事项已更新')
    }
    formVisible.value = false
    detailVisible.value = false
    await Promise.all([loadRecords(), loadSummary(), loadCounts()])
  } catch {
    return
  } finally {
    submitting.value = false
  }
}

function canDirectCloseRecord(record?: DutyRecord | null) {
  if (!record || record.focusFlag) return false
  if (record.source === 'PATROL' || record.reviewStatus === 'RETURNED') return false
  return !['ASSURANCE', 'COMPLAINT', 'TRANSFER', 'CUSTOMER', 'DOCUMENT'].includes(
    record.source || '',
  )
}

function openProcess(record: DutyRecord) {
  processRecord.value = record
  processForm.result = record.processResult || ''
  processForm.followUp = record.processFollowUp || ''
  processVisible.value = true
}

async function saveProcess(complete: boolean, directClose = false) {
  if (!processRecord.value || processing.value) return
  if (!processForm.result.trim()) {
    ElMessage.warning('请填写处理结果')
    return
  }
  const payload: DutyRecordProcessRequest = {
    recordId: processRecord.value.recordId,
    processResult: processForm.result.trim(),
    processFollowUp: processForm.followUp.trim() || undefined,
    complete: complete && !directClose,
    directClose,
  }
  processing.value = true
  try {
    await processDutyRecord(payload)
    ElMessage.success(
      directClose ? '事项已直接办结' : complete ? '事项已提交复核' : '已保存为处理中',
    )
    processVisible.value = false
    await refreshDetailAndList(payload.recordId)
  } finally {
    processing.value = false
  }
}

function openReview(record: DutyRecord) {
  reviewRecord.value = record
  reviewForm.outcome = ''
  reviewForm.comment = ''
  reviewForm.correctionDeadline = ''
  reviewVisible.value = true
}

async function submitReview() {
  if (!reviewRecord.value || !reviewForm.outcome || reviewing.value) return
  const approved = reviewForm.outcome === 'approve'
  if (!approved && (!reviewForm.correctionDeadline || !reviewForm.comment.trim())) {
    ElMessage.warning('退回整改需要填写意见并设置期限')
    return
  }
  const payload: DutyRecordReviewRequest = {
    recordId: reviewRecord.value.recordId,
    approved,
    comment: reviewForm.comment.trim() || undefined,
    correctionDeadline: approved ? undefined : reviewForm.correctionDeadline,
  }
  reviewing.value = true
  try {
    await reviewDutyRecord(payload)
    ElMessage.success(approved ? '复核通过，事项已办结' : '已退回责任人整改')
    reviewVisible.value = false
    await refreshDetailAndList(payload.recordId)
  } finally {
    reviewing.value = false
  }
}

function openAssign(record: DutyRecord) {
  assignRecord.value = record
  assignForm.assigneeId = record.assigneeId ?? undefined
  assignForm.remark = ''
  assignVisible.value = true
}

async function saveAssign() {
  if (!assignRecord.value || !assignForm.assigneeId) {
    ElMessage.warning('请选择责任人')
    return
  }
  await assignDutyRecord({
    recordId: assignRecord.value.recordId,
    assigneeId: assignForm.assigneeId,
    remark: assignForm.remark.trim() || undefined,
  })
  ElMessage.success('事项已转派')
  assignVisible.value = false
  await refreshDetailAndList(assignRecord.value.recordId)
}

async function toggleFocus(record: DutyRecord) {
  await focusDutyRecord({ recordId: record.recordId, focusFlag: !record.focusFlag })
  ElMessage.success(record.focusFlag ? '已取消重点关注' : '已标记重点关注')
  await refreshDetailAndList(record.recordId)
}

async function handleArchive(record: DutyRecord) {
  try {
    await ElMessageBox.confirm('归档后事项只读，确定归档吗？', '归档确认', {
      type: 'warning',
      confirmButtonText: '确定归档',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  await archiveDutyRecord(record.recordId)
  ElMessage.success('事项已归档')
  await refreshDetailAndList(record.recordId)
}

async function refreshDetailAndList(recordId: number) {
  await Promise.all([loadRecords(), loadSummary(), loadCounts()])
  if (detailVisible.value && detailRecord.value?.recordId === recordId) {
    detailRecord.value = await getDutyRecord(recordId)
  }
}

async function handleDelete(record: DutyRecord) {
  try {
    await ElMessageBox.confirm(`确定删除“${record.recordTitle}”吗？删除后不可恢复。`, '删除确认', {
      type: 'warning',
      confirmButtonText: '确定删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  await deleteDutyRecord(record.recordId)
  ElMessage.success('事项已删除')
  if (records.value.length === 1 && query.pageNum > 1) {
    query.pageNum -= 1
  }
  refreshAll()
}

async function downloadAttachment(attachment: DutyRecordAttachment) {
  const blob = await downloadDutyRecordAttachment(attachment.attachmentId)
  downloadBlob(blob, attachment.fileName)
}

async function exportRecords() {
  const list = await listDutyRecords({
    keyword: query.keyword.trim() || undefined,
    recordType: query.recordType || undefined,
    source: query.source || undefined,
    recordStatus: scope.value === 'review' ? 'PENDING_REVIEW' : query.recordStatus || undefined,
    reviewStatus: scope.value === 'review' ? 'PENDING' : undefined,
    openOnly: openOnly.value || undefined,
    shiftDate: query.shiftDate || undefined,
    mine: scope.value === 'mine' || undefined,
    todo: scope.value === 'todo' || undefined,
    groupView: scope.value === 'group' || undefined,
    exportFlag: true,
    focusFlag: scope.value === 'focus' ? true : undefined,
    includeChildren: authStore.includeChildren,
  })
  if (!list.length) {
    ElMessage.warning('当前筛选范围没有可导出事项')
    return
  }
  exportDutyRecordsCsv(list)
}

async function exportShiftSummary() {
  const today = todayString()
  // 值班总结必须覆盖当前筛选的全量数据，不能只取当前分页的 10 条
  const fetched = await listDutyRecords({
    keyword: query.keyword.trim() || undefined,
    recordType: query.recordType || undefined,
    source: query.source || undefined,
    recordStatus: query.recordStatus || undefined,
    shiftDate: query.shiftDate || undefined,
    mine: scope.value === 'mine' || undefined,
    todo: scope.value === 'todo' || undefined,
    groupView: scope.value === 'group' || undefined,
    focusFlag: scope.value === 'focus' ? true : undefined,
    includeChildren: authStore.includeChildren,
  }).catch(() => null)
  const source = fetched?.length ? fetched : records.value
  const open = source.filter(
    (item) =>
      !!item.recordStatus &&
      ['PENDING', 'PROCESSING', 'PENDING_REVIEW', 'REVIEW_RETURNED'].includes(item.recordStatus),
  )
  const logs = source.filter((item) => item.recordType === 'SHIFT_LOG')
  const lines = [
    '值班工作总结',
    `生成时间：${new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}`,
    `机构：${authStore.currentOrg?.orgName || ''}`,
    '',
    '一、值守概况',
    `今日新增：${summary.today} 项；待处理：${summary.pending} 项；我的事项：${summary.mine} 项；未闭环：${summary.unclosed} 项；重点关注：${summary.focus} 项。`,
    '',
    '二、未闭环事项',
    ...(open.length
      ? open.map(
          (item, index) =>
            `${index + 1}. ${item.recordNo} ${item.recordTitle}（${item.assigneeName || item.ownerName || '未指派'}）`,
        )
      : ['无']),
    '',
    '三、值班日志',
    ...(logs.length
      ? logs.map((item) => `${item.recordNo} ${item.recordTitle}：${item.recordContent || '—'}`)
      : ['本页暂无值班日志记录']),
    '',
    `统计口径：当前筛选结果，共 ${source.length} 条；仅供值班交接与总结参考。`,
  ]
  const blob = new globalThis.Blob([lines.join('\r\n')], { type: 'text/plain;charset=utf-8' })
  downloadBlob(blob, `值班工作总结-${today}.txt`)
}

function printRecord(record: DutyRecord) {
  const printed = printDocument(record.recordTitle, [
    {
      heading: `${record.recordNo} · ${record.shiftDate || ''} ${record.shiftName || ''} · ${getStatusLabel(record.recordStatus)}`,
      rows: [
        ['发生时间', formatDateTime(record.happenTime), '来源', getSourceLabel(record.source)],
        ['记录人', record.ownerName || '-', '责任人', record.assigneeName || '-'],
        ['地点', record.location || '-', '涉及单位', record.involvedUnit || '-'],
        ...Object.entries(record.extraFields || {}).map(([key, value]) => [
          fieldLabels[key] || key,
          value,
        ]),
      ],
    },
    { heading: '事项内容', text: record.recordContent || '-' },
    { heading: '处理结果', text: record.processResult || '尚未处理' },
    ...(record.correctionDeadline ? [{ heading: '整改期限', text: formatDateTime(record.correctionDeadline) }] : []),
    {
      heading: '处理时间线',
      text: (record.timeline || []).map((item) =>
        [item.createTime, item.action, item.operatorName, item.remark].filter(Boolean).join(' · '),
      ).join('\n') || '-',
    },
  ])
  if (!printed) {
    ElMessage.warning('浏览器阻止了打印窗口，请允许弹窗后重试')
  }
}

/** 判断是否属于外置业务模块（投诉工单/转接咨诉/保障任务）的只读镜像记录 */
function isExternalManaged(record: DutyRecord) {
  return ['CUSTOMER', 'TRANSFER', 'ASSURANCE'].includes(record.source || '')
}

/** 外置业务镜像仅在未闭环且可写视图下才提示「前往办理」；已办结/已归档仅通过详情「查看原始来源」追溯 */
function canGoExternalHandle(record: DutyRecord) {
  if (!isExternalManaged(record) || authStore.readOnly) return false
  return record.recordStatus !== 'COMPLETED' && record.recordStatus !== 'ARCHIVED'
}

/** 根据时间邻近度（±24h）与路段/地点/标题关键词判断是否疑似与外部事件为同一事件 */
function isSuspectedDuplicateEvent(event: PlanEvent, record: DutyRecord | null | undefined) {
  if (!record) return false
  const recordTimeStr = record.happenTime || record.createTime
  const eventTimeStr = event.occurredAt || event.createTime
  if (recordTimeStr && eventTimeStr) {
    const rMs = Date.parse(recordTimeStr.replace(' ', 'T'))
    const eMs = Date.parse(eventTimeStr.replace(' ', 'T'))
    if (!Number.isNaN(rMs) && !Number.isNaN(eMs) && Math.abs(rMs - eMs) > 24 * 60 * 60 * 1000) {
      return false
    }
  }
  const recordHaystack = [record.recordTitle, record.location, record.recordContent]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  const eventTokens = [event.road, event.region, event.location, event.category]
    .map((item) => item?.trim().toLowerCase())
    .filter((item): item is string => Boolean(item && item.length >= 2))
  if (eventTokens.some((token) => recordHaystack.includes(token))) {
    return true
  }
  const loc = record.location?.trim().toLowerCase()
  if (loc && loc.length >= 2) {
    const eventHaystack = [event.title, event.road, event.region, event.location]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    if (eventHaystack.includes(loc)) return true
  }
  return false
}

function sortLinkEventsBySimilarity(events: PlanEvent[], record: DutyRecord) {
  return [...events].sort((a, b) => {
    const aHit = isSuspectedDuplicateEvent(a, record) ? 1 : 0
    const bHit = isSuspectedDuplicateEvent(b, record) ? 1 : 0
    if (aHit !== bHit) return bHit - aHit
    return (b.occurredAt || b.createTime || '').localeCompare(a.occurredAt || a.createTime || '')
  })
}

function goPlanGenerate(eventId?: number | null) {
  if (!eventId) return
  detailVisible.value = false
  void router.push({ path: '/plan/generate', query: { eventId: String(eventId) } })
}

function openSource(record: DutyRecord) {
  detailVisible.value = false
  const refId = record.sourceRefId ? String(record.sourceRefId) : ''
  switch (record.source) {
    case 'CUSTOMER':
      void router.push({
        path: '/duty/communications',
        query: refId ? { tab: 'COMPLAINTS', complaintId: refId } : { tab: 'COMPLAINTS' },
      })
      return
    case 'TRANSFER':
      void router.push({
        path: '/duty/communications',
        query: refId ? { tab: 'TRANSFER', taskId: refId } : { tab: 'TRANSFER' },
      })
      return
    case 'DOCUMENT':
      void router.push({ path: '/duty/records', query: { documents: '1' } })
      return
    case 'ASSURANCE':
      void router.push({
        path: '/duty/assurance',
        query: refId ? { taskId: refId } : undefined,
      })
      return
    case 'PATROL':
      void router.push({ path: '/duty/patrols' })
      return
    default:
      void router.push({ path: '/duty/communications', query: { tab: 'VOICE' } })
  }
}

function recordDate(record: DutyRecord) {
  return (
    record.happenTime?.slice(0, 10) ||
    record.shiftDate ||
    record.createTime?.slice(0, 10) ||
    '未知日期'
  )
}

function dayLabel(date: string) {
  if (date === todayString()) return '今天'
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  const month = String(yesterday.getMonth() + 1).padStart(2, '0')
  const day = String(yesterday.getDate()).padStart(2, '0')
  if (date === `${yesterday.getFullYear()}-${month}-${day}`) return '昨天'
  const parsed = new Date(`${date}T00:00:00`)
  if (Number.isNaN(parsed.getTime())) return date
  const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  return `${date} ${weekdays[parsed.getDay()]}`
}

function recordTime(record: DutyRecord) {
  return record.happenTime?.slice(11, 16) || record.createTime?.slice(11, 16) || '—'
}

function isOpen(record: DutyRecord) {
  return record.recordStatus === 'PENDING' || record.recordStatus === 'PROCESSING'
}

function canProcess(record: DutyRecord) {
  if (isExternalManaged(record)) return false
  if (authStore.readOnly || !authStore.hasPermission('emg:duty:record:process')) return false
  if (!isOpen(record)) return false
  return isAdmin.value || isLeader.value || canOperate(record)
}

function canAssign(record: DutyRecord) {
  if (isExternalManaged(record)) return false
  if (authStore.readOnly || !authStore.hasPermission('emg:duty:record:assign')) return false
  if (!isOpen(record)) return false
  return isAdmin.value || isLeader.value || canOperate(record)
}

function canEdit(record: DutyRecord) {
  if (isExternalManaged(record)) return false
  if (authStore.readOnly || !authStore.hasPermission('emg:duty:record:edit')) return false
  return isOpen(record) && (isAdmin.value || canOperate(record))
}

function canDelete(record: DutyRecord) {
  if (isExternalManaged(record)) return false
  if (authStore.readOnly || !authStore.hasPermission('emg:duty:record:delete')) return false
  return isOpen(record) && !record.sourceRefId && record.reviewStatus !== 'RETURNED' && (isAdmin.value || canOperate(record))
}

function canFocus(record: DutyRecord) {
  return (
    !authStore.readOnly &&
    authStore.hasPermission('emg:duty:record:focus') &&
    record.recordStatus !== 'ARCHIVED'
  )
}

function canReview(record: DutyRecord) {
  if (isExternalManaged(record)) return false
  return (
    !authStore.readOnly &&
    authStore.hasPermission('emg:duty:record:review') &&
    record.recordStatus === 'PENDING_REVIEW' &&
    record.reviewStatus === 'PENDING'
  )
}

function canArchive(record: DutyRecord) {
  return (
    !authStore.readOnly &&
    authStore.hasPermission('emg:duty:record:archive') &&
    record.recordStatus === 'COMPLETED' &&
    (record.reviewStatus === 'APPROVED' || record.reviewStatus === 'NOT_REQUIRED' || !record.reviewStatus)
  )
}

function isMine(record: DutyRecord) {
  return record.ownerId === currentUserId.value || record.assigneeId === currentUserId.value
}

function canOperate(record: DutyRecord) {
  if (record.operable !== undefined && record.operable !== null) return record.operable
  // 兜底：待处理阶段对方尚未接手时，创建人仍可修改/转派/删除自救
  if (record.recordStatus === 'PENDING' && record.ownerId === currentUserId.value) return true
  if (record.assigneeId != null && record.assigneeId !== record.ownerId) {
    return record.assigneeId === currentUserId.value
  }
  return isMine(record)
}

function statusStep(record: DutyRecord) {
  return ['PENDING', 'PROCESSING', 'PENDING_REVIEW', 'COMPLETED', 'ARCHIVED'].indexOf(record.recordStatus || 'PENDING')
}

function formatFileSize(size: number) {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}
</script>

<template>
  <section class="record-page app-page--fixed">
    <AppPageHeader title="信息记录">
      <template #tabs>
        <el-radio-group v-model="viewTab" aria-label="信息记录视图" @change="changeViewTab">
          <el-radio-button v-if="canViewRecords" value="records">值班台账</el-radio-button>
          <el-radio-button v-if="canViewDocuments" value="documents">收发文</el-radio-button>
        </el-radio-group>
      </template>
      <template #actions>
        <el-button
          v-if="viewTab === 'records' && !authStore.readOnly"
          v-permission="'emg:duty:record:create'"
          type="primary"
          :icon="Plus"
          @click="openCreate(query.recordType && query.recordType !== 'PHONE' ? query.recordType : 'VISITOR')"
          >登记</el-button
        >
        <el-button
          v-else-if="viewTab === 'documents' && !authStore.readOnly"
          v-permission="'emg:duty:document:create'"
          type="primary"
          :icon="Plus"
          @click="documentsPanel?.openCreate()"
          >登记收发文</el-button
        >
      </template>
    </AppPageHeader>
    <ReadOnlyAlert v-if="authStore.readOnly" />

    <div v-if="viewTab === 'documents' && canViewDocuments" class="app-page__body">
      <DutyDocumentsPanel
        ref="documentsPanel"
        embedded
        :initial-status="documentStatus"
        :initial-ack="documentAck"
      />
    </div>

    <div v-else class="app-page__body">
    <div class="desk">
      <aside class="desk-rail">
        <div class="rail-cap"><b>登记类型</b><span>选类型 → 点「登记」</span></div>
        <button
          type="button"
          class="rail-row"
          :class="{ on: !query.recordType && !openOnly }"
          @click="pickType('')"
        >
          <span class="rn">全部记录</span><b>{{ typeCounts.total }}</b>
        </button>
        <div class="rail-sep">八类值班记录</div>
        <button
          v-for="item in TYPE_OPTIONS"
          :key="item.value"
          type="button"
          class="rail-row"
          :class="{ on: query.recordType === item.value && !openOnly }"
          @click="pickType(item.value)"
        >
          <span class="rn">{{ item.label }}</span>
          <b>{{ typeCounts.counts[item.value] || 0 }}</b>
          <span
            v-if="
              !authStore.readOnly &&
              authStore.hasPermission('emg:duty:record:create') &&
              item.value !== 'PHONE'
            "
            class="radd"
            title="登记该类事项"
            @click.stop="openCreate(item.value)"
            >+</span
          >
        </button>
        <div class="rail-sep">待办</div>
        <button type="button" class="rail-row" :class="{ on: openOnly }" @click="pickOpen">
          <span class="rn">未闭环</span><b class="warn">{{ typeCounts.open }}</b>
        </button>
        <button
          v-if="showReviewScope"
          type="button"
          class="rail-row"
          :class="{ on: scope === 'review' }"
          @click="pickScope('review')"
        >
          <span class="rn">待我复核</span><b class="warn">{{ typeCounts.reviewPending }}</b>
        </button>
        <div class="rail-tip">
          同一事项只登记一次；来电、工单、巡查问题自动关联为同一条事项，交接班只带未闭环的。
        </div>
      </aside>

      <div class="desk-main">
        <div class="desk-summary">
          <div class="ds-scope">
            <span class="live-dot"></span>
            <div>
              <b>{{ scopeLabel }}</b>
              <span>今日新增 {{ summary.today }} · 待处理 {{ summary.pending }} · 我的 {{ summary.mine }}</span>
            </div>
          </div>
          <span v-if="authStore.readOnly" class="ds-hint">当前为只读监管视图</span>
        </div>

        <AppFilterBar
          class="desk-toolbar"
          actions-end
          :loading="loading"
          @search="handleSearch"
          @reset="handleReset"
        >
          <el-input
            v-model="query.keyword"
            class="app-filter-keyword"
            clearable
            placeholder="搜索编号 / 标题 / 记录人"
            :prefix-icon="Search"
            @keyup.enter="handleSearch"
          />
          <el-select v-model="query.source" clearable placeholder="全部来源" @change="handleSearch">
            <el-option v-for="item in SOURCE_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
          <el-select v-model="query.recordStatus" clearable placeholder="全部状态" :disabled="scope === 'review'" @change="handleSearch">
            <el-option v-for="item in STATUS_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
          </el-select>
          <el-select v-model="scope" @change="handleScopeChange">
            <el-option label="全部记录" value="all" />
            <el-option v-if="showGroupTab" label="本组全部" value="group" />
            <el-option label="我的记录" value="mine" />
            <el-option label="待我处理" value="todo" />
            <el-option v-if="showReviewScope" label="待我复核" value="review" />
            <el-option label="重点关注" value="focus" />
          </el-select>
          <el-date-picker
            v-model="query.shiftDate"
            type="date"
            value-format="YYYY-MM-DD"
            placeholder="班次日期"
            @change="handleSearch"
          />
          <template #actions>
            <el-button type="primary" :icon="Search" :loading="loading" @click="handleSearch"
              >查询</el-button
            >
            <el-button @click="handleReset">重置</el-button>
            <el-dropdown
              v-if="authStore.hasPermission('emg:duty:record:export')"
              trigger="click"
            >
              <el-button
                >更多<el-icon class="el-icon--right" aria-hidden="true"><ArrowDown /></el-icon
              ></el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item @click="exportRecords">导出记录</el-dropdown-item>
                  <el-dropdown-item @click="exportShiftSummary">值班总结</el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
            <el-button
              :icon="Refresh"
              circle
              title="刷新"
              aria-label="刷新"
              :loading="loading"
              @click="refreshAll"
            />
          </template>
        </AppFilterBar>

        <div v-loading="loading" class="desk-feed">
          <div v-for="group in dayGroups" :key="group.key" class="day-group">
            <div class="day-head">
              <b>{{ group.label }}</b><span>{{ group.items.length }} 条</span>
            </div>
            <article
              v-for="record in group.items"
              :key="record.recordId"
              class="ev-card"
              :class="{ focus: record.focusFlag }"
              @click="openDetail(record.recordId)"
            >
              <div class="ev-time">
                <b>{{ recordTime(record) }}</b>
                <span>{{ record.shiftName || '—' }}</span>
              </div>
              <div class="ev-body">
                <div class="ev-top">
                  <el-tag size="small" effect="plain">{{ getTypeLabel(record.recordType) }}</el-tag>
                  <el-tag size="small" effect="plain" type="info">{{ getSourceLabel(record.source) }}</el-tag>
                  <AppStatusTag
                    :status="getStatusLabel(record.recordStatus)"
                    :type="getStatusTagType(record.recordStatus)"
                  />
                  <el-tag
                    v-if="record.reviewStatus === 'PENDING' && record.recordStatus !== 'PENDING_REVIEW'"
                    size="small"
                    type="warning"
                    effect="light"
                  >
                    待复核
                  </el-tag>
                  <el-tag v-if="record.reviewStatus === 'RETURNED'" size="small" type="danger" effect="plain">
                    退回整改
                  </el-tag>
                  <el-tag v-if="record.focusFlag" size="small" type="warning" effect="light">关注</el-tag>
                  <span class="ev-no">{{ record.recordNo }}</span>
                </div>
                <h3>{{ record.recordTitle }}</h3>
                <div class="ev-meta">
                  <span>记录人 {{ record.ownerName || '—' }}</span>
                  <span v-if="record.assigneeName && record.assigneeName !== record.ownerName">
                    责任人 {{ record.assigneeName }}
                  </span>
                  <span v-if="record.location">{{ record.location }}</span>
                  <span v-if="record.sourceNo">来源 {{ record.sourceNo }}</span>
                </div>
              </div>
              <div class="ev-ops" @click.stop>
                <el-button link type="primary" size="small" @click="openDetail(record.recordId)">查看</el-button>
                <el-button
                  v-if="canGoExternalHandle(record)"
                  link
                  type="warning"
                  size="small"
                  @click="openSource(record)"
                >
                  前往办理
                </el-button>
                <el-button
                  v-if="record.eventId"
                  link
                  type="primary"
                  size="small"
                  @click="goPlanGenerate(record.eventId)"
                >
                  预案推送
                </el-button>
                <el-button v-if="canEdit(record)" link type="primary" size="small" @click="openEdit(record)">编辑</el-button>
                <el-button v-if="canProcess(record)" link type="warning" size="small" @click="openProcess(record)">
                  处理
                </el-button>
                <el-button v-if="canAssign(record)" link type="warning" size="small" @click="openAssign(record)">
                  转派
                </el-button>
                <el-button v-if="canReview(record)" link type="warning" size="small" @click="openReview(record)">
                  复核
                </el-button>
                <el-button v-if="canDelete(record)" link type="danger" size="small" @click="handleDelete(record)">
                  删除
                </el-button>
              </div>
            </article>
          </div>
          <AppEmptyState
            v-if="!records.length && !loading"
            description="当前筛选下暂无记录，点击「登记」开始"
          />
        </div>

        <div class="desk-footer">
          <AppPagination
            v-model:page="query.pageNum"
            v-model:page-size="query.pageSize"
            :total="total"
            @change="handlePageChange(query.pageNum)"
          />
        </div>
      </div>
    </div>
    </div>

    <el-drawer v-model="formVisible" :title="formMode === 'create' ? '登记值班事项' : '编辑值班事项'" size="var(--drawer-md)">
      <el-form label-position="top">
        <el-alert
          type="info"
          :closable="false"
          show-icon
          title="所属班次按发生时间自动匹配；电话请在通信受理登记，巡查异常请在日常巡查上报。"
          class="form-alert"
        />
        <div class="app-form-grid-2">
          <el-form-item label="事项类型" required>
            <el-select v-model="form.type" class="full-width" @change="handleTypeChange">
              <el-option
                v-for="item in typeOptions"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="发生时间">
            <el-date-picker
              v-model="form.happenTime"
              type="datetime"
              value-format="YYYY-MM-DD HH:mm:ss"
              placeholder="请选择发生时间"
              style="width: 100%"
            />
          </el-form-item>
        </div>
        <el-form-item label="事项标题" required>
          <el-input v-model="form.title" maxlength="200" placeholder="一句话说明事项" />
        </el-form-item>
        <div class="app-form-grid-2">
          <el-form-item label="地点">
            <el-input v-model="form.location" placeholder="发生地点或路段" />
          </el-form-item>
          <el-form-item label="涉及单位">
            <el-select
              v-model="form.involvedUnit"
              filterable
              clearable
              allow-create
              default-first-option
              placeholder="请选择或录入相关单位"
              style="width: 100%"
            >
              <el-option
                v-for="org in orgOptions"
                :key="org.orgId"
                :label="org.orgName"
                :value="org.orgName"
              />
              <el-option
                v-if="
                  form.involvedUnit &&
                  !orgOptions.some((item) => item.orgName === form.involvedUnit)
                "
                :label="form.involvedUnit"
                :value="form.involvedUnit"
              />
            </el-select>
          </el-form-item>
        </div>
        <div class="app-form-grid-2">
          <el-form-item label="联系人">
            <el-input v-model="form.contactName" placeholder="联系人姓名" />
          </el-form-item>
          <el-form-item label="联系电话">
            <el-input v-model="form.contactPhone" placeholder="联系电话" />
          </el-form-item>
        </div>
        <div class="app-form-grid-2">
          <el-form-item label="责任人">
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
        <el-form-item v-if="formMode === 'create'" label="当场直接办结">
          <el-switch v-model="form.directClose" :disabled="form.focusFlag" />
          <span class="muted" style="margin-left: 8px; font-size: 12px">
            {{ form.focusFlag ? '重点关注事项需走复核流程' : '普通小事可直接闭环（免复核）' }}
          </span>
        </el-form-item>
        <div v-if="currentTypeFields.length" class="type-fields">
          <el-form-item v-for="field in currentTypeFields" :key="field.key" :label="field.label">
            <el-date-picker
              v-if="field.widget === 'datetime'"
              v-model="form.extraFields[field.key]"
              type="datetime"
              value-format="YYYY-MM-DD HH:mm:ss"
              :placeholder="field.placeholder"
              style="width: 100%"
            />
            <el-select
              v-else-if="field.widget === 'dict'"
              v-model="form.extraFields[field.key]"
              filterable
              clearable
              allow-create
              default-first-option
              :placeholder="field.placeholder"
              style="width: 100%"
            >
              <el-option
                v-for="item in dictOptions[field.dictType || ''] || []"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
            <el-select
              v-else-if="field.widget === 'org'"
              v-model="form.extraFields[field.key]"
              filterable
              clearable
              allow-create
              default-first-option
              :placeholder="field.placeholder"
              style="width: 100%"
            >
              <el-option
                v-for="org in orgOptions"
                :key="org.orgId"
                :label="org.orgName"
                :value="org.orgName"
              />
            </el-select>
            <el-input v-else v-model="form.extraFields[field.key]" :placeholder="field.placeholder" />
          </el-form-item>
        </div>
        <el-form-item label="事项内容" required>
          <el-input
            v-model="form.content"
            type="textarea"
            :rows="4"
            maxlength="2000"
            show-word-limit
          />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="form.remark" type="textarea" :rows="2" maxlength="500" />
        </el-form-item>
        <el-form-item label="附件">
          <el-upload
            :show-file-list="false"
            :http-request="handleUpload"
            multiple
          >
            <el-button :icon="Upload">选择附件</el-button>
          </el-upload>
          <div v-if="form.attachments.length" class="attachment-list">
            <div
              v-for="(attachment, index) in form.attachments"
              :key="attachment.attachmentId"
              class="attachment-item"
            >
              <span>{{ attachment.fileName }}</span>
              <small>{{ formatFileSize(attachment.fileSize) }}</small>
              <el-button link type="danger" size="small" @click="removeAttachment(index)"
                >移除</el-button
              >
            </div>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="formVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitForm">保存事项</el-button>
      </template>
    </el-drawer>

    <el-drawer v-model="detailVisible" title="事项详情" size="var(--drawer-md)">
      <div v-loading="detailLoading" class="detail-panel">
        <template v-if="detailRecord">
          <div class="detail-head">
            <div>
              <span class="detail-code">{{ detailRecord.recordNo }}</span>
              <h3>{{ detailRecord.recordTitle }}</h3>
              <div class="detail-tags">
                <el-tag type="info" effect="plain">{{ getTypeLabel(detailRecord.recordType) }}</el-tag>
                <AppStatusTag
                  :status="getStatusLabel(detailRecord.recordStatus)"
                  :type="getStatusTagType(detailRecord.recordStatus)"
                />
                <el-tag v-if="detailRecord.focusFlag" type="warning" effect="plain"
                  >重点关注</el-tag
                >
              </div>
            </div>
            <div class="detail-actions">
              <el-tag v-if="detailRecord.eventNo" type="success" effect="plain">
                事件 {{ detailRecord.eventNo }}
              </el-tag>
              <el-button
                v-if="detailRecord.eventId"
                size="small"
                type="primary"
                plain
                @click="goPlanGenerate(detailRecord.eventId)"
                >去匹配预案并推送</el-button
              >
              <el-button
                v-if="canLinkEvent && !detailRecord.eventId && detailRecord.recordStatus !== 'ARCHIVED'"
                size="small"
                @click="openLinkEvent"
                >关联事件</el-button
              >
              <el-button
                v-if="canFocus(detailRecord)"
                size="small"
                @click="toggleFocus(detailRecord)"
                >{{ detailRecord.focusFlag ? '取消重点' : '重点关注' }}</el-button
              >
            </div>
          </div>

          <el-steps :active="statusStep(detailRecord)" simple class="status-steps">
            <el-step title="待处理" />
            <el-step title="处理中" />
            <el-step title="待复核" />
            <el-step title="已办结" />
            <el-step title="已归档" />
          </el-steps>

          <el-descriptions :column="2" size="small" border>
            <el-descriptions-item label="发生时间">
              {{ formatDateTime(detailRecord.happenTime) }}
            </el-descriptions-item>
            <el-descriptions-item label="所属班次">
              {{ detailRecord.shiftDate || '-' }} · {{ detailRecord.shiftName || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="记录人">
              {{ detailRecord.ownerName || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="责任人">
              {{ detailRecord.assigneeName || '未指派' }}
            </el-descriptions-item>
            <el-descriptions-item label="涉及单位">
              {{ detailRecord.involvedUnit || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="地点">
              {{ detailRecord.location || '-' }}
            </el-descriptions-item>
            <el-descriptions-item label="联系人">
              {{ detailRecord.contactName || '-' }} {{ detailRecord.contactPhone || '' }}
            </el-descriptions-item>
            <el-descriptions-item label="录入时间">
              {{ formatDateTime(detailRecord.createTime) }}
            </el-descriptions-item>
            <el-descriptions-item label="关联事件">
              {{ detailRecord.eventNo || '未关联' }}
            </el-descriptions-item>
          </el-descriptions>

          <section class="detail-section app-drawer-section">
            <div class="app-drawer-section__head">
              <h4 class="app-drawer-section__title">事项信息</h4>
            </div>
            <p class="pre-wrap">{{ detailRecord.recordContent || '-' }}</p>
            <div v-if="Object.keys(detailRecord.extraFields || {}).length" class="extra-grid">
              <div
                v-for="(value, key) in detailRecord.extraFields"
                :key="key"
                class="extra-item"
              >
                <span>{{ fieldLabels[String(key)] || key }}</span>
                <strong>{{ value || '-' }}</strong>
              </div>
            </div>
          </section>

          <section v-if="detailRecord.correctionDeadline || (detailRecord.reviewStatus && detailRecord.reviewStatus !== 'NOT_REQUIRED')" class="detail-section app-drawer-section">
            <div class="app-drawer-section__head">
              <h4 class="app-drawer-section__title">复核与整改</h4>
            </div>
            <div class="detail-tags">
              <AppStatusTag
                v-if="detailRecord.reviewStatus && detailRecord.reviewStatus !== 'NOT_REQUIRED'"
                :status="detailRecord.reviewStatus === 'PENDING' ? '待复核' : detailRecord.reviewStatus === 'APPROVED' ? '复核通过' : '退回整改'"
                :type="detailRecord.reviewStatus === 'APPROVED' ? 'success' : detailRecord.reviewStatus === 'PENDING' ? 'warning' : 'danger'"
              />
              <el-tag v-if="detailRecord.correctionDeadline" type="danger" effect="plain">
                整改期限：{{ formatDateTime(detailRecord.correctionDeadline) }}
              </el-tag>
            </div>
            <p v-if="detailRecord.reviewComment" class="pre-wrap">复核意见：{{ detailRecord.reviewComment }}</p>
          </section>

          <section v-if="detailRecord.processResult" class="detail-section app-drawer-section">
            <div class="app-drawer-section__head">
              <h4 class="app-drawer-section__title">处理结果</h4>
            </div>
            <p class="pre-wrap">{{ detailRecord.processResult }}</p>
            <p v-if="detailRecord.processFollowUp" class="follow-up">
              后续要求：{{ detailRecord.processFollowUp }}
            </p>
          </section>

          <section class="detail-section app-drawer-section">
            <div class="app-drawer-section__head">
              <h4 class="app-drawer-section__title">附件（{{ detailRecord.attachments?.length || 0 }}）</h4>
            </div>
            <div v-if="!detailRecord.attachments?.length" class="app-inline-empty">暂无附件</div>
            <div v-else class="app-attachment-chips">
              <div
                v-for="attachment in detailRecord.attachments"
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

          <section class="detail-section app-drawer-section source-section">
            <div class="app-drawer-section__head">
              <h4 class="app-drawer-section__title">来源回看</h4>
              <el-button
                v-if="detailRecord.source && detailRecord.source !== 'MANUAL'"
                link
                type="primary"
                @click="openSource(detailRecord)"
                >查看原始来源</el-button
              >
            </div>
            <div class="source-card">
              <strong>{{ getSourceLabel(detailRecord.source) }}</strong>
              <span>{{ detailRecord.sourceNo || '值班员手工登记' }}</span>
              <small>{{ detailRecord.sourceSummary || '-' }}</small>
            </div>
          </section>

          <section class="detail-section app-drawer-section">
            <div class="app-drawer-section__head">
              <h4 class="app-drawer-section__title">处理时间线</h4>
            </div>
            <div v-if="!detailRecord.timeline?.length" class="app-inline-empty">暂无处理时间线</div>
            <div v-else class="app-compact-timeline">
              <el-timeline>
                <el-timeline-item v-for="item in detailRecord.timeline" :key="item.logId">
                  <div class="log-head">
                    <b>{{ item.action }} · {{ item.operatorName || '-' }}</b>
                    <span class="log-time">{{ formatDateTime(item.createTime) }}</span>
                  </div>
                  <p v-if="item.remark" class="log-remark">{{ item.remark }}</p>
                </el-timeline-item>
              </el-timeline>
            </div>
          </section>
        </template>
      </div>
      <template #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
        <template v-if="detailRecord">
          <el-button :icon="Printer" @click="printRecord(detailRecord)">打印</el-button>
          <el-button v-if="canEdit(detailRecord)" @click="openEdit(detailRecord)">编辑</el-button>
          <el-button
            v-if="canReview(detailRecord)"
            type="warning"
            @click="openReview(detailRecord)"
            >复核</el-button
          >
          <el-button
            v-if="canArchive(detailRecord)"
            type="success"
            @click="handleArchive(detailRecord)"
            >归档</el-button
          >
          <el-button
            v-if="canGoExternalHandle(detailRecord)"
            type="primary"
            @click="openSource(detailRecord)"
            >前往原模块办理</el-button
          >
          <el-button
            v-if="canProcess(detailRecord)"
            type="primary"
            @click="openProcess(detailRecord)"
            >处理事项</el-button
          >
        </template>
      </template>
    </el-drawer>

    <el-dialog v-model="linkDialog" title="关联事件" width="560px" :close-on-click-modal="false">
      <el-form label-position="top">
        <el-form-item label="关联方式">
          <el-radio-group v-model="linkForm.mode">
            <el-radio-button value="existing">选择已有事件</el-radio-button>
            <el-radio-button value="new">登记为新事件</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <template v-if="linkForm.mode === 'existing'">
          <el-form-item label="事件" required>
            <el-select
              v-model="linkForm.eventId"
              filterable
              placeholder="请选择要关联的事件"
              style="width: 100%"
            >
              <el-option
                v-for="item in linkEvents"
                :key="item.eventId"
                :label="`${item.eventNo} ${item.title}`"
                :value="item.eventId"
              >
                <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px">
                  <span>{{ item.eventNo }} {{ item.title }}</span>
                  <span style="display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--el-text-color-secondary)">
                    <el-tag
                      v-if="isSuspectedDuplicateEvent(item, detailRecord)"
                      size="small"
                      type="warning"
                      effect="light"
                    >
                      疑似同一事件
                    </el-tag>
                    <span v-if="item.sourceSystem">{{ item.sourceSystem }}</span>
                  </span>
                </div>
              </el-option>
            </el-select>
            <div v-if="!linkEvents.length" class="link-empty">
              暂无可关联事件，可切换为“登记为新事件”。
            </div>
          </el-form-item>
        </template>
        <template v-else>
          <el-row :gutter="16">
            <el-col :span="16">
              <el-form-item label="事件标题" required>
                <el-input v-model="linkForm.title" maxlength="200" />
              </el-form-item>
            </el-col>
            <el-col :span="8">
              <el-form-item label="事件类别" required>
                <el-select v-model="linkForm.category" filterable style="width: 100%">
                  <el-option v-for="item in PLAN_EVENT_TYPES" :key="item" :label="item" :value="item" />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col :span="8">
              <el-form-item label="事件级别">
                <el-select v-model="linkForm.level" clearable style="width: 100%">
                  <el-option label="Ⅰ级" value="Ⅰ级" />
                  <el-option label="Ⅱ级" value="Ⅱ级" />
                  <el-option label="Ⅲ级" value="Ⅲ级" />
                  <el-option label="Ⅳ级" value="Ⅳ级" />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col :span="8">
              <el-form-item label="影响程度">
                <el-select v-model="linkForm.impactDegree" clearable style="width: 100%">
                  <el-option label="严重" value="严重" />
                  <el-option label="较严重" value="较严重" />
                  <el-option label="一般" value="一般" />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col :span="8">
              <el-form-item label="发生时间">
                <el-date-picker
                  v-model="linkForm.occurredAt"
                  type="datetime"
                  value-format="YYYY-MM-DD HH:mm:ss"
                  style="width: 100%"
                />
              </el-form-item>
            </el-col>
            <el-col :span="8">
              <el-form-item label="路线">
                <el-select
                  v-model="linkForm.road"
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
            <el-col :span="8">
              <el-form-item label="方向">
                <el-select
                  v-model="linkForm.direction"
                  filterable
                  clearable
                  allow-create
                  default-first-option
                  placeholder="请选择或录入方向"
                  style="width: 100%"
                >
                  <el-option label="双向" value="双向" />
                  <el-option label="上行（北京方向）" value="上行（北京方向）" />
                  <el-option label="下行（石家庄方向）" value="下行（石家庄方向）" />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col :span="8">
              <el-form-item label="区域">
                <el-select
                  v-model="linkForm.region"
                  filterable
                  clearable
                  allow-create
                  default-first-option
                  placeholder="选择或录入区域"
                  style="width: 100%"
                  @change="onLinkRegionPicked"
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
            <el-col :span="24">
              <el-form-item label="事发坐标（可选）">
                <div class="link-coord-row">
                  <el-input-number
                    v-model="linkForm.longitude"
                    :precision="6"
                    :min="-180"
                    :max="180"
                    placeholder="经度"
                    controls-position="right"
                  />
                  <el-input-number
                    v-model="linkForm.latitude"
                    :precision="6"
                    :min="-90"
                    :max="90"
                    placeholder="纬度"
                    controls-position="right"
                  />
                  <el-button size="small" @click="applyLinkRegionCoordinate">采用区域坐标</el-button>
                  <el-button size="small" :icon="MapLocation" @click="linkCoordPickerVisible = true"
                    >地图选点</el-button
                  >
                  <el-button size="small" @click="clearLinkCoordinate">清空坐标</el-button>
                </div>
              </el-form-item>
            </el-col>
            <el-col :span="24">
              <el-form-item label="位置">
                <el-input v-model="linkForm.location" maxlength="200" />
              </el-form-item>
            </el-col>
            <el-col :span="24">
              <el-form-item label="描述">
                <el-input v-model="linkForm.description" type="textarea" :rows="3" />
              </el-form-item>
            </el-col>
          </el-row>
        </template>
      </el-form>
      <template #footer>
        <el-button @click="linkDialog = false">取消</el-button>
        <el-button type="primary" :loading="linkSaving" @click="submitLinkEvent">确定</el-button>
      </template>
    </el-dialog>

    <WarehouseCoordPicker
      v-model="linkCoordPickerVisible"
      title="事发坐标选点"
      :lng="linkForm.longitude"
      :lat="linkForm.latitude"
      :subject-name="linkForm.title"
      @confirm="onLinkCoordPicked"
    />

    <el-dialog v-model="processVisible" title="处理事项" width="560px">
      <div v-if="processRecord" class="dialog-body">
        <div class="dialog-title">{{ processRecord.recordTitle }}</div>
        <el-form label-position="top">
          <el-form-item label="处理结果" required>
            <el-input
              v-model="processForm.result"
              type="textarea"
              :rows="4"
              maxlength="1000"
              show-word-limit
              placeholder="填写处理过程、答复或当前进展"
            />
          </el-form-item>
          <el-form-item label="后续要求">
            <el-input v-model="processForm.followUp" type="textarea" :rows="2" maxlength="500" />
          </el-form-item>
        </el-form>
      </div>
      <template #footer>
        <el-button @click="processVisible = false">取消</el-button>
        <el-button :disabled="processing" @click="saveProcess(false)">保存处理中</el-button>
        <el-button
          v-if="canDirectCloseRecord(processRecord)"
          type="success"
          :loading="processing"
          @click="saveProcess(false, true)"
          >直接办结</el-button
        >
        <el-button type="primary" :loading="processing" @click="saveProcess(true)">提交复核</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="reviewVisible" title="办结复核" width="560px">
      <div v-if="reviewRecord" class="dialog-body">
        <div class="dialog-title">{{ reviewRecord.recordTitle }}</div>
        <el-form label-position="top">
          <el-form-item label="复核结论" required>
            <el-radio-group v-model="reviewForm.outcome">
              <el-radio value="approve">复核通过</el-radio>
              <el-radio value="return">退回整改</el-radio>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="复核意见" :required="reviewForm.outcome === 'return'">
            <el-input v-model="reviewForm.comment" type="textarea" :rows="3" maxlength="1000" show-word-limit placeholder="填写验收结论或需要整改的问题" />
          </el-form-item>
          <el-form-item v-if="reviewForm.outcome === 'return'" label="整改期限" required>
            <el-date-picker v-model="reviewForm.correctionDeadline" type="datetime" value-format="YYYY-MM-DD HH:mm:ss" class="full-width" placeholder="退回整改时必填" />
          </el-form-item>
        </el-form>
      </div>
      <template #footer>
        <el-button :disabled="reviewing" @click="reviewVisible = false">取消</el-button>
        <el-button type="primary" :disabled="!reviewForm.outcome" :loading="reviewing" @click="submitReview">提交复核结论</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="assignVisible" title="转派事项" width="480px">
      <div v-if="assignRecord" class="dialog-body">
        <div class="dialog-title">{{ assignRecord.recordTitle }}</div>
        <el-form label-position="top">
          <el-form-item label="责任人" required>
            <el-select v-model="assignForm.assigneeId" class="full-width" placeholder="选择责任人">
              <el-option
                v-for="user in users"
                :key="user.userId"
                :label="user.nickName"
                :value="user.userId"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="转派说明">
            <el-input v-model="assignForm.remark" type="textarea" :rows="2" maxlength="200" />
          </el-form-item>
        </el-form>
      </div>
      <template #footer>
        <el-button @click="assignVisible = false">取消</el-button>
        <el-button type="primary" @click="saveAssign">确定转派</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.link-coord-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  width: 100%;
}

.link-coord-row :deep(.el-input-number) {
  width: 170px;
}
.record-page {
  gap: var(--space-3);
}

.desk-footer {
  display: flex;
  flex: 0 0 auto;
  min-height: 44px;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 2px;
  border-top: 1px solid var(--line-2);
}

.desk-footer .desk-count {
  margin-left: auto;
}

.summary-strip {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 28px;
  padding: 13px 18px;
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: #fff;
}

.summary-item {
  display: flex;
  align-items: baseline;
  gap: 8px;
  color: var(--ink-4);
  font-size: 13px;
}

.summary-item strong {
  color: var(--ink);
  font-size: 21px;
}

.summary-item strong.warning {
  color: var(--warning);
}

.summary-item strong.danger {
  color: var(--danger-ink);
}

.summary-item strong.focus {
  color: var(--warning-ink);
}

.summary-note {
  margin-left: auto;
  color: var(--ink-4);
  font-size: 12px;
}

.page-card {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow);
}

.card-head {
  flex: 0 0 auto;
  padding: 4px 16px 0;
  border-bottom: 1px solid var(--line-2);
}

.record-tabs :deep(.el-tabs__header) {
  margin: 0;
}

.record-tabs :deep(.el-tabs__nav-wrap::after) {
  display: none;
}

.filter-bar {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  gap: 8px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--line-2);
}

.table-body {
  flex: 1;
  min-height: 0;
  padding: 0 16px;
}

.title-cell {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.title-cell strong {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--ink-2);
  font-size: 13px;
}

.title-cell span {
  color: var(--ink-4);
  font-size: 11px;
}

.focus-icon {
  color: var(--warning);
}

.card-footer {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  border-top: 1px solid var(--line-2);
  color: var(--ink-4);
  font-size: 12px;
}

.form-alert {
  margin-bottom: 14px;
}

.type-fields {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 16px;
}

.full-width {
  width: 100%;
}

.attachment-list {
  display: flex;
  width: 100%;
  flex-direction: column;
  gap: 6px;
  margin-top: 8px;
}

.attachment-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 10px;
  border: 1px solid var(--line-2);
  border-radius: 6px;
  background: var(--panel);
  color: var(--ink-2);
  font-size: 13px;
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
  font-size: 12px;
}

.detail-panel {
  min-height: 300px;
}

.detail-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.detail-code {
  color: var(--ink-4);
  font-size: 12px;
}

.detail-head h3 {
  margin: 4px 0 8px;
  font-size: 18px;
}

.detail-tags {
  display: flex;
  gap: 8px;
}

.detail-actions {
  display: flex;
  gap: 8px;
}

.status-steps {
  margin-bottom: 18px;
}

.detail-section {
  margin-top: 14px;
}

.detail-section h4 {
  margin: 0;
  color: var(--ink-2);
  font-size: 13px;
}

.section-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.pre-wrap {
  margin: 0;
  padding: 12px;
  border: 1px solid var(--line-2);
  border-radius: 6px;
  background: var(--surface-muted);
  color: var(--ink-3);
  line-height: 1.7;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.follow-up {
  margin: 8px 0 0;
  color: var(--warning-ink);
  font-size: 12px;
}

.extra-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 10px;
}

.extra-item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px 10px;
  border: 1px solid var(--line-2);
  border-radius: 6px;
  background: var(--panel);
}

.extra-item span {
  color: var(--ink-4);
  font-size: 11px;
}

.extra-item strong {
  color: var(--ink-2);
  font-size: 13px;
  font-weight: 500;
}

.source-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border: 1px solid var(--line-2);
  border-radius: 6px;
  background: var(--surface-tint);
}

.source-card strong {
  color: var(--ink-2);
  font-size: 13px;
}

.source-card span,
.source-card small {
  color: var(--ink-4);
  font-size: 12px;
}

.timeline {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.timeline-item {
  display: grid;
  grid-template-columns: 140px minmax(0, 1fr);
  gap: 10px;
  padding: 9px 10px;
  border: 1px solid var(--line-2);
  border-radius: 6px;
  background: var(--panel);
  font-size: 12px;
}

.timeline-time {
  color: var(--ink-4);
}

.timeline-item strong {
  color: var(--ink-2);
}

.timeline-operator {
  margin-left: 8px;
  color: var(--ink-4);
  font-size: 11px;
}

.timeline-item p {
  margin: 4px 0 0;
  color: var(--ink-3);
}

.dialog-title {
  margin-bottom: 14px;
  padding: 10px;
  border-radius: 6px;
  background: var(--hover);
  color: var(--ink-2);
  font-weight: 600;
}

.desk {
  display: grid;
  flex: 1;
  min-height: 0;
  grid-template-columns: 196px minmax(0, 1fr);
  gap: 12px;
}

.desk-rail {
  display: flex;
  min-height: 0;
  flex-direction: column;
  gap: 2px;
  overflow-y: auto;
  padding: 12px 10px;
  border: 1px solid var(--border-color);
  border-radius: var(--r-card);
  background: #fff;
}

.rail-cap {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 2px 6px 8px;
}

.rail-cap b {
  color: var(--ink);
  font-size: 12.5px;
}

.rail-cap span {
  color: var(--ink-4);
  font-size: 10.5px;
}

.rail-row {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 6px;
  padding: 7px 8px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--ink-3);
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}

.rail-row:hover {
  background: var(--hover);
}

.rail-row.on {
  background: var(--primary-soft);
  color: var(--brand);
  font-weight: 600;
}

.rail-row .rn {
  flex: 1;
}

.rail-row b {
  color: var(--ink-4);
  font-size: 11px;
  font-weight: 600;
}

.rail-row b.warn {
  color: var(--warning-ink);
}

.radd {
  display: grid;
  width: 16px;
  height: 16px;
  place-items: center;
  border-radius: 4px;
  color: var(--brand);
  font-size: 12px;
  line-height: 1;
}

.radd:hover {
  background: var(--primary-line);
}

.rail-sep {
  margin: 8px 6px 3px;
  color: var(--ink-5);
  font-size: 10px;
  letter-spacing: 0.4px;
}

.rail-tip {
  margin-top: auto;
  padding: 10px 6px 2px;
  color: var(--ink-4);
  font-size: 10.5px;
  line-height: 1.6;
}

.desk-main {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  gap: 10px;
}

.desk-summary {
  display: flex;
  align-items: center;
  gap: 20px;
  padding: 12px 16px;
  border: 1px solid var(--border-color);
  border-radius: var(--r-card);
  background: #fff;
}

.ds-scope {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
}

.ds-scope b {
  display: block;
  color: var(--ink);
  font-size: 13px;
}

.ds-scope span {
  color: var(--ink-4);
  font-size: 11px;
}

.live-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--success);
  box-shadow: 0 0 0 3px rgba(23, 160, 94, 0.15);
}

.desk-summary .el-button {
  margin-left: 0;
}

.ds-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.ds-hint {
  margin-left: auto;
  color: var(--ink-4);
  font-size: 11.5px;
}

.desk-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--r-card);
  background: #fff;
}

/* 筛选控件略收窄，1620 宽度下筛选条件与查询/重置/更多/刷新保持同一行 */
.desk-toolbar.desk-toolbar :deep(.el-input.app-filter-keyword) {
  width: 210px;
}

.desk-toolbar.desk-toolbar :deep(.el-select) {
  width: 122px;
}

.desk-toolbar.desk-toolbar :deep(.el-date-editor.el-input) {
  width: 136px;
}

.desk-count {
  margin-left: auto;
  color: var(--ink-4);
  font-size: 11.5px;
}

.desk-feed {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 2px 2px 14px;
}

.day-group {
  margin-bottom: 8px;
}

.day-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 2px;
  color: var(--ink-3);
  font-size: 12px;
}

.day-head b {
  font-size: 12.5px;
}

.day-head span {
  color: var(--ink-4);
  font-size: 11px;
}

.ev-card {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
  padding: 12px 14px;
  margin-bottom: 8px;
  border: 1px solid var(--border-color);
  border-radius: var(--r-card);
  background: #fff;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.ev-card:hover {
  border-color: var(--primary-line);
  box-shadow: 0 6px 16px -12px rgba(23, 107, 135, 0.5);
}

.ev-card.focus {
  border-left: 3px solid var(--warning);
}

.ev-time {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.ev-time b {
  color: var(--ink);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}

.ev-time span {
  color: var(--ink-4);
  font-size: 10.5px;
}

.ev-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
  margin-bottom: 4px;
}

.ev-no {
  margin-left: auto;
  color: var(--ink-5);
  font-size: 10.5px;
  font-variant-numeric: tabular-nums;
}

.ev-body h3 {
  margin: 0 0 4px;
  color: var(--ink);
  font-size: 13.5px;
  font-weight: 600;
}

.ev-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  color: var(--ink-4);
  font-size: 11px;
}

.ev-ops {
  display: flex;
  align-items: center;
  gap: 10px;
}

.ev-ops :deep(.el-button + .el-button) {
  margin-left: 10px;
}



@media (max-width: 1180px) {
  .summary-strip {
    flex-wrap: wrap;
    gap: 14px 24px;
  }

  .summary-note {
    width: 100%;
    margin-left: 0;
  }
}

@media (max-width: 900px) {
  .record-page {
    height: auto;
    min-height: 100%;
  }

  .desk {
    grid-template-columns: 1fr;
  }

  .desk-rail {
    flex-direction: row;
    flex-wrap: wrap;
    overflow: visible;
  }

  .rail-cap,
  .rail-sep,
  .rail-tip {
    display: none;
  }

  .rail-row {
    width: auto;
  }

  .desk-feed {
    overflow: visible;
  }

  .ev-card {
    grid-template-columns: 1fr;
  }

  .ev-ops {
    justify-content: flex-end;
  }

  .page-header {
    align-items: flex-start;
    flex-direction: column;
  }

  .keyword-input,
  .date-filter {
    width: 100%;
  }

  .type-fields,
  .extra-grid {
    grid-template-columns: 1fr;
  }

  .timeline-item {
    grid-template-columns: 1fr;
    gap: 3px;
  }
}

.link-empty {
  margin-top: 6px;
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
</style>



