<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  ArrowDown,
  ArrowUp,
  Close,
  Microphone,
  PhoneFilled,
} from '@element-plus/icons-vue'
import { dutyCallCategories, type DutyCallCategory } from '@/types/duty'
import type { VoiceCall, VoiceDetail } from '@/api/dutyVoice'
import { formatDateTime } from '@/utils/format'
import { callElapsedSeconds, formatCallTimer } from './voiceUi'

const props = defineProps<{
  call?: VoiceCall | null
  detail?: VoiceDetail | null
  transcribing: boolean
  /** 父级登记请求进行中：失败后可重试，不用本地乐观锁 */
  registering: boolean
  canCall: boolean
  canRegister: boolean
  readOnly: boolean
  /** 父级每秒推进的时间戳，用于通话计时 */
  now: number
}>()

const emit = defineEmits<{
  answer: [callId: number]
  hangup: [callId: number]
  transcribe: [callId: number]
  register: [payload: { callId: number; category: DutyCallCategory; content: string }]
  /** 一键分流：直接转客服工单（自动带入来电信息与 callId） */
  toComplaint: [payload: { callId: number; content: string }]
  /** 一键分流：直接转接咨诉（自动带入来电信息与 callId） */
  toTransfer: [payload: { callId: number; content: string }]
  close: []
}>()

const category = ref<DutyCallCategory>('CONSULTATION')
const content = ref('')
const minimized = ref(false)
const muted = ref(false)
const held = ref(false)

const writable = computed(() => !props.readOnly)
const isMock = computed(() => props.call?.intakeMode === 'SIMULATED')
/** 已挂断但尚未登记：停表、保留弹屏，允许继续补录 */
const isHangupPending = computed(
  () => props.call?.voiceState === 'ENDED' && props.call?.callStatus === 'WAITING',
)
const canRegisterNow = computed(
  () => (props.call?.voiceState === 'ACTIVE' || isHangupPending.value) && props.canRegister,
)

const statusLabel = computed(() => {
  if (isHangupPending.value) return '已挂断 · 待登记'
  return props.call?.voiceState === 'ACTIVE' ? '通话中' : '来电振铃'
})

const elapsed = computed(() => {
  const call = props.call
  if (!call) return '00:00'
  return formatCallTimer(callElapsedSeconds(call, props.now))
})

// 换一通来电（或置空）必须清空上一通残留：
// 父组件登记成功后会直接 closePopup()，不会再走 close() 重置
watch(
  () => props.call?.callId,
  () => {
    category.value = 'CONSULTATION'
    content.value = ''
    minimized.value = false
    muted.value = false
    held.value = false
  },
)

// AI 转写完成后自动带入登记内容，值班员可继续修改
watch(
  () => props.detail,
  (detail) => {
    if (!detail) return
    const text = detail.aiSummary || detail.transcriptText
    if (text && !content.value.trim()) content.value = text
  },
)

function submitRegister() {
  const call = props.call
  if (!call || props.registering) return
  if (!canRegisterNow.value || !writable.value) return
  if (!content.value.trim()) {
    ElMessage.warning('请填写受理内容')
    return
  }
  emit('register', {
    callId: call.callId,
    category: category.value,
    content: content.value.trim(),
  })
}

function close() {
  category.value = 'CONSULTATION'
  content.value = ''
  emit('close')
}
</script>

