<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CircleCheck,
  CopyDocument,
  MagicStick,
  Refresh,
  Setting,
  Warning,
} from '@element-plus/icons-vue'

type ShiftKey = 'day' | 'night' | 'backup'
type ViewMode = 'matrix' | 'calendar'
type IssueLevel = 'blocker' | 'warning'
type RotationMode = 'daily' | 'weekly' | 'fixed'

interface DutyGroup {
  id: string
  name: string
  leader: string
  members: string[]
  color: string
}

interface ShiftDefinition {
  key: ShiftKey
  label: string
  time: string
  required: number
}

interface ScheduleCell {
  groupIds: string[]
}

interface ScheduleDay {
  index: number
  date: string
  monthDay: number
  weekday: string
  cells: Record<ShiftKey, ScheduleCell>
}

interface ScheduleIssue {
  id: string
  level: IssueLevel
  dayIndex: number
  shiftKey: ShiftKey
  title: string
  detail: string
}

const dutyGroups = ref<DutyGroup[]>([
  {
    id: 'g1',
    name: '监控一组',
    leader: '王敏',
    members: ['王敏', '张磊', '吴倩'],
    color: 'var(--brand)',
  },
  {
    id: 'g2',
    name: '监控二组',
    leader: '马晓东',
    members: ['马晓东', '孙倩', '何雯'],
    color: '#4f6f8f',
  },
  {
    id: 'g3',
    name: '监控三组',
    leader: '李静',
    members: ['李静', '王志强', '郑凯'],
    color: '#7c8f5b',
  },
])
const shiftDefinitions: ShiftDefinition[] = [
  { key: 'day', label: '白班', time: '08:00 - 20:00', required: 1 },
  { key: 'night', label: '夜班', time: '20:00 - 08:00', required: 1 },
  { key: 'backup', label: '备勤', time: '全天待命', required: 1 },
]
const shiftKeys: ShiftKey[] = ['day', 'night', 'backup']
const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
const allGroupIds = dutyGroups.value.map((group) => group.id)

const activeMonth = ref('2026-12')
const viewMode = ref<ViewMode>('matrix')
const selectedDayIndex = ref<number>()
const published = ref(false)
const scheduleDays = ref<ScheduleDay[]>(createInitialScheduleDays())

const assignVisible = ref(false)
const assignDayIndex = ref<number>()
const assignShiftKey = ref<ShiftKey>('day')
const assignGroupId = ref<string>()

const leaderVisible = ref(false)
const leaderGroupId = ref<string>()
const leaderInput = ref('')

const generateVisible = ref(false)
const generateStep = ref(0)
const generateForm = reactive({
  month: activeMonth.value,
  groupIds: [...allGroupIds],
  rotation: 'daily' as RotationMode,
  startGroup: 'g1',
  startShift: 'day' as ShiftKey,
})
const groupOrder = ref<string[]>([...allGroupIds])

const groupMap = computed(() => new Map(dutyGroups.value.map((group) => [group.id, group])))
const blockerIssues = computed(() =>
  buildIssues(scheduleDays.value).filter((issue) => issue.level === 'blocker'),
)
const warningIssues = computed(() =>
  buildIssues(scheduleDays.value).filter((issue) => issue.level === 'warning'),
)
const allIssues = computed(() => [...blockerIssues.value, ...warningIssues.value])
const monthLabel = computed(() => formatMonth(activeMonth.value))
const requiredSlots = computed(
  () => scheduleDays.value.length * shiftDefinitions.reduce((sum, item) => sum + item.required, 0),
)
const assignedSlots = computed(() =>
  scheduleDays.value.reduce(
    (sum, day) =>
      sum +
      shiftDefinitions.reduce((daySum, shift) => daySum + day.cells[shift.key].groupIds.length, 0),
    0,
  ),
)
const coveragePercent = computed(() =>
  requiredSlots.value
    ? Math.min(100, Math.round((assignedSlots.value / requiredSlots.value) * 100))
    : 0,
)
const missingCount = computed(
  () => blockerIssues.value.filter((issue) => issue.id.startsWith('shortage-')).length,
)
const conflictCount = computed(
  () => blockerIssues.value.filter((issue) => issue.id.startsWith('conflict-')).length,
)
const activeAssignDay = computed(() =>
  assignDayIndex.value === undefined ? undefined : scheduleDays.value[assignDayIndex.value],
)
const activeAssignShift = computed(() =>
  shiftDefinitions.find((item) => item.key === assignShiftKey.value)!,
)
const calendarOffset = computed(() => firstWeekdayOffset(activeMonth.value))
const selectedGenerateGroups = computed(() =>
  groupOrder.value
    .filter((id) => generateForm.groupIds.includes(id))
    .map((id) => groupMap.value.get(id))
    .filter((group): group is DutyGroup => Boolean(group)),
)
const leaderMissing = computed(() =>
  selectedGenerateGroups.value.filter((group) => !group.leader.trim()),
)
const generatePreviewDays = computed(() =>
  buildGeneratedDays(
    generateForm.month,
    selectedGenerateGroups.value.map((group) => group.id),
    generateForm.rotation,
    generateForm.startGroup,
    generateForm.startShift,
  ),
)
const generatePreviewCounts = computed(() => countGroupAssignments(generatePreviewDays.value))
const generateReady = computed(
  () =>
    selectedGenerateGroups.value.length >= shiftDefinitions.length &&
    leaderMissing.value.length === 0,
)
const leaderEditingGroup = computed(() =>
  leaderGroupId.value ? groupMap.value.get(leaderGroupId.value) : undefined,
)

