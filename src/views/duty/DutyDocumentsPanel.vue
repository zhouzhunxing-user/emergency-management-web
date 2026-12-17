<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox, type UploadRequestOptions } from 'element-plus'
import {
  CircleCheck,
  CircleClose,
  Download,
  Plus,
  Refresh,
  Search,
  Share,
  Upload,
  View,
} from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import AppApprovalHistory from '@/components/common/AppApprovalHistory.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import { formatDateTime } from '@/utils/format'
import {
  acknowledgeDocument,
  approveDocument,
  archiveDocument,
  cancelDocument,
  createDocument,
  deleteDocument,
  distributeDocument,
  updateDocument,
  downloadDocumentAttachment,
  getDocument,
  getDocumentCandidates,
  pageDocuments,
  submitDocument,
  uploadDocumentAttachment,
  type DutyDocument,
} from '@/api/dutyDocument'
import { downloadBlob, exportCsvFile } from '@/utils/download'

const props = withDefaults(
  defineProps<{
    /** 内嵌模式：铺满页面主工作区，不弹抽屉；用于信息记录页一级「收发文」页签 */
    embedded?: boolean
    /** 内嵌模式的初始状态筛选（历史链接 ?documentStatus=） */
    initialStatus?: string
    /** 内嵌模式的初始「只看待我签收」筛选（历史链接 ?documentScope=ack） */
    initialAck?: boolean
  }>(),
  { embedded: false, initialStatus: '', initialAck: false },
)

const authStore = useAuthStore()
const visible = ref(false)
const loading = ref(false)
const rows = ref<DutyDocument[]>([])
const selected = ref<DutyDocument | null>(null)
const candidates = ref<{ userId: number; nickName: string }[]>([])
const filter = reactive({ keyword: '', type: '', status: '', ack: false })
const formVisible = ref(false)
const editingId = ref<number | null>(null)
const distributeVisible = ref(false)
const selectedRecipients = ref<number[]>([])
const docPage = ref(1)
const docPageSize = ref(20)
const docTotal = ref(0)

const form = reactive({
  documentNo: '',
  documentType: 'INCOMING' as 'INCOMING' | 'OUTGOING',
  category: '综合文件',
  title: '',
  content: '',
  confidentiality: 'INTERNAL',
  retentionUntil: '',
})
const label: Record<string, string> = {
  DRAFT: '草稿',
  CANCELLED: '已撤销',
  PENDING_APPROVAL: '待审批',
  APPROVED: '已批准',
  RETURNED: '已退回',
  DISTRIBUTED: '传阅中',
  ARCHIVED: '已归档',
  INCOMING: '收文',
  OUTGOING: '发文',
  CREATE: '登记',
  SUBMIT: '提交审批',
  APPROVE: '审批通过',
  RETURN: '审批退回',
  DISTRIBUTE: '分发',
  ACKNOWLEDGE: '签收',
  ARCHIVE: '归档',
  UPDATE: '编辑',
  CANCEL: '撤销',
}
const currentUserId = computed(() => authStore.userInfo?.user.userId)
const canCreateDoc = computed(
  () => !authStore.readOnly && authStore.hasPermission('emg:duty:document:create'),
)
const canApproveDoc = computed(
  () => !authStore.readOnly && authStore.hasPermission('emg:duty:document:approve'),
)
const canDistributeDoc = computed(
  () => !authStore.readOnly && authStore.hasPermission('emg:duty:document:distribute'),
)
const isCreator = computed(() => !!selected.value && selected.value.createBy === currentUserId.value)
const pendingRecipients = computed(
  () => selected.value?.recipients?.filter((r) => !r.receivedAt) ?? [],
)
const signingRecipient = computed(() =>
  pendingRecipients.value.find((r) => r.userId === currentUserId.value),
)
const canSubmit = computed(
  () =>
    canCreateDoc.value &&
    isCreator.value &&
    ['DRAFT', 'RETURNED'].includes(selected.value?.status ?? ''),
)
const canApprove = computed(
  () => canApproveDoc.value && selected.value?.status === 'PENDING_APPROVAL',
)
const canDistribute = computed(
  () => canDistributeDoc.value && selected.value?.status === 'APPROVED',
)
const canArchive = computed(
  () =>
    canDistributeDoc.value && ['APPROVED', 'DISTRIBUTED'].includes(selected.value?.status ?? ''),
)
const canEditDoc = computed(
  () =>
    canCreateDoc.value &&
    isCreator.value &&
    ['DRAFT', 'RETURNED'].includes(selected.value?.status ?? ''),
)
const canDeleteDoc = computed(
  () =>
    !authStore.readOnly &&
    authStore.hasPermission('emg:duty:document:delete') &&
    ['DRAFT', 'RETURNED', 'CANCELLED'].includes(selected.value?.status ?? ''),
)
const canExportDoc = computed(() => authStore.hasPermission('emg:duty:document:export'))
const canAttach = computed(
  () =>
    !authStore.readOnly &&
    authStore.hasPermission('emg:duty:document:attachment') &&
    isCreator.value &&
    ['DRAFT', 'RETURNED'].includes(selected.value?.status ?? ''),
)