<template>
  <template v-if="call">
    <!-- 最小化：右下角紧凑呼吸态通话胶囊条 -->
    <button v-if="minimized" type="button" class="incoming-capsule" @click="minimized = false">
      <span
        class="capsule-dot"
        :class="{ ringing: call.voiceState === 'RINGING' }"
        aria-hidden="true"
      />
      <span class="capsule-name">{{ call.callerName || call.contactNumber || '来电' }}</span>
      <span class="capsule-timer">{{ elapsed }}</span>
      <el-icon><ArrowUp /></el-icon>
    </button>

    <aside
      v-else
      class="incoming-popup"
      :class="{ 'is-ringing': call.voiceState === 'RINGING' }"
    >
      <div class="terminal-head">
        <div class="terminal-status">
          <span
            class="ring"
            :class="{ 'is-ringing': call.voiceState === 'RINGING' }"
            aria-hidden="true"
          />
          <strong>{{ statusLabel }}</strong>
          <span v-if="isMock" class="mock-chip">模拟演练</span>
        </div>
        <span class="terminal-timer">{{ elapsed }}</span>
      </div>
      <div class="terminal-tools">
        <el-button link :icon="ArrowDown" title="最小化" @click="minimized = true" />
        <el-button link :icon="Close" title="关闭来电弹屏" @click="close" />
      </div>

      <div class="caller-screen">
        <div class="caller-main">
          <strong>{{ call.callerName || '未知来电' }}</strong>
          <span>{{ call.contactNumber || '—' }}</span>
        </div>
        <p class="meta">
          受理时间 {{ formatDateTime(call.callTime, 'second') }}
          <template v-if="call.receiverName"> · 受理人 {{ call.receiverName }}</template>
        </p>
      </div>

      <div v-if="call.voiceState === 'RINGING'" class="answer-keys">
        <button
          v-if="canCall && writable"
          type="button"
          class="key key-answer"
          @click="emit('answer', call.callId)"
        >
          <el-icon><PhoneFilled /></el-icon>立即接听
        </button>
        <button
          v-if="canCall && writable"
          type="button"
          class="key key-reject"
          @click="emit('hangup', call.callId)"
        >
          拒接 / 挂断
        </button>
      </div>
      <div v-else class="call-keys">
        <button
          v-if="writable"
          type="button"
          class="key key-ghost"
          :class="{ on: muted }"
          @click="muted = !muted"
        >
          {{ muted ? '取消静音' : '静音' }}
        </button>
        <button
          v-if="writable"
          type="button"
          class="key key-ghost"
          :class="{ on: held }"
          @click="held = !held"
        >
          {{ held ? '恢复' : '保持' }}
        </button>
        <button
          v-if="writable"
          type="button"
          class="key key-ghost"
          :disabled="transcribing || !canCall"
          @click="emit('transcribe', call.callId)"
        >
          <el-icon><Microphone /></el-icon>{{ transcribing ? '转写中…' : 'AI 语音转写归纳' }}
        </button>
        <button
          v-if="call.voiceState === 'ACTIVE' && canCall && writable"
          type="button"
          class="key key-hangup"
          @click="emit('hangup', call.callId)"
        >
          挂断
        </button>
      </div>

      <div v-if="canRegisterNow" class="quick-register">
        <div class="quick-head">
          <span>边听边记 · 一键分流</span>
          <small v-if="detail?.aiSummary">已带入 AI 摘要，可继续修改</small>
          <small v-else-if="isHangupPending">通话已结束，仍可补录本次受理内容</small>
        </div>
        <el-radio-group v-model="category" class="category-pills" aria-label="受理分类">
          <el-radio-button
            v-for="(label, value) in dutyCallCategories"
            :key="value"
            :value="value"
            >{{ label }}</el-radio-button
          >
        </el-radio-group>
        <el-input
          v-model="content"
          type="textarea"
          :rows="3"
          maxlength="500"
          show-word-limit
          :disabled="registering"
          placeholder="边聊边记，登记后同步信息台账"
        />
        <div class="quick-footer">
          <div class="quick-split">
            <el-button
              link
              type="primary"
              :disabled="!canRegister || !writable"
              @click="emit('toComplaint', { callId: call!.callId, content })"
              >转客服工单</el-button
            >
            <el-button
              link
              type="primary"
              :disabled="!canRegister || !writable"
              @click="emit('toTransfer', { callId: call!.callId, content })"
              >转接咨诉</el-button
            >
          </div>
          <el-button
            type="primary"
            :loading="registering"
            :disabled="!canRegister || !writable || registering"
            @click="submitRegister"
            >登记值守记录</el-button
          >
        </div>
      </div>
    </aside>
  </template>
</template>

<style scoped>
.incoming-popup {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 2200;
  width: 440px;
  max-width: calc(100vw - 24px);
  display: grid;
  gap: 10px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 18px 42px rgb(15 23 42 / 22%);
}

.incoming-popup.is-ringing {
  border-color: #fbbf24;
}

.terminal-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin: -14px -14px 0;
  padding: 10px 14px 24px;
  border-radius: 14px 14px 18px 18px;
  background: linear-gradient(135deg, #0f213b 0%, #173054 100%);
  color: #e6eefb;
}

.terminal-status {
  display: flex;
  align-items: center;
  gap: 8px;
}

