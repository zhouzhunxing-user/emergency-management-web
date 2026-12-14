<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { ArrowDown, Grid, Phone, PhoneFilled, UserFilled } from '@element-plus/icons-vue'
import { directory, type EmployeeContact, type PersonalContact } from '@/api/dutyDirectory'
import type { VoiceIntegrationMode, VoiceParticipant } from '@/api/dutyVoice'
import { useAuthStore } from '@/stores/auth'
import { canShowMonitorActions, canShowSimulateEntry, isMockMode } from './voiceUi'
import DutyVoiceDispatchDialog from './DutyVoiceDispatchDialog.vue'

const props = defineProps<{
  mode?: VoiceIntegrationMode | null
  activeCount: number
  canCall: boolean
  canMonitor: boolean
  /** 有客服工单分派权时可模拟接收客服工单 */
  canDispatch?: boolean
  readOnly: boolean
}>()

const emit = defineEmits<{
  dial: [payload: { targetName: string; contactNumber: string; note?: string }]
  conference: [payload: { topic: string; participants: VoiceParticipant[] }]
  groupCall: [payload: { topic: string; announcement?: string; participants: VoiceParticipant[] }]
  simulate: []
  simulateComplaint: []
}>()

const authStore = useAuthStore()
/** 模拟模式：后端为 MOCK 或尚未取到模式时一律按模拟展示，绝不显示成已接入 */
const isMock = computed(() => isMockMode(props.mode))
const canSimulate = computed(() => canShowSimulateEntry(props.mode, props.canCall, props.readOnly))
const canSimulateComplaint = computed(
  () => isMock.value && props.mode?.fusionCommMode === 'MOCK' && !!props.canDispatch && !props.readOnly,
)
const showDrill = computed(() => canSimulate.value || canSimulateComplaint.value)
const showMonitor = computed(() => canShowMonitorActions(props.canMonitor, props.readOnly))
const canDial = computed(() => props.canCall && !props.readOnly)

/* --------------------------------------------------- 坐席状态（通话中自动联动） */
type AgentStatus = 'IDLE' | 'BUSY_CALL' | 'BUSY' | 'OFFLINE'
const manualStatus = ref<AgentStatus>('IDLE')
const agentStatus = computed<AgentStatus>(() =>
  props.activeCount > 0 ? 'BUSY_CALL' : manualStatus.value,
)
const statusModel = computed<AgentStatus>({
  get: () => agentStatus.value,
  set: (value) => {
    // 通话中由在线通话数量接管，不能手工切走
    if (value !== 'BUSY_CALL') manualStatus.value = value
  },
})
const agentOptions: { value: AgentStatus; label: string }[] = [
  { value: 'IDLE', label: '空闲' },
  { value: 'BUSY_CALL', label: '通话中' },
  { value: 'BUSY', label: '忙碌' },
  { value: 'OFFLINE', label: '离线' },
]
const statusClass = computed(() => ({
  idle: agentStatus.value === 'IDLE',
  calling: agentStatus.value === 'BUSY_CALL',
  busy: agentStatus.value === 'BUSY',
  offline: agentStatus.value === 'OFFLINE',
}))
const userName = computed(() => authStore.userInfo?.user.nickName || '未识别坐席')

/* --------------------------------------------------------- 快捷拨号 + 软电话机 */
const quickNumber = ref('')
const dialerVisible = ref(false)
const dialNumber = ref('')
const dialName = ref('')
const lastDial = ref<{ name: string; phone: string } | null>(null)
const lookupText = ref('')
const lookupName = ref('')
const lookupTimer = ref<number>()
/** 预置通用应急热键：内部分机，不含任何特定热线号 */
const presetHotkeys: VoiceParticipant[] = [
  { name: '高速交警联动席', phone: '8001', dept: '联动单位' },
  { name: '气象部门预警席', phone: '8002', dept: '联动单位' },
  { name: '路产养护调度', phone: '8003', dept: '联动单位' },
  { name: '分中心值守室', phone: '8004', dept: '内部单位' },
]
const hotkeys = ref<VoiceParticipant[]>([...presetHotkeys])
let hotkeysLoaded = false

