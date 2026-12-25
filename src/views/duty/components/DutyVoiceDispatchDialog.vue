<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import { directory, type EmployeeContact, type PersonalContact } from '@/api/dutyDirectory'
import type { VoiceIntegrationMode, VoiceParticipant } from '@/api/dutyVoice'
import AppEmptyState from '@/components/common/AppEmptyState.vue'

const props = defineProps<{
  modelValue: boolean
  kind: 'conference' | 'group'
  mode?: VoiceIntegrationMode | null
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  confirm: [payload: { topic: string; announcement?: string; participants: VoiceParticipant[] }]
}>()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

type SourceKind = 'employee' | 'personal' | 'group'
type QuickGroup = { name: string; note: string; members: VoiceParticipant[] }

const source = ref<SourceKind>('employee')
const keyword = ref('')
const loading = ref(false)
const quickLoading = ref(false)
const options = ref<VoiceParticipant[]>([])
const quickGroups = ref<QuickGroup[]>([])
const total = ref(0)
const selected = ref<VoiceParticipant[]>([])
const topic = ref('')
const announcement = ref('')
const manual = reactive({ name: '', phone: '' })
const submitting = ref(false)

/** 复合键：避免不同联系人共用座机号时勾选/渲染碰撞 */
function personKey(item: { name: string; phone: string }) {
  return `${item.phone}|${item.name}`
}

const isMock = computed(() => props.mode?.fusionCommMode !== 'LIVE')
const title = computed(() => (props.kind === 'conference' ? '发起多人会议' : '电话群呼'))
const sourceOptions: { value: SourceKind; label: string }[] = [
  { value: 'employee', label: '企业通讯录' },
  { value: 'personal', label: '个人通讯录' },
  { value: 'group', label: '快捷联动组' },
]

/** 群呼常用播报模板：一键填入主题与播报内容 */
const announcementTemplates = [
  {
    title: '恶劣天气预警通告',
    text: '各联动单位注意：辖区将出现恶劣天气，请提前检查设备、加密巡查并做好应急准备，收到请回复。',
  },
  {
    title: '突发事故联合救援集结',
    text: '辖区发生突发事故，请各联动单位立即集结力量赶赴现场，按预案开展联合救援，保持通信畅通。',
  },
  {
    title: '节假日保畅通值守调度',
    text: '节假日保畅通值守调度：请各单位落实值守力量，加强重点路段巡查疏导，确保通行有序。',
  },
]

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      source.value = 'employee'
      keyword.value = ''
      options.value = []
      quickGroups.value = []
      total.value = 0
      selected.value = []
      topic.value = ''
      announcement.value = ''
      manual.name = ''
      manual.phone = ''
      void loadSource()
    }
  },
)

async function loadQuickGroups() {
  quickLoading.value = true
  try {
    const [empResult, personalResult] = await Promise.all([
      directory.employees({ page: 1, size: 100 }).catch(() => ({ records: [], total: 0 })),
      directory.personal({ page: 1, size: 100 }).catch(() => ({ records: [], total: 0 })),
    ])
    const groups: QuickGroup[] = []
    // 个人通讯录按 category 分组
    const personalMap = new Map<string, VoiceParticipant[]>()
    for (const item of personalResult.records as PersonalContact[]) {
      if (!item.phone) continue
      const groupName = (item.category || '').trim() || '个人通讯录'
      const list = personalMap.get(groupName) || []
      list.push({ name: item.displayName, phone: item.phone, dept: groupName })
      personalMap.set(groupName, list)
    }
    for (const [name, members] of personalMap) {
      groups.push({ name, note: `个人通讯录 · ${members.length} 人`, members })
    }
    // 企业通讯录按部门分组，仅保留有手机号人员
    const deptMap = new Map<string, VoiceParticipant[]>()
    for (const item of empResult.records as EmployeeContact[]) {
      if (!item.phone) continue
      const dept = (item.department || item.orgName || '未分组').trim()
      const list = deptMap.get(dept) || []
      list.push({ name: item.displayName, phone: item.phone, dept })
      deptMap.set(dept, list)
    }
    for (const [name, members] of deptMap) {
      groups.push({ name, note: `企业通讯录 · ${members.length} 人`, members })
    }
    quickGroups.value = groups
    options.value = groups.flatMap((group) => group.members)
  } catch {
    quickGroups.value = []
    options.value = []
  } finally {
    quickLoading.value = false
  }
}

