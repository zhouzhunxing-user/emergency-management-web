<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CircleCheck,
  Download,
  MagicStick,
  Refresh,
  Setting,
  Warning,
} from '@element-plus/icons-vue'
import {
  generateDutySchedule,
  getDutyLeaderCandidates,
  getDutySchedule,
  getDutyScheduleMeta,
  publishDutySchedule,
  setDutyGroupLeader,
  updateDutyScheduleCell,
  withdrawDutySchedule,
} from '@/api/dutySchedule'
import { useAuthStore } from '@/stores/auth'
import { useRouter } from 'vue-router'
import type {
  DutyGroup,
  DutyLeaderCandidate,
  DutySchedule,
  DutyScheduleMeta,
  DutyScheduleIssue,
} from '@/types/dutySchedule'

type ViewMode = 'matrix' | 'calendar'
type GenerateDirection = 'FORWARD' | 'BACKWARD'
type ScheduleTemplateKey = 'TWO_TWO' | 'THREE_THREE' | 'FOUR_THREE' | 'FIXED' | 'CUSTOM'

interface ScheduleTemplateSpec {
  key: ScheduleTemplateKey
  label: string
  desc: string
  shifts: number
  groups: number
  days: number
}

interface ShiftDefinition {
  shiftId: number
  label: string
  time: string
}

interface ScheduleDay {
  index: number
  date: string
  monthDay: number
  weekday: string
  cells: Record<number, number[]>
  /** 当天未排入任何班次的启用班组，即轮休/备勤 */
  restGroups: DutyGroup[]
}

const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

const SCHEDULE_TEMPLATES: ScheduleTemplateSpec[] = [
  { key: 'TWO_TWO', label: '两班倒', desc: '2个班次 × 2个班组，每天轮换', shifts: 2, groups: 2, days: 1 },
  { key: 'THREE_THREE', label: '三班三倒', desc: '3个班次 × 3个班组，每天轮换', shifts: 3, groups: 3, days: 1 },
  { key: 'FOUR_THREE', label: '四班三倒', desc: '3个班次 × 4个班组，每班连值2天、轮休2天', shifts: 3, groups: 4, days: 2 },
  { key: 'FIXED', label: '固定班组', desc: '班组整月固定值守同一班次', shifts: 0, groups: 0, days: 0 },
]

const authStore = useAuthStore()
const router = useRouter()
const activeMonth = ref(currentMonth())
const viewMode = ref<ViewMode>('matrix')
const meta = ref<DutyScheduleMeta>({ shifts: [], groups: [] })
const schedule = ref<DutySchedule | null>(null)
const loading = ref(false)
const metaLoading = ref(false)
const checking = ref(false)
const publishing = ref(false)
const selectedDayIndex = ref<number>()

const assignVisible = ref(false)
const assignDayIndex = ref<number>()
const assignShiftId = ref<number>()
const assignGroupId = ref<number>()

const leaderVisible = ref(false)
const leaderGroupId = ref<number>()
const leaderUserId = ref<number>()
const leaderCandidates = ref<DutyLeaderCandidate[]>([])

const generateVisible = ref(false)
const generateStep = ref(0)
const generateSubmitting = ref(false)
const generateForm = reactive({
  scheduleMonth: activeMonth.value,
  groupIds: [] as number[],
  shiftIds: [] as number[],
  template: 'CUSTOM' as ScheduleTemplateKey,
  daysPerTurn: 1,
  direction: 'FORWARD' as GenerateDirection,
  startGroupId: undefined as number | undefined,
  startShiftId: undefined as number | undefined,
})
const groupOrder = ref<number[]>([])

