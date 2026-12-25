<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowDown, ArrowUp, CircleCheck, Lock, Setting } from '@element-plus/icons-vue'
import {
  generateDutySchedule,
  getDutyScheduleGenerateSuggest,
  previewDutySchedule,
} from '@/api/dutySchedule'
import type {
  DutyGroup,
  DutySchedule,
  DutyScheduleMeta,
  DutySchedulePreview,
  DutyScheduleSuggest,
} from '@/types/dutySchedule'
import {
  SCHEDULE_TEMPLATES,
  formatMonth,
  useScheduleBoard,
  type GenerateDirection,
  type ScheduleTemplateKey,
  type ShiftDefinition,
} from '@/composables/useScheduleBoard'

const props = defineProps<{
  month: string
  meta: DutyScheduleMeta
}>()

const emit = defineEmits<{
  generated: [payload: { schedule: DutySchedule; month: string }]
  'open-leader': [group: DutyGroup]
}>()

const visible = defineModel<boolean>({ required: true })

const { allShiftDefinitions, groupMap, memberOptions } = useScheduleBoard(
  () => null,
  () => props.meta,
)

const generateStep = ref(0)
const generateSubmitting = ref(false)
const generateForm = reactive({
  scheduleMonth: props.month,
  groupIds: [] as number[],
  shiftIds: [] as number[],
  template: 'CUSTOM' as ScheduleTemplateKey,
  daysPerTurn: 1,
  direction: 'FORWARD' as GenerateDirection,
  startGroupId: undefined as number | undefined,
  startShiftId: undefined as number | undefined,
  initialTurnOffset: 0,
})
const generateSuggestLoading = ref(false)
const generateSuggest = ref<DutyScheduleSuggest | null>(null)
const generateInherit = ref(true)
const generatePreviewLoading = ref(false)
const generatePreview = ref<DutySchedulePreview | null>(null)
const generatePreviewExpanded = ref(false)
const generateAdvancedOpen = ref(false)
const groupOrder = ref<number[]>([])

const selectedGenerateGroups = computed(() =>
  groupOrder.value
    .filter((id) => generateForm.groupIds.includes(id))
    .map((id) => groupMap.value.get(id))
    .filter((group): group is DutyGroup => Boolean(group)),
)
const selectedGenerateShifts = computed(() =>
  generateForm.shiftIds
    .map((id) => allShiftDefinitions.value.find((shift) => shift.shiftId === id))
    .filter((shift): shift is ShiftDefinition => Boolean(shift)),
)
const leaderMissing = computed(() =>
  selectedGenerateGroups.value.filter((group) => !group.leaderId),
)
const generateTemplateSpec = computed(() =>
  SCHEDULE_TEMPLATES.find((item) => item.key === generateForm.template),
)
const generateTemplateMismatch = computed(() => {
  const spec = generateTemplateSpec.value
  if (!spec || spec.key === 'CUSTOM') return ''
  if (spec.key === 'FIXED') return ''
  if (selectedGenerateShifts.value.length !== spec.shifts) {
    return `${spec.label}需要 ${spec.shifts} 个班次，当前已选 ${selectedGenerateShifts.value.length} 个，生成将按实际选择计算`
  }
  if (selectedGenerateGroups.value.length !== spec.groups) {
    return `${spec.label}需要 ${spec.groups} 个班组，当前已选 ${selectedGenerateGroups.value.length} 个，生成将按实际选择计算`
  }
  return ''
})
const generateRestHint = computed(() => {
  const surplus = selectedGenerateGroups.value.length - selectedGenerateShifts.value.length
  return surplus > 0 ? `班组多于班次，每天自动安排 ${surplus} 个班组轮休` : ''
})
const generateSummaryText = computed(() => {
  const group = selectedGenerateGroups.value.find((item) => item.groupId === generateForm.startGroupId)
  const shift = selectedGenerateShifts.value.find((item) => item.shiftId === generateForm.startShiftId)
  const turnText = generateForm.daysPerTurn === 0 ? '整月固定不轮转' : `每班连值 ${generateForm.daysPerTurn} 天`
  const dirText = generateForm.daysPerTurn === 0 ? '' : (generateForm.direction === 'BACKWARD' ? ' · 逆轮回退' : ' · 正轮推进')
  const startText = group && shift ? ` · 从 ${group.groupName}（${shift.label}）开始` : ''
  const offsetText = generateForm.daysPerTurn > 0 && generateForm.initialTurnOffset > 0
    ? `（已连值 ${generateForm.initialTurnOffset} 天）`
    : ''
  return `${turnText}${dirText}${startText}${offsetText}`
})
const generatePreviewRows = computed(() => {
  const days = generatePreview.value?.days || []
  const rows = generatePreviewExpanded.value ? days : days.slice(0, 8)
  return rows.map((day) => ({
    date: day.dutyDate,
    weekday: day.weekday,
    locked: day.locked,
    specialDateName: day.specialDateName,
    restGroupNames: day.restGroupNames,
    cells: (generatePreview.value?.shifts || []).map((shift) => {
      const cell = day.cells.find((item) => item.shiftId === shift.shiftId)
      return cell?.groupName || '-'
    }),
  }))
})
/** 最短换班间隔徽章：>=16h 健康、8~15h 短休、0h 连轴转 */
const generateRestBadge = computed(() => {
  const preview = generatePreview.value
  if (!preview) return null
  if (preview.zeroRestCount > 0) {
    return { type: 'danger' as const, text: `${preview.minRestHours}h`, note: `${preview.zeroRestCount} 处连轴转` }
  }
  if (preview.shortRestCount > 0 || preview.minRestHours < 16) {
    return { type: 'warning' as const, text: `${preview.minRestHours}h`, note: `${preview.shortRestCount} 处短休` }
  }
  return { type: 'success' as const, text: `${preview.minRestHours}h`, note: '休整充足' }
})
/** 同一个人跨班组兼职，生成前就要提示 */
const generateCrossGroupMembers = computed(() => {
  const seen = new Map<number, string[]>()
  selectedGenerateGroups.value.forEach((group) => {
    const members = [...group.memberIds]
    if (group.leaderId) members.push(group.leaderId)
    members.forEach((userId) => {
      const names = seen.get(userId) || []
      names.push(group.groupName)
      seen.set(userId, names)
    })
  })
  return [...seen.entries()]
    .filter(([, groups]) => groups.length > 1)
    .map(([userId, groups]) => {
      const name = memberOptions.value.find((item) => item.userId === userId)?.nickName || `人员 ${userId}`
      return { name, groups }
    })
})
const generateReady = computed(
  () =>
    selectedGenerateShifts.value.length > 0 &&
    selectedGenerateGroups.value.length >= selectedGenerateShifts.value.length &&
    leaderMissing.value.length === 0 &&
    Boolean(generateForm.startGroupId) &&
    Boolean(generateForm.startShiftId),
)

