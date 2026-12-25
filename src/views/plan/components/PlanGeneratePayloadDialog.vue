<script setup lang="ts">
import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import type { PlanPush } from '@/types/plan'

const visible = defineModel<boolean>({ required: true })
const props = defineProps<{
  payload?: PlanPush
}>()

const payloadViewText = ref('')

watch(visible, (open) => {
  if (!open) return
  const raw = props.payload?.payloadJson || ''
  try {
    payloadViewText.value = JSON.stringify(JSON.parse(raw), null, 2)
  } catch {
    payloadViewText.value = raw
  }
})

async function copyPushPayload() {
  const text = payloadViewText.value
  try {
    const clipboard = globalThis.navigator?.clipboard
    if (clipboard?.writeText) {
      await clipboard.writeText(text)
    } else {
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      const copied = document.execCommand('copy')
      document.body.removeChild(textarea)
      if (!copied) throw new Error('copy failed')
    }
    ElMessage.success('已复制 JSON 报文')
  } catch {
    ElMessage.warning('复制失败，请手动选择文本复制')
  }
}
</script>

<template>
  <!-- 推送完整报文（JSON）预览 -->
  <el-dialog
    v-model="visible"
    title="完整推送报文（JSON）"
    width="min(860px, 96vw)"
    top="6vh"
  >
    <pre class="payload-pre">{{ payloadViewText }}</pre>
    <template #footer>
      <el-button @click="visible = false">关闭</el-button>
      <el-button type="primary" @click="copyPushPayload">一键复制 JSON</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.payload-pre {
  max-height: 60vh;
  margin: 0;
  padding: 12px 14px;
  overflow: auto;
  border-radius: 6px;
  background: var(--el-fill-color-light);
  color: var(--el-text-color-primary);
  font-family: Consolas, 'Courier New', monospace;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