function resetFilter() {
  filter.keyword = ''
  filter.type = ''
  filter.status = ''
  filter.ack = false
  void load()
}

async function fetchPage() {
  loading.value = true
  try {
    const res = await pageDocuments({
      keyword: filter.keyword,
      type: filter.type,
      status: filter.status,
      ack: filter.ack,
      page: docPage.value,
      size: docPageSize.value,
    })
    rows.value = res.records
    docTotal.value = res.total
  } finally {
    loading.value = false
  }
}

function load() {
  if (docPage.value !== 1) {
    docPage.value = 1
    return
  }
  void fetchPage()
}

watch([docPage, docPageSize], () => {
  void fetchPage()
})

watch(
  () => authStore.scopeVersion,
  () => {
    visible.value = false
    selected.value = null
    formVisible.value = false
    distributeVisible.value = false
    docPage.value = 1
    void fetchPage()
  },
)

async function detail(id: number) {
  selected.value = await getDocument(id)
}

/**
 * 打开收发文：兼容旧抽屉调用，也支持内嵌模式直接应用筛选。
 *
 * @param options 状态 / 待我签收筛选
 */
async function open(options?: { status?: string; ack?: boolean }) {
  visible.value = true
  filter.status = options?.status ?? props.initialStatus ?? ''
  filter.ack = options?.ack === true || (options == null && props.initialAck)
  await load()
  if (canDistributeDoc.value) {
    getDocumentCandidates()
      .then((v) => (candidates.value = v))
      .catch(() => {})
  }
}

/** 内嵌模式「登记收发文」主按钮入口 */
function openCreate() {
  if (!canCreateDoc.value) return
  visible.value = true
  void load()
  openFormForCreate()
}

function resetForm() {
  Object.assign(form, {
    documentNo: '',
    documentType: 'INCOMING',
    category: '综合文件',
    title: '',
    content: '',
    confidentiality: 'INTERNAL',
    retentionUntil: '',
  })
}

function openFormForCreate() {
  editingId.value = null
  resetForm()
  formVisible.value = true
}

function openFormForEdit() {
  if (!selected.value) return
  editingId.value = selected.value.documentId
  Object.assign(form, {
    documentNo: selected.value.documentNo,
    documentType: selected.value.documentType,
    category: selected.value.category,
    title: selected.value.title,
    content: selected.value.content,
    confidentiality: selected.value.confidentiality,
    retentionUntil:
      (selected.value as unknown as { retentionUntil?: string }).retentionUntil || '',
  })
  formVisible.value = true
}

async function cancelDoc() {
  if (!selected.value) return
  try {
    await ElMessageBox.confirm(
      `确认删除/撤销《${selected.value.title}》？撤销后不可恢复。`,
      '撤销确认',
      { type: 'warning' },
    )
  } catch {
    return
  }
  await cancelDocument(selected.value.documentId, selected.value.version)
  ElMessage.success('已撤销')
  selected.value = null
  await load()
}