function createInitialScheduleDays() {
  const days = buildGeneratedDays('2026-12', [...allGroupIds], 'daily', 'g1', 'day')
  if (days[4]) days[4].cells.night.groupIds = []
  if (days[7]) days[7].cells.backup.groupIds = []
  if (days[11]) days[11].cells.day.groupIds = []
  if (days[17]) days[17].cells.night.groupIds = [...days[17].cells.day.groupIds]
  return days
}

function buildGeneratedDays(
  month: string,
  order: string[],
  rotation: RotationMode,
  startGroup: string,
  startShift: ShiftKey,
): ScheduleDay[] {
  if (!order.length) return []
  const [year, monthNumber] = month.split('-').map(Number)
  const totalDays = new Date(year, monthNumber, 0).getDate()
  const startGroupIndex = Math.max(0, order.indexOf(startGroup))
  const startShiftIndex = Math.max(0, shiftKeys.indexOf(startShift))
  return Array.from({ length: totalDays }, (_, index) => {
    const date = new Date(year, monthNumber - 1, index + 1)
    const cycle = rotation === 'daily' ? index : rotation === 'weekly' ? Math.floor(index / 7) : 0
    const cells = {} as Record<ShiftKey, ScheduleCell>
    shiftKeys.forEach((key, shiftIndex) => {
      const groupIndex =
        (startGroupIndex + shiftIndex - startShiftIndex + cycle + order.length * 2) % order.length
      cells[key] = { groupIds: [order[groupIndex]] }
    })
    return {
      index,
      date: `${String(monthNumber).padStart(2, '0')}-${String(index + 1).padStart(2, '0')}`,
      monthDay: index + 1,
      weekday: weekdays[date.getDay()],
      cells,
    }
  })
}

function buildIssues(days: ScheduleDay[]): ScheduleIssue[] {
  const issues: ScheduleIssue[] = []
  days.forEach((day) => {
    shiftDefinitions.forEach((shift) => {
      const count = day.cells[shift.key].groupIds.length
      if (count < shift.required) {
        issues.push({
          id: `shortage-${day.index}-${shift.key}`,
          level: 'blocker',
          dayIndex: day.index,
          shiftKey: shift.key,
          title: `${day.date} ${shift.label}未安排班组`,
          detail: '每个班次至少需要 1 个班组',
        })
      }
    })
    const usedGroups = new Map<string, ShiftKey[]>()
    shiftKeys.forEach((key) => {
      day.cells[key].groupIds.forEach((groupId) => {
        const list = usedGroups.get(groupId) || []
        list.push(key)
        usedGroups.set(groupId, list)
      })
    })
    usedGroups.forEach((keys, groupId) => {
      if (keys.length > 1) {
        const group = groupMap.value.get(groupId)
        issues.push({
          id: `conflict-${day.index}-${groupId}`,
          level: 'blocker',
          dayIndex: day.index,
          shiftKey: keys[1],
          title: `${day.date} ${group?.name || groupId} 重复排班`,
          detail: `同时出现在 ${keys.map(shiftLabel).join('、')}`,
        })
      }
    })
  })
  return issues
}

function countGroupAssignments(days: ScheduleDay[]) {
  const counts = new Map<string, number>()
  days.forEach((day) => {
    shiftKeys.forEach((key) => {
      day.cells[key].groupIds.forEach((groupId) => {
        counts.set(groupId, (counts.get(groupId) || 0) + 1)
      })
    })
  })
  return dutyGroups.value.map((group) => ({ group, count: counts.get(group.id) || 0 }))
}

function shiftLabel(key: ShiftKey) {
  return shiftDefinitions.find((item) => item.key === key)?.label || key
}

function formatMonth(month: string) {
  const [year, monthNumber] = month.split('-')
  return `${year}年${Number(monthNumber)}月`
}

function firstWeekdayOffset(month: string) {
  const [year, monthNumber] = month.split('-').map(Number)
  const first = new Date(year, monthNumber - 1, 1)
  return (first.getDay() + 6) % 7
}

function isCellIssue(day: ScheduleDay, shiftKey: ShiftKey) {
  return blockerIssues.value.some(
    (issue) => issue.dayIndex === day.index && issue.shiftKey === shiftKey,
  )
}

function groupInOtherShift(day: ScheduleDay, groupId: string, currentShift: ShiftKey) {
  return shiftKeys.some((key) => key !== currentShift && day.cells[key].groupIds.includes(groupId))
}

function openAssign(day: ScheduleDay, shiftKey: ShiftKey) {
  if (published.value) {
    ElMessage.info('已发布排班为只读，请先撤回草稿再调整')
    return
  }
  selectedDayIndex.value = day.index
  assignDayIndex.value = day.index
  assignShiftKey.value = shiftKey
  assignGroupId.value = day.cells[shiftKey].groupIds[0]
  assignVisible.value = true
}

