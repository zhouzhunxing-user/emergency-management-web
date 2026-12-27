<script setup lang="ts">
import { formatDateTime } from '@/utils/format'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage, ElMessageBox, type UploadRequestOptions } from 'element-plus'
import { Download, Upload, View } from '@element-plus/icons-vue'
import {
  deletePlanAttachment,
  downloadPlanAttachment,
  listPlanAttachments,
  previewPlanAttachment,
  uploadPlanAttachment,
} from '@/api/plan'
import { useAuthStore } from '@/stores/auth'
import type { PlanAttachment } from '@/types/plan'
import { downloadBlob } from '@/utils/download'
import AppEmptyState from '@/components/common/AppEmptyState.vue'

const authStore = useAuthStore()

const props = defineProps<{
  modelValue: boolean
  bizType: string
  bizId?: number
  canUpload: boolean
  title?: string
  categories?: string[]
}>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()

const DEFAULT_CATEGORIES = ['视频', '指令', '轨迹', '其他']
const categoryOptions = computed(() =>
  props.categories && props.categories.length ? props.categories : DEFAULT_CATEGORIES,
)

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})
const loading = ref(false)
const uploading = ref(false)
const category = ref(categoryOptions.value[0] || '其他')
const rows = ref<PlanAttachment[]>([])

// 切换机构后旧机构的附件列表与弹窗一律失效，避免串数据
watch(
  () => authStore.scopeVersion,
  () => {
    visible.value = false
    rows.value = []
  },
)

watch(
  () => [props.modelValue, props.bizType, props.bizId],
  () => {
    if (props.modelValue) {
      category.value = categoryOptions.value[0] || '其他'
      void load()
    }
  },
)

watch(
  categoryOptions,
  (list) => {
    category.value = list[0] || '其他'
  },
)

async function load() {
  const bizId = props.bizId
  if (!bizId) return
  loading.value = true
  try {
    rows.value = await listPlanAttachments(props.bizType, bizId)
  } catch {
    rows.value = []
  } finally {
    loading.value = false
  }
}

async function upload(options: UploadRequestOptions) {
  const bizId = props.bizId
  if (!bizId || uploading.value) return
  uploading.value = true
  try {
    await uploadPlanAttachment(props.bizType, bizId, options.file, category.value)
    ElMessage.success('附件已上传')
    await load()
  } catch {
    /* request 层提示 */
  } finally {
    uploading.value = false
  }
}

async function download(row: PlanAttachment) {
  try {
    const blob = await downloadPlanAttachment(row.attachmentId)
    downloadBlob(blob, row.fileName)
  } catch {
    /* request 层提示 */
  }
}

const previewVisible = ref(false)
const previewUrl = ref('')
const previewName = ref('')
const previewText = ref('')
const previewKind = ref<'image' | 'pdf' | 'video' | 'text' | 'other'>('other')

function clearPreview() {
  if (previewUrl.value) {
    URL.revokeObjectURL(previewUrl.value)
    previewUrl.value = ''
  }
  previewText.value = ''
}

function detectPreviewKind(name: string, mime?: string) {
  const lower = name.toLowerCase()
  const type = (mime || '').toLowerCase()
  if (type.startsWith('image/') || /\.(png|jpe?g|gif|webp|bmp|svg)$/.test(lower)) return 'image'
  if (type === 'application/pdf' || lower.endsWith('.pdf')) return 'pdf'
  if (type.startsWith('video/') || /\.(mp4|webm|ogg|mov)$/.test(lower)) return 'video'
  if (type.startsWith('text/') || /\.(txt|md|json|csv|log|xml)$/.test(lower)) return 'text'
  return 'other'
}

async function preview(row: PlanAttachment) {
  try {
    const blob = await previewPlanAttachment(row.attachmentId)
    clearPreview()
    const kind = detectPreviewKind(row.fileName, blob.type)
    previewKind.value = kind
    previewName.value = row.fileName
    if (kind === 'text') {
      previewText.value = await blob.text()
    } else {
      previewUrl.value = URL.createObjectURL(blob)
    }
    previewVisible.value = true
  } catch {
    /* request 层提示 */
  }
}