const allShiftDefinitions = computed<ShiftDefinition[]>(() =>
  meta.value.shifts.map((shift) => ({
    shiftId: shift.shiftId,
    label: shift.shiftName,
    time: `${shift.startTime.slice(0, 5)} - ${shift.endTime.slice(0, 5)}`,
  })),
)
const displayShiftDefinitions = computed<ShiftDefinition[]>(() => {
  // 优先用排班自带快照：停用备勤后历史已发布排班仍按快照渲染，不丢列
  const snapshot = schedule.value?.shifts
  if (snapshot?.length) {
    return snapshot.map((shift) => ({
      shiftId: shift.shiftId,
      label: shift.shiftName,
      time: `${shift.startTime.slice(0, 5)} - ${shift.endTime.slice(0, 5)}`,
    }))
  }
  const ids = schedule.value?.shiftIds
  if (!ids?.length) return allShiftDefinitions.value
  return ids
    .map((id) => allShiftDefinitions.value.find((shift) => shift.shiftId === id))
    .filter((shift): shift is ShiftDefinition => Boolean(shift))
})
const groupMap = computed(() => new Map(meta.value.groups.map((group) => [group.groupId, group])))
const assignedGroupNames = computed(() => new Map(
  schedule.value?.cells.map((cell) => [cell.groupId, cell.groupName]),
))
const monthLabel = computed(() => formatMonth(activeMonth.value))
const scheduleDays = computed(() => buildScheduleDays(activeMonth.value))
const blockerIssues = computed(
  () => schedule.value?.issues.filter((issue) => issue.level === 'BLOCKER') || [],
)
const warningIssues = computed(
  () => schedule.value?.issues.filter((issue) => issue.level === 'WARNING') || [],
)
const allIssues = computed(() => [...blockerIssues.value, ...warningIssues.value])
const missingCount = computed(
  () => blockerIssues.value.filter((issue) => issue.code === 'MISSING_GROUP').length,
)
const conflictCount = computed(
  () => blockerIssues.value.filter((issue) => issue.code === 'GROUP_DUPLICATE' || issue.code === 'TIME_OVERLAP' || issue.code === 'APPROVED_LEAVE').length,
)
const coveragePercent = computed(() => schedule.value?.coveragePercent || 0)
const published = computed(() => schedule.value?.published || false)
const calendarOffset = computed(() => firstWeekdayOffset(activeMonth.value))
const activeAssignDay = computed(() =>
  assignDayIndex.value === undefined ? undefined : scheduleDays.value[assignDayIndex.value],
)
const activeAssignShift = computed(() =>
  displayShiftDefinitions.value.find((shift) => shift.shiftId === assignShiftId.value),
)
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
const generatePreviewDays = computed(() =>
  buildGeneratedDays(
    generateForm.scheduleMonth,
    selectedGenerateGroups.value.map((group) => group.groupId),
    selectedGenerateShifts.value,
    generateForm.daysPerTurn,
    generateForm.direction,
    generateForm.startGroupId || selectedGenerateGroups.value[0]?.groupId,
    generateForm.startShiftId || selectedGenerateShifts.value[0]?.shiftId,
  ),
)
const generatePreviewCounts = computed(() => countGroupAssignments(generatePreviewDays.value))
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
const generatePreviewRows = computed(() =>
  generatePreviewDays.value.slice(0, 8).map((day) => ({
    date: day.date,
    weekday: weekdays[new Date(`${day.date}T00:00:00`).getDay()],
    cells: selectedGenerateShifts.value.map((shift) => {
      const groupId = day.cells[shift.shiftId]?.[0]
      return (groupId && groupMap.value.get(groupId)?.groupName) || '-'
    }),
  })),
)
const generateReady = computed(
  () =>
    selectedGenerateShifts.value.length > 0 &&
    selectedGenerateGroups.value.length >= selectedGenerateShifts.value.length &&
    leaderMissing.value.length === 0 &&
    Boolean(generateForm.startGroupId) &&
    Boolean(generateForm.startShiftId),
)
const leaderEditingGroup = computed(() =>
  leaderGroupId.value ? groupMap.value.get(leaderGroupId.value) : undefined,
)

onMounted(async () => {
  await Promise.all([loadMeta(), loadSchedule()])
})

watch(
  () => authStore.scopeVersion,
  () => {
    assignVisible.value = false
    leaderVisible.value = false
    generateVisible.value = false
    void Promise.all([loadMeta(), loadSchedule()])
  },
)

async function loadMeta() {
  metaLoading.value = true
  try {
    meta.value = await getDutyScheduleMeta()
  } catch {
    meta.value = { shifts: [], groups: [] }
  } finally {
    metaLoading.value = false
  }
}

async function loadSchedule() {
  loading.value = true
  selectedDayIndex.value = undefined
  try {
    schedule.value = await getDutySchedule(activeMonth.value)
  } catch {
    schedule.value = null
  } finally {
    loading.value = false
  }
  void checkNextMonth()
}

const nextMonthNotice = ref(false)

async function checkNextMonth() {
  nextMonthNotice.value = false
  if (activeMonth.value !== currentMonth() || !schedule.value?.published) {
    return
  }
  try {
    const next = await getDutySchedule(nextMonth())
    nextMonthNotice.value = !next?.published
  } catch {
    nextMonthNotice.value = false
  }
}

function switchToNextMonth() {
  activeMonth.value = nextMonth()
  void loadSchedule()
}

