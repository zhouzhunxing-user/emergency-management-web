<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  ArrowDown,
  ArrowUp,
  PhoneFilled,
  VideoPause,
  View,
} from '@element-plus/icons-vue'
import {
  getVoiceDetail,
  voiceDirections,
  type VoiceCall,
  type VoiceControlAction,
  type VoiceDetail,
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
  /** 是否有来电登记权限：只读视图或无登记权时会商控制室不提供「结束并登记」 */
  canRegister: boolean
  readOnly: boolean
  /** 父级每秒推进的时间戳，用于通话秒表 */
  now: number
}>()

const emit = defineEmits<{
  answer: [callId: number]
  hangup: [callId: number]
  control: [payload: { callId: number; action: VoiceControlAction; remark?: string }]
  /** 打开悬浮来电弹屏，查看当前通话并继续分流 */
  popup: [call: VoiceCall]
  /** 控制室点击「结束并登记」后请父级打开该通话的登记弹窗，直接携带通话对象避免挂断刷新后丢失 */
  register: [call: VoiceCall]
}>()

const collapsed = ref(false)
const forceVisible = ref(false)
const forceRemark = ref('')
const forceCall = ref<VoiceCall>()

/** 本地静音 / 保持：目前由坐席终端本地生效，不改动后端会话 */
const mutedIds = ref<number[]>([])
const heldIds = ref<number[]>([])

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

/** 会商控制室「结束并登记」：必须同时具备操作权与来电登记权 */
const canEndAndRegister = computed(() => canOperate.value && props.canRegister)

function counterpart(call: VoiceCall) {
  if (call.callDirection === 'CONFERENCE' || call.callDirection === 'GROUP_CALL') {
    return `${call.callerName || '调度会'} · ${call.participantCount} 人`
  }
  return call.callerName || call.contactNumber || '未知号码'
}

function isGroup(call: VoiceCall) {
  return call.callDirection === 'CONFERENCE' || call.callDirection === 'GROUP_CALL'
}

function toggleLocal(kind: 'muted' | 'held', callId: number) {
  const list = kind === 'muted' ? mutedIds : heldIds
  list.value = list.value.includes(callId)
    ? list.value.filter((id) => id !== callId)
    : [...list.value, callId]
}

function isMuted(callId: number) {
  return mutedIds.value.includes(callId)
}