function closePreview() {
  previewVisible.value = false
  clearPreview()
}

onBeforeUnmount(clearPreview)

async function remove(row: PlanAttachment) {
  const confirmed = await ElMessageBox.confirm(`确认删除附件「${row.fileName}」？`, '删除附件', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deletePlanAttachment(row.attachmentId)
    ElMessage.success('附件已删除')
    await load()
  } catch {
    /* request 层提示 */
  }
}

function sizeText(size: number) {
  return size >= 1024 * 1024
    ? `${(size / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(size / 1024))} KB`
}
</script>

<template>
  <el-drawer v-model="visible" :title="title || '附件'" size="var(--drawer-sm)">
    <div class="attachment-toolbar">
      <span class="muted">支持上传、下载与管理关联的过程材料及参考附件</span>
      <div v-if="canUpload" class="upload-box">
        <el-select v-model="category" size="small" style="width: 112px">
          <el-option v-for="item in categoryOptions" :key="item" :label="item" :value="item" />
        </el-select>
        <el-upload :show-file-list="false" :http-request="upload" :disabled="uploading">
          <el-button :icon="Upload" :loading="uploading" size="small">上传附件</el-button>
        </el-upload>
      </div>
    </div>
    <el-table v-loading="loading" :data="rows" size="small">
      <template #empty>
        <AppEmptyState compact description="暂无附件" />
      </template>
      <el-table-column prop="fileName" label="文件名" min-width="180" show-overflow-tooltip />
      <el-table-column label="类别" width="80" align="center">
        <template #default="{ row }">{{ row.category || '其他' }}</template>
      </el-table-column>
      <el-table-column label="大小" width="90">
        <template #default="{ row }">{{ sizeText(row.fileSize) }}</template>
      </el-table-column>
      <el-table-column prop="uploaderName" label="上传人" width="90" />
      <el-table-column label="上传时间" width="160">
        <template #default="{ row }">{{ formatDateTime(row.createTime) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="180" fixed="right" align="center">
        <template #default="{ row }">
          <el-button link type="primary" :icon="View" @click="preview(row)">在线查看</el-button>
          <el-button link type="primary" :icon="Download" @click="download(row)">下载</el-button>
          <el-button v-if="canUpload && row.canDelete !== false" link type="danger" @click="remove(row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>
  </el-drawer>

  <el-dialog
    v-model="previewVisible"
    :title="`在线查看 · ${previewName}`"
    width="760px"
    append-to-body
    @closed="clearPreview"
  >
    <div class="preview-body">
      <img v-if="previewKind === 'image' && previewUrl" :src="previewUrl" :alt="previewName" class="preview-media" />
      <iframe v-else-if="previewKind === 'pdf' && previewUrl" :src="previewUrl" class="preview-iframe" title="附件预览" />
      <video v-else-if="previewKind === 'video' && previewUrl" :src="previewUrl" controls class="preview-media" />
      <pre v-else-if="previewKind === 'text'" class="preview-text">{{ previewText }}</pre>
      <div v-else class="muted">当前文件格式暂不支持内嵌预览，请点击“下载”查看。</div>
    </div>
    <template #footer>
      <el-button @click="closePreview">关闭</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.attachment-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.upload-box {
  display: flex;
  align-items: center;
  gap: 8px;
}
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.preview-body {
  display: flex;
  min-height: 240px;
  align-items: center;
  justify-content: center;
}
.preview-media {
  max-width: 100%;
  max-height: 65vh;
  border-radius: 4px;
}
.preview-iframe {
  width: 100%;
  height: 65vh;
  border: 1px solid var(--border-subtle, #e5e7eb);
  border-radius: 4px;
}
.preview-text {
  width: 100%;
  max-height: 65vh;
  overflow: auto;
  margin: 0;
  padding: 12px;
  background: var(--bg-subtle, #f8fafc);
  border-radius: 4px;
  font-size: 12px;
  white-space: pre-wrap;
}
</style>
