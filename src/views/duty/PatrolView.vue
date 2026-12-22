<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox, type UploadRequestOptions } from 'element-plus'
import { MapLocation, Plus, Refresh, TrendCharts, Upload, User, View } from '@element-plus/icons-vue'
import {
  addDutyPatrolCamera,
  addDutyPatrolPoint,
  assignDutyPatrolTask,
  completeDutyPatrolTask,
  createDutyPatrolTask,
  deleteDutyPatrol,
  deleteDutyPatrolCamera,
  deleteDutyPatrolPoint,
  downloadDutyPatrolAttachment,
  editDutyPatrolCamera,
  editDutyPatrolPoint,
  getDutyAssigneeOptions,
  getDutyHandoverShiftContext,
  getDutyPatrolStats,
  listDutyPatrolAttachments,
  listDutyPatrolCameras,
  listDutyPatrolPoints,
  listDutyPatrolTasks,
  reviewDutyPatrolTask,
  reportDutyPatrolException,
  uploadDutyPatrolAttachment,
} from '@/api/duty'
import { listWarehouses } from '@/api/resource'
import WarehouseCoordPicker from '@/views/resource/WarehouseCoordPicker.vue'
import { validateWarehouseCoordPair } from '@/utils/resource'
import type { ResourceWarehouse } from '@/types/resource'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import AppApprovalPanel from '@/components/common/AppApprovalPanel.vue'
import { formatDateTime } from '@/utils/format'
import { useAuthStore } from '@/stores/auth'
import { useCompactViewport } from '@/composables/useCompactViewport'
import type {
  DutyPatrolAttachment,
  DutyPatrolCamera,
  DutyPatrolPoint,
  DutyPatrolStatus,
  DutyPatrolStats,
  DutyPatrolTask,
  DutyRecordType,
  DutyShiftContext,
  DutyVideoIssue,
  DutyVideoQuality,
} from '@/types/duty'
import type { UserOption } from '@/types/system'
import { downloadBlob } from '@/utils/download'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const compact = useCompactViewport()
const loading = ref(false)
const initialDate = typeof route.query.date === 'string' ? route.query.date : ''
const date = ref(/^\d{4}-\d{2}-\d{2}$/.test(initialDate) ? initialDate : todayString())
/** 查询口径：按日期 / 当前班次（班次软归属，跨零点按班次日期） */
const rangeMode = ref<'date' | 'shift'>('date')
const shiftContext = ref<DutyShiftContext>()
/** 无排班时只在首次切换提示一次，避免每次刷新重复弹出 */
let shiftFallbackWarned = false
const tasks = ref<DutyPatrolTask[]>([])
const users = ref<UserOption[]>([])
const cameras = ref<DutyPatrolCamera[]>([])
/** 现场巡查标准点位台账 */
const points = ref<DutyPatrolPoint[]>([])
const warehouses = ref<ResourceWarehouse[]>([])
const sourceView = ref<'tasks' | 'points' | 'cameras'>('tasks')
const previewCamera = ref<DutyPatrolCamera>()
const previewVisible = ref(false)
const patrolTableRef = ref<{ clearSelection: () => void }>()
const selectedTasks = ref<DutyPatrolTask[]>([])
const batchAssignVisible = ref(false)
const batchOwnerId = ref<number>()
const statsVisible = ref(false)
const statsLoading = ref(false)
const stats = ref<DutyPatrolStats>()
const reviewRemark = ref('')
const revisingTask = ref<DutyPatrolTask>()
const videoQuality = ref<DutyVideoQuality>()
/** 点位离线或无可用视频流时，是否已通过监控大屏/现场人工核验 */
const manualVerified = ref(false)
const streamUnavailable = computed(() => {
  const task = detailTask.value
  if (!task?.cameraCode) return false
  return !task.playbackPath || videoQuality.value === 'OFFLINE' || Boolean(task.cameraOffline)
})
const qualityLabels: Record<DutyVideoQuality, string> = {
  CLEAR: '清晰',
  BLURRY: '模糊',
  STUTTER: '卡顿',
  OFFLINE: '离线／无法查看',
}
const issueLabels: Record<DutyVideoIssue, string> = {
  TRAFFIC: '交通异常',
  CONGESTION: '拥堵',
  ACCIDENT: '事故迹象',
  CAMERA: '摄像机故障',
  OTHER: '其他异常',
}
const planStatus = { PENDING: '待审批', APPROVED: '审批通过', RETURNED: '待修改' } as const
const currentCameraOptions = computed(() =>
  cameras.value.filter((item) => item.orgId === authStore.userInfo?.currentOrgId),
)
/** 本级启用标准点位：现场巡查标准点位下拉 */
const currentPointOptions = computed(() =>
  points.value.filter(
    (item) => item.orgId === authStore.userInfo?.currentOrgId && item.status === 1,
  ),
)
/** 本级启用仓库：点位可选挂载 */
const currentWarehouseOptions = computed(() =>
  warehouses.value.filter((item) => item.orgId === authStore.userInfo?.currentOrgId && item.status === 1),
)
/** 点位台账维护权限：巡查创建或值守配置编辑均可 */
const canManagePoints = computed(
  () =>
    !authStore.readOnly &&
    (authStore.hasPermission('emg:duty:patrol:create') ||
      authStore.hasPermission('emg:config:duty:patrol:edit')),
)

const reportVisible = ref(false)
const resultVisible = ref(false)
const patrolAttachments = ref<DutyPatrolAttachment[]>([])
const attachmentLoading = ref(false)
const attachmentUploading = ref(false)
const detailTask = ref<DutyPatrolTask>()
const checkedItems = ref<number[]>([])
const executionNote = ref('')
let loadSequence = 0
const activeTask = ref<DutyPatrolTask>()
const submitting = ref(false)
const createVisible = ref(false)
const assignVisible = ref(false)
/** 巡查方式：现场巡查 / 视频巡查 */
const createMode = ref<'FIELD' | 'VIDEO'>('FIELD')
/** 现场巡查点位来源：标准点位 / 临时地点 */
const pointSource = ref<'STANDARD' | 'TEMP'>('STANDARD')
const createForm = reactive({
  cameraId: undefined as number | undefined,
  pointId: undefined as number | undefined,
  pointName: '',
  patrolItem: '',
  planTime: '',
  ownerId: undefined as number | undefined,
  priority: 'NORMAL' as 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT',
})
const assignForm = reactive({
  ownerId: undefined as number | undefined,
})
const form = reactive({
  issueType: 'EQUIPMENT' as DutyRecordType,
  videoIssueType: undefined as DutyVideoIssue | undefined,
  issueDesc: '',
  assigneeId: undefined as number | undefined,
  deadline: '',
  focusFlag: false,
})

const statusMeta: Record<
  DutyPatrolStatus,
  { label: string; type: 'info' | 'warning' | 'success' | 'danger' }
> = {
  TODO: { label: '待巡查', type: 'info' },
  NORMAL: { label: '巡查正常', type: 'success' },
  RECTIFYING: { label: '整改中', type: 'warning' },
  PENDING_REVIEW: { label: '待复核', type: 'warning' },
  RETURNED: { label: '退回整改', type: 'danger' },
  ACCEPTED: { label: '已验收', type: 'success' },
  UNAVAILABLE: { label: '台账不可用', type: 'info' },
}
const statusFilter = ref<DutyPatrolStatus | 'PLAN_PENDING' | 'PLAN_RETURNED'>()
const priorityMeta = {
  LOW: { label: '低', type: 'info' },
  NORMAL: { label: '普通', type: 'success' },
  HIGH: { label: '高', type: 'warning' },
  URGENT: { label: '紧急', type: 'danger' },
} as const
function displayStatus(task: DutyPatrolTask) {
  if (task.planReviewStatus === 'PENDING')
    return { label: planStatus.PENDING, type: 'warning' as const }
  if (task.planReviewStatus === 'RETURNED')
    return { label: planStatus.RETURNED, type: 'danger' as const }
  return statusMeta[task.taskStatus]
}
const visibleTasks = computed(() =>
  tasks.value.filter((task) => {
    if (!statusFilter.value) return true
    if (task.planReviewStatus === 'PENDING') return statusFilter.value === 'PLAN_PENDING'
    if (task.planReviewStatus === 'RETURNED') return statusFilter.value === 'PLAN_RETURNED'
    return task.taskStatus === statusFilter.value
  }),
)
const patrolPage = ref(1)
const patrolPageSize = ref(20)
const pagedTasks = computed(() =>
  visibleTasks.value.slice(
    (patrolPage.value - 1) * patrolPageSize.value,
    patrolPage.value * patrolPageSize.value,
  ),
)
watch(visibleTasks, () => {
  patrolPage.value = 1
})
const summary = computed(() => ({
  total: tasks.value.length,
  approval: tasks.value.filter((task) => task.planReviewStatus === 'PENDING').length,
  todo: tasks.value.filter(
    (task) =>
      task.taskStatus === 'TODO' && !['PENDING', 'RETURNED'].includes(task.planReviewStatus ?? ''),
  ).length,
  rectifying: tasks.value.filter((task) => ['RECTIFYING', 'RETURNED'].includes(task.taskStatus))
    .length,
  pendingReview: tasks.value.filter((task) => task.taskStatus === 'PENDING_REVIEW').length,
  accepted: tasks.value.filter((task) => task.taskStatus === 'ACCEPTED').length,
  normal: tasks.value.filter((task) => task.taskStatus === 'NORMAL').length,
}))
const canReport = computed(
  () => !authStore.readOnly && authStore.hasPermission('emg:duty:patrol:report'),
)
const canCreate = computed(
  () => !authStore.readOnly && authStore.hasPermission('emg:duty:patrol:create'),
)
const canAssign = computed(
  () => !authStore.readOnly && authStore.hasPermission('emg:duty:patrol:assign'),
)