let initializing = false

watch(visible, (value) => {
  if (!value) return
  initializing = true
  generateStep.value = 0
  generatePreview.value = null
  generatePreviewExpanded.value = false
  generateAdvancedOpen.value = false
  generateForm.scheduleMonth = props.month
  generateForm.groupIds = props.meta.groups.map((group) => group.groupId)
  generateForm.shiftIds = props.meta.shifts.map((shift) => shift.shiftId)
  generateForm.template = 'CUSTOM'
  generateForm.daysPerTurn = 1
  generateForm.direction = 'FORWARD'
  generateForm.startGroupId = props.meta.groups[0]?.groupId
  generateForm.startShiftId = props.meta.shifts[0]?.shiftId
  generateForm.initialTurnOffset = 0
  groupOrder.value = props.meta.groups.map((group) => group.groupId)
  generateInherit.value = true
  void loadGenerateSuggest()
  void nextTick(() => {
    initializing = false
  })
})

watch(
  () => generateForm.scheduleMonth,
  (value) => {
    if (initializing || !visible.value || !value) return
    generateStep.value = 0
    generatePreview.value = null
    generatePreviewExpanded.value = false
    void loadGenerateSuggest()
  },
)

async function loadGenerateSuggest() {
  if (!generateForm.scheduleMonth) return
  generateSuggestLoading.value = true
  try {
    const data = await getDutyScheduleGenerateSuggest(generateForm.scheduleMonth)
    generateSuggest.value = data
    if (!data.inheritedFromPrevious) {
      // F-05：无上月排班时后端会按班次/班组数量给出推荐模板，此时不涉及「承接」开关
      generateInherit.value = false
    }
    // F-05：承接上月（且开关打开）或首次智能推荐，都要套用后端推荐参数
    if (!data.inheritedFromPrevious || generateInherit.value) {
      applySuggest(data)
    }
  } catch {
    generateSuggest.value = null
  } finally {
    generateSuggestLoading.value = false
  }
}

/** 承接上月轮转：带入续接班组、班次与偏移量。 */
function applySuggest(data: DutyScheduleSuggest) {
  const shiftIds = sortShiftIds(data.shiftIds)
  const groupIds = data.groupIds.filter((id) => groupMap.value.has(id))
  if (!shiftIds.length || !groupIds.length) return
  generateForm.shiftIds = shiftIds
  generateForm.groupIds = groupIds
  groupOrder.value = [...groupIds]
  generateForm.template = (data.template as ScheduleTemplateKey) || 'CUSTOM'
  generateForm.daysPerTurn = data.daysPerTurn
  generateForm.direction = data.direction
  generateForm.startGroupId = data.startGroupId || groupIds[0]
  generateForm.startShiftId = data.startShiftId || shiftIds[0]
  generateForm.initialTurnOffset = data.initialTurnOffset || 0
}