async function create() {
  if (editingId.value) {
    await updateDocument(editingId.value, selected.value?.version ?? 0, {
      ...form,
      retentionUntil: form.retentionUntil || null,
    })
    ElMessage.success('已保存修改')
    formVisible.value = false
    editingId.value = null
    await detail(selected.value!.documentId)
    await load()
    return
  }
  await createDocument({ ...form, retentionUntil: form.retentionUntil || null } as never)
  ElMessage.success('已登记收发文')
  formVisible.value = false
  resetForm()
  await load()
}

async function submit() {
  if (!selected.value) return
  await submitDocument(selected.value.documentId, selected.value.version)
  ElMessage.success('已提交审批')
  await detail(selected.value.documentId)
  await load()
}

async function approval(ok: boolean) {
  if (!selected.value) return
  const { value } = await ElMessageBox.prompt('填写审批意见', '收发文审批', {
    inputPattern: /\S+/,
    inputErrorMessage: '请填写意见',
  })
  await approveDocument(selected.value.documentId, selected.value.version, ok, value)
  ElMessage.success(ok ? '审批通过' : '已退回')
  await detail(selected.value.documentId)
  await load()
}

async function distribute() {
  if (!selected.value) return
  selectedRecipients.value = []
  distributeVisible.value = true
  if (!candidates.value.length) candidates.value = await getDocumentCandidates()
}

async function confirmDistribute() {
  if (!selected.value || !selectedRecipients.value.length) {
    ElMessage.warning('请选择至少一位接收人')
    return
  }
  const id = selected.value.documentId
  await distributeDocument(id, selected.value.version, selectedRecipients.value)
  distributeVisible.value = false
  ElMessage.success('已分发')
  await detail(id)
  await load()
}

async function ack() {
  if (!selected.value) return
  await acknowledgeDocument(selected.value.documentId, '已阅')
  await detail(selected.value.documentId)
  await load()
}

async function archive() {
  if (!selected.value) return
  try {
    await ElMessageBox.confirm('归档后公文将永久只读，确认归档？', '归档确认', {
      type: 'warning',
    })
  } catch {
    return
  }
  await archiveDocument(selected.value.documentId, selected.value.version)
  ElMessage.success('已归档')
  await detail(selected.value.documentId)
  await load()
}

