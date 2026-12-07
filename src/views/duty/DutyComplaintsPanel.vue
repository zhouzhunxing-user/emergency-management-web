<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Refresh, Search } from '@element-plus/icons-vue'
import AppPagination from '@/components/common/AppPagination.vue'
import {
  actOnComplaint,
  complaintActions,
  complaintStatuses,
  getComplaint,
  getComplaintCandidates,
  listComplaints,
  type Complaint,
  type ComplaintAction,
  type ComplaintCandidate,
  type ComplaintDetail,
} from '@/api/dutyComplaint'
import { formatDateTime } from '@/utils/format'
import { useAuthStore } from '@/stores/auth'

const props = defineProps<{ focus?: string }>()
const router = useRouter()
const auth = useAuthStore()
const rows = ref<Complaint[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = 20
const status = ref('')
const keywordInput = ref('')
const keyword = ref('')
const mine = ref(false)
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
const canDispatch = computed(
  () => !auth.readOnly && auth.hasPermission('emg:duty:complaint:dispatch'),
)
const canWork = computed(
  () =>
    !auth.readOnly &&
    auth.hasPermission('emg:duty:complaint:work') &&
    auth.userInfo?.user.userId === detail.value?.ticket.assigneeId,
)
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
    const result = await listComplaints(
      page.value,
      pageSize,
      status.value || '',
      keyword.value,
      mine.value,
    )
    if (id !== listRequest) return
    rows.value = result.records
    total.value = result.total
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
  keywordInput.value = ''
  keyword.value = ''
  page.value = 1
  void load()
}
async function loadDetail(id: number) {
  const token = ++detailRequest
  detailLoading.value = true
  try {
    const data = await getComplaint(id)
    if (token === detailRequest && drawer.value) detail.value = data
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
  drawer.value = true
  void loadDetail(row.complaintId)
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
function openRecord(id: number) {
  void router.push({ path: '/duty/records', query: { recordId: String(id) } })
}
function syncFocus() {
  if (props.focus) keywordInput.value = props.focus
  search()
}
watch(() => props.focus, syncFocus)
watch(
  () => auth.scopeVersion,
  () => {
    drawer.value = false
    detail.value = undefined
    lookupCode.value = ''
    ++detailRequest
    resetAction()
    rows.value = []
    total.value = 0
    search()
  },
)
onMounted(syncFocus)
</script>

<template>
  <section class="complaints-panel">
    <div class="complaint-intro">
      <div>
        <strong>投诉工单</strong>
        <p>来电登记选择「投诉」即生成工单。处理进展在这里记录，原始受理内容可追溯至信息台账。</p>
      </div>
      <RouterLink to="/complaints/progress" target="_blank" rel="noopener"
        >投诉人进度查询 ↗</RouterLink
      >
    </div>
    <div class="filters">
      <el-select
        v-model="status"
        aria-label="工单状态"
        clearable
        placeholder="全部状态"
        style="width: 132px"
        @change="search"
      >
        <el-option
          v-for="(label, value) in complaintStatuses"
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
        style="width: 245px"
        @keyup.enter="search"
        @clear="search"
      />
      <el-checkbox v-model="mine" @change="search">仅看我承办</el-checkbox>
      <el-button type="primary" plain :icon="Search" @click="search">查询</el-button><el-button @click="resetFilters">重置</el-button>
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
        <el-table-column label="投诉事项" min-width="220" show-overflow-tooltip>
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
        <el-table-column label="受理时间" width="155"
          ><template #default="{ row }">{{
            formatDateTime(row.complaintTime)
          }}</template></el-table-column
        >
        <el-table-column label="当前进度" width="106">
          <template #default="{ row }"
            ><el-tag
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
        <el-table-column label="承办人" width="110"
          ><template #default="{ row }">{{ row.assigneeName || '—' }}</template></el-table-column
        >
        <el-table-column label="操作" width="100" fixed="right">
          <template #default="{ row }"
            ><el-button link type="primary" @click="open(row)">打开工单</el-button></template
          >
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

    <el-drawer
      v-model="drawer"
      title="投诉工单详情"
      size="min(620px, 100vw)"
      :close-on-click-modal="false"
      :before-close="
        (done: () => void) => {
          if (!saving) done()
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
            <el-tag>{{ complaintStatuses[detail.ticket.status] }}</el-tag>
          </div>
          <el-descriptions :column="1" border>
            <el-descriptions-item label="投诉时间">{{
              formatDateTime(detail.ticket.complaintTime)
            }}</el-descriptions-item>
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
          <div class="ticket-actions">
            <el-button
              v-for="(item, index) in availableActions"
              :key="item"
              :type="index === 0 ? 'primary' : 'default'"
              :disabled="saving"
              @click="selectAction(item)"
            >
              {{
                item === 'ASSIGN' && detail.ticket.assigneeId ? '改派承办' : complaintActions[item]
              }}
            </el-button>
            <el-button v-if="canDispatch" :disabled="saving" @click="issueLookup"
              >签发查询码</el-button
            >
            <el-button
              v-if="auth.hasPermission('emg:duty:record:list')"
              link
              type="primary"
              @click="openRecord(detail.ticket.recordId)"
              >查看信息记录</el-button
            >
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
          <h4>处理流水</h4>
          <el-timeline>
            <el-timeline-item
              v-for="event in detail.timeline"
              :key="event.logId"
              :timestamp="formatDateTime(event.createTime)"
            >
              <strong>{{ complaintActions[event.action] }}</strong> · {{ event.actorName }}
              <span v-if="event.action === 'ASSIGN'"> → {{ event.assigneeName }}</span>
              <div v-if="event.remark" class="subtle long-text">{{ event.remark }}</div>
            </el-timeline-item>
          </el-timeline>
        </template>
        <el-empty v-else-if="!detailLoading" description="无法读取工单" />
      </div>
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
  padding: 12px 16px;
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
  margin: 4px 0 0;
  color: #64748b;
  font-size: 13px;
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
.complaint-table {
  flex: 1;
  min-height: 230px;
  padding: 0 16px;
}
.pagination {
  border-top: 1px solid var(--line-2);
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
.lookup-box {
  padding: 14px;
  border: 1px solid #e2e8f0;
  border-radius: var(--r-card);
  background: #f8fafc;
}
.lookup-box {
  display: grid;
  gap: 8px;
  margin-bottom: 12px;
}
@media (max-width: 900px) {
  .complaint-table {
    height: 410px;
    flex: auto;
  }
}
</style>