function saveAssign() {
  if (!activeAssignDay.value || !assignGroupId.value) {
    ElMessage.warning('请选择一个班组')
    return
  }
  if (groupInOtherShift(activeAssignDay.value, assignGroupId.value, assignShiftKey.value)) {
    ElMessage.warning('该班组当天已安排其他班次，不能重复排班')
    return
  }
  activeAssignDay.value.cells[assignShiftKey.value].groupIds = [assignGroupId.value]
  assignVisible.value = false
  ElMessage.success('班组调整已保存')
}

function jumpToIssue(issue: ScheduleIssue) {
  viewMode.value = 'matrix'
  selectedDayIndex.value = issue.dayIndex
  void nextTick(() => {
    globalThis.document.getElementById(`schedule-day-${issue.dayIndex}`)?.scrollIntoView({
      block: 'center',
      behavior: 'smooth',
    })
    const day = scheduleDays.value[issue.dayIndex]
    if (day && !published.value) openAssign(day, issue.shiftKey)
  })
}

function publishSchedule() {
  if (published.value) {
    published.value = false
    ElMessage.info('已撤回为草稿，可继续调整')
    return
  }
  if (blockerIssues.value.length) {
    ElMessage.warning(`还有 ${blockerIssues.value.length} 个问题需要处理`)
    return
  }
  published.value = true
  ElMessage.success('预览：排班已发布')
}

function copyLastMonth() {
  ElMessage.info('预览：将复制上月轮转方案，冲突项会重新检查')
}

function openGenerate() {
  generateStep.value = 0
  generateForm.month = activeMonth.value
  generateForm.groupIds = [...allGroupIds]
  generateForm.rotation = 'daily'
  generateForm.startGroup = groupOrder.value[0] || allGroupIds[0]
  generateForm.startShift = 'day'
  groupOrder.value = [...allGroupIds]
  generateVisible.value = true
}

function toggleGenerateGroup(groupId: string) {
  const index = generateForm.groupIds.indexOf(groupId)
  if (index >= 0) {
    generateForm.groupIds.splice(index, 1)
    if (generateForm.startGroup === groupId) {
      generateForm.startGroup = generateForm.groupIds[0] || ''
    }
  } else {
    generateForm.groupIds.push(groupId)
    if (!groupOrder.value.includes(groupId)) groupOrder.value.push(groupId)
  }
}

function moveGroup(groupId: string, direction: -1 | 1) {
  const index = groupOrder.value.indexOf(groupId)
  const target = index + direction
  if (index < 0 || target < 0 || target >= groupOrder.value.length) return
  const copy = [...groupOrder.value]
  ;[copy[index], copy[target]] = [copy[target], copy[index]]
  groupOrder.value = copy
}

function openLeader(group: DutyGroup) {
  leaderGroupId.value = group.id
  leaderInput.value = group.leader
  leaderVisible.value = true
}

function saveLeader() {
  if (!leaderEditingGroup.value || !leaderInput.value.trim()) {
    ElMessage.warning('请选择组长')
    return
  }
  leaderEditingGroup.value.leader = leaderInput.value.trim()
  leaderVisible.value = false
  ElMessage.success('组长设置已更新')
}

function nextGenerateStep() {
  if (selectedGenerateGroups.value.length < shiftDefinitions.length) {
    ElMessage.warning(`至少选择 ${shiftDefinitions.length} 个班组，才能覆盖全部班次`)
    return
  }
  if (leaderMissing.value.length) {
    ElMessage.warning('存在未设置组长的班组，请先设置')
    return
  }
  generateStep.value = 1
}

function confirmGenerate() {
  const groupIds = selectedGenerateGroups.value.map((group) => group.id)
  activeMonth.value = generateForm.month
  scheduleDays.value = buildGeneratedDays(
    generateForm.month,
    groupIds,
    generateForm.rotation,
    generateForm.startGroup,
    generateForm.startShift,
  )
  published.value = false
  selectedDayIndex.value = undefined
  generateVisible.value = false
  ElMessage.success('已生成月度排班草稿，可继续微调')
}

function groupShiftLabel(day: ScheduleDay, groupId: string) {
  const labels = shiftKeys
    .filter((key) => day.cells[key].groupIds.includes(groupId))
    .map(shiftLabel)
  return labels.join(' / ')
}
</script>

