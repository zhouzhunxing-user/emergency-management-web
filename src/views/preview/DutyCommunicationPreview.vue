<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Microphone, Phone, Plus, Refresh, View } from '@element-plus/icons-vue'
import PreviewNav from './PreviewNav.vue'
import { useCompactViewport } from './useCompactViewport'
import {
  appendSyncedRecord,
  createSyncedRecord,
  previewUsers,
  type PreviewRecord,
} from './dutyPreviewSync'

type CallChannel = 'VOICE' | 'CUSTOMER'
type CallStatus = 'WAITING' | 'REGISTERED'

interface PreviewCall {
  id: number
  channel: CallChannel
  time: string
  number: string
  caller: string
  receiver: string
  summary: string
  duration: string
  workOrderNo?: string
  status: CallStatus
  recordId?: number
  recordCode?: string
}

const router = useRouter()
const compact = useCompactViewport()
const activeChannel = ref<CallChannel>('VOICE')
const registerVisible = ref(false)
const activeCall = ref<PreviewCall>()
const lastSynced = ref<PreviewRecord>()
let nextCallId = 100

const calls = ref<PreviewCall[]>([
  {
    id: 1,
    channel: 'VOICE',
    time: '2026-11-29 09:18',
    number: '0311-96122',
    caller: '96122 转接 · 张先生',
    receiver: '王敏',
    summary: '咨询京港澳高速 K210 施工管制时段',
    duration: '02:18',
    status: 'REGISTERED',
    recordId: 9,
    recordCode: 'XX-20261129-009',
  },
  {
    id: 2,
    channel: 'VOICE',
    time: '2026-11-29 09:20',
    number: '0311-8303****',
    caller: '高速交警石家庄支队',
    receiver: '王敏',
    summary: '省界路段团雾预警，请值班室关注并联动发布',
    duration: '03:42',
    status: 'REGISTERED',
    recordId: 1,
    recordCode: 'XX-20261129-001',
  },
  {
    id: 3,
    channel: 'VOICE',
    time: '2026-11-29 15:06',
    number: '0311-8522****',
    caller: '高速交警一支队',
    receiver: '王敏',
    summary: '请求协查事故车辆，需调取 K128 路段监控',
    duration: '01:05',
    status: 'WAITING',
  },
  {
    id: 4,
    channel: 'VOICE',
    time: '2026-11-29 15:22',
    number: '138****6621',
    caller: '养护二工区 · 李工',
    receiver: '王敏',
    summary: '上报石安高速 K302 路面积水，请安排处置',
    duration: '00:47',
    status: 'WAITING',
  },
  {
    id: 5,
    channel: 'CUSTOMER',
    time: '2026-11-29 10:12',
    number: 'GD-20261129-2211',
    caller: '投诉人 · 刘女士',
    receiver: '王敏',
    summary: '服务区卫生间停水，要求尽快恢复并反馈',
    duration: '04:11',
    workOrderNo: 'GD-20261129-2211',
    status: 'WAITING',
  },
  {
    id: 6,
    channel: 'CUSTOMER',
    time: '2026-11-29 08:36',
    number: 'GD-20261129-2208',
    caller: '投诉人 · 陈先生',
    receiver: '王敏',
    summary: '收费站早高峰排队时间过长',
    duration: '02:55',
    workOrderNo: 'GD-20261129-2208',
    status: 'REGISTERED',
    recordId: 5,
    recordCode: 'XX-20261129-005',
  },
])

const form = reactive({
  summary: '',
  assigneeId: 3 as number,
  focus: false,
})

const visibleCalls = computed(() => calls.value.filter((call) => call.channel === activeChannel.value))
const summary = computed(() => ({
  total: calls.value.length,
  waiting: calls.value.filter((call) => call.status === 'WAITING').length,
  registered: calls.value.filter((call) => call.status === 'REGISTERED').length,
  customer: calls.value.filter((call) => call.channel === 'CUSTOMER').length,
}))

function openRegister(call: PreviewCall) {
  activeCall.value = call
  form.summary = call.summary
  form.assigneeId = 3
  form.focus = false
  registerVisible.value = true
}

function closeRegister() {
  registerVisible.value = false
  activeCall.value = undefined
}