.terminal-status strong {
  font-size: 13px;
}

.ring {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  background: #94a3b8;
}

.ring.is-ringing {
  background: #fbbf24;
  animation: popup-pulse 1.2s ease-out infinite;
}

@keyframes popup-pulse {
  0% {
    box-shadow: 0 0 0 0 rgb(251 191 36 / 55%);
  }

  100% {
    box-shadow: 0 0 0 12px rgb(251 191 36 / 0%);
  }
}

.mock-chip {
  padding: 1px 7px;
  border-radius: 999px;
  border: 1px solid rgb(251 191 36 / 55%);
  background: rgb(251 191 36 / 14%);
  color: #fcd34d;
  font-size: 11px;
}

.terminal-timer {
  color: #7ef0c1;
  font-family: var(--num-font);
  font-size: 15px;
  font-variant-numeric: tabular-nums;
}

.terminal-tools {
  display: flex;
  justify-content: flex-end;
  gap: 2px;
  margin-top: -30px;
  padding-right: 4px;
}

.terminal-tools :deep(.el-button) {
  color: #cbd8ee;
}

.terminal-tools :deep(.el-button:hover) {
  color: #fff;
}

.caller-screen {
  display: grid;
  gap: 2px;
}

.caller-main {
  display: flex;
  align-items: baseline;
  gap: 10px;
  min-width: 0;
}

.caller-main strong {
  color: var(--ink);
  font-size: 18px;
}

.caller-main span {
  overflow: hidden;
  color: var(--ink-2);
  font-family: var(--num-font);
  font-size: 18px;
  letter-spacing: 1px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.meta {
  margin: 0;
  color: var(--ink-4);
  font-size: 12px;
}

.answer-keys {
  display: flex;
  gap: 10px;
}

.answer-keys .key {
  flex: 1;
  justify-content: center;
  padding: 12px 0;
  font-size: 14px;
  font-weight: 600;
}

.call-keys {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.call-keys .key {
  flex: 1;
  justify-content: center;
  padding: 8px 6px;
  font-size: 12px;
}

.key {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 1px solid var(--line-2);
  border-radius: 9px;
  background: #f8fafc;
  color: var(--ink-2);
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.key:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.key.on {
  border-color: #f59e0b;
  background: #fffbeb;
  color: #b45309;
}

.key-answer {
  border: 0;
  background: #10b981;
  color: #fff;
  box-shadow: 0 6px 14px rgb(16 185 129 / 30%);
}

.key-answer:hover {
  background: #0ea371;
}

.key-reject,
.key-hangup {
  border: 0;
  background: #f87171;
  color: #fff;
}

.key-reject:hover,
.key-hangup:hover {
  background: #ef6464;
}

.quick-register {
  display: grid;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px dashed var(--line-2);
}

.quick-head {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  color: var(--ink-2);
  font-size: 12.5px;
}

.quick-head small {
  color: var(--ink-4);
  font-size: 11.5px;
}

.category-pills :deep(.el-radio-button__inner) {
  padding: 4px 10px;
  font-size: 12px;
}

.quick-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.quick-split {
  display: flex;
  align-items: center;
  gap: 4px;
}

.quick-split :deep(.el-button + .el-button) {
  margin-left: 0;
}

/* 最小化胶囊条：呼吸态提示，不遮挡页面查表 */
.incoming-capsule {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 2200;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  border: 1px solid #1f3a55;
  border-radius: 999px;
  background: linear-gradient(135deg, #0f213b 0%, #173054 100%);
  color: #e6eefb;
  font-size: 12.5px;
  cursor: pointer;
  box-shadow: 0 12px 28px rgb(15 23 42 / 28%);
  animation: capsule-breathe 2.2s ease-in-out infinite;
}

@keyframes capsule-breathe {
  0%,
  100% {
    box-shadow: 0 12px 28px rgb(15 23 42 / 28%);
  }

  50% {
    box-shadow: 0 12px 28px rgb(15 23 42 / 28%), 0 0 0 5px rgb(59 130 246 / 18%);
  }
}

.capsule-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: #60a5fa;
}

.capsule-dot.ringing {
  background: #fbbf24;
}

.capsule-name {
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.capsule-timer {
  color: #7ef0c1;
  font-family: var(--num-font);
  font-variant-numeric: tabular-nums;
}
</style>
