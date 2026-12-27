<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox, type UploadRequestOptions } from 'element-plus'
import {
  CircleCheck,
  Close,
  Delete,
  Download,
  Edit,
  Plus,
  Refresh,
  Star,
  Upload,
} from '@element-plus/icons-vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import { useAuthStore } from '@/stores/auth'
import {
  addEvalReplayNode,
  confirmEvalReplay,
  confirmEvalReplayExtract,
  deleteEvalReplayNode,
  editEvalReplayNode,
  extractEvalReplay,
  getEvalReplay,
  reopenEvalReplay,
} from '@/api/evaluation'
import {
  deleteCommonAttachment,
  downloadCommonAttachment,
  listCommonAttachments,
  uploadCommonAttachment,
} from '@/api/attachment'
import type { CommonAttachment } from '@/types/resource'
import type {
  EvalReplayDetail,
  EvalReplayMediaType,
  EvalReplayNode,
  EvalReplayNodeRequest,
  EvalReplayStage,
} from '@/types/evaluation'
import { downloadBlob } from '@/utils/download'

const props = defineProps<{
  modelValue: boolean
  taskId?: number
  /** 上层传入的可编辑开关（任务草稿态）；与 eval:replay:edit 权限同时满足才可写 */
  editable?: boolean
}>()
const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  changed: []
}>()

const STAGE_OPTIONS: Array<{ value: EvalReplayStage; label: string }> = [
  { value: 'REPORT', label: '上报' },
  { value: 'TRANSFER', label: '流转' },
  { value: 'DISPOSE', label: '处置' },
  { value: 'COMMAND', label: '指挥调度' },
  { value: 'OTHER', label: '其他' },
]
const MEDIA_OPTIONS: Array<{ value: EvalReplayMediaType; label: string }> = [
  { value: 'TEXT', label: '文字' },
  { value: 'CHART', label: '图表' },
  { value: 'IMAGE', label: '图片' },
  { value: 'AUDIO', label: '音频' },
  { value: 'VIDEO', label: '视频' },
]

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const loading = ref(false)
const extracting = ref(false)
const confirming = ref(false)
const detail = ref<EvalReplayDetail | null>(null)
const stageFilter = ref('')
/** 仅看大事记：isKey=1 的关键节点 */
const keyOnly = ref(false)

const nodes = computed(() => detail.value?.nodes ?? [])
const authStore = useAuthStore()
// 只读视图或缺少再现编辑权时，节点行与材料删除按钮一律不出现
const canEditReplay = computed(
  () => !authStore.readOnly && authStore.hasPermission('eval:replay:edit'),
)
const editable = computed(
  () => props.editable !== false && detail.value?.editable === true && canEditReplay.value,
)
const isConfirmed = computed(() => detail.value?.replay?.status === 'CONFIRMED')
// 已确认态必须先「重新打开」，编辑/上传/删除一律锁定
const canMutate = computed(() => editable.value && !isConfirmed.value)
const lockedByTask = computed(() => detail.value?.lockedByTask === true)
const keyCount = computed(() => nodes.value.filter((node) => node.isKey).length)
const totalMinutes = computed(() =>
  nodes.value.reduce((sum, node) => sum + (node.durationMinutes ?? 0), 0),
)
const stageDurations = computed(() => {
  const buckets = new Map<string, number>()
  for (const node of nodes.value) {
    const mins = Math.max(0, Number(node.durationMinutes ?? 0))
    if (mins <= 0) continue
    buckets.set(node.stage, (buckets.get(node.stage) ?? 0) + mins)
  }
  const total = Array.from(buckets.values()).reduce((sum, v) => sum + v, 0) || 1
  return STAGE_OPTIONS.map((opt) => {
    const minutes = buckets.get(opt.value) ?? 0
    return {
      stage: opt.value,
      label: opt.label,
      minutes,
      percent: Math.round((minutes / total) * 100),
    }
  }).filter((item) => item.minutes > 0)
})
const filteredNodes = computed(() =>
  nodes.value
    .filter((node) => (stageFilter.value ? node.stage === stageFilter.value : true))
    .filter((node) => (keyOnly.value ? node.isKey === 1 : true)),
)
const statusText = computed(() => {
  if (!detail.value?.replay) return '未提取'
  return isConfirmed.value ? '已完成' : '已提取'
})
const statusType = computed(() => {
  if (!detail.value?.replay) return 'info'
  return isConfirmed.value ? 'success' : 'primary'
})