function buildScheduleDays(month: string): ScheduleDay[] {
  const [year, monthNumber] = month.split('-').map(Number)
  const totalDays = new Date(year, monthNumber, 0).getDate()
  const cellMap = new Map<string, number[]>()
  schedule.value?.cells.forEach((cell) => {
    cellMap.set(`${cell.dutyDate}:${cell.shiftId}`, [cell.groupId])
  })
  return Array.from({ length: totalDays }, (_, index) => {
    const date = new Date(year, monthNumber - 1, index + 1)
    const dateText = `${month}-${String(index + 1).padStart(2, '0')}`
    const cells: Record<number, number[]> = {}
    displayShiftDefinitions.value.forEach((shift) => {
      cells[shift.shiftId] = cellMap.get(`${dateText}:${shift.shiftId}`) || []
    })
    const assignedGroups = new Set(Object.values(cells).flat())
    const restGroups = meta.value.groups.filter(
      (group) => group.status !== 0 && !assignedGroups.has(group.groupId),
    )
    return {
      index,
      date: dateText,
      monthDay: index + 1,
      weekday: weekdays[date.getDay()],
      cells,
      restGroups,
    }
  })
}

function buildGeneratedDays(
  month: string,
  order: number[],
  shifts: ShiftDefinition[],
  daysPerTurn: number,
  direction: GenerateDirection,
  startGroupId?: number,
  startShiftId?: number,
): Array<{ index: number; date: string; cells: Record<number, number[]> }> {
  if (!order.length || !shifts.length) return []
  const [year, monthNumber] = month.split('-').map(Number)
  const totalDays = new Date(year, monthNumber, 0).getDate()
  const startGroupIndex = Math.max(0, order.indexOf(startGroupId || order[0]))
  const startShiftIndex = Math.max(
    0,
    shifts.findIndex((shift) => shift.shiftId === startShiftId),
  )
  const directionStep = direction === 'BACKWARD' ? 1 : -1
  return Array.from({ length: totalDays }, (_, index) => {
    const turn = daysPerTurn === 0 ? 0 : Math.floor(index / daysPerTurn)
    const cells: Record<number, number[]> = {}
    shifts.forEach((shift, shiftIndex) => {
      const groupIndex =
        (((startGroupIndex + shiftIndex - startShiftIndex + directionStep * turn) % order.length) +
          order.length) %
        order.length
      cells[shift.shiftId] = [order[groupIndex]]
    })
    return {
      index,
      date: `${month}-${String(index + 1).padStart(2, '0')}`,
      cells,
    }
  })
}

function countGroupAssignments(days: Array<{ cells: Record<number, number[]> }>) {
  const counts = new Map<number, number>()
  days.forEach((day) => {
    Object.values(day.cells).forEach((groupIds) => {
      groupIds.forEach((groupId) => {
        counts.set(groupId, (counts.get(groupId) || 0) + 1)
      })
    })
  })
  return meta.value.groups.map((group) => {
    const count = counts.get(group.groupId) || 0
    return { group, count, restDays: days.length ? days.length - count : 0 }
  })
}

function formatMonth(month: string) {
  const [year, monthNumber] = month.split('-')
  return `${year}年${Number(monthNumber)}月`
}

function currentMonth() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