<template>
  <section class="schedule-page">
    <div class="page-header">
      <div class="page-title">
        <h2>值班安排</h2>
        <el-tag type="warning" effect="plain" size="small">设计预览</el-tag>
      </div>
      <div class="header-actions">
        <el-button :icon="CopyDocument" @click="copyLastMonth">复制上月</el-button>
        <el-button type="primary" :icon="MagicStick" @click="openGenerate">生成排班</el-button>
        <el-button
          :type="published ? 'info' : 'success'"
          :icon="published ? Refresh : CircleCheck"
          :disabled="!published && blockerIssues.length > 0"
          @click="publishSchedule"
        >
          {{ published ? '撤回草稿' : '发布排班' }}
        </el-button>
      </div>
    </div>

    <div class="summary-strip">
      <div class="month-block">
        <span class="month-label">{{ monthLabel }}</span>
        <el-tag :type="published ? 'success' : 'info'" effect="plain">
          {{ published ? '已发布' : '编制中' }}
        </el-tag>
        <small>当前月排班</small>
      </div>
      <div class="summary-item">
        <span>覆盖率</span>
        <strong>{{ coveragePercent }}%</strong>
        <el-progress
          :percentage="coveragePercent"
          :show-text="false"
          :stroke-width="5"
          color="#1487FE"
        />
      </div>
      <div class="summary-item">
        <span>缺员班次</span>
        <strong :class="{ danger: missingCount > 0 }">{{ missingCount }}</strong>
        <small>发布前必须补齐</small>
      </div>
      <div class="summary-item">
        <span>重复排班</span>
        <strong :class="{ danger: conflictCount > 0 }">{{ conflictCount }}</strong>
        <small>同一班组重复出现</small>
      </div>
      <div class="view-switch">
        <el-radio-group v-model="viewMode" size="small">
          <el-radio-button value="matrix">编制矩阵</el-radio-button>
          <el-radio-button value="calendar">月历视图</el-radio-button>
        </el-radio-group>
      </div>
    </div>

    <div class="schedule-layout">
      <div class="white-card matrix-card">
        <div class="card-toolbar">
          <div>
            <strong>{{ viewMode === 'matrix' ? '排班覆盖矩阵' : '月历视图' }}</strong>
            <span>点击班次格可调整当班班组</span>
          </div>
          <div class="shift-legend">
            <span v-for="shift in shiftDefinitions" :key="shift.key" class="legend-item">
              <i />
              {{ shift.label }} {{ shift.time }}
            </span>
          </div>
        </div>

        <div v-if="viewMode === 'matrix'" class="matrix-body">
          <table class="coverage-table">
            <thead>
              <tr>
                <th class="date-head">日期</th>
                <th v-for="shift in shiftDefinitions" :key="shift.key">
                  <div class="shift-head">
                    <strong>{{ shift.label }}</strong>
                    <span>{{ shift.time }} · 1 个班组</span>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="day in scheduleDays"
                :id="`schedule-day-${day.index}`"
                :key="day.date"
                :class="{ 'is-selected': selectedDayIndex === day.index }"
              >
                <td class="date-cell">
                  <strong>{{ day.date }}</strong>
                  <span>{{ day.weekday }}</span>
                </td>
                <td
                  v-for="shift in shiftDefinitions"
                  :key="shift.key"
                  class="coverage-cell"
                  :class="{
                    'is-issue': isCellIssue(day, shift.key),
                    'is-selected': selectedDayIndex === day.index,
                  }"
                  @click="openAssign(day, shift.key)"
                >
                  <span
                    v-for="groupId in day.cells[shift.key].groupIds"
                    :key="groupId"
                    class="group-chip"
                  >
                    <span
                      class="group-color"
                      :style="{ background: groupMap.get(groupId)?.color }"
                    />
                    <span class="group-copy">
                      <strong>{{ groupMap.get(groupId)?.name }}</strong>
                      <small>
                        组长 {{ groupMap.get(groupId)?.leader || '未设置' }} ·
                        {{ groupMap.get(groupId)?.members.length || 0 }} 人
                      </small>
                    </span>
                  </span>
                  <span v-if="!day.cells[shift.key].groupIds.length" class="missing-chip">
                    未安排班组
                  </span>
                  <ArrowRight class="cell-arrow" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div v-else class="calendar-body">
          <div class="calendar-weekdays">
            <span v-for="weekday in ['一', '二', '三', '四', '五', '六', '日']" :key="weekday">
              {{ weekday }}
            </span>
          </div>
          <div class="calendar-grid">
            <div v-for="blank in calendarOffset" :key="`blank-${blank}`" class="calendar-blank" />
            <button
              v-for="day in scheduleDays"
              :id="`calendar-day-${day.index}`"
              :key="day.date"
              type="button"
              class="calendar-day"
              :class="{ 'is-selected': selectedDayIndex === day.index }"
              @click="selectedDayIndex = day.index"
            >
              <span class="calendar-date">
                <strong>{{ day.monthDay }}</strong>
                <small>{{ day.weekday }}</small>
              </span>
              <span
                v-for="shift in shiftDefinitions"
                :key="shift.key"
                class="calendar-shift"
                :class="{ 'is-issue': isCellIssue(day, shift.key) }"
                @click.stop="openAssign(day, shift.key)"
              >
                <i />
                <span>{{ shift.label }}</span>
                <em>
                  {{
                    day.cells[shift.key].groupIds
                      .map((id) => groupMap.get(id)?.name || id)
                      .join('、') || '未安排'
                  }}
                </em>
              </span>
            </button>
          </div>
        </div>

        <div class="card-footer">
          <span
            >白班 / 夜班 / 备勤共 {{ requiredSlots }} 个岗位，已安排 {{ assignedSlots }} 个</span
          >
          <span>班次来自业务配置；班组与组长在生成排班时选择</span>
        </div>
      </div>

      <aside class="white-card issue-card">
        <div class="issue-head">
          <div>
            <strong>发布前检查</strong>
            <span>只处理影响发布的硬问题</span>
          </div>
          <el-tag :type="blockerIssues.length ? 'danger' : 'success'" effect="plain">
            {{ blockerIssues.length ? `${blockerIssues.length} 个阻塞` : '可发布' }}
          </el-tag>
        </div>
        <div class="issue-body">
          <div v-if="allIssues.length === 0" class="issue-empty">
            <el-icon><CircleCheck /></el-icon>
            <strong>检查通过</strong>
            <span>可以发布本月排班</span>
          </div>
          <button
            v-for="issue in allIssues"
            :key="issue.id"
            type="button"
            class="issue-item"
            :class="issue.level"
            @click="jumpToIssue(issue)"
          >
            <span class="issue-icon">
              <el-icon><Warning /></el-icon>
            </span>
            <span class="issue-copy">
              <strong>{{ issue.title }}</strong>
              <small>{{ issue.detail }}</small>
            </span>
            <span class="issue-action">处理</span>
          </button>
        </div>
        <div class="issue-footer">
          <span>规则检查</span>
          <span>班组重复 / 班次缺员</span>
        </div>
      </aside>
    </div>

    <el-drawer
      v-model="assignVisible"
      :title="`调整班组 - ${activeAssignDay?.date || ''} ${activeAssignShift?.label || ''}`"
      size="var(--drawer-sm)"
      :close-on-click-modal="false"
    >
      <div v-if="activeAssignDay" class="assign-panel">
        <div class="assign-summary">
          <div>
            <span>当前班次</span>
            <strong>{{ activeAssignShift?.label }}</strong>
            <small>{{ activeAssignShift?.time }}</small>
          </div>
          <div>
            <span>需要班组</span>
            <strong>{{ activeAssignShift?.required }} 个</strong>
            <small>每个班组包含组长和组员</small>
          </div>
        </div>
        <div class="group-option-list">
          <button
            v-for="group in dutyGroups"
            :key="group.id"
            type="button"
            class="group-option"
            :class="{
              'is-selected': assignGroupId === group.id,
              'has-other-shift': groupInOtherShift(activeAssignDay, group.id, assignShiftKey),
            }"
            @click="assignGroupId = group.id"
          >
            <span class="group-color" :style="{ background: group.color }" />
            <span class="group-option-copy">
              <strong>{{ group.name }}</strong>
              <small> 组长 {{ group.leader || '未设置' }} · {{ group.members.join('、') }} </small>
              <em v-if="groupInOtherShift(activeAssignDay, group.id, assignShiftKey)">
                当天已排 {{ groupShiftLabel(activeAssignDay, group.id) }}
              </em>
            </span>
            <el-icon v-if="assignGroupId === group.id"><CircleCheck /></el-icon>
          </button>
        </div>
      </div>
      <template #footer>
        <el-button @click="assignVisible = false">取消</el-button>
        <el-button type="primary" @click="saveAssign">保存调整</el-button>
      </template>
    </el-drawer>

    <el-drawer
      v-model="generateVisible"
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
                <span>默认生成下月排班，生成后仍可调整</span>
              </div>
            </div>
            <el-date-picker
              v-model="generateForm.month"
              type="month"
              format="YYYY年MM月"
              value-format="YYYY-MM"
              placeholder="选择月份"
              class="month-picker"
            />
          </section>

          <section class="generate-block">
            <div class="block-heading">
              <div>
                <strong>2. 给哪些班组排</strong>
                <span>至少选择 3 个班组覆盖白班、夜班、备勤</span>
              </div>
              <el-tag type="info" effect="plain">已选 {{ generateForm.groupIds.length }} 组</el-tag>
            </div>
            <div class="group-select-grid">
              <div
                v-for="group in dutyGroups"
                :key="group.id"
                class="group-select-card"
                :class="{ 'is-selected': generateForm.groupIds.includes(group.id) }"
                @click="toggleGenerateGroup(group.id)"
              >
                <span class="group-color" :style="{ background: group.color }" />
                <div class="group-select-copy">
                  <strong>{{ group.name }}</strong>
                  <small>{{ group.members.length }} 人 · {{ group.members.join('、') }}</small>
                  <button type="button" class="leader-link" @click.stop="openLeader(group)">
                    <el-icon><Setting /></el-icon>
                    组长 {{ group.leader || '未设置' }}
                  </button>
                </div>
                <el-icon v-if="generateForm.groupIds.includes(group.id)" class="check-icon">
                  <CircleCheck />
                </el-icon>
              </div>
            </div>
          </section>

          <section class="generate-block">
            <div class="block-heading">
              <div>
                <strong>3. 怎么轮</strong>
                <span>按班组顺序自动生成，不需要逐天手工排</span>
              </div>
            </div>
            <div class="rotation-grid">
              <el-radio-group v-model="generateForm.rotation" class="rotation-radios">
                <el-radio-button value="daily">按日轮换</el-radio-button>
                <el-radio-button value="weekly">按周轮换</el-radio-button>
                <el-radio-button value="fixed">固定班组</el-radio-button>
              </el-radio-group>
              <div class="rotation-selects">
                <el-select v-model="generateForm.startGroup" placeholder="起始班组">
                  <el-option
                    v-for="group in selectedGenerateGroups"
                    :key="group.id"
                    :label="group.name"
                    :value="group.id"
                  />
                </el-select>
                <el-select v-model="generateForm.startShift" placeholder="起始班次">
                  <el-option
                    v-for="shift in shiftDefinitions"
                    :key="shift.key"
                    :label="shift.label"
                    :value="shift.key"
                  />
                </el-select>
              </div>
            </div>
            <div class="rotation-order">
              <span class="order-label">轮转顺序</span>
              <div class="order-list">
                <div
                  v-for="(group, index) in selectedGenerateGroups"
                  :key="group.id"
                  class="order-item"
                >
                  <span class="order-index">{{ index + 1 }}</span>
                  <span class="order-name">{{ group.name }}</span>
                  <el-button
                    text
                    size="small"
                    :icon="ArrowUp"
                    :disabled="index === 0"
                    @click="moveGroup(group.id, -1)"
                  />
                  <el-button
                    text
                    size="small"
                    :icon="ArrowDown"
                    :disabled="index === selectedGenerateGroups.length - 1"
                    @click="moveGroup(group.id, 1)"
                  />
                </div>
              </div>
            </div>
            <el-alert
              v-if="leaderMissing.length"
              type="warning"
              :closable="false"
              show-icon
              :title="`${leaderMissing.map((item) => item.name).join('、')} 未设置组长，请先设置`"
            />
          </section>
        </template>

        <template v-else>
          <section class="generate-block preview-summary">
            <div class="preview-stat">
              <span>排班月份</span>
              <strong>{{ formatMonth(generateForm.month) }}</strong>
            </div>
            <div class="preview-stat">
              <span>参与班组</span>
              <strong>{{ selectedGenerateGroups.length }} 个</strong>
            </div>
            <div class="preview-stat">
              <span>生成岗位</span>
              <strong>{{ generatePreviewDays.length * shiftDefinitions.length }} 个</strong>
            </div>
            <div class="preview-stat">
              <span>组长检查</span>
              <strong :class="{ danger: leaderMissing.length }">
                {{ leaderMissing.length ? '有缺失' : '全部已设置' }}
              </strong>
            </div>
          </section>

          <section class="generate-block">
            <div class="block-heading">
              <div>
                <strong>班组值班量预览</strong>
                <span>按当前轮转顺序计算，生成后仍可手工换班</span>
              </div>
            </div>
            <div class="count-list">
              <div v-for="item in generatePreviewCounts" :key="item.group.id" class="count-item">
                <span class="group-color" :style="{ background: item.group.color }" />
                <span class="count-name">{{ item.group.name }}</span>
                <span class="count-leader">组长 {{ item.group.leader || '未设置' }}</span>
                <strong>{{ item.count }} 个班次</strong>
              </div>
            </div>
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
        <el-button @click="generateVisible = false">取消</el-button>
        <el-button v-if="generateStep === 1" @click="generateStep = 0">上一步</el-button>
        <el-button
          v-if="generateStep === 0"
          type="primary"
          :disabled="!generateReady"
          @click="nextGenerateStep"
          >生成预览</el-button
        >
        <el-button v-else type="primary" @click="confirmGenerate">确认生成草稿</el-button>
      </template>
    </el-drawer>

    <el-dialog
      v-model="leaderVisible"
      title="设置班组长"
      width="420px"
      append-to-body
      class="leader-dialog"
    >
      <div v-if="leaderEditingGroup" class="leader-dialog-body">
        <p>为 {{ leaderEditingGroup.name }} 指定组长，组长会显示在排班表中。</p>
        <el-select v-model="leaderInput" placeholder="选择组长">
          <el-option
            v-for="member in leaderEditingGroup.members"
            :key="member"
            :label="member"
            :value="member"
          />
        </el-select>
      </div>
      <template #footer>
        <el-button @click="leaderVisible = false">取消</el-button>
        <el-button type="primary" @click="saveLeader">保存</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.schedule-page {
  display: flex;
  height: 100%;
  min-height: 0;
  flex-direction: column;
  gap: 10px;
}

