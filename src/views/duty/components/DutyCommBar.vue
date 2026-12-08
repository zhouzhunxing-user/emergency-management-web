<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { Phone, PhoneFilled, Plus, UserFilled } from '@element-plus/icons-vue'
import { directory, type EmployeeContact, type PersonalContact } from '@/api/dutyDirectory'
import type { VoiceIntegrationMode, VoiceParticipant } from '@/api/dutyVoice'
import { canShowMonitorActions, canShowSimulateEntry, isMockMode } from './voiceUi'

const props = defineProps<{
  mode?: VoiceIntegrationMode | null
  activeCount: number
  canCall: boolean
  canMonitor: boolean
  readOnly: boolean
}>()

const emit = defineEmits<{
  dial: [payload: { targetName: string; contactNumber: string; note?: string }]
  conference: [payload: { topic: string; participants: VoiceParticipant[] }]
  groupCall: [payload: { topic: string; announcement?: string; participants: VoiceParticipant[] }]
  simulate: []
}>()

/** 模拟模式：后端为 MOCK 或尚未取到模式时一律按模拟展示，绝不显示成已接入 */
const isMock = computed(() => isMockMode(props.mode))
const canSimulate = computed(() => canShowSimulateEntry(props.mode, props.canCall, props.readOnly))
const showMonitor = computed(() => canShowMonitorActions(props.canMonitor, props.readOnly))

const quickNumber = ref('')
const quickName = ref('')

function submitDial() {
  if (!props.canCall || props.readOnly) return
  const number = quickNumber.value.trim()
  if (!number) {
    ElMessage.warning('请填写被叫号码')
    return
  }
  emit('dial', {
    targetName: quickName.value.trim() || number,
    contactNumber: number,
  })
  quickNumber.value = ''
  quickName.value = ''
}

/* ------------------------------------------------------------- 会议 / 群呼 */
const pickerVisible = ref(false)
const pickerKind = ref<'conference' | 'group'>('conference')
const topic = ref('')
const announcement = ref('')
const rows = ref<VoiceParticipant[]>([])
const source = ref<'employee' | 'personal'>('employee')
const picking = ref(false)
const options = ref<VoiceParticipant[]>([])
const picked = ref<string[]>([])
const submitting = ref(false)

/** 已选号码到姓名/部门的索引，用于把手选号码回填成完整参会人 */
const optionIndex = new Map<string, VoiceParticipant>()

const pickerTitle = computed(() =>
  pickerKind.value === 'conference' ? '发起多人会议' : '电话群呼',
)

function openPicker(kind: 'conference' | 'group') {
  if (!props.canMonitor || props.readOnly) return
  pickerKind.value = kind
  topic.value = ''
  announcement.value = ''
  rows.value = []
  picked.value = []
  options.value = []
  pickerVisible.value = true
  void searchDirectory('')
}

async function searchDirectory(keyword: string) {
  if (picking.value) return
  picking.value = true
  try {
    options.value =
      source.value === 'employee'
        ? (await directory.employees({ keyword, page: 1, size: 20 })).records
            .filter((item: EmployeeContact) => !!item.phone)
            .map((item: EmployeeContact) => ({
              name: item.displayName,
              phone: item.phone as string,
              dept: item.department || item.orgName,
            }))
        : (await directory.personal({ keyword, page: 1, size: 20 })).records.map(
            (item: PersonalContact) => ({
              name: item.displayName,
              phone: item.phone,
              dept: item.category || '个人通讯录',
            }),
          )
    options.value.forEach((item) => optionIndex.set(item.phone, item))
  } catch {
    options.value = []
  } finally {
    picking.value = false
  }
}

function switchSource() {
  picked.value = []
  void searchDirectory('')
}

function applyPicked(phones: string[]) {
  picked.value = phones
  rows.value = phones.map((phone) => {
    const known = optionIndex.get(phone)
    return { name: known?.name || '', phone, dept: known?.dept || '' }
  })
}

function addRow() {
  rows.value.push({ name: '', phone: '', dept: '' })
}

function removeRow(index: number) {
  rows.value.splice(index, 1)
  picked.value = rows.value.map((item) => item.phone)
}

function submitPicker() {
  if (submitting.value) return
  const participants = rows.value
    .map((item) => ({
      name: item.name.trim(),
      phone: item.phone.trim(),
      dept: item.dept?.trim() || undefined,
    }))
    .filter((item) => item.name && item.phone)
  if (!topic.value.trim()) {
    ElMessage.warning(pickerKind.value === 'conference' ? '请填写会议主题' : '请填写群呼主题')
    return
  }
  if (participants.length < 2) {
    ElMessage.warning('多人会议与群呼至少需要 2 名参会人')
    return
  }
  submitting.value = true
  if (pickerKind.value === 'conference') {
    emit('conference', { topic: topic.value.trim(), participants })
  } else {
    emit('groupCall', {
      topic: topic.value.trim(),
      announcement: announcement.value.trim() || undefined,
      participants,
    })
  }
  submitting.value = false
  pickerVisible.value = false
}

function reset() {
  topic.value = ''
  announcement.value = ''
  rows.value = []
  picked.value = []
}
</script>

