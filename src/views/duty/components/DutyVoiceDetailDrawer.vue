<script setup lang="ts">
/* global AudioContext, OscillatorNode, navigator */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { CopyDocument, Microphone, Promotion, VideoPlay, VideoPause } from '@element-plus/icons-vue'
import {
  getVoiceDetail,
  transcribeVoiceCall,
  voiceActionLabels,
  voiceDirections,
  type VoiceDetail,
} from '@/api/dutyVoice'
import { formatDateTime } from '@/utils/format'
import { recordingView } from './voiceUi'

const props = defineProps<{
  modelValue: boolean
  callId?: number | null
  canTranscribe: boolean
  /** 有来电登记权限时，可把摘要带入登记弹窗 */
  canRegister: boolean
  readOnly: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  transcribed: []
  bringToRegister: [payload: { callId: number; summary: string }]
}>()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const loading = ref(false)
const detail = ref<VoiceDetail>()
const transcribing = ref(false)
let request = 0
/** 转写请求序号：切单后旧响应一律丢弃，防止把 A 通话的转写写进 B 通话 */
let transcribeToken = 0

const recordingMode = computed(() => detail.value?.recordingMode ?? 'NONE')
const recording = computed(() => recordingView(detail.value?.recordingMode, detail.value?.recordingUrl))
const hasTranscript = computed(
  () => !!(detail.value?.transcriptText || detail.value?.aiSummary),
)
const participants = computed(() => detail.value?.participants ?? [])
const isGroup = computed(() => {
  const direction = detail.value?.call.callDirection
  return direction === 'CONFERENCE' || direction === 'GROUP_CALL'
})
/** 未登记的通话才需要「带入登记」，已登记的到信息记录处理 */
const canBringToRegister = computed(
  () =>
    hasTranscript.value &&
    detail.value?.call.callStatus === 'WAITING' &&
    props.canRegister &&
    !props.readOnly,
)

/* ------------------------------------------------------- 录音播放（演练音轨） */
// 必须在 load/watch 之前声明：immediate 的 watch 会立刻调用 stopPlay()
const playing = ref(false)
const progress = ref(0)
const RECORDING_SECONDS = 30
let ticker: number | undefined
let audioContext: AudioContext | undefined
let oscillator: OscillatorNode | undefined

async function load(id: number) {
  const token = ++request
  // 切单必须复位播放进度，避免沿用上一通录音的进度条
  transcribeToken++
  transcribing.value = false
  loading.value = true
  stopPlay()
  progress.value = 0
  try {
    const data = await getVoiceDetail(id)
    if (token === request) detail.value = data
  } catch {
    if (token === request) detail.value = undefined
  } finally {
    if (token === request) loading.value = false
  }
}

watch(
  () => [props.modelValue, props.callId] as const,
  ([open, id]) => {
    if (open && id) void load(id)
    if (!open) {
      ++request
      transcribeToken++
      detail.value = undefined
      stopPlay()
      progress.value = 0
    }
  },
  { immediate: true },
)

function audioCtor() {
  if (typeof window === 'undefined') return undefined
  return (
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  )
}

function startTone() {
  const Ctor = audioCtor()
  if (!Ctor) return
  audioContext = audioContext ?? new Ctor()
  oscillator = audioContext.createOscillator()
  const gain = audioContext.createGain()
  oscillator.type = 'sine'
  oscillator.frequency.value = 440
  gain.gain.value = 0.04
  oscillator.connect(gain)
  gain.connect(audioContext.destination)
  oscillator.start()
}

function stopTone() {
  try {
    oscillator?.stop()
  } catch {
    /* 已停止 */
  }
  oscillator = undefined
}

function togglePlay() {
  if (recordingMode.value !== 'SIMULATED') return
  if (playing.value) {
    stopPlay()
    return
  }
  // 重播从一开始，避免进度条停在 100% 不动
  if (progress.value >= 100) progress.value = 0
  playing.value = true
  startTone()
  ticker = window.setInterval(() => {
    progress.value = Math.min(100, progress.value + 100 / RECORDING_SECONDS)
    if (progress.value >= 100) stopPlay()
  }, 1000)
}