const keypad: { key: string; sub: string }[] = [
  { key: '1', sub: '' },
  { key: '2', sub: 'ABC' },
  { key: '3', sub: 'DEF' },
  { key: '4', sub: 'GHI' },
  { key: '5', sub: 'JKL' },
  { key: '6', sub: 'MNO' },
  { key: '7', sub: 'PQRS' },
  { key: '8', sub: 'TUV' },
  { key: '9', sub: 'WXYZ' },
  { key: '*', sub: '' },
  { key: '0', sub: '+' },
  { key: '#', sub: '' },
]

function submitDial() {
  if (!canDial.value) return
  const number = quickNumber.value.trim()
  if (!number) {
    ElMessage.warning('请填写被叫号码')
    return
  }
  emit('dial', { targetName: number, contactNumber: number })
  quickNumber.value = ''
}

function pressKey(key: string) {
  if (!canDial.value) return
  dialNumber.value = (dialNumber.value + key).slice(0, 24)
  scheduleLookup()
}

function backspace() {
  dialNumber.value = dialNumber.value.slice(0, -1)
  scheduleLookup()
}

function clearNumber() {
  dialNumber.value = ''
  lookupText.value = ''
  lookupName.value = ''
  dialName.value = ''
}

function scheduleLookup() {
  if (lookupTimer.value) window.clearTimeout(lookupTimer.value)
  const digits = dialNumber.value.replace(/[^0-9]/g, '')
  if (digits.length < 3) {
    lookupText.value = ''
    lookupName.value = ''
    return
  }
  lookupTimer.value = window.setTimeout(() => void lookupDirectory(digits), 260)
}

/** 通讯录联想反查：命中则显示姓名与单位，呼叫时自动带入被叫人 */
async function lookupDirectory(digits: string) {
  try {
    const page = await directory.employees({ keyword: digits, page: 1, size: 5 })
    const hit = page.records.find((item: EmployeeContact) => item.phone?.includes(digits))
    if (hit?.phone) {
      lookupName.value = hit.displayName
      lookupText.value = `${hit.displayName} · ${hit.department || hit.orgName || '通讯录'}`
      return
    }
  } catch {
    /* 联想失败不阻断拨号 */
  }
  lookupName.value = ''
  lookupText.value = ''
}

function dialNow() {
  if (!canDial.value) return
  const number = dialNumber.value.trim()
  if (!number) {
    ElMessage.warning('请先输入号码')
    return
  }
  const name = dialName.value.trim() || lookupName.value || number
  emit('dial', { targetName: name, contactNumber: number })
  lastDial.value = { name, phone: number }
  dialerVisible.value = false
  clearNumber()
}

/** 重拨上次：没有历史号码时提示先拨号 */
function redialLast() {
  if (!canDial.value) return
  if (!lastDial.value) {
    ElMessage.warning('暂无可重拨的上次号码')
    return
  }
  emit('dial', { targetName: lastDial.value.name, contactNumber: lastDial.value.phone })
  dialerVisible.value = false
}

/** 热键：单击填入拨号屏，再点一次直接外呼 */
function useHotkey(item: VoiceParticipant) {
  if (!canDial.value) return
  if (dialNumber.value === item.phone) {
    dialNow()
    return
  }
  dialNumber.value = item.phone
  dialName.value = item.name
  lookupText.value = `${item.name} · ${item.dept || '常用联系人'}`
  lookupName.value = item.name
}