const canReview = computed(
  () => !authStore.readOnly && authStore.hasPermission('emg:duty:patrol:review'),
)
const canDelete = computed(
  () => !authStore.readOnly && authStore.hasPermission('emg:duty:patrol:delete'),
)
function canDeleteTask(task: DutyPatrolTask) {
  return canDelete.value && task.taskStatus === 'TODO' && !task.recordId
}

onMounted(async () => {
  if (route.query.review === '1') statusFilter.value = 'PLAN_PENDING'
  void loadCameras()
  void loadPoints()
  void loadWarehouses()
  void loadUsers()
  void loadShiftContext()
  await loadTasks()
  openRequestedTask()
})

async function loadShiftContext() {
  try {
    shiftContext.value = await getDutyHandoverShiftContext()
  } catch {
    shiftContext.value = undefined
  }
}

const shiftReady = computed(
  () => !!shiftContext.value?.ready && !!shiftContext.value?.shiftId,
)

function changeRangeMode() {
  if (rangeMode.value === 'shift' && !shiftReady.value) {
    if (!shiftFallbackWarned) {
      shiftFallbackWarned = true
      ElMessage.warning(
        `${shiftContext.value?.hint || '当前班次未排班'}，已按当日日期查询巡查任务`,
      )
    }
  }
  void loadTasks()
}

/**
 * 从通知跳转过来时，按任务ID直接打开对应巡查任务。
 */
function openRequestedTask() {
  const requested = Number(route.query.taskId)
  if (!Number.isSafeInteger(requested) || requested <= 0) {
    return
  }
  const task = tasks.value.find((item) => item.taskId === requested)
  if (task) {
    openResult(task)
  }
}

watch(
  () => [route.query.date, route.query.taskId] as const,
  async ([rawDate, rawTaskId]) => {
    const qDate = typeof rawDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : ''
    if (qDate && qDate !== date.value) {
      date.value = qDate
      rangeMode.value = 'date'
      await loadTasks()
    }
    if (rawTaskId) {
      openRequestedTask()
    }
  },
)

async function onPatrolApprovalChanged() {
  const targetId = detailTask.value?.taskId
  await loadTasks()
  if (targetId) {
    const latest = tasks.value.find((item) => item.taskId === targetId)
    if (latest) {
      detailTask.value = latest
    }
  }
}

watch(
  () => authStore.scopeVersion,
  () => {
    tasks.value = []
    cameras.value = []
    points.value = []
    warehouses.value = []
    previewVisible.value = false
    previewCamera.value = undefined
    revisingTask.value = undefined
    users.value = []
    reportVisible.value = false
    resultVisible.value = false
    detailTask.value = undefined
    createVisible.value = false
    assignVisible.value = false
    activeTask.value = undefined
    void loadCameras()
    void loadPoints()
    void loadWarehouses()
    void loadTasks()
    void loadUsers()
  },
)

function todayString() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
}

function orgName(orgId: number) {
  return authStore.userInfo?.orgOptions.find((org) => org.orgId === orgId)?.orgName ?? '—'
}

function warehouseName(warehouseId?: number | null) {
  if (warehouseId == null) return '—'
  return warehouses.value.find((item) => item.warehouseId === warehouseId)?.warehouseName ?? '—'
}

