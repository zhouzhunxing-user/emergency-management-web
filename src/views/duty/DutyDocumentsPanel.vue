<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Download, Search, Upload } from '@element-plus/icons-vue'
import {
  acknowledgeDocument,
  acknowledgeOrgDocument,
  archiveDocument,
  cancelDocument,
  createDocument,
  deleteDocument,
  distributeDocument,
  downloadDocumentAttachment,
  getDocument,
  getDocumentCandidates,
  getDocumentOrgOptions,
  pageDocuments,
  submitDocument,
  updateDocument,
  uploadDocumentAttachment,
  type DutyDocument,
} from '@/api/dutyDocument'
import AppApprovalPanel from '@/components/common/AppApprovalPanel.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import { useDictOptions } from '@/composables/useDictOptions'
import { useAuthStore } from '@/stores/auth'
import { downloadBlob, exportCsvFile } from '@/utils/download'
import { formatDateTime } from '@/utils/format'

const props = withDefaults(
  defineProps<{
    embedded?: boolean
    initialStatus?: string
    initialAck?: boolean
  }>(),
  {
    embedded: false,
    initialStatus: '',
    initialAck: false,
  },
)

const route = useRoute()
const authStore = useAuthStore()
const readOnly = computed(() => authStore.readOnly)
const currentUserId = computed(() => authStore.userInfo?.user?.userId)

const canCreate = computed(() => !readOnly.value && authStore.hasPermission('emg:duty:document:create'))
const canDistribute = computed(() => !readOnly.value && authStore.hasPermission('emg:duty:document:distribute'))
// 后端归档接口 POST /emgDutyDocument/{id}/archive 校验 emg:duty:document:distribute 权限
const canArchive = computed(() => canDistribute.value)
const canDeletePerm = computed(() => !readOnly.value && authStore.hasPermission('emg:duty:document:delete'))
const canAttachPerm = computed(() => !readOnly.value && authStore.hasPermission('emg:duty:document:attachment'))
const canExportDoc = computed(() => authStore.hasPermission('emg:duty:document:export'))

const loading = ref(false)
const detailLoading = ref(false)
const saving = ref(false)
const acting = ref(false)
const uploading = ref(false)

const rows = ref<DutyDocument[]>([])
const total = ref(0)
const candidates = ref<{ userId: number; nickName: string }[]>([])
const orgOptions = ref<{ orgId: number; orgName: string }[]>([])
const { dictOptions, loadDictOptions } = useDictOptions(['emg_duty_doc_category'])

const query = reactive({
  keyword: '',
  type: '',
  status: props.initialStatus || '',
  ack: Boolean(props.initialAck),
  page: 1,
  size: 20,
})

// 详情抽屉
const drawerOpen = ref(false)
const active = ref<DutyDocument | null>(null)
const detailTab = ref<'approval' | 'recipients' | 'attachments' | 'versions'>('approval')
const approvalPanelRef = ref<InstanceType<typeof AppApprovalPanel>>()

// 新建/编辑弹窗
const formOpen = ref(false)
const editingId = ref<number | null>(null)
const editingVersion = ref(0)
const form = reactive({
  documentNo: '',
  documentType: 'INCOMING' as 'INCOMING' | 'OUTGOING',
  category: '通知公告',
  title: '',
  counterpartyMode: 'external' as 'org' | 'external',
  counterpartyOrgId: undefined as number | undefined,
  counterpartyUnit: '',
  docDate: '',
  confidentiality: 'INTERNAL' as 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL',
  retentionUntil: '',
  content: '',
})

// 分发弹窗
const distributeOpen = ref(false)
const distributeDoc = ref<DutyDocument | null>(null)
const distributeMode = ref<'internal' | 'org'>('internal')
const selectedRecipients = ref<number[]>([])
const selectedTargetOrgs = ref<number[]>([])

// 签收弹窗
const ackOpen = ref(false)
const ackDoc = ref<DutyDocument | null>(null)
const ackRemark = ref('')

// 跨机构收文签收弹窗
const orgAckOpen = ref(false)
const orgAckRemark = ref('')

const statusLabels: Record<string, string> = {
  DRAFT: '草稿',
  PENDING_APPROVAL: '待审批',
  RETURNED: '已退回',
  APPROVED: '已审批',
  DISTRIBUTED: '已分发',
  ARCHIVED: '已归档',
  CANCELLED: '已撤销',
}

const confidentialityLabels: Record<string, string> = {
  PUBLIC: '公开',
  INTERNAL: '内部',
  CONFIDENTIAL: '秘密',
}

const actionLabels: Record<string, string> = {
  CREATE: '登记',
  UPDATE: '编辑',
  SUBMIT: '提交审批',
  APPROVE: '审批通过',
  RETURN: '审批退回',
  WITHDRAW: '撤回提交',
  DISTRIBUTE: '分发传阅',
  ACKNOWLEDGE: '确认签收',
  ACKNOWLEDGE_ORG: '确认跨机构签收',
  ARCHIVE: '归档',
  CANCEL: '撤销',
}

