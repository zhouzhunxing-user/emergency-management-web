<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox, type UploadFile } from 'element-plus'
import { ArrowDown, Plus, Refresh, Search } from '@element-plus/icons-vue'
import {
  auditKnowledgeDoc,
  deleteCommonAttachment,
  deleteKnowledgeDoc,
  downloadCommonAttachment,
  getKnowledgeDoc,
  listKnowledgeDocs,
  markKnowledgeDownload,
  saveKnowledgeDoc,
  submitKnowledgeDoc,
  syncIndustryKnowledgeDocs,
  uploadCommonAttachment,
} from '@/api/resource'
import { getApprovalByBiz } from '@/api/approval'
import { refreshApprovalTodoCount } from '@/composables/useApprovalBadge'
import { useAuthStore } from '@/stores/auth'
import AppApprovalPanel from '@/components/common/AppApprovalPanel.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import type { CommonAttachment, KnowledgeDoc, KnowledgeVersion } from '@/types/resource'
import { downloadBlob } from '@/utils/download'

const authStore = useAuthStore()
const route = useRoute()
const loading = ref(false)
const syncing = ref(false)
const submitting = ref(false)

async function syncIndustryDocs() {
  syncing.value = true
  try {
    const result = await syncIndustryKnowledgeDocs()
    ElMessage.success(`已完成行业知识同步：新增 ${result.synced ?? 0} 条，共检测 ${result.total ?? 0} 条`)
    await loadDocs()
  } catch {
    /* request 层提示 */
  } finally {
    syncing.value = false
  }
}
const uploading = ref(false)

const can = (permission: string) => authStore.hasPermission(permission)
const readOnly = computed(() => authStore.readOnly)
const approvalCollapse = ref<string[]>(['approval'])
const approvalPanelRef = ref<InstanceType<typeof AppApprovalPanel>>()
const canWrite = (permission: string) => !readOnly.value && can(permission)
const canCreate = computed(() => canWrite('resource:knowledge:create'))
const canEdit = computed(() => canWrite('resource:knowledge:edit'))
const canDelete = computed(() => canWrite('resource:knowledge:delete'))
const canReview = computed(() => canWrite('resource:knowledge:review'))
const currentOrgId = computed(() => authStore.userInfo?.currentOrgId ?? null)

/** 是否为本机构文献：非本机构（共享进来的）文献一律只读 */
function isOwnDoc(row?: KnowledgeDoc) {
  return !!row && currentOrgId.value !== null && row.orgId === currentOrgId.value
}

const canEditRow = (row: KnowledgeDoc) => canEdit.value && isOwnDoc(row)
const canSubmitRow = (row: KnowledgeDoc) =>
  (canCreate.value || canEdit.value) &&
  isOwnDoc(row) &&
  ['DRAFT', 'REJECTED'].includes(row.docStatus)
const canReviewRow = (row: KnowledgeDoc) =>
  canReview.value && isOwnDoc(row) && row.docStatus === 'PENDING'
const canDeleteRow = (row: KnowledgeDoc) =>
  canDelete.value && isOwnDoc(row) && row.docStatus !== 'PENDING'
const docCategories = ['处置经验', '技术规范', '案例汇编', '管理制度', '培训教材', '其他']
const docKeyword = ref('')
const docCategory = ref('')
const docStatus = ref('')
const docs = ref<KnowledgeDoc[]>([])
const docPage = ref(1)
const docPageSize = ref(20)
const pagedDocs = computed(() =>
  docs.value.slice((docPage.value - 1) * docPageSize.value, docPage.value * docPageSize.value),
)
const docDialog = ref(false)
const editingDocStatus = ref('')
const docForm = reactive<Partial<KnowledgeDoc>>({})
const detailVisible = ref(false)
const detailDoc = ref<KnowledgeDoc>()
const detailVersions = ref<KnowledgeVersion[]>([])
const detailAttachments = ref<CommonAttachment[]>([])
// 附件写操作：本机构文献且仅草稿/已驳回状态可维护附件
const canWriteAttachment = computed(
  () =>
    isOwnDoc(detailDoc.value) &&
    ['DRAFT', 'REJECTED'].includes(detailDoc.value?.docStatus || '') &&
    (canCreate.value || canEdit.value || canDelete.value),
)
const reviewDialog = ref(false)
const reviewTarget = ref<KnowledgeDoc>()
const reviewForm = reactive<{ remark: string; shared: boolean }>({
  remark: '内容符合要求，同意发布',
  shared: false,
})