async function loadHotkeys() {
  if (hotkeysLoaded) return
  hotkeysLoaded = true
  const list: VoiceParticipant[] = [...presetHotkeys]
  try {
    const employees = await directory.employees({ keyword: '', page: 1, size: 5 })
    employees.records
      .filter((item: EmployeeContact) => !!item.phone)
      .forEach((item: EmployeeContact) =>
        list.push({
          name: item.displayName,
          phone: item.phone as string,
          dept: item.department || item.orgName,
        }),
      )
    const personal = await directory.personal({ keyword: '', page: 1, size: 4 })
    personal.records.forEach((item: PersonalContact) =>
      list.push({ name: item.displayName, phone: item.phone, dept: item.category || '个人通讯录' }),
    )
  } catch {
    /* 无通讯录权限时仅保留预置热键 */
  }
  const seen = new Set<string>()
  hotkeys.value = list.filter((item) => {
    if (!item.phone || seen.has(item.phone)) return false
    seen.add(item.phone)
    return true
  })
}

watch(dialerVisible, (open) => {
  if (open) void loadHotkeys()
})

onMounted(() => {
  void loadHotkeys()
})

/* ------------------------------------------------------- 多人会议 / 电话群呼 */
const dispatchVisible = ref(false)
const dispatchKind = ref<'conference' | 'group'>('conference')

function openDispatch(kind: 'conference' | 'group') {
  if (!showMonitor.value) return
  dispatchKind.value = kind
  dispatchVisible.value = true
}

function onDispatchConfirm(payload: {
  topic: string
  announcement?: string
  participants: VoiceParticipant[]
}) {
  if (dispatchKind.value === 'conference') {
    emit('conference', { topic: payload.topic, participants: payload.participants })
  } else {
    emit('groupCall', {
      topic: payload.topic,
      announcement: payload.announcement,
      participants: payload.participants,
    })
  }
}
</script>

<template>
  <div class="comm-seat">
    <div class="seat-left">
      <div class="agent-chip">
        <span class="status-dot" :class="statusClass" aria-hidden="true" />
        <el-select v-model="statusModel" size="small" class="agent-select" aria-label="坐席状态">
          <el-option
            v-for="item in agentOptions"
            :key="item.value"
            :label="item.label"
            :value="item.value"
            :disabled="item.value === 'BUSY_CALL' && activeCount === 0"
          />
        </el-select>
        <span class="agent-name">{{ userName }}</span>
      </div>
      <span class="link-badge" :class="isMock ? 'is-mock' : 'is-live'">
        融合通信 · {{ isMock ? '模拟演练' : '已接入' }}
      </span>
      <span class="link-badge" :class="isMock ? 'is-mock' : 'is-live'">
        ASR · {{ isMock ? '模拟演练' : '已接入' }}
      </span>
      <span class="online-badge" :class="{ 'is-active': activeCount > 0 }">
        在线通话 {{ activeCount }}
      </span>
    </div>

    <div v-if="canDial" class="seat-mid">
      <el-input
        v-model="quickNumber"
        class="quick-number"
        maxlength="50"
        placeholder="输入号码，回车外呼"
        aria-label="快捷拨号"
        @keyup.enter="submitDial"
      />
      <el-button type="primary" plain :icon="PhoneFilled" @click="submitDial">呼叫</el-button>
      <el-popover
        v-model:visible="dialerVisible"
        placement="bottom-start"
        :width="520"
        trigger="click"
      >
        <template #reference>
          <el-button :icon="Grid">拨号盘</el-button>
        </template>
        <div class="softphone">
          <section class="softphone-left">
            <div class="led-screen">
              <div class="led-number">{{ dialNumber || '请输入号码' }}</div>
              <div v-if="lookupText" class="led-lookup">{{ lookupText }}</div>
            </div>
            <div class="led-actions">
              <el-button link size="small" @click="backspace">退格</el-button>
              <el-button link size="small" @click="clearNumber">清空</el-button>
            </div>
            <div class="keypad">
              <button
                v-for="item in keypad"
                :key="item.key"
                type="button"
                class="key"
                @click="pressKey(item.key)"
              >
                <b>{{ item.key }}</b>
                <span v-if="item.sub">{{ item.sub }}</span>
              </button>
            </div>
            <button type="button" class="dial-primary" @click="dialNow">
              <el-icon><PhoneFilled /></el-icon>立即呼叫
            </button>
            <el-button class="redial" size="small" @click="redialLast">
              重拨上次{{ lastDial ? ` · ${lastDial.phone}` : '' }}
            </el-button>
          </section>
          <section class="softphone-right">
            <div class="hot-head">
              <strong>应急高频热键</strong>
              <span>单击填入，再点直拨</span>
            </div>
            <button
              v-for="item in hotkeys"
              :key="item.phone"
              type="button"
              class="hot-item"
              @click="useHotkey(item)"
            >
              <span class="hot-name">{{ item.name }}</span>
              <span class="hot-dept">{{ item.dept || '常用联系人' }}</span>
              <span class="hot-phone">{{ item.phone }}</span>
            </button>
          </section>
        </div>
      </el-popover>
    </div>

    <div class="seat-right">
      <el-button v-if="showMonitor" :icon="UserFilled" @click="openDispatch('conference')"
        >发起多人会议</el-button
      >
      <el-button v-if="showMonitor" :icon="Phone" @click="openDispatch('group')"
        >电话群呼</el-button
      >
      <el-dropdown v-if="showDrill" trigger="click">
        <el-button plain>演练仿真<el-icon class="el-icon--right"><ArrowDown /></el-icon></el-button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item v-if="canSimulate" @click="emit('simulate')"
              >模拟语音来电</el-dropdown-item
            >
            <el-dropdown-item v-if="canSimulateComplaint" @click="emit('simulateComplaint')"
              >模拟接收客服工单</el-dropdown-item
            >
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>

    <DutyVoiceDispatchDialog
      v-model="dispatchVisible"
      :kind="dispatchKind"
      :mode="mode"
      @confirm="onDispatchConfirm"
    />
  </div>