/** 勾选班次始终按配置顺序排列，不受点击先后影响。 */
function sortShiftIds(ids: number[]) {
  return props.meta.shifts.filter((shift) => ids.includes(shift.shiftId)).map((shift) => shift.shiftId)
}

function toggleInherit(value: boolean) {
  generateInherit.value = value
  if (value && generateSuggest.value?.inheritedFromPrevious) {
    applySuggest(generateSuggest.value)
  } else {
    generateForm.initialTurnOffset = 0
  }
}

function applyGenerateTemplate(key: ScheduleTemplateKey) {
  generateForm.template = key
  if (key === 'CUSTOM') {
    generateAdvancedOpen.value = true
    return
  }
  generateAdvancedOpen.value = false
  const spec = SCHEDULE_TEMPLATES.find((item) => item.key === key)
  if (!spec) return
  const shiftIds = allShiftDefinitions.value.map((shift) => shift.shiftId)
  generateForm.daysPerTurn = spec.days
  generateForm.direction = spec.direction
  generateForm.initialTurnOffset = 0
  if (spec.key === 'FIXED') {
    generateForm.shiftIds = sortShiftIds(shiftIds)
    generateForm.groupIds = props.meta.groups.map((group) => group.groupId)
  } else {
    generateForm.shiftIds = sortShiftIds(shiftIds.slice(0, spec.shifts))
    generateForm.groupIds = props.meta.groups
      .slice()
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
      .slice(0, spec.groups)
      .map((group) => group.groupId)
    generateForm.groupIds.forEach((id) => {
      if (!groupOrder.value.includes(id)) groupOrder.value.push(id)
    })
  }
  generateForm.startGroupId = generateForm.groupIds[0]
  generateForm.startShiftId = generateForm.shiftIds[0]
  const missingGroups = spec.groups - generateForm.groupIds.length
  const missingShifts = spec.shifts - generateForm.shiftIds.length
  if (missingShifts > 0) {
    ElMessage.warning(`${spec.label}需要 ${spec.shifts} 个班次，请先在业务配置-班次管理中添加`)
  } else if (missingGroups > 0) {
    ElMessage.warning(`${spec.label}需要 ${spec.groups} 个班组，请先在业务配置-班组与人员中添加`)
  }
}

function toggleGenerateGroup(groupId: number) {
  generateForm.template = 'CUSTOM'
  const index = generateForm.groupIds.indexOf(groupId)
  if (index >= 0) {
    generateForm.groupIds.splice(index, 1)
    if (generateForm.startGroupId === groupId) {
      generateForm.startGroupId = generateForm.groupIds[0]
    }
  } else {
    generateForm.groupIds.push(groupId)
    if (!groupOrder.value.includes(groupId)) groupOrder.value.push(groupId)
  }
}

function toggleGenerateShift(shiftId: number) {
  generateForm.template = 'CUSTOM'
  const index = generateForm.shiftIds.indexOf(shiftId)
  if (index >= 0) {
    generateForm.shiftIds.splice(index, 1)
    if (generateForm.startShiftId === shiftId) {
      generateForm.startShiftId = generateForm.shiftIds[0]
    }
  } else {
    generateForm.shiftIds = sortShiftIds([...generateForm.shiftIds, shiftId])
  }
}

function moveGroup(groupId: number, direction: -1 | 1) {
  const index = groupOrder.value.indexOf(groupId)
  const target = index + direction
  if (index < 0 || target < 0 || target >= groupOrder.value.length) return
  const copy = [...groupOrder.value]
  ;[copy[index], copy[target]] = [copy[target], copy[index]]
  groupOrder.value = copy
}

function generatePayload() {
  return {
    scheduleMonth: generateForm.scheduleMonth,
    groupIds: selectedGenerateGroups.value.map((group) => group.groupId),
    shiftIds: selectedGenerateShifts.value.map((shift) => shift.shiftId),
    daysPerTurn: generateForm.daysPerTurn,
    direction: generateForm.direction,
    startGroupId: generateForm.startGroupId as number,
    startShiftId: generateForm.startShiftId as number,
    initialTurnOffset: generateForm.initialTurnOffset,
    template: generateForm.template,
  }
}