watch(
  () => [props.modelValue, props.taskId],
  () => {
    if (props.modelValue) void load()
  },
)

async function load() {
  if (!props.taskId) {
    detail.value = null
    return
  }
  loading.value = true
  try {
    detail.value = await getEvalReplay(props.taskId)
    if (!detail.value.replay) stageFilter.value = ''
  } catch {
    detail.value = null
  } finally {
    loading.value = false
  }
}

function stageLabel(stage: string) {
  return STAGE_OPTIONS.find((item) => item.value === stage)?.label ?? stage
}

function mediaLabel(media?: string | null) {
  return MEDIA_OPTIONS.find((item) => item.value === media)?.label ?? '文字'
}

function attachmentCount(node: EvalReplayNode) {
  return node.attachmentIds ? node.attachmentIds.split(',').filter(Boolean).length : 0
}

function nodePayload(
  node: EvalReplayNode,
  overrides: Partial<EvalReplayNodeRequest> = {},
): EvalReplayNodeRequest {
  if (node.sourceType === 'AUTO') {
    return { isKey: node.isKey, ...overrides }
  }
  return {
    stage: node.stage,
    nodeTime: node.nodeTime,
    title: node.title,
    detail: node.detail ?? null,
    actor: node.actor ?? null,
    mediaType: node.mediaType ?? 'TEXT',
    attachmentIds: node.attachmentIds ?? null,
    isKey: node.isKey,
    ...overrides,
  }
}

// ------------------------------------------------------------------ 自动提取（一步写入再现草稿，免二次预览弹窗）

async function doExtract() {
  if (!props.taskId) return
  extracting.value = true
  try {
    const rows = await extractEvalReplay(props.taskId)
    detail.value = await confirmEvalReplayExtract(props.taskId)
    ElMessage.success(rows.length ? `已自动提取 ${rows.length} 个过程节点` : '已同步事件过程节点')
    emit('changed')
  } catch {
    /* request 层提示 */
  } finally {
    extracting.value = false
  }
}

// ------------------------------------------------------------------ 节点维护
const nodeFormVisible = ref(false)
const nodeFormMode = ref<'create' | 'edit'>('create')
const editingNodeId = ref<number | null>(null)
const savingNode = ref(false)
const nodeForm = reactive({
  stage: 'DISPOSE' as EvalReplayStage,
  nodeTime: '',
  title: '',
  detail: '',
  actor: '',
  mediaType: 'TEXT' as EvalReplayMediaType,
  isKey: 0,
  // 编辑文本时必须透传，否则已挂接的附件会被清空
  attachmentIds: '' as string | null,
})

function resetForm() {
  nodeForm.stage = 'DISPOSE'
  nodeForm.nodeTime = ''
  nodeForm.title = ''
  nodeForm.detail = ''
  nodeForm.actor = ''
  nodeForm.mediaType = 'TEXT'
  nodeForm.isKey = 0
  nodeForm.attachmentIds = null
}

function openCreate() {
  nodeFormMode.value = 'create'
  editingNodeId.value = null
  resetForm()
  nodeFormVisible.value = true
}

function openEdit(node: EvalReplayNode) {
  if (node.sourceType !== 'MANUAL' || !node.nodeId) return
  nodeFormMode.value = 'edit'
  editingNodeId.value = node.nodeId
  nodeForm.stage = node.stage
  nodeForm.nodeTime = node.nodeTime
  nodeForm.title = node.title
  nodeForm.detail = node.detail ?? ''
  nodeForm.actor = node.actor ?? ''
  nodeForm.mediaType = node.mediaType ?? 'TEXT'
  nodeForm.isKey = node.isKey
  nodeForm.attachmentIds = node.attachmentIds ?? null
  nodeFormVisible.value = true
}