.page-header {
  display: flex;
  flex: 0 0 auto;
  min-height: 36px;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.page-title {
  display: flex;
  align-items: center;
  gap: 10px;
}

.page-title h2 {
  margin: 0;
  color: var(--ink);
  font-size: 18px;
  font-weight: 600;
  line-height: 28px;
}

.header-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.summary-strip {
  display: flex;
  flex: 0 0 auto;
  min-height: 72px;
  align-items: center;
  gap: 24px;
  padding: 12px 18px;
  border: 1px solid var(--border-color);
  border-radius: var(--r-card);
  background: #fff;
  box-shadow: 0 1px 2px rgb(31 42 50 / 3.5%);
}

.month-block {
  display: flex;
  min-width: 170px;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  padding-right: 24px;
  border-right: 1px solid var(--line-2);
}

.month-label {
  color: var(--ink);
  font-size: 18px;
  font-weight: 650;
}

.month-block small,
.summary-item small {
  color: var(--text-secondary);
  font-size: 11px;
}

.summary-item {
  display: flex;
  min-width: 108px;
  flex-direction: column;
  gap: 4px;
}

.summary-item span {
  color: var(--ink-3);
  font-size: 12px;
}

.summary-item strong {
  color: var(--ink);
  font-size: 20px;
  font-weight: 650;
  line-height: 1;
}

.summary-item strong.danger {
  color: var(--danger);
}

.summary-item :deep(.el-progress) {
  width: 130px;
}

.view-switch {
  margin-left: auto;
}

.schedule-layout {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr) 330px;
  min-height: 0;
  gap: 12px;
}