function saveRegister() {
  const call = activeCall.value
  if (!call) return
  if (!form.summary.trim()) {
    ElMessage.warning('请填写通话摘要或受理内容')
    return
  }
  const record = createSyncedRecord({
    type: 'PHONE',
    title: `${call.caller}来电`,
    content: form.summary.trim(),
    source: call.channel,
    sourceNo: call.workOrderNo || call.number,
    sourceSummary:
      call.channel === 'VOICE'
        ? `通话录音 ${call.duration}，摘要已登记`
        : '客服工单已转办，等待处理反馈',
    occurredAt: call.time,
    contactName: call.caller,
    contactPhone: call.number,
    assigneeId: form.assigneeId,
    extraFields: {
      callerName: call.caller,
      callerPhone: call.number,
      callSummary: form.summary.trim(),
    },
    focus: form.focus,
  })
  appendSyncedRecord(record)
  call.status = 'REGISTERED'
  call.recordId = record.id
  call.recordCode = record.code
  lastSynced.value = record
  closeRegister()
  ElMessage.success(`已登记并同步至信息记录（${record.code}）`)
}

function viewRecord(call: PreviewCall) {
  viewRecordById(call.recordId)
}

function viewRecordById(recordId?: number) {
  if (!recordId) return
  void router.push({ path: '/preview/duty-records', query: { recordId: String(recordId) } })
}

function refreshCalls() {
  ElMessage.success('来电列表已刷新')
}

function simulateCall() {
  const channel = activeChannel.value
  const call: PreviewCall = {
    id: nextCallId++,
    channel,
    time: '2026-11-29 15:30',
    number: channel === 'VOICE' ? '0311-96122' : 'GD-20261129-2230',
    caller: channel === 'VOICE' ? '96122 转接 · 样片来电' : '投诉人 · 样片工单',
    receiver: '王敏',
    summary: channel === 'VOICE' ? '样片呼入，等待登记' : '样片客服工单，等待登记',
    duration: '00:00',
    workOrderNo: channel === 'CUSTOMER' ? 'GD-20261129-2230' : undefined,
    status: 'WAITING',
  }
  calls.value.unshift(call)
  openRegister(call)
}

function replay(call: PreviewCall) {
  ElMessage.info(`${call.time} 的通话录音（演示环境不播放）`)
}
</script>