</template>

<style scoped>
.comm-seat {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 12px;
  min-height: 56px;
  padding: 8px 16px;
  border-radius: 12px;
  background: linear-gradient(135deg, #0f213b 0%, #173054 100%);
  color: #e6eefb;
  box-shadow: 0 8px 20px rgb(15 33 59 / 22%);
}

.seat-left {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
}

.agent-chip {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 3px 8px;
  border-radius: 999px;
  background: rgb(255 255 255 / 8%);
}

.status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex: 0 0 auto;
}

.status-dot.idle {
  background: #34d399;
  animation: seat-breathe 1.8s ease-in-out infinite;
}

.status-dot.calling {
  background: #60a5fa;
  box-shadow: 0 0 0 3px rgb(96 165 250 / 25%);
}

.status-dot.busy {
  background: #fbbf24;
}

.status-dot.offline {
  background: #94a3b8;
}

@keyframes seat-breathe {
  0%,
  100% {
    box-shadow: 0 0 0 0 rgb(52 211 153 / 45%);
  }

  50% {
    box-shadow: 0 0 0 5px rgb(52 211 153 / 0%);
  }
}

.agent-select {
  width: 86px;
}

.agent-select :deep(.el-select__wrapper) {
  background: transparent;
  box-shadow: none;
  padding: 0;
  min-height: 22px;
}

.agent-select :deep(.el-select__selected-item) {
  color: #e6eefb;
  font-size: 12.5px;
  font-weight: 600;
}

.agent-name {
  color: #cbd8ee;
  font-size: 12px;
  white-space: nowrap;
}

.link-badge {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11.5px;
  white-space: nowrap;
}

.link-badge.is-mock {
  border: 1px solid rgb(251 191 36 / 55%);
  background: rgb(251 191 36 / 14%);
  color: #fcd34d;
}