.white-card {
  display: flex;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--border-color);
  border-radius: var(--r-card);
  background: #fff;
  box-shadow: 0 1px 2px rgb(31 42 50 / 3.5%);
}

.matrix-card {
  flex: 1;
}

.card-toolbar {
  display: flex;
  flex: 0 0 auto;
  min-height: 57px;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--border-color);
  background: var(--panel);
}

.card-toolbar strong {
  color: var(--ink-2);
  font-size: 14px;
}

.card-toolbar span {
  color: var(--text-secondary);
  font-size: 12px;
}

.card-toolbar > div:first-child {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.shift-legend {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 12px;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}

.legend-item i {
  display: block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--brand);
}

.matrix-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
}

.coverage-table {
  width: 100%;
  min-width: 760px;
  border-collapse: separate;
  border-spacing: 0;
  font-size: 13px;
}

.coverage-table thead th {
  position: sticky;
  top: 0;
  z-index: 2;
  padding: 10px 14px;
  border-bottom: 1px solid #d5dedb;
  background: var(--hover);
  color: var(--ink-3);
  font-size: 12px;
  font-weight: 600;
  text-align: left;
}

.date-head {
  width: 108px;
}

.shift-head {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.shift-head span {
  color: var(--ink-4);
  font-size: 11px;
  font-weight: 400;
}

.coverage-table tbody tr.is-selected td {
  background: #f3faf9;
}

.date-cell {
  width: 108px;
  padding: 9px 14px;
  border-bottom: 1px solid var(--line-2);
  color: var(--ink-2);
  vertical-align: middle;
}

.date-cell strong {
  display: block;
  font-size: 13px;
  font-weight: 600;
}

.date-cell span {
  color: var(--ink-4);
  font-size: 11px;
}

.coverage-cell {
  position: relative;
  min-width: 210px;
  padding: 9px 14px;
  border-bottom: 1px solid var(--line-2);
  cursor: pointer;
  vertical-align: middle;
}

.coverage-cell:hover {
  background: #f2f8f6;
}

.coverage-cell.is-issue {
  background: #fff8f6;
}

.coverage-cell.is-issue:hover {
  background: #fff1ed;
}

.group-chip {
  display: flex;
  align-items: center;
  gap: 8px;
}

.group-color {
  display: block;
  width: 7px;
  height: 28px;
  flex: 0 0 auto;
  border-radius: 4px;
}

.group-copy {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
}

.group-copy strong {
  color: var(--ink-2);
  font-size: 12px;
  font-weight: 600;
}

.group-copy small {
  overflow: hidden;
  color: var(--ink-4);
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.missing-chip {
  display: inline-flex;
  padding: 3px 8px;
  border: 1px dashed #ebd9a8;
  border-radius: var(--r-card);
  background: #faf3e0;
  color: var(--warning);
  font-size: 11px;
}

.cell-arrow {
  position: absolute;
  top: 50%;
  right: 10px;
  width: 12px;
  color: #b8c4c0;
  opacity: 0;
  transform: translateY(-50%);
}

.coverage-cell:hover .cell-arrow {
  opacity: 1;
}

.calendar-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 12px 16px 16px;
}

.calendar-weekdays,
.calendar-grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 6px;
}

