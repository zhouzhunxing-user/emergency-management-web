<script setup lang="ts">
import { formatDateTime } from '@/utils/format'
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox, type UploadRequestOptions } from 'element-plus'
import { Download, Upload } from '@element-plus/icons-vue'
import {
  deleteResourceAttachment,
  downloadResourceAttachment,
  listResourceAttachments,
  uploadResourceAttachment,
} from '@/api/resource'
import { useAuthStore } from '@/stores/auth'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import type { ResourceAttachment } from '@/types/resource'
import { downloadBlob } from '@/utils/download'

const props = defineProps<{
  modelValue: boolean
  bizType: string
  bizId?: number
  canUpload: boolean
  title?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})
const authStore = useAuthStore()
const loading = ref(false)
const uploading = ref(false)
const rows = ref<ResourceAttachment[]>([])

watch(
  () => [props.modelValue, props.bizType, props.bizId],
  () => {
    if (props.modelValue) void load()
  },
)

// 切换机构/视图范围后立即关闭抽屉并清空数据，避免把上一机构的附件继续操作
watch(
  () => authStore.scopeVersion,
  () => {
    visible.value = false
    rows.value = []
  },
)

async function load() {
  if (!props.bizId) return
  loading.value = true
  try {
    rows.value = await listResourceAttachments(props.bizType, props.bizId)
  } catch {
    rows.value = []
  } finally {
    loading.value = false
  }
}

async function upload(options: UploadRequestOptions) {
  if (!props.bizId || uploading.value) return
  uploading.value = true
  try {
    await uploadResourceAttachment(props.bizType, props.bizId, options.file)
    ElMessage.success('附件已上传')
    await load()
  } catch {
    /* request 层提示 */
  } finally {
    uploading.value = false
  }
}

async function download(row: ResourceAttachment) {
  try {
    const blob = await downloadResourceAttachment(row.attachmentId)
    downloadBlob(blob, row.fileName)
  } catch {
    /* request 层提示 */
  }
}

async function remove(row: ResourceAttachment) {
  const confirmed = await ElMessageBox.confirm(`确认删除附件「${row.fileName}」？`, '删除附件', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteResourceAttachment(row.attachmentId)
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
      <span class="muted">物资图片、验收单、审批单等，单个不超过 10MB</span>
      <el-upload
        v-if="canUpload"
        :show-file-list="false"
        :http-request="upload"
        :disabled="uploading"
      >
        <el-button :icon="Upload" :loading="uploading" size="small">上传附件</el-button>
      </el-upload>
    </div>
    <el-table v-loading="loading" :data="rows" size="small">
      <el-table-column prop="fileName" label="文件名" min-width="180" show-overflow-tooltip />
      <el-table-column label="大小" width="90">
        <template #default="{ row }">{{ sizeText(row.fileSize) }}</template>
      </el-table-column>
      <el-table-column prop="uploaderName" label="上传人" width="90" />
      <el-table-column label="上传时间" width="160">
        <template #default="{ row }">{{ formatDateTime(row.createTime) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="130" fixed="right" align="center">
        <template #default="{ row }">
          <el-button link type="primary" :icon="Download" @click="download(row)">下载</el-button>
          <el-button v-if="row.canDelete && !authStore.readOnly" link type="danger" @click="remove(row)">删除</el-button>
        </template>
      </el-table-column>
      <template #empty>
        <AppEmptyState compact description="暂无附件" />
      </template>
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
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
</style>