async function saveNode() {
  if (!nodeForm.nodeTime) {
    ElMessage.warning('请填写节点时间')
    return
  }
  if (!nodeForm.title.trim()) {
    ElMessage.warning('请填写节点标题')
    return
  }
  savingNode.value = true
  try {
    const payload: EvalReplayNodeRequest = {
      taskId: props.taskId,
      stage: nodeForm.stage,
      nodeTime: nodeForm.nodeTime,
      title: nodeForm.title.trim(),
      detail: nodeForm.detail || null,
      actor: nodeForm.actor || null,
      mediaType: nodeForm.mediaType,
      isKey: nodeForm.isKey,
      attachmentIds: nodeForm.attachmentIds ?? null,
    }
    if (nodeFormMode.value === 'create') {
      await addEvalReplayNode(payload)
      ElMessage.success('节点已新增')
    } else if (editingNodeId.value) {
      await editEvalReplayNode(editingNodeId.value, payload)
      ElMessage.success('节点已保存')
    }
    nodeFormVisible.value = false
    await load()
  } catch {
    /* request 层提示 */
  } finally {
    savingNode.value = false
  }
}

async function toggleKey(node: EvalReplayNode) {
  if (!node.nodeId) return
  try {
    await editEvalReplayNode(node.nodeId, nodePayload(node, { isKey: node.isKey ? 0 : 1 }))
    ElMessage.success(node.isKey ? '已取消关键节点' : '已设为关键节点')
    await load()
  } catch {
    /* request 层提示 */
  }
}

async function removeNode(node: EvalReplayNode) {
  if (!node.nodeId) return
  const confirmed = await ElMessageBox.confirm(`确认删除节点「${node.title}」？`, '删除节点', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteEvalReplayNode(node.nodeId)
    ElMessage.success('节点已删除')
    await load()
  } catch {
    /* request 层提示 */
  }
}

