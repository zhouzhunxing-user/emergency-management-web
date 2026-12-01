<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Download, Plus, Refresh, Search } from '@element-plus/icons-vue'
import {
  auditKnowledgeDoc,
  deleteKnowledgeDoc,
  deleteShareRule,
  exportShareResources,
  generateShareText,
  getKnowledgeDoc,
  listKnowledgeDocs,
  listMaterials,
  listShareRecords,
  listShareRules,
  markKnowledgeDownload,
  saveKnowledgeDoc,
  saveShareRule,
  submitKnowledgeDoc,
} from '@/api/resource'
import { useAuthStore } from '@/stores/auth'
import type {
  KnowledgeDoc,
  KnowledgeVersion,
  ResourceMaterial,
  ResourceShareRecord,
  ResourceShareRule,
} from '@/types/resource'

const authStore = useAuthStore()
const tab = ref<'docs' | 'share'>('docs')
const shareTab = ref<'export' | 'records' | 'rules'>('export')
const loading = ref(false)
const submitting = ref(false)

const can = (permission: string) => authStore.hasPermission(permission)
const canCreate = computed(() => can('resource:knowledge:create'))
const canEdit = computed(() => can('resource:knowledge:edit'))
const canDelete = computed(() => can('resource:knowledge:delete'))
const canReview = computed(() => can('resource:knowledge:review'))
const canShare = computed(() => can('resource:share:export'))
const canRule = computed(() => can('resource:share:rule'))

const docCategories = ['处置经验', '技术规范', '案例汇编', '管理制度', '培训教材', '其他']
const docKeyword = ref('')
const docCategory = ref('')
const docStatus = ref('')
const docs = ref<KnowledgeDoc[]>([])
const docDialog = ref(false)
const docForm = reactive<Partial<KnowledgeDoc>>({})
const detailVisible = ref(false)
const detailDoc = ref<KnowledgeDoc>()
const detailVersions = ref<KnowledgeVersion[]>([])

const materials = ref<ResourceMaterial[]>([])
const shareSelection = ref<ResourceMaterial[]>([])
const shareTarget = ref('')
const shareChannel = ref('业务版移动端')
const shareFormat = ref('CSV')
const shareTextContent = ref('')
const shareDialog = ref(false)
const shareChannels = ['业务版移动端', 'QQ群', '微信群', '邻省推送']
const records = ref<ResourceShareRecord[]>([])
const rules = ref<ResourceShareRule[]>([])
const ruleDialog = ref(false)
const ruleForm = reactive<Partial<ResourceShareRule>>({})

const DOC_STATUS: Record<string, string> = {
  DRAFT: '草稿',
  PENDING: '待审核',
  PUBLISHED: '已发布',
  REJECTED: '已驳回',
}
const SHARE_STATUS: Record<string, string> = {
  SENT: '已推送',
  PENDING: '待确认',
  RECEIVED: '已接收',
  FAILED: '推送失败',
}
const SHARE_MODE: Record<string, string> = {
  MANUAL: '人工导出',
  AUTO: '自动推送',
  AGREEMENT: '协议推送',
}

onMounted(() => {
  void reload()
})

watch(
  () => authStore.scopeVersion,
  () => {
    docs.value = []
    materials.value = []
    records.value = []
    rules.value = []
    void reload()
  },
)

async function reload() {
  loading.value = true
  try {
    await Promise.all([loadDocs(), loadMaterials(), loadRecords(), loadRules()])
  } finally {
    loading.value = false
  }
}