function coordinateText(longitude?: number | null, latitude?: number | null) {
  if (longitude == null || latitude == null) return '—'
  return `${Number(longitude).toFixed(6)}, ${Number(latitude).toFixed(6)}`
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

async function loadTasks() {
  const sequence = ++loadSequence
  loading.value = true
  try {
    // 本班次口径：优先按班次日期 + 班次ID查询，跨零点凌晨任务归前一日班次
    const byShift = rangeMode.value === 'shift' && shiftReady.value
    const data = byShift
      ? await listDutyPatrolTasks({
          shiftDate: shiftContext.value?.dutyDate || todayString(),
          shiftId: shiftContext.value?.shiftId ?? undefined,
        })
      : await listDutyPatrolTasks({ date: date.value })
    if (sequence === loadSequence) tasks.value = data
  } catch {
    if (sequence === loadSequence) tasks.value = []
  } finally {
    if (sequence === loadSequence) loading.value = false
  }
}

async function loadCameras() {
  const scope = authStore.scopeVersion
  try {
    const data = await listDutyPatrolCameras()
    if (scope === authStore.scopeVersion) cameras.value = data
  } catch {
    /* request 层统一提示 */
  }
}

async function loadPoints() {
  const scope = authStore.scopeVersion
  try {
    const data = await listDutyPatrolPoints()
    if (scope === authStore.scopeVersion) points.value = data
  } catch {
    /* request 层统一提示 */
  }
}

async function loadWarehouses() {
  const scope = authStore.scopeVersion
  try {
    const data = await listWarehouses()
    if (scope === authStore.scopeVersion) warehouses.value = data
  } catch {
    if (scope === authStore.scopeVersion) warehouses.value = []
  }
}

/** 切换巡查方式时清空另一模式的点位残留，避免旧点位名被误提交 */
function onPatrolModeChange() {
  if (createMode.value === 'VIDEO') {
    pointSource.value = 'STANDARD'
    createForm.pointId = undefined
    createForm.pointName = ''
    return
  }
  createForm.cameraId = undefined
  createForm.pointId = undefined
  createForm.pointName = ''
}

/** 切换点位来源：标准点位与临时地点互不保留 */
function onPointSourceChange() {
  createForm.pointId = undefined
  createForm.pointName = ''
}

/** 选中标准点位自动回填点位名与 pointId */
function onStandardPointPicked(pointId: number | undefined) {
  const point = currentPointOptions.value.find((item) => item.pointId === pointId)
  createForm.pointId = point?.pointId
  createForm.pointName = point?.pointName ?? ''
}

function selectCamera(id: number | undefined) {
  const camera = currentCameraOptions.value.find((item) => item.cameraId === id)
  if (camera) {
    createForm.pointName = camera.pointName
  } else {
    // 清空摄像机时同步清空残留点位名与标准点位
    createForm.pointName = ''
  }
  createForm.pointId = undefined
}

function openPreview(camera: DutyPatrolCamera) {
  previewCamera.value = camera
  previewVisible.value = true
}

function cameraState(camera: DutyPatrolCamera) {
  if (camera.videoSource === 'DEMO') return camera.playbackPath ? '样片可预览' : '样片离线'
  return { ONLINE: '已连接', OFFLINE: '离线', UNKNOWN: '状态未同步' }[camera.connectionStatus]
}

// ------------------------------------------------------------------ 点位台账维护

const pointDialogVisible = ref(false)
const editingPointId = ref<number>()
const pointSubmitting = ref(false)
const pointCoordPickerVisible = ref(false)
const pointForm = reactive({
  pointName: '',
  pointType: 'FIELD' as 'FIELD' | 'FACILITY',
  warehouseId: undefined as number | undefined,
  address: '',
  longitude: null as number | null,
  latitude: null as number | null,
  status: 1,
  remark: '',
})

function openPointDialog(row?: DutyPatrolPoint) {
  editingPointId.value = row?.pointId
  Object.assign(pointForm, {
    pointName: row?.pointName ?? '',
    pointType: row?.pointType ?? 'FIELD',
    warehouseId: row?.warehouseId ?? undefined,
    address: row?.address ?? '',
    longitude: row?.longitude ?? null,
    latitude: row?.latitude ?? null,
    status: row?.status ?? 1,
    remark: row?.remark ?? '',
  })
  pointDialogVisible.value = true
}

function onPointCoordPicked(coords: { lng: number | null; lat: number | null }) {
  pointForm.longitude = coords.lng
  pointForm.latitude = coords.lat
}

function clearPointCoordinate() {
  pointForm.longitude = null
  pointForm.latitude = null
}

async function savePoint() {
  if (!pointForm.pointName.trim()) {
    ElMessage.warning('请填写点位名称')
    return
  }
  const coordinate = validateWarehouseCoordPair(pointForm.longitude, pointForm.latitude)
  if (!coordinate.ok) {
    ElMessage.warning(coordinate.message)
    return
  }
  pointSubmitting.value = true
  try {
    const payload = {
      ...pointForm,
      pointName: pointForm.pointName.trim(),
      warehouseId: pointForm.warehouseId ?? null,
      address: pointForm.address.trim() || null,
      longitude: coordinate.longitude,
      latitude: coordinate.latitude,
      remark: pointForm.remark.trim() || null,
    }
    if (editingPointId.value) {
      await editDutyPatrolPoint(editingPointId.value, payload)
      ElMessage.success('点位已更新')
    } else {
      await addDutyPatrolPoint(payload)
      ElMessage.success('点位已新增')
    }
    pointDialogVisible.value = false
    await loadPoints()
  } catch {
    /* request 层统一提示 */
  } finally {
    pointSubmitting.value = false
  }
}

async function removePoint(row: DutyPatrolPoint) {
  const confirmed = await ElMessageBox.confirm(
    `确认删除标准点位「${row.pointName}」？被启用中的巡查计划引用时无法删除。`,
    '删除点位',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  try {
    await deleteDutyPatrolPoint(row.pointId)
    ElMessage.success('点位已删除')
    await loadPoints()
  } catch {
    /* request 层统一提示 */
  }
}

const cameraDialogVisible = ref(false)
const editingCameraId = ref<number>()
const cameraSubmitting = ref(false)
const cameraCoordPickerVisible = ref(false)
const cameraForm = reactive({
  cameraCode: '',
  cameraName: '',
  pointName: '',
  videoSource: 'DEMO',
  playbackPath: '',
  connectionStatus: 'UNKNOWN' as 'ONLINE' | 'OFFLINE' | 'UNKNOWN',
  warehouseId: undefined as number | undefined,
  longitude: null as number | null,
  latitude: null as number | null,
})

function openCameraDialog(row?: DutyPatrolCamera) {
  editingCameraId.value = row?.cameraId
  Object.assign(cameraForm, {
    cameraCode: row?.cameraCode ?? '',
    cameraName: row?.cameraName ?? '',
    pointName: row?.pointName ?? '',
    videoSource: row?.videoSource ?? 'DEMO',
    playbackPath: row?.playbackPath ?? '',
    connectionStatus: row?.connectionStatus ?? 'UNKNOWN',
    warehouseId: row?.warehouseId ?? undefined,
    longitude: row?.longitude ?? null,
    latitude: row?.latitude ?? null,
  })
  cameraDialogVisible.value = true
}

function onCameraCoordPicked(coords: { lng: number | null; lat: number | null }) {
  cameraForm.longitude = coords.lng
  cameraForm.latitude = coords.lat
}

function clearCameraCoordinate() {
  cameraForm.longitude = null
  cameraForm.latitude = null
}

async function saveCamera() {
  if (!cameraForm.cameraCode.trim() || !cameraForm.cameraName.trim() || !cameraForm.pointName.trim()) {
    ElMessage.warning('请填写点位编号、摄像机名称与点位名称')
    return
  }
  const coordinate = validateWarehouseCoordPair(cameraForm.longitude, cameraForm.latitude)
  if (!coordinate.ok) {
    ElMessage.warning(coordinate.message)
    return
  }
  cameraSubmitting.value = true
  try {
    const payload = {
      ...cameraForm,
      cameraCode: cameraForm.cameraCode.trim(),
      cameraName: cameraForm.cameraName.trim(),
      pointName: cameraForm.pointName.trim(),
      playbackPath: cameraForm.playbackPath.trim() || null,
      warehouseId: cameraForm.warehouseId ?? null,
      longitude: coordinate.longitude,
      latitude: coordinate.latitude,
    }
    if (editingCameraId.value) {
      await editDutyPatrolCamera(editingCameraId.value, payload)
      ElMessage.success('视频点位已更新')
    } else {
      await addDutyPatrolCamera(payload)
      ElMessage.success('视频点位已新增')
    }
    cameraDialogVisible.value = false
    await loadCameras()
  } catch {
    /* request 层统一提示 */
  } finally {
    cameraSubmitting.value = false
  }
}

async function removeCamera(row: DutyPatrolCamera) {
  const confirmed = await ElMessageBox.confirm(
    `确认删除视频点位「${row.cameraName}」？编号将被释放以便重新使用。`,
    '删除视频点位',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  try {
    await deleteDutyPatrolCamera(row.cameraId)
    ElMessage.success('视频点位已删除')
    await loadCameras()
  } catch {
    /* request 层统一提示 */
  }
}

function refresh() {
  void loadTasks()
  void loadCameras()
  void loadPoints()
  void loadWarehouses()
}

async function loadAttachments(taskId: number) {
  attachmentLoading.value = true
  try {
    patrolAttachments.value = await listDutyPatrolAttachments(taskId)
  } catch {
    patrolAttachments.value = []
  } finally {
    attachmentLoading.value = false
  }
}

async function uploadAttachment(options: UploadRequestOptions) {
  const task = detailTask.value
  if (!task || attachmentUploading.value) return
  attachmentUploading.value = true
  try {
    await uploadDutyPatrolAttachment(task.taskId, options.file)
    ElMessage.success('现场照片已上传')
    await loadAttachments(task.taskId)
  } catch {
    /* request 层统一提示 */
  } finally {
    attachmentUploading.value = false
  }
}

async function saveAttachment(item: DutyPatrolAttachment) {
  try {
    const blob = await downloadDutyPatrolAttachment(item.attachmentId)
    downloadBlob(blob, item.fileName)
  } catch {
    /* request 层统一提示 */
  }
}

function fileSizeText(size: number) {
  return size >= 1024 * 1024
    ? `${(size / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(size / 1024))} KB`
}

function openResult(task: DutyPatrolTask) {
  detailTask.value = task
  checkedItems.value = []
  executionNote.value = ''
  reviewRemark.value = ''
  manualVerified.value = false
  videoQuality.value =
    task.videoQuality ?? (task.cameraCode && !task.playbackPath ? 'OFFLINE' : undefined)
  patrolAttachments.value = []
  void loadAttachments(task.taskId)
  resultVisible.value = true
}

async function completeNormal() {
  const task = detailTask.value
  if (!task || !canReport.value || !task.executable || submitting.value) return
  if (task.cameraCode && !videoQuality.value) {
    ElMessage.warning('请选择视频画质')
    return
  }
  if (streamUnavailable.value && !manualVerified.value) {
    ElMessage.warning('当前点位离线或无可用画面，请勾选人工核验或走异常上报')
    return
  }
  if (checkedItems.value.length !== task.checklist.length) {
    ElMessage.warning('请逐项确认检查标准；有异常时请选择发现异常')
    return
  }
  submitting.value = true
  try {
    await completeDutyPatrolTask(
      task.taskId,
      checkedItems.value,
      executionNote.value.trim(),
      videoQuality.value,
      streamUnavailable.value && manualVerified.value ? true : undefined,
    )
    resultVisible.value = false
    ElMessage.success('已记录正常巡查结果')
    await loadTasks()
  } catch {
    /* request 层统一提示 */
  } finally {
    submitting.value = false
  }
}

function reportFromResult() {
  const task = detailTask.value
  if (!task || !canReport.value || !task.executable) return
  resultVisible.value = false
  openReport(task)
}

function openCreate(camera?: DutyPatrolCamera) {
  revisingTask.value = undefined
  reviewRemark.value = ''
  createForm.cameraId = camera?.cameraId
  createForm.pointId = undefined
  createForm.pointName = camera?.pointName ?? ''
  createForm.patrolItem = ''
  createForm.planTime = `${date.value} 08:30:00`
  createForm.ownerId = undefined
  createForm.priority = 'NORMAL'
  createMode.value = camera ? 'VIDEO' : 'FIELD'
  pointSource.value = 'STANDARD'
  createVisible.value = true
}

function openRevision(task: DutyPatrolTask) {
  const camera = currentCameraOptions.value.find((item) => item.cameraCode === task.cameraCode)
  openCreate(camera)
  revisingTask.value = task
  createForm.pointId = task.pointId ?? undefined
  createForm.pointName = task.pointName
  createForm.patrolItem = task.patrolItem ?? ''
  createForm.planTime = task.planTime
  createForm.ownerId = task.ownerId ?? undefined
  createForm.priority = task.priority ?? 'NORMAL'
  createMode.value = task.cameraCode ? 'VIDEO' : 'FIELD'
  pointSource.value = task.pointId ? 'STANDARD' : 'TEMP'
  resultVisible.value = false
}

async function saveCreate() {
  if (submitting.value) return
  if (createMode.value === 'VIDEO' && !createForm.cameraId) {
    ElMessage.warning('请选择视频点位')
    return
  }
  if (createMode.value === 'FIELD') {
    if (pointSource.value === 'STANDARD' && !createForm.pointId) {
      ElMessage.warning('请选择标准点位')
      return
    }
    if (pointSource.value === 'TEMP' && !createForm.pointName.trim()) {
      ElMessage.warning('请填写临时巡查地点')
      return
    }
  }
  if (!createForm.planTime) {
    ElMessage.warning('请选择计划时间')
    return
  }
  submitting.value = true
  try {
    const payload = {
      cameraId: createMode.value === 'VIDEO' ? createForm.cameraId : undefined,
      pointId:
        createMode.value === 'FIELD' && pointSource.value === 'STANDARD'
          ? createForm.pointId
          : undefined,
      pointName: createForm.pointName.trim(),
      patrolItem: createForm.patrolItem.trim() || undefined,
      planTime: createForm.planTime,
      priority: createForm.priority,
      ownerId: createForm.ownerId || undefined,
    }
    let saved: DutyPatrolTask | undefined
    if (revisingTask.value) {
      saved = await reviewDutyPatrolTask(
        revisingTask.value.taskId,
        'SUBMIT',
        reviewRemark.value.trim(),
        payload,
      )
    } else {
      saved = await createDutyPatrolTask(payload)
    }
    sourceView.value = 'tasks'
    statusFilter.value = undefined
    if (saved?.planReviewStatus === 'PENDING') {
      ElMessage.success('任务已提交审批，通过后方可执行')
    } else {
      ElMessage.success(revisingTask.value ? '任务已更新并生效' : '巡查任务已创建')
    }
    const planDate = createForm.planTime.slice(0, 10)
    if (planDate !== date.value) {
      date.value = planDate
      if (rangeMode.value === 'shift') rangeMode.value = 'date'
    }
    createVisible.value = false
    await loadTasks()
  } catch {
    return
  } finally {
    submitting.value = false
  }
}

function openAssign(task: DutyPatrolTask) {
  activeTask.value = task
  assignForm.ownerId = task.ownerId ?? undefined
  assignVisible.value = true
}

async function saveAssign() {
  if (!activeTask.value || !assignForm.ownerId) {
    ElMessage.warning('请选择责任人')
    return
  }
  submitting.value = true
  try {
    await assignDutyPatrolTask(activeTask.value.taskId, { ownerId: assignForm.ownerId })
    ElMessage.success('巡查任务已分配')
    assignVisible.value = false
    activeTask.value = undefined
    await loadTasks()
  } catch {
    return
  } finally {
    submitting.value = false
  }
}

function openReport(task: DutyPatrolTask) {
  activeTask.value = task
  form.issueType = 'EQUIPMENT'
  form.videoIssueType = videoQuality.value === 'OFFLINE' ? 'CAMERA' : undefined
  form.issueDesc = ''
  form.assigneeId = undefined
  form.deadline = ''
  form.focusFlag = false
  reportVisible.value = true
}

function closeReport() {
  reportVisible.value = false
  activeTask.value = undefined
}

async function saveReport() {
  if (!activeTask.value || submitting.value) return
  if (activeTask.value.cameraCode && (!videoQuality.value || !form.videoIssueType)) {
    ElMessage.warning('请选择视频画质和视频异常类型')
    return
  }
  if (!form.issueDesc.trim()) {
    ElMessage.warning('请填写发现的问题')
    return
  }
  if (!form.assigneeId) {
    ElMessage.warning('请选择整改责任人')
    return
  }
  if (!form.deadline) {
    ElMessage.warning('请选择整改时限')
    return
  }
  submitting.value = true
  try {
    const record = await reportDutyPatrolException(activeTask.value.taskId, {
      issueType: form.issueType,
      videoQuality: activeTask.value.cameraCode ? videoQuality.value : undefined,
      videoIssueType: activeTask.value.cameraCode ? form.videoIssueType : undefined,
      issueDesc: form.issueDesc.trim(),
      assigneeId: form.assigneeId,
      deadline: form.deadline,
      focusFlag: form.focusFlag,
    })
    ElMessage.success(`异常已上报并同步至值守记录（${record.recordNo}）`)
    closeReport()
    await loadTasks()
  } catch {
    return
  } finally {
    submitting.value = false
  }
}

function viewRecord(recordId: number | null) {
  if (!recordId) return
  void router.push({ path: '/duty/records', query: { recordId: String(recordId) } })
}

const canStats = computed(
  () => authStore.hasPermission('emg:duty:patrol:stats'),
)

const assignableSelected = computed(() =>
  selectedTasks.value.filter(
    (task) =>
      canAssign.value &&
      task.taskStatus === 'TODO' &&
      !['PENDING', 'RETURNED'].includes(task.planReviewStatus || ''),
  ),
)
const reviewableSelected = computed(() =>
  selectedTasks.value.filter((task) => canReview.value && task.reviewable),
)

function handleSelection(rows: DutyPatrolTask[]) {
  selectedTasks.value = rows
}

/** 仅可分配（待巡查且未提交/未退回审批）或可审批的行允许勾选，避免按钮计数虚高 */
function canSelectPatrolRow(row: DutyPatrolTask) {
  const assignable =
    canAssign.value &&
    row.taskStatus === 'TODO' &&
    !['PENDING', 'RETURNED'].includes(row.planReviewStatus || '')
  const reviewable = canReview.value && row.reviewable
  return assignable || reviewable
}

/** 检查标准全选 */
function checkAllItems() {
  if (!detailTask.value) return
  checkedItems.value = detailTask.value.checklist.map((_, index) => index)
}

function openBatchAssign() {
  if (!assignableSelected.value.length) {
    ElMessage.warning('所选任务没有可分配的待巡查任务')
    return
  }
  batchOwnerId.value = undefined
  batchAssignVisible.value = true
}

async function submitBatchAssign() {
  if (!batchOwnerId.value) {
    ElMessage.warning('请选择责任人')
    return
  }
  submitting.value = true
  let count = 0
  try {
    for (const task of assignableSelected.value) {
      await assignDutyPatrolTask(task.taskId, { ownerId: batchOwnerId.value })
      count++
    }
    batchAssignVisible.value = false
    ElMessage.success(count ? `已分配 ${count} 个巡查任务` : '所选任务当前不可分配')
  } catch {
    /* 统一提示，已成功的任务在 finally 中刷新 */
  } finally {
    submitting.value = false
    if (count > 0) {
      patrolTableRef.value?.clearSelection()
      selectedTasks.value = []
      await loadTasks()
    }
  }
}

async function batchApprove() {
  const targets = reviewableSelected.value
  if (!targets.length) {
    ElMessage.warning('所选任务没有待审批项')
    return
  }
  try {
    await ElMessageBox.confirm(`确认审批通过所选的 ${targets.length} 个巡查任务？`, '批量审批', {
      type: 'warning',
    })
  } catch {
    return
  }
  submitting.value = true
  let count = 0
  try {
    for (const task of targets) {
      await reviewDutyPatrolTask(task.taskId, 'APPROVED', '批量审批通过')
      count++
    }
    ElMessage.success(`已审批通过 ${count} 个任务`)
  } catch {
    /* 统一提示，已成功的任务在 finally 中刷新 */
  } finally {
    submitting.value = false
    if (count > 0) {
      patrolTableRef.value?.clearSelection()
      selectedTasks.value = []
      await loadTasks()
    }
  }
}

async function openStats() {
  statsVisible.value = true
  statsLoading.value = true
  try {
    stats.value = await getDutyPatrolStats()
  } catch {
    stats.value = undefined
  } finally {
    statsLoading.value = false
  }
}

async function removeTask(task: DutyPatrolTask) {
  if (submitting.value) return
  try {
    await ElMessageBox.confirm(
      `确认删除巡查任务「${task.pointName}」？删除后将无法恢复。`,
      '删除确认',
      { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  submitting.value = true
  try {
    await deleteDutyPatrol(task.taskId)
    if (resultVisible.value && detailTask.value?.taskId === task.taskId) {
      resultVisible.value = false
      detailTask.value = undefined
    }
    ElMessage.success('已删除巡查任务')
    await loadTasks()
    if (statsVisible.value || stats.value) {
      stats.value = await getDutyPatrolStats().catch(() => stats.value)
    }
  } catch {
    /* 统一提示 */
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <section class="patrol-page app-page--fixed">
    <AppPageHeader title="日常巡查">
      <template #tabs>
        <el-radio-group v-model="sourceView" aria-label="日常巡查工作区">
          <el-radio-button value="tasks">巡查任务</el-radio-button>
          <el-radio-button value="points">现场点位</el-radio-button>
          <el-radio-button value="cameras">视频点位</el-radio-button>
        </el-radio-group>
      </template>
      <template #actions>
        <el-button :icon="Refresh" circle title="刷新" @click="refresh" />
        <el-date-picker
          v-model="date"
          type="date"
          value-format="YYYY-MM-DD"
          :clearable="false"
          :disabled="rangeMode === 'shift'"
          class="date-filter"
          @change="loadTasks"
        />
        <el-button v-if="canStats" :icon="TrendCharts" @click="openStats">巡查统计</el-button>
        <el-button v-if="canCreate" type="primary" :icon="Plus" @click="openCreate()"
          >新建任务</el-button
        >
      </template>
    </AppPageHeader>
    <ReadOnlyAlert v-if="authStore.readOnly" />

    <div class="app-page__body">

    <AppWorkspaceCard v-if="sourceView === 'points'" :padded="false">
      <template #toolbar>
        <span class="card-title">现场巡查点位台账</span>
        <small class="muted">标准点位可挂载仓库并维护坐标，供巡查任务与周期计划直接选择</small>
        <el-button
          v-if="canManagePoints && !authStore.includeChildren"
          type="primary"
          size="small"
          :icon="Plus"
          @click="openPointDialog()"
          >新增点位</el-button
        >
      </template>
      <el-table :data="points" row-key="pointId" height="100%" empty-text="当前范围尚无标准点位" stripe>
        <el-table-column v-if="authStore.includeChildren" label="机构" width="130"
          ><template #default="{ row }">{{ orgName(row.orgId) }}</template></el-table-column
        >
        <el-table-column prop="pointName" label="点位名称" min-width="170" />
        <el-table-column label="类型" width="100">
          <template #default="{ row }">
            <el-tag size="small" :type="row.pointType === 'FACILITY' ? 'warning' : 'info'">{{
              row.pointType === 'FACILITY' ? '设施仓库' : '现场点位'
            }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="挂载仓库" min-width="140">
          <template #default="{ row }">{{ warehouseName(row.warehouseId) }}</template>
        </el-table-column>
        <el-table-column prop="address" label="地址/桩号" min-width="160" show-overflow-tooltip />
        <el-table-column label="坐标" width="170">
          <template #default="{ row }">{{ coordinateText(row.longitude, row.latitude) }}</template>
        </el-table-column>
        <el-table-column label="状态" width="80" align="center">
          <template #default="{ row }">
            <el-tag size="small" :type="row.status === 1 ? 'success' : 'info'">{{
              row.status === 1 ? '启用' : '停用'
            }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column v-if="canManagePoints && !authStore.includeChildren" label="操作" width="120" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openPointDialog(row)">编辑</el-button>
            <el-button link type="danger" @click="removePoint(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </AppWorkspaceCard>

    <AppWorkspaceCard v-if="sourceView === 'cameras'" :padded="false">
      <template #toolbar>
        <span class="card-title">视频点位目录</span>
        <small class="muted">演示视频源，外部视频监控服务尚未接入</small>
        <el-button
          v-if="canManagePoints && !authStore.includeChildren"
          type="primary"
          size="small"
          :icon="Plus"
          @click="openCameraDialog()"
          >新增视频点位</el-button
        >
      </template>
      <el-table :data="cameras" row-key="cameraId" height="100%" empty-text="当前范围尚无视频点位" stripe>
        <el-table-column v-if="authStore.includeChildren" label="机构" width="130"
          ><template #default="{ row }">{{ orgName(row.orgId) }}</template></el-table-column
        >
        <el-table-column prop="cameraName" label="摄像机" min-width="140" />
        <el-table-column prop="pointName" label="点位" min-width="180" />
        <el-table-column prop="cameraCode" label="编号" min-width="135" />
        <el-table-column label="挂载仓库" min-width="140">
          <template #default="{ row }">{{ warehouseName(row.warehouseId) }}</template>
        </el-table-column>
        <el-table-column label="坐标" width="170">
          <template #default="{ row }">{{ coordinateText(row.longitude, row.latitude) }}</template>
        </el-table-column>
        <el-table-column label="来源 / 状态" min-width="170">
          <template #default="{ row }"
            ><el-tag :type="row.videoSource === 'DEMO' ? 'info' : 'success'" effect="light">{{
              row.videoSource === 'DEMO' ? '演练' : '外部接入'
            }}</el-tag
            >&nbsp;{{ cameraState(row) }}</template
          >
        </el-table-column>
        <el-table-column label="操作" width="200" fixed="right">
          <template #default="{ row }">
            <el-button v-if="row.playbackPath" link type="primary" @click="openPreview(row)"
              >预览</el-button
            >
            <el-button v-if="canCreate" link type="primary" @click="openCreate(row)"
              >新建任务</el-button
            >
            <template v-if="canManagePoints && !authStore.includeChildren">
              <el-button link type="primary" @click="openCameraDialog(row)">编辑</el-button>
              <el-button link type="danger" @click="removeCamera(row)">删除</el-button>
            </template>
          </template>
        </el-table-column>
      </el-table>
    </AppWorkspaceCard>

    <div v-if="sourceView === 'tasks'" class="summary-strip">
      <div class="summary-item">
        <span>待审批</span><strong class="warning">{{ summary.approval }}</strong>
      </div>
      <div class="summary-item">
        <span>{{ rangeMode === 'shift' ? '当前班次任务' : '所选日期任务' }}</span><strong>{{ summary.total }}</strong>
      </div>
      <div class="summary-item">
        <span>待巡查</span><strong class="warning">{{ summary.todo }}</strong>
      </div>
      <div class="summary-item">
        <span>整改中</span><strong>{{ summary.rectifying }}</strong>
      </div>
      <div class="summary-item">
        <span>待复核</span><strong>{{ summary.pendingReview }}</strong>
      </div>
      <div class="summary-item">
        <span>已验收</span><strong>{{ summary.accepted }}</strong>
      </div>
      <div class="summary-item">
        <span>巡查正常</span><strong>{{ summary.normal }}</strong>
      </div>
    </div>

    <AppWorkspaceCard v-if="sourceView === 'tasks'" :padded="false">
      <template #toolbar>
        <span class="card-title">巡查任务</span>
        <el-radio-group v-model="rangeMode" size="small" aria-label="查询口径" @change="changeRangeMode">
          <el-radio-button value="date">按日期</el-radio-button>
          <el-radio-button value="shift">当前班次</el-radio-button>
        </el-radio-group>
        <el-tag v-if="rangeMode === 'shift'" size="small" effect="plain" type="info">
          {{ shiftReady ? `本班次 ${shiftContext?.shiftName || ''} · ${shiftContext?.dutyDate || ''}` : '未排班 · 按当日查询' }}
        </el-tag>
        <el-button
          v-if="canAssign"
          size="small"
          :icon="User"
          :disabled="!assignableSelected.length"
          @click="openBatchAssign"
          >批量分配{{ assignableSelected.length ? `（${assignableSelected.length}）` : '' }}</el-button
        >
        <el-button
          v-if="canReview"
          size="small"
          type="primary"
          plain
          :disabled="!reviewableSelected.length"
          @click="batchApprove"
          >批量审批{{ reviewableSelected.length ? `（${reviewableSelected.length}）` : '' }}</el-button
        >
        <el-select
          v-model="statusFilter"
          clearable
          placeholder="全部状态"
          aria-label="巡查状态"
          style="width: 138px"
        >
          <el-option label="待审批" value="PLAN_PENDING" />
          <el-option label="待修改" value="PLAN_RETURNED" />
          <el-option
            v-for="(status, code) in statusMeta"
            :key="code"
            :label="status.label"
            :value="code"
          />
        </el-select>
      </template>
      <div class="table-body">
        <el-table
          ref="patrolTableRef"
          v-loading="loading"
          :data="pagedTasks"
          row-key="taskId"
          height="100%"
          stripe
          @selection-change="handleSelection"
        >
          <el-table-column
            v-if="canAssign || canReview"
            type="selection"
            width="42"
            :selectable="canSelectPatrolRow"
          />
          <el-table-column v-if="authStore.includeChildren" label="所属机构" min-width="130">
            <template #default="{ row }">{{ orgName(row.orgId) }}</template>
          </el-table-column>
          <el-table-column label="巡查点位" min-width="160" show-overflow-tooltip>
            <template #default="{ row }">
              <div>{{ row.pointName }}</div>
              <small v-if="row.cameraName || row.planName" class="muted">{{
                row.cameraName || row.planName
              }}</small>
            </template>
          </el-table-column>
          <el-table-column
            prop="patrolItem"
            label="巡查内容"
            min-width="140"
            show-overflow-tooltip
          />
          <el-table-column v-if="!compact" label="计划时间" width="120">
            <template #default="{ row }">{{ formatDateTime(row.planTime) }}</template>
          </el-table-column>
          <el-table-column label="所属班次" width="118">
            <template #default="{ row }">
              <span class="shift-capsule">{{ row.shiftName || '未匹配班次' }}</span>
              <small v-if="row.shiftDate" class="shift-date">{{ row.shiftDate }}</small>
            </template>
          </el-table-column>
          <el-table-column label="巡查责任人" width="100">
            <template #default="{ row }">{{ row.ownerName || (row.taskStatus === 'TODO' ? '待认领' : '-') }}</template>
          </el-table-column>
          <el-table-column label="优先级" width="82">
            <template #default="{ row }">
              <el-tag
                :type="priorityMeta[(row.priority as keyof typeof priorityMeta) || 'NORMAL'].type"
                effect="light"
                size="small"
                >{{ priorityMeta[(row.priority as keyof typeof priorityMeta) || 'NORMAL'].label }}</el-tag
              >
            </template>
          </el-table-column>
          <el-table-column label="状态" width="105">
            <template #default="{ row }">
              <el-tag :type="displayStatus(row).type" effect="light">
                {{ displayStatus(row).label }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="整改跟踪" min-width="142">
            <template #default="{ row }">
              <div>{{ row.rectificationAssigneeName || '—' }}</div>
              <small v-if="row.deadline" class="muted"
                >截至 {{ formatDateTime(row.deadline) }}</small
              >
              <small v-else-if="row.acceptedAt" class="muted"
                >验收 {{ formatDateTime(row.acceptedAt) }}</small
              >
            </template>
          </el-table-column>
          <el-table-column v-if="!compact" label="关联记录" width="140">
            <template #default="{ row }">{{ row.recordNo || '-' }}</template>
          </el-table-column>
          <el-table-column label="操作" width="210" fixed="right" align="center">
            <template #default="{ row }">
              <el-button
                v-if="
                  row.taskStatus === 'TODO' &&
                  row.planReviewStatus !== 'PENDING' &&
                  row.planReviewStatus !== 'RETURNED' &&
                  canAssign
                "
                link
                type="warning"
                size="small"
                :icon="User"
                @click="openAssign(row)"
                >分配</el-button
              >
              <el-button link type="primary" size="small" @click="openResult(row)">{{
                row.reviewable && canReview
                  ? '审批'
                  : row.executable && canReport
                    ? '执行巡查'
                    : '任务详情'
              }}</el-button>
              <el-button
                v-if="
                  row.recordId &&
                  row.taskStatus !== 'UNAVAILABLE' &&
                  authStore.hasPermission('emg:duty:record:list')
                "
                link
                type="primary"
                size="small"
                :icon="View"
                @click="viewRecord(row.recordId)"
                >查看记录</el-button
              >
              <el-button
                v-if="canDeleteTask(row)"
                link
                type="danger"
                size="small"
                @click="removeTask(row)"
                >删除</el-button
              >
              <span v-if="row.taskStatus === 'ACCEPTED' && !row.recordId" class="muted"
                >已验收</span
              >
            </template>
          </el-table-column>
        </el-table>
      </div>
      <template #footer>
        <AppPagination
          v-model:page="patrolPage"
          v-model:page-size="patrolPageSize"
          :total="visibleTasks.length"
        >
          共 {{ visibleTasks.length }} 个任务，异常处理在值守记录中办结
        </AppPagination>
      </template>
    </AppWorkspaceCard>
    </div>

    <el-dialog
      v-model="previewVisible"
      :title="previewCamera?.cameraName || '视频预览'"
      width="min(720px, 94vw)"
      destroy-on-close
    >
      <p v-if="previewCamera?.videoSource === 'DEMO'" class="muted">本地演练样片 · 非实时画面</p>
      <video
        v-if="previewCamera?.playbackPath"
        class="patrol-video"
        :src="previewCamera.playbackPath"
        controls
        playsinline
        preload="metadata"
      />
    </el-dialog>

    <el-dialog
      v-model="resultVisible"
      :title="detailTask?.executable && canReport ? '执行巡查' : '巡查任务详情'"
      width="min(1040px, 94vw)"
      align-center
      class="patrol-result-dialog"
      destroy-on-close
    >
      <template v-if="detailTask">
        <!-- 顶部单行摘要条：点位、状态、周期/内容与提交信息 -->
        <div class="result-summary">
          <strong>{{ detailTask.pointName }}</strong>
          <el-tag :type="displayStatus(detailTask).type" effect="light" size="small">{{
            displayStatus(detailTask).label
          }}</el-tag>
          <span v-if="detailTask.planName" class="summary-chip"
            >周期计划：{{ detailTask.planName }}</span
          >
          <span v-if="detailTask.patrolItem" class="summary-chip"
            >巡查内容：{{ detailTask.patrolItem }}</span
          >
          <span v-if="detailTask.executedAt" class="summary-submitter"
            >提交人 {{ detailTask.executorName || '—' }} ·
            {{ formatDateTime(detailTask.executedAt) }}</span
          >
        </div>

        <div class="result-grid">
          <!-- 左栏：监控画面与现场照片 -->
          <div class="result-col">
            <section class="result-card">
              <div class="card-head">
                <div class="card-head-left">
                  <strong>{{ detailTask.cameraCode ? detailTask.cameraName : '现场巡查' }}</strong>
                  <el-tag
                    v-if="detailTask.cameraCode && detailTask.videoSource === 'DEMO'"
                    type="info"
                    size="small"
                    >演练 · 非实时画面</el-tag
                  >
                </div>
                <div v-if="detailTask.cameraCode" class="quality-control">
                  <template v-if="detailTask.executable && canReport">
                    <span class="quality-label">视频画质<i class="required-mark">*</i></span>
                    <el-select
                      v-model="videoQuality"
                      size="small"
                      placeholder="选择画质"
                      class="quality-select"
                    >
                      <el-option
                        v-for="(label, value) in qualityLabels"
                        :key="value"
                        :label="label"
                        :value="value"
                      />
                    </el-select>
                  </template>
                  <el-tag v-else-if="detailTask.videoQuality" size="small" effect="plain"
                    >画质：{{ qualityLabels[detailTask.videoQuality] }}</el-tag
                  >
                </div>
              </div>
              <template v-if="detailTask.cameraCode">
                <video
                  v-if="detailTask.playbackPath"
                  class="patrol-video"
                  :src="detailTask.playbackPath"
                  controls
                  playsinline
                  preload="metadata"
                />
                <el-alert v-else title="当前没有可播放画面" type="warning" :closable="false" />
              </template>
              <p v-else class="muted">现场巡查任务，无关联监控画面。</p>
            </section>

            <section class="result-card">
              <div class="card-head">
                <div class="card-head-left">
                  <strong>现场照片</strong>
                  <span class="muted">{{ patrolAttachments.length }}/6</span>
                </div>
              </div>
              <div v-loading="attachmentLoading" class="photo-grid">
                <div
                  v-for="item in patrolAttachments"
                  :key="item.attachmentId"
                  class="photo-card"
                  :title="item.fileName"
                >
                  <div class="photo-name">{{ item.fileName }}</div>
                  <div class="photo-meta">{{ fileSizeText(item.fileSize) }}</div>
                  <el-button link type="primary" size="small" @click="saveAttachment(item)"
                    >下载</el-button
                  >
                </div>
                <el-upload
                  v-if="detailTask.executable && canReport && patrolAttachments.length < 6"
                  :show-file-list="false"
                  accept="image/jpeg,image/png,image/webp"
                  :http-request="uploadAttachment"
                >
                  <button type="button" class="photo-upload-card" :disabled="attachmentUploading">
                    <el-icon><Upload /></el-icon>
                    <span>{{ attachmentUploading ? '上传中…' : '上传照片' }}</span>
                  </button>
                </el-upload>
              </div>
              <p
                v-if="
                  !attachmentLoading &&
                  !patrolAttachments.length &&
                  !(detailTask.executable && canReport)
                "
                class="muted"
              >
                暂无现场照片
              </p>
            </section>
          </div>

          <!-- 右栏：检查判定与记录 -->
          <div class="result-col">
            <section v-if="detailTask.checklist.length" class="result-card">
              <div class="card-head">
                <div class="card-head-left">
                  <strong>检查标准</strong>
                  <span class="muted"
                    >{{ checkedItems.length }}/{{ detailTask.checklist.length }}</span
                  >
                </div>
                <div v-if="detailTask.executable && canReport" class="check-actions">
                  <el-button link type="primary" size="small" @click="checkAllItems"
                    >全选</el-button
                  >
                  <el-button link size="small" @click="checkedItems = []">清空</el-button>
                </div>
              </div>
              <el-checkbox-group
                v-if="detailTask.executable && canReport"
                v-model="checkedItems"
                class="checklist"
              >
                <el-checkbox
                  v-for="(item, index) in detailTask.checklist"
                  :key="index"
                  :value="index"
                  >{{ item }}</el-checkbox
                >
              </el-checkbox-group>
              <ol v-else class="checklist-static">
                <li v-for="item in detailTask.checklist" :key="item">{{ item }}</li>
              </ol>
            </section>

            <section
              v-if="detailTask.executable && canReport && (streamUnavailable || detailTask.cameraOffline)"
              class="manual-verify"
            >
              <el-checkbox v-model="manualVerified"
                >已通过监控大屏/现场人工核验，确认正常</el-checkbox
              >
              <p class="muted">当前点位离线或无可播放画面，勾选后可凭大屏/现场核验结果按正常办结。</p>
            </section>

            <section v-if="detailTask.executable && canReport" class="result-card">
              <div class="card-head"><strong>正常巡查备注（选填）</strong></div>
              <el-input
                v-model="executionNote"
                type="textarea"
                :rows="2"
                maxlength="1000"
                placeholder="可记录现场情况，发现问题请走异常上报"
              />
            </section>

            <section v-if="detailTask.planReviewStatus" class="result-card">
              <div class="card-head">
                <div class="card-head-left">
                  <strong>审批进度与记录</strong>
                  <span class="muted">{{ planStatus[detailTask.planReviewStatus] }}</span>
                </div>
              </div>
              <AppApprovalPanel
                biz-type="PATROL_PLAN"
                :biz-id="detailTask.taskId"
                :show-actions="!authStore.readOnly"
                @changed="onPatrolApprovalChanged"
              />
            </section>

            <section v-if="detailTask.executionNote" class="result-card">
              <div class="card-head"><strong>巡查备注</strong></div>
              <p class="execution-note">{{ detailTask.executionNote }}</p>
            </section>
          </div>
        </div>
      </template>
      <template #footer>
        <div class="result-footer">
          <span v-if="detailTask?.executable && canReport" class="footer-hint"
            >发现异常请点击「发现异常」自动生成值守记录</span
          >
          <div class="footer-actions">
            <el-button
              v-if="detailTask && canDeleteTask(detailTask)"
              type="danger"
              text
              :disabled="submitting"
              @click="removeTask(detailTask)"
              >删除任务</el-button
            >
            <el-button @click="resultVisible = false">关闭</el-button>
            <el-button
              v-if="detailTask?.planReviewStatus === 'RETURNED' && canCreate"
              type="primary"
              @click="openRevision(detailTask)"
              >修改并重提</el-button
            >
            <template v-if="detailTask?.executable && canReport">
              <el-button type="warning" plain :disabled="submitting" @click="reportFromResult"
                >发现异常</el-button
              >
              <el-button type="primary" :loading="submitting" @click="completeNormal"
                >确认正常</el-button
              >
            </template>
          </div>
        </div>
      </template>
    </el-dialog>

    <el-dialog v-model="reportVisible" title="上报巡查异常" width="560px" @closed="closeReport">
      <div v-if="activeTask" class="dialog-body">
        <div class="task-card">
          <div>
            <strong>{{ activeTask.pointName }}</strong>
            <span>{{ activeTask.patrolItem || '-' }}</span>
          </div>
          <small
            >{{ formatDateTime(activeTask.planTime) }} · 责任人
            {{ activeTask.ownerName || '待认领' }}</small
          >
        </div>
        <el-form label-position="top">
          <div v-if="activeTask.cameraCode" class="form-grid">
            <el-form-item label="视频画质" required>
              <el-select v-model="videoQuality" class="full-width" placeholder="选择画质">
                <el-option
                  v-for="(label, value) in qualityLabels"
                  :key="value"
                  :label="label"
                  :value="value"
                />
              </el-select>
            </el-form-item>
            <el-form-item label="视频异常类型" required>
              <el-select
                v-model="form.videoIssueType"
                class="full-width"
                placeholder="选择异常类型"
              >
                <el-option
                  v-for="(label, value) in issueLabels"
                  :key="value"
                  :label="label"
                  :value="value"
                />
              </el-select>
            </el-form-item>
          </div>
          <div class="form-grid">
            <el-form-item label="问题类别" required>
              <el-select v-model="form.issueType" class="full-width">
                <el-option label="机电维护" value="EQUIPMENT" />
                <el-option label="路段养护" value="ROAD" />
              </el-select>
            </el-form-item>
            <el-form-item label="整改时限" required>
              <el-date-picker
                v-model="form.deadline"
                type="datetime"
                value-format="YYYY-MM-DD HH:mm:ss"
                class="full-width"
                placeholder="选择整改时限"
              />
            </el-form-item>
          </div>
          <el-form-item label="发现的问题" required>
            <el-input
              v-model="form.issueDesc"
              type="textarea"
              :rows="4"
              maxlength="1000"
              show-word-limit
              placeholder="现场情况、异常位置和影响范围"
            />
          </el-form-item>
          <div class="form-grid">
            <el-form-item label="整改责任人" required>
              <el-select v-model="form.assigneeId" class="full-width" placeholder="选择责任人">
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
        <p class="auto-fill">记录人和所属班次由系统自动填写，上报后同步生成值守记录。</p>
      </div>
      <template #footer>
        <el-button @click="closeReport">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="saveReport">上报并同步</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="createVisible"
      :title="revisingTask ? '修改巡查任务' : '新建巡查任务'"
      width="560px"
      align-center
    >
      <el-form label-position="top">
        <el-alert
          v-if="revisingTask?.planReviewRemark"
          :title="`退回原因：${revisingTask.planReviewRemark}`"
          type="warning"
          :closable="false"
        />
        <el-form-item label="巡查方式">
          <el-radio-group v-model="createMode" @change="onPatrolModeChange">
            <el-radio-button value="FIELD">现场巡查</el-radio-button>
            <el-radio-button value="VIDEO">视频巡查</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="createMode === 'VIDEO'" label="摄像点位" required>
          <el-select
            v-model="createForm.cameraId"
            clearable
            filterable
            class="full-width"
            placeholder="选择本级摄像点位"
            @change="selectCamera"
          >
            <el-option
              v-for="camera in currentCameraOptions"
              :key="camera.cameraId"
              :value="camera.cameraId"
              :label="`${camera.cameraName} · ${cameraState(camera)}`"
            />
          </el-select>
        </el-form-item>
        <template v-else>
          <el-form-item label="点位来源">
            <el-radio-group v-model="pointSource" @change="onPointSourceChange">
              <el-radio-button value="STANDARD">标准点位</el-radio-button>
              <el-radio-button value="TEMP">临时地点</el-radio-button>
            </el-radio-group>
          </el-form-item>
          <el-form-item v-if="pointSource === 'STANDARD'" label="标准点位" required>
            <el-select
              v-model="createForm.pointId"
              clearable
              filterable
              class="full-width"
              placeholder="选择本级标准点位"
              @change="onStandardPointPicked"
            >
              <el-option
                v-if="
                  revisingTask?.pointId &&
                  !currentPointOptions.some((item) => item.pointId === revisingTask?.pointId)
                "
                :key="`revising-point-${revisingTask.pointId}`"
                :value="revisingTask.pointId"
                :label="`${revisingTask.pointName || '原标准点位'}（已停用）`"
                disabled
              />
              <el-option
                v-for="point in currentPointOptions"
                :key="point.pointId"
                :value="point.pointId"
                :label="`${point.pointName}${point.address ? ` · ${point.address}` : ''}`"
              />
            </el-select>
          </el-form-item>
        </template>
        <div class="form-grid">
          <el-form-item label="巡查点位" :required="pointSource === 'TEMP' || createMode === 'VIDEO'">
            <el-input
              v-model="createForm.pointName"
              :disabled="createMode === 'VIDEO' || pointSource === 'STANDARD'"
              maxlength="200"
              placeholder="如 省路网中心机房"
            />
          </el-form-item>
          <el-form-item label="责任人">
            <el-select
              v-model="createForm.ownerId"
              clearable
              class="full-width"
              placeholder="留空则由当班值班员认领执行"
            >
              <el-option
                v-for="user in users"
                :key="user.userId"
                :label="user.nickName"
                :value="user.userId"
              />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item label="优先级">
          <el-radio-group v-model="createForm.priority">
            <el-radio-button v-for="(item, code) in priorityMeta" :key="code" :value="code">{{
              item.label
            }}</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="revisingTask" label="重提说明（选填）">
          <el-input v-model="reviewRemark" type="textarea" maxlength="500" />
        </el-form-item>
        <el-form-item label="巡查内容">
          <el-input
            v-model="createForm.patrolItem"
            maxlength="300"
            placeholder="如 UPS、空调和消防设备"
          />
        </el-form-item>
        <el-form-item label="计划时间" required>
          <el-date-picker
            v-model="createForm.planTime"
            type="datetime"
            value-format="YYYY-MM-DD HH:mm:ss"
            class="full-width"
            placeholder="选择计划时间"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="saveCreate">提交审批</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="pointDialogVisible"
      :title="editingPointId ? '编辑标准点位' : '新增标准点位'"
      width="560px"
      align-center
    >
      <el-form label-position="top">
        <div class="form-grid">
          <el-form-item label="点位名称" required>
            <el-input v-model="pointForm.pointName" maxlength="200" placeholder="如 东门卡口" />
          </el-form-item>
          <el-form-item label="点位类型">
            <el-select v-model="pointForm.pointType" class="full-width">
              <el-option label="现场点位" value="FIELD" />
              <el-option label="设施仓库" value="FACILITY" />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item label="挂载仓库（选填）">
          <el-select v-model="pointForm.warehouseId" clearable filterable class="full-width" placeholder="选择本级启用仓库">
            <el-option
              v-for="item in currentWarehouseOptions"
              :key="item.warehouseId"
              :label="item.warehouseName"
              :value="item.warehouseId"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="地址或桩号">
          <el-input v-model="pointForm.address" maxlength="200" placeholder="如 K245+300" />
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="经度">
            <el-input-number
              v-model="pointForm.longitude"
              :precision="6"
              :min="-180"
              :max="180"
              controls-position="right"
              class="full-width"
            />
          </el-form-item>
          <el-form-item label="纬度">
            <el-input-number
              v-model="pointForm.latitude"
              :precision="6"
              :min="-90"
              :max="90"
              controls-position="right"
              class="full-width"
            />
          </el-form-item>
        </div>
        <div class="coord-actions">
          <el-button size="small" :icon="MapLocation" @click="pointCoordPickerVisible = true"
            >地图选点</el-button
          >
          <el-button size="small" @click="clearPointCoordinate">清空坐标</el-button>
        </div>
        <div class="form-grid">
          <el-form-item label="状态">
            <el-select v-model="pointForm.status" class="full-width">
              <el-option label="启用" :value="1" />
              <el-option label="停用" :value="0" />
            </el-select>
          </el-form-item>
          <el-form-item label="备注">
            <el-input v-model="pointForm.remark" maxlength="300" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button @click="pointDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="pointSubmitting" @click="savePoint">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="cameraDialogVisible"
      :title="editingCameraId ? '编辑视频点位' : '新增视频点位'"
      width="560px"
      align-center
    >
      <el-form label-position="top">
        <div class="form-grid">
          <el-form-item label="点位编号" required>
            <el-input v-model="cameraForm.cameraCode" maxlength="64" placeholder="机构内唯一编号" />
          </el-form-item>
          <el-form-item label="摄像机名称" required>
            <el-input v-model="cameraForm.cameraName" maxlength="120" />
          </el-form-item>
        </div>
        <el-form-item label="点位名称" required>
          <el-input v-model="cameraForm.pointName" maxlength="200" />
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="视频来源">
            <el-select v-model="cameraForm.videoSource" class="full-width">
              <el-option label="演练样片" value="DEMO" />
              <el-option label="外部接入" value="EXTERNAL" />
            </el-select>
          </el-form-item>
          <el-form-item label="连接状态">
            <el-select v-model="cameraForm.connectionStatus" class="full-width">
              <el-option label="已连接" value="ONLINE" />
              <el-option label="离线" value="OFFLINE" />
              <el-option label="状态未同步" value="UNKNOWN" />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item label="播放地址">
          <el-input v-model="cameraForm.playbackPath" maxlength="500" placeholder="浏览器可播放地址或站内资源路径" />
        </el-form-item>
        <el-form-item label="挂载仓库（选填）">
          <el-select v-model="cameraForm.warehouseId" clearable filterable class="full-width" placeholder="选择本级启用仓库">
            <el-option
              v-for="item in currentWarehouseOptions"
              :key="item.warehouseId"
              :label="item.warehouseName"
              :value="item.warehouseId"
            />
          </el-select>
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="经度">
            <el-input-number
              v-model="cameraForm.longitude"
              :precision="6"
              :min="-180"
              :max="180"
              controls-position="right"
              class="full-width"
            />
          </el-form-item>
          <el-form-item label="纬度">
            <el-input-number
              v-model="cameraForm.latitude"
              :precision="6"
              :min="-90"
              :max="90"
              controls-position="right"
              class="full-width"
            />
          </el-form-item>
        </div>
        <div class="coord-actions">
          <el-button size="small" :icon="MapLocation" @click="cameraCoordPickerVisible = true"
            >地图选点</el-button
          >
          <el-button size="small" @click="clearCameraCoordinate">清空坐标</el-button>
        </div>
      </el-form>
      <template #footer>
        <el-button @click="cameraDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="cameraSubmitting" @click="saveCamera">保存</el-button>
      </template>
    </el-dialog>

    <WarehouseCoordPicker
      v-model="pointCoordPickerVisible"
      title="巡查点位选点"
      :lng="pointForm.longitude"
      :lat="pointForm.latitude"
      :subject-name="pointForm.pointName"
      @confirm="onPointCoordPicked"
    />
    <WarehouseCoordPicker
      v-model="cameraCoordPickerVisible"
      title="视频点位选点"
      :lng="cameraForm.longitude"
      :lat="cameraForm.latitude"
      :subject-name="cameraForm.pointName"
      @confirm="onCameraCoordPicked"
    />

    <el-dialog v-model="assignVisible" title="分配巡查任务" width="480px">
      <div v-if="activeTask">
        <div class="task-card">
          <div>
            <strong>{{ activeTask.pointName }}</strong>
            <span>{{ activeTask.patrolItem || '-' }}</span>
          </div>
          <small>{{ formatDateTime(activeTask.planTime) }}</small>
        </div>
        <el-form label-position="top">
          <el-form-item label="责任人" required>
            <el-select v-model="assignForm.ownerId" class="full-width" placeholder="选择责任人">
              <el-option
                v-for="user in users"
                :key="user.userId"
                :label="user.nickName"
                :value="user.userId"
              />
            </el-select>
          </el-form-item>
        </el-form>
      </div>
      <template #footer>
        <el-button @click="assignVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="saveAssign">确定分配</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="batchAssignVisible" title="批量分配巡查任务" width="480px">
      <p class="muted">已选 {{ assignableSelected.length }} 个可分配任务；仅待巡查且免审/已审批通过的任务会被分配。</p>
      <el-select v-model="batchOwnerId" class="full-width" filterable placeholder="选择责任人">
        <el-option v-for="user in users" :key="user.userId" :label="user.nickName" :value="user.userId" />
      </el-select>
      <template #footer>
        <el-button @click="batchAssignVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitBatchAssign">确定分配</el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="statsVisible" title="巡查统计" size="var(--drawer-md)">
      <div v-loading="statsLoading" class="stats-panel">
        <template v-if="stats">
          <div class="stats-grid">
            <div><span>任务总数</span><strong>{{ stats.total }}</strong></div>
            <div><span>待执行</span><strong class="warning">{{ stats.todo }}</strong></div>
            <div><span>整改中</span><strong>{{ stats.rectifying }}</strong></div>
            <div><span>待复核</span><strong>{{ stats.pendingReview }}</strong></div>
            <div><span>已验收</span><strong>{{ stats.accepted }}</strong></div>
            <div><span>巡查正常</span><strong>{{ stats.normal }}</strong></div>
            <div><span>已逾期</span><strong class="danger">{{ stats.overdue }}</strong></div>
            <div><span>高优先级</span><strong>{{ stats.highPriority }}</strong></div>
            <div><span>完成率</span><strong>{{ stats.completionRate == null ? '—' : stats.completionRate + '%' }}</strong></div>
            <div><span>问题占比</span><strong>{{ stats.issueRate == null ? '—' : stats.issueRate + '%' }}</strong></div>
            <div><span>整改均耗时</span><strong>{{ stats.avgRectifyHours == null ? '—' : stats.avgRectifyHours + ' 小时' }}</strong></div>
          </div>
          <h4>近六个月趋势</h4>
          <el-table :data="stats.monthly" size="small" row-key="month">
            <el-table-column prop="month" label="月份" width="120" />
            <el-table-column prop="total" label="任务数" width="100" />
            <el-table-column prop="accepted" label="已完成" width="100" />
            <el-table-column label="完成率">
              <template #default="{ row }">{{
                row.total > 0 ? ((row.accepted * 100) / row.total).toFixed(1) + '%' : '—'
              }}</template>
            </el-table-column>
          </el-table>
          <el-empty v-if="!stats.total" description="暂无可统计的巡查任务" :image-size="56" />
        </template>
        <el-empty v-else-if="!statsLoading" description="统计加载失败，请刷新" :image-size="56" />
      </div>
    </el-drawer>
  </section>
</template>

<style scoped>
.coord-actions {
  display: flex;
  gap: 8px;
  margin: -6px 0 14px;
}
.stats-panel { display: grid; gap: 16px; }
.stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; }
.stats-grid > div { display: flex; flex-direction: column; gap: 6px; padding: 12px; background: #f6f9fa; border-radius: 8px; }
.stats-grid span { color: #82909a; font-size: 12px; }
.stats-grid strong { font-size: 20px; color: #263b4a; }
.stats-grid .warning { color: #d39a35; }
.stats-grid .danger { color: #c45656; }
.checklist {
  display: grid;
  row-gap: 6px;
}
.checklist :deep(.el-checkbox) {
  height: auto;
  min-height: 26px;
  white-space: normal;
  margin-right: 0;
}
.checklist-static {
  display: grid;
  row-gap: 4px;
  margin: 0;
  padding-left: 18px;
  color: var(--ink-2);
  font-size: 13px;
}
.patrol-tabs {
  flex: 0 0 auto;
}
.camera-card {
  overflow: auto;
}
.card-head {
  gap: 16px;
}
/* 执行巡查 / 详情弹窗：摘要条 + 左右双栏工作台 */
.result-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin-bottom: 16px;
  padding: 10px 14px;
  border-radius: 8px;
  background: #f2f6fa;
}
.result-summary strong {
  color: var(--ink);
  font-size: 14px;
}
.summary-chip {
  color: var(--ink-3);
  font-size: 12px;
}
.summary-submitter {
  margin-left: auto;
  color: var(--ink-4);
  font-size: 12px;
}
.result-grid {
  display: grid;
  grid-template-columns: 1.15fr 1fr;
  gap: 20px;
  align-items: start;
}
.result-col {
  display: grid;
  min-width: 0;
  gap: 14px;
}
.result-card {
  padding: 12px 14px;
  border: 1px solid var(--line-2);
  border-radius: 10px;
  background: #fff;
}
.result-card .card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
  padding: 0;
  border: 0;
}
.card-head-left {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 8px;
}
.quality-control {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
}
.quality-label {
  color: var(--ink-3);
  font-size: 12px;
  white-space: nowrap;
}
.required-mark {
  color: #c45656;
  font-style: normal;
}
.quality-select {
  width: 132px;
}
.photo-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.photo-card {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
  padding: 8px;
  border: 1px solid var(--line-2);
  border-radius: 8px;
  background: #fafbfd;
}
.photo-name {
  overflow: hidden;
  color: var(--ink-2);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.photo-meta {
  color: var(--ink-4);
  font-size: 11px;
}
.photo-upload-card {
  display: flex;
  width: 100%;
  min-height: 58px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border: 1px dashed #b8c4d0;
  border-radius: 8px;
  background: transparent;
  color: var(--ink-3);
  font-size: 12px;
  cursor: pointer;
}
.photo-upload-card:hover {
  border-color: var(--primary);
  color: var(--primary);
}
.manual-verify {
  display: grid;
  gap: 4px;
  padding: 10px 14px;
  border: 1px solid #f0dfae;
  border-radius: 10px;
  background: #fdf8e8;
}
.manual-verify p {
  margin: 0;
}
.review-scroll {
  max-height: 180px;
  margin-bottom: 8px;
  overflow-y: auto;
}
.execution-note {
  margin: 0;
  color: var(--ink-2);
  font-size: 13px;
  white-space: pre-wrap;
}
.result-footer {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 12px;
}
.footer-hint {
  color: var(--ink-4);
  font-size: 12px;
}
.footer-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}
.patrol-video {
  display: block;
  width: 100%;
  max-height: 240px;
  background: #0f172a;
  border-radius: 8px;
  object-fit: contain;
}
.review-note {
  white-space: pre-wrap;
  color: var(--ink-3);
  margin-top: 4px;
}
.patrol-page {
  gap: var(--space-3);
}

.patrol-page .app-page__body {
  gap: var(--space-3);
}

.date-filter {
  width: 150px;
}

.shift-capsule {
  display: inline-flex;
  align-items: center;
  padding: 1px 8px;
  border-radius: 999px;
  background: var(--brand-soft, #eef6ff);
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

/* 单行 44px 紧凑指标条 */
.summary-strip {
  display: flex;
  flex: 0 0 auto;
  height: 44px;
  align-items: center;
  gap: 0;
  padding: 0 12px;
  overflow-x: auto;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow);
}

.summary-item {
  display: inline-flex;
  height: 26px;
  flex: 0 0 auto;
  align-items: baseline;
  gap: 6px;
  padding: 0 12px;
  border-left: 1px solid var(--line-2);
  white-space: nowrap;
}

.summary-item span {
  color: var(--ink-3);
  font-size: 12px;
}

.summary-item strong {
  color: var(--ink);
  font-family: var(--num-font);
  font-size: 17px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.summary-item strong.warning {
  color: var(--warning);
}

.summary-note {
  margin-left: auto;
  color: var(--ink-4);
  font-size: 12px;
}

.card-head {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  padding: 12px 16px;
  border-bottom: 1px solid var(--line-2);
}

.card-title {
  color: var(--ink);
  font-size: 15px;
  font-weight: 600;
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

.muted {
  color: #9aa6ae;
  font-size: 13px;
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

.task-card {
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

.task-card div {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.task-card span,
.task-card small {
  color: var(--ink-4);
  font-size: 12px;
}

.form-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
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
  .patrol-page {
    height: auto;
    min-height: 100%;
  }

  .page-header,
  .summary-strip {
    flex-direction: column;
    align-items: flex-start;
  }

  .summary-strip {
    gap: 10px;
  }

  .summary-note {
    margin-left: 0;
  }

  .form-grid {
    grid-template-columns: 1fr;
  }

  .result-grid {
    grid-template-columns: 1fr;
  }

  .summary-submitter {
    margin-left: 0;
  }
}
</style>