// ------------------------------------------------------------------ 完成与重新打开
async function doConfirm() {
  if (!props.taskId) return
  const confirmed = await ElMessageBox.confirm(
    '完成后本事件的处置效果与灾害损失评估任务即可确认结果，确认完成再现？',
    '完成再现',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  confirming.value = true
  try {
    detail.value = await confirmEvalReplay(props.taskId)
    ElMessage.success('过程再现已完成')
    emit('changed')
  } catch {
    /* request 层提示 */
  } finally {
    confirming.value = false
  }
}

async function doReopen() {
  if (!props.taskId) return
  const confirmed = await ElMessageBox.confirm('重新打开后评估任务将回到未再现状态，确认继续？', '重新打开', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    detail.value = await reopenEvalReplay(props.taskId)
    ElMessage.success('已重新打开，可补充节点后再次完成')
    emit('changed')
  } catch {
    /* request 层提示 */
  }
}

// ------------------------------------------------------------------ 节点材料
const attachmentVisible = ref(false)
const attachmentNode = ref<EvalReplayNode | null>(null)
const attachmentRows = ref<CommonAttachment[]>([])
const attachmentLoading = ref(false)
const attachmentUploading = ref(false)

async function openAttachments(node: EvalReplayNode) {
  attachmentNode.value = node
  attachmentVisible.value = true
  await loadAttachments()
}

async function loadAttachments() {
  const nodeId = attachmentNode.value?.nodeId
  if (!nodeId) {
    attachmentRows.value = []
    return
  }
  attachmentLoading.value = true
  try {
    attachmentRows.value = await listCommonAttachments('EVAL_REPLAY', nodeId)
  } catch {
    attachmentRows.value = []
  } finally {
    attachmentLoading.value = false
  }
}

async function syncAttachmentIds() {
  const node = attachmentNode.value
  if (!node?.nodeId) return
  const ids = attachmentRows.value.map((row) => row.attachmentId).join(',')
  try {
    await editEvalReplayNode(node.nodeId, nodePayload(node, { attachmentIds: ids }))
    node.attachmentIds = ids
  } catch {
    /* request 层提示 */
  }
}

async function uploadAttachment(options: UploadRequestOptions) {
  const node = attachmentNode.value
  if (!node?.nodeId || attachmentUploading.value) return
  attachmentUploading.value = true
  try {
    await uploadCommonAttachment('EVAL_REPLAY', node.nodeId, options.file)
    ElMessage.success('材料已上传')
    await loadAttachments()
    await syncAttachmentIds()
  } catch {
    /* request 层提示 */
  } finally {
    attachmentUploading.value = false
  }
}

async function downloadAttachment(row: CommonAttachment) {
  try {
    const blob = await downloadCommonAttachment(row.attachmentId)
    downloadBlob(blob, row.fileName)
  } catch {
    /* request 层提示 */
  }
}

async function removeAttachment(row: CommonAttachment) {
  const confirmed = await ElMessageBox.confirm(`确认删除材料「${row.fileName}」？`, '删除材料', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteCommonAttachment(row.attachmentId)
    ElMessage.success('材料已删除')
    await loadAttachments()
    await syncAttachmentIds()
  } catch {
    /* request 层提示 */
  }
}

// ------------------------------------------------------------------ 图片/音频/视频在线预览
const mediaPreviewVisible = ref(false)
const mediaPreviewUrl = ref('')
const mediaPreviewKind = ref<'IMAGE' | 'AUDIO' | 'VIDEO'>('IMAGE')
const mediaPreviewName = ref('')

/** 节点展示形式为 IMAGE/AUDIO/VIDEO 时，材料支持弹层在线预览 */
function canPreviewMedia() {
  const media = attachmentNode.value?.mediaType
  return media === 'IMAGE' || media === 'AUDIO' || media === 'VIDEO'
}

function clearPreviewUrl() {
  if (mediaPreviewUrl.value) {
    URL.revokeObjectURL(mediaPreviewUrl.value)
    mediaPreviewUrl.value = ''
  }
}

async function previewAttachment(row: CommonAttachment) {
  const media = attachmentNode.value?.mediaType
  if (media !== 'IMAGE' && media !== 'AUDIO' && media !== 'VIDEO') return
  try {
    const blob = await downloadCommonAttachment(row.attachmentId)
    clearPreviewUrl()
    mediaPreviewUrl.value = URL.createObjectURL(blob)
    mediaPreviewKind.value = media
    mediaPreviewName.value = row.fileName
    mediaPreviewVisible.value = true
  } catch {
    /* request 层提示 */
  }
}

function closeMediaPreview() {
  mediaPreviewVisible.value = false
  clearPreviewUrl()
}

onBeforeUnmount(clearPreviewUrl)

function sizeText(size: number) {
  return size >= 1024 * 1024
    ? `${(size / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(size / 1024))} KB`
}
</script>

<template>
  <el-drawer v-model="visible" size="var(--drawer-lg)" :with-header="false" destroy-on-close>
    <div class="replay-shell">
      <header class="replay-head">
        <div class="replay-head__main">
          <div class="replay-head__eyebrow">事件过程再现</div>
          <h2>{{ detail?.event?.title || '事件过程再现' }}</h2>
          <div class="replay-head__meta">
            <span v-if="detail?.event?.eventNo">事件编号：{{ detail.event.eventNo }}</span>
            <el-tag v-if="detail?.event?.level" size="small" effect="light">{{ detail.event.level }}</el-tag>
            <span v-if="detail?.task?.taskNo">任务编号：{{ detail.task.taskNo }}</span>
            <AppStatusTag :status="statusText" :type="statusType" />
          </div>
        </div>
        <el-button link :icon="Close" title="关闭" aria-label="关闭" @click="visible = false" />
      </header>

      <el-alert
        v-if="lockedByTask"
        type="warning"
        :closable="false"
        show-icon
        title="同事件已有已确认或归档的评估任务，共享过程再现已锁定，如需修改请先撤回对应评估任务"
        class="replay-lock-alert"
      />

      <div class="replay-toolbar">
        <div class="replay-stats">
          <span>节点 <strong>{{ nodes.length }}</strong> 个</span>
          <span>关键节点 <strong>{{ keyCount }}</strong> 个</span>
          <span v-if="nodes.length">全程 <strong>{{ totalMinutes }}</strong> 分钟</span>
        </div>
        <div class="replay-actions">
          <el-button
            v-if="canMutate"
            v-permission="'eval:replay:edit'"
            :icon="Refresh"
            :loading="extracting"
            @click="doExtract"
          >
            自动提取
          </el-button>
          <el-button v-if="canMutate" v-permission="'eval:replay:edit'" :icon="Plus" @click="openCreate">
            新增节点
          </el-button>
          <el-button
            v-if="editable && isConfirmed"
            v-permission="'eval:replay:edit'"
            @click="doReopen"
          >
            重新打开
          </el-button>
          <el-button
            v-if="canMutate"
            v-permission="'eval:replay:edit'"
            type="primary"
            :icon="CircleCheck"
            :loading="confirming"
            @click="doConfirm"
          >
            完成再现
          </el-button>
        </div>
      </div>

      <div v-if="editable && !isConfirmed" class="replay-hint">
        可随时保存并完成过程再现，关键节点将组成事件大事记作为复盘与报告依据。
      </div>

      <div v-loading="loading" class="replay-body">
        <AppEmptyState v-if="!loading && !detail?.replay" description="尚未提取事件过程节点">
          <el-button
            v-if="canMutate"
            v-permission="'eval:replay:edit'"
            type="primary"
            :icon="Refresh"
            @click="doExtract"
          >
            自动提取
          </el-button>
        </AppEmptyState>
        <template v-else>
          <div class="replay-filter">
            <el-radio-group v-model="keyOnly" size="small" aria-label="节点筛选">
              <el-radio-button :value="false">全部节点</el-radio-button>
              <el-radio-button :value="true">仅看大事记</el-radio-button>
            </el-radio-group>
            <el-select v-model="stageFilter" size="small" style="width: 140px">
              <el-option label="全部阶段" value="" />
              <el-option
                v-for="item in STAGE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
            <span class="muted">按时间排序，可标记关键节点组成大事记</span>
          </div>

          <div v-if="stageDurations.length" class="stage-bars">
            <div class="stage-bars__title">各处置阶段耗时分布（总计 {{ totalMinutes }} 分钟）</div>
            <div v-for="item in stageDurations" :key="item.stage" class="stage-bar-row">
              <span class="stage-bar-label">{{ item.label }}</span>
              <div class="stage-bar-track">
                <div class="stage-bar-fill" :style="{ width: `${Math.max(4, item.percent)}%` }" />
              </div>
              <span class="stage-bar-val">{{ item.minutes }} 分钟（{{ item.percent }}%）</span>
            </div>
          </div>

          <el-timeline v-if="filteredNodes.length" class="replay-timeline">
            <el-timeline-item
              v-for="node in filteredNodes"
              :key="node.nodeId"
              :timestamp="node.nodeTime"
              placement="top"
              :type="node.isKey ? 'primary' : undefined"
            >
              <div class="node-card" :class="{ 'node-card--key': node.isKey }">
                <div class="node-head">
                  <div class="node-title">
                    <el-tag size="small" effect="plain">{{ stageLabel(node.stage) }}</el-tag>
                    <strong>{{ node.title }}</strong>
                    <el-tag v-if="node.isKey" size="small" type="warning" effect="light">
                      <el-icon><Star /></el-icon>
                      关键节点
                    </el-tag>
                    <el-tag v-if="node.sourceType === 'MANUAL'" size="small" type="info" effect="plain">
                      人工
                    </el-tag>
                  </div>
                  <div v-if="canMutate" class="node-actions">
                    <el-button link type="primary" size="small" @click="toggleKey(node)">
                      {{ node.isKey ? '取消关键' : '设为关键' }}
                    </el-button>
                    <el-button
                      v-if="node.sourceType === 'MANUAL'"
                      link
                      type="primary"
                      size="small"
                      :icon="Edit"
                      @click="openEdit(node)"
                    >
                      编辑
                    </el-button>
                    <el-button
                      v-if="node.sourceType === 'MANUAL'"
                      link
                      type="danger"
                      size="small"
                      :icon="Delete"
                      @click="removeNode(node)"
                    >
                      删除
                    </el-button>
                  </div>
                </div>
                <div class="node-meta">
                  <span v-if="node.actor">操作人：{{ node.actor }}</span>
                  <span v-if="node.durationMinutes !== null && node.durationMinutes !== undefined">
                    距上一节点 {{ node.durationMinutes }} 分钟
                  </span>
                  <span>展示形式：{{ mediaLabel(node.mediaType) }}</span>
                </div>
                <p v-if="node.detail" class="node-detail">{{ node.detail }}</p>
                <div v-if="node.mediaType === 'CHART'" class="node-chart-preview">
                  <div class="node-chart-preview__head">图表指标预览</div>
                  <div class="node-chart-preview__bar">
                    <span class="node-chart-preview__label">节点耗时</span>
                    <div class="stage-bar-track">
                      <div
                        class="stage-bar-fill"
                        :style="{ width: `${Math.min(100, Math.max(8, Math.round(((node.durationMinutes ?? 0) / (totalMinutes || 1)) * 100)))}%` }"
                      />
                    </div>
                    <span class="stage-bar-val">{{ node.durationMinutes ?? 0 }} 分钟</span>
                  </div>
                </div>
                <div class="node-attachments">
                  <span class="muted">材料 {{ attachmentCount(node) }} 个</span>
                  <el-button link type="primary" size="small" @click="openAttachments(node)">
                    {{ canMutate ? '查看/上传材料' : '查看材料' }}
                  </el-button>
                </div>
              </div>
            </el-timeline-item>
          </el-timeline>
          <AppEmptyState v-else description="当前筛选条件下没有节点" />
        </template>
      </div>
    </div>

    <el-dialog
      v-model="nodeFormVisible"
      :title="nodeFormMode === 'create' ? '新增再现节点' : '编辑再现节点'"
      width="640px"
      append-to-body
      destroy-on-close
    >
      <el-form label-position="top">
        <div class="form-grid">
          <el-form-item label="阶段" required>
            <el-select v-model="nodeForm.stage" style="width: 100%">
              <el-option
                v-for="item in STAGE_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="节点时间" required>
            <el-date-picker
              v-model="nodeForm.nodeTime"
              type="datetime"
              value-format="YYYY-MM-DD HH:mm:ss"
              placeholder="选择节点时间"
              style="width: 100%"
            />
          </el-form-item>
          <el-form-item label="操作人或单位">
            <el-input v-model="nodeForm.actor" maxlength="100" placeholder="填写操作人或单位" />
          </el-form-item>
          <el-form-item label="展示形式">
            <el-select v-model="nodeForm.mediaType" style="width: 100%">
              <el-option
                v-for="item in MEDIA_OPTIONS"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item label="标题" required>
          <el-input v-model="nodeForm.title" maxlength="200" placeholder="填写节点标题" />
        </el-form-item>
        <el-form-item label="详情">
          <el-input
            v-model="nodeForm.detail"
            type="textarea"
            :rows="3"
            maxlength="1000"
            show-word-limit
            placeholder="填写节点详情"
          />
        </el-form-item>
        <el-form-item label="关键节点">
          <el-switch v-model="nodeForm.isKey" :active-value="1" :inactive-value="0" />
          <span class="muted switch-note">关键节点组成事件大事记</span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="nodeFormVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingNode" @click="saveNode">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="attachmentVisible" title="节点材料" width="640px" append-to-body destroy-on-close>
      <div class="attachment-toolbar">
        <span class="muted">支持视频片段、轨迹、指令文件等，单个不超过 10MB</span>
        <el-upload
          v-if="canMutate"
          v-permission="'eval:replay:edit'"
          :show-file-list="false"
          :http-request="uploadAttachment"
          :disabled="attachmentUploading"
        >
          <el-button :icon="Upload" size="small" :loading="attachmentUploading">上传材料</el-button>
        </el-upload>
      </div>
      <el-table
        v-loading="attachmentLoading"
        :data="attachmentRows"
        size="small"
      >
        <template #empty>
          <AppEmptyState compact description="暂无材料" />
        </template>
        <el-table-column prop="fileName" label="文件名" min-width="200" show-overflow-tooltip />
        <el-table-column label="大小" width="90">
          <template #default="{ row }">{{ sizeText(row.fileSize) }}</template>
        </el-table-column>
        <el-table-column prop="uploadUserName" label="上传人" width="90" />
        <el-table-column prop="createTime" label="上传时间" width="160" />
        <el-table-column label="操作" width="170" align="center" fixed="right">
          <template #default="{ row }">
            <el-button
              v-if="canPreviewMedia()"
              link
              type="primary"
              @click="previewAttachment(row)"
            >
              预览
            </el-button>
            <el-button link type="primary" :icon="Download" @click="downloadAttachment(row)">
              下载
            </el-button>
            <el-button v-if="canMutate" link type="danger" @click="removeAttachment(row)">
              删除
            </el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-dialog>

    <el-dialog
      v-model="mediaPreviewVisible"
      :title="mediaPreviewName || '材料预览'"
      width="720px"
      append-to-body
      destroy-on-close
      @closed="closeMediaPreview"
    >
      <div class="media-preview">
        <img v-if="mediaPreviewKind === 'IMAGE'" :src="mediaPreviewUrl" :alt="mediaPreviewName" />
        <audio v-else-if="mediaPreviewKind === 'AUDIO'" :src="mediaPreviewUrl" controls />
        <video v-else :src="mediaPreviewUrl" controls />
      </div>
    </el-dialog>
  </el-drawer>
</template>

<style scoped>
.replay-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border-light);
}