const DOC_STATUS: Record<string, string> = {
  DRAFT: '草稿',
  PENDING: '待审核',
  PUBLISHED: '已发布',
  REJECTED: '已驳回',
}

onMounted(() => {
  void reload().then(() => openDetailFromRoute())
})

watch(
  () => route.query.docId,
  () => {
    openDetailFromRoute()
  },
)

function openDetailFromRoute() {
  const raw = route.query.docId
  const docId = Number(Array.isArray(raw) ? raw[0] : raw)
  if (Number.isFinite(docId) && docId > 0) {
    void openDetailById(docId)
  }
}

watch(
  () => authStore.scopeVersion,
  () => {
    docs.value = []
    detailVisible.value = false
    docDialog.value = false
    reviewDialog.value = false
    detailDoc.value = undefined
    detailVersions.value = []
    detailAttachments.value = []
    void reload()
  },
)

async function reload() {
  loading.value = true
  try {
    await loadDocs()
  } finally {
    loading.value = false
  }
}

async function loadDocs() {
  docPage.value = 1
  try {
    docs.value = await listKnowledgeDocs({
      keyword: docKeyword.value.trim(),
      category: docCategory.value,
      status: docStatus.value,
    })
  } catch {
    docs.value = []
  }
}

function resetDocs() {
  docKeyword.value = ''
  docCategory.value = ''
  docStatus.value = ''
  void loadDocs()
}

// ------------------------------------------------------------------ 文献

function openDoc(row?: KnowledgeDoc) {
  editingDocStatus.value = row?.docStatus || ''
  Object.assign(docForm, {
    docId: row?.docId,
    title: row?.title || '',
    category: row?.category || '处置经验',
    tags: row?.tags || '',
    summary: row?.summary || '',
    content: row?.content || '',
    shared: row?.shared ?? 0,
    publishNow: false,
  })
  docDialog.value = true
}