function stopPlay() {
  playing.value = false
  if (ticker) {
    window.clearInterval(ticker)
    ticker = undefined
  }
  stopTone()
}

onBeforeUnmount(() => {
  stopPlay()
  void audioContext?.close()
  audioContext = undefined
})

/* ------------------------------------------------------------------ 转写 */
async function transcribe() {
  const call = detail.value?.call
  if (!call || transcribing.value || !props.canTranscribe || props.readOnly) return
  const token = ++transcribeToken
  transcribing.value = true
  try {
    const data = await transcribeVoiceCall(call.callId)
    // 切单或关闭抽屉后旧响应直接丢弃
    if (token !== transcribeToken || props.callId !== call.callId) return
    detail.value = data
    ElMessage.success('已完成 AI 转写归纳')
    emit('transcribed')
  } catch {
    /* 请求层统一提示 */
  } finally {
    if (token === transcribeToken) transcribing.value = false
  }
}

/** 把 AI 摘要带入登记弹窗（仅未登记通话，需 comm:register） */
function bringToRegister() {
  const call = detail.value?.call
  const summary = detail.value?.aiSummary || detail.value?.transcriptText
  if (!call || !summary || !canBringToRegister.value) return
  emit('bringToRegister', { callId: call.callId, summary })
  visible.value = false
}

async function copySummary() {
  const text = detail.value?.aiSummary || detail.value?.transcriptText
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success('摘要已复制')
  } catch {
    ElMessage.warning('复制失败，请手动选择文本')
  }
}

defineExpose({ transcribe, togglePlay, progress })
</script>