<template>
  <div class="comm-bar">
    <span class="mode-pill" :class="isMock ? 'is-mock' : 'is-live'">
      {{ isMock ? '融合通信 · 模拟演练' : '融合通信 · 已接入' }}
    </span>
    <span class="online-badge" :class="{ 'is-active': activeCount > 0 }">
      在线通话 {{ activeCount }}
    </span>

    <div class="quick-dial">
      <el-input
        v-model="quickName"
        class="quick-name"
        maxlength="50"
        placeholder="被叫人"
        aria-label="被叫人"
        :disabled="!canCall || readOnly"
        @keyup.enter="submitDial"
      />
      <el-input
        v-model="quickNumber"
        class="quick-number"
        maxlength="50"
        placeholder="输入号码直接外呼"
        aria-label="被叫号码"
        :disabled="!canCall || readOnly"
        @keyup.enter="submitDial"
      />
      <el-button
        type="primary"
        :icon="PhoneFilled"
        :disabled="!canCall || readOnly"
        @click="submitDial"
        >语音呼叫</el-button
      >
    </div>

    <div class="comm-actions">
      <el-button
        v-if="showMonitor"
        :icon="UserFilled"
        :disabled="readOnly"
        @click="openPicker('conference')"
        >发起多人会议</el-button
      >
      <el-button v-if="showMonitor" :icon="Phone" :disabled="readOnly" @click="openPicker('group')"
        >电话群呼</el-button
      >
      <el-button
        v-if="canSimulate"
        type="warning"
        plain
        :icon="Plus"
        @click="emit('simulate')"
        >模拟来电弹屏</el-button
      >
    </div>
  </div>

  <el-dialog
    v-model="pickerVisible"
    :title="pickerTitle"
    width="min(720px, 94vw)"
    :close-on-click-modal="false"
    destroy-on-close
    @closed="reset"
  >
    <el-form label-position="top">
      <el-form-item :label="pickerKind === 'conference' ? '会议主题' : '群呼主题'" required>
        <el-input v-model="topic" maxlength="200" show-word-limit />
      </el-form-item>
      <el-form-item v-if="pickerKind === 'group'" label="播报内容">
        <el-input
          v-model="announcement"
          type="textarea"
          :rows="2"
          maxlength="500"
          show-word-limit
          placeholder="留空则播报群呼主题"
        />
      </el-form-item>
      <el-form-item label="从通讯录选择">
        <div class="picker-source">
          <el-radio-group v-model="source" size="small" @change="switchSource">
            <el-radio-button value="employee">企业通讯录</el-radio-button>
            <el-radio-button value="personal">个人通讯录</el-radio-button>
          </el-radio-group>
          <el-select
            v-model="picked"
            multiple
            filterable
            remote
            reserve-keyword
            collapse-tags
            collapse-tags-tooltip
            :loading="picking"
            :remote-method="searchDirectory"
            placeholder="输入姓名或号码搜索，可多选"
            class="picker-select"
            @change="applyPicked"
          >
            <el-option
              v-for="item in options"
              :key="item.phone"
              :label="`${item.name}（${item.dept || '—'}）`"
              :value="item.phone"
            />
          </el-select>
        </div>
      </el-form-item>
      <el-form-item label="参会人（也可手填号码）">
        <div class="participant-list">
          <div v-for="(row, index) in rows" :key="index" class="participant-row">
            <el-input v-model="row.name" maxlength="50" placeholder="姓名" />
            <el-input v-model="row.phone" maxlength="50" placeholder="号码" />
            <el-input v-model="row.dept" maxlength="50" placeholder="单位（选填）" />
            <el-button link type="danger" @click="removeRow(index)">移除</el-button>
          </div>
          <el-button link type="primary" :icon="Plus" @click="addRow">添加一行</el-button>
        </div>
      </el-form-item>
    </el-form>
    <p class="picker-tip">
      当前为{{ isMock ? '模拟演练' : '真实接入' }}，{{ isMock ? '不会真实外呼参会人' : '将通过融合通信网关外呼' }}。
    </p>
    <template #footer>
      <el-button @click="pickerVisible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submitPicker">
        {{ pickerKind === 'conference' ? '发起会议' : '发起群呼' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.comm-bar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--space-2);
  height: 44px;
  padding: 0 var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: #fff;
}

.mode-pill {
  flex: 0 0 auto;
  padding: 0 8px;
  height: 22px;
  line-height: 22px;
  border-radius: 11px;
  font-size: 12px;
  white-space: nowrap;
}

.mode-pill.is-mock {
  color: var(--warning);
  border: 1px solid #fcd34d;
  background: var(--warning-bg);
}

.mode-pill.is-live {
  color: var(--success);
  border: 1px solid #86efac;
  background: var(--success-bg);
}

.online-badge {
  flex: 0 0 auto;
  color: var(--ink-4);
  font-size: 12px;
}

.online-badge.is-active {
  color: var(--brand);
  font-weight: 500;
}

.quick-dial {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-left: var(--space-2);
}

.quick-name {
  width: 104px;
}

.quick-number {
  width: 172px;
}

.comm-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-left: auto;
}

.comm-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.picker-source {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  width: 100%;
}

.picker-select {
  flex: 1;
  min-width: 220px;
}

.participant-list {
  display: grid;
  gap: var(--space-2);
  width: 100%;
}

.participant-row {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr auto;
  gap: var(--space-2);
  align-items: center;
}

.picker-tip {
  margin: 0;
  color: var(--ink-4);
  font-size: 12px;
}

@media (max-width: 1180px) {
  .comm-bar {
    height: auto;
    flex-wrap: wrap;
    padding: var(--space-2) var(--space-3);
  }

  .comm-actions {
    margin-left: 0;
  }
}
</style>