async function nextGenerateStep() {
  if (!selectedGenerateShifts.value.length) {
    ElMessage.warning('请至少选择一个本月参与班次')
    return
  }
  if (selectedGenerateGroups.value.length < selectedGenerateShifts.value.length) {
    ElMessage.warning(`至少选择 ${selectedGenerateShifts.value.length} 个班组，才能覆盖本月班次`)
    return
  }
  if (leaderMissing.value.length) {
    ElMessage.warning('存在未设置组长的班组，请先设置')
    return
  }
  if (!generateForm.startGroupId || !generateForm.startShiftId) {
    ElMessage.warning('请选择起始班组和起始班次')
    return
  }
  generatePreviewLoading.value = true
  try {
    generatePreview.value = await previewDutySchedule(generatePayload())
    generatePreviewExpanded.value = false
    generateStep.value = 1
  } catch {
    return
  } finally {
    generatePreviewLoading.value = false
  }
}

async function confirmGenerate() {
  if (!generateForm.startGroupId || !generateForm.startShiftId) {
    ElMessage.warning('请选择起始班组和起始班次')
    return
  }
  const locked = generatePreview.value?.lockedPastDays || 0
  if (generateSuggest.value?.existingDraft) {
    const tip = locked > 0
      ? `本月 1 日至昨日共 ${locked} 天已锁定保留，仅覆盖今日及以后日期，确认重新生成？`
      : '本月已有草稿，重新生成将覆盖现有排班，确认继续？'
    try {
      await ElMessageBox.confirm(tip, '覆盖确认', {
        type: 'warning',
        confirmButtonText: '确认生成',
        cancelButtonText: '取消',
      })
    } catch {
      return
    }
  }
  generateSubmitting.value = true
  try {
    const updated = await generateDutySchedule(generatePayload())
    emit('generated', { schedule: updated, month: generateForm.scheduleMonth })
    visible.value = false
    ElMessage.success('已生成月度排班草稿，可继续微调')
  } catch {
    return
  } finally {
    generateSubmitting.value = false
  }
}
</script>