<template>
  <el-drawer
    v-model="visible"
    title="通话详情与录音"
    size="min(640px, 100vw)"
    :close-on-click-modal="false"
    destroy-on-close
  >
    <div v-loading="loading" class="voice-detail">
      <template v-if="detail">
        <section class="block">
          <h4>通话概览</h4>
          <el-descriptions :column="2" border>
            <el-descriptions-item label="通话类型">
              {{ voiceDirections[detail.call.callDirection || 'INBOUND'] }}
            </el-descriptions-item>
            <el-descriptions-item label="通话状态">
              {{
                detail.call.voiceState === 'RINGING'
                  ? '响铃中'
                  : detail.call.voiceState === 'ACTIVE'
                    ? '通话中'
                    : '已结束'
              }}
            </el-descriptions-item>
            <el-descriptions-item label="对方 / 号码">
              {{ detail.call.callerName || '—' }} / {{ detail.call.contactNumber || '—' }}
            </el-descriptions-item>
            <el-descriptions-item label="通话时间">
              {{ formatDateTime(detail.call.callTime) }}
            </el-descriptions-item>
            <el-descriptions-item label="受理人">
              {{ detail.call.receiverName || '—' }}
            </el-descriptions-item>
            <el-descriptions-item label="通话时长">
              {{ detail.call.durationSeconds ? `${detail.call.durationSeconds} 秒` : '—' }}
            </el-descriptions-item>
            <el-descriptions-item label="摘要" :span="2">
              <span class="long-text">{{ detail.call.callSummary || '—' }}</span>
            </el-descriptions-item>
          </el-descriptions>
        </section>

        <section class="block">
          <h4>录音回放</h4>
          <div v-if="recording.kind === 'SIMULATED'" class="recorder">
            <el-button
              :icon="playing ? VideoPause : VideoPlay"
              circle
              :aria-label="playing ? '暂停演练音轨' : '播放演练音轨'"
              @click="togglePlay"
            />
            <div class="recorder-body">
              <el-progress :percentage="Math.round(progress)" :show-text="false" :stroke-width="6" />
              <small class="mock-note">{{ recording.note }}</small>
            </div>
          </div>
          <div v-else-if="recording.kind === 'LIVE'" class="recorder">
            <audio :src="recording.src" controls class="recorder-body">真实录音</audio>
          </div>
          <p v-else class="empty-note">暂无录音（该通话未产生录音文件）。</p>
        </section>

        <section class="block">
          <div class="block-head">
            <h4>AI 语音转写与摘要</h4>
            <div class="block-actions">
              <el-button
                v-if="!hasTranscript && canTranscribe && !readOnly"
                type="primary"
                plain
                size="small"
                :icon="Microphone"
                :loading="transcribing"
                @click="transcribe"
                >触发 AI 转写归纳</el-button
              >
              <template v-else-if="hasTranscript">
                <el-button size="small" :icon="CopyDocument" @click="copySummary"
                  >复制摘要</el-button
                >
                <el-button
                  v-if="canBringToRegister"
                  size="small"
                  type="primary"
                  plain
                  :icon="Promotion"
                  @click="bringToRegister"
                  >带入登记</el-button
                >
              </template>
            </div>
          </div>
          <template v-if="hasTranscript">
            <p v-if="detail.aiSummary" class="ai-summary">{{ detail.aiSummary }}</p>
            <p v-if="detail.transcriptText" class="transcript">{{ detail.transcriptText }}</p>
          </template>
          <p v-else class="empty-note">尚未转写。接听后点击「触发 AI 转写归纳」生成文字记录。</p>
        </section>

        <section v-if="participants.length" class="block">
          <h4>{{ isGroup ? '参会人 / 群呼清单' : '参会人' }}</h4>
          <el-table :data="participants" size="small" stripe>
            <el-table-column prop="name" label="姓名" min-width="110" />
            <el-table-column prop="phone" label="号码" min-width="140" />
            <el-table-column label="单位 / 角色" min-width="130">
              <template #default="{ row }">{{ row.dept || '—' }}</template>
            </el-table-column>
          </el-table>
        </section>

        <section class="block">
          <h4>调度指令审计</h4>
          <el-timeline v-if="detail.actions.length">
            <el-timeline-item
              v-for="action in detail.actions"
              :key="action.actionId"
              :timestamp="formatDateTime(action.createTime, 'second')"
            >
              <strong>{{ voiceActionLabels[action.actionType] || action.actionType }}</strong>
              · {{ action.operatorName || '—' }}
              <el-tag
                size="small"
                :type="action.dispatchMode === 'LIVE' ? 'success' : 'warning'"
                effect="plain"
                >{{ action.dispatchMode === 'LIVE' ? '已接入' : '模拟演练' }}</el-tag
              >
              <span v-if="action.resultStatus === 'FAILED'" class="failed">失败</span>
              <div v-if="action.targetInfo" class="subtle">对象：{{ action.targetInfo }}</div>
              <div v-if="action.remark" class="subtle long-text">{{ action.remark }}</div>
            </el-timeline-item>
          </el-timeline>
          <p v-else class="empty-note">暂无调度指令记录。</p>
        </section>
      </template>
      <el-empty v-else-if="!loading" description="无法读取通话详情" />
    </div>
  </el-drawer>
</template>

<style scoped>
.voice-detail {
  display: grid;
  gap: var(--space-4);
  min-height: 200px;
}

.block {
  display: grid;
  gap: var(--space-2);
}

.block h4 {
  margin: 0;
  color: var(--ink-2);
  font-size: 13px;
  font-weight: 600;
}

.block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.block-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.recorder {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3);
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
  background: #f8fafc;
}

.recorder-body {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 6px;
}

.mock-note {
  color: var(--warning);
  font-size: 11.5px;
}

.ai-summary {
  margin: 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--r-sm);
  background: var(--brand-soft, #eef6ff);
  color: var(--ink);
  font-size: 13px;
  line-height: 1.6;
}

.transcript {
  margin: 0;
  max-height: 190px;
  overflow: auto;
  padding: var(--space-3);
  border: 1px solid var(--line-2);
  border-radius: var(--r-sm);
  color: var(--ink-2);
  font-size: 12.5px;
  line-height: 1.7;
  white-space: pre-wrap;
}

.empty-note {
  margin: 0;
  color: var(--ink-4);
  font-size: 12.5px;
}

.long-text {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.subtle {
  color: var(--ink-4);
  font-size: 12px;
}

.failed {
  margin-left: 6px;
  color: var(--danger);
  font-size: 12px;
}
</style>