async function loadDocs() {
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

async function loadMaterials() {
  try {
    materials.value = await listMaterials({})
  } catch {
    materials.value = []
  }
}

async function loadRecords() {
  try {
    records.value = await listShareRecords()
  } catch {
    records.value = []
  }
}

async function loadRules() {
  try {
    rules.value = await listShareRules()
  } catch {
    rules.value = []
  }
}

// ------------------------------------------------------------------ 文献

function openDoc(row?: KnowledgeDoc) {
  Object.assign(docForm, {
    docId: row?.docId,
    title: row?.title || '',
    category: row?.category || '处置经验',
    tags: row?.tags || '',
    summary: row?.summary || '',
    content: row?.content || '',
  })
  docDialog.value = true
}

async function submitDoc() {
  if (!docForm.title?.trim() || !docForm.category) {
    ElMessage.warning('请填写文献标题并选择分类')
    return
  }
  submitting.value = true
  try {
    await saveKnowledgeDoc(docForm)
    ElMessage.success(docForm.docId ? '文献已更新，需重新提交审核' : '文献草稿已保存')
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
    ElMessage.success('已提交审核')
    await loadDocs()
  } catch {
    /* request 层提示 */
  }
}

async function reviewDoc(row: KnowledgeDoc, approved: boolean) {
  let remark: string
  let shared = false
  if (approved) {
    const result = await ElMessageBox.prompt('审核意见（可选），并选择是否共享', '审核通过', {
      inputValue: '内容符合要求，同意发布',
      confirmButtonText: '发布',
    }).catch(() => undefined)
    if (!result) return
    remark = result.value?.trim() || ''
    shared = true
  } else {
    const result = await ElMessageBox.prompt('请填写退回原因', '审核退回', {
      inputValidator: (value) => (value?.trim() ? true : '请填写退回原因'),
    }).catch(() => undefined)
    if (!result) return
    remark = result.value.trim()
  }
  try {
    await auditKnowledgeDoc(row.docId, { approved, remark, shared })
    ElMessage.success(approved ? '已发布' : '已退回')
    await loadDocs()
  } catch {
    /* request 层提示 */
  }
}

async function openDetail(row: KnowledgeDoc) {
  try {
    const data = await getKnowledgeDoc(row.docId)
    detailDoc.value = data.doc
    detailVersions.value = data.versions
    detailVisible.value = true
    await markKnowledgeDownload(row.docId)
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

// ------------------------------------------------------------------ 共享

function onShareSelection(rows: ResourceMaterial[]) {
  shareSelection.value = rows
}

async function exportShare() {
  if (!shareSelection.value.length) {
    ElMessage.warning('请勾选要共享的资源')
    return
  }
  if (!shareTarget.value.trim()) {
    ElMessage.warning('请填写接收方')
    return
  }
  try {
    const blob = await exportShareResources({
      materialIds: shareSelection.value.map((item) => item.materialId),
      target: shareTarget.value.trim(),
      channel: shareChannel.value,
      mode: shareChannel.value === '邻省推送' ? 'AGREEMENT' : 'MANUAL',
      format: shareFormat.value,
    })
    saveBlob(blob, `应急资源共享-${shareTarget.value.trim()}.csv`)
    ElMessage.success('已生成共享文件并记录共享台账')
    await loadRecords()
    shareTab.value = 'records'
  } catch {
    /* request 层提示 */
  }
}

async function buildShareText() {
  if (!shareSelection.value.length) {
    ElMessage.warning('请勾选要共享的资源')
    return
  }
  try {
    shareTextContent.value = await generateShareText(
      shareSelection.value.map((item) => item.materialId),
    )
    shareDialog.value = true
  } catch {
    /* request 层提示 */
  }
}

async function copyShareText() {
  try {
    await globalThis.navigator.clipboard.writeText(shareTextContent.value)
    ElMessage.success('已复制，可粘贴到 QQ/微信群')
  } catch {
    ElMessage.warning('浏览器未允许复制，请手动选择文本复制')
  }
}

function saveBlob(blob: globalThis.Blob, fileName: string) {
  const url = globalThis.URL.createObjectURL(blob)
  const anchor = globalThis.document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  globalThis.URL.revokeObjectURL(url)
}

function openRule(row?: ResourceShareRule) {
  Object.assign(ruleForm, {
    ruleId: row?.ruleId,
    ruleName: row?.ruleName || '',
    target: row?.target || '',
    categories: row?.categories || '',
    shareMode: row?.shareMode || 'MANUAL',
    enabled: row?.enabled ?? 1,
    note: row?.note || '',
  })
  ruleDialog.value = true
}

async function submitRule() {
  if (!ruleForm.ruleName?.trim()) {
    ElMessage.warning('请填写规则名称')
    return
  }
  submitting.value = true
  try {
    await saveShareRule(ruleForm)
    ElMessage.success('共享规则已保存')
    ruleDialog.value = false
    await loadRules()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function removeRule(row: ResourceShareRule) {
  const confirmed = await ElMessageBox.confirm(`确认删除规则「${row.ruleName}」？`, '删除规则', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteShareRule(row.ruleId)
    ElMessage.success('已删除')
    await loadRules()
  } catch {
    /* request 层提示 */
  }
}

function docStatusLabel(status: string) {
  return DOC_STATUS[status] || status
}
function docStatusTag(status: string) {
  if (status === 'PUBLISHED') return 'success'
  if (status === 'REJECTED') return 'danger'
  if (status === 'PENDING') return 'warning'
  return 'info'
}
function shareStatusLabel(status: string) {
  return SHARE_STATUS[status] || status
}
function shareModeLabel(mode: string) {
  return SHARE_MODE[mode] || mode
}
</script>

<template>
  <section class="resource-page">
    <header class="page-header">
      <div>
        <h2>知识文献</h2>
        <p>应急资料建档、审核发布、版本管理与共享；共享记录与规则可追溯。</p>
      </div>
      <div class="header-actions">
        <el-button :icon="Refresh" :loading="loading" @click="reload">刷新</el-button>
      </div>
    </header>

    <div class="page-card">
      <el-tabs v-model="tab">
        <el-tab-pane label="知识文献" name="docs">
          <div class="toolbar">
            <el-input
              v-model="docKeyword"
              placeholder="标题 / 标签 / 摘要"
              clearable
              style="width: 220px"
              @keyup.enter="loadDocs"
            />
            <el-select v-model="docCategory" placeholder="分类" clearable style="width: 130px">
              <el-option v-for="item in docCategories" :key="item" :label="item" :value="item" />
            </el-select>
            <el-select v-model="docStatus" placeholder="状态" clearable style="width: 120px">
              <el-option label="草稿" value="DRAFT" />
              <el-option label="待审核" value="PENDING" />
              <el-option label="已发布" value="PUBLISHED" />
              <el-option label="已驳回" value="REJECTED" />
            </el-select>
            <el-button :icon="Search" @click="loadDocs">查询</el-button>
            <div class="toolbar-right">
              <el-button v-if="canCreate" type="primary" :icon="Plus" @click="openDoc()"
                >新建文献</el-button
              >
            </div>
          </div>
          <el-table v-loading="loading" :data="docs" size="small" row-key="docId" empty-text="暂无文献">
            <el-table-column label="文献标题" min-width="280">
              <template #default="{ row }">
                <el-button link type="primary" @click="openDetail(row)">{{ row.title }}</el-button>
                <div class="muted">{{ row.tags || row.summary || '—' }}</div>
              </template>
            </el-table-column>
            <el-table-column prop="category" label="分类" width="110" />
            <el-table-column prop="version" label="版本" width="80" align="center" />
            <el-table-column label="状态" width="95" align="center">
              <template #default="{ row }">
                <el-tag :type="docStatusTag(row.docStatus)" size="small">{{
                  docStatusLabel(row.docStatus)
                }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="共享" width="70" align="center">
              <template #default="{ row }">{{ row.shared ? '是' : '否' }}</template>
            </el-table-column>
            <el-table-column prop="ownerName" label="上传人" width="90" />
            <el-table-column prop="downloads" label="查看" width="70" align="center" />
            <el-table-column label="操作" width="230" fixed="right">
              <template #default="{ row }">
                <el-button v-if="canEdit" link type="primary" @click="openDoc(row)">编辑</el-button>
                <el-button
                  v-if="canCreate && ['DRAFT', 'REJECTED'].includes(row.docStatus)"
                  link
                  type="success"
                  @click="submitReview(row)"
                  >提交审核</el-button
                >
                <template v-if="canReview && row.docStatus === 'PENDING'">
                  <el-button link type="success" @click="reviewDoc(row, true)">发布</el-button>
                  <el-button link type="warning" @click="reviewDoc(row, false)">退回</el-button>
                </template>
                <el-button v-if="canDelete" link type="danger" @click="removeDoc(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-tab-pane>

        <el-tab-pane label="资源共享" name="share">
          <el-tabs v-model="shareTab">
            <el-tab-pane label="选择共享" name="export">
              <div class="toolbar">
                <span class="muted">勾选需要共享的物资，填写接收方后导出或生成群消息文本。</span>
                <div class="toolbar-right">
                  <el-button v-if="canShare" @click="buildShareText">生成群消息</el-button>
                  <el-button v-if="canShare" type="primary" :icon="Download" @click="exportShare"
                    >导出共享</el-button
                  >
                </div>
              </div>
              <el-row :gutter="12" class="share-form">
                <el-col :span="8">
                  <el-form-item label="接收方">
                    <el-input v-model="shareTarget" placeholder="如交投集团 / 山西省交通运输厅" />
                  </el-form-item>
                </el-col>
                <el-col :span="8">
                  <el-form-item label="共享渠道">
                    <el-select v-model="shareChannel" style="width: 100%">
                      <el-option v-for="item in shareChannels" :key="item" :label="item" :value="item" />
                    </el-select>
                  </el-form-item>
                </el-col>
                <el-col :span="8">
                  <el-form-item label="导出格式">
                    <el-select v-model="shareFormat" style="width: 100%">
                      <el-option label="CSV" value="CSV" />
                      <el-option label="文本" value="TEXT" />
                    </el-select>
                  </el-form-item>
                </el-col>
              </el-row>
              <el-table
                :data="materials"
                size="small"
                row-key="materialId"
                max-height="380"
                empty-text="暂无物资"
                @selection-change="onShareSelection"
              >
                <el-table-column type="selection" width="46" />
                <el-table-column prop="materialName" label="物资" min-width="180" />
                <el-table-column prop="categoryName" label="分类" width="110" />
                <el-table-column label="可供共享" width="120">
                  <template #default="{ row }">{{ row.quantity }} {{ row.unit }}</template>
                </el-table-column>
                <el-table-column prop="location" label="存放位置" min-width="180" show-overflow-tooltip />
                <el-table-column prop="ownerName" label="负责人" width="90" />
              </el-table>
            </el-tab-pane>

            <el-tab-pane label="共享记录" name="records">
              <el-table :data="records" size="small" row-key="recordId" empty-text="暂无共享记录">
                <el-table-column prop="target" label="接收方" min-width="170" />
                <el-table-column prop="channel" label="渠道" width="130" />
                <el-table-column label="方式" width="100">
                  <template #default="{ row }">{{ shareModeLabel(row.shareMode) }}</template>
                </el-table-column>
                <el-table-column prop="scope" label="共享内容" min-width="240" show-overflow-tooltip />
                <el-table-column prop="format" label="格式" width="70" align="center" />
                <el-table-column prop="operator" label="操作人" width="90" />
                <el-table-column label="状态" width="95" align="center">
                  <template #default="{ row }">
                    <el-tag :type="row.recordStatus === 'RECEIVED' ? 'success' : row.recordStatus === 'FAILED' ? 'danger' : 'warning'" size="small">
                      {{ shareStatusLabel(row.recordStatus) }}
                    </el-tag>
                  </template>
                </el-table-column>
                <el-table-column prop="shareTime" label="时间" width="160" />
              </el-table>
            </el-tab-pane>

            <el-tab-pane label="共享规则" name="rules">
              <div class="toolbar">
                <span class="muted">规则用于约定自动/协议共享对象，本期仅做配置与记录，实际推送通道未接入。</span>
                <div class="toolbar-right">
                  <el-button v-if="canRule" type="primary" :icon="Plus" @click="openRule()"
                    >新增规则</el-button
                  >
                </div>
              </div>
              <el-table :data="rules" size="small" row-key="ruleId" empty-text="暂无共享规则">
                <el-table-column prop="ruleName" label="规则" min-width="200" />
                <el-table-column prop="target" label="共享对象" min-width="180" />
                <el-table-column prop="categories" label="分类" width="160" />
                <el-table-column label="方式" width="100">
                  <template #default="{ row }">{{ shareModeLabel(row.shareMode) }}</template>
                </el-table-column>
                <el-table-column label="启用" width="70" align="center">
                  <template #default="{ row }">{{ row.enabled ? '是' : '否' }}</template>
                </el-table-column>
                <el-table-column prop="note" label="说明" min-width="220" show-overflow-tooltip />
                <el-table-column label="操作" width="140" fixed="right">
                  <template #default="{ row }">
                    <el-button v-if="canRule" link type="primary" @click="openRule(row)">编辑</el-button>
                    <el-button v-if="canRule" link type="danger" @click="removeRule(row)">删除</el-button>
                  </template>
                </el-table-column>
              </el-table>
            </el-tab-pane>
          </el-tabs>
        </el-tab-pane>
      </el-tabs>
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
        <p class="muted">保存后为草稿，需要在列表中提交审核；审核通过后发布。</p>
      </el-form>
      <template #footer>
        <el-button @click="docDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitDoc">保存草稿</el-button>
      </template>
    </el-dialog>

    <!-- 文献详情 -->
    <el-drawer v-model="detailVisible" title="文献详情" size="min(640px, 94vw)">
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
      </template>
    </el-drawer>

    <!-- 共享文本 -->
    <el-dialog v-model="shareDialog" title="群消息文本" width="560px">
      <el-input v-model="shareTextContent" type="textarea" :rows="10" readonly />
      <template #footer>
        <el-button @click="shareDialog = false">关闭</el-button>
        <el-button type="primary" @click="copyShareText">复制文本</el-button>
      </template>
    </el-dialog>

    <!-- 共享规则 -->
    <el-dialog v-model="ruleDialog" :title="ruleForm.ruleId ? '编辑共享规则' : '新增共享规则'" width="520px">
      <el-form label-position="top">
        <el-form-item label="规则名称" required><el-input v-model="ruleForm.ruleName" /></el-form-item>
        <el-form-item label="共享对象"><el-input v-model="ruleForm.target" /></el-form-item>
        <el-form-item label="共享分类"><el-input v-model="ruleForm.categories" placeholder="如 物资,防护类" /></el-form-item>
        <el-form-item label="共享方式">
          <el-select v-model="ruleForm.shareMode" style="width: 100%">
            <el-option label="人工导出" value="MANUAL" />
            <el-option label="自动推送" value="AUTO" />
            <el-option label="协议推送" value="AGREEMENT" />
          </el-select>
        </el-form-item>
        <el-form-item label="启用"
          ><el-switch v-model="ruleForm.enabled" :active-value="1" :inactive-value="0"
        /></el-form-item>
        <el-form-item label="说明"><el-input v-model="ruleForm.note" type="textarea" :rows="2" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="ruleDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitRule">保存</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.resource-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.header-actions,
.toolbar,
.toolbar-right {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.toolbar {
  margin-bottom: 12px;
}
.toolbar-right {
  margin-left: auto;
}
.share-form {
  margin-bottom: 8px;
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
</style>