async function submitDoc(publishNow = false) {
  if (!docForm.title?.trim() || !docForm.category) {
    ElMessage.warning('请填写文献标题并选择分类')
    return
  }
  const editingPublished = !!docForm.docId && editingDocStatus.value === 'PUBLISHED'
  if (editingPublished && !canReview.value) {
    const confirmed = await ElMessageBox.confirm(
      '当前文献已发布，修改保存后将退回草稿并暂时取消对外共享，需重新提交审核后才会再次上线，确认继续吗？',
      '修改已发布文献',
      { type: 'warning', confirmButtonText: '确认保存', cancelButtonText: '取消' },
    ).catch(() => false)
    if (!confirmed) return
  }
  submitting.value = true
  try {
    const directPublish = canReview.value && (editingPublished || publishNow)
    await saveKnowledgeDoc({
      ...docForm,
      publishNow: directPublish,
    })
    if (editingPublished && canReview.value) {
      ElMessage.success('已修订并保持发布状态')
    } else if (directPublish) {
      ElMessage.success('文献已保存并发布')
    } else {
      ElMessage.success(docForm.docId ? '文献已更新，需重新提交审核' : '文献草稿已保存')
    }
    docDialog.value = false
    await loadDocs()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function submitReview(row: KnowledgeDoc) {
  try {
    await submitKnowledgeDoc(row.docId)
    await loadDocs()
    const updated = docs.value.find((item) => item.docId === row.docId)
    ElMessage.success(updated?.docStatus === 'PUBLISHED' ? '已免审通过并发布' : '已提交审核')
    if (detailVisible.value && detailDoc.value?.docId === row.docId) {
      await openDetailById(row.docId, false)
      await approvalPanelRef.value?.refresh()
    }
  } catch {
    /* request 层提示 */
  }
}

const reviewIsFinalStep = ref(false)
const reviewStepChecking = ref(false)

async function reviewDoc(row: KnowledgeDoc, approved: boolean) {
  if (approved) {
    reviewTarget.value = row
    reviewForm.remark = '内容符合要求，同意发布'
    reviewForm.shared = Boolean(row.shared)
    reviewIsFinalStep.value = false
    reviewStepChecking.value = true
    reviewDialog.value = true
    void getApprovalByBiz('KNOWLEDGE_DOC', row.docId)
      .then((detail) => {
        if (reviewTarget.value?.docId === row.docId) {
          reviewIsFinalStep.value = detail?.isFinalStep ?? true
        }
      })
      .catch(() => {
        if (reviewTarget.value?.docId === row.docId) reviewIsFinalStep.value = true
      })
      .finally(() => {
        if (reviewTarget.value?.docId === row.docId) reviewStepChecking.value = false
      })
    return
  }
  const result = await ElMessageBox.prompt('请填写退回原因', '审核退回', {
    inputValidator: (value) => (value?.trim() ? true : '请填写退回原因'),
  }).catch(() => undefined)
  if (!result) return
  try {
    await auditKnowledgeDoc(row.docId, { approved: false, remark: result.value.trim(), shared: false })
    ElMessage.success('已退回')
    void refreshApprovalTodoCount()
    await loadDocs()
  } catch {
    /* request 层提示 */
  }
}

async function confirmPublishDoc() {
  if (!reviewTarget.value) return
  const targetId = reviewTarget.value.docId
  submitting.value = true
  try {
    await auditKnowledgeDoc(targetId, {
      approved: true,
      remark: reviewForm.remark.trim(),
      shared: reviewIsFinalStep.value ? reviewForm.shared : false,
    })
    reviewDialog.value = false
    void refreshApprovalTodoCount()
    await loadDocs()
    const updated = docs.value.find((item) => item.docId === targetId)
    ElMessage.success(
      updated?.docStatus === 'PENDING' ? '当前节点已通过，已流转至下一审批节点' : '审核通过并已发布',
    )
    if (detailVisible.value && detailDoc.value?.docId === targetId) {
      await openDetailById(targetId, false)
      await approvalPanelRef.value?.refresh()
    }
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function openDetail(row: KnowledgeDoc) {
  await openDetailById(row.docId)
}

async function openDetailById(docId: number, countView = true) {
  try {
    const data = await getKnowledgeDoc(docId)
    detailDoc.value = data.doc
    detailVersions.value = data.versions
    detailAttachments.value = data.attachments || []
    detailVisible.value = true
    if (countView) {
      await markKnowledgeDownload(docId)
    }
  } catch {
    /* request 层提示 */
  }
}

async function removeDoc(row: KnowledgeDoc) {
  const confirmed = await ElMessageBox.confirm(`确认删除「${row.title}」？`, '删除文献', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteKnowledgeDoc(row.docId)
    ElMessage.success('已删除')
    await loadDocs()
  } catch {
    /* request 层提示 */
  }
}

// ------------------------------------------------------------------ 附件

async function onAttachmentChange(file: UploadFile) {
  if (!detailDoc.value || !file.raw) return
  uploading.value = true
  try {
    await uploadCommonAttachment('KNOWLEDGE', detailDoc.value.docId, file.raw)
    ElMessage.success('附件已上传')
    detailAttachments.value = await listLatestAttachments()
  } catch {
    /* request 层提示 */
  } finally {
    uploading.value = false
  }
}

async function listLatestAttachments() {
  if (!detailDoc.value) return []
  const data = await getKnowledgeDoc(detailDoc.value.docId)
  return data.attachments || []
}

async function downloadAttachment(row: CommonAttachment) {
  try {
    const blob = await downloadCommonAttachment(row.attachmentId)
    saveBlob(blob, row.fileName)
  } catch {
    /* request 层提示 */
  }
}

async function removeAttachment(row: CommonAttachment) {
  const confirmed = await ElMessageBox.confirm(`确认删除附件「${row.fileName}」？`, '删除附件', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteCommonAttachment(row.attachmentId)
    ElMessage.success('附件已删除')
    detailAttachments.value = await listLatestAttachments()
  } catch {
    /* request 层提示 */
  }
}

function formatSize(size: number) {
  if (!size) return '0KB'
  return size > 1024 * 1024
    ? `${(size / 1024 / 1024).toFixed(1)}MB`
    : `${Math.max(1, Math.round(size / 1024))}KB`
}

function saveBlob(blob: globalThis.Blob, fileName: string) {
  downloadBlob(blob, fileName)
}

function docStatusLabel(status: string) {
  return DOC_STATUS[status] || status
}
</script>

<template>
  <section class="resource-page app-page--fixed">
    <AppPageHeader title="知识文献">
      <template #actions>
        <el-button v-if="canCreate" :icon="Refresh" :loading="syncing" @click="syncIndustryDocs">
          同步行业知识
        </el-button>
        <el-button v-if="canCreate" type="primary" :icon="Plus" @click="openDoc()">新建文献</el-button>
      </template>
    </AppPageHeader>

    <ReadOnlyAlert v-if="readOnly" />

    <div class="app-page__body">
    <AppWorkspaceCard :padded="false">
      <template #toolbar>
        <div class="workspace-toolbar">
          <AppFilterBar actions-end :loading="loading" @search="loadDocs" @reset="resetDocs">
            <el-input
              v-model="docKeyword"
              class="app-filter-keyword"
              placeholder="标题 / 标签 / 摘要"
              clearable
              @keyup.enter="loadDocs"
            />
            <el-select v-model="docCategory" placeholder="分类" clearable>
              <el-option v-for="item in docCategories" :key="item" :label="item" :value="item" />
            </el-select>
            <el-select v-model="docStatus" placeholder="状态" clearable>
              <el-option label="草稿" value="DRAFT" />
              <el-option label="待审核" value="PENDING" />
              <el-option label="已发布" value="PUBLISHED" />
              <el-option label="已驳回" value="REJECTED" />
            </el-select>
            <template #actions>
              <el-button type="primary" :icon="Search" :loading="loading" @click="loadDocs"
                >查询</el-button
              >
              <el-button @click="resetDocs">重置</el-button>
              <el-button
                :icon="Refresh"
                circle
                title="刷新"
                aria-label="刷新"
                :loading="loading"
                @click="reload"
              />
            </template>
          </AppFilterBar>
        </div>
      </template>
      <el-table
        v-loading="loading"
        :data="pagedDocs"
        size="small"
        row-key="docId"
        height="100%"
      >
        <el-table-column label="文献标题" min-width="220">
          <template #default="{ row }">
            <el-button link type="primary" @click="openDetail(row)">{{ row.title }}</el-button>
            <div class="muted">{{ row.tags || row.summary || '—' }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="category" label="分类" width="100" />
        <el-table-column prop="version" label="版本" width="70" align="center" />
        <el-table-column label="状态" width="90" align="center">
          <template #default="{ row }">
            <AppStatusTag :status="docStatusLabel(row.docStatus)" />
          </template>
        </el-table-column>
        <el-table-column label="来源" width="100" align="center">
          <template #default="{ row }">
            <el-tag v-if="isOwnDoc(row)" size="small" effect="plain">本机构</el-tag>
            <el-tag v-else-if="row.shared !== 1" size="small" type="info" effect="plain"
              >下级机构</el-tag
            >
            <el-tag v-else size="small" type="success" effect="plain">跨机构共享</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="对外共享" width="80" align="center">
          <template #default="{ row }">{{ row.shared ? '是' : '否' }}</template>
        </el-table-column>
        <el-table-column prop="ownerName" label="上传人" width="80" />
        <el-table-column prop="downloads" label="查看" width="64" align="center" />
        <el-table-column label="操作" width="220" fixed="right" align="center">
          <template #default="{ row }">
            <el-button
              v-if="
                !isOwnDoc(row) ||
                readOnly ||
                !(
                  (canEditRow(row) && row.docStatus !== 'PENDING') ||
                  canSubmitRow(row) ||
                  canReviewRow(row) ||
                  canDeleteRow(row)
                )
              "
              link
              type="primary"
              @click="openDetail(row)"
              >查看</el-button
            >
            <el-button
              v-if="canEditRow(row) && row.docStatus !== 'PENDING'"
              link
              type="primary"
              @click="openDoc(row)"
              >编辑</el-button
            >
            <el-button
              v-if="canSubmitRow(row)"
              link
              type="success"
              @click="submitReview(row)"
              >提交审核</el-button
            >
            <template v-if="canReviewRow(row)">
              <el-button link type="success" @click="reviewDoc(row, true)">发布</el-button>
            </template>
            <el-dropdown v-if="canReviewRow(row) || canDeleteRow(row)" trigger="click">
              <el-button link type="primary"
                >更多<el-icon aria-hidden="true"><ArrowDown /></el-icon></el-button
              >
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item v-if="canReviewRow(row)" @click="reviewDoc(row, false)"
                    >退回</el-dropdown-item
                  >
                  <el-dropdown-item v-if="canDeleteRow(row)" divided @click="removeDoc(row)"
                    >删除</el-dropdown-item
                  >
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </template>
        </el-table-column>
        <template #empty>
          <AppEmptyState compact description="暂无文献" />
        </template>
      </el-table>
      <template #footer>
        <AppPagination v-model:page="docPage" v-model:page-size="docPageSize" :total="docs.length" />
      </template>
    </AppWorkspaceCard>
    </div>

    <!-- 文献表单 -->
    <el-dialog v-model="docDialog" :title="docForm.docId ? '编辑文献' : '新建文献'" width="720px">
      <el-form label-position="top">
        <el-row :gutter="12">
          <el-col :span="16"
            ><el-form-item label="标题" required><el-input v-model="docForm.title" /></el-form-item
          ></el-col>
          <el-col :span="8"
            ><el-form-item label="分类" required>
              <el-select v-model="docForm.category" style="width: 100%">
                <el-option v-for="item in docCategories" :key="item" :label="item" :value="item" />
              </el-select></el-form-item
          ></el-col>
        </el-row>
        <el-form-item label="标签"><el-input v-model="docForm.tags" placeholder="逗号或斜杠分隔" /></el-form-item>
        <el-form-item label="摘要"><el-input v-model="docForm.summary" /></el-form-item>
        <el-form-item label="正文">
          <el-input v-model="docForm.content" type="textarea" :rows="8" />
        </el-form-item>
        <el-form-item v-if="canReview" label="对外共享">
          <el-switch
            :model-value="docForm.shared === 1"
            active-text="发布时对外共享"
            inactive-text="仅本机构可见"
            @update:model-value="(v: boolean | string | number) => (docForm.shared = v ? 1 : 0)"
          />
        </el-form-item>
        <el-alert
          v-if="docForm.docId && editingDocStatus === 'PUBLISHED' && !canReview"
          type="warning"
          :closable="false"
          show-icon
          title="当前文献已发布，无审核权限修改后将退回草稿并暂时取消对外共享，需重新提交审核上线。"
        />
        <p v-else-if="docForm.docId && editingDocStatus === 'PUBLISHED' && canReview" class="muted">
          您具备审核权限，保存后将直接保持已发布状态并自动记录新版本与复核留痕，不影响线上查阅。
        </p>
        <p v-else-if="canReview" class="muted">
          可先保存草稿，也可直接点击「保存并发布」一步上线。附件在详情中上传。
        </p>
        <p v-else class="muted">保存后为草稿，需要在列表中提交审核；审核通过后发布。附件在详情中上传。</p>
      </el-form>
      <template #footer>
        <el-button @click="docDialog = false">取消</el-button>
        <template v-if="canReview && docForm.docId && editingDocStatus === 'PUBLISHED'">
          <el-button type="primary" :loading="submitting" @click="submitDoc(true)">保存并更新发布</el-button>
        </template>
        <template v-else-if="canReview">
          <el-button :loading="submitting" @click="submitDoc(false)">保存草稿</el-button>
          <el-button type="primary" :loading="submitting" @click="submitDoc(true)">保存并发布</el-button>
        </template>
        <el-button v-else type="primary" :loading="submitting" @click="submitDoc(false)">保存草稿</el-button>
      </template>
    </el-dialog>

    <!-- 审核发布弹窗 -->
    <el-dialog
      v-model="reviewDialog"
      :title="reviewIsFinalStep ? '审核通过并发布' : '审核通过'"
      width="480px"
    >
      <el-form label-position="top">
        <el-form-item label="文献标题">
          <span>{{ reviewTarget?.title }}</span>
        </el-form-item>
        <el-form-item label="审核意见（可选）">
          <el-input v-model="reviewForm.remark" type="textarea" :rows="3" maxlength="500" />
        </el-form-item>
        <template v-if="!reviewStepChecking">
          <el-form-item v-if="reviewIsFinalStep" label="是否对外共享">
            <el-switch v-model="reviewForm.shared" active-text="共享" inactive-text="仅本机构可见" />
          </el-form-item>
          <p v-else class="muted" style="margin: 0 0 8px">
            当前为多级审批中间节点，末级审批通过后才可一并发布并设置共享范围。
          </p>
        </template>
      </el-form>
      <template #footer>
        <el-button @click="reviewDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="confirmPublishDoc">
          {{ reviewIsFinalStep ? '确认发布' : '确认通过' }}
        </el-button>
      </template>
    </el-dialog>

    <!-- 文献详情 -->
    <el-drawer v-model="detailVisible" title="文献详情" size="var(--drawer-md)">
      <template v-if="detailDoc">
        <h3>{{ detailDoc.title }}</h3>
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="分类">{{ detailDoc.category }}</el-descriptions-item>
          <el-descriptions-item label="版本">{{ detailDoc.version }}</el-descriptions-item>
          <el-descriptions-item label="状态">{{ docStatusLabel(detailDoc.docStatus) }}</el-descriptions-item>
          <el-descriptions-item label="上传人">{{ detailDoc.ownerName }}</el-descriptions-item>
          <el-descriptions-item label="审核人">{{ detailDoc.reviewer || '—' }}</el-descriptions-item>
          <el-descriptions-item label="审核意见">{{ detailDoc.reviewNote || '—' }}</el-descriptions-item>
        </el-descriptions>
        <p class="doc-summary">{{ detailDoc.summary }}</p>
        <div class="doc-content">{{ detailDoc.content }}</div>

        <div class="attach-head">
          <h4>附件</h4>
          <el-upload
            v-if="canWriteAttachment"
            :show-file-list="false"
            :auto-upload="false"
            :on-change="onAttachmentChange"
          >
            <el-button size="small" :loading="uploading">上传附件</el-button>
          </el-upload>
        </div>
        <el-table :data="detailAttachments" size="small">
          <el-table-column prop="fileName" label="文件名" min-width="220" show-overflow-tooltip />
          <el-table-column label="大小" width="90" align="right">
            <template #default="{ row }">{{ formatSize(row.fileSize) }}</template>
          </el-table-column>
          <el-table-column prop="uploadUserName" label="上传人" width="90" />
          <el-table-column label="操作" width="140" fixed="right" align="center">
            <template #default="{ row }">
              <el-button link type="primary" @click="downloadAttachment(row)">下载</el-button>
              <el-button v-if="canWriteAttachment" link type="danger" @click="removeAttachment(row)"
                >删除</el-button
              >
            </template>
          </el-table-column>
          <template #empty>
            <AppEmptyState compact description="暂无附件" />
          </template>
        </el-table>

        <h4>版本记录</h4>
        <el-timeline>
          <el-timeline-item
            v-for="item in detailVersions"
            :key="item.versionId"
            :timestamp="item.createTime || ''"
          >
            {{ item.version }} · {{ item.changeNote }} · {{ item.operator }}
          </el-timeline-item>
        </el-timeline>

        <el-collapse v-if="isOwnDoc(detailDoc)" v-model="approvalCollapse" class="approval-collapse">
          <el-collapse-item title="审批进度与记录" name="approval">
            <AppApprovalPanel
              ref="approvalPanelRef"
              biz-type="KNOWLEDGE_DOC"
              :biz-id="detailDoc.docId"
              :show-actions="!readOnly"
              @changed="() => { loadDocs(); if (detailDoc) openDetailById(detailDoc.docId, false) }"
            />
          </el-collapse-item>
        </el-collapse>
      </template>
    </el-drawer>
  </section>
</template>

<style scoped>
.resource-page {
  gap: var(--space-3);
}
.workspace-toolbar {
  display: flex;
  width: 100%;
}
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.doc-summary {
  margin: 12px 0;
  color: var(--el-text-color-regular);
}
.doc-content {
  white-space: pre-wrap;
  line-height: 1.8;
  padding: 12px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
  background: var(--el-fill-color-lighter);
}
.attach-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 8px;
}
.approval-collapse {
  margin-top: 12px;
  border-top: 1px solid var(--el-border-color-lighter);
}
</style>