.replay-head__eyebrow {
  color: var(--text-muted);
  font-size: 12px;
  line-height: 18px;
}

.replay-head h2 {
  margin: 2px 0 6px;
  color: var(--text-primary);
  font-size: 18px;
  font-weight: 600;
  line-height: 26px;
}

.replay-head__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  color: var(--text-secondary);
  font-size: 12px;
}

.replay-lock-alert {
  margin-bottom: 10px;
}

.replay-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 12px;
}

.replay-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  color: var(--text-secondary);
  font-size: 13px;
}

.replay-stats strong {
  color: var(--text-primary);
  font-variant-numeric: tabular-nums;
}

.replay-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.replay-hint {
  margin-top: 10px;
  padding: 8px 12px;
  border: 1px solid var(--primary-line);
  border-radius: var(--r-sm);
  background: var(--primary-soft);
  color: var(--text-secondary);
  font-size: 12px;
}

.replay-body {
  min-height: 200px;
  margin-top: 12px;
}

.replay-filter {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 12px;
}

.replay-timeline {
  padding-left: 4px;
}

.node-card {
  padding: 12px 14px;
  border: 1px solid var(--border-light);
  border-radius: var(--r-card);
  background: var(--bg-card);
  box-shadow: var(--shadow-card);
}

.node-card--key {
  border-color: var(--primary-line);
  background: var(--primary-soft);
}