function statusTagType(status: string): 'info' | 'warning' | 'danger' | 'success' | 'primary' {
  if (status === 'PENDING_APPROVAL') return 'warning'
  if (status === 'RETURNED') return 'danger'
  if (status === 'APPROVED' || status === 'ARCHIVED') return 'success'
  if (status === 'DISTRIBUTED') return 'primary'
  return 'info'
}

function isOwner(doc: DutyDocument) {
  return doc.createBy === currentUserId.value
}

function canEditDoc(doc: DutyDocument) {
  return canCreate.value && isOwner(doc) && ['DRAFT', 'RETURNED'].includes(doc.status)
}

function canDeleteDoc(doc: DutyDocument) {
  return canDeletePerm.value && ['DRAFT', 'RETURNED', 'CANCELLED'].includes(doc.status)
}

function canAttachDoc(doc: DutyDocument) {
  return canAttachPerm.value && isOwner(doc) && ['DRAFT', 'RETURNED'].includes(doc.status)
}

const myPendingReceipt = computed(() => {
  if (!active.value || active.value.status !== 'DISTRIBUTED') return false
  return Boolean(
    active.value.recipients?.some((r) => r.userId === currentUserId.value && !r.receivedAt),
  )
})

const allReceived = computed(() => {
  if (!active.value) return false
  const list = active.value.recipients || []
  return list.every((r) => Boolean(r.receivedAt))
})

async function load(resetPage = false) {
  if (resetPage) query.page = 1
  loading.value = true
  try {
    const res = await pageDocuments({
      keyword: query.keyword.trim() || undefined,
      type: query.type || undefined,
      status: query.status || undefined,
      ack: query.ack,
      page: query.page,
      size: query.size,
    })
    rows.value = res.records || []
    total.value = res.total || 0
  } finally {
    loading.value = false
  }
}

async function openDetail(id: number) {
  drawerOpen.value = true
  detailLoading.value = true
  try {
    active.value = await getDocument(id)
  } finally {
    detailLoading.value = false
  }
}

async function refreshActiveAndList() {
  await load(false)
  if (active.value) {
    active.value = await getDocument(active.value.documentId)
    await approvalPanelRef.value?.refresh()
  }
}

function resetFilters() {
  query.keyword = ''
  query.type = ''
  query.status = ''
  query.ack = false
  void load(true)
}

async function loadOrgOptions() {
  if (orgOptions.value.length) return
  try {
    orgOptions.value = await getDocumentOrgOptions()
  } catch {
    orgOptions.value = []
  }
}

function openCreate() {
  editingId.value = null
  editingVersion.value = 0
  Object.assign(form, {
    documentNo: '',
    documentType: 'INCOMING',
    category: '通知公告',
    title: '',
    counterpartyMode: 'external',
    counterpartyOrgId: undefined,
    counterpartyUnit: '',
    docDate: '',
    confidentiality: 'INTERNAL',
    retentionUntil: '',
    content: '',
  })
  void loadDictOptions()
  void loadOrgOptions()
  formOpen.value = true
}

async function openEdit(doc: DutyDocument) {
  const full = doc.content !== undefined ? doc : await getDocument(doc.documentId)
  editingId.value = full.documentId
  editingVersion.value = full.version
  Object.assign(form, {
    documentNo: full.documentNo,
    documentType: full.documentType,
    category: full.category,
    title: full.title,
    counterpartyMode: full.counterpartyOrgId != null ? 'org' : 'external',
    counterpartyOrgId: full.counterpartyOrgId ?? undefined,
    counterpartyUnit: full.counterpartyUnit || '',
    docDate: full.docDate || '',
    confidentiality: full.confidentiality,
    retentionUntil: full.retentionUntil || '',
    content: full.content || '',
  })
  void loadDictOptions()
  void loadOrgOptions()
  formOpen.value = true
}

function onCounterpartyModeChange() {
  form.counterpartyOrgId = undefined
  form.counterpartyUnit = ''
}

function onCounterpartyOrgChange(orgId?: number) {
  const matched = orgOptions.value.find((item) => item.orgId === orgId)
  form.counterpartyUnit = matched?.orgName || ''
}

