<script setup lang="ts">
import { formatDateTime } from '@/utils/format'
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox, type UploadRequestOptions } from 'element-plus'
import { Download, Upload } from '@element-plus/icons-vue'
import {
  deletePlanAttachment,
  downloadPlanAttachment,
  listPlanAttachments,
  uploadPlanAttachment,
} from '@/api/plan'
import { useAuthStore } from '@/stores/auth'
import type { PlanAttachment } from '@/types/plan'

const authStore = useAuthStore()

const props = defineProps<{
  modelValue: boolean
  bizType: string
  bizId?: number
  canUpload: boolean
  title?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()

const CATEGORIES = ['视频', '指令', '轨迹', '其他']

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})
const loading = ref(false)
const uploading = ref(false)
const category = ref('其他')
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
    if (props.modelValue) void load()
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
    const url = globalThis.URL.createObjectURL(blob)
    const anchor = globalThis.document.createElement('a')
    anchor.href = url
    anchor.download = row.fileName
    anchor.click()
    globalThis.URL.revokeObjectURL(url)
  } catch {
    /* request 层提示 */
  }
}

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
  <el-drawer v-model="visible" :title="title || '附件'" size="min(560px, 94vw)">
    <div class="attachment-toolbar">
      <span class="muted">参考文件、现场视频、调度指令与轨迹等过程材料</span>
      <div v-if="canUpload" class="upload-box">
        <el-select v-model="category" size="small" style="width: 96px">
          <el-option v-for="item in CATEGORIES" :key="item" :label="item" :value="item" />
        </el-select>
        <el-upload :show-file-list="false" :http-request="upload" :disabled="uploading">
          <el-button :icon="Upload" :loading="uploading" size="small">上传附件</el-button>
        </el-upload>
      </div>
    </div>
    <el-table v-loading="loading" :data="rows" size="small" empty-text="暂无附件">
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
      <el-table-column label="操作" width="130" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" :icon="Download" @click="download(row)">下载</el-button>
          <el-button v-if="canUpload && row.canDelete !== false" link type="danger" @click="remove(row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>
  </el-drawer>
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
</style>