.link-badge.is-live {
  border: 1px solid rgb(52 211 153 / 55%);
  background: rgb(52 211 153 / 14%);
  color: #6ee7b7;
}

.online-badge {
  color: #9fb2cf;
  font-size: 12px;
  white-space: nowrap;
}

.online-badge.is-active {
  color: #93c5fd;
  font-weight: 600;
}

.seat-mid {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  flex: 1;
}

.quick-number {
  width: 220px;
}

.quick-number :deep(.el-input__wrapper) {
  background: rgb(255 255 255 / 10%);
  box-shadow: inset 0 0 0 1px rgb(255 255 255 / 18%);
}

.quick-number :deep(.el-input__inner) {
  color: #e6eefb;
}

.quick-number :deep(.el-input__inner::placeholder) {
  color: #8ba0bf;
}

.seat-right {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
  flex: 0 0 auto;
}

.seat-right :deep(.el-button + .el-button) {
  margin-left: 0;
}

/* ------------------------------------------------------------ 软电话终端机 */
.softphone {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 0.92fr);
  gap: 12px;
}

.softphone-left {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border-radius: 12px;
  background: linear-gradient(160deg, #0d1b2e 0%, #16283f 100%);
}

.led-screen {
  display: grid;
  gap: 2px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #06111d;
  border: 1px solid #1f3a55;
}

.led-number {
  overflow: hidden;
  color: #7ef0c1;
  font-family: 'JetBrains Mono', Consolas, monospace;
  font-size: 22px;
  letter-spacing: 2px;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-shadow: 0 0 12px rgb(126 240 193 / 45%);
}

.led-lookup {
  color: #7ea6cf;
  font-size: 11.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.led-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.led-actions :deep(.el-button) {
  color: #9fb8d6;
}

.keypad {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}

.key {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1px;
  padding: 6px 0;
  border: 1px solid #24405c;
  border-radius: 8px;
  background: linear-gradient(180deg, #1d3350 0%, #152741 100%);
  color: #e6eefb;
  cursor: pointer;
  transition: transform 0.08s ease, background 0.15s ease;
}

.key:hover {
  background: #21395a;
}

.key:active {
  transform: scale(0.96);
}

.key b {
  font-size: 16px;
  line-height: 1;
}

.key span {
  color: #7f96b5;
  font-size: 9px;
  letter-spacing: 1px;
}

.dial-primary {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: 2px;
  padding: 10px 0;
  border: 0;
  border-radius: 10px;
  background: #10b981;
  color: #fff;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 6px 14px rgb(16 185 129 / 35%);
}

.dial-primary:hover {
  background: #0ea371;
}

.redial {
  align-self: center;
}

.softphone-right {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 388px;
  overflow-y: auto;
  padding: 4px;
}

.hot-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  padding: 2px 4px 4px;
}

.hot-head strong {
  color: var(--ink);
  font-size: 12.5px;
}

.hot-head span {
  color: var(--ink-4);
  font-size: 11px;
}

.hot-item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  grid-template-rows: auto auto;
  gap: 0 8px;
  padding: 7px 10px;
  border: 1px solid var(--line-2);
  border-radius: 8px;
  background: #f8fafc;
  text-align: left;
  cursor: pointer;
}

.hot-item:hover {
  border-color: var(--brand);
  background: var(--brand-soft, #eef6ff);
}

.hot-name {
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 500;
}

.hot-dept {
  grid-row: 2;
  color: var(--ink-4);
  font-size: 11px;
}

.hot-phone {
  grid-row: 1 / span 2;
  align-self: center;
  color: var(--brand);
  font-family: var(--num-font);
  font-size: 12.5px;
}

@media (max-width: 1180px) {
  .comm-seat {
    flex-wrap: wrap;
  }

  .seat-mid {
    order: 3;
    flex-basis: 100%;
  }

  .seat-right {
    margin-left: 0;
  }
}
</style>