async function saveForm(submitImmediately: boolean) {
  if (!form.category.trim() || !form.title.trim() || !form.content.trim()) {
    ElMessage.warning('请填写分类、主题和正文')
    return
  }
  if (form.counterpartyMode === 'org' && !form.counterpartyOrgId) {
    ElMessage.warning('请选择系统内机构')
    return
  }
  saving.value = true
  try {
    const selectedOrg = orgOptions.value.find((item) => item.orgId === form.counterpartyOrgId)
    const payload = {
      documentNo: form.documentNo.trim(),
      documentType: form.documentType,
      category: form.category.trim(),
      title: form.title.trim(),
      counterpartyOrgId: form.counterpartyMode === 'org' ? (form.counterpartyOrgId ?? null) : null,
      counterpartyUnit:
        form.counterpartyMode === 'org'
          ? selectedOrg?.orgName || form.counterpartyUnit.trim() || null
          : form.counterpartyUnit.trim() || null,
      docDate: form.docDate || null,
      confidentiality: form.confidentiality,
      retentionUntil: form.retentionUntil || null,
      content: form.content.trim(),
      submitImmediately,
    }
    const saved = editingId.value
      ? await updateDocument(editingId.value, editingVersion.value, payload)
      : await createDocument(payload)
    ElMessage.success(
      submitImmediately
        ? saved.status === 'APPROVED'
          ? '已保存并免审通过'
          : '已保存并提交审批'
        : '草稿已保存',
    )
    formOpen.value = false
    await load(false)
    active.value = saved
    drawerOpen.value = true
    detailTab.value = 'approval'
    await approvalPanelRef.value?.refresh()
  } finally {
    saving.value = false
  }
}

async function handleSubmit(doc: DutyDocument) {
  acting.value = true
  try {
    const updated = await submitDocument(doc.documentId, doc.version)
    ElMessage.success(updated.status === 'APPROVED' ? '已提交并免审通过' : '已提交审批')
    await load(false)
    if (active.value?.documentId === doc.documentId) {
      active.value = updated
      await approvalPanelRef.value?.refresh()
    }
  } finally {
    acting.value = false
  }
}

async function handleCancel(doc: DutyDocument) {
  await ElMessageBox.confirm(`确认撤销「${doc.title}」？撤销后将释放原红头文号。`, '撤销收发文', {
    type: 'warning',
    confirmButtonText: '确认撤销',
    cancelButtonText: '取消',
  })
  acting.value = true
  try {
    const updated = await cancelDocument(doc.documentId, doc.version)
    ElMessage.success('收发文已撤销')
    await load(false)
    if (active.value?.documentId === doc.documentId) {
      active.value = updated
    }
  } finally {
    acting.value = false
  }
}

async function handleDelete(doc: DutyDocument) {
  await ElMessageBox.confirm(`确认删除收发文「${doc.title}」？删除后不可恢复。`, '删除收发文', {
    type: 'warning',
    confirmButtonText: '删除',
    cancelButtonText: '取消',
  })
  acting.value = true
  try {
    await deleteDocument(doc.documentId, doc.version)
    ElMessage.success('已删除')
    if (active.value?.documentId === doc.documentId) {
      drawerOpen.value = false
      active.value = null
    }
    await load(false)
  } finally {
    acting.value = false
  }
}

async function openDistribute(doc: DutyDocument) {
  distributeDoc.value = doc
  selectedRecipients.value = []
  selectedTargetOrgs.value = []
  distributeMode.value = 'internal'
  if (!candidates.value.length) {
    candidates.value = await getDocumentCandidates()
  }
  await loadOrgOptions()
  if (doc.documentType === 'OUTGOING' && doc.counterpartyOrgId != null) {
    selectedTargetOrgs.value = [doc.counterpartyOrgId]
  }
  distributeOpen.value = true
}

async function confirmDistribute() {
  if (!distributeDoc.value) return
  const crossOrg = distributeDoc.value.documentType === 'OUTGOING' && distributeMode.value === 'org'
  if (crossOrg) {
    if (!selectedTargetOrgs.value.length) {
      ElMessage.warning('请至少选择 1 个下发机构')
      return
    }
  } else if (!selectedRecipients.value.length) {
    ElMessage.warning('请至少选择 1 位接收人')
    return
  }
  acting.value = true
  try {
    const updated = await distributeDocument(
      distributeDoc.value.documentId,
      distributeDoc.value.version,
      crossOrg ? [] : selectedRecipients.value,
      crossOrg ? selectedTargetOrgs.value : [],
    )
    ElMessage.success(crossOrg ? '已完成跨机构下发' : '已完成分发传阅')
    distributeOpen.value = false
    await load(false)
    if (active.value?.documentId === updated.documentId) {
      active.value = updated
    }
  } finally {
    acting.value = false
  }
}

function openOrgAck(doc: DutyDocument) {
  if (!doc) return
  orgAckRemark.value = ''
  orgAckOpen.value = true
}

async function confirmOrgAck() {
  if (!active.value) return
  acting.value = true
  try {
    const updated = await acknowledgeOrgDocument(active.value.documentId, orgAckRemark.value.trim())
    ElMessage.success('已完成跨机构签收')
    orgAckOpen.value = false
    await load(false)
    active.value = updated
  } finally {
    acting.value = false
  }
}

function openAcknowledge(doc: DutyDocument) {
  ackDoc.value = doc
  ackRemark.value = ''
  ackOpen.value = true
}

async function confirmAcknowledge() {
  if (!ackDoc.value) return
  acting.value = true
  try {
    const updated = await acknowledgeDocument(ackDoc.value.documentId, ackRemark.value.trim())
    ElMessage.success('签收成功')
    ackOpen.value = false
    await load(false)
    if (active.value?.documentId === updated.documentId) {
      active.value = updated
    }
  } finally {
    acting.value = false
  }
}

