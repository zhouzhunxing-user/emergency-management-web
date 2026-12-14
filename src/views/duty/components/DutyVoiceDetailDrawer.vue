<script setup lang="ts">
/* global AudioContext, OscillatorNode, navigator */
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  CopyDocument,
  Microphone,
  Phone,
  Promotion,
  VideoPause,
  VideoPlay,
} from '@element-plus/icons-vue'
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
  /** 外呼权限：控制「一键回拨」是否出现 */
  canCall?: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  transcribed: []
  bringToRegister: [payload: { callId: number; summary: string }]
  callBack: [payload: { targetName: string; contactNumber: string }]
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
const hasTranscript = computed(() => !!(detail.value?.transcriptText || detail.value?.aiSummary))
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
const canCallBack = computed(
  () =>
    !props.readOnly &&
    props.canCall === true &&
    !!detail.value?.call.contactNumber,
)

/* ------------------------------------------------- 64 柱声波播放器（演练音轨） */
const playing = ref(false)
const progress = ref(0)
const speed = ref(1)
const speeds = [1, 1.5, 2]
/** 演练音轨固定 30 秒；真实通话优先用后端时长 */
const totalSeconds = computed(() => detail.value?.call.durationSeconds || 30)
const BARS = 64
let ticker: number | undefined
let audioContext: AudioContext | undefined
let oscillator: OscillatorNode | undefined

/** 由通话ID派生的确定性波形，同一条录音每次打开形状一致 */
const bars = computed(() => {
  const seed = detail.value?.call.callId ?? 1
  return Array.from({ length: BARS }, (_, index) => {
    const wave = Math.sin((index + seed) * 0.55) * 0.35 + Math.sin((index + seed) * 0.17) * 0.2
    return Math.round(28 + Math.abs(wave) * 68)
  })
})

const currentLabel = computed(() => formatSeconds((progress.value / 100) * totalSeconds.value))
const totalLabel = computed(() => formatSeconds(totalSeconds.value))

function formatSeconds(value: number) {
  const seconds = Math.max(0, Math.round(value))
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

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
    // 200ms 步进，按倍速推进演练音轨
    progress.value = Math.min(100, progress.value + (0.2 / totalSeconds.value) * 100 * speed.value)
    if (progress.value >= 100) stopPlay()
  }, 200)
}

function stopPlay() {
  playing.value = false
  if (ticker) {
    window.clearInterval(ticker)
    ticker = undefined
  }
  stopTone()
}

