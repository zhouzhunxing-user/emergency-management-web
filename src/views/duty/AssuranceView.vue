<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox, type UploadRequestOptions } from 'element-plus'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import AppApprovalPanel from '@/components/common/AppApprovalPanel.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import { formatDateTime } from '@/utils/format'
import { ArrowDown, Download, Plus, Refresh, Search, Upload, User } from '@element-plus/icons-vue'
import {
  actDutyAssurance,
  assignDutyAssurance,
  createDutyAssurance,
  deleteDutyAssurance,
  downloadDutyAssuranceAttachment,
  getDutyAssurance,
  getDutyAssuranceCandidates,
  getDutyAssuranceSummary,
  pageDutyAssurance,
  updateDutyAssurance,
  uploadDutyAssuranceAttachment,
} from '@/api/dutyAssurance'
import { useAuthStore } from '@/stores/auth'
import type { UserOption } from '@/types/system'
import type {
  DutyAssuranceDetail,
  DutyAssurancePriority,
  DutyAssuranceStatus,
  DutyAssuranceTask,
} from '@/types/dutyAssurance'
import { downloadBlob } from '@/utils/download'

const auth = useAuthStore()
const route = useRoute()
const approvalPanelRef = ref<InstanceType<typeof AppApprovalPanel>>()
const loading = ref(false)
const rows = ref<DutyAssuranceTask[]>([])
const total = ref(0)
const page = ref(1)
const size = ref(20)
const query = reactive({
  status: '' as '' | DutyAssuranceStatus,
  keyword: '',
  mine: false,
  todo: false,
})
const keywordInput = ref('')
const users = ref<UserOption[]>([])
const detailVisible = ref(false)
const detail = ref<DutyAssuranceDetail>()
const detailLoading = ref(false)
const createVisible = ref(false)
const editingTaskId = ref<number>()
const submitting = ref(false)
const assignVisible = ref(false)
const assignTargets = ref<DutyAssuranceTask[]>([])
const assignOwnerId = ref<number>()
const actionVisible = ref(false)
const actionType = ref('')
const actionTask = ref<DutyAssuranceTask>()
const actionRemark = ref('')
const actionProgress = ref(0)
/** 「办结并直接提交验收」开关：进度拉到 100% 时自动勾选 */
const actionResolve = ref(false)
/** 统一验收弹窗内的结果选择：通过 / 退回整改 */
const acceptMode = ref<'PASS' | 'RETURN'>('PASS')
const selectedRows = ref<DutyAssuranceTask[]>([])
const tableRef = ref<{ clearSelection: () => void }>()

const createForm = reactive({
  category: '重要活动保障',
  title: '',
  description: '',
  priority: 'NORMAL' as DutyAssurancePriority,
  ownerId: undefined as number | undefined,
  startAt: '',
  dueAt: '',
})

const statusLabels: Record<DutyAssuranceStatus, string> = {
  ASSIGNED: '待办理',
  IN_PROGRESS: '办理中',
  PENDING_ACCEPT: '待验收',
  RETURNED: '已退回',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
}
const statusTypes: Record<DutyAssuranceStatus, 'info' | 'warning' | 'success' | 'danger'> = {
  ASSIGNED: 'info',
  IN_PROGRESS: 'warning',
  PENDING_ACCEPT: 'warning',
  RETURNED: 'danger',
  COMPLETED: 'success',
  CANCELLED: 'info',
}
const priorityLabels: Record<DutyAssurancePriority, string> = {
  LOW: '低',
  NORMAL: '普通',
  HIGH: '高',
  URGENT: '紧急',
}
const priorityTypes: Record<DutyAssurancePriority, 'info' | 'success' | 'warning' | 'danger'> = {
  LOW: 'info',
  NORMAL: 'success',
  HIGH: 'warning',
  URGENT: 'danger',
}
const actionLabels: Record<string, string> = {
  CREATE: '创建任务',
  ASSIGN: '分配任务',
  EDIT: '编辑任务',
  START: '开始办理',
  PROGRESS: '更新进度',
  RESOLVE: '提交验收',
  ACCEPT: '验收通过',
  RETURN: '验收退回',
  CANCEL: '取消任务',
}
const categories = ['重要活动保障', '恶劣天气保障', '节假日保障', '专项检查', '其他']

const canCreate = computed(() => !auth.readOnly && auth.hasPermission('emg:duty:assurance:create'))
const canAssign = computed(() => !auth.readOnly && auth.hasPermission('emg:duty:assurance:assign'))
const canWork = computed(() => !auth.readOnly && auth.hasPermission('emg:duty:assurance:work'))
const canAccept = computed(() => !auth.readOnly && auth.hasPermission('emg:duty:assurance:accept'))
const canDelete = computed(() => !auth.readOnly && auth.hasPermission('emg:duty:assurance:delete'))
const canExport = computed(() => auth.hasPermission('emg:duty:assurance:export'))
const myId = computed(() => auth.userInfo?.user.userId)
const summary = ref({ todo: 0, accept: 0, completed: 0 })
const activeView = computed<'all' | 'todo' | 'accept' | 'completed'>(() => {
  if (query.todo) return 'todo'
  if (query.status === 'PENDING_ACCEPT') return 'accept'
  if (query.status === 'COMPLETED') return 'completed'
  return 'all'
})
const conflictStatuses: DutyAssuranceStatus[] = ['COMPLETED', 'CANCELLED', 'PENDING_ACCEPT']