async function loadSource() {
  if (source.value === 'group') {
    await loadQuickGroups()
    return
  }
  loading.value = true
  try {
    const text = keyword.value.trim()
    if (source.value === 'employee') {
      const result = await directory.employees({ keyword: text, page: 1, size: 30 })
      total.value = result.total || 0
      options.value = result.records
        .filter((item: EmployeeContact) => !!item.phone)
        .map((item: EmployeeContact) => ({
          name: item.displayName,
          phone: item.phone as string,
          dept: item.department || item.orgName,
        }))
    } else {
      const result = await directory.personal({ keyword: text, page: 1, size: 30 })
      total.value = result.total || 0
      options.value = result.records
        .filter((item: PersonalContact) => !!item.phone)
        .map((item: PersonalContact) => ({
          name: item.displayName,
          phone: item.phone,
          dept: item.category || '个人通讯录',
        }))
    }
  } catch {
    options.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

function switchSource() {
  keyword.value = ''
  void loadSource()
}

function isPicked(option: VoiceParticipant) {
  const key = personKey(option)
  return selected.value.some((item) => personKey(item) === key)
}

function toggle(option: VoiceParticipant) {
  const key = personKey(option)
  const index = selected.value.findIndex((item) => personKey(item) === key)
  if (index >= 0) {
    selected.value.splice(index, 1)
  } else {
    selected.value.push({ ...option })
  }
}

function joinGroup(index: number) {
  const group = quickGroups.value[index]
  if (!group) return
  group.members.forEach((member) => {
    if (!isPicked(member)) selected.value.push({ ...member })
  })
  ElMessage.success(`已加入「${group.name}」共 ${group.members.length} 人`)
}

function removeParticipant(option: VoiceParticipant) {
  const key = personKey(option)
  selected.value = selected.value.filter((item) => personKey(item) !== key)
}

/** 手工补录临时外部号码：姓名可空，号码必填 */
function addManual() {
  const phone = manual.phone.trim()
  if (!phone) {
    ElMessage.warning('请填写外部号码')
    return
  }
  const candidate = { name: manual.name.trim() || phone, phone, dept: '临时外部号码' }
  if (isPicked(candidate)) {
    ElMessage.warning('该号码已在参会队列中')
    return
  }
  selected.value.push(candidate)
  manual.name = ''
  manual.phone = ''
}

function applyTemplate(index: number) {
  const template = announcementTemplates[index]
  if (!template) return
  topic.value = template.title
  announcement.value = template.text
}

function submit() {
  if (submitting.value) return
  if (!topic.value.trim()) {
    ElMessage.warning(props.kind === 'conference' ? '请填写会议主题' : '请填写群呼主题')
    return
  }
  if (selected.value.length < 2) {
    ElMessage.warning('多人会议与群呼至少需要 2 名参会人')
    return
  }
  submitting.value = true
  emit('confirm', {
    topic: topic.value.trim(),
    announcement: props.kind === 'group' ? announcement.value.trim() || undefined : undefined,
    participants: selected.value.map((item) => ({ ...item })),
  })
  submitting.value = false
  visible.value = false
}
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="title"
    width="min(880px, 94vw)"
    :close-on-click-modal="false"
    destroy-on-close
  >
    <div class="dispatch-grid">
      <section class="pick-pane">
        <div class="pane-head">
          <strong>选择参会人</strong>
          <span class="pane-note">勾选即加入右侧调度队列</span>
        </div>
        <el-radio-group v-model="source" size="small" class="source-tabs" @change="switchSource">
          <el-radio-button v-for="item in sourceOptions" :key="item.value" :value="item.value">{{
            item.label
          }}</el-radio-button>
        </el-radio-group>
        <el-input
          v-model="keyword"
          class="pick-search"
          clearable
          :prefix-icon="Search"
          :disabled="source === 'group'"
          placeholder="姓名 / 号码即时检索"
          @input="loadSource"
        />
        <div v-if="source !== 'group'" class="pick-meta">
          <span>共 {{ total }} 条</span>
          <span>当前展示前 30 条，更多请按姓名/号码检索</span>
        </div>
        <div v-loading="loading || quickLoading" class="pick-list">
          <template v-if="source === 'group'">
            <div v-for="(group, index) in quickGroups" :key="group.name" class="group-card">
              <div class="group-info">
                <strong>{{ group.name }}</strong>
                <span>{{ group.note }}</span>
              </div>
              <el-button size="small" type="primary" plain @click="joinGroup(index)"
                >加入整组</el-button
              >
            </div>
            <AppEmptyState
              v-if="!quickGroups.length && !quickLoading"
              class="pick-empty"
              description="暂无快捷联动组：请先在个人通讯录或企业通讯录维护联系人及手机号"
            />
          </template>
          <template v-else>
            <div
              v-for="item in options"
              :key="personKey(item)"
              class="pick-row"
              :class="{ picked: isPicked(item) }"
              @click="toggle(item)"
            >
              <el-checkbox
                :model-value="isPicked(item)"
                @click.stop
              />
              <span class="pick-name">{{ item.name }}</span>
              <span class="pick-dept">{{ item.dept || '—' }}</span>
              <span class="pick-phone">{{ item.phone }}</span>
            </div>
            <AppEmptyState
              v-if="!options.length && !loading"
              class="pick-empty"
              description="没有匹配的联系人"
            />
          </template>
        </div>
      </section>

      <section class="queue-pane">
        <div class="pane-head">
          <strong>调度队列（{{ selected.length }} 人）</strong>
          <span class="pane-note">可移除或补录临时外部号码</span>
        </div>
        <div class="tag-wall">
          <el-tag
            v-for="item in selected"
            :key="personKey(item)"
            closable
            effect="light"
            @close="removeParticipant(item)"
          >
            {{ item.name }} · {{ item.phone }}
          </el-tag>
          <span v-if="!selected.length" class="tag-empty">尚未选择参会人</span>
        </div>
        <div class="manual-row">
          <el-input v-model="manual.name" maxlength="50" placeholder="临时外部姓名（选填）" />
          <el-input v-model="manual.phone" maxlength="50" placeholder="外部号码" />
          <el-button @click="addManual">补录号码</el-button>
        </div>
        <el-form label-position="top" class="queue-form">
          <el-form-item :label="kind === 'conference' ? '会议主题' : '群呼主题'" required>
            <el-input v-model="topic" maxlength="200" show-word-limit />
          </el-form-item>
          <el-form-item v-if="kind === 'group'" label="播报内容">
            <div class="template-row">
              <el-button
                v-for="(template, index) in announcementTemplates"
                :key="template.title"
                size="small"
                @click="applyTemplate(index)"
                >{{ template.title }}</el-button
              >
            </div>
            <el-input
              v-model="announcement"
              type="textarea"
              :rows="3"
              maxlength="500"
              show-word-limit
              placeholder="留空则播报群呼主题"
            />
          </el-form-item>
        </el-form>
      </section>
    </div>
    <p class="dispatch-tip">
      当前为{{ isMock ? '模拟演练' : '真实接入' }}，{{
        isMock ? '不会真实外呼参会人' : '将通过融合通信网关外呼'
      }}；多人会议与群呼至少需要 2 名参会人。
    </p>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button
        type="primary"
        :loading="submitting"
        :disabled="selected.length < 2 || !topic.trim()"
        @click="submit"
      >
        {{ kind === 'conference' ? '发起会议' : '发起群呼' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.dispatch-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  gap: 16px;
  min-height: 380px;
}

.pick-pane,
.queue-pane {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
  border: 1px solid var(--line-2);
  border-radius: 10px;
  background: var(--surface-muted);
}

.pane-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.pane-head strong {
  color: var(--ink);
  font-size: 13px;
}

.pane-note {
  color: var(--ink-4);
  font-size: 11.5px;
}

.source-tabs {
  align-self: flex-start;
}

.pick-search {
  max-width: 100%;
}

.pick-meta {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  color: var(--ink-4);
  font-size: 11.5px;
}

.pick-list {
  flex: 1;
  min-height: 200px;
  max-height: 260px;
  overflow-y: auto;
  border: 1px solid var(--line-2);
  border-radius: 8px;
  background: #fff;
}

.pick-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--line-3);
  cursor: pointer;
}

.pick-row.picked {
  background: var(--brand-soft, var(--primary-soft-2));
}

.pick-name {
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 500;
}

.pick-dept {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--ink-4);
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pick-phone {
  color: var(--ink-3);
  font-family: var(--num-font);
  font-size: 12px;
}

.pick-empty {
  padding: 20px 0;
}

.group-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--line-3);
}

.group-card:last-child {
  border-bottom: 0;
}

.group-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.group-info strong {
  color: var(--ink);
  font-size: 12.5px;
}

.group-info span {
  color: var(--ink-4);
  font-size: 11.5px;
}

.tag-wall {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-height: 56px;
  max-height: 108px;
  overflow-y: auto;
  padding: 8px;
  border: 1px dashed var(--line-2);
  border-radius: 8px;
  background: #fff;
}

.tag-empty {
  color: var(--ink-4);
  font-size: 12px;
}

.manual-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto;
  gap: 8px;
}

.queue-form {
  margin-top: 2px;
}

.template-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 8px;
}

.dispatch-tip {
  margin: 12px 0 0;
  color: var(--ink-4);
  font-size: 12px;
}

@media (max-width: 900px) {
  .dispatch-grid {
    grid-template-columns: 1fr;
  }
}
</style>