/** 点击波形柱直接定位播放进度 */
function seekTo(index: number) {
  if (recordingMode.value !== 'SIMULATED') return
  progress.value = Math.min(100, ((index + 1) / BARS) * 100)
  if (progress.value >= 100) stopPlay()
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

/** 一键回拨：由父级统一走外呼链路 */
function callBack() {
  const call = detail.value?.call
  if (!call || !canCallBack.value || !call.contactNumber) return
  emit('callBack', {
    targetName: call.callerName || call.contactNumber,
    contactNumber: call.contactNumber,
  })
  visible.value = false
}

/* --------------------------------------------- AI 关键词与分角色对话逐字稿 */
const keywords = computed(() => {
  const text = `${detail.value?.aiSummary || ''} ${detail.value?.transcriptText || ''}`
  const matches = text.match(/[\u4e00-\u9fa5]{2,6}/g) ?? []
  const seen = new Set<string>()
  const result: string[] = []
  for (const word of matches) {
    if (seen.has(word)) continue
    seen.add(word)
    result.push(word)
    if (result.length >= 5) break
  }
  return result
})

/** 按行解析「说话人：内容」，全部行都带前缀才渲染对话流，否则降级为段落 */
const dialogues = computed<{ speaker: string; text: string }[] | null>(() => {
  const text = detail.value?.transcriptText
  if (!text) return null
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  if (lines.length < 2) return null
  const parsed = lines.map((line) => {
    const matched = line.match(/^([^：:]{1,12})[：:]\s*(.+)$/)
    return matched ? { speaker: matched[1], text: matched[2] } : null
  })
  return parsed.every(Boolean) ? (parsed as { speaker: string; text: string }[]) : null
})

const speakerOrder = computed(() => {
  const order: string[] = []
  for (const item of dialogues.value ?? []) {
    if (!order.includes(item.speaker)) order.push(item.speaker)
  }
  return order
})

function speakerClass(speaker: string) {
  return speakerOrder.value.indexOf(speaker) === 0 ? 'speaker-a' : 'speaker-b'
}

defineExpose({ transcribe, togglePlay, progress })
</script>

<template>
  <el-drawer
    v-model="visible"
    title="通话详情与录音"
    size="var(--drawer-md)"
    :close-on-click-modal="false"
    destroy-on-close
  >
    <div v-loading="loading" class="voice-detail">
      <template v-if="detail">
        <section class="block">
          <div class="block-head">
            <h4>通话概览</h4>
            <el-button
              v-if="canCallBack"
              size="small"
              :icon="Phone"
              @click="callBack"
              >一键回拨</el-button
            >
          </div>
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
          <div v-if="recording.kind === 'SIMULATED'" class="wave-player">
            <button
              type="button"
              class="play-btn"
              :aria-label="playing ? '暂停演练音轨' : '播放演练音轨'"
              @click="togglePlay"
            >
              <el-icon><VideoPause v-if="playing" /><VideoPlay v-else /></el-icon>
            </button>
            <div class="wave-body">
              <div class="wave-bars">
                <span
                  v-for="(height, index) in bars"
                  :key="index"
                  class="wave-bar"
                  :class="{ passed: (index + 1) / BARS <= progress / 100 }"
                  :style="{ height: `${height}%` }"
                  @click="seekTo(index)"
                />
              </div>
              <div class="wave-meta">
                <span class="wave-time">{{ currentLabel }} / {{ totalLabel }}</span>
                <el-radio-group v-model="speed" size="small" aria-label="播放倍速">
                  <el-radio-button v-for="rate in speeds" :key="rate" :value="rate"
                    >{{ rate.toFixed(1) }}×</el-radio-button
                  >
                </el-radio-group>
                <small class="mock-note">{{ recording.note }}</small>
              </div>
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
            <div v-if="detail.aiSummary" class="ai-card">
              <p class="ai-summary">{{ detail.aiSummary }}</p>
              <div v-if="keywords.length" class="keyword-row">
                <span v-for="word in keywords" :key="word" class="keyword">{{ word }}</span>
              </div>
            </div>
            <div v-if="dialogues" class="dialogue-flow">
              <div
                v-for="(line, index) in dialogues"
                :key="index"
                class="dialogue-row"
                :class="speakerClass(line.speaker)"
              >
                <span class="dialogue-speaker">{{ line.speaker }}</span>
                <p class="dialogue-text">{{ line.text }}</p>
              </div>
            </div>
            <p v-else-if="detail.transcriptText" class="transcript">{{ detail.transcriptText }}</p>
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

/* --------------------------------------------------------- 64 柱声波播放器 */
.wave-player {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 14px 16px;
  border: 1px solid var(--line-2);
  border-radius: 10px;
  background: #f8fafc;
}

.play-btn {
  display: inline-flex;
  width: 44px;
  height: 44px;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  border: 0;
  border-radius: 50%;
  background: var(--brand);
  color: #fff;
  font-size: 18px;
  cursor: pointer;
  box-shadow: 0 6px 14px rgb(37 99 235 / 28%);
}

.wave-body {
  display: grid;
  flex: 1;
  min-width: 0;
  gap: 8px;
}

.wave-bars {
  display: flex;
  height: 44px;
  align-items: center;
  gap: 2px;
}

.wave-bar {
  flex: 1;
  min-width: 1.5px;
  border-radius: 2px;
  background: #cbd5e1;
  cursor: pointer;
  transition: background 0.12s ease;
}

.wave-bar.passed {
  background: var(--brand);
}

.wave-bar:hover {
  background: #93c5fd;
}

.wave-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.wave-time {
  color: var(--ink-2);
  font-family: var(--num-font);
  font-size: 12.5px;
  font-variant-numeric: tabular-nums;
}

.mock-note {
  color: var(--warning);
  font-size: 11.5px;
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
}

/* ------------------------------------------------------------- AI 归纳卡片 */
.ai-card {
  display: grid;
  gap: 8px;
  padding: 12px 14px;
  border: 1px solid #cfe0f5;
  border-radius: 10px;
  background: linear-gradient(135deg, #f2f8ff 0%, #e8f2ff 100%);
}

.ai-summary {
  margin: 0;
  color: var(--ink);
  font-size: 13px;
  line-height: 1.6;
}

.keyword-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.keyword {
  padding: 1px 9px;
  border-radius: 999px;
  background: rgb(37 99 235 / 10%);
  color: var(--brand);
  font-size: 11.5px;
}

/* ------------------------------------------------------------- 对话式逐字稿 */
.dialogue-flow {
  display: grid;
  gap: 8px;
  max-height: 230px;
  overflow-y: auto;
  padding: 10px;
  border: 1px solid var(--line-2);
  border-radius: 10px;
  background: #fdfefe;
}

.dialogue-row {
  display: grid;
  grid-template-columns: 62px minmax(0, 1fr);
  gap: 8px;
  align-items: start;
}

.dialogue-speaker {
  padding: 2px 6px;
  border-radius: 6px;
  font-size: 11.5px;
  text-align: center;
  white-space: nowrap;
}

.dialogue-row.speaker-a .dialogue-speaker {
  background: rgb(37 99 235 / 10%);
  color: var(--brand);
}

.dialogue-row.speaker-b .dialogue-speaker {
  background: #eef2f7;
  color: #475569;
}

.dialogue-text {
  margin: 0;
  padding: 6px 10px;
  border-radius: 8px;
  background: #f6f9fc;
  color: var(--ink-2);
  font-size: 12.5px;
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.dialogue-row.speaker-b .dialogue-text {
  background: #f1f5f9;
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
