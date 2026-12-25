<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox, type UploadRequestOptions } from 'element-plus'
import { Download, Upload } from '@element-plus/icons-vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import {
  deleteCommonAttachment,
  downloadCommonAttachment,
  listCommonAttachments,
  uploadCommonAttachment,
} from '@/api/resource'
import type { CommonAttachment } from '@/types/resource'
import { downloadBlob } from '@/utils/download'

const props = defineProps<{
  modelValue: boolean
  scoreId?: number
  indicatorName?: string
  editable: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean]; changed: [count: number] }>()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})
const loading = ref(false)
const uploading = ref(false)
const rows = ref<CommonAttachment[]>([])

watch(
  () => [props.modelValue, props.scoreId],
  () => {
    if (props.modelValue) void load()
  },
)

async function load() {
  if (!props.scoreId) {
    rows.value = []
    return
  }
  loading.value = true
  try {
    rows.value = await listCommonAttachments('EVAL_EVIDENCE', props.scoreId)
  } catch {
    rows.value = []
  } finally {
    loading.value = false
  }
}

async function upload(options: UploadRequestOptions) {
  if (!props.scoreId) {
    ElMessage.warning('请先保存草稿后再上传佐证材料')
    return
  }
  if (uploading.value) return
  uploading.value = true
  try {
    await uploadCommonAttachment('EVAL_EVIDENCE', props.scoreId, options.file)
    ElMessage.success('佐证材料已上传')
    await load()
    emit('changed', rows.value.length)
  } catch {
    /* request 层提示 */
  } finally {
    uploading.value = false
  }
}

async function download(row: CommonAttachment) {
  try {
    const blob = await downloadCommonAttachment(row.attachmentId)
    downloadBlob(blob, row.fileName)
  } catch {
    /* request 层提示 */
  }
}

async function remove(row: CommonAttachment) {
  const confirmed = await ElMessageBox.confirm(`确认删除佐证材料「${row.fileName}」？`, '删除材料', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteCommonAttachment(row.attachmentId)
    ElMessage.success('佐证材料已删除')
    await load()
    emit('changed', rows.value.length)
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
  <el-dialog v-model="visible" title="指标佐证材料" width="640px" append-to-body destroy-on-close>
    <div class="evidence-toolbar">
      <span class="muted">{{ indicatorName || '指标' }}：支持图片、PDF、表格等，单个不超过 10MB</span>
      <el-upload
        v-if="editable"
        :show-file-list="false"
        :http-request="upload"
        :disabled="uploading || !scoreId"
      >
        <el-button :icon="Upload" size="small" :loading="uploading">上传材料</el-button>
      </el-upload>
    </div>
    <el-table v-loading="loading" :data="rows" size="small">
      <template #empty>
        <AppEmptyState compact description="暂无佐证材料" />
      </template>
      <el-table-column prop="fileName" label="文件名" min-width="200" show-overflow-tooltip />
      <el-table-column label="大小" width="90">
        <template #default="{ row }">{{ sizeText(row.fileSize) }}</template>
      </el-table-column>
      <el-table-column prop="uploadUserName" label="上传人" width="90" />
      <el-table-column prop="createTime" label="上传时间" width="160" />
      <el-table-column label="操作" width="130" align="center" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" :icon="Download" @click="download(row)">下载</el-button>
          <el-button v-if="editable" link type="danger" @click="remove(row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>
  </el-dialog>
</template>

<style scoped>
.evidence-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.muted {
  color: var(--text-muted);
  font-size: 12px;
}
</style>
