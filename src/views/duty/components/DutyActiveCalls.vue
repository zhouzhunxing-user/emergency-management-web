<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { ArrowDown, ArrowUp, PhoneFilled, VideoPause } from '@element-plus/icons-vue'
import {
  voiceDirections,
  type VoiceCall,
  type VoiceControlAction,
} from '@/api/dutyVoice'
import {
  availableCallActions,
  callElapsedSeconds,
  forceDisconnectReady,
  formatCallTimer,
} from './voiceUi'

const props = defineProps<{
  calls: VoiceCall[]
  canCall: boolean
  canMonitor: boolean
  readOnly: boolean
  /** 父级每秒推进的时间戳，用于通话秒表 */
  now: number
}>()

const emit = defineEmits<{
  answer: [callId: number]
  hangup: [callId: number]
  control: [payload: { callId: number; action: VoiceControlAction; remark?: string }]
}>()

const collapsed = ref(false)
const forceVisible = ref(false)
const forceRemark = ref('')
const forceCall = ref<VoiceCall>()

const forceReasonInvalid = computed(() => !forceDisconnectReady(forceRemark.value))

function elapsed(call: VoiceCall) {
  return formatCallTimer(callElapsedSeconds(call, props.now))
}

/** 仅通话中 + 有调度权限 + 非只读才出现监听/强插/强拆 */
function showMonitor(call: VoiceCall) {
  if (props.readOnly) return false
  return availableCallActions(call.voiceState, false, props.canMonitor).length > 0
}

/** 只读视图仍可查看在线通话，但不显示接听/挂断 */
const canOperate = computed(() => props.canCall && !props.readOnly)

function counterpart(call: VoiceCall) {
  if (call.callDirection === 'CONFERENCE' || call.callDirection === 'GROUP_CALL') {
    return `${call.callerName || '调度会'} · ${call.participantCount} 人`
  }
  return call.callerName || call.contactNumber || '未知号码'
}

function openForce(call: VoiceCall) {
  if (!props.canMonitor || props.readOnly) return
  forceCall.value = call
  forceRemark.value = ''
  forceVisible.value = true
}

function confirmForce() {
  const call = forceCall.value
  if (!call) return
  if (forceReasonInvalid.value) {
    ElMessage.warning('请填写强拆原因')
    return
  }
  emit('control', {
    callId: call.callId,
    action: 'FORCE_DISCONNECT',
    remark: forceRemark.value.trim(),
  })
  forceVisible.value = false
}
</script>

<template>
  <div v-if="calls.length" class="active-calls">
    <div class="active-head">
      <span class="active-dot" aria-hidden="true" />
      <strong>在线通话 {{ calls.length }} 通</strong>
      <span class="active-hint">实时监控响铃与通话中的会话</span>
      <el-button link :icon="collapsed ? ArrowDown : ArrowUp" @click="collapsed = !collapsed">
        {{ collapsed ? '展开' : '收起' }}
      </el-button>
    </div>
    <div v-show="!collapsed" class="active-body">
      <div v-for="call in calls" :key="call.callId" class="active-row">
        <el-tag
          size="small"
          :type="call.voiceState === 'RINGING' ? 'danger' : 'success'"
          effect="light"
        >
          {{ call.voiceState === 'RINGING' ? '响铃' : '通话中' }}
        </el-tag>
        <span class="direction">{{ voiceDirections[call.callDirection || 'INBOUND'] }}</span>
        <strong class="peer">{{ counterpart(call) }}</strong>
        <span class="number">{{ call.contactNumber || '—' }}</span>
        <span class="timer">{{ elapsed(call) }}</span>
        <span class="receiver">受理：{{ call.receiverName || '—' }}</span>
        <div class="row-actions">
          <el-button
            v-if="call.voiceState === 'RINGING' && canOperate"
            type="primary"
            size="small"
            link
            :icon="PhoneFilled"
            @click="emit('answer', call.callId)"
            >接听</el-button
          >
          <el-button
            v-if="(call.voiceState === 'RINGING' || call.voiceState === 'ACTIVE') && canOperate"
            size="small"
            link
            type="danger"
            @click="emit('hangup', call.callId)"
            >挂断</el-button
          >
          <template v-if="showMonitor(call)">
            <el-button
              size="small"
              link
              @click="emit('control', { callId: call.callId, action: 'MONITOR' })"
              >监听</el-button
            >
            <el-button
              size="small"
              link
              @click="emit('control', { callId: call.callId, action: 'BARGE_IN' })"
              >强插</el-button
            >
            <el-button
              size="small"
              link
              type="danger"
              :icon="VideoPause"
              @click="openForce(call)"
              >强拆</el-button
            >
          </template>
        </div>
      </div>
    </div>

    <el-dialog
      v-model="forceVisible"
      title="强制拆除通话"
      width="min(420px, 92vw)"
      :close-on-click-modal="false"
      destroy-on-close
    >
      <p class="force-tip">
        强拆会立即中断当前通话并留痕：{{ forceCall?.callerName || forceCall?.contactNumber }}。
      </p>
      <el-input
        v-model="forceRemark"
        type="textarea"
        :rows="3"
        maxlength="200"
        show-word-limit
        placeholder="请填写强拆原因（必填，200 字以内）"
        aria-label="强拆原因"
      />
      <template #footer>
        <el-button @click="forceVisible = false">取消</el-button>
        <el-button type="danger" :disabled="forceReasonInvalid" @click="confirmForce">
          确认强拆
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.active-calls {
  flex: 0 0 auto;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: #fff;
}

.active-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  height: 34px;
  padding: 0 var(--space-3);
  border-bottom: 1px solid var(--line-2);
  font-size: 12.5px;
  color: var(--ink-2);
}

.active-head strong {
  font-size: 12.5px;
}

.active-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--success);
  box-shadow: 0 0 0 3px rgb(22 163 74 / 12%);
}

.active-hint {
  color: var(--ink-4);
  font-size: 12px;
}

.active-head :deep(.el-button) {
  margin-left: auto;
}

.active-body {
  display: grid;
  gap: 1px;
  background: var(--line-3);
  /* 多通并发时只让监控条内部滚动，不撑爆下方记录表 */
  max-height: 180px;
  overflow-y: auto;
}

.active-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 6px var(--space-3);
  background: #fff;
  font-size: 12.5px;
}

.direction,
.number,
.receiver {
  color: var(--ink-4);
  font-size: 12px;
  white-space: nowrap;
}

.peer {
  color: var(--ink);
  font-weight: 500;
  max-width: 200px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.timer {
  padding: 0 6px;
  border-radius: 4px;
  background: var(--brand-soft, #eef6ff);
  color: var(--brand);
  font-variant-numeric: tabular-nums;
  font-size: 12px;
}

.row-actions {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  margin-left: auto;
}

.row-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.force-tip {
  margin: 0 0 var(--space-2);
  color: var(--ink-3);
  font-size: 13px;
}
</style>