.node-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.node-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: var(--text-primary);
  font-size: 14px;
}

.node-actions {
  display: flex;
  flex: 0 0 auto;
  gap: 4px;
}

.node-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 14px;
  margin-top: 6px;
  color: var(--text-muted);
  font-size: 12px;
}

.node-detail {
  margin: 8px 0 0;
  color: var(--text-regular);
  font-size: 13px;
  line-height: 20px;
  white-space: pre-wrap;
}

.node-attachments {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 8px;
}

.stage-bars {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 10px 12px;
  margin-bottom: 12px;
  background: var(--bg-subtle);
  border: 1px solid var(--border-subtle);
  border-radius: var(--r-sm);
}

.stage-bars__title {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-primary);
}

.stage-bar-row {
  display: grid;
  grid-template-columns: 64px 1fr 112px;
  align-items: center;
  gap: 10px;
  font-size: 12px;
}

.stage-bar-label {
  color: var(--text-regular);
}

.stage-bar-track {
  height: 8px;
  border-radius: 4px;
  background: var(--border-subtle);
  overflow: hidden;
}

.stage-bar-fill {
  height: 100%;
  border-radius: 4px;
  background: var(--primary);
}

.stage-bar-val {
  color: var(--text-muted);
  text-align: right;
  white-space: nowrap;
}

.node-chart-preview {
  margin-top: 8px;
  padding: 8px 10px;
  border-radius: var(--r-sm);
  background: var(--bg-subtle);
  border: 1px dashed var(--border-default);
}

.node-chart-preview__head {
  font-size: 11px;
  color: var(--text-muted);
  margin-bottom: 6px;
}

.node-chart-preview__bar {
  display: grid;
  grid-template-columns: 56px 1fr 72px;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}

.node-chart-preview__label {
  color: var(--text-regular);
}

.muted {
  color: var(--text-muted);
  font-size: 12px;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}

.switch-note {
  margin-left: 10px;
}

.attachment-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.media-preview {
  display: flex;
  min-height: 180px;
  align-items: center;
  justify-content: center;
}

.media-preview img,
.media-preview video {
  max-width: 100%;
  max-height: 60vh;
  border-radius: var(--r-sm);
}

.media-preview audio {
  width: 100%;
}

@media (max-width: 760px) {
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