async function removeDoc() {
  const doc = selected.value
  if (!doc) return
  try {
    await ElMessageBox.confirm(
      `确认删除收发文「${doc.title}」？删除后将无法恢复。`,
      '删除确认',
      { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await deleteDocument(doc.documentId, doc.version)
    selected.value = null
    ElMessage.success('已删除收发文')
    await load()
  } catch {
    /* 统一提示 */
  }
}

async function uploadDocAttachment(options: UploadRequestOptions) {
  if (!selected.value) return
  selected.value = await uploadDocumentAttachment(
    selected.value.documentId,
    options.file as globalThis.File,
  )
  ElMessage.success('附件已上传')
}

async function downloadDocAttachment(id: number, name: string) {
  const blob = await downloadDocumentAttachment(id)
  downloadBlob(blob, name)
}

function exportDocuments() {
  const header = ['文号', '类型', '分类', '主题', '密级', '状态', '登记人ID', '登记时间']
  const lines = rows.value.map((row) => [
    row.documentNo,
    label[row.documentType],
    row.category,
    row.title,
    label[row.confidentiality] || row.confidentiality,
    label[row.status] || row.status,
    String(row.createBy),
    row.createTime,
  ])
  exportCsvFile(header, lines, `收发文-${new Date().toISOString().slice(0, 10)}.csv`)
}

/** 父级刷新（页头刷新按钮）直接重拉当前页与详情 */
async function refresh() {
  await load()
  if (selected.value) await detail(selected.value.documentId).catch(() => {})
}

onMounted(() => {
  if (props.embedded) {
    visible.value = true
    filter.status = props.initialStatus
    filter.ack = props.initialAck
    void load()
  }
})

defineExpose({ open, openCreate, refresh })
</script>

<template>
  <component
    :is="embedded ? 'section' : 'el-drawer'"
    v-bind="
      embedded
        ? { class: 'document-embedded' }
        : {
            modelValue: visible,
            'onUpdate:modelValue': (value: boolean) => (visible = value),
            title: '收发文中心',
            size: 'var(--drawer-lg)',
            destroyOnClose: true,
          }
    "
  >
    <div v-if="embedded || visible" class="document-layout">
      <section class="document-list">
        <div class="filters">
          <el-input
            v-model="filter.keyword"
            placeholder="搜索文号或主题"
            clearable
            @keyup.enter="load"
          />
          <el-select v-model="filter.type" clearable placeholder="收/发文">
            <el-option label="收文" value="INCOMING" />
            <el-option label="发文" value="OUTGOING" />
          </el-select>
          <el-select v-model="filter.status" clearable placeholder="状态">
            <el-option
              v-for="(v, k) in {
                DRAFT: '草稿',
                CANCELLED: '已撤销',
                PENDING_APPROVAL: '待审批',
                APPROVED: '已批准',
                RETURNED: '已退回',
                DISTRIBUTED: '传阅中',
                ARCHIVED: '已归档',
              }"
              :key="k"
              :label="v"
              :value="k"
            />
          </el-select>
          <el-button type="primary" plain :icon="Search" @click="load">查询</el-button>
          <el-button @click="resetFilter">重置</el-button>
          <el-button :icon="Refresh" circle title="刷新" @click="refresh" />
          <el-button v-if="canExportDoc" :icon="Download" @click="exportDocuments">导出</el-button>
          <el-checkbox v-model="filter.ack" @change="load">只看待我签收</el-checkbox>
          <el-button v-if="canCreateDoc && !embedded" type="primary" :icon="Plus" @click="openFormForCreate"
            >登记</el-button
          >
        </div>
        <el-table
          v-loading="loading"
          :data="rows"
          height="100%"
          highlight-current-row
          @row-click="(r: DutyDocument) => detail(r.documentId)"
        >
          <el-table-column prop="documentNo" label="文号" min-width="150" />
          <el-table-column prop="documentType" label="类型" width="75">
            <template #default="s">{{ label[s.row.documentType] }}</template>
          </el-table-column>
          <el-table-column prop="title" label="主题" min-width="180" show-overflow-tooltip />
          <el-table-column prop="status" label="状态" width="90">
            <template #default="s">
              <el-tag>{{ label[s.row.status] || s.row.status }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="签收" width="80">
            <template #default="s">{{ s.row.receivedCount || 0 }}/{{ s.row.recipientCount || 0 }}</template>
          </el-table-column>
        </el-table>
        <AppPagination v-model:page="docPage" v-model:page-size="docPageSize" :total="docTotal" />
      </section>
      <aside v-if="selected" class="document-detail">
        <div class="detail-head">
          <div>
            <el-tag effect="light">{{ label[selected.documentType] }}</el-tag>
            <h3>{{ selected.title }}</h3>
            <small>{{ selected.documentNo }} · {{ label[selected.status] }}</small>
          </div>
          <el-button :icon="View" title="刷新详情" @click="detail(selected.documentId)" />
        </div>
        <p class="content">{{ selected.content || '正文内容在登记时录入。' }}</p>
        <div class="actions">
          <div class="actions-main">
            <el-button v-if="canSubmit" type="primary" @click="submit">提交审批</el-button>
            <template v-if="canApprove">
              <el-button type="success" :icon="CircleCheck" @click="approval(true)">审批通过</el-button>
              <el-button type="warning" :icon="CircleClose" @click="approval(false)">退回修改</el-button>
            </template>
            <el-button v-if="canDistribute" :icon="Share" @click="distribute">分发传阅</el-button>
            <el-button
              v-if="selected.status === 'DISTRIBUTED' && signingRecipient"
              type="success"
              @click="ack"
              >签收（当前账号）</el-button
            >
            <el-button v-if="canArchive" type="success" :disabled="pendingRecipients.length > 0" @click="archive"
              >归档</el-button
            >
          </div>
          <div class="actions-sub">
            <el-button v-if="canEditDoc" link type="primary" @click="openFormForEdit">编辑</el-button>
            <el-button v-if="canEditDoc" link type="danger" @click="cancelDoc">撤销</el-button>
            <el-button v-if="canDeleteDoc" link type="danger" @click="removeDoc">删除</el-button>
          </div>
        </div>
        <span v-if="canArchive && pendingRecipients.length" class="doc-hint"
          >还有 {{ pendingRecipients.length }} 人未签收，签收后才能归档</span
        >

        <section class="app-drawer-section">
          <div class="app-drawer-section__head">
            <h4 class="app-drawer-section__title">附件（{{ selected.attachments?.length || 0 }}）</h4>
            <el-upload v-if="canAttach" :show-file-list="false" :http-request="uploadDocAttachment">
              <el-button size="small" :icon="Upload">上传附件</el-button>
            </el-upload>
          </div>
          <div v-if="!selected.attachments?.length" class="app-inline-empty">暂无附件</div>
          <div v-else class="app-attachment-chips">
            <div v-for="file in selected.attachments" :key="file.attachmentId" class="app-attachment-chip">
              <span class="app-attachment-chip__name">{{ file.fileName }}</span>
              <el-button link type="primary" size="small" @click="downloadDocAttachment(file.attachmentId, file.fileName)"
                >下载</el-button
              >
            </div>
          </div>
        </section>

        <section class="app-drawer-section">
          <div class="app-drawer-section__head">
            <h4 class="app-drawer-section__title">版本记录（{{ selected.versions?.length || 0 }}）</h4>
          </div>
          <el-table v-if="selected.versions?.length" :data="selected.versions" size="small">
            <el-table-column prop="version" label="版本" width="70" />
            <el-table-column label="状态" width="90">
              <template #default="s">{{ label[s.row.status] || s.row.status }}</template>
            </el-table-column>
            <el-table-column prop="title" label="标题" min-width="150" />
            <el-table-column prop="changeName" label="操作人" width="90" />
            <el-table-column label="时间" width="150">
              <template #default="s">{{ formatDateTime(s.row.createTime) }}</template>
            </el-table-column>
          </el-table>
          <div v-else class="app-inline-empty">暂无版本记录</div>
        </section>

        <section class="app-drawer-section">
          <div class="app-drawer-section__head">
            <h4 class="app-drawer-section__title">传阅签收（{{ selected.recipients?.length || 0 }}）</h4>
          </div>
          <div v-if="!selected.recipients?.length" class="app-inline-empty">尚未分发</div>
          <div v-for="r in selected.recipients" :key="r.userId" class="recipient">
            <span>{{ r.userName }}</span>
            <el-tag effect="light" :type="r.receivedAt ? 'success' : 'warning'">{{
              r.receivedAt ? '已签收' : '待签收'
            }}</el-tag>
          </div>
        </section>

        <section class="app-drawer-section">
          <div class="app-drawer-section__head">
            <h4 class="app-drawer-section__title">流转记录（{{ selected.timeline?.length || 0 }}）</h4>
          </div>
          <div v-if="!selected.timeline?.length" class="app-inline-empty">暂无流转记录</div>
          <div v-else class="app-compact-timeline">
            <el-timeline>
              <el-timeline-item v-for="(t, i) in selected.timeline" :key="i">
                <div class="log-head">
                  <b>{{ label[t.action] || t.action }} · {{ t.actorName }}</b>
                  <span class="log-time">{{ formatDateTime(t.createTime) }}</span>
                </div>
                <p v-if="t.remark" class="log-remark">{{ t.remark }}</p>
              </el-timeline-item>
            </el-timeline>
          </div>
        </section>

        <section class="app-drawer-section">
          <el-collapse>
            <el-collapse-item title="审批留痕" name="approval">
              <AppApprovalHistory
                biz-type="DUTY_DOCUMENT"
                :biz-id="selected.documentId"
                empty-text="暂无审批留痕"
              />
            </el-collapse-item>
          </el-collapse>
        </section>
      </aside>
      <el-empty v-else class="document-detail" description="选择一份文件查看流转详情" />
    </div>
    <el-dialog
      v-model="distributeVisible"
      title="分发收发文"
      width="480px"
      append-to-body
    >
      <el-select
        v-model="selectedRecipients"
        multiple
        filterable
        collapse-tags
        placeholder="选择本机构接收人员"
        style="width: 100%"
      >
        <el-option v-for="u in candidates" :key="u.userId" :label="u.nickName" :value="u.userId" />
      </el-select>
      <template #footer>
        <el-button @click="distributeVisible = false">取消</el-button>
        <el-button type="primary" @click="confirmDistribute">确认分发</el-button>
      </template>
    </el-dialog>
    <el-dialog
      v-model="formVisible"
      :title="editingId ? '编辑收发文' : '登记收发文'"
      width="640px"
      append-to-body
      @close="editingId = null"
    >
      <el-form label-position="top">
        <el-form-item label="收/发文">
          <el-radio-group v-model="form.documentType">
            <el-radio-button value="INCOMING">收文</el-radio-button>
            <el-radio-button value="OUTGOING">发文</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item label="文号" required><el-input v-model="form.documentNo" maxlength="80" /></el-form-item>
        <el-form-item label="分类" required><el-input v-model="form.category" maxlength="40" /></el-form-item>
        <el-form-item label="主题" required><el-input v-model="form.title" maxlength="200" /></el-form-item>
        <el-form-item label="密级">
          <el-select v-model="form.confidentiality">
            <el-option label="公开" value="PUBLIC" />
            <el-option label="内部" value="INTERNAL" />
            <el-option label="秘密" value="CONFIDENTIAL" />
          </el-select>
        </el-form-item>
        <el-form-item label="正文摘要" required>
          <el-input v-model="form.content" type="textarea" :rows="5" />
        </el-form-item>
        <el-form-item label="保留至">
          <el-date-picker v-model="form.retentionUntil" type="date" value-format="YYYY-MM-DD" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="formVisible = false">取消</el-button>
        <el-button type="primary" @click="create">{{ editingId ? '保存修改' : '保存草稿' }}</el-button>
      </template>
    </el-dialog>
  </component>
</template>
<style scoped>
.document-layout {
  display: grid;
  grid-template-columns: minmax(520px, 1.2fr) minmax(330px, 0.8fr);
  gap: 18px;
  height: 100%;
  min-height: 500px;
}

.document-embedded {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  padding: 0 16px;
}

.document-embedded .document-layout {
  flex: 1;
  min-height: 0;
  padding-top: 12px;
}

.document-list {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  gap: 8px;
}

.document-list :deep(.el-table) {
  flex: 1;
  min-height: 0;
}

.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.filters .el-input {
  max-width: 220px;
}

.filters .el-select {
  width: 120px;
}

.document-detail {
  border-left: 1px solid var(--el-border-color-lighter);
  padding: 4px 0 0 18px;
  overflow: auto;
}

.detail-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.detail-head h3 {
  margin: 12px 0 6px;
}

.detail-head small {
  color: var(--el-text-color-secondary);
}

.content {
  white-space: pre-wrap;
  line-height: 1.8;
  padding: 12px;
  background: var(--el-fill-color-light);
  border-radius: 6px;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 14px 0 6px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line-3);
}

.actions-main,
.actions-sub {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.actions-main .el-button + .el-button,
.actions-sub .el-button + .el-button {
  margin-left: 0;
}

.recipient {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 0;
  border-bottom: 1px solid var(--line-3);
}

.recipient:last-child {
  border-bottom: 0;
}

.doc-hint {
  display: block;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 18px;
  margin-bottom: 4px;
}

@media (max-width: 900px) {
  .document-layout {
    display: block;
  }

  .document-detail {
    border-left: 0;
    padding: 20px 0;
  }
}
</style>