<template>
  <section class="call-preview-page">
    <header class="page-header">
      <div>
        <h2>
          通信受理
          <el-tag type="warning" effect="plain" size="small">交互预览</el-tag>
        </h2>
        <p>接听、受理和登记都在这一页完成；保存后自动生成信息记录，处理和归档到信息记录里做。</p>
      </div>
      <PreviewNav />
    </header>

    <div class="summary-strip">
      <div class="summary-item"><span>今日呼入</span><strong>{{ summary.total }}</strong></div>
      <div class="summary-item"><span>待登记</span><strong class="warning">{{ summary.waiting }}</strong></div>
      <div class="summary-item"><span>已登记</span><strong>{{ summary.registered }}</strong></div>
      <div class="summary-item"><span>客服工单</span><strong>{{ summary.customer }}</strong></div>
      <div class="summary-note">登记即同步，信息记录里不再重复录入。</div>
    </div>

    <el-alert
      v-if="lastSynced"
      class="sync-alert"
      type="success"
      :closable="false"
      show-icon
    >
      <template #title>
        最近同步：{{ lastSynced.code }}「{{ lastSynced.title }}」已进入信息记录
        <el-button link type="primary" @click="viewRecordById(lastSynced.id)"
          >查看这条记录</el-button
        >
      </template>
    </el-alert>

    <div class="page-panel">
      <div class="panel-toolbar">
        <el-tabs v-model="activeChannel" class="channel-tabs">
          <el-tab-pane label="语音记录" name="VOICE" />
          <el-tab-pane label="客服受理" name="CUSTOMER" />
        </el-tabs>
        <div class="toolbar-actions">
          <el-button :icon="Refresh" circle title="刷新" @click="refreshCalls" />
          <el-button type="primary" :icon="Plus" @click="simulateCall">样片新来电</el-button>
        </div>
      </div>

      <el-table :data="visibleCalls" row-key="id" empty-text="暂无来电">
        <el-table-column v-if="!compact" prop="time" label="呼入时间" width="130" />
        <el-table-column label="来电方 / 号码" min-width="190">
          <template #default="{ row }">
            <div class="call-party">
              <strong>{{ row.caller }}</strong>
              <span>{{ row.workOrderNo || row.number }}</span>
              <span v-if="compact">{{ row.time }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="summary" label="摘要" min-width="190" show-overflow-tooltip />
        <el-table-column v-if="!compact" prop="receiver" label="受理人" width="80" />
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag :type="row.status === 'WAITING' ? 'danger' : 'success'" effect="light">
              {{ row.status === 'WAITING' ? '待登记' : '已登记' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="170" fixed="right">
          <template #default="{ row }">
            <el-button
              v-if="row.channel === 'VOICE'"
              link
              type="primary"
              :icon="Microphone"
              @click="replay(row)"
              >回放</el-button
            >
            <el-button
              v-if="row.status === 'WAITING'"
              link
              type="primary"
              :icon="Phone"
              @click="openRegister(row)"
              >登记</el-button
            >
            <el-button
              v-else
              link
              type="primary"
              :icon="View"
              @click="viewRecord(row)"
              >查看记录</el-button
            >
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-dialog v-model="registerVisible" title="登记来电" width="560px" @closed="closeRegister">
      <div v-if="activeCall" class="register-dialog">
        <div class="call-card">
          <div>
            <strong>{{ activeCall.caller }}</strong>
            <span>{{ activeCall.number }}</span>
          </div>
          <small>{{ activeCall.time }} · {{ activeCall.channel === 'VOICE' ? '语音记录' : '客服受理' }}</small>
        </div>
        <el-form label-position="top">
          <el-form-item label="来电摘要 / 受理内容" required>
            <el-input
              v-model="form.summary"
              type="textarea"
              :rows="4"
              maxlength="500"
              show-word-limit
              placeholder="边接听边记录，登记后自动同步到信息记录"
            />
          </el-form-item>
          <div class="form-row">
            <el-form-item label="转派责任人">
              <el-select v-model="form.assigneeId" class="full-width">
                <el-option
                  v-for="user in previewUsers.slice(2)"
                  :key="user.id"
                  :label="user.name"
                  :value="user.id"
                />
              </el-select>
            </el-form-item>
            <el-form-item label="重点关注">
              <el-switch v-model="form.focus" />
            </el-form-item>
          </div>
        </el-form>
        <p class="auto-fill">记录人、所属班次（2026-11-29 · 白班）由系统自动填写。</p>
      </div>
      <template #footer>
        <el-button @click="closeRegister">取消</el-button>
        <el-button type="primary" @click="saveRegister">登记并同步</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.call-preview-page {
  display: flex;
  max-width: 1600px;
  flex-direction: column;
  gap: 14px;
  margin: 0 auto;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
}

.page-header h2 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 6px;
  font-size: 18px;
}

.page-header p {
  margin: 0;
  color: var(--ink-4);
  font-size: 13px;
}

.summary-strip {
  display: flex;
  align-items: center;
  gap: 26px;
  padding: 14px 18px;
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: #fff;
}

.summary-item {
  display: flex;
  align-items: baseline;
  gap: 8px;
  color: var(--ink-4);
  font-size: 13px;
}

.summary-item strong {
  color: var(--ink);
  font-size: 22px;
}

.summary-item strong.warning {
  color: var(--warning);
}

.summary-note {
  margin-left: auto;
  color: var(--ink-4);
  font-size: 12px;
}

.sync-alert {
  border-radius: var(--r-card);
}

.page-panel {
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: #fff;
  box-shadow: 0 2px 8px rgb(15 23 42 / 3%);
}

.panel-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 6px 18px 0;
  border-bottom: 1px solid var(--line-2);
}

.channel-tabs {
  flex: 1;
}

.channel-tabs :deep(.el-tabs__header) {
  margin: 0;
}

.channel-tabs :deep(.el-tabs__nav-wrap::after) {
  display: none;
}

.toolbar-actions {
  display: flex;
  gap: 10px;
  padding-bottom: 8px;
}

.call-party {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.call-party strong {
  color: var(--ink-2);
  font-size: 13px;
  font-weight: 500;
}

.call-party span {
  color: var(--ink-4);
  font-size: 12px;
}

.register-dialog {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.call-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--line-2);
  border-radius: 7px;
  background: #f7fafb;
}

.call-card div {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.call-card span {
  color: var(--ink-4);
  font-size: 12px;
}

.call-card small {
  color: var(--ink-4);
  font-size: 12px;
}

.form-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 120px;
  gap: 16px;
}

.full-width {
  width: 100%;
}

.auto-fill {
  margin: 0;
  color: var(--ink-4);
  font-size: 12px;
}

@media (max-width: 900px) {
  .page-header,
  .summary-strip {
    flex-direction: column;
    align-items: flex-start;
  }

  .summary-strip {
    gap: 10px;
  }

  .summary-note {
    margin-left: 0;
  }

  .panel-toolbar {
    align-items: flex-start;
    flex-direction: column;
  }

  .form-row {
    grid-template-columns: 1fr;
  }
}
</style>
