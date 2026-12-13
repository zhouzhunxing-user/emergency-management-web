<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Close, Microphone, PhoneFilled, Promotion } from '@element-plus/icons-vue'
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
  /** 一键分流：直接转投诉工单（自动带入来电信息与 callId） */
  toComplaint: [payload: { callId: number; content: string }]
  /** 一键分流：直接转接咨诉（自动带入来电信息与 callId） */
  toTransfer: [payload: { callId: number; content: string }]
  close: []
}>()

const category = ref<DutyCallCategory>('CONSULTATION')
const content = ref('')

const writable = computed(() => !props.readOnly)
const isMock = computed(() => props.call?.intakeMode === 'SIMULATED')
/** 已挂断但尚未登记：停表、保留弹屏，允许继续补录 */
const isHangupPending = computed(
  () => props.call?.voiceState === 'ENDED' && props.call?.callStatus === 'WAITING',
)
const canRegisterNow = computed(
  () => (props.call?.voiceState === 'ACTIVE' || isHangupPending.value) && props.canRegister,
)

const title = computed(() => {
  if (isHangupPending.value) return '已挂断 · 待登记'
  return props.call?.voiceState === 'ACTIVE' ? '通话中 · 快捷登记' : '来电弹屏'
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
  <aside v-if="call" class="incoming-popup" :class="{ 'is-ringing': call.voiceState === 'RINGING' }">
    <header class="popup-head">
      <span class="ring" :class="{ 'is-ringing': call.voiceState === 'RINGING' }" aria-hidden="true" />
      <strong>{{ title }}</strong>
      <el-tag v-if="isMock" size="small" type="warning" effect="light">模拟演练</el-tag>
      <el-tag v-else-if="isHangupPending" size="small" type="info" effect="light">已挂断</el-tag>
      <el-button class="close" link :icon="Close" aria-label="关闭来电弹屏" @click="close" />
    </header>

    <div class="caller">
      <div class="caller-main">
        <strong>{{ call.callerName || '未知来电' }}</strong>
        <span>{{ call.contactNumber || '—' }}</span>
      </div>
      <div class="timer">{{ elapsed }}</div>
    </div>
    <p class="meta">
      {{ formatDateTime(call.callTime, 'second') }} ·
      {{
        call.voiceState === 'RINGING'
          ? '响铃中'
          : call.voiceState === 'ACTIVE'
            ? '通话中'
            : '已挂断'
      }}
    </p>

    <div class="popup-actions">
      <template v-if="call.voiceState === 'RINGING'">
        <el-button
          v-if="canCall && writable"
          type="primary"
          :icon="PhoneFilled"
          @click="emit('answer', call.callId)"
          >接听</el-button
        >
        <el-button v-if="canCall && writable" @click="emit('hangup', call.callId)"
          >拒接 / 挂断</el-button
        >
      </template>
      <template v-else>
        <el-button
          v-if="writable"
          :icon="Microphone"
          :loading="transcribing"
          :disabled="!canCall"
          @click="emit('transcribe', call.callId)"
          >AI 语音转写归纳</el-button
        >
        <el-button
          v-if="call.voiceState === 'ACTIVE' && canCall && writable"
          @click="emit('hangup', call.callId)"
          >挂断</el-button
        >
      </template>
    </div>

    <div v-if="canRegisterNow" class="quick-register">
      <div class="quick-head">
        <span>快捷登记</span>
        <small v-if="detail?.aiSummary">已带入 AI 摘要，可继续修改</small>
        <small v-else-if="isHangupPending">通话已结束，仍可补录本次受理内容</small>
      </div>
      <div class="quick-row">
        <el-select v-model="category" aria-label="受理分类" :disabled="registering">
          <el-option
            v-for="(label, value) in dutyCallCategories"
            :key="value"
            :label="label"
            :value="value"
          />
        </el-select>
        <el-button
          type="primary"
          :icon="Promotion"
          :loading="registering"
          :disabled="!canRegister || !writable"
          @click="submitRegister"
          >登记值守记录</el-button
        >
        <el-button
          :disabled="!canRegister || !writable"
          @click="emit('toComplaint', { callId: call!.callId, content })"
          >转投诉工单</el-button
        >
        <el-button
          :disabled="!canRegister || !writable"
          @click="emit('toTransfer', { callId: call!.callId, content })"
          >转接咨诉</el-button
        >
      </div>
      <el-input
        v-model="content"
        type="textarea"
        :rows="3"
        maxlength="500"
        show-word-limit
        :disabled="registering"
        placeholder="边聊边记，登记后同步信息台账"
      />
    </div>
  </aside>
</template>

<style scoped>
.incoming-popup {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 2200;
  width: min(368px, calc(100vw - 32px));
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--line);
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 12px 32px rgb(15 23 42 / 16%);
}

.incoming-popup.is-ringing {
  border-color: #fbbf24;
}

.popup-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font-size: 13px;
}

.popup-head .close {
  margin-left: auto;
}

.ring {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--ink-4);
}

.ring.is-ringing {
  background: var(--warning);
  animation: popup-pulse 1.2s ease-out infinite;
}

@keyframes popup-pulse {
  0% {
    box-shadow: 0 0 0 0 rgb(217 119 6 / 45%);
  }

  100% {
    box-shadow: 0 0 0 10px rgb(217 119 6 / 0%);
  }
}

.caller {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
}

.caller-main {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  min-width: 0;
}

.caller-main strong {
  font-size: 16px;
  color: var(--ink);
}

.caller-main span {
  color: var(--ink-3);
  font-size: 13px;
}

.timer {
  color: var(--brand);
  font-variant-numeric: tabular-nums;
  font-size: 15px;
}

.meta {
  margin: 0;
  color: var(--ink-4);
  font-size: 12px;
}

.popup-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.popup-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.quick-register {
  display: grid;
  gap: var(--space-2);
  padding-top: var(--space-2);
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

.quick-row {
  display: flex;
  gap: var(--space-2);
}

.quick-row :deep(.el-select) {
  width: 118px;
  flex: 0 0 auto;
}
</style>