async function handleArchive(doc: DutyDocument) {
  const tip = allReceived.value
    ? `确认归档「${doc.title}」？归档后不可再修改。`
    : `「${doc.title}」尚有未签收人员，确定仍要归档？归档后不可再修改。`
  await ElMessageBox.confirm(tip, '确认归档', {
    type: allReceived.value ? 'info' : 'warning',
    confirmButtonText: '归档',
    cancelButtonText: '取消',
  })
  acting.value = true
  try {
    const updated = await archiveDocument(doc.documentId, doc.version)
    ElMessage.success('归档完成')
    await load(false)
    if (active.value?.documentId === updated.documentId) {
      active.value = updated
    }
  } finally {
    acting.value = false
  }
}

async function handleUpload(file: globalThis.File) {
  if (!active.value) return false
  uploading.value = true
  try {
    active.value = await uploadDocumentAttachment(active.value.documentId, file)
    ElMessage.success('附件上传成功')
  } finally {
    uploading.value = false
  }
  return false
}

async function handleDownload(attachmentId: number, fileName: string) {
  const blob = await downloadDocumentAttachment(attachmentId)
  downloadBlob(blob, fileName)
}

function handleExport() {
  exportCsvFile(
    ['文号', '类型', '分类', '主题', '来文/发文单位', '成文日期', '密级', '状态', '签收进度', '登记人', '登记时间'],
    rows.value.map((r) => [
      r.documentNo,
      r.documentType === 'INCOMING' ? '收文' : '发文',
      r.category,
      r.title,
      r.counterpartyUnit || '',
      r.docDate || '',
      confidentialityLabels[r.confidentiality] || r.confidentiality,
      statusLabels[r.status] || r.status,
      `${r.receivedCount || 0}/${r.recipientCount || 0}`,
      r.createByName || String(r.createBy),
      formatDateTime(r.createTime),
    ]),
    '收发文台账.csv',
  )
}