function isHeld(callId: number) {
  return heldIds.value.includes(callId)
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

/* --------------------------------------------- 多人会议 / 群呼可视化控制室 */
const roomVisible = ref(false)
const roomCall = ref<VoiceCall>()
const roomDetail = ref<VoiceDetail>()
const roomLoading = ref(false)
const roomMuted = ref<string[]>([])
let roomRequest = 0

async function openControlRoom(call: VoiceCall) {
  roomCall.value = call
  roomDetail.value = undefined
  roomMuted.value = []
  roomVisible.value = true
  const token = ++roomRequest
  roomLoading.value = true
  try {
    const detail = await getVoiceDetail(call.callId)
    if (token === roomRequest) roomDetail.value = detail
  } catch {
    if (token === roomRequest) roomDetail.value = undefined
  } finally {
    if (token === roomRequest) roomLoading.value = false
  }
}

function toggleRoomMute(phone: string) {
  roomMuted.value = roomMuted.value.includes(phone)
    ? roomMuted.value.filter((item) => item !== phone)
    : [...roomMuted.value, phone]
}

function muteAllRoom() {
  const all = (roomDetail.value?.participants ?? []).map((item) => item.phone)
  roomMuted.value = roomMuted.value.length === all.length ? [] : all
}

/** 结束并登记：先挂断，再请求父级打开该通话的登记弹窗；直接携带通话对象防止挂断刷新后找不到 */
function endAndRegister() {
  const call = roomCall.value
  if (!call || !canEndAndRegister.value) return
  emit('hangup', call.callId)
  roomVisible.value = false
  emit('register', call)
}

function roomElapsed() {
  const call = roomCall.value
  if (!call) return '00:00'
  return formatCallTimer(callElapsedSeconds(call, props.now))
}
</script>

<template>
  <div v-if="calls.length" class="active-console">
    <div class="console-head">
      <span class="active-dot" aria-hidden="true" />
      <strong>在线通话 {{ calls.length }} 通</strong>
      <span class="console-hint">实时监控响铃与通话中的会话</span>
      <el-button link :icon="collapsed ? ArrowDown : ArrowUp" @click="collapsed = !collapsed">
        {{ collapsed ? '展开' : '收起' }}
      </el-button>
    </div>
    <div v-show="!collapsed" class="call-wall">
      <article
        v-for="call in calls"
        :key="call.callId"
        class="call-card"
        :class="{ ringing: call.voiceState === 'RINGING' }"
      >
        <div class="card-main">
          <div class="card-tags">
            <el-tag
              size="small"
              :type="call.voiceState === 'RINGING' ? 'danger' : 'success'"
              effect="light"
            >
              {{ call.voiceState === 'RINGING' ? '响铃' : '通话中' }}
            </el-tag>
            <span class="direction">{{ voiceDirections[call.callDirection || 'INBOUND'] }}</span>
            <span class="receiver">受理：{{ call.receiverName || '—' }}</span>
          </div>
          <div class="wave" aria-hidden="true">
            <span v-for="index in 12" :key="index" :style="{ animationDelay: `${index * 0.08}s` }" />
          </div>
          <strong class="peer">{{ counterpart(call) }}</strong>
          <span class="number">{{ call.contactNumber || '—' }}</span>
          <span class="timer">{{ elapsed(call) }}</span>
        </div>

        <div class="card-keys">
          <template v-if="call.voiceState === 'RINGING'">
            <button v-if="canOperate" type="button" class="key key-listen" @click="emit('answer', call.callId)">
              <el-icon><PhoneFilled /></el-icon>接听
            </button>
            <button v-if="canOperate" type="button" class="key key-reject" @click="emit('hangup', call.callId)">
              拒接
            </button>
            <button type="button" class="key key-ghost" @click="emit('popup', call)">
              <el-icon><View /></el-icon>弹屏
            </button>
          </template>
          <template v-else-if="call.voiceState === 'ACTIVE'">
            <button
              v-if="canOperate"
              type="button"
              class="key key-ghost"
              :class="{ on: isMuted(call.callId) }"
              @click="toggleLocal('muted', call.callId)"
            >
              {{ isMuted(call.callId) ? '取消静音' : '静音' }}
            </button>
            <button
              v-if="canOperate"
              type="button"
              class="key key-ghost"
              :class="{ on: isHeld(call.callId) }"
              @click="toggleLocal('held', call.callId)"
            >
              {{ isHeld(call.callId) ? '恢复' : '保持' }}
            </button>
            <button
              v-if="isGroup(call)"
              type="button"
              class="key key-ghost"
              @click="openControlRoom(call)"
            >
              控制室
            </button>
            <button v-else type="button" class="key key-ghost" @click="emit('popup', call)">
              <el-icon><View /></el-icon>弹屏
            </button>
            <button
              v-if="canOperate"
              type="button"
              class="key key-hangup"
              @click="emit('hangup', call.callId)"
            >
              挂断
            </button>
          </template>

          <span v-if="showMonitor(call)" class="monitor-divider" aria-hidden="true" />
          <template v-if="showMonitor(call)">
            <button
              type="button"
              class="key key-ghost"
              @click="emit('control', { callId: call.callId, action: 'MONITOR' })"
            >
              监听
            </button>
            <button
              type="button"
              class="key key-ghost"
              @click="emit('control', { callId: call.callId, action: 'BARGE_IN' })"
            >
              强插
            </button>
            <button type="button" class="key key-danger-ghost" @click="openForce(call)">
              <el-icon><VideoPause /></el-icon>强拆
            </button>
          </template>
        </div>
      </article>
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

    <el-drawer v-model="roomVisible" title="会商控制室" size="var(--drawer-md)" :close-on-click-modal="false">
      <div v-if="roomCall" class="control-room">
        <div class="room-bar">
          <div class="room-title">
            <strong>{{ roomCall.callerName || '调度会议' }}</strong>
            <span class="room-topic">{{ roomCall.callSummary || '多人会商 / 群呼调度' }}</span>
          </div>
          <div class="room-meta">
            <span class="room-timer">{{ roomElapsed() }}</span>
            <span class="room-count">{{ roomCall.participantCount }} 人在线</span>
          </div>
          <div class="room-actions">
            <el-button v-if="canOperate" size="small" plain @click="muteAllRoom">
              {{ roomMuted.length ? '解除全员静音' : '全员静音' }}
            </el-button>
            <el-button
              v-if="canEndAndRegister"
              size="small"
              type="success"
              @click="endAndRegister"
              >结束并登记</el-button
            >
          </div>
        </div>

        <div v-loading="roomLoading" class="room-grid">
          <div
            v-for="person in roomDetail?.participants ?? []"
            :key="person.phone"
            class="person-card"
            :class="{ muted: roomMuted.includes(person.phone) }"
          >
            <span class="person-avatar">{{ (person.name || person.phone || '会').slice(0, 1) }}</span>
            <div class="person-info">
              <strong>{{ person.name || '参会人' }}</strong>
              <span>{{ person.dept || '参会单位' }}</span>
              <small>{{ person.phone }}</small>
            </div>
            <div class="person-side">
              <el-tag size="small" effect="light" :type="roomMuted.includes(person.phone) ? 'info' : 'success'">
                {{ roomMuted.includes(person.phone) ? '已静音' : '已接入' }}
              </el-tag>
              <el-button v-if="canOperate" link size="small" @click="toggleRoomMute(person.phone)">
                {{ roomMuted.includes(person.phone) ? '解除' : '静音' }}
              </el-button>
            </div>
          </div>
          <div v-if="!roomLoading && !(roomDetail?.participants ?? []).length" class="room-empty">
            暂无参会人明细
          </div>
        </div>
      </div>
      <template #footer>
        <el-button @click="roomVisible = false">关闭</el-button>
        <el-button v-if="canEndAndRegister" type="success" @click="endAndRegister"
          >结束并登记</el-button
        >
      </template>
    </el-drawer>
  </div>
</template>

<style scoped>
.active-console {
  flex: 0 0 auto;
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: #fff;
}

.console-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  height: 34px;
  padding: 0 var(--space-3);
  border-bottom: 1px solid var(--line-2);
  color: var(--ink-2);
  font-size: 12.5px;
}