function nextMonth() {
  const now = new Date()
  // 显式以次月 1 号构造，避免 1 月 31 日等月末调用 setMonth 跳月
  const date = new Date(now.getFullYear(), now.getMonth() + 1, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function firstWeekdayOffset(month: string) {
  const [year, monthNumber] = month.split('-').map(Number)
  const first = new Date(year, monthNumber - 1, 1)
  return (first.getDay() + 6) % 7
}

function isCellIssue(day: ScheduleDay, shiftId: number) {
  return blockerIssues.value.some(
    (issue) => (issue.dutyDate === day.date && issue.shiftId === shiftId)
      || (issue.relatedDutyDate === day.date && issue.relatedShiftId === shiftId),
  )
}

function groupInOtherShift(day: ScheduleDay, groupId: number, currentShiftId: number) {
  return Object.entries(day.cells).some(
    ([shiftId, groupIds]) => Number(shiftId) !== currentShiftId && groupIds.includes(groupId),
  )
}

function groupInOtherActiveShift(groupId: number) {
  return activeAssignDay.value && assignShiftId.value !== undefined
    ? groupInOtherShift(activeAssignDay.value, groupId, assignShiftId.value)
    : false
}

function groupActiveShiftLabel(groupId: number) {
  return activeAssignDay.value ? groupShiftLabel(activeAssignDay.value, groupId) : ''
}

function openAssign(day: ScheduleDay, shiftId: number) {
  if (!schedule.value) return
  if (published.value) {
    ElMessage.info('已发布排班为只读，请先撤回草稿再调整')
    return
  }
  if (authStore.readOnly || !authStore.hasPermission('emg:duty:schedule:edit')) {
    ElMessage.info('当前角色只能查看排班，不能调整')
    return
  }
  selectedDayIndex.value = day.index
  assignDayIndex.value = day.index
  assignShiftId.value = shiftId
  assignGroupId.value = day.cells[shiftId]?.[0]
  assignVisible.value = true
}

async function saveAssign() {
  if (!schedule.value || !activeAssignDay.value || !assignShiftId.value || !assignGroupId.value) {
    ElMessage.warning('请选择一个班组')
    return
  }
  try {
    schedule.value = await updateDutyScheduleCell({
      scheduleId: schedule.value.scheduleId,
      dutyDate: activeAssignDay.value.date,
      shiftId: assignShiftId.value,
      groupId: assignGroupId.value,
    })
    assignVisible.value = false
    ElMessage.success('班组调整已保存')
  } catch {
    return
  }
}

function canOpenIssue(issue: DutyScheduleIssue) {
  // 已发布排班只读，预警只提示不提供调整入口
  if (published.value) return false
  if (issue.code === 'INVALID_SHIFT') return authStore.hasPermission('emg:config:view')
  return !!issue.dutyDate && issue.shiftId !== null && !authStore.readOnly
    && authStore.hasPermission('emg:duty:schedule:edit')
}

function jumpToIssue(issue: DutyScheduleIssue) {
  if (!canOpenIssue(issue)) return
  if (issue.code === 'INVALID_SHIFT') {
    void router.push('/config')
    return
  }
  const dayIndex = scheduleDays.value.findIndex((day) => day.date === issue.dutyDate)
  if (dayIndex < 0) return
  viewMode.value = 'matrix'
  selectedDayIndex.value = dayIndex
  void nextTick(() => {
    globalThis.document.getElementById(`schedule-day-${dayIndex}`)?.scrollIntoView({
      block: 'center',
      behavior: 'smooth',
    })
    if (issue.shiftId) openAssign(scheduleDays.value[dayIndex], issue.shiftId)
  })
}

async function refreshChecks() {
  if (checking.value) return
  checking.value = true
  try {
    await Promise.all([loadMeta(), loadSchedule()])
  } finally {
    checking.value = false
  }
}

async function publishSchedule() {
  if (!schedule.value || publishing.value) return
  publishing.value = true
  try {
    if (published.value) {
      await withdrawDutySchedule(schedule.value.scheduleId)
      ElMessage.success('已撤回为草稿')
    } else {
      await publishDutySchedule(schedule.value.scheduleId)
      ElMessage.success('排班已发布')
    }
    await loadSchedule()
  } catch {
    // 发布可能因更新的请假或配置被后端拒绝，刷新后可立即定位新问题。
    await refreshChecks()
  } finally {
    publishing.value = false
  }
}

function openGenerate() {
  generateStep.value = 0
  generateForm.scheduleMonth = activeMonth.value
  generateForm.groupIds = meta.value.groups.map((group) => group.groupId)
  generateForm.shiftIds = meta.value.shifts.map((shift) => shift.shiftId)
  generateForm.template = 'CUSTOM'
  generateForm.daysPerTurn = 1
  generateForm.direction = 'FORWARD'
  generateForm.startGroupId = meta.value.groups[0]?.groupId
  generateForm.startShiftId = meta.value.shifts[0]?.shiftId
  groupOrder.value = meta.value.groups.map((group) => group.groupId)
  generateVisible.value = true
}

function applyGenerateTemplate(key: ScheduleTemplateKey) {
  generateForm.template = key
  if (key === 'CUSTOM') return
  const spec = SCHEDULE_TEMPLATES.find((item) => item.key === key)
  if (!spec) return
  const shiftIds = allShiftDefinitions.value.map((shift) => shift.shiftId)
  generateForm.daysPerTurn = spec.days
  generateForm.direction = 'FORWARD'
  if (spec.key === 'FIXED') {
    generateForm.shiftIds = shiftIds
    generateForm.groupIds = meta.value.groups.map((group) => group.groupId)
  } else {
    generateForm.shiftIds = shiftIds.slice(0, spec.shifts)
    generateForm.groupIds = meta.value.groups
      .slice()
      .sort((a, b) => a.groupId - b.groupId)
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
    generateForm.shiftIds.push(shiftId)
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

async function openLeader(group: DutyGroup) {
  leaderGroupId.value = group.groupId
  leaderUserId.value = group.leaderId || undefined
  leaderVisible.value = true
  try {
    leaderCandidates.value = await getDutyLeaderCandidates(group.groupId)
  } catch {
    leaderCandidates.value = []
  }
}

async function saveLeader() {
  if (!leaderGroupId.value || !leaderUserId.value) {
    ElMessage.warning('请选择组长')
    return
  }
  try {
    await setDutyGroupLeader(leaderGroupId.value, leaderUserId.value)
    leaderVisible.value = false
    ElMessage.success('组长设置已更新')
    await loadMeta()
  } catch {
    return
  }
}

function nextGenerateStep() {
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
  generateStep.value = 1
}

async function confirmGenerate() {
  if (!generateForm.startGroupId || !generateForm.startShiftId) {
    ElMessage.warning('请选择起始班组和起始班次')
    return
  }
  generateSubmitting.value = true
  try {
    schedule.value = await generateDutySchedule({
      scheduleMonth: generateForm.scheduleMonth,
      groupIds: selectedGenerateGroups.value.map((group) => group.groupId),
      shiftIds: selectedGenerateShifts.value.map((shift) => shift.shiftId),
      daysPerTurn: generateForm.daysPerTurn,
      direction: generateForm.direction,
      startGroupId: generateForm.startGroupId,
      startShiftId: generateForm.startShiftId,
    })
    activeMonth.value = generateForm.scheduleMonth
    generateVisible.value = false
    ElMessage.success('已生成月度排班草稿，可继续微调')
  } catch {
    return
  } finally {
    generateSubmitting.value = false
  }
}

function exportSchedule() {
  if (!schedule.value) {
    ElMessage.warning('暂无可导出的排班')
    return
  }
  const header = ['日期', '星期', '班次', '班段时间', '班组', '组长', '组员数']
  const lines: string[][] = []
  for (const day of scheduleDays.value) {
    for (const shift of displayShiftDefinitions.value) {
      const groupIds = day.cells[shift.shiftId] || []
      if (!groupIds.length) {
        lines.push([day.date, day.weekday, shift.label, shift.time, '未安排', '—', '0'])
        continue
      }
      for (const groupId of groupIds) {
        lines.push([
          day.date,
          day.weekday,
          shift.label,
          shift.time,
          groupName(groupId),
          groupLeader(groupId),
          String(groupMemberCount(groupId)),
        ])
      }
    }
  }
  const csv = [header, ...lines]
    .map((line) => line.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
    .join('\r\n')
  const url = globalThis.URL.createObjectURL(
    new globalThis.Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }),
  )
  const link = globalThis.document.createElement('a')
  link.href = url
  link.download = `值班排班-${activeMonth.value}.csv`
  link.click()
  globalThis.setTimeout(() => globalThis.URL.revokeObjectURL(url), 1000)
}

function shiftLabel(shiftId: number | null) {  return allShiftDefinitions.value.find((shift) => shift.shiftId === shiftId)?.label || '班次'
}

function groupShiftLabel(day: ScheduleDay, groupId: number) {
  return Object.entries(day.cells)
    .filter(([, groupIds]) => groupIds.includes(groupId))
    .map(([shiftId]) => shiftLabel(Number(shiftId)))
    .join(' / ')
}

function groupName(groupId: number) {
  return groupMap.value.get(groupId)?.groupName || assignedGroupNames.value.get(groupId) || '未知班组'
}

function groupLeader(groupId: number) {
  return groupMap.value.get(groupId)?.leaderName || '未设置'
}

function groupMemberCount(groupId: number) {
  return groupMap.value.get(groupId)?.memberNames.length || 0
}
</script>

<template>
  <section class="schedule-page">
    <div class="page-header">
      <div class="page-title">
        <h2>值班安排</h2>
        <el-tag type="info" effect="plain" size="small">{{ monthLabel }}</el-tag>
      </div>
      <div class="header-actions">
        <el-button
          v-if="!authStore.readOnly"
          v-permission="'emg:duty:schedule:generate'"
          type="primary"
          :icon="MagicStick"
          @click="openGenerate"
          >生成排班</el-button
        >
        <el-button
          v-if="schedule && !authStore.readOnly"
          v-permission="published ? 'emg:duty:schedule:withdraw' : 'emg:duty:schedule:publish'"
          :type="published ? 'info' : 'success'"
          :icon="published ? Refresh : CircleCheck"
          :disabled="checking || loading || (!published && blockerIssues.length > 0)"
          :loading="publishing"
          @click="publishSchedule"
        >
          {{ published ? '撤回草稿' : '发布排班' }}
        </el-button>
        <el-button
          v-if="schedule"
          v-permission="'emg:duty:schedule:export'"
          :icon="Download"
          @click="exportSchedule"
          >导出排班</el-button
        >
      </div>
    </div>

    <div v-if="nextMonthNotice" class="next-month-tip">
      <span>当前月排班已发布，下月排班尚未生成。</span>
      <el-button link type="primary" @click="switchToNextMonth">切换到下月</el-button>
    </div>

    <div v-if="!metaLoading && (!meta.shifts.length || !meta.groups.length)" class="setup-alert">
      <el-alert
        type="warning"
        :closable="false"
        show-icon
        title="值班安排尚未准备好：请先在业务配置中维护班次，并确保当前机构已建立班组。"
      />
    </div>

    <div class="summary-strip">
      <div class="month-block">
        <el-date-picker
          v-model="activeMonth"
          type="month"
          format="YYYY年MM月"
          value-format="YYYY-MM"
          :clearable="false"
          :disabled="publishing || checking"
          class="summary-month-picker"
          @change="loadSchedule"
        />
        <el-tag :type="published ? 'success' : 'info'" effect="plain">
          {{ schedule ? (published ? '已发布' : '编制中') : '未生成' }}
        </el-tag>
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
        <span>未排班次</span>
        <strong :class="{ danger: missingCount > 0 }">{{ missingCount }}</strong>
        <small>发布前必须补齐</small>
      </div>
      <div class="summary-item">
        <span>人员冲突</span>
        <strong :class="{ danger: conflictCount > 0 }">{{ conflictCount }}</strong>
        <small>重复、时间重叠、请假</small>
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
            <span v-for="shift in displayShiftDefinitions" :key="shift.shiftId" class="legend-item">
              <i />
              {{ shift.label }} {{ shift.time }}
            </span>
          </div>
        </div>

        <div v-loading="loading" class="matrix-content">
          <div v-if="!schedule" class="empty-schedule">
            <el-empty description="当前月份尚未生成排班">
              <el-button
                v-permission="'emg:duty:schedule:generate'"
                type="primary"
                :icon="MagicStick"
                @click="openGenerate"
                >生成排班</el-button
              >
            </el-empty>
          </div>

          <div v-else-if="viewMode === 'matrix'" class="matrix-body">
            <table class="coverage-table">
              <thead>
                <tr>
                  <th class="date-head">日期</th>
                  <th v-for="shift in displayShiftDefinitions" :key="shift.shiftId">
                    <div class="shift-head">
                      <strong>{{ shift.label }}</strong>
                      <span>{{ shift.time }} · 1 个班组</span>
                    </div>
                  </th>
                  <th class="rest-head">
                    <div class="shift-head">
                      <strong>轮休 / 备勤</strong>
                      <span>当日未排班组</span>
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
                    <strong>{{ day.date.slice(5) }}</strong>
                    <span>{{ day.weekday }}</span>
                  </td>
                  <td
                    v-for="shift in displayShiftDefinitions"
                    :key="shift.shiftId"
                    class="coverage-cell"
                    :class="{
                      'is-issue': isCellIssue(day, shift.shiftId),
                      'is-selected': selectedDayIndex === day.index,
                    }"
                    @click="openAssign(day, shift.shiftId)"
                  >
                    <span
                      v-for="groupId in day.cells[shift.shiftId] || []"
                      :key="groupId"
                      class="group-chip"
                    >
                      <span class="group-color" />
                      <span class="group-copy">
                        <strong>{{ groupName(groupId) }}</strong>
                        <small
                          >组长 {{ groupLeader(groupId) }} ·
                          {{ groupMemberCount(groupId) }} 人</small
                        >
                      </span>
                    </span>
                    <span v-if="!(day.cells[shift.shiftId] || []).length" class="missing-chip">
                      未安排班组
                    </span>
                    <ArrowRight class="cell-arrow" />
                  </td>
                  <td class="rest-cell">
                    <span v-if="day.restGroups.length" class="rest-chip">
                      轮休：{{ day.restGroups.map((group) => group.groupName).join('、') }}
                    </span>
                    <span v-else class="rest-chip is-empty">全部班组在岗</span>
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
                  v-for="shift in displayShiftDefinitions"
                  :key="shift.shiftId"
                  class="calendar-shift"
                  :class="{ 'is-issue': isCellIssue(day, shift.shiftId) }"
                  @click.stop="openAssign(day, shift.shiftId)"
                >
                  <i />
                  <span>{{ shift.label }}</span>
                  <em>
                    {{ (day.cells[shift.shiftId] || []).map(groupName).join('、') || '未安排' }}
                  </em>
                </span>
                <span v-if="day.restGroups.length" class="calendar-rest">
                  轮休：{{ day.restGroups.map((group) => group.groupName).join('、') }}
                </span>
              </button>
            </div>
          </div>
        </div>

        <div class="card-footer">
          <span>
            应排 {{ schedule?.requiredSlots || 0 }} 个岗位，已排
            {{ schedule?.assignedSlots || 0 }} 个
          </span>
          <span>班次来自业务配置；班组和组长来自当前机构</span>
        </div>
      </div>

      <aside class="white-card issue-card">
        <div class="issue-head">
          <div>
            <strong>发布前检查</strong>
            <span>覆盖班次、班组、人员和已批准请假</span>
          </div>
          <el-tag v-if="schedule" :type="blockerIssues.length ? 'danger' : 'success'" effect="plain">
            {{ published ? '已发布' : blockerIssues.length ? `${blockerIssues.length} 个阻塞` : '可发布' }}
          </el-tag>
        </div>
        <div class="issue-body">
          <div v-if="!schedule" class="issue-empty">
            <el-icon><Warning /></el-icon>
            <strong>尚未生成排班</strong>
            <span>先选择月份和班组生成草稿</span>
          </div>
          <div v-else-if="published && warningIssues.length === 0" class="issue-empty">
            <el-icon><CircleCheck /></el-icon>
            <strong>排班已发布</strong>
            <span>校验适用于草稿；已发布记录不会自动撤回</span>
          </div>
          <div v-else-if="allIssues.length === 0" class="issue-empty">
            <el-icon><CircleCheck /></el-icon>
            <strong>检查通过</strong>
            <span>可以发布本月排班</span>
          </div>
          <component
            :is="canOpenIssue(issue) ? 'button' : 'div'"
            v-for="issue in allIssues"
            :key="`${issue.code}-${issue.dutyDate}-${issue.shiftId}-${issue.relatedDutyDate}-${issue.relatedShiftId}-${issue.title}-${issue.detail}`"
            type="button"
            class="issue-item"
            :class="issue.level === 'BLOCKER' ? 'blocker' : 'warning'"
            @click="jumpToIssue(issue)"
          >
            <span class="issue-icon"
              ><el-icon><Warning /></el-icon
            ></span>
            <span class="issue-copy">
              <strong>{{ issue.title }}</strong>
              <small>{{ issue.detail }}</small>
            </span>
            <span v-if="canOpenIssue(issue)" class="issue-action">
              {{ issue.code === 'INVALID_SHIFT' ? '去配置' : '调整' }}
            </span>
          </component>
        </div>
        <div class="issue-footer">
          <span>{{
            published
              ? warningIssues.length
                ? '已发布：请假预警仅提示，按剩余人员值守'
                : '已发布排班为只读'
              : '发布时服务端再次检查'
          }}</span>
          <el-button
            v-if="schedule && !published"
            link
            type="primary"
            :icon="Refresh"
            :loading="checking"
            :disabled="publishing || loading"
            @click="refreshChecks"
          >
            重新检查
          </el-button>
        </div>
      </aside>
    </div>

    <el-drawer
      v-model="assignVisible"
      :title="`调整班组 - ${activeAssignDay?.date || ''} ${activeAssignShift?.label || ''}`"
      size="520px"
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
            <strong>1 个</strong>
            <small>每个班组包含组长和组员</small>
          </div>
        </div>
        <div class="group-option-list">
          <button
            v-for="group in meta.groups"
            :key="group.groupId"
            type="button"
            class="group-option"
            :class="{
              'is-selected': assignGroupId === group.groupId,
              'has-other-shift': groupInOtherActiveShift(group.groupId),
            }"
            @click="assignGroupId = group.groupId"
          >
            <span class="group-color" />
            <span class="group-option-copy">
              <strong>{{ group.groupName }}</strong>
              <small>
                组长 {{ group.leaderName || '未设置' }} ·
                {{ group.memberNames.join('、') || '暂无组员' }}
              </small>
              <em v-if="groupInOtherActiveShift(group.groupId)">
                当天已排 {{ groupActiveShiftLabel(group.groupId) }}，选择后交换班次
              </em>
            </span>
            <el-icon v-if="assignGroupId === group.groupId"><CircleCheck /></el-icon>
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
      size="760px"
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
                <el-icon v-if="generateForm.shiftIds.includes(shift.shiftId)">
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
                  <small>
                    {{ group.memberNames.length }} 人 ·
                    {{ group.memberNames.join('、') || '暂无组员' }}
                  </small>
                  <button
                    v-permission="'emg:duty:schedule:leader'"
                    type="button"
                    class="leader-link"
                    @click.stop="openLeader(group)"
                  >
                    <el-icon><Setting /></el-icon>
                    组长 {{ group.leaderName || '未设置' }}
                  </button>
                </div>
                <el-icon v-if="generateForm.groupIds.includes(group.groupId)" class="check-icon">
                  <CircleCheck />
                </el-icon>
              </div>
            </div>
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
                @click="generateForm.template = 'CUSTOM'"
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
                  <el-radio-button value="FORWARD">正轮（早→中→夜→休）</el-radio-button>
                  <el-radio-button value="BACKWARD">逆轮（早→休→夜→中）</el-radio-button>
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
              </div>
            </div>
            <p v-if="generateRestHint" class="rest-hint">{{ generateRestHint }}</p>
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
                    :disabled="index === 0"
                    @click="moveGroup(group.groupId, -1)"
                  />
                  <el-button
                    text
                    size="small"
                    :icon="ArrowDown"
                    :disabled="index === selectedGenerateGroups.length - 1"
                    @click="moveGroup(group.groupId, 1)"
                  />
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
              <strong>{{ selectedGenerateShifts.length }} 个</strong>
            </div>
            <div class="preview-stat">
              <span>参与班组</span>
              <strong>{{ selectedGenerateGroups.length }} 个</strong>
            </div>
            <div class="preview-stat">
              <span>生成岗位</span>
              <strong>{{ generatePreviewDays.length * selectedGenerateShifts.length }} 个</strong>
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
                <strong>首周排班预览</strong>
                <span>按当前参数计算前 8 天，未排到的班组即为轮休</span>
              </div>
            </div>
            <table class="preview-matrix">
              <thead>
                <tr>
                  <th>日期</th>
                  <th v-for="shift in selectedGenerateShifts" :key="shift.shiftId">
                    {{ shift.label }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in generatePreviewRows" :key="row.date">
                  <td>{{ row.date.slice(5) }} {{ row.weekday }}</td>
                  <td v-for="(name, index) in row.cells" :key="index">{{ name }}</td>
                </tr>
              </tbody>
            </table>
          </section>
          <section class="generate-block">
            <div class="block-heading">
              <div>
                <strong>班组值班量预览</strong>
                <span>按当前轮转顺序计算，生成后仍可手工换班</span>
              </div>
            </div>
            <div class="count-list">
              <div
                v-for="item in generatePreviewCounts"
                :key="item.group.groupId"
                class="count-item"
              >
                <span class="group-color" />
                <span class="count-name">{{ item.group.groupName }}</span>
                <span class="count-leader">组长 {{ item.group.leaderName || '未设置' }}</span>
                <strong>{{ item.count }} 班 · {{ item.restDays }} 休</strong>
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
        <el-button v-else type="primary" :loading="generateSubmitting" @click="confirmGenerate"
          >确认生成草稿</el-button
        >
      </template>
    </el-drawer>

    <el-dialog v-model="leaderVisible" title="设置班组长" width="420px" append-to-body>
      <div class="leader-dialog-body">
        <p v-if="leaderEditingGroup">
          为 {{ leaderEditingGroup.groupName }} 指定组长，组长会显示在排班表中。
        </p>
        <el-select v-model="leaderUserId" placeholder="选择组长" class="full-width">
          <el-option
            v-for="candidate in leaderCandidates"
            :key="candidate.userId"
            :label="candidate.nickName"
            :value="candidate.userId"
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

.next-month-tip {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 14px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  color: var(--ink-3);
  font-size: 12.5px;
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

.setup-alert {
  flex: 0 0 auto;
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

.summary-month-picker {
  width: 150px;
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

.summary-item small {
  color: var(--text-secondary);
  font-size: 11px;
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

.matrix-content {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.empty-schedule {
  display: grid;
  height: 100%;
  place-items: center;
}

.matrix-body {
  height: 100%;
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

.rest-cell {
  min-width: 150px;
  padding: 9px 14px;
  border-bottom: 1px solid var(--line-2);
  background: #fbfcfb;
  color: var(--ink-3);
  font-size: 12px;
  vertical-align: middle;
}

.rest-chip {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  background: #eef3f0;
  color: var(--ink-2);
  font-size: 11px;
}

.rest-chip.is-empty {
  background: transparent;
  color: var(--ink-3);
}

.calendar-rest {
  margin-top: 2px;
  color: var(--ink-3);
  font-size: 10px;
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
  background: var(--brand);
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
  height: 100%;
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

.shift-select-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.shift-select-card {
  display: flex;
  min-width: 150px;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: #fff;
  text-align: left;
  cursor: pointer;
}

.shift-select-card span {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.shift-select-card strong {
  color: var(--ink-2);
  font-size: 13px;
}

.shift-select-card small {
  color: var(--ink-4);
  font-size: 10px;
}

.shift-select-card.is-selected {
  border-color: var(--brand);
  background: #eef7f9;
}

.shift-select-card :deep(.el-icon) {
  color: var(--brand);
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

.template-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 8px;
  margin-bottom: 12px;
}

.template-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px;
  border: 1px solid var(--border-color);
  border-radius: var(--r-card);
  background: #fff;
  cursor: pointer;
  text-align: left;
  transition:
    border-color 0.15s ease,
    background 0.15s ease;
}

.template-card strong {
  color: var(--ink);
  font-size: 13px;
}

.template-card small {
  color: var(--text-secondary);
  font-size: 11px;
  line-height: 1.5;
}

.template-card:hover {
  border-color: var(--brand);
}

.template-card.is-selected {
  border-color: var(--brand);
  background: #eef6f9;
}

.template-alert {
  margin-bottom: 12px;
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

.preview-matrix {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.preview-matrix th,
.preview-matrix td {
  padding: 6px 10px;
  border: 1px solid #e6ecf2;
  text-align: left;
  white-space: nowrap;
}

.preview-matrix thead th {
  background: #f5f8fa;
  color: #51617a;
  font-weight: 600;
}

.preview-matrix tbody td:first-child {
  color: var(--text-secondary);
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

.leader-dialog-body p {
  margin: 0 0 14px;
  color: #697782;
  font-size: 13px;
}

.full-width {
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

  .preview-summary {
    grid-template-columns: repeat(3, minmax(0, 1fr));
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