function formatBytes(size: number) {
  if (!size) return '0 B'
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

watch(
  () => [authStore.userInfo?.currentOrgId, authStore.userInfo?.includeChildren],
  () => {
    drawerOpen.value = false
    active.value = null
    candidates.value = []
    orgOptions.value = []
    distributeOpen.value = false
    selectedRecipients.value = []
    selectedTargetOrgs.value = []
    void load(true)
  },
)

watch(
  () => route.query.docId,
  (raw) => {
    const docIdParam = Number(Array.isArray(raw) ? raw[0] : raw)
    if (docIdParam > 0) {
      void openDetail(docIdParam)
    }
  },
)

function open(opts?: { status?: string; ack?: boolean }) {
  if (opts && opts.status !== undefined) query.status = opts.status
  if (opts && opts.ack !== undefined) query.ack = opts.ack
  void load(true)
}

defineExpose({ open, openCreate, refresh: () => load(false) })

onMounted(async () => {
  void loadDictOptions()
  void loadOrgOptions()
  await load(true)
  const docIdParam = Number(route.query.docId)
  if (docIdParam > 0) {
    void openDetail(docIdParam)
  }
})
</script>

<template>
  <section class="documents-panel">
    <!-- 筛选工具栏 -->
    <div class="filter-bar">
      <el-input
        v-model="query.keyword"
        placeholder="搜索文号、主题、单位或正文"
        clearable
        style="width: 240px"
        @keyup.enter="load(true)"
        @clear="load(true)"
      />
      <el-select v-model="query.type" placeholder="收/发文" clearable style="width: 112px" @change="load(true)">
        <el-option label="收文" value="INCOMING" />
        <el-option label="发文" value="OUTGOING" />
      </el-select>
      <el-select v-model="query.status" placeholder="状态" clearable style="width: 120px" @change="load(true)">
        <el-option v-for="(label, val) in statusLabels" :key="val" :label="label" :value="val" />
      </el-select>
      <el-checkbox v-model="query.ack" @change="load(true)">只看待我签收</el-checkbox>
      <el-button type="primary" :icon="Search" @click="load(true)">查询</el-button>
      <el-button @click="resetFilters">重置</el-button>
      <el-button v-if="canExportDoc" :icon="Download" :disabled="!rows.length" @click="handleExport">导出</el-button>
    </div>

    <!-- 全宽标准主表 -->
    <el-table
      v-loading="loading"
      :data="rows"
      border
      stripe
      class="doc-table"
      @row-click="(row: DutyDocument) => openDetail(row.documentId)"
    >
      <el-table-column prop="documentNo" label="文号" width="140" show-overflow-tooltip />
      <el-table-column label="类型" width="76" align="center">
        <template #default="{ row }">
          <el-tag size="small" effect="light" :type="row.documentType === 'INCOMING' ? 'primary' : 'success'">
            {{ row.documentType === 'INCOMING' ? '收文' : '发文' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="title" label="主题" min-width="220" show-overflow-tooltip />
      <el-table-column prop="counterpartyUnit" label="来文/发文单位" width="150" show-overflow-tooltip>
        <template #default="{ row }">{{ row.counterpartyUnit || '—' }}</template>
      </el-table-column>
      <el-table-column prop="docDate" label="成文日期" width="112" align="center">
        <template #default="{ row }">{{ row.docDate || '—' }}</template>
      </el-table-column>
      <el-table-column label="密级" width="76" align="center">
        <template #default="{ row }">{{ confidentialityLabels[row.confidentiality] || row.confidentiality }}</template>
      </el-table-column>
      <el-table-column label="状态" width="94" align="center">
        <template #default="{ row }">
          <el-tag size="small" effect="light" :type="statusTagType(row.status)">
            {{ statusLabels[row.status] || row.status }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="签收" width="78" align="center">
        <template #default="{ row }">
          {{ row.receivedCount || 0 }}/{{ row.recipientCount || 0 }}
        </template>
      </el-table-column>
      <el-table-column label="跨机构签收" width="96" align="center">
        <template #default="{ row }">
          {{ row.orgDispatchCount ? `${row.orgAckCount || 0}/${row.orgDispatchCount}` : '—' }}
        </template>
      </el-table-column>
      <el-table-column prop="createByName" label="登记人" width="96" show-overflow-tooltip>
        <template #default="{ row }">{{ row.createByName || '—' }}</template>
      </el-table-column>
      <el-table-column label="登记时间" width="156">
        <template #default="{ row }">{{ formatDateTime(row.createTime) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="200" fixed="right" align="right">
        <template #default="{ row }">
          <el-button link type="primary" @click.stop="openDetail(row.documentId)">详情</el-button>
          <el-button v-if="canEditDoc(row)" link type="primary" @click.stop="openEdit(row)">编辑</el-button>
          <el-button
            v-if="canEditDoc(row)"
            link
            type="success"
            :disabled="acting"
            @click.stop="handleSubmit(row)"
          >
            提交
          </el-button>
          <el-button
            v-if="canDistribute && row.status === 'APPROVED'"
            link
            type="primary"
            @click.stop="openDistribute(row)"
          >
            分发
          </el-button>
          <el-button
            v-if="canDeleteDoc(row)"
            link
            type="danger"
            :disabled="acting"
            @click.stop="handleDelete(row)"
          >
            删除
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <div class="pager">
      <AppPagination
        v-model:page="query.page"
        v-model:page-size="query.size"
        :total="total"
        @change="load(false)"
      />
    </div>

    <!-- 标准右侧详情抽屉 -->
    <el-drawer
      v-model="drawerOpen"
      size="var(--drawer-md)"
      destroy-on-close
      :title="active ? `${active.documentType === 'INCOMING' ? '收文' : '发文'}详情 · ${active.title}` : '收发文详情'"
    >
      <div v-loading="detailLoading" class="drawer-body">
        <template v-if="active">
          <!-- 顶部操作条 -->
          <div class="drawer-actions">
            <el-tag :type="statusTagType(active.status)" effect="light">
              {{ statusLabels[active.status] || active.status }}
            </el-tag>
            <el-tag v-if="active.sourceDocumentId" type="warning" effect="plain">
              来源机构：{{ active.crossOrgReceipt?.fromOrgName || active.counterpartyUnit || '—' }}
            </el-tag>
            <div class="drawer-actions__btns">
              <el-button
                v-if="!readOnly && active.crossOrgReceipt?.status === 'SENT'"
                type="warning"
                size="small"
                :loading="acting"
                @click="openOrgAck(active)"
              >
                确认跨机构签收
              </el-button>
              <el-button
                v-if="canEditDoc(active)"
                type="primary"
                size="small"
                :loading="acting"
                @click="handleSubmit(active)"
              >
                提交审批
              </el-button>
              <el-button v-if="canEditDoc(active)" size="small" @click="openEdit(active)">
                编辑
              </el-button>
              <el-button
                v-if="canDistribute && active.status === 'APPROVED'"
                type="primary"
                size="small"
                @click="openDistribute(active)"
              >
                分发传阅
              </el-button>
              <el-button
                v-if="!readOnly && myPendingReceipt"
                type="success"
                size="small"
                @click="openAcknowledge(active)"
              >
                确认签收
              </el-button>
              <el-button
                v-if="canArchive && ['APPROVED', 'DISTRIBUTED'].includes(active.status)"
                type="primary"
                plain
                size="small"
                @click="handleArchive(active)"
              >
                归档
              </el-button>
              <el-button
                v-if="canEditDoc(active) && active.status === 'RETURNED'"
                type="warning"
                plain
                size="small"
                @click="handleCancel(active)"
              >
                撤销
              </el-button>
              <el-button
                v-if="canDeleteDoc(active)"
                type="danger"
                plain
                size="small"
                @click="handleDelete(active)"
              >
                删除
              </el-button>
            </div>
          </div>

          <!-- 结构化元信息 -->
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="文号">{{ active.documentNo }}</el-descriptions-item>
            <el-descriptions-item label="类型">
              {{ active.documentType === 'INCOMING' ? '收文' : '发文' }}
            </el-descriptions-item>
            <el-descriptions-item label="分类">{{ active.category }}</el-descriptions-item>
            <el-descriptions-item label="密级">
              {{ confidentialityLabels[active.confidentiality] || active.confidentiality }}
            </el-descriptions-item>
            <el-descriptions-item label="来文/发文单位">
              {{ active.counterpartyUnit || '—' }}
            </el-descriptions-item>
            <el-descriptions-item label="成文日期">{{ active.docDate || '—' }}</el-descriptions-item>
            <el-descriptions-item label="登记人">{{ active.createByName || '—' }}</el-descriptions-item>
            <el-descriptions-item label="保存期限">{{ active.retentionUntil || '长期' }}</el-descriptions-item>
            <el-descriptions-item label="登记时间">{{ formatDateTime(active.createTime) }}</el-descriptions-item>
            <el-descriptions-item label="审批通过时间">
              {{ active.approvedAt ? formatDateTime(active.approvedAt) : '—' }}
            </el-descriptions-item>
          </el-descriptions>

          <!-- 正文内容 -->
          <div class="content-box">
            <div class="content-box__label">正文内容</div>
            <div class="content-box__text">{{ active.content || '暂无正文' }}</div>
          </div>

          <!-- 发文跨机构下发签收进度 -->
          <div v-if="active.documentType === 'OUTGOING'" class="sub-block">
            <div class="sub-block__title">
              跨机构下发签收进度（{{ active.orgAckCount || 0 }}/{{ active.orgDispatchCount || 0 }}）
            </div>
            <el-table
              v-if="active.orgDispatches?.length"
              :data="active.orgDispatches"
              border
              size="small"
            >
              <el-table-column prop="toOrgName" label="接收机构" min-width="150" />
              <el-table-column label="签收状态" width="96" align="center">
                <template #default="{ row }">
                  <el-tag
                    size="small"
                    :type="row.status === 'ACKNOWLEDGED' ? 'success' : 'warning'"
                    effect="light"
                  >
                    {{ row.status === 'ACKNOWLEDGED' ? '已签收' : '待签收' }}
                  </el-tag>
                </template>
              </el-table-column>
              <el-table-column label="签收人" width="100">
                <template #default="{ row }">{{ row.ackByName || '—' }}</template>
              </el-table-column>
              <el-table-column label="签收时间" width="156">
                <template #default="{ row }">
                  {{ row.ackAt ? formatDateTime(row.ackAt) : '—' }}
                </template>
              </el-table-column>
              <el-table-column label="意见" min-width="160" show-overflow-tooltip>
                <template #default="{ row }">{{ row.ackRemark || '—' }}</template>
              </el-table-column>
            </el-table>
            <div v-else class="app-inline-empty">尚未跨机构下发</div>
          </div>

          <!-- 分栏详情 Tab -->
          <el-tabs v-model="detailTab" class="detail-tabs">
            <el-tab-pane label="审批进度与记录" name="approval">
              <AppApprovalPanel
                ref="approvalPanelRef"
                biz-type="DUTY_DOCUMENT"
                :biz-id="active.documentId"
                :show-actions="!readOnly"
                @changed="refreshActiveAndList"
              />
            </el-tab-pane>

            <el-tab-pane :label="`传阅签收 (${active.recipients?.length || 0})`" name="recipients">
              <el-table
                v-if="active.recipients?.length"
                :data="active.recipients"
                border
                size="small"
              >
                <el-table-column prop="userName" label="接收人" width="110" />
                <el-table-column label="签收状态" width="96" align="center">
                  <template #default="{ row }">
                    <el-tag size="small" :type="row.receivedAt ? 'success' : 'warning'" effect="light">
                      {{ row.receivedAt ? '已签收' : '待签收' }}
                    </el-tag>
                  </template>
                </el-table-column>
                <el-table-column label="签收时间" width="156">
                  <template #default="{ row }">
                    {{ row.receivedAt ? formatDateTime(row.receivedAt) : '—' }}
                  </template>
                </el-table-column>
                <el-table-column prop="receiptRemark" label="签收意见" min-width="160" show-overflow-tooltip>
                  <template #default="{ row }">{{ row.receiptRemark || '—' }}</template>
                </el-table-column>
              </el-table>
              <div v-else class="app-inline-empty">尚未分发传阅</div>
            </el-tab-pane>

            <el-tab-pane :label="`附件 (${active.attachments?.length || 0})`" name="attachments">
              <div v-if="canAttachDoc(active)" class="attach-upload-bar">
                <el-upload
                  :show-file-list="false"
                  :before-upload="handleUpload"
                  :disabled="uploading"
                >
                  <el-button size="small" type="primary" plain :icon="Upload" :loading="uploading">
                    上传附件
                  </el-button>
                </el-upload>
              </div>
              <el-table
                v-if="active.attachments?.length"
                :data="active.attachments"
                border
                size="small"
              >
                <el-table-column prop="fileName" label="文件名" min-width="200" show-overflow-tooltip />
                <el-table-column label="大小" width="90" align="right">
                  <template #default="{ row }">{{ formatBytes(row.fileSize) }}</template>
                </el-table-column>
                <el-table-column label="上传时间" width="156">
                  <template #default="{ row }">{{ formatDateTime(row.createTime) }}</template>
                </el-table-column>
                <el-table-column label="操作" width="80" align="right">
                  <template #default="{ row }">
                    <el-button link type="primary" @click="handleDownload(row.attachmentId, row.fileName)">
                      下载
                    </el-button>
                  </template>
                </el-table-column>
              </el-table>
              <div v-else class="app-inline-empty">暂无附件</div>
            </el-tab-pane>

            <el-tab-pane :label="`版本与流转 (${active.versions?.length || 0})`" name="versions">
              <div class="sub-block">
                <div class="sub-block__title">版本快照</div>
                <el-table
                  v-if="active.versions?.length"
                  :data="active.versions"
                  border
                  size="small"
                >
                  <el-table-column prop="version" label="版本" width="66" align="center" />
                  <el-table-column label="状态" width="88" align="center">
                    <template #default="{ row }">{{ statusLabels[row.status] || row.status }}</template>
                  </el-table-column>
                  <el-table-column prop="title" label="标题" min-width="150" show-overflow-tooltip />
                  <el-table-column prop="changeName" label="操作人" width="96" show-overflow-tooltip />
                  <el-table-column label="时间" width="152">
                    <template #default="{ row }">{{ formatDateTime(row.createTime) }}</template>
                  </el-table-column>
                </el-table>
              </div>

              <div class="sub-block">
                <div class="sub-block__title">业务流转日志</div>
                <el-timeline v-if="active.timeline?.length" class="compact-timeline">
                  <el-timeline-item
                    v-for="(item, idx) in active.timeline"
                    :key="idx"
                    :timestamp="formatDateTime(item.createTime)"
                    placement="top"
                  >
                    <div class="log-head">
                      <strong>{{ actionLabels[item.action] || item.action }}</strong>
                      <span>· {{ item.actorName || '系统' }}</span>
                    </div>
                    <p v-if="item.remark" class="log-remark">{{ item.remark }}</p>
                  </el-timeline-item>
                </el-timeline>
                <div v-else class="app-inline-empty">暂无流转日志</div>
              </div>
            </el-tab-pane>
          </el-tabs>
        </template>
      </div>
    </el-drawer>

    <!-- 登记/编辑收发文弹窗 -->
    <el-dialog
      v-model="formOpen"
      :title="editingId ? '编辑收发文' : '登记收发文'"
      width="640px"
      append-to-body
      destroy-on-close
    >
      <el-form label-position="top">
        <el-row :gutter="14">
          <el-col :span="12">
            <el-form-item label="收/发文" required>
              <el-radio-group v-model="form.documentType">
                <el-radio value="INCOMING">收文</el-radio>
                <el-radio value="OUTGOING">发文</el-radio>
              </el-radio-group>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="密级" required>
              <el-select v-model="form.confidentiality" style="width: 100%">
                <el-option label="公开" value="PUBLIC" />
                <el-option label="内部" value="INTERNAL" />
                <el-option label="秘密" value="CONFIDENTIAL" />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="14">
          <el-col :span="12">
            <el-form-item label="文号（选填）">
              <el-input v-model="form.documentNo" placeholder="留空自动生成编号，或填如：京石应急〔2026〕12号" maxlength="64" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="文件分类" required>
              <el-select
                v-model="form.category"
                filterable
                allow-create
                default-first-option
                placeholder="请选择或录入文件分类"
                style="width: 100%"
              >
                <el-option
                  v-for="item in dictOptions.emg_duty_doc_category"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="14">
          <el-col :span="12">
            <el-form-item :label="form.documentType === 'INCOMING' ? '来文单位' : '主送/发文单位'">
              <el-radio-group
                v-model="form.counterpartyMode"
                class="counterparty-mode"
                @change="onCounterpartyModeChange"
              >
                <el-radio value="org">系统内机构</el-radio>
                <el-radio value="external">外部单位</el-radio>
              </el-radio-group>
              <el-select
                v-if="form.counterpartyMode === 'org'"
                v-model="form.counterpartyOrgId"
                filterable
                clearable
                placeholder="请选择系统内机构"
                style="width: 100%"
                @change="onCounterpartyOrgChange"
              >
                <el-option
                  v-for="item in orgOptions"
                  :key="item.orgId"
                  :label="item.orgName"
                  :value="item.orgId"
                />
              </el-select>
              <el-input
                v-else
                v-model="form.counterpartyUnit"
                placeholder="如：省交通厅应急办"
                maxlength="120"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="成文日期">
              <el-date-picker
                v-model="form.docDate"
                type="date"
                value-format="YYYY-MM-DD"
                placeholder="选择日期"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="文件主题" required>
          <el-input v-model="form.title" placeholder="请输入收发文标题" maxlength="160" />
        </el-form-item>
        <el-form-item label="保存期限">
          <el-date-picker
            v-model="form.retentionUntil"
            type="date"
            value-format="YYYY-MM-DD"
            placeholder="留空表示长期保存"
            style="width: 240px"
          />
        </el-form-item>
        <el-form-item label="正文摘要" required>
          <el-input
            v-model="form.content"
            type="textarea"
            :rows="5"
            maxlength="4000"
            show-word-limit
            placeholder="请输入正文内容或核心要点"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="formOpen = false">取消</el-button>
        <el-button :loading="saving" @click="saveForm(false)">保存草稿</el-button>
        <el-button type="primary" :loading="saving" @click="saveForm(true)">保存并提交审批</el-button>
      </template>
    </el-dialog>

    <!-- 分发传阅弹窗 -->
    <el-dialog v-model="distributeOpen" title="分发传阅" width="500px" destroy-on-close>
      <el-form label-position="top">
        <el-form-item v-if="distributeDoc?.documentType === 'OUTGOING'" label="分发方式">
          <el-radio-group v-model="distributeMode">
            <el-radio-button value="internal">本机构内传阅</el-radio-button>
            <el-radio-button value="org">跨机构下发</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item
          v-if="distributeDoc?.documentType === 'OUTGOING' && distributeMode === 'org'"
          label="选择下发机构（可多选）"
        >
          <el-select
            v-model="selectedTargetOrgs"
            multiple
            filterable
            collapse-tags
            collapse-tags-tooltip
            placeholder="请选择系统内机构"
            style="width: 100%"
          >
            <el-option
              v-for="org in orgOptions"
              :key="org.orgId"
              :label="org.orgName"
              :value="org.orgId"
            />
          </el-select>
        </el-form-item>
        <el-form-item v-else label="选择本机构签收人员（可多选）">
          <el-select
            v-model="selectedRecipients"
            multiple
            filterable
            collapse-tags
            collapse-tags-tooltip
            placeholder="请选择接收人"
            style="width: 100%"
          >
            <el-option
              v-for="u in candidates"
              :key="u.userId"
              :label="u.nickName"
              :value="u.userId"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="distributeOpen = false">取消</el-button>
        <el-button type="primary" :loading="acting" @click="confirmDistribute">确认分发</el-button>
      </template>
    </el-dialog>

    <!-- 签收意见弹窗 -->
    <el-dialog v-model="ackOpen" title="确认签收" width="440px" destroy-on-close>
      <el-form label-position="top">
        <el-form-item label="签收说明（选填）">
          <el-input
            v-model="ackRemark"
            type="textarea"
            :rows="3"
            maxlength="300"
            show-word-limit
            placeholder="例如：已阅知，将按要求落实"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="ackOpen = false">取消</el-button>
        <el-button type="primary" :loading="acting" @click="confirmAcknowledge">确认签收</el-button>
      </template>
    </el-dialog>

    <!-- 跨机构收文签收弹窗 -->
    <el-dialog v-model="orgAckOpen" title="确认跨机构签收" width="440px" destroy-on-close>
      <el-form label-position="top">
        <el-form-item label="签收说明（选填）">
          <el-input
            v-model="orgAckRemark"
            type="textarea"
            :rows="3"
            maxlength="300"
            show-word-limit
            placeholder="例如：已收悉，将按要求办理"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="orgAckOpen = false">取消</el-button>
        <el-button type="primary" :loading="acting" @click="confirmOrgAck">确认签收</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.documents-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.doc-table :deep(.el-table__row) {
  cursor: pointer;
}

.pager {
  display: flex;
  justify-content: flex-end;
}

.drawer-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.drawer-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding-bottom: 10px;
  border-bottom: 1px solid var(--line-1);
}

.drawer-actions__btns {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.content-box {
  padding: 12px 14px;
  border: 1px solid var(--line-1);
  border-radius: var(--radius-md);
  background: var(--surface-2);
}

.content-box__label {
  font-size: 12px;
  color: var(--ink-4);
  margin-bottom: 6px;
}

.content-box__text {
  font-size: 13px;
  line-height: 1.7;
  color: var(--ink-1);
  white-space: pre-wrap;
  word-break: break-word;
}

.detail-tabs :deep(.el-tabs__header) {
  margin-bottom: 12px;
}

.attach-upload-bar {
  margin-bottom: 10px;
}

.sub-block {
  margin-bottom: 16px;
}

.sub-block__title {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-1);
  margin-bottom: 8px;
}

.compact-timeline {
  padding-left: 4px;
}

.log-head {
  display: flex;
  gap: 6px;
  font-size: 13px;
  color: var(--ink-2);
}

.log-remark {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--ink-3);
}

.counterparty-mode {
  margin-bottom: 8px;
}
</style>