<template>
  <el-drawer
    v-model="visible"
    title="生成月度排班"
    size="var(--drawer-md)"
    :close-on-click-modal="false"
  >
    <div class="generate-panel">
      <el-steps :active="generateStep" simple class="generate-steps">
        <el-step title="生成条件" />
        <el-step title="预览确认" />
      </el-steps>

      <template v-if="generateStep === 0">
        <section class="generate-block">
          <div class="block-heading">
            <div>
              <strong>1. 排哪个月</strong>
              <span>选择要生成的月份，生成后仍可调整</span>
            </div>
          </div>
          <el-date-picker
            v-model="generateForm.scheduleMonth"
            type="month"
            format="YYYY年MM月"
            value-format="YYYY-MM"
            :clearable="false"
            class="month-picker"
          />
          <el-alert
            v-if="generateSuggest?.inheritedFromPrevious"
            class="inherit-alert"
            type="info"
            :closable="false"
            show-icon
            :title="generateSuggest.previousSummary || '已承接上月月末轮转'"
          >
            <el-radio-group
              :model-value="generateInherit"
              size="small"
              @change="(value: string | number | boolean) => toggleInherit(Boolean(value))"
            >
              <el-radio-button :value="true">承接上月轮转</el-radio-button>
              <el-radio-button :value="false">重新指定起点</el-radio-button>
            </el-radio-group>
          </el-alert>
          <el-alert
            v-else-if="generateSuggest?.previousSummary && !generateSuggestLoading"
            class="inherit-alert"
            type="info"
            :closable="false"
            show-icon
            :title="generateSuggest.previousSummary"
          />
          <el-alert
            v-if="generateSuggest?.existingDraft"
            class="inherit-alert"
            type="warning"
            :closable="false"
            show-icon
            :title="generateSuggest.lockedPastDays > 0
              ? `本月已有草稿：1 日至昨日共 ${generateSuggest.lockedPastDays} 天已锁定保留，仅覆盖今日及以后日期`
              : '本月已有草稿，重新生成将覆盖现有排班'"
          />
          <el-alert
            v-if="generateSuggest?.note"
            class="inherit-alert"
            type="warning"
            :closable="false"
            show-icon
            :title="generateSuggest.note"
          />
        </section>

        <section class="generate-block">
          <div class="block-heading">
            <div>
              <strong>2. 每天几个班次</strong>
              <span>选择本月参与的班次，一天可以是一个或多个</span>
            </div>
            <el-tag type="info" effect="plain">
              已选 {{ generateForm.shiftIds.length }} 个班次
            </el-tag>
          </div>
          <div class="shift-select-grid">
            <button
              v-for="shift in allShiftDefinitions"
              :key="shift.shiftId"
              type="button"
              class="shift-select-card"
              :class="{ 'is-selected': generateForm.shiftIds.includes(shift.shiftId) }"
              @click="toggleGenerateShift(shift.shiftId)"
            >
              <span>
                <strong>{{ shift.label }}</strong>
                <small>{{ shift.time }}</small>
              </span>
              <el-icon v-if="generateForm.shiftIds.includes(shift.shiftId)" aria-hidden="true">
                <CircleCheck />
              </el-icon>
            </button>
          </div>
        </section>

        <section class="generate-block">
          <div class="block-heading">
            <div>
              <strong>3. 给哪些班组排</strong>
              <span>至少选择 {{ selectedGenerateShifts.length }} 个班组覆盖本月班次</span>
            </div>
            <el-tag type="info" effect="plain">
              已选 {{ generateForm.groupIds.length }} 组
            </el-tag>
          </div>
          <div class="group-select-grid">
            <div
              v-for="group in meta.groups"
              :key="group.groupId"
              class="group-select-card"
              :class="{ 'is-selected': generateForm.groupIds.includes(group.groupId) }"
              @click="toggleGenerateGroup(group.groupId)"
            >
              <span class="group-color" />
              <div class="group-select-copy">
                <strong>{{ group.groupName }}</strong>
                <small :title="`${group.memberNames.length} 人 · ${group.memberNames.join('、') || '暂无组员'}`">
                  {{ group.memberNames.length }} 人 ·
                  {{ group.memberNames.join('、') || '暂无组员' }}
                </small>
                <el-button
                  v-permission="'emg:duty:schedule:leader'"
                  link
                  type="primary"
                  size="small"
                  :icon="Setting"
                  @click.stop="emit('open-leader', group)"
                >
                  组长 {{ group.leaderName || '未设置' }}
                </el-button>
              </div>
              <el-icon v-if="generateForm.groupIds.includes(group.groupId)" class="check-icon" aria-hidden="true">
                <CircleCheck />
              </el-icon>
            </div>
          </div>
          <el-alert
            v-if="generateCrossGroupMembers.length"
            class="template-alert"
            type="warning"
            :closable="false"
            show-icon
            :title="`存在同人跨组兼职：${generateCrossGroupMembers.map((item) => `${item.name}（${item.groups.join('、')}）`).join('；')}，生成后可能出现同人同一时段多班冲突`"
          />
        </section>

        <section class="generate-block">
          <div class="block-heading">
            <div>
              <strong>4. 怎么轮</strong>
              <span>选模板或直接设参数，按班组顺序自动生成，不需要逐天手工排</span>
            </div>
          </div>
          <div class="template-grid">
            <button
              v-for="tpl in SCHEDULE_TEMPLATES"
              :key="tpl.key"
              type="button"
              class="template-card"
              :class="{ 'is-selected': generateForm.template === tpl.key }"
              @click="applyGenerateTemplate(tpl.key)"
            >
              <strong>{{ tpl.label }}</strong>
              <small>{{ tpl.desc }}</small>
            </button>
            <button
              type="button"
              class="template-card"
              :class="{ 'is-selected': generateForm.template === 'CUSTOM' }"
              @click="applyGenerateTemplate('CUSTOM')"
            >
              <strong>自定义</strong>
              <small>自行设置连值天数与轮转方向</small>
            </button>
          </div>
          <el-alert
            v-if="generateTemplateMismatch"
            class="template-alert"
            type="warning"
            :closable="false"
            show-icon
            :title="generateTemplateMismatch"
          />
          <div class="advanced-toggle-bar">
            <span class="advanced-summary">{{ generateSummaryText }}</span>
            <el-button
              text
              type="primary"
              size="small"
              @click="generateAdvancedOpen = !generateAdvancedOpen"
            >
              {{ generateAdvancedOpen ? '收起高级设置' : '高级设置（连值、方向、起始与顺序）' }}
              <el-icon class="el-icon--right" aria-hidden="true">
                <ArrowUp v-if="generateAdvancedOpen" />
                <ArrowDown v-else />
              </el-icon>
            </el-button>
          </div>
          <p v-if="generateRestHint" class="rest-hint">{{ generateRestHint }}</p>
          <div v-if="generateAdvancedOpen" class="advanced-panel">
            <div class="rotation-grid">
              <div class="rotation-params">
                <span class="param-label">每班连值</span>
                <el-input-number
                  v-model="generateForm.daysPerTurn"
                  :min="0"
                  :max="31"
                  size="small"
                  :disabled="generateForm.template === 'FIXED'"
                />
                <span class="param-unit">天（0 = 整月固定不轮转）</span>
                <el-radio-group
                  v-if="generateForm.daysPerTurn > 0 && selectedGenerateShifts.length >= 2"
                  v-model="generateForm.direction"
                  size="small"
                >
                  <el-radio-button value="FORWARD">顺班轮转（换班休整 ≥ 24 小时）</el-radio-button>
                  <el-radio-button value="BACKWARD">倒班轮转</el-radio-button>
                </el-radio-group>
              </div>
              <div class="rotation-selects">
                <el-select v-model="generateForm.startGroupId" placeholder="起始班组">
                  <el-option
                    v-for="group in selectedGenerateGroups"
                    :key="group.groupId"
                    :label="group.groupName"
                    :value="group.groupId"
                  />
                </el-select>
                <el-select v-model="generateForm.startShiftId" placeholder="起始班次">
                  <el-option
                    v-for="shift in selectedGenerateShifts"
                    :key="shift.shiftId"
                    :label="shift.label"
                    :value="shift.shiftId"
                  />
                </el-select>
                <div v-if="generateForm.daysPerTurn > 0" class="offset-field">
                  <span class="param-label">上月末已连值</span>
                  <el-input-number
                    v-model="generateForm.initialTurnOffset"
                    :min="0"
                    :max="Math.max(0, generateForm.daysPerTurn - 1)"
                    size="small"
                    controls-position="right"
                  />
                  <span class="param-unit">天</span>
                </div>
              </div>
            </div>
            <p class="rest-hint">
              轮转按班次真实起止时间计算（避免中班接夜班连轴转），与页面列顺序无关；
              <template v-if="generateForm.initialTurnOffset > 0">
                当前为承接上月第 {{ generateForm.initialTurnOffset + 1 }} 天，满 {{ generateForm.daysPerTurn }} 天后换班。
              </template>
              <template v-else>每 {{ generateForm.daysPerTurn || '整月' }} 天换一轮。</template>
            </p>
            <div class="rotation-order">
              <span class="order-label">轮转顺序</span>
              <div class="order-list">
                <div
                  v-for="(group, index) in selectedGenerateGroups"
                  :key="group.groupId"
                  class="order-item"
                >
                  <span class="order-index">{{ index + 1 }}</span>
                  <span class="order-name">{{ group.groupName }}</span>
                  <el-button
                    text
                    size="small"
                    :icon="ArrowUp"
                    aria-label="上移"
                    :disabled="index === 0"
                    @click="moveGroup(group.groupId, -1)"
                  />
                  <el-button
                    text
                    size="small"
                    :icon="ArrowDown"
                    aria-label="下移"
                    :disabled="index === selectedGenerateGroups.length - 1"
                    @click="moveGroup(group.groupId, 1)"
                  />
                </div>
              </div>
            </div>
          </div>
          <el-alert
            v-if="leaderMissing.length"
            type="warning"
            :closable="false"
            show-icon
            :title="`${leaderMissing.map((item) => item.groupName).join('、')} 未设置组长，请先设置`"
          />
        </section>
      </template>

      <template v-else>
        <section class="generate-block preview-summary">
          <div class="preview-stat">
            <span>排班月份</span>
            <strong>{{ formatMonth(generateForm.scheduleMonth) }}</strong>
          </div>
          <div class="preview-stat">
            <span>参与班次</span>
            <strong>{{ generatePreview?.shifts.length || 0 }} 个</strong>
          </div>
          <div class="preview-stat">
            <span>参与班组</span>
            <strong>{{ generatePreview?.groupStats.length || 0 }} 个</strong>
          </div>
          <div class="preview-stat">
            <span>生成岗位</span>
            <strong>
              {{ (generatePreview?.totalDays || 0) * (generatePreview?.shifts.length || 0) }} 个
            </strong>
          </div>
          <div class="preview-stat">
            <span>最短换班间隔</span>
            <el-tag v-if="generateRestBadge" :type="generateRestBadge.type" effect="light" size="small">
              {{ generateRestBadge.text }} · {{ generateRestBadge.note }}
            </el-tag>
            <strong v-else>—</strong>
          </div>
          <div class="preview-stat">
            <span>发布前检查</span>
            <strong :class="{ danger: (generatePreview?.blockerCount || 0) > 0 }">
              {{ generatePreview?.blockerCount || 0 }} 阻塞 · {{ generatePreview?.warningCount || 0 }} 提醒
            </strong>
          </div>
        </section>
        <el-alert
          v-if="(generatePreview?.lockedPastDays || 0) > 0"
          class="inherit-alert"
          type="warning"
          :closable="false"
          show-icon
          :title="`本月 1 日至昨日共 ${generatePreview?.lockedPastDays} 天已锁定保留，本次只覆盖今日及以后日期`"
        />
        <section class="generate-block">
          <div class="block-heading">
            <div>
              <strong>{{ generatePreviewExpanded ? '整月排班预览' : '首周排班预览' }}</strong>
              <span>按排班规则自动计算，未排到的班组即为轮休</span>
            </div>
            <el-button text size="small" @click="generatePreviewExpanded = !generatePreviewExpanded">
              {{ generatePreviewExpanded ? '只看前 8 天' : '展开查看整月' }}
            </el-button>
          </div>
          <table class="preview-matrix">
            <thead>
              <tr>
                <th>日期</th>
                <th v-for="shift in generatePreview?.shifts || []" :key="shift.shiftId">
                  {{ shift.shiftName }}
                </th>
                <th>轮休</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in generatePreviewRows" :key="row.date">
                <td>
                  <el-icon v-if="row.locked" class="lock-icon" aria-hidden="true"><Lock /></el-icon>
                  {{ row.date.slice(5) }} {{ row.weekday }}
                  <el-tag v-if="row.specialDateName" type="warning" effect="plain" size="small">
                    {{ row.specialDateName }}
                  </el-tag>
                </td>
                <td v-for="(name, index) in row.cells" :key="index">{{ name }}</td>
                <td class="rest-cell">{{ row.restGroupNames.join('、') || '—' }}</td>
              </tr>
            </tbody>
          </table>
        </section>
        <section class="generate-block">
          <div class="block-heading">
            <div>
              <strong>班组值班量预览</strong>
              <span>白/中/夜分项统计，生成后仍可手工换班</span>
            </div>
          </div>
          <div class="count-list">
            <div
              v-for="item in generatePreview?.groupStats || []"
              :key="item.groupId"
              class="count-item"
            >
              <span class="group-color" />
              <span class="count-name">{{ item.groupName }}</span>
              <span class="count-leader">组长 {{ item.leaderName || '未设置' }}</span>
              <span class="count-breakdown">
                {{ Object.entries(item.shiftCounts).map(([name, count]) => `${name} ${count}`).join(' · ') || '—' }}
              </span>
              <strong>
                {{ item.totalShifts }} 班 · 休 {{ item.restDays }} · 特殊日 {{ item.specialDateDays }}
              </strong>
            </div>
          </div>
        </section>
        <section v-if="generatePreview?.issues.length" class="generate-block">
          <div class="block-heading">
            <div>
              <strong>前置风险（{{ generatePreview.issues.length }} 条，最多显示 10 条）</strong>
              <span>可返回上一步调整参数，避免生成后返工</span>
            </div>
          </div>
          <ul class="preview-issues">
            <li v-for="(issue, index) in generatePreview.issues" :key="index">
              <el-tag :type="issue.level === 'BLOCKER' ? 'danger' : 'warning'" effect="plain" size="small">
                {{ issue.level === 'BLOCKER' ? '阻塞' : '提醒' }}
              </el-tag>
              <span class="issue-title">{{ issue.title }}</span>
              <span class="issue-detail">{{ issue.detail }}</span>
            </li>
          </ul>
        </section>
        <el-alert
          type="info"
          :closable="false"
          show-icon
          title="确认后会生成月度草稿，再通过矩阵逐天微调；发布前系统会再次检查班组冲突和缺员。"
        />
      </template>
    </div>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button v-if="generateStep === 1" @click="generateStep = 0">上一步</el-button>
      <el-button
        v-if="generateStep === 0"
        type="primary"
        :disabled="!generateReady"
        :loading="generatePreviewLoading"
        @click="nextGenerateStep"
        >生成预览</el-button
      >
      <el-button v-else type="primary" :loading="generateSubmitting" @click="confirmGenerate"
        >确认生成草稿</el-button
      >
    </template>
  </el-drawer>