watch(actionProgress, (value) => {
  if (value < 100) actionResolve.value = false
  else actionResolve.value = true
})
watch(actionResolve, (value) => {
  if (value) actionProgress.value = 100
})

function openDetailById(taskId: number) {
  detailVisible.value = true
  detailLoading.value = true
  void getDutyAssurance(taskId)
    .then((res) => {
      detail.value = res
    })
    .catch(() => {
      detail.value = undefined
      detailVisible.value = false
    })
    .finally(() => {
      detailLoading.value = false
    })
}

watch(
  () => route.query.taskId,
  (value) => {
    const id = Number(value)
    if (Number.isSafeInteger(id) && id > 0) openDetailById(id)
  },
)

onMounted(() => {
  const scope = String(route.query.scope || '')
  if (scope === 'todo') query.todo = true
  if (scope === 'accept') query.status = 'PENDING_ACCEPT'
  void load()
  void loadUsers()
  const taskId = Number(route.query.taskId)
  if (Number.isSafeInteger(taskId) && taskId > 0) {
    openDetailById(taskId)
  }
})

watch(
  () => auth.scopeVersion,
  () => {
    detailVisible.value = false
    detail.value = undefined
    page.value = 1
    void load()
    void loadUsers()
  },
)

async function load() {
  loading.value = true
  try {
    const [result, stats] = await Promise.all([
      pageDutyAssurance({
        status: query.status || undefined,
        keyword: query.keyword || undefined,
        mine: query.mine,
        todo: query.todo,
        page: page.value,
        size: size.value,
      }),
      getDutyAssuranceSummary({
        keyword: query.keyword || undefined,
        mine: query.mine,
      }).catch(() => ({ todo: 0, accept: 0, completed: 0 })),
    ])
    rows.value = result.records
    total.value = result.total
    summary.value = stats
  } catch {
    rows.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

async function loadUsers() {
  if (!canAssign.value && !canCreate.value) return
  try {
    users.value = await getDutyAssuranceCandidates()
  } catch {
    users.value = []
  }
}

function search() {
  query.keyword = keywordInput.value.trim()
  page.value = 1
  void load()
}

function resetFilters() {
  keywordInput.value = ''
  query.status = ''
  query.mine = false
  query.todo = false
  search()
}

/** 页头分段页签快捷切换：全部任务 / 我的待办 / 待验收 / 已完成 */
function switchView(view: 'all' | 'todo' | 'accept' | 'completed') {
  if (view === 'all') {
    query.todo = false
    query.status = ''
  } else if (view === 'todo') {
    query.status = ''
    query.todo = true
  } else if (view === 'accept') {
    query.todo = false
    query.status = 'PENDING_ACCEPT'
  } else {
    query.todo = false
    query.status = 'COMPLETED'
  }
  page.value = 1
  void load()
}

/** 状态与「只看待我办理」互斥：选择终态/待验收时自动取消 todo */
function onStatusChange() {
  if (conflictStatuses.includes(query.status as DutyAssuranceStatus)) {
    query.todo = false
  }
  page.value = 1
  void load()
}

/** 勾选「只看待我办理」时清空与之冲突的状态筛选 */
function onTodoChange() {
  if (query.todo && conflictStatuses.includes(query.status as DutyAssuranceStatus)) {
    query.status = ''
  }
  page.value = 1
  void load()
}

function onMineChange() {
  page.value = 1
  void load()
}

function resetCreate() {
  editingTaskId.value = undefined
  Object.assign(createForm, {
    category: '重要活动保障',
    title: '',
    description: '',
    priority: 'NORMAL',
    ownerId: undefined,
    startAt: '',
    dueAt: '',
  })
  createVisible.value = true
}

function openEdit(task: DutyAssuranceTask) {
  editingTaskId.value = task.taskId
  Object.assign(createForm, {
    category: task.category,
    title: task.title,
    description: task.description || '',
    priority: task.priority,
    ownerId: task.ownerId ?? undefined,
    startAt: task.startAt || '',
    dueAt: task.dueAt,
  })
  createVisible.value = true
}

async function submitCreate() {
  if (!createForm.title.trim() || !createForm.dueAt || (!editingTaskId.value && !createForm.ownerId)) {
    ElMessage.warning(
      editingTaskId.value ? '请填写任务标题和完成时限' : '请填写任务标题、承办人和完成时限',
    )
    return
  }
  if (
    createForm.startAt &&
    createForm.dueAt &&
    new Date(createForm.startAt).getTime() > new Date(createForm.dueAt).getTime()
  ) {
    ElMessage.warning('计划开始时间不能晚于完成时限')
    return
  }
  submitting.value = true
  const editingId = editingTaskId.value
  try {
    if (editingId) {
      await updateDutyAssurance(editingId, {
        category: createForm.category,
        title: createForm.title.trim(),
        description: createForm.description.trim() || undefined,
        priority: createForm.priority,
        startAt: createForm.startAt || undefined,
        dueAt: createForm.dueAt,
      })
      ElMessage.success('保障任务已更新')
    } else {
      await createDutyAssurance({
        category: createForm.category,
        title: createForm.title.trim(),
        description: createForm.description.trim() || undefined,
        priority: createForm.priority,
        ownerId: createForm.ownerId as number,
        startAt: createForm.startAt || undefined,
        dueAt: createForm.dueAt,
      })
      ElMessage.success('保障任务已创建并分配')
    }
    createVisible.value = false
    editingTaskId.value = undefined
    if (detailVisible.value && detail.value?.task.taskId === editingId) await refreshDetail()
    else await load()
  } catch {
    /* 统一提示 */
  } finally {
    submitting.value = false
  }
}

async function openDetail(row: DutyAssuranceTask) {
  detailVisible.value = true
  detailLoading.value = true
  try {
    detail.value = await getDutyAssurance(row.taskId)
  } catch {
    detail.value = undefined
  } finally {
    detailLoading.value = false
  }
}

async function refreshDetail() {
  if (!detail.value) return
  detail.value = await getDutyAssurance(detail.value.task.taskId)
  await approvalPanelRef.value?.refresh()
  await load()
}

function isOwner(task: DutyAssuranceTask) {
  return task.ownerId === myId.value
}

function canStart(task: DutyAssuranceTask) {
  return canWork.value && isOwner(task) && task.status === 'ASSIGNED'
}

/** 办理中或已退回的承办人可更新进度 / 提交验收 */
function canProgressOrResolve(task: DutyAssuranceTask) {
  return canWork.value && isOwner(task) && ['IN_PROGRESS', 'RETURNED'].includes(task.status)
}

/** 存量数据进度已到 100% 时不再展示「更新进度」，引导直接提交验收 */
function canUpdateProgress(task: DutyAssuranceTask) {
  return canProgressOrResolve(task) && task.progress < 100
}

function canSubmitResolve(task: DutyAssuranceTask) {
  return canProgressOrResolve(task)
}

function canAcceptTask(task: DutyAssuranceTask) {
  return canAccept.value && task.status === 'PENDING_ACCEPT'
}

function canReassign(task: DutyAssuranceTask) {
  return canAssign.value && ['ASSIGNED', 'IN_PROGRESS', 'RETURNED'].includes(task.status)
}

function canEdit(task: DutyAssuranceTask) {
  return (canCreate.value || canAssign.value) && ['ASSIGNED', 'RETURNED'].includes(task.status)
}

function canCancel(task: DutyAssuranceTask) {
  return canAssign.value && ['IN_PROGRESS', 'RETURNED', 'PENDING_ACCEPT'].includes(task.status)
}

function canDeleteTask(task: DutyAssuranceTask) {
  return canDelete.value && ['ASSIGNED', 'CANCELLED'].includes(task.status)
}

/** 行内「更多」菜单是否还有可执行项 */
function hasRowMoreActions(task: DutyAssuranceTask) {
  if (['COMPLETED', 'CANCELLED'].includes(task.status)) return false
  if (task.status === 'ASSIGNED') {
    return canEdit(task) || canReassign(task) || canCancel(task) || canDeleteTask(task)
  }
  if (['IN_PROGRESS', 'RETURNED'].includes(task.status)) {
    return (
      canReassign(task) ||
      (task.status === 'RETURNED' && canEdit(task)) ||
      canCancel(task) ||
      (canSubmitResolve(task) && canUpdateProgress(task))
    )
  }
  if (task.status === 'PENDING_ACCEPT') return canCancel(task)
  return false
}

function handleMoreCommand(command: string, task: DutyAssuranceTask) {
  if (command === 'assign') openAssign(task)
  else if (command === 'edit') openEdit(task)
  else if (command === 'resolve') openAction('RESOLVE', task)
  else if (command === 'cancel') void cancelTask(task)
  else if (command === 'delete') void deleteTask(task)
}

/** 「开始办理」一键直达：不再弹说明输入框 */
async function startTask(task: DutyAssuranceTask) {
  if (submitting.value) return
  submitting.value = true
  try {
    await actDutyAssurance(task.taskId, { action: 'START' })
    ElMessage.success('任务已开始办理')
    if (detailVisible.value && detail.value?.task.taskId === task.taskId) await refreshDetail()
    else await load()
  } catch {
    /* 统一提示 */
  } finally {
    submitting.value = false
  }
}

function openAction(type: string, task?: DutyAssuranceTask, mode: 'PASS' | 'RETURN' = 'PASS') {
  actionType.value = type
  actionTask.value = task ?? detail.value?.task
  actionRemark.value = ''
  actionProgress.value = Math.min(actionTask.value?.progress ?? 0, 99)
  actionResolve.value = false
  acceptMode.value = mode
  actionVisible.value = true
}

function handleSelection(selection: DutyAssuranceTask[]) {
  selectedRows.value = selection
}

/** 统一办理弹窗最终提交的动作：验收弹窗映射通过/退回，进度联动办结提交验收 */
const effectiveAction = computed(() => {
  if (actionType.value === 'ACCEPT') return acceptMode.value === 'RETURN' ? 'RETURN' : 'ACCEPT'
  if (actionType.value === 'PROGRESS' && actionResolve.value) return 'RESOLVE'
  return actionType.value
})
const actionDialogTitle = computed(() => {
  if (effectiveAction.value === 'RETURN') return '退回整改'
  return actionLabels[effectiveAction.value] || '办理'
})
const actionRemarkLabel = computed(() => {
  if (effectiveAction.value === 'RETURN') return '退回原因'
  if (effectiveAction.value === 'ACCEPT') return '验收意见（选填）'
  if (effectiveAction.value === 'RESOLVE') return '完成说明（选填）'
  return '进展说明'
})
const actionRemarkRequired = computed(() =>
  ['PROGRESS', 'RETURN'].includes(effectiveAction.value),
)

async function submitAction() {
  const task = actionTask.value ?? detail.value?.task
  if (!task) return
  const action = effectiveAction.value
  if (['PROGRESS', 'RETURN'].includes(action) && !actionRemark.value.trim()) {
    ElMessage.warning(action === 'PROGRESS' ? '请填写进展说明' : '请填写退回原因')
    return
  }
  submitting.value = true
  try {
    const result = await actDutyAssurance(task.taskId, {
      action,
      progress: action === 'PROGRESS' ? Math.min(actionProgress.value, 99) : undefined,
      remark: actionRemark.value.trim() || undefined,
    })
    actionVisible.value = false
    if (action === 'RESOLVE' && result?.task?.status === 'COMPLETED') {
      ElMessage.success('任务已提交并免审验收完成')
    } else if (action === 'ACCEPT' && result?.task?.status === 'PENDING_ACCEPT') {
      ElMessage.success('当前验收节点已通过，已流转至下一审批节点')
    } else {
      ElMessage.success(actionLabels[action] || '操作成功')
    }
    if (detailVisible.value && detail.value?.task.taskId === task.taskId) {
      detail.value = result
      await approvalPanelRef.value?.refresh()
    }
    await load()
  } catch {
    /* 统一提示 */
  } finally {
    submitting.value = false
  }
}

function openAssign(task?: DutyAssuranceTask) {
  assignTargets.value = task ? [task] : [...selectedRows.value]
  if (!assignTargets.value.length) {
    ElMessage.warning('请先勾选要分配的任务')
    return
  }
  assignOwnerId.value = assignTargets.value.length === 1 ? (assignTargets.value[0].ownerId ?? undefined) : undefined
  assignVisible.value = true
}

async function submitAssign() {
  if (!assignOwnerId.value) {
    ElMessage.warning('请选择承办人')
    return
  }
  submitting.value = true
  let count = 0
  try {
    for (const task of assignTargets.value) {
      await assignDutyAssurance(task.taskId, assignOwnerId.value)
      count++
    }
    assignVisible.value = false
    ElMessage.success(`已分配 ${count} 项任务`)
  } catch {
    /* 统一提示，已成功的任务在 finally 中刷新 */
  } finally {
    submitting.value = false
    if (count > 0) {
      tableRef.value?.clearSelection()
      selectedRows.value = []
      if (detail.value) await refreshDetail()
      else await load()
    }
  }
}

async function cancelTask(task: DutyAssuranceTask) {
  if (submitting.value) return
  let reason: string
  try {
    const result = await ElMessageBox.prompt('请输入取消原因', '取消任务', {
      confirmButtonText: '确认取消',
      cancelButtonText: '取消',
      inputType: 'textarea',
      inputPlaceholder: '请填写取消原因',
      inputValidator: (value: string) => Boolean(value && value.trim()),
      inputErrorMessage: '请填写取消原因',
      type: 'warning',
    })
    reason = result.value.trim()
  } catch {
    return
  }
  if (!reason) return
  submitting.value = true
  try {
    const result = await actDutyAssurance(task.taskId, { action: 'CANCEL', remark: reason })
    if (detailVisible.value && detail.value?.task.taskId === task.taskId) detail.value = result
    ElMessage.success('任务已取消')
    await load()
  } catch {
    /* 统一提示 */
  } finally {
    submitting.value = false
  }
}

async function deleteTask(task: DutyAssuranceTask) {
  if (submitting.value) return
  try {
    await ElMessageBox.confirm(
      `确认删除保障任务「${task.title}」？删除后将无法恢复。`,
      '删除确认',
      { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  submitting.value = true
  try {
    await deleteDutyAssurance(task.taskId)
    if (detailVisible.value && detail.value?.task.taskId === task.taskId) {
      detailVisible.value = false
      detail.value = undefined
    }
    if (rows.value.length === 1 && page.value > 1) {
      page.value -= 1
    }
    ElMessage.success('保障任务已删除')
    await load()
  } catch {
    /* 统一提示 */
  } finally {
    submitting.value = false
  }
}

async function uploadFile(options: UploadRequestOptions) {
  if (!detail.value) return
  try {
    await uploadDutyAssuranceAttachment(detail.value.task.taskId, options.file as globalThis.File)
    ElMessage.success('附件已上传')
    await refreshDetail()
  } catch {
    /* 统一提示 */
  }
}

async function downloadAttachment(id: number, name: string) {
  const blob = await downloadDutyAssuranceAttachment(id)
  downloadBlob(blob, name)
}

function exportRows() {
  const header = ['任务编号', '类别', '标题', '优先级', '承办人', '截止时间', '进度', '状态', '创建时间']
  const lines = rows.value.map((row) => [
    row.taskNo,
    row.category,
    row.title,
    priorityLabels[row.priority],
    row.ownerName || '',
    row.dueAt?.replace('T', ' ').slice(0, 16) || '',
    `${row.progress}%`,
    statusLabels[row.status],
    row.createTime,
  ])
  const csv = [header, ...lines]
    .map((line) => line.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
    .join('\r\n')
  const blob = new globalThis.Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' })
  downloadBlob(blob, `保障任务-${new Date().toISOString().slice(0, 10)}.csv`)
}

function overdue(row: DutyAssuranceTask) {
  return !['COMPLETED', 'CANCELLED'].includes(row.status) && new Date(row.dueAt).getTime() < Date.now()
}

function formatTime(value?: string | null) {
  return formatDateTime(value)
}

function formatFileSize(size: number) {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

function canUploadAttachment(task: DutyAssuranceTask) {
  return (
    !['COMPLETED', 'CANCELLED'].includes(task.status) &&
    (canCreate.value || canAssign.value || (canWork.value && isOwner(task)))
  )
}
</script>

<template>
  <section class="assurance-page app-page--fixed">
    <AppPageHeader title="保障任务">
      <template #tabs>
        <el-radio-group
          :model-value="activeView"
          aria-label="保障任务视图"
          @update:model-value="(val: unknown) => switchView(val as 'all' | 'todo' | 'accept' | 'completed')"
        >
          <el-radio-button value="all">全部任务</el-radio-button>
          <el-radio-button value="todo">
            我的待办<span class="app-tab-count" :class="{ 'is-zero': !summary.todo }">{{
              summary.todo
            }}</span>
          </el-radio-button>
          <el-radio-button value="accept">
            待验收<span
              class="app-tab-count"
              :class="summary.accept ? 'is-warning' : 'is-zero'"
              >{{ summary.accept }}</span
            >
          </el-radio-button>
          <el-radio-button value="completed">
            已完成<span
              class="app-tab-count"
              :class="summary.completed ? 'is-success' : 'is-zero'"
              >{{ summary.completed }}</span
            >
          </el-radio-button>
        </el-radio-group>
      </template>
      <template #actions>
        <el-button v-if="canCreate" type="primary" :icon="Plus" @click="resetCreate">新建保障任务</el-button>
      </template>
    </AppPageHeader>
    <ReadOnlyAlert v-if="auth.readOnly" />

    <div class="app-page__body">
    <AppWorkspaceCard :padded="false">
      <template #toolbar>
        <AppFilterBar actions-end :loading="loading">
          <el-input
            v-model="keywordInput"
            class="app-filter-keyword"
            clearable
            maxlength="100"
            placeholder="搜索任务编号、标题或内容"
            :prefix-icon="Search"
            @keyup.enter="search"
          />
          <el-select v-model="query.status" clearable placeholder="任务状态" @change="onStatusChange">
            <el-option v-for="(label, value) in statusLabels" :key="value" :label="label" :value="value" />
          </el-select>
          <el-checkbox v-model="query.mine" @change="onMineChange">只看我承办</el-checkbox>
          <el-checkbox v-model="query.todo" @change="onTodoChange">只看待我办理</el-checkbox>
          <template #actions>
            <el-button v-if="canAssign" :icon="User" :disabled="!selectedRows.length" @click="openAssign()"
              >批量分配{{ selectedRows.length ? `（${selectedRows.length}）` : '' }}</el-button
            >
            <el-button v-if="canExport" :icon="Download" @click="exportRows">导出</el-button>
            <el-button type="primary" :icon="Search" :loading="loading" @click="search">查询</el-button>
            <el-button @click="resetFilters">重置</el-button>
            <el-button :icon="Refresh" circle title="刷新" aria-label="刷新" :loading="loading" @click="load" />
          </template>
        </AppFilterBar>
      </template>

      <div class="table-body">
      <el-table
        ref="tableRef"
        v-loading="loading"
        :data="rows"
        row-key="taskId"
        height="100%"
        @selection-change="handleSelection"
      >
        <template #empty>
          <AppEmptyState compact description="暂无保障任务" />
        </template>
        <el-table-column v-if="canAssign" type="selection" width="42" :selectable="canReassign" />
        <el-table-column label="任务" min-width="210" show-overflow-tooltip>
          <template #default="{ row }">
            <div class="task-title">
              <strong>{{ row.title }}</strong>
              <el-tag size="small" effect="plain">{{ row.category }}</el-tag>
            </div>
            <div class="subtext">{{ row.taskNo }} · {{ row.ownerName || '未分配' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="优先级" width="76" align="center">
          <template #default="{ row }">
            <el-tag :type="priorityTypes[row.priority as DutyAssurancePriority]" effect="light" size="small">
              {{ priorityLabels[row.priority as DutyAssurancePriority] }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="截止时间" width="150">
          <template #default="{ row }">
            <span :class="{ overdue: overdue(row) }">{{ formatTime(row.dueAt) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="进度" width="130">
          <template #default="{ row }">
            <el-progress :percentage="row.progress" :stroke-width="8" />
          </template>
        </el-table-column>
        <el-table-column label="状态" width="92" align="center">
          <template #default="{ row }">
            <AppStatusTag
              :status="statusLabels[row.status as DutyAssuranceStatus]"
              :type="statusTypes[row.status as DutyAssuranceStatus]"
            />
          </template>
        </el-table-column>
        <el-table-column label="操作" width="220" fixed="right" align="center">
          <template #default="{ row }">
            <el-button link type="primary" @click="openDetail(row)">查看</el-button>
            <template v-if="row.status === 'ASSIGNED'">
              <el-button
                v-if="canStart(row)"
                link
                type="primary"
                :disabled="submitting"
                @click="startTask(row)"
                >开始办理</el-button
              >
            </template>
            <template v-else-if="row.status === 'IN_PROGRESS' || row.status === 'RETURNED'">
              <el-button
                v-if="canUpdateProgress(row)"
                link
                type="primary"
                @click="openAction('PROGRESS', row)"
                >{{ row.status === 'RETURNED' ? '继续整改' : '更新进度' }}</el-button
              >
              <el-button
                v-else-if="canSubmitResolve(row)"
                link
                type="success"
                @click="openAction('RESOLVE', row)"
                >提交验收</el-button
              >
            </template>
            <el-button
              v-else-if="row.status === 'PENDING_ACCEPT' && canAcceptTask(row)"
              link
              type="success"
              @click="openAction('ACCEPT', row)"
              >验收</el-button
            >
            <el-button
              v-else-if="row.status === 'CANCELLED' && canDeleteTask(row)"
              link
              type="danger"
              @click="deleteTask(row)"
              >删除</el-button
            >
            <el-dropdown
              v-if="hasRowMoreActions(row)"
              trigger="click"
              @command="(command: string) => handleMoreCommand(command, row)"
            >
              <el-button link type="primary">
                更多<el-icon class="el-icon--right" aria-hidden="true"><ArrowDown /></el-icon>
              </el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item v-if="canReassign(row)" command="assign">分配</el-dropdown-item>
                  <el-dropdown-item v-if="canEdit(row)" command="edit">编辑</el-dropdown-item>
                  <el-dropdown-item
                    v-if="canSubmitResolve(row) && canUpdateProgress(row)"
                    command="resolve"
                    >提交验收</el-dropdown-item
                  >
                  <el-dropdown-item v-if="canCancel(row)" command="cancel">取消任务</el-dropdown-item>
                  <el-dropdown-item
                    v-if="canDeleteTask(row)"
                    command="delete"
                    :divided="canReassign(row) || canEdit(row) || (canSubmitResolve(row) && canUpdateProgress(row)) || canCancel(row)"
                    >删除</el-dropdown-item
                  >
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </template>
        </el-table-column>
      </el-table>
      </div>

      <template #footer>
        <AppPagination v-model:page="page" v-model:page-size="size" :total="total" @change="load" />
      </template>
    </AppWorkspaceCard>
    </div>

    <el-dialog
      v-model="createVisible"
      :title="editingTaskId ? '编辑保障任务' : '新建保障任务'"
      width="680px"
      align-center
      destroy-on-close
    >
      <el-form label-position="top">
        <div class="app-form-grid-2">
          <el-form-item label="任务类别" required>
            <el-select v-model="createForm.category" class="wide">
              <el-option v-for="item in categories" :key="item" :label="item" :value="item" />
            </el-select>
          </el-form-item>
          <el-form-item label="优先级" required>
            <el-radio-group v-model="createForm.priority">
              <el-radio-button v-for="(label, value) in priorityLabels" :key="value" :value="value">{{ label }}</el-radio-button>
            </el-radio-group>
          </el-form-item>
        </div>
        <el-form-item label="任务标题" required>
          <el-input v-model="createForm.title" maxlength="200" show-word-limit />
        </el-form-item>
        <el-form-item label="任务描述">
          <el-input v-model="createForm.description" type="textarea" :rows="3" maxlength="2000" show-word-limit />
        </el-form-item>
        <div class="app-form-grid-2">
          <el-form-item v-if="!editingTaskId" label="承办人" required>
            <el-select v-model="createForm.ownerId" filterable placeholder="选择有办理权限的人员" class="wide">
              <el-option v-for="user in users" :key="user.userId" :label="user.nickName" :value="user.userId" />
            </el-select>
          </el-form-item>
          <el-form-item label="计划开始">
            <el-date-picker v-model="createForm.startAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss" class="wide" />
          </el-form-item>
          <el-form-item label="完成时限" required>
            <el-date-picker v-model="createForm.dueAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss" class="wide" />
          </el-form-item>
        </div>
      </el-form>
      <template #footer>
        <el-button @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitCreate">{{
          editingTaskId ? '保存修改' : '创建并分配'
        }}</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="assignVisible" title="分配保障任务" width="480px">
      <p v-if="assignTargets.length > 1" class="assign-hint">已选 {{ assignTargets.length }} 项，将统一分配给同一名承办人。</p>
      <p v-else-if="assignTargets.length === 1" class="assign-hint">{{ assignTargets[0].taskNo }} · {{ assignTargets[0].title }}</p>
      <el-form label-position="top">
        <el-form-item label="承办人" required>
          <el-select v-model="assignOwnerId" filterable placeholder="选择有办理权限的人员" class="wide">
            <el-option v-for="user in users" :key="user.userId" :label="user.nickName" :value="user.userId" />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="assignVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitAssign">确定分配</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="actionVisible"
      :title="actionDialogTitle"
      width="480px"
      align-center
      append-to-body
    >
      <el-form label-position="top">
        <template v-if="actionType === 'PROGRESS'">
          <el-form-item label="进度">
            <el-slider v-model="actionProgress" :min="0" :max="100" show-input />
          </el-form-item>
          <el-form-item>
            <el-checkbox v-model="actionResolve">办结并直接提交验收</el-checkbox>
            <p v-if="actionProgress >= 100 || actionResolve" class="action-hint">
              进度达 100% 将提交验收，状态流转为「待验收」
            </p>
          </el-form-item>
        </template>
        <el-form-item v-if="actionType === 'ACCEPT'" label="验收结果">
          <el-radio-group v-model="acceptMode">
            <el-radio-button value="PASS">验收通过</el-radio-button>
            <el-radio-button value="RETURN">退回整改</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item :label="actionRemarkLabel" :required="actionRemarkRequired">
          <el-input v-model="actionRemark" type="textarea" :rows="2" maxlength="1000" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="actionVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitAction">{{
          effectiveAction === 'RESOLVE'
            ? '提交验收'
            : effectiveAction === 'RETURN'
              ? '确认退回'
              : '确认'
        }}</el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="detailVisible" title="保障任务详情" size="var(--drawer-md)">
      <div v-if="detail" v-loading="detailLoading" class="detail">
        <div class="detail-overview">
          <div class="overview-top">
            <span class="eyebrow">{{ detail.task.taskNo }} · {{ detail.task.category }}</span>
            <div class="overview-tags">
              <el-tag :type="priorityTypes[detail.task.priority]" effect="light" size="small">{{
                priorityLabels[detail.task.priority]
              }}</el-tag>
              <AppStatusTag
                :status="statusLabels[detail.task.status]"
                :type="statusTypes[detail.task.status]"
              />
            </div>
          </div>
          <h2 class="overview-title">{{ detail.task.title }}</h2>
          <div class="overview-progress">
            <el-progress :percentage="detail.task.progress" :stroke-width="6" :show-text="false" />
            <span class="overview-progress__num">{{ detail.task.progress }}%</span>
          </div>
        </div>

        <el-descriptions :column="2" size="small" border>
          <el-descriptions-item label="承办人">{{ detail.task.ownerName || '未分配' }}</el-descriptions-item>
          <el-descriptions-item label="计划开始">{{ formatTime(detail.task.startAt) }}</el-descriptions-item>
          <el-descriptions-item label="完成时限">
            <span :class="{ overdue: overdue(detail.task) }">{{ formatTime(detail.task.dueAt) }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="创建时间">{{ formatTime(detail.task.createTime) }}</el-descriptions-item>
          <el-descriptions-item v-if="detail.task.description" label="任务描述" :span="2">
            {{ detail.task.description }}
          </el-descriptions-item>
          <el-descriptions-item v-if="detail.task.progressNote" label="最新进展" :span="2">
            {{ detail.task.progressNote }}
          </el-descriptions-item>
          <el-descriptions-item v-if="detail.task.acceptRemark" label="验收意见" :span="2">
            {{ detail.task.acceptRemark }}
          </el-descriptions-item>
        </el-descriptions>

        <section class="app-drawer-section">
          <div class="app-drawer-section__head">
            <h4 class="app-drawer-section__title">附件（{{ detail.attachments.length }}）</h4>
            <el-upload
              v-if="canUploadAttachment(detail.task)"
              :show-file-list="false"
              :http-request="uploadFile"
            >
              <el-button size="small" :icon="Upload">上传附件</el-button>
            </el-upload>
          </div>
          <div v-if="!detail.attachments.length" class="app-inline-empty">暂无附件</div>
          <div v-else class="app-attachment-chips">
            <div v-for="file in detail.attachments" :key="file.attachmentId" class="app-attachment-chip">
              <span class="app-attachment-chip__name">{{ file.fileName }}</span>
              <span class="app-attachment-chip__size">{{ formatFileSize(file.fileSize) }}</span>
              <el-button link type="primary" size="small" @click="downloadAttachment(file.attachmentId, file.fileName)"
                >下载</el-button
              >
            </div>
          </div>
        </section>

        <section class="app-drawer-section">
          <div class="app-drawer-section__head">
            <h4 class="app-drawer-section__title">流转记录（{{ detail.logs.length }}）</h4>
          </div>
          <div v-if="!detail.logs.length" class="app-inline-empty">暂无流转记录</div>
          <div v-else class="app-compact-timeline">
            <el-timeline>
              <el-timeline-item v-for="log in detail.logs" :key="log.logId">
                <div class="log-head">
                  <b>{{ log.actorName || '系统' }} · {{ actionLabels[log.action] || log.action }}</b>
                  <span class="log-time">{{ formatTime(log.createTime) }}</span>
                </div>
                <p v-if="log.remark" class="log-remark">{{ log.remark }}</p>
              </el-timeline-item>
            </el-timeline>
          </div>
        </section>
        <section class="app-drawer-section">
          <div class="app-drawer-section__head">
            <h4 class="app-drawer-section__title">验收审批进度</h4>
          </div>
          <AppApprovalPanel
            ref="approvalPanelRef"
            biz-type="ASSURANCE_TASK"
            :biz-id="detail.task.taskId"
            :show-actions="!auth.readOnly"
            @changed="() => { void load(); if (detail) void openDetail(detail.task) }"
          />
        </section>
      </div>
      <template v-if="detail" #footer>
        <div class="footer-left">
          <el-button
            v-if="canCancel(detail.task)"
            type="danger"
            text
            :disabled="submitting"
            @click="cancelTask(detail.task)"
            >取消任务</el-button
          >
          <el-button
            v-if="canDeleteTask(detail.task)"
            type="danger"
            text
            :disabled="submitting"
            @click="deleteTask(detail.task)"
            >删除任务</el-button
          >
        </div>
        <div class="footer-right">
          <el-button v-if="canEdit(detail.task)" @click="openEdit(detail.task)">编辑</el-button>
          <el-button v-if="canReassign(detail.task)" @click="openAssign(detail.task)">重新分配</el-button>
          <el-button
            v-if="canStart(detail.task)"
            type="primary"
            :disabled="submitting"
            @click="startTask(detail.task)"
            >开始办理</el-button
          >
          <el-button
            v-if="canUpdateProgress(detail.task)"
            type="primary"
            @click="openAction('PROGRESS', detail.task)"
            >{{ detail.task.status === 'RETURNED' ? '继续整改' : '更新进度' }}</el-button
          >
          <el-button
            v-if="canSubmitResolve(detail.task)"
            type="success"
            @click="openAction('RESOLVE', detail.task)"
            >提交验收</el-button
          >
        </div>
      </template>
    </el-drawer>
  </section>
</template>

<style scoped>
.assurance-page { gap: var(--space-3); }
.table-body { flex: 1; min-height: 0; padding: 0 16px; }
.task-title { display: flex; align-items: center; gap: 8px; }
.subtext { margin-top: 4px; color: var(--ink-4); font-size: 12px; }
.overdue { color: var(--danger-ink); }
.wide { width: 100%; }
.assign-hint { margin: 0 0 12px; color: var(--ink-3); font-size: 13px; }
.detail { padding: 0 2px; }

/* 顶部概览卡：编号/分类 + 优先级/状态 + 标题 + 紧凑进度 */
.detail-overview {
  padding: 12px 14px;
  border: 1px solid var(--line-2);
  border-radius: 8px;
  background: var(--surface-tint);
}
.overview-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.overview-tags { display: flex; align-items: center; gap: 6px; }
.overview-title {
  margin: 6px 0 10px;
  color: var(--ink);
  font-size: 15px;
  font-weight: 600;
  line-height: 22px;
}
.overview-progress {
  display: flex;
  align-items: center;
  gap: 10px;
}
.overview-progress .el-progress { flex: 1; }
.overview-progress__num {
  color: var(--ink-3);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.eyebrow { color: var(--ink-4); font-size: 12px; }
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
.footer-left,
.footer-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.footer-right { margin-left: auto; }

/* 新建/编辑弹窗双列紧凑排版 */
.action-hint {
  margin: 4px 0 0;
  color: var(--ink-4);
  font-size: 12px;
}
</style>
