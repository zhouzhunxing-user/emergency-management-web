<script setup lang="ts">
import { formatDateTime } from '@/utils/format'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Clock, Plus, Refresh, Search, WarningFilled } from '@element-plus/icons-vue'
import { actDutyTransfer, createDutyTransfer, getDutyTransfer, getDutyTransferCandidates, listDutyTransfers } from '@/api/duty'
import { useAuthStore } from '@/stores/auth'
import AppPagination from '@/components/common/AppPagination.vue'
import type { DutyTransferCandidate, DutyTransferDetail, DutyTransferStatus, DutyTransferTask } from '@/types/duty'

/** 工作台「转接咨诉待审批 / 待办理」直达时带过来的初始筛选 */
const props = withDefaults(
  defineProps<{ initialStatus?: string; initialMine?: boolean }>(),
  { initialStatus: '', initialMine: false },
)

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
const currentUserId = computed(() => auth.userInfo?.user.userId)
const isAssignee = computed(() => !!detail.value && detail.value.task.assigneeId === currentUserId.value)
const isRequester = (task: DutyTransferTask) => task.requesterId != null && task.requesterId === currentUserId.value
const form = reactive({ taskType: 'CONSULTATION', title: '', description: '', priority: 'NORMAL', dueAt: '', assigneeId: undefined as number | undefined })
const typeLabels: Record<string, string> = { CONSULTATION: '咨询转办', COORDINATION: '工作协调', TRANSFER: '事项转接' }
const statusLabels: Record<DutyTransferStatus, string> = { PENDING_APPROVAL: '待审批', RETURNED: '已退回', ASSIGNED: '待办理', IN_PROGRESS: '办理中', RESOLVED: '待反馈', CLOSED: '已办结', CANCELLED: '已撤回' }
const priorityLabels: Record<string, string> = { LOW: '低', NORMAL: '普通', HIGH: '高', URGENT: '紧急' }
const statusType: Record<string, string> = { PENDING_APPROVAL: 'warning', RETURNED: 'danger', ASSIGNED: 'info', IN_PROGRESS: 'primary', RESOLVED: 'success', CLOSED: 'info', CANCELLED: 'info' }
const actionTitle: Record<string, string> = { APPROVE: '审批通过', RETURN: '退回', RESUBMIT: '修正后重新提交', START: '开始办理', PROGRESS: '记录进展', RESOLVE: '提交处理结果', CLOSE: '完成回访并办结', CANCEL: '取消转办', REASSIGN: '改派承办人' }
/** 已办结任务的 RETURN 语义是「退回重办」，其余场景为审批退回 */
function actionLabel(action: string) {
  if (action === 'RETURN' && detail.value?.task.status === 'RESOLVED') return '退回重办'
  return actionTitle[action]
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
function search() { keyword.value = keywordInput.value.trim(); page.value = 1; void load() }
function resetFilters() { status.value = ''; keywordInput.value = ''; mine.value = false; search() }
function resetCreate() {
  Object.assign(form, { taskType: 'CONSULTATION', title: '', description: '', priority: 'NORMAL', dueAt: localDateTime(new Date(Date.now() + 24 * 60 * 60 * 1000)), assigneeId: undefined })
}
function localDateTime(date: Date) { const pad = (n: number) => String(n).padStart(2, '0'); return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` }
async function openCreate() {
  resetCreate(); createVisible.value = true
  try { candidates.value = await getDutyTransferCandidates() } catch { candidates.value = [] }
}
async function submitCreate() {
  if (!form.assigneeId) return ElMessage.warning('请选择承办人')
  createLoading.value = true
  try { await createDutyTransfer({ taskType: form.taskType, title: form.title, description: form.description, priority: form.priority, dueAt: form.dueAt, assigneeId: form.assigneeId }); ElMessage.success('转接任务已提交审批'); createVisible.value = false; await load() }
  finally { createLoading.value = false }
}
async function openDetail(task: DutyTransferTask) {
  detailVisible.value = true; detailLoading.value = true
  try { detail.value = await getDutyTransfer(task.taskId) }
  finally { detailLoading.value = false }
}
function availableActions(task: DutyTransferTask) {
  const actions: string[] = []
  // 放开自审：具备审批权即可办理，不再排除发起人
  if (task.status === 'PENDING_APPROVAL' && canApprove.value) actions.push('APPROVE', 'RETURN')
  if (task.status === 'RETURNED' && canDispatch.value && isRequester(task)) actions.push('RESUBMIT')
  if (task.status === 'ASSIGNED' && canWork.value && isAssignee.value) actions.push('START')
  if (task.status === 'IN_PROGRESS' && canWork.value && isAssignee.value) actions.push('PROGRESS', 'RESOLVE')
  if (['ASSIGNED', 'IN_PROGRESS'].includes(task.status) && canDispatch.value) actions.push('REASSIGN')
  // 已办结但客户不满意可退回重办
  if (task.status === 'RESOLVED' && canDispatch.value) actions.push('CLOSE', 'RETURN')
  // 发起人可取消未闭环任务，有审批权限的人员也可代为取消
  if (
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
  actionLoading.value = true
  try {
    const editable = actionType.value === 'RESUBMIT'
    detail.value = await actDutyTransfer(task.taskId, {
      action: actionType.value,
      version: task.version,
      remark: actionRemark.value || undefined,
      resolution: actionResolution.value || undefined,
      customerFeedback: actionFeedback.value || undefined,
      satisfaction: actionType.value === 'CLOSE' ? satisfaction.value : undefined,
      title: editable ? actionForm.title : undefined,
      description: editable ? actionForm.description : undefined,
      priority: editable ? actionForm.priority : undefined,
      dueAt: editable && actionForm.dueAt ? actionForm.dueAt : undefined,
      assigneeId: (editable || actionType.value === 'REASSIGN') ? actionForm.assigneeId : undefined,
    })
    actionVisible.value = false; ElMessage.success('流程已更新'); await load()
  } finally { actionLoading.value = false }
}
async function cancelTask(task: DutyTransferTask) {
  try { await ElMessageBox.confirm(`确认取消“${task.title}”吗？取消后不再进入办理。`, '取消转办任务', { type: 'warning' }); await actDutyTransfer(task.taskId, { action: 'CANCEL', version: task.version, remark: '发起人取消任务' }); ElMessage.success('任务已撤回'); await load() } catch { /* user cancelled */ }
}
function statusText(value: string) { return statusLabels[value as DutyTransferStatus] || value }
function formatTime(value?: string | null) { return formatDateTime(value) }
function taskActionable(task: DutyTransferTask) { return availableActions(task).length > 0 }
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
onMounted(() => { void load() })
</script>

<template>
  <section class="transfer-panel">
    <div class="toolbar">
      <div class="filters">
        <el-input v-model="keywordInput" clearable placeholder="搜索任务编号、主题或内容" :prefix-icon="Search" @keyup.enter="search" />
        <el-select v-model="status" clearable placeholder="全部状态" @change="page = 1; load()">
          <el-option v-for="(label, key) in statusLabels" :key="key" :label="label" :value="key" />
        </el-select>
        <el-button type="primary" plain :icon="Search" @click="search">查询</el-button><el-button @click="resetFilters">重置</el-button>
        <el-checkbox v-model="mine" @change="page = 1; load()">只看我办理</el-checkbox>
        <el-button :icon="Refresh" circle title="刷新" @click="load" />
      </div>
      <el-button v-if="canDispatch" type="primary" :icon="Plus" @click="openCreate">新建转办</el-button>
    </div>
    <div class="hint"><el-icon><WarningFilled /></el-icon> 转办任务需审批后进入办理；逾期状态根据截止时间自动识别，完成回访后归档。</div>
    <el-table v-loading="loading" :data="tasks" row-key="taskId" stripe @row-click="openDetail">
      <el-table-column label="任务信息" min-width="250">
        <template #default="{ row }"><div class="task-title"><strong>{{ row.title }}</strong><el-tag size="small" effect="plain">{{ typeLabels[row.taskType] || row.taskType }}</el-tag></div><div class="subtext">{{ row.taskNo }} · {{ row.assigneeName }}</div></template>
      </el-table-column>
      <el-table-column label="优先级" width="100"><template #default="{ row }"><el-tag :type="row.priority === 'URGENT' ? 'danger' : row.priority === 'HIGH' ? 'warning' : 'info'" effect="light">{{ priorityLabels[row.priority] }}</el-tag></template></el-table-column>
      <el-table-column label="截止时间" width="160"><template #default="{ row }"><span :class="{ overdue: overdue(row) }"><el-icon v-if="overdue(row)"><Clock /></el-icon>{{ formatTime(row.dueAt) }}<small v-if="overdue(row)"> 已逾期</small></span></template></el-table-column>
      <el-table-column label="流程状态" width="120"><template #default="{ row }"><el-tag :type="statusType[row.status] as any" effect="light">{{ statusText(row.status) }}</el-tag></template></el-table-column>
      <el-table-column label="操作" width="140" fixed="right"><template #default="{ row }"><el-button link type="primary" @click.stop="openDetail(row)">查看流程</el-button><el-button v-if="['PENDING_APPROVAL','RETURNED','ASSIGNED','IN_PROGRESS'].includes(row.status) && (isRequester(row) || canApprove)" link type="danger" @click.stop="cancelTask(row)">取消</el-button></template></el-table-column>
      <template #empty><el-empty description="暂无转接任务，可从此处新建咨询或协调事项" :image-size="88" /></template>
    </el-table>
    <AppPagination v-model:page="page" v-model:page-size="size" :total="total" @change="load">
      共 {{ total }} 项转办任务
    </AppPagination>

    <el-dialog v-model="createVisible" title="新建转接咨诉任务" width="620px" destroy-on-close>
      <el-form label-width="96px"><el-form-item label="任务类型" required><el-radio-group v-model="form.taskType"><el-radio-button value="CONSULTATION">咨询转办</el-radio-button><el-radio-button value="COORDINATION">工作协调</el-radio-button><el-radio-button value="TRANSFER">事项转接</el-radio-button></el-radio-group></el-form-item>
        <el-form-item label="任务主题" required><el-input v-model="form.title" maxlength="120" show-word-limit /></el-form-item><el-form-item label="事项描述" required><el-input v-model="form.description" type="textarea" :rows="4" maxlength="2000" show-word-limit /></el-form-item>
        <el-form-item label="承办人" required><el-select v-model="form.assigneeId" class="wide" placeholder="选择有办理权限的本机构人员"><el-option v-for="person in candidates" :key="person.userId" :label="person.nickName" :value="person.userId" /></el-select></el-form-item>
        <el-form-item label="优先级" required><el-radio-group v-model="form.priority"><el-radio-button value="LOW">低</el-radio-button><el-radio-button value="NORMAL">普通</el-radio-button><el-radio-button value="HIGH">高</el-radio-button><el-radio-button value="URGENT">紧急</el-radio-button></el-radio-group></el-form-item>
        <el-form-item label="完成时限" required><el-date-picker v-model="form.dueAt" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss" format="YYYY-MM-DD HH:mm" class="wide" /></el-form-item>
      </el-form>
      <template #footer><el-button @click="createVisible = false">取消</el-button><el-button type="primary" :loading="createLoading" @click="submitCreate">提交审批</el-button></template>
    </el-dialog>

    <el-drawer v-model="detailVisible" title="转接任务详情" size="min(680px, 94vw)">
      <div v-if="detail" v-loading="detailLoading" class="detail"><div class="detail-head"><div><div class="eyebrow">{{ detail.task.taskNo }}</div><h2>{{ detail.task.title }}</h2></div><el-tag :type="statusType[detail.task.status] as any">{{ statusText(detail.task.status) }}</el-tag></div>
        <div class="detail-grid"><div><label>类别</label><b>{{ typeLabels[detail.task.taskType] }}</b></div><div><label>优先级</label><b>{{ priorityLabels[detail.task.priority] }}</b></div><div><label>承办人</label><b>{{ detail.task.assigneeName }}</b></div><div><label>完成时限</label><b :class="{ overdue: overdue(detail.task) }">{{ formatTime(detail.task.dueAt) }}</b></div></div>
        <div class="description"><label>事项描述</label><p>{{ detail.task.description }}</p></div>
        <div v-if="detail.task.approvalOpinion" class="note-box"><label>最近审批意见</label><p>{{ detail.task.approvalOpinion }}</p></div>
        <div v-if="detail.task.resolution" class="note-box"><label>处理结果</label><p>{{ detail.task.resolution }}</p></div>
        <div v-if="detail.task.customerFeedback" class="note-box"><label>客户反馈 · {{ detail.task.satisfaction }} 分</label><p>{{ detail.task.customerFeedback }}</p></div>
        <div class="timeline-title">流转记录</div><el-timeline><el-timeline-item v-for="item in detail.timeline" :key="item.logId" :timestamp="formatTime(item.createTime)" placement="top"><b>{{ item.actorName }} · {{ item.action }}</b><p>{{ item.remark || '状态更新' }}</p></el-timeline-item></el-timeline>
        <div v-if="taskActionable(detail.task)" class="detail-actions"><el-button v-for="action in availableActions(detail.task)" :key="action" :type="['APPROVE','RESOLVE','CLOSE'].includes(action) ? 'primary' : 'default'" @click="openAction(action)">{{ actionLabel(action) }}</el-button></div>
      </div>
      <el-empty v-else-if="!detailLoading" description="无法加载任务详情" />
    </el-drawer>

    <el-dialog v-model="actionVisible" :title="actionLabel(actionType)" width="480px" append-to-body>
      <el-form label-width="96px"><el-form-item v-if="['APPROVE','RETURN','PROGRESS'].includes(actionType)" :label="actionType === 'RETURN' ? '退回原因' : actionType === 'APPROVE' ? '审批意见' : '办理进展'" :required="true"><el-input v-model="actionRemark" type="textarea" :rows="3" maxlength="1200" /></el-form-item>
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
.transfer-panel{display:flex;flex:1;min-height:0;flex-direction:column;padding:14px 16px 10px}.toolbar,.filters,.pager,.task-title,.detail-head,.detail-actions{display:flex;align-items:center}.toolbar{justify-content:space-between;gap:12px;margin-bottom:10px}.filters{gap:8px}.filters :deep(.el-input){width:260px}.filters :deep(.el-select){width:140px}.hint{display:flex;align-items:center;gap:7px;margin-bottom:12px;padding:9px 12px;border-radius:6px;background:#f5f8fa;color:#667783;font-size:12px}.hint .el-icon{color:#d39a35}.task-title{gap:8px}.task-title strong{color:#263b4a;font-size:13px}.subtext{margin-top:5px;color:#82909a;font-size:12px}.overdue{color:#c45656}.overdue small{margin-left:5px;font-size:11px}.pager{justify-content:space-between;margin-top:12px;color:#80909b;font-size:12px}.wide{width:100%}.detail{padding:0 4px}.detail-head{justify-content:space-between;gap:12px}.detail-head h2{margin:5px 0 18px;color:#203847;font-size:20px}.eyebrow{color:#8a98a2;font-size:12px;letter-spacing:.04em}.detail-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px;padding:16px;background:#f6f9fa;border-radius: var(--r-card)}.detail-grid div,.description,.note-box{display:flex;flex-direction:column;gap:6px}.detail label,.description label,.note-box label{color:#87939b;font-size:12px}.detail-grid b{color:#344854;font-size:13px}.description,.note-box{margin-top:18px}.description p,.note-box p{margin:0;color:#52636d;line-height:1.7;white-space:pre-wrap}.note-box{padding:12px;border-left:3px solid #86a8bb;background:#f7f9fa}.timeline-title{margin:24px 0 16px;color:#344854;font-weight:600}.detail-actions{flex-wrap:wrap;gap:8px;padding-top:14px;border-top:1px solid #edf0f2}@media(max-width:760px){.toolbar,.filters{align-items:stretch;flex-direction:column}.filters :deep(.el-input),.filters :deep(.el-select){width:100%}.detail-grid{grid-template-columns:1fr 1fr}}
</style>