.console-head strong {
  font-size: 12.5px;
}

.active-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--success);
  box-shadow: 0 0 0 3px rgb(22 163 74 / 12%);
}

.console-hint {
  color: var(--ink-4);
  font-size: 12px;
}

.console-head :deep(.el-button) {
  margin-left: auto;
}

/* 卡片墙：默认露出 2 路，更多通话在内部滚动，不撑爆下方记录表 */
.call-wall {
  display: grid;
  gap: 1px;
  max-height: 168px;
  overflow-y: auto;
  background: var(--line-3);
}

.call-card {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px var(--space-3);
  background: #fff;
}

.call-card.ringing {
  background: #fffbeb;
}

.card-main {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  flex: 1;
}

.card-tags {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: 0 0 auto;
}

.direction,
.number,
.receiver {
  color: var(--ink-4);
  font-size: 12px;
  white-space: nowrap;
}

.wave {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 18px;
  flex: 0 0 auto;
}

.wave span {
  width: 2.5px;
  height: 40%;
  border-radius: 2px;
  background: #34d399;
  animation: wave-bounce 0.9s ease-in-out infinite;
}

@keyframes wave-bounce {
  0%,
  100% {
    height: 30%;
    opacity: 0.6;
  }

  50% {
    height: 100%;
    opacity: 1;
  }
}

.peer {
  max-width: 200px;
  overflow: hidden;
  color: var(--ink);
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.timer {
  padding: 0 6px;
  border-radius: 4px;
  background: var(--brand-soft, #eef6ff);
  color: var(--brand);
  font-family: var(--num-font);
  font-variant-numeric: tabular-nums;
  font-size: 12px;
}

.card-keys {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-left: auto;
  flex: 0 0 auto;
}

.key {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 10px;
  border: 1px solid var(--line-2);
  border-radius: 7px;
  background: #fff;
  color: var(--ink-2);
  font-size: 12px;
  cursor: pointer;
  transition: background 0.15s ease, border-color 0.15s ease;
}

.key:hover {
  border-color: #b9c6d6;
  background: #f6f9fc;
}

.key.on {
  border-color: #f59e0b;
  background: #fffbeb;
  color: #b45309;
}

.key-listen {
  border: 0;
  background: #10b981;
  color: #fff;
}

.key-listen:hover {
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

.key-danger-ghost {
  border-color: #fca5a5;
  color: #dc2626;
}

.key-ghost {
  background: #f8fafc;
}

.monitor-divider {
  width: 1px;
  height: 18px;
  background: var(--line-2);
  margin: 0 2px;
}

.force-tip {
  margin: 0 0 var(--space-2);
  color: var(--ink-3);
  font-size: 13px;
}

/* ------------------------------------------------------------- 会商控制室 */
.control-room {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.room-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 16px;
  padding: 12px 14px;
  border-radius: 10px;
  background: linear-gradient(135deg, #0f213b 0%, #173054 100%);
  color: #e6eefb;
}

.room-title {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.room-title strong {
  font-size: 14px;
}

.room-topic {
  color: #9fb2cf;
  font-size: 11.5px;
}

.room-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-left: auto;
}

.room-timer {
  font-family: var(--num-font);
  font-size: 18px;
  font-variant-numeric: tabular-nums;
  color: #7ef0c1;
}

.room-count {
  color: #9fb2cf;
  font-size: 12px;
}

.room-actions {
  display: flex;
  gap: 8px;
}

.room-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 10px;
  min-height: 160px;
}

.person-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--line-2);
  border-radius: 10px;
  background: #f8fafc;
}

.person-card.muted {
  opacity: 0.72;
}

.person-avatar {
  display: inline-flex;
  width: 32px;
  height: 32px;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: var(--brand-soft, #eef6ff);
  color: var(--brand);
  font-size: 13px;
  font-weight: 600;
  flex: 0 0 auto;
}

.person-info {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 1px;
}

.person-info strong {
  color: var(--ink);
  font-size: 12.5px;
}

.person-info span,
.person-info small {
  overflow: hidden;
  color: var(--ink-4);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.person-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  margin-left: auto;
}

.room-empty {
  grid-column: 1 / -1;
  padding: 36px 0;
  color: var(--ink-4);
  font-size: 12.5px;
  text-align: center;
}
</style>