.calendar-weekdays {
  margin-bottom: 6px;
  color: var(--ink-4);
  font-size: 11px;
  text-align: center;
}

.calendar-day {
  display: flex;
  min-height: 92px;
  flex-direction: column;
  gap: 4px;
  padding: 8px;
  border: 1px solid var(--line-2);
  border-radius: 7px;
  background: #fff;
  text-align: left;
  cursor: pointer;
}

.calendar-day:hover,
.calendar-day.is-selected {
  border-color: #75a89f;
  background: #f8fcfb;
}

.calendar-date {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

.calendar-date strong {
  color: var(--ink-2);
  font-size: 13px;
}

.calendar-date small {
  color: var(--ink-4);
  font-size: 10px;
}

.calendar-shift {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 4px;
  padding: 2px 4px;
  border-radius: 4px;
  color: var(--ink-3);
  font-size: 10px;
}

.calendar-shift.is-issue {
  background: #fff1ed;
  color: var(--danger);
}

.calendar-shift i {
  width: 5px;
  height: 5px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: var(--brand);
}

.calendar-shift span {
  flex: 0 0 auto;
}

.calendar-shift em {
  overflow: hidden;
  font-style: normal;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.card-footer {
  display: flex;
  flex: 0 0 auto;
  min-height: 48px;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  border-top: 1px solid var(--border-color);
  color: var(--text-secondary);
  font-size: 12px;
}

.issue-card {
  flex: 0 0 330px;
}

.issue-head {
  display: flex;
  flex: 0 0 auto;
  min-height: 57px;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  border-bottom: 1px solid var(--border-color);
  background: var(--panel);
}

.issue-head > div {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.issue-head strong {
  color: var(--ink-2);
  font-size: 14px;
}

.issue-head span {
  color: var(--text-secondary);
  font-size: 11px;
}

.issue-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 10px;
}

.issue-item {
  display: flex;
  width: 100%;
  align-items: flex-start;
  gap: 9px;
  padding: 10px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  text-align: left;
  cursor: pointer;
}

.issue-item:hover {
  background: var(--hover);
}

.issue-icon {
  display: grid;
  width: 24px;
  height: 24px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 50%;
}

.issue-item.blocker .issue-icon {
  background: #fcede9;
  color: var(--danger);
}

.issue-item.warning .issue-icon {
  background: #faf3e0;
  color: var(--warning);
}

.issue-copy {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 3px;
}

.issue-copy strong {
  color: var(--ink-2);
  font-size: 12px;
  font-weight: 600;
  line-height: 1.4;
}

.issue-copy small {
  color: var(--ink-4);
  font-size: 11px;
  line-height: 1.4;
}

.issue-action {
  flex: 0 0 auto;
  color: var(--brand);
  font-size: 11px;
}

.issue-empty {
  display: flex;
  min-height: 180px;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 5px;
  color: var(--ink-4);
}

.issue-empty :deep(.el-icon) {
  color: #35a861;
  font-size: 26px;
}

.issue-empty strong {
  color: var(--ink-2);
  font-size: 13px;
}

.issue-empty span {
  font-size: 11px;
}

.issue-footer {
  display: flex;
  flex: 0 0 auto;
  justify-content: space-between;
  padding: 10px 16px;
  border-top: 1px solid var(--border-color);
  color: var(--ink-4);
  font-size: 11px;
}

.assign-panel {
  padding: 2px;
}

.assign-summary {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-bottom: 16px;
}

.assign-summary > div {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  border-radius: 7px;
  background: var(--hover);
}

.assign-summary span,
.assign-summary small {
  color: var(--ink-4);
  font-size: 11px;
}

.assign-summary strong {
  color: var(--ink-2);
  font-size: 15px;
}

.group-option-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.group-option {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 10px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: #fff;
  text-align: left;
  cursor: pointer;
}

.group-option:hover {
  border-color: #aecdc7;
}

.group-option.is-selected {
  border-color: var(--brand);
  background: #eef7f9;
}

.group-option.has-other-shift {
  background: #fffaf0;
}

.group-option-copy {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 2px;
}

.group-option-copy strong {
  color: var(--ink-2);
  font-size: 13px;
}

.group-option-copy small {
  overflow: hidden;
  color: var(--ink-4);
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.group-option-copy em {
  color: var(--danger);
  font-size: 10px;
  font-style: normal;
}

.group-option :deep(.el-icon) {
  color: var(--brand);
}

.generate-panel {
  padding: 0 2px;
}

.generate-steps {
  margin-bottom: 18px;
}

.generate-block {
  margin-bottom: 18px;
  padding: 16px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: #fff;
}

.block-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.block-heading > div {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.block-heading strong {
  color: var(--ink-2);
  font-size: 14px;
}

.block-heading span {
  color: var(--ink-4);
  font-size: 11px;
}

.month-picker {
  width: 240px;
}

.group-select-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.group-select-card {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: #fff;
  cursor: pointer;
}

.group-select-card:hover {
  border-color: #aecdc7;
}

.group-select-card.is-selected {
  border-color: var(--brand);
  background: #eef7f9;
  box-shadow: inset 0 0 0 1px var(--brand);
}

.group-select-copy {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 4px;
}

.group-select-copy strong {
  color: var(--ink-2);
  font-size: 13px;
}

.group-select-copy small {
  color: var(--ink-4);
  font-size: 10px;
  line-height: 1.5;
}

.leader-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--brand);
  font-size: 11px;
  text-align: left;
  cursor: pointer;
}

.check-icon {
  color: var(--brand);
}

.rotation-grid {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 14px;
}

.rotation-selects {
  display: flex;
  gap: 8px;
}

.rotation-selects .el-select {
  width: 150px;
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
  grid-template-columns: repeat(4, minmax(0, 1fr));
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

.leader-dialog-body p {
  margin: 0 0 14px;
  color: #697782;
  font-size: 13px;
}

.leader-dialog-body .el-select {
  width: 100%;
}

@media (max-width: 1180px) {
  .summary-strip {
    flex-wrap: wrap;
    gap: 14px 20px;
  }

  .view-switch {
    margin-left: 0;
  }

  .schedule-layout {
    grid-template-columns: minmax(0, 1fr) 300px;
  }

  .group-select-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 900px) {
  .schedule-page {
    height: auto;
    min-height: 100%;
  }

  .schedule-layout {
    grid-template-columns: 1fr;
  }

  .issue-card {
    min-height: 300px;
  }

  .page-header {
    align-items: flex-start;
    flex-direction: column;
  }

  .group-select-grid {
    grid-template-columns: 1fr;
  }

  .preview-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 700px) {
  .summary-strip {
    align-items: flex-start;
    flex-direction: column;
  }

  .month-block {
    width: 100%;
    padding-right: 0;
    padding-bottom: 10px;
    border-right: 0;
    border-bottom: 1px solid var(--line-2);
  }

  .card-toolbar {
    align-items: flex-start;
    flex-direction: column;
  }

  .shift-legend {
    justify-content: flex-start;
  }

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