</template>

<style scoped>
.group-color {
  display: block;
  width: 6px;
  height: 22px;
  flex: 0 0 auto;
  border-radius: 4px;
  background: var(--brand);
}

.generate-panel {
  padding: 0;
}

.generate-steps {
  margin-bottom: 10px;
}

.generate-block {
  margin-bottom: 10px;
  padding: 10px 12px;
  border: 1px solid var(--line-2);
  border-radius: 6px;
  background: #fff;
}

.generate-block:last-child {
  margin-bottom: 0;
}

.block-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 8px;
}

.block-heading > div {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 6px;
  min-width: 0;
}

.block-heading strong {
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
}

.block-heading span {
  color: var(--ink-4);
  font-size: 11.5px;
}

.month-picker {
  width: 170px;
}

.shift-select-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}

.shift-select-card {
  display: flex;
  min-width: 0;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 7px 10px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.shift-select-card:hover {
  border-color: var(--primary-line);
}

.shift-select-card span {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 1px;
}

.shift-select-card strong {
  color: var(--ink-2);
  font-size: 12.5px;
  font-weight: 600;
}

.shift-select-card small {
  color: var(--ink-4);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}

.shift-select-card.is-selected {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.shift-select-card :deep(.el-icon) {
  flex: 0 0 auto;
  color: var(--primary);
  font-size: 14px;
}

.group-select-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.group-select-card {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  cursor: pointer;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.group-select-card:hover {
  border-color: var(--primary-line);
}

.group-select-card.is-selected {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.group-select-card .group-color {
  width: 3px;
  height: 16px;
  margin-top: 2px;
  border-radius: 2px;
}

.group-select-copy {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 2px;
}

.group-select-copy strong {
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 600;
}

.group-select-copy small {
  overflow: hidden;
  color: var(--ink-4);
  font-size: 11px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.check-icon {
  flex: 0 0 auto;
  color: var(--primary);
  font-size: 14px;
}

.template-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(96px, 1fr));
  gap: 6px;
  margin-bottom: 8px;
}

.template-card {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 7px 8px;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: #fff;
  cursor: pointer;
  text-align: left;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.template-card strong {
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 600;
}

.template-card small {
  color: var(--ink-4);
  font-size: 11px;
  line-height: 1.4;
}

.template-card:hover {
  border-color: var(--primary-line);
}

.template-card.is-selected {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.template-alert {
  margin-bottom: 8px;
}

.rotation-params {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.param-label,
.param-unit {
  color: var(--text-secondary);
  font-size: 12px;
}

.rest-hint {
  margin: 8px 0 0;
  color: var(--brand);
  font-size: 12px;
}

.rest-cell {
  min-width: 150px;
  padding: 7px 12px;
  border-bottom: 1px solid var(--line-2);
  background: var(--panel);
  color: var(--ink-3);
  font-size: 12px;
  vertical-align: middle;
}

.preview-matrix {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.preview-matrix th,
.preview-matrix td {
  padding: 6px 10px;
  border: 1px solid var(--line-2);
  text-align: left;
  white-space: nowrap;
}

.preview-matrix thead th {
  background: var(--thead);
  color: var(--ink-3);
  font-weight: 600;
}

.preview-matrix tbody td:first-child {
  color: var(--text-secondary);
}

.advanced-toggle-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 10px;
  padding: 8px 12px;
  border: 1px dashed var(--line);
  border-radius: 8px;
  background: var(--bg-subtle);
}

.advanced-summary {
  color: var(--ink-2);
  font-size: 13px;
}

.advanced-panel {
  margin-top: 12px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--panel);
}

.rotation-grid {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
}

.rotation-selects {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.rotation-selects .el-select {
  width: 150px;
}

.offset-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.rotation-order {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  margin-top: 14px;
}

.order-label {
  flex: 0 0 auto;
  padding-top: 7px;
  color: var(--ink-3);
  font-size: 12px;
}

.order-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.order-item {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 4px 6px 4px 10px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: var(--panel);
}

.order-index {
  display: grid;
  width: 18px;
  height: 18px;
  place-items: center;
  border-radius: 50%;
  background: var(--brand);
  color: #fff;
  font-size: 10px;
}

.order-name {
  color: var(--ink-2);
  font-size: 12px;
}

.preview-summary {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 10px;
}

.preview-stat {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  border-radius: 7px;
  background: var(--hover);
}

.preview-stat span {
  color: var(--ink-4);
  font-size: 11px;
}

.preview-stat strong {
  color: var(--ink-2);
  font-size: 15px;
}

.preview-stat strong.danger {
  color: var(--danger);
}

.count-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.count-item {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--line-2);
}

.count-name {
  min-width: 88px;
  color: var(--ink-2);
  font-size: 13px;
  font-weight: 600;
}

.count-leader {
  flex: 1;
  color: var(--ink-4);
  font-size: 11px;
}

.count-item strong {
  color: var(--brand);
  font-size: 13px;
}

.count-breakdown {
  flex: 1;
  color: var(--ink-3);
  font-size: 11px;
}

.inherit-alert {
  margin-top: 8px;
}

.inherit-alert :deep(.el-alert__content) {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.preview-matrix .rest-cell {
  color: var(--ink-4);
  font-size: 12px;
}

.preview-issues {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.preview-issues li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 8px 10px;
  border: 1px solid var(--line-2);
  border-radius: 6px;
  font-size: 12px;
}

.preview-issues .issue-title {
  color: var(--ink-2);
  font-weight: 600;
  white-space: nowrap;
}

.preview-issues .issue-detail {
  color: var(--ink-4);
}

.lock-icon {
  color: var(--text-secondary);
}

@media (max-width: 1180px) {
  .group-select-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .preview-summary {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 900px) {
  .group-select-grid {
    grid-template-columns: 1fr;
  }

  .preview-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 700px) {
  .rotation-grid,
  .rotation-selects {
    align-items: stretch;
    flex-direction: column;
  }

  .rotation-selects .el-select {
    width: 100%;
  }
}
</style>
