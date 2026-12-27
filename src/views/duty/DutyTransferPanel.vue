<script setup lang="ts">
import { formatDateTime } from '@/utils/format'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import AppApprovalPanel from '@/components/common/AppApprovalPanel.vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowDown, Clock, Plus, Refresh, Search, WarningFilled } from '@element-plus/icons-vue'
import { actDutyTransfer, createDutyTransfer, deleteDutyTransfer, getDutyTransfer, getDutyTransferCandidates, listDutyTransfers } from '@/api/duty'
import { useAuthStore } from '@/stores/auth'
import AppPagination from '@/components/common/AppPagination.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import type { DutyTransferCandidate, DutyTransferDetail, DutyTransferStatus, DutyTransferTask } from '@/types/duty'

/** 工作台「转接咨诉待审批 / 待办理」直达时带过来的初始筛选 */
const props = withDefaults(
  defineProps<{ initialStatus?: string; initialMine?: boolean; taskId?: number }>(),
  { initialStatus: '', initialMine: false, taskId: undefined },
)

const router = useRouter()
const auth = useAuthStore()
const loading = ref(false)
const tasks = ref<DutyTransferTask[]>([])
const total = ref(0)
const page = ref(1)
const size = ref(20)
const status = ref(props.initialStatus ?? '')
const mine = ref(props.initialMine === true)
const keywordInput = ref('')
const keyword = ref('')
const detailVisible = ref(false)
const detailLoading = ref(false)
const detail = ref<DutyTransferDetail>()
const createVisible = ref(false)
const candidates = ref<DutyTransferCandidate[]>([])
const createLoading = ref(false)
const actionLoading = ref(false)
const actionVisible = ref(false)
const actionType = ref('')
const actionRemark = ref('')
const actionResolution = ref('')
const actionFeedback = ref('')
const satisfaction = ref(5)
const actionForm = reactive({ title: '', description: '', priority: 'NORMAL', dueAt: '', assigneeId: undefined as number | undefined })
const canDispatch = computed(() => !auth.readOnly && auth.hasPermission('emg:duty:transfer:dispatch'))
const canApprove = computed(() => !auth.readOnly && auth.hasPermission('emg:duty:transfer:approve'))
const canWork = computed(() => !auth.readOnly && auth.hasPermission('emg:duty:transfer:work'))
const canDelete = computed(() => !auth.readOnly && auth.hasPermission('emg:duty:transfer:delete'))
const canViewRecord = computed(() => auth.hasPermission('emg:duty:record:list'))
function openRecord(id?: number | null) {
  if (!id) return
  void router.push({ path: '/duty/records', query: { recordId: String(id) } })
}
function canDeleteTask(task: DutyTransferTask) {
  return canDelete.value && ['PENDING_APPROVAL', 'RETURNED', 'CANCELLED'].includes(task.status)
}
async function removeTask(task: DutyTransferTask) {
  if (actionLoading.value) return
  try {
    await ElMessageBox.confirm(
      `确认删除转接任务「${task.title}」？删除后将无法恢复。`,
      '删除确认',
      { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  actionLoading.value = true
  try {
    await deleteDutyTransfer(task.taskId)
    if (detailVisible.value && detail.value?.task.taskId === task.taskId) {
      detailVisible.value = false
      detail.value = undefined
    }
    if (tasks.value.length === 1 && page.value > 1) {
      page.value -= 1
    }
    ElMessage.success('已删除转接任务')
    await load()
  } catch {
    /* 统一提示 */
  } finally {
    actionLoading.value = false
  }
}
const currentUserId = computed(() => auth.userInfo?.user.userId)
const isAssignee = computed(() => !!detail.value && detail.value.task.assigneeId === currentUserId.value)
const isRequester = (task: DutyTransferTask) => task.requesterId != null && task.requesterId === currentUserId.value
const form = reactive({ taskType: 'CONSULTATION', title: '', description: '', priority: 'NORMAL', dueAt: '', assigneeId: undefined as number | undefined, callId: undefined as number | undefined })
const typeLabels: Record<string, string> = { CONSULTATION: '咨询转办', COORDINATION: '工作协调', TRANSFER: '事项转接' }
const statusLabels: Record<DutyTransferStatus, string> = { PENDING_APPROVAL: '待审批', RETURNED: '已退回', ASSIGNED: '待办理', IN_PROGRESS: '办理中', RESOLVED: '待反馈', CLOSED: '已办结', CANCELLED: '已撤回' }
const priorityLabels: Record<string, string> = { LOW: '低', NORMAL: '普通', HIGH: '高', URGENT: '紧急' }
const statusType: Record<string, string> = { PENDING_APPROVAL: 'warning', RETURNED: 'danger', ASSIGNED: 'info', IN_PROGRESS: 'primary', RESOLVED: 'success', CLOSED: 'info', CANCELLED: 'info' }
const actionTitle: Record<string, string> = { APPROVE: '审批通过', RETURN: '退回', RESUBMIT: '修正后重新提交', START: '开始办理', PROGRESS: '记录进展', RESOLVE: '提交处理结果', CLOSE: '完成回访并办结', CANCEL: '取消转办', REASSIGN: '改派承办人' }
const flowActionLabels: Record<string, string> = {
  CREATE: '创建任务',
  APPROVE: '审批通过',
  RETURN: '退回',
  RESUBMIT: '修正后重新提交',
  START: '开始办理',
  PROGRESS: '记录进展',
  REASSIGN: '改派承办人',
  RESOLVE: '提交处理结果',
  CLOSE: '完成回访并办结',
  CANCEL: '取消转办',
}
/** 已办结任务的 RETURN 语义是「退回重办」，其余场景为审批退回 */
function actionLabel(action: string) {
  if (action === 'RETURN' && detail.value?.task.status === 'RESOLVED') return '退回重办'
  return actionTitle[action]
}
function flowActionLabel(action: string) {
  return flowActionLabels[action] || action
}
const overdue = (task: DutyTransferTask) => !['CLOSED', 'CANCELLED'].includes(task.status) && new Date(task.dueAt).getTime() < Date.now()

async function load() {
  loading.value = true
  try {
    const result = await listDutyTransfers({
      status: status.value || undefined,
      keyword: keyword.value || undefined,
      mine: mine.value || undefined,
      page: page.value,
      size: size.value,
    })
    tasks.value = result.records
    total.value = result.total
  } finally { loading.value = false }
}
async function onApprovalChanged() {
  if (detail.value?.task.taskId) {
    try {
      detail.value = await getDutyTransfer(detail.value.task.taskId)
    } catch {
      /* ignore */
    }
  }
  await load()
}

function search() { keyword.value = keywordInput.value.trim(); page.value = 1; void load() }
function resetFilters() { status.value = ''; keywordInput.value = ''; mine.value = false; search() }
function resetCreate() {
  Object.assign(form, { taskType: 'CONSULTATION', title: '', description: '', priority: 'NORMAL', dueAt: localDateTime(new Date(Date.now() + 24 * 60 * 60 * 1000)), assigneeId: undefined, callId: undefined })
}
function localDateTime(date: Date) { const pad = (n: number) => String(n).padStart(2, '0'); return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` }
/**
 * 打开新建转接任务弹窗。
 *
 * @param prefill 从通信受理一键转接时带入的来电信息与 callId
 */
async function openCreate(prefill?: { title?: string; description?: string; callId?: number }) {
  if (!canDispatch.value) return
  resetCreate()
  if (prefill) {
    Object.assign(form, {
      title: prefill.title ?? form.title,
      description: prefill.description ?? form.description,
      callId: prefill.callId,
    })
  }
  createVisible.value = true
  try { candidates.value = await getDutyTransferCandidates() } catch { candidates.value = [] }
}
async function submitCreate() {
  if (!canDispatch.value) return
  if (!form.title.trim()) return ElMessage.warning('请填写任务主题')
  if (!form.description.trim()) return ElMessage.warning('请填写事项描述')
  if (!form.assigneeId) return ElMessage.warning('请选择承办人')
  if (!form.dueAt) return ElMessage.warning('请选择完成时限')
  createLoading.value = true
  try { await createDutyTransfer({ callId: form.callId, taskType: form.taskType, title: form.title.trim(), description: form.description.trim(), priority: form.priority, dueAt: form.dueAt, assigneeId: form.assigneeId }); ElMessage.success('转接任务已提交审批'); createVisible.value = false; await load() }
  finally { createLoading.value = false }
}
async function openDetailById(taskId: number) {
  detailVisible.value = true; detailLoading.value = true
  try { detail.value = await getDutyTransfer(taskId) }
  catch { detail.value = undefined; detailVisible.value = false }
  finally { detailLoading.value = false }
}
async function openDetail(task: DutyTransferTask) {
  await openDetailById(task.taskId)
}
function availableActions(task: DutyTransferTask) {
  const actions: string[] = []
  // 放开自审：具备审批权即可办理，不再排除发起人
  if (task.status === 'PENDING_APPROVAL' && canApprove.value) actions.push('APPROVE', 'RETURN')
  if (task.status === 'RETURNED' && canDispatch.value && isRequester(task)) actions.push('RESUBMIT')
  if (['ASSIGNED', 'IN_PROGRESS'].includes(task.status) && canWork.value && isAssignee.value) actions.push('PROGRESS', 'RESOLVE')
  if (['ASSIGNED', 'IN_PROGRESS'].includes(task.status) && canDispatch.value) actions.push('REASSIGN')
  // 已办结但客户不满意可退回重办
  if (task.status === 'RESOLVED' && canDispatch.value) actions.push('CLOSE', 'RETURN')
  // 发起人可取消未闭环任务，有审批权限的人员也可代为取消
  if (
    !auth.readOnly &&
    ['PENDING_APPROVAL', 'RETURNED', 'ASSIGNED', 'IN_PROGRESS'].includes(task.status) &&
    (isRequester(task) || canApprove.value)
  )
    actions.push('CANCEL')
  return actions
}
async function openAction(action: string) {
  actionType.value = action
  actionRemark.value = ''
  actionResolution.value = ''
  actionFeedback.value = ''
  const task = detail.value?.task
  Object.assign(actionForm, {
    title: task?.title ?? '',
    description: task?.description ?? '',
    priority: task?.priority ?? 'NORMAL',
    dueAt: task?.dueAt ? task.dueAt.slice(0, 19) : '',
    assigneeId: undefined,
  })
  if (['REASSIGN', 'RESUBMIT'].includes(action) && !candidates.value.length) {
    try { candidates.value = await getDutyTransferCandidates() } catch { candidates.value = [] }
  }
  actionVisible.value = true
}
async function submitAction() {
  const task = detail.value?.task
  if (!task) return
  const action = actionType.value
  if (action === 'RETURN' && !actionRemark.value.trim()) return ElMessage.warning('请填写退回原因')
  if (action === 'PROGRESS' && !actionRemark.value.trim()) return ElMessage.warning('请填写进展说明')
  if (action === 'RESOLVE' && !actionResolution.value.trim()) return ElMessage.warning('请填写处理结果')
  if (action === 'REASSIGN' && !actionForm.assigneeId) return ElMessage.warning('请选择新承办人')
  if (action === 'CLOSE' && (!satisfaction.value || satisfaction.value < 1)) return ElMessage.warning('请选择满意度')
  if (action === 'RESUBMIT') {
    if (!actionForm.title.trim()) return ElMessage.warning('任务主题不能为空')
    if (!actionForm.description.trim()) return ElMessage.warning('任务描述不能为空')
    if (actionForm.dueAt && new Date(actionForm.dueAt.replace(' ', 'T')).getTime() <= Date.now()) {
      return ElMessage.warning('截止时间必须晚于当前时间')
    }
  }
  actionLoading.value = true
  try {
    const editable = action === 'RESUBMIT'
    detail.value = await actDutyTransfer(task.taskId, {
      action,
      version: task.version,
      remark: actionRemark.value.trim() || undefined,
      resolution: actionResolution.value.trim() || undefined,
      customerFeedback: actionFeedback.value.trim() || undefined,
      satisfaction: action === 'CLOSE' ? satisfaction.value : undefined,
      title: editable ? actionForm.title : undefined,
      description: editable ? actionForm.description : undefined,
      priority: editable ? actionForm.priority : undefined,
      dueAt: editable && actionForm.dueAt ? actionForm.dueAt : undefined,
      assigneeId: (editable || action === 'REASSIGN') ? actionForm.assigneeId : undefined,
    })
    actionVisible.value = false; ElMessage.success('流程已更新'); await load()
  } finally { actionLoading.value = false }
}
async function cancelTask(task: DutyTransferTask) {
  const defaultRemark = isRequester(task) ? '发起人取消任务' : '审批人代取消任务'
  const result = await ElMessageBox.prompt(`确认取消“${task.title}”吗？取消后不再进入办理。`, '取消转办任务', {
    type: 'warning',
    confirmButtonText: '确认取消',
    cancelButtonText: '再想想',
    inputType: 'textarea',
    inputPlaceholder: `${defaultRemark}（可填写具体原因）`,
  }).catch(() => undefined)
  if (!result) return
  const remark = result.value?.trim() || defaultRemark
  await actDutyTransfer(task.taskId, { action: 'CANCEL', version: task.version, remark })
  ElMessage.success('任务已撤回')
  await load()
  if (detailVisible.value && detail.value?.task.taskId === task.taskId) {
    try { detail.value = await getDutyTransfer(task.taskId) } catch { detailVisible.value = false; detail.value = undefined }
  }
}
function handleMoreCommand(command: string, task: DutyTransferTask) {
  if (command === 'cancel') void cancelTask(task)
  else if (command === 'delete') void removeTask(task)
}
function statusText(value: string) { return statusLabels[value as DutyTransferStatus] || value }
function formatTime(value?: string | null) { return formatDateTime(value) }
/** 按钮语义色：正向推进 primary / 办结 success / 退回 warning */
function actionButtonType(action: string): 'primary' | 'success' | 'warning' | 'default' {
  if (['RESOLVE', 'CLOSE'].includes(action)) return 'success'
  if (action === 'RETURN') return 'warning'
  if (['APPROVE', 'START', 'PROGRESS', 'RESUBMIT'].includes(action)) return 'primary'
  return 'default'
}
// 抽屉已打开时再次从工作台跳转（同一路由仅 query 变化）也要同步筛选条件
watch(
  () => [props.initialStatus, props.initialMine] as const,
  ([nextStatus, nextMine]) => {
    status.value = nextStatus ?? ''
    mine.value = nextMine === true
    page.value = 1
    void load()
  },
)
// 切换机构或只读监管视图时收起弹窗与抽屉，清空缓存数据后重新加载
watch(
  () => auth.scopeVersion,
  () => {
    createVisible.value = false
    actionVisible.value = false
    detailVisible.value = false
    detail.value = undefined
    candidates.value = []
    page.value = 1
    void load()
  },
)
watch(
  () => props.taskId,
  (id) => {
    if (id && id > 0) void openDetailById(id)
  },
)
onMounted(() => {
  void load()
  if (props.taskId && props.taskId > 0) {
    void openDetailById(props.taskId)
  }
})
// 供通信受理页签内嵌与一键转接时外部调用
defineExpose({ openCreate, refresh: load })
</script>

<template>
  <section class="transfer-panel">
    <AppFilterBar
      class="filters"
      actions-end
      :loading="loading"
    >
      <el-input
        v-model="keywordInput"
        class="app-filter-keyword"
        clearable
        placeholder="搜索任务编号、主题或内容"
        :prefix-icon="Search"
        @keyup.enter="search"
      />
      <el-select v-model="status" clearable placeholder="流程状态" @change="page = 1; load()">
        <el-option v-for="(label, key) in statusLabels" :key="key" :label="label" :value="key" />
      </el-select>
      <el-checkbox v-model="mine" @change="page = 1; load()">只看我办理</el-checkbox>
      <template #actions>
        <el-button v-if="canDispatch" type="primary" :icon="Plus" @click="openCreate">新建转办</el-button>
        <el-button type="primary" :icon="Search" :loading="loading" @click="search">查询</el-button>
        <el-button @click="resetFilters">重置</el-button>
        <el-button :icon="Refresh" circle title="刷新" aria-label="刷新" :loading="loading" @click="load" />
      </template>
    </AppFilterBar>
    <div class="hint"><el-icon aria-hidden="true"><WarningFilled /></el-icon> 转办任务需审批后进入办理；逾期状态根据截止时间自动识别，完成回访后归档。</div>
    <el-table v-loading="loading" :data="tasks" row-key="taskId" @row-click="openDetail">
      <el-table-column label="任务信息" min-width="250">
        <template #default="{ row }"><div class="task-title"><strong>{{ row.title }}</strong><el-tag size="small" effect="plain">{{ typeLabels[row.taskType] || row.taskType }}</el-tag></div><div class="subtext">{{ row.taskNo }} · {{ row.assigneeName }}</div></template>
      </el-table-column>
      <el-table-column label="优先级" width="100"><template #default="{ row }"><el-tag :type="row.priority === 'URGENT' ? 'danger' : row.priority === 'HIGH' ? 'warning' : 'info'" effect="light">{{ priorityLabels[row.priority] }}</el-tag></template></el-table-column>
      <el-table-column label="截止时间" width="160"><template #default="{ row }"><span :class="{ overdue: overdue(row) }"><el-icon v-if="overdue(row)" aria-hidden="true"><Clock /></el-icon>{{ formatTime(row.dueAt) }}<small v-if="overdue(row)"> 已逾期</small></span></template></el-table-column>
      <el-table-column label="流程状态" width="120" align="center"><template #default="{ row }"><AppStatusTag :status="statusText(row.status)" :type="statusType[row.status] as any" /></template></el-table-column>
      <el-table-column label="操作" width="190" fixed="right" align="center">
        <template #default="{ row }">
          <el-button link type="primary" @click.stop="openDetail(row)">查看</el-button>
          <el-button v-if="row.recordId && canViewRecord" link type="primary" @click.stop="openRecord(row.recordId)">查看记录</el-button>
          <el-dropdown
            v-if="
              (!auth.readOnly &&
                ['PENDING_APPROVAL', 'RETURNED', 'ASSIGNED', 'IN_PROGRESS'].includes(row.status) &&
                (isRequester(row) || canApprove)) ||
              canDeleteTask(row)
            "
            trigger="click"
            @command="(command: string) => handleMoreCommand(command, row)"
          >
            <el-button link type="primary">更多<el-icon class="el-icon--right" aria-hidden="true"><ArrowDown /></el-icon></el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item
                  v-if="
                    !auth.readOnly &&
                    ['PENDING_APPROVAL', 'RETURNED', 'ASSIGNED', 'IN_PROGRESS'].includes(row.status) &&
                    (isRequester(row) || canApprove)
                  "
                  command="cancel"
                  >取消</el-dropdown-item
                >
                <el-dropdown-item v-if="canDeleteTask(row)" command="delete" divided
                  >删除</el-dropdown-item
                >
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </template>
      </el-table-column>
      <template #empty><AppEmptyState compact description="暂无转接任务，可从此处新建咨询或协调事项" /></template>
    </el-table>
    <AppPagination v-model:page="page" v-model:page-size="size" :total="total" @change="load" />

    <el-dialog v-model="createVisible" title="新建转接咨诉任务" width="620px" destroy-on-close>
      <el-form label-position="top"><el-form-item label="任务类型" required><el-radio-group v-model="form.taskType"><el-radio-button value="CONSULTATION">咨询转办</el-radio-button><el-radio-button value="COORDINATION">工作协调</el-radio-button><el-radio-button value="TRANSFER">事项转接</el-radio-button></el-radio-group></el-form-item>
        <el-form-item label="任务主题" required><el-input v-model="form.title" maxlength="120" show-word-limit /></el-form-item><el-form-item label="事项描述" required><el-input v-model="form.description" type="textarea" :rows="4" maxlength="2000" show-word-limit /></el-form-item>
        <el-form-item label="承办人" required><el-select v-model="form.assigneeId" class="wide" placeholder="选择有办理权限的本机构人员"><el-option v-for="person in candidates" :key="person.userId" :label="person.nickName" :value="person.userId" /></el-select></el-form-item>
        <el-form-item label="优先级" required><el-radio-group v-model="form.priority"><el-radio-button value="LOW">低</el-radio-button><el-radio-button value="NORMAL">普通</el-radio-button><el-radio-button value="HIGH">高</el-radio-button><el-radio-button value="URGENT">紧急</el-radio-button></el-radio-group></el-form-item>
        <el-form-item label="完成时限" required><el-date-picker v-model="form.dueAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss" format="YYYY-MM-DD HH:mm" class="wide" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="createVisible = false">取消</el-button><el-button type="primary" :loading="createLoading" @click="submitCreate">提交审批</el-button></template>
    </el-dialog>

    <el-drawer v-model="detailVisible" title="转接任务详情" size="var(--drawer-md)">
      <div v-if="detail" v-loading="detailLoading" class="detail">
        <div class="detail-head">
          <div>
            <div class="eyebrow">{{ detail.task.taskNo }}</div>
            <h2>{{ detail.task.title }}</h2>
          </div>
          <AppStatusTag :status="statusText(detail.task.status)" :type="statusType[detail.task.status] as any" />
        </div>
        <el-descriptions :column="2" size="small" border>
          <el-descriptions-item label="类别">{{ typeLabels[detail.task.taskType] }}</el-descriptions-item>
          <el-descriptions-item label="优先级">{{ priorityLabels[detail.task.priority] }}</el-descriptions-item>
          <el-descriptions-item label="承办人">{{ detail.task.assigneeName }}</el-descriptions-item>
          <el-descriptions-item label="完成时限">
            <span :class="{ overdue: overdue(detail.task) }">{{ formatTime(detail.task.dueAt) }}</span>
          </el-descriptions-item>
          <el-descriptions-item label="事项描述" :span="2">
            <span class="long-text">{{ detail.task.description || '—' }}</span>
          </el-descriptions-item>
        </el-descriptions>
        <section v-if="detail.task.approvalOpinion" class="app-drawer-section">
          <div class="app-drawer-section__head"><h4 class="app-drawer-section__title">最近审批意见</h4></div>
          <div class="note-box"><p>{{ detail.task.approvalOpinion }}</p></div>
        </section>
        <section v-if="detail.task.resolution" class="app-drawer-section">
          <div class="app-drawer-section__head"><h4 class="app-drawer-section__title">处理结果</h4></div>
          <div class="note-box"><p>{{ detail.task.resolution }}</p></div>
        </section>
        <section v-if="detail.task.customerFeedback" class="app-drawer-section">
          <div class="app-drawer-section__head">
            <h4 class="app-drawer-section__title">客户反馈 · {{ detail.task.satisfaction }} 分</h4>
          </div>
          <div class="note-box"><p>{{ detail.task.customerFeedback }}</p></div>
        </section>
        <section class="app-drawer-section">
          <div class="app-drawer-section__head"><h4 class="app-drawer-section__title">统一审批进度</h4></div>
          <AppApprovalPanel
            biz-type="DUTY_TRANSFER"
            :biz-id="detail.task.taskId"
            :show-actions="!auth.readOnly"
            @changed="onApprovalChanged"
          />
        </section>
        <section class="app-drawer-section">
          <div class="app-drawer-section__head">
            <h4 class="app-drawer-section__title">流转记录（{{ detail.timeline.length }}）</h4>
          </div>
          <div v-if="!detail.timeline.length" class="app-inline-empty">暂无流转记录</div>
          <div v-else class="app-compact-timeline">
            <el-timeline>
              <el-timeline-item v-for="item in detail.timeline" :key="item.logId">
                <div class="log-head">
                  <b>{{ item.actorName }} · {{ flowActionLabel(item.action) }}</b>
                  <span class="log-time">{{ formatTime(item.createTime) }}</span>
                </div>
                <p class="log-remark">{{ item.remark || '状态更新' }}</p>
              </el-timeline-item>
            </el-timeline>
          </div>
        </section>
      </div>
      <AppEmptyState v-else-if="!detailLoading" description="无法加载任务详情" />
      <template v-if="detail" #footer>
        <div class="footer-left">
          <el-button @click="detailVisible = false">关闭</el-button>
          <el-button v-if="detail.task.recordId && canViewRecord" type="primary" text @click="openRecord(detail.task.recordId)">查看信息记录</el-button>
          <el-button v-if="canDeleteTask(detail.task)" type="danger" text :disabled="actionLoading" @click="removeTask(detail.task)">删除任务</el-button>
        </div>
        <div class="footer-right">
          <el-button
            v-for="action in availableActions(detail.task)"
            :key="action"
            :type="actionButtonType(action)"
            :loading="actionLoading && action === 'CANCEL'"
            @click="action === 'CANCEL' ? cancelTask(detail.task) : openAction(action)"
            >{{ actionLabel(action) }}</el-button
          >
        </div>
      </template>
    </el-drawer>

    <el-dialog v-model="actionVisible" :title="actionLabel(actionType)" width="480px" append-to-body>
      <el-form label-position="top"><el-form-item v-if="['APPROVE','RETURN','PROGRESS'].includes(actionType)" :label="actionType === 'RETURN' ? '退回原因' : actionType === 'APPROVE' ? '审批意见' : '办理进展'" :required="true"><el-input v-model="actionRemark" type="textarea" :rows="3" maxlength="1200" /></el-form-item>
        <el-form-item v-if="actionType === 'RESOLVE'" label="处理结果" required><el-input v-model="actionResolution" type="textarea" :rows="4" maxlength="2000" /></el-form-item>
        <template v-if="actionType === 'RESUBMIT'">
          <el-form-item label="任务主题" required><el-input v-model="actionForm.title" maxlength="120" show-word-limit /></el-form-item>
          <el-form-item label="事项描述" required><el-input v-model="actionForm.description" type="textarea" :rows="3" maxlength="2000" /></el-form-item>
          <el-form-item label="优先级"><el-radio-group v-model="actionForm.priority"><el-radio-button value="LOW">低</el-radio-button><el-radio-button value="NORMAL">普通</el-radio-button><el-radio-button value="HIGH">高</el-radio-button><el-radio-button value="URGENT">紧急</el-radio-button></el-radio-group></el-form-item>
          <el-form-item label="完成时限"><el-date-picker v-model="actionForm.dueAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss" format="YYYY-MM-DD HH:mm" class="wide" /></el-form-item>
          <el-form-item label="承办人"><el-select v-model="actionForm.assigneeId" class="wide" clearable placeholder="不调整则保持原承办人"><el-option v-for="person in candidates" :key="person.userId" :label="person.nickName" :value="person.userId" /></el-select></el-form-item>
        </template>
        <el-form-item v-if="actionType === 'REASSIGN'" label="新承办人" required><el-select v-model="actionForm.assigneeId" class="wide" placeholder="选择有办理权限的本机构人员"><el-option v-for="person in candidates" :key="person.userId" :label="person.nickName" :value="person.userId" /></el-select></el-form-item>
        <el-form-item v-if="actionType === 'CANCEL'" label="取消原因"><el-input v-model="actionRemark" type="textarea" :rows="2" maxlength="1200" /></el-form-item>
        <template v-if="actionType === 'CLOSE'"><el-form-item label="回访反馈" required><el-input v-model="actionFeedback" type="textarea" :rows="3" maxlength="1000" /></el-form-item><el-form-item label="满意度" required><el-rate v-model="satisfaction" show-score /></el-form-item></template>
      </el-form><template #footer><el-button @click="actionVisible = false">取消</el-button><el-button type="primary" :loading="actionLoading" @click="submitAction">确认</el-button></template>
    </el-dialog>
  </section>
</template>

<style scoped>
.transfer-panel{display:flex;flex:1;min-height:0;flex-direction:column;padding:14px 16px 10px}
.task-title,.detail-head{display:flex;align-items:center}
.filters{margin-bottom:10px}
.hint{display:flex;align-items:center;gap:7px;margin-bottom:12px;padding:9px 12px;border-radius:6px;background:var(--surface-tint);color:var(--ink-3);font-size:12px}
.hint .el-icon{color:var(--warning)}
.task-title{gap:8px}
.task-title strong{color:var(--ink);font-size:13px}
.subtext{margin-top:5px;color:var(--ink-4);font-size:12px}
.overdue{color:var(--danger-ink)}
.overdue small{margin-left:5px;font-size:11px}
.wide{width:100%}
.detail{padding:0 2px}
.detail-head{justify-content:space-between;gap:12px;margin-bottom:12px}
.detail-head h2{margin:5px 0 0;color:var(--ink);font-size:18px;line-height:26px}
.eyebrow{color:var(--ink-4);font-size:12px;letter-spacing:.04em}
.long-text{white-space:pre-wrap}
.note-box{padding:8px 12px;border:1px solid var(--primary-line);border-radius:6px;background:var(--primary-soft)}
.note-box p{margin:0;color:var(--ink-2);font-size:12.5px;line-height:1.6;white-space:pre-wrap}
.footer-left,.footer-right{display:flex;align-items:center;gap:8px}
.footer-right{margin-left:auto;flex-wrap:wrap;justify-content:flex-end}
@media(max-width:760px){.filters :deep(.el-input),.filters :deep(.el-select){width:100%}}
</style>
