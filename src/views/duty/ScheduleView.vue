<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CircleCheck,
  Delete,
  Download,
  Lock,
  MagicStick,
  Refresh,
  Setting,
  Warning,
} from '@element-plus/icons-vue'
import {
  adjustDutySchedule,
  deleteDutySchedule,
  generateDutySchedule,
  getDutyLeaderCandidates,
  getDutySchedule,
  getDutyScheduleGenerateSuggest,
  getDutyScheduleLedger,
  getDutyScheduleLogs,
  getDutyScheduleMeta,
  getMyDutySchedule,
  previewDutySchedule,
  publishDutySchedule,
  setDutyGroupLeader,
  updateDutyScheduleCell,
  withdrawDutySchedule,
} from '@/api/dutySchedule'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime } from '@/utils/format'
import { useRoute, useRouter } from 'vue-router'
import type {
  DutyGroup,
  DutyLeaderCandidate,
  DutyMySchedule,
  DutySchedule,
  DutyScheduleAdjustData,
  DutyScheduleCell,
  DutyScheduleLedger,
  DutyScheduleLog,
  DutyScheduleMeta,
  DutyScheduleIssue,
  DutySchedulePreview,
  DutyScheduleSuggest,
  DutySpecialDate,
} from '@/types/dutySchedule'
import { downloadBlob } from '@/utils/download'

type ViewMode = 'matrix' | 'calendar'
type ScheduleTab = 'month' | 'ledger' | 'my'
type GenerateDirection = 'FORWARD' | 'BACKWARD'
type ScheduleTemplateKey =
  | 'FOUR_THREE'
  | 'THREE_TWO'
  | 'FOUR_TWO'
  | 'THREE_THREE'
  | 'FIXED'
  | 'CUSTOM'

interface ScheduleTemplateSpec {
  key: ScheduleTemplateKey
  label: string
  desc: string
  shifts: number
  groups: number
  days: number
  direction: GenerateDirection
  hint?: string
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
  /** 当天特殊日期配置 */
  specialDate?: DutySpecialDate
  /** 是否已过去（历史锁定） */
  isPast: boolean
}

const weekdays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']

const SCHEDULE_TEMPLATES: ScheduleTemplateSpec[] = [
  {
    key: 'FOUR_THREE',
    label: '四班三倒（推荐）',
    desc: '3个班次 × 4个班组，每班连值2天、每轮休2天',
    shifts: 3,
    groups: 4,
    days: 2,
    direction: 'FORWARD',
  },
  {
    key: 'THREE_TWO',
    label: '三班两倒',
    desc: '2个班次 × 3个班组，白→夜→休，每天轮换',
    shifts: 2,
    groups: 3,
    days: 1,
    direction: 'FORWARD',
  },
  {
    key: 'FOUR_TWO',
    label: '四班两倒',
    desc: '2个班次 × 4个班组，白→夜→休→休，每天轮换',
    shifts: 2,
    groups: 4,
    days: 1,
    direction: 'FORWARD',
  },
  {
    key: 'THREE_THREE',
    label: '三班三倒',
    desc: '3个班次 × 3个班组，每7天逆轮换班',
    shifts: 3,
    groups: 3,
    days: 7,
    direction: 'BACKWARD',
    hint: '无轮休组，换班日存在 8 小时短休，建议配置 4 个班组采用四班三倒',
  },
  {
    key: 'FIXED',
    label: '固定班组',
    desc: '班组整月固定值守同一班次',
    shifts: 0,
    groups: 0,
    days: 0,
    direction: 'FORWARD',
  },
]

const authStore = useAuthStore()
const route = useRoute()
const router = useRouter()
const activeMonth = ref(currentMonth())
const activeTab = ref<ScheduleTab>('month')
const viewMode = ref<ViewMode>('matrix')
const todayText = ref(beijingNow().date)
const isHistoryMonth = computed(() => activeMonth.value < currentMonth())
const isFutureMonth = computed(() => activeMonth.value > currentMonth())
// F-01：普通值班员没有排班列表权限，只能看「我的值班」，不能请求任何管理接口
const canManageList = computed(() => authStore.hasPermission('emg:duty:schedule:list'))
const versionLabel = computed(() => schedule.value?.version ? `v${schedule.value.version}` : '')

const adjustVisible = ref(false)
const adjustSubmitting = ref(false)
const adjustDay = ref<ScheduleDay>()
const adjustShift = ref<ShiftDefinition>()
const adjustForm = reactive<DutyScheduleAdjustData>({
  dutyDate: '',
  shiftId: 0,
  groupId: 0,
  reason: '',
})

const logsVisible = ref(false)
const logsLoading = ref(false)
const logs = ref<DutyScheduleLog[]>([])

const ledgerLoading = ref(false)
const ledger = ref<DutyScheduleLedger | null>(null)
const ledgerYear = ref(String(new Date().getFullYear()))
const ledgerStatus = ref('')
const ledgerGroupId = ref<number>()
const ledgerUserId = ref<number>()

const myLoading = ref(false)
const my = ref<DutyMySchedule | null>(null)
const myMonth = ref(currentMonth())
const meta = ref<DutyScheduleMeta>({ shifts: [], groups: [] })
const schedule = ref<DutySchedule | null>(null)
const loading = ref(false)
const metaLoading = ref(false)
const checking = ref(false)
const publishing = ref(false)
const deleting = ref(false)
const selectedDayIndex = ref<number>()
const flashDayIndex = ref<number>()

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
const memberOptions = computed(() => {
  const rows = new Map<number, string>()
  meta.value.groups.forEach((group) => {
    group.memberIds.forEach((id, index) => rows.set(id, group.memberNames[index] || `人员 ${id}`))
    if (group.leaderId) rows.set(group.leaderId, group.leaderName || `人员 ${group.leaderId}`)
  })
  return [...rows.entries()].map(([userId, nickName]) => ({ userId, nickName }))
})
const assignedGroupNames = computed(() => new Map(
  schedule.value?.cells.map((cell) => [cell.groupId, cell.groupName]),
))
const scheduleDays = computed(() => buildScheduleDays(activeMonth.value))
const blockerIssues = computed(
  () => schedule.value?.issues.filter((issue) => issue.level === 'BLOCKER') || [],
)
const warningIssues = computed(
  () => schedule.value?.issues.filter((issue) => issue.level === 'WARNING') || [],
)
const allIssues = computed(() => [...blockerIssues.value, ...warningIssues.value])
const warningCount = computed(() => warningIssues.value.length)
const missingCount = computed(
  () => blockerIssues.value.filter((issue) => issue.code === 'MISSING_GROUP').length,
)
const conflictIssues = computed(
  () => blockerIssues.value.filter((issue) =>
    issue.code === 'GROUP_DUPLICATE'
    || issue.code === 'TIME_OVERLAP'
    || issue.code === 'LEAVE_EMPTY_GROUP'),
)
const conflictCount = computed(() => conflictIssues.value.length)
/** 当月排班矩阵中受已批准请假影响的班格总数 */
const leaveAffectedCellCount = computed(() =>
  scheduleDays.value.reduce(
    (total, day) =>
      total +
      displayShiftDefinitions.value.filter((shift) => cellLeaveCount(day, shift.shiftId) > 0).length,
    0,
  ),
)
/** 发布前检查无任何阻断/预警时视为健康 */
const checkHealthy = computed(() => blockerIssues.value.length === 0 && warningIssues.value.length === 0)
/** 用户手动展开/收起；未生成或已发布且无风险时恒为收起 */
const checkPanelOverride = ref<boolean | null>(null)
const checkPanelOpen = computed(() => {
  if (!schedule.value) return false
  if (published.value && allIssues.value.length === 0) return false
  return checkPanelOverride.value ?? true
})
const showCheckToggle = computed(() => {
  if (!schedule.value) return false
  if (published.value) return allIssues.value.length > 0 && !checkPanelOpen.value
  return !checkPanelOpen.value
})
const checkToggleText = computed(() => {
  if (published.value) return `运行预警（${allIssues.value.length}）`
  return checkHealthy.value ? '检查通过' : '查看检查项'
})
const checkToggleType = computed<'success' | 'warning' | 'danger'>(() => {
  if (published.value) return blockerIssues.value.length ? 'danger' : 'warning'
  return checkHealthy.value ? 'success' : 'warning'
})

function toggleCheckPanel() {
  checkPanelOverride.value = !checkPanelOpen.value
}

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
const hasLockedPastDays = computed(() =>
  (schedule.value?.cells || []).some((cell) => cell.dutyDate < todayText.value),
)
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
const leaderEditingGroup = computed(() =>
  leaderGroupId.value ? groupMap.value.get(leaderGroupId.value) : undefined,
)

onMounted(async () => {
  const month = typeof route.query.month === 'string' ? route.query.month : ''
  if (/^\d{4}-\d{2}$/.test(month)) {
    activeMonth.value = month
    myMonth.value = month
  }
  if (!canManageList.value) {
    // F-01：普通值班员只加载「我的值班」，跳过 meta / 月度排班 / 下月检查等管理接口
    activeTab.value = 'my'
    myMonth.value = activeMonth.value
    await loadMy()
    return
  }
  const tab = typeof route.query.tab === 'string' ? route.query.tab : ''
  if (tab === 'ledger' || tab === 'my') {
    activeTab.value = tab
  }
  await Promise.all([loadMeta(), loadSchedule()])
  if (activeTab.value === 'ledger') await loadLedger()
  if (activeTab.value === 'my') await loadMy()
})

watch(
  () => authStore.scopeVersion,
  () => {
    assignVisible.value = false
    leaderVisible.value = false
    generateVisible.value = false
    adjustVisible.value = false
    logsVisible.value = false
    if (!canManageList.value) {
      void loadMy()
      return
    }
    void Promise.all([loadMeta(), loadSchedule()])
    if (activeTab.value === 'ledger') void loadLedger()
    else if (activeTab.value === 'my') void loadMy()
  },
)

watch(
  () => generateForm.scheduleMonth,
  (value) => {
    if (!generateVisible.value || !value) return
    generateStep.value = 0
    generatePreview.value = null
    generatePreviewExpanded.value = false
    void loadGenerateSuggest()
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
  flashDayIndex.value = undefined
  checkPanelOverride.value = null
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
  const cellMap = new Map<string, DutyScheduleCell>()
  schedule.value?.cells.forEach((cell) => {
    cellMap.set(`${cell.dutyDate}:${cell.shiftId}`, cell)
  })
  const specialMap = new Map(
    (schedule.value?.specialDates || []).map((item) => [item.specialDate, item]),
  )
  return Array.from({ length: totalDays }, (_, index) => {
    const date = new Date(year, monthNumber - 1, index + 1)
    const dateText = `${month}-${String(index + 1).padStart(2, '0')}`
    const cells: Record<number, number[]> = {}
    displayShiftDefinitions.value.forEach((shift) => {
      const cell = cellMap.get(`${dateText}:${shift.shiftId}`)
      cells[shift.shiftId] = cell ? [cell.groupId] : []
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
      specialDate: specialMap.get(dateText),
      isPast: dateText < todayText.value,
    }
  })
}

function formatMonth(month: string) {
  const [year, monthNumber] = month.split('-')
  return `${year}年${Number(monthNumber)}月`
}

/** 北京时间当前日期与时刻，避免浏览器时区偏差导致班次锁定判断错位 */
function beijingNow() {
  const text = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date())
  return { date: text.slice(0, 10), time: text.slice(11, 19) }
}

function currentMonth() {
  return beijingNow().date.slice(0, 7)
}

function nextMonth() {
  const [year, month] = currentMonth().split('-').map(Number)
  const date = new Date(year, month, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function firstWeekdayOffset(month: string) {
  const [year, monthNumber] = month.split('-').map(Number)
  const first = new Date(year, monthNumber - 1, 1)
  return (first.getDay() + 6) % 7
}

function scheduleCell(day: ScheduleDay, shiftId: number): DutyScheduleCell | undefined {
  return schedule.value?.cells.find((cell) => cell.dutyDate === day.date && cell.shiftId === shiftId)
}

function cellGroupName(day: ScheduleDay, shiftId: number, groupId: number) {
  return scheduleCell(day, shiftId)?.groupName || groupName(groupId)
}

function cellLeaderName(day: ScheduleDay, shiftId: number, groupId: number) {
  return scheduleCell(day, shiftId)?.leaderName || groupLeader(groupId)
}

function cellMemberCount(day: ScheduleDay, shiftId: number, groupId: number) {
  return scheduleCell(day, shiftId)?.memberCount ?? groupMemberCount(groupId)
}

function cellLeaveCount(day: ScheduleDay, shiftId: number) {
  return scheduleCell(day, shiftId)?.leaveCount || 0
}

function cellLeaveNotes(day: ScheduleDay, shiftId: number) {
  return scheduleCell(day, shiftId)?.leaveNotes || []
}

let flashTimer: ReturnType<typeof setTimeout> | undefined

function firstConflictDayIndex() {
  return scheduleDays.value.findIndex((day) =>
    conflictIssues.value.some((issue) => issue.dutyDate === day.date),
  )
}

function firstLeaveAffectedDayIndex() {
  return scheduleDays.value.findIndex((day) =>
    displayShiftDefinitions.value.some((shift) => cellLeaveCount(day, shift.shiftId) > 0),
  )
}

/** 定位到首个受影响的日期并短暂高亮：矩阵滚动到日期行，月历滚动到日期格 */
function focusScheduleDay(dayIndex: number) {
  if (dayIndex < 0) return
  selectedDayIndex.value = dayIndex
  flashDayIndex.value = dayIndex
  if (flashTimer) clearTimeout(flashTimer)
  flashTimer = setTimeout(() => {
    flashDayIndex.value = undefined
    flashTimer = undefined
  }, 1800)
  void nextTick(() => {
    const targetId = viewMode.value === 'calendar'
      ? `calendar-day-${dayIndex}`
      : `schedule-day-${dayIndex}`
    globalThis.document.getElementById(targetId)?.scrollIntoView({
      block: 'center',
      behavior: 'smooth',
    })
  })
}

function focusConflicts() {
  focusScheduleDay(firstConflictDayIndex())
}

function focusLeaveAffected() {
  focusScheduleDay(firstLeaveAffectedDayIndex())
}

onBeforeUnmount(() => {
  if (flashTimer) clearTimeout(flashTimer)
})

function specialDateTagType(day: ScheduleDay) {
  return day.specialDate?.dateType === 'REST' ? 'warning' : 'primary'
}

async function switchTab(tab: ScheduleTab) {
  // F-01：无排班列表权限时只允许停留在「我的值班」
  if (!canManageList.value) {
    activeTab.value = 'my'
    await loadMy()
    return
  }
  activeTab.value = tab
  if (tab === 'ledger') await loadLedger()
  if (tab === 'my') await loadMy()
}

async function openMonthFromLedger(month: string) {
  activeMonth.value = month
  activeTab.value = 'month'
  await loadSchedule()
}

async function loadLedger() {
  ledgerLoading.value = true
  try {
    ledger.value = await getDutyScheduleLedger({
      year: Number(ledgerYear.value),
      status: ledgerStatus.value || undefined,
      groupId: ledgerGroupId.value,
      userId: ledgerUserId.value,
    })
  } catch {
    ledger.value = null
  } finally {
    ledgerLoading.value = false
  }
}

async function loadMy() {
  myLoading.value = true
  try {
    my.value = await getMyDutySchedule(myMonth.value)
  } catch {
    my.value = null
  } finally {
    myLoading.value = false
  }
}

function openAdjust(day: ScheduleDay, shiftId: number) {
  if (!schedule.value) return
  if (!authStore.hasPermission('emg:duty:schedule:edit') || authStore.readOnly) {
    ElMessage.info('当前角色只能查看排班，不能调班')
    return
  }
  if (isCellPast(day, shiftId)) {
    ElMessage.info(day.isPast ? '历史日期已锁定，不可修改' : '该班次已结束，不能再修改或调班')
    return
  }
  const shift = displayShiftDefinitions.value.find((item) => item.shiftId === shiftId)
  const cell = scheduleCell(day, shiftId)
  if (!shift || !cell) return
  adjustDay.value = day
  adjustShift.value = shift
  adjustForm.dutyDate = day.date
  adjustForm.shiftId = shiftId
  adjustForm.groupId = cell.groupId
  adjustForm.reason = ''
  adjustVisible.value = true
}

async function saveAdjust() {
  if (!schedule.value || !adjustDay.value || !adjustShift.value) return
  if (adjustForm.groupId === scheduleCell(adjustDay.value, adjustShift.value.shiftId)?.groupId) {
    ElMessage.warning('请选择不同的班组')
    return
  }
  if (adjustForm.reason.trim().length < 2) {
    ElMessage.warning('请填写至少 2 个字的调班原因')
    return
  }
  adjustSubmitting.value = true
  try {
    schedule.value = await adjustDutySchedule(schedule.value.scheduleId, {
      dutyDate: adjustForm.dutyDate,
      shiftId: adjustForm.shiftId,
      groupId: adjustForm.groupId,
      reason: adjustForm.reason.trim(),
    })
    adjustVisible.value = false
    ElMessage.success('临时调班已生效，排班保持已发布状态')
  } catch {
    return
  } finally {
    adjustSubmitting.value = false
  }
}

async function openLogs(scheduleId?: number) {
  // 只接受数字参数：模板中若直接写 @click="openLogs" 会把 PointerEvent 传进来
  const targetId = typeof scheduleId === 'number' ? scheduleId : schedule.value?.scheduleId
  if (!targetId) return
  logsVisible.value = true
  logsLoading.value = true
  try {
    logs.value = await getDutyScheduleLogs(targetId)
  } catch {
    logs.value = []
  } finally {
    logsLoading.value = false
  }
}

function logActionLabel(action: string) {
  return ({ GENERATE: '生成', PUBLISH: '发布', WITHDRAW: '撤回', ADJUST: '临时调班' } as Record<string, string>)[action] || action
}

function logActionTagType(action: string): 'info' | 'success' | 'warning' | 'primary' {
  return ({ GENERATE: 'info', PUBLISH: 'success', WITHDRAW: 'warning', ADJUST: 'primary' } as const)[action] || 'info'
}

const DEFAULT_LOG_REASONS: Record<string, string> = {
  GENERATE: '生成月度排班草稿',
  PUBLISH: '发布月度排班',
  WITHDRAW: '撤回月度排班',
}

function isDefaultLogReason(log: DutyScheduleLog) {
  return DEFAULT_LOG_REASONS[log.action] === log.reason
}

/** 历史日期或今日已结束班次锁定不可点击；跨夜班 endTime <= startTime 当日未结束 */
function isCellPast(day: ScheduleDay, shift: ShiftDefinition | number) {
  const shiftDef = typeof shift === 'number'
    ? displayShiftDefinitions.value.find((item) => item.shiftId === shift)
    : shift
  const now = beijingNow()
  if (day.date < now.date) return true
  if (day.date > now.date) return false
  if (!shiftDef) return false
  const raw = schedule.value?.shifts?.find((item) => item.shiftId === shiftDef.shiftId)
  let start = raw?.startTime?.slice(0, 5) || ''
  let end = raw?.endTime?.slice(0, 5) || ''
  if (!start || !end) {
    const [startPart, endPart] = shiftDef.time.split(' - ')
    start = startPart?.trim() || ''
    end = endPart?.trim() || ''
  }
  if (!start || !end) return false
  // 跨夜班结束在次日，当日尚未结束
  if (end <= start) return false
  return now.time.slice(0, 5) >= end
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

// F-06：调班目标班组当天已排其他班次时，提示确认后会自动互换班次
const adjustSwapHint = computed(() => {
  const day = adjustDay.value
  const shift = adjustShift.value
  const groupId = adjustForm.groupId
  if (!day || !shift || !groupId) return ''
  if (!groupInOtherShift(day, groupId, shift.shiftId)) return ''
  return `该班组当日已排 ${groupShiftLabel(day, groupId)}，确认调班后将自动互换班次`
})

function openAssign(day: ScheduleDay, shiftId: number) {
  if (!schedule.value) return
  if (isCellPast(day, shiftId)) {
    ElMessage.info(day.isPast ? '历史日期已锁定，不可修改' : '该班次已结束，不能再修改或调班')
    return
  }
  if (published.value) {
    openAdjust(day, shiftId)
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
  if (issue.code === 'INVALID_SHIFT') return authStore.hasPermission('emg:config:view')
  if (!issue.dutyDate || issue.shiftId === null) return false
  if (issue.dutyDate < todayText.value) return false
  return !authStore.readOnly && authStore.hasPermission('emg:duty:schedule:edit')
}

function issueActionLabel(issue: DutyScheduleIssue) {
  if (issue.code === 'INVALID_SHIFT') return '去配置'
  if (issue.code === 'LEADER_ON_LEAVE') return '换组'
  return '调整'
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
  if (published.value) {
    try {
      await ElMessageBox.confirm(
        '撤回后排班将变为草稿，值班人员暂不可见，修改后需重新发布，确认撤回？',
        '撤回草稿确认',
        { type: 'warning' },
      )
    } catch {
      return
    }
  } else {
    const message = warningCount.value > 0
      ? `当前仍有 ${warningCount.value} 条预警提醒，发布后将向全部值班人员发送通知，确认发布？`
      : '发布后将向全部值班人员发送通知并激活考勤与交接班联动，确认发布本月排班？'
    try {
      await ElMessageBox.confirm(message, '发布排班确认', { type: 'warning' })
    } catch {
      return
    }
  }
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

async function deleteSchedule() {
  if (!schedule.value || published.value || deleting.value) return
  try {
    await ElMessageBox.confirm(
      `确认删除 ${formatMonth(activeMonth.value)} 的排班草稿？删除后可重新生成。`,
      '删除草稿确认',
      { type: 'warning', confirmButtonText: '确认删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  deleting.value = true
  try {
    await deleteDutySchedule(schedule.value.scheduleId)
    ElMessage.success('排班草稿已删除')
    await loadSchedule()
  } catch {
    return
  } finally {
    deleting.value = false
  }
}

function openGenerate() {
  if (schedule.value?.status === 'PUBLISHED') {
    ElMessage.warning('已发布月份不能重新生成，请使用临时调班或先撤回草稿')
    return
  }
  if (isHistoryMonth.value) {
    ElMessage.warning('历史月份排班已归档，不能重新生成')
    return
  }
  generateStep.value = 0
  generatePreview.value = null
  generatePreviewExpanded.value = false
  generateAdvancedOpen.value = false
  generateForm.scheduleMonth = activeMonth.value
  generateForm.groupIds = meta.value.groups.map((group) => group.groupId)
  generateForm.shiftIds = meta.value.shifts.map((shift) => shift.shiftId)
  generateForm.template = 'CUSTOM'
  generateForm.daysPerTurn = 1
  generateForm.direction = 'FORWARD'
  generateForm.startGroupId = meta.value.groups[0]?.groupId
  generateForm.startShiftId = meta.value.shifts[0]?.shiftId
  generateForm.initialTurnOffset = 0
  groupOrder.value = meta.value.groups.map((group) => group.groupId)
  generateInherit.value = true
  generateVisible.value = true
  void loadGenerateSuggest()
}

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
  return meta.value.shifts.filter((shift) => ids.includes(shift.shiftId)).map((shift) => shift.shiftId)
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
    generateForm.groupIds = meta.value.groups.map((group) => group.groupId)
  } else {
    generateForm.shiftIds = sortShiftIds(shiftIds.slice(0, spec.shifts))
    generateForm.groupIds = meta.value.groups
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
    schedule.value = await generateDutySchedule(generatePayload())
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
          cellGroupName(day, shift.shiftId, groupId),
          cellLeaderName(day, shift.shiftId, groupId),
          String(cellMemberCount(day, shift.shiftId, groupId)),
        ])
      }
    }
  }
  const csv = [header, ...lines]
    .map((line) => line.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
    .join('\r\n')
  downloadBlob(new globalThis.Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }), `值班排班-${activeMonth.value}.csv`)
}

function exportLedger() {
  if (!ledger.value) {
    ElMessage.warning('暂无可导出的排班台账')
    return
  }
  const header = ['月份', '状态', '版本', '应排岗位', '已排岗位', '覆盖率', '发布人', '发布时间', '调班次数', '考勤正常率', '已确认交接单']
  const lines = ledger.value.months.map((row) => [
    row.scheduleMonth,
    row.status === 'PUBLISHED' ? '已发布' : '编制中',
    `v${row.version}`,
    String(row.requiredSlots),
    String(row.assignedSlots),
    `${row.coveragePercent}%`,
    row.publishByName || '',
    row.publishTime || '',
    String(row.changeCount),
    row.attendanceNormalRate == null ? '—' : `${row.attendanceNormalRate}%`,
    String(row.handoverConfirmedCount),
  ])
  const csv = [header, ...lines]
    .map((line) => line.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
    .join('\r\n')
  downloadBlob(new globalThis.Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }), `排班台账-${ledger.value.year}.csv`)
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
  <section class="schedule-page app-page--fixed">
    <AppPageHeader :title="canManageList ? '值班安排' : '我的值班'" :force-title="!canManageList">
      <template #tabs>
        <el-radio-group :model-value="activeTab" @update:model-value="switchTab">
          <el-radio-button v-if="canManageList" value="month">月度排班</el-radio-button>
          <el-radio-button v-if="canManageList" value="ledger">排班台账</el-radio-button>
          <el-radio-button value="my">我的值班</el-radio-button>
        </el-radio-group>
      </template>
      <template v-if="activeTab === 'month'" #meta>
        <el-tag v-if="schedule?.version" type="success" effect="plain" size="small">
          {{ versionLabel }}
        </el-tag>
        <span v-if="schedule?.status === 'PUBLISHED' && schedule?.publishTime" class="publish-meta">
          {{ schedule.publishByName || '—' }} 发布于 {{ formatDateTime(schedule.publishTime) }}
        </span>
        <span v-else-if="schedule?.status === 'DRAFT' && schedule?.publishTime" class="publish-meta">
          上次发布于 {{ formatDateTime(schedule.publishTime) }}，当前为草稿
        </span>
      </template>
      <template #actions>
        <el-button
          :icon="Refresh"
          :loading="activeTab === 'month' ? loading : activeTab === 'ledger' ? ledgerLoading : myLoading"
          circle
          title="刷新"
          @click="activeTab === 'month' ? loadSchedule() : activeTab === 'ledger' ? loadLedger() : loadMy()"
        />
        <template v-if="canManageList && activeTab === 'month'">
          <el-button
            v-if="schedule"
            :icon="Refresh"
            @click="openLogs()"
            >{{ schedule.changeCount ? `变更记录（含 ${schedule.changeCount} 次调班）` : '变更记录' }}</el-button
          >
          <el-button
            v-if="schedule && !published && !authStore.readOnly && !isHistoryMonth && !hasLockedPastDays"
            v-permission="'emg:duty:schedule:edit'"
            type="danger"
            plain
            :icon="Delete"
            :loading="deleting"
            @click="deleteSchedule"
            >删除草稿</el-button
          >
          <el-button
            v-if="!authStore.readOnly && !isHistoryMonth && !published"
            v-permission="'emg:duty:schedule:generate'"
            type="primary"
            :icon="MagicStick"
            @click="openGenerate"
            >生成排班</el-button
          >
          <el-button
            v-if="schedule && !authStore.readOnly && (published ? isFutureMonth : !isHistoryMonth)"
            v-permission="published ? 'emg:duty:schedule:withdraw' : 'emg:duty:schedule:publish'"
            :type="published ? 'warning' : 'success'"
            :plain="published"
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
        </template>
      </template>
    </AppPageHeader>
    <ReadOnlyAlert v-if="authStore.readOnly" />

    <!-- 第 2 层：单行 44px 紧凑工作条（月份 / 状态 / 指标 / 轻提示 / 视图切换） -->
    <div v-if="activeTab === 'month'" class="schedule-workbar">
      <el-date-picker
        v-model="activeMonth"
        type="month"
        format="YYYY年MM月"
        value-format="YYYY-MM"
        :clearable="false"
        :disabled="publishing || checking"
        class="workbar-month"
        @change="loadSchedule"
      />
      <el-tag :type="published ? 'success' : 'info'" effect="light" class="workbar-status">
        {{ schedule ? (published ? '已发布' : '编制中') : '未生成' }}
      </el-tag>
      <div class="workbar-metrics">
        <template v-if="!published">
          <span v-if="missingCount > 0" class="workbar-metric">
            <em>未排班次</em>
            <strong class="danger">{{ missingCount }}</strong>
          </span>
          <span v-if="conflictCount > 0" class="workbar-metric">
            <em>人员冲突</em>
            <strong class="danger">{{ conflictCount }}</strong>
          </span>
        </template>
        <template v-else>
          <el-tag
            v-if="conflictCount > 0"
            type="danger"
            effect="light"
            class="workbar-badge"
            role="button"
            tabindex="0"
            @click="focusConflicts"
            @keydown.enter.prevent="focusConflicts"
            @keydown.space.prevent="focusConflicts"
          >
            人员冲突 {{ conflictCount }}
          </el-tag>
          <el-tag
            v-if="leaveAffectedCellCount > 0"
            type="warning"
            effect="light"
            class="workbar-badge"
            role="button"
            tabindex="0"
            @click="focusLeaveAffected"
            @keydown.enter.prevent="focusLeaveAffected"
            @keydown.space.prevent="focusLeaveAffected"
          >
            请假影响 {{ leaveAffectedCellCount }} 班
          </el-tag>
        </template>
      </div>
      <el-button
        v-if="nextMonthNotice"
        link
        type="primary"
        size="small"
        class="workbar-next"
        @click="switchToNextMonth"
      >
        下月排班未生成 · 切换到下月
      </el-button>
      <div class="workbar-right">
        <el-button
          v-if="showCheckToggle"
          size="small"
          plain
          :type="checkToggleType"
          class="check-toggle-btn"
          @click="toggleCheckPanel"
        >
          <el-icon>
            <CircleCheck v-if="!published && checkHealthy" />
            <Warning v-else />
          </el-icon>
          {{ checkToggleText }}
        </el-button>
        <el-radio-group v-model="viewMode" size="small">
          <el-radio-button value="matrix">编制矩阵</el-radio-button>
          <el-radio-button value="calendar">月历视图</el-radio-button>
        </el-radio-group>
      </div>
    </div>

    <div
      v-if="canManageList && !metaLoading && (!meta.shifts.length || !meta.groups.length)"
      class="app-inline-banner app-inline-banner--warning"
    >
      <el-icon><Warning /></el-icon>
      值班安排尚未准备好：请先在业务配置中维护班次，并确保当前机构已建立班组。
    </div>

    <div class="app-page__body">
    <template v-if="activeTab === 'month'">
    <div class="schedule-layout" :class="{ 'is-check-hidden': !checkPanelOpen }">
      <div class="white-card matrix-card">
        <!-- 32px 轻图例条：替代原 57px 大标题栏 -->
        <div class="shift-legend-bar">
          <span class="legend-title">{{ viewMode === 'matrix' ? '排班覆盖矩阵' : '月历视图' }}</span>
          <span v-for="shift in displayShiftDefinitions" :key="shift.shiftId" class="legend-item">
            <i />
            {{ shift.label }} {{ shift.time }}
          </span>
          <span class="legend-hint">点击班次格可调整当班班组</span>
        </div>

        <div v-loading="loading" class="matrix-content">
          <div v-if="!schedule" class="empty-schedule">
            <el-empty description="当前月份尚未生成排班">
              <el-button
                v-if="!authStore.readOnly && !isHistoryMonth"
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
                  :class="{
                    'is-selected': selectedDayIndex === day.index,
                    'is-flash': flashDayIndex === day.index,
                  }"
                >
                  <td class="date-cell">
                    <strong>{{ day.date.slice(5) }}</strong>
                    <span>{{ day.weekday }}</span>
                    <el-tag v-if="day.specialDate" :type="specialDateTagType(day)" size="small" effect="plain">
                      {{ day.specialDate.dateName }}
                    </el-tag>
                    <el-icon v-if="day.isPast" class="lock-icon"><Lock /></el-icon>
                  </td>
                  <td
                    v-for="shift in displayShiftDefinitions"
                    :key="shift.shiftId"
                    class="coverage-cell"
                    :class="{
                      'is-issue': isCellIssue(day, shift.shiftId),
                      'is-selected': selectedDayIndex === day.index,
                      'is-past': isCellPast(day, shift),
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
                        <strong>{{ cellGroupName(day, shift.shiftId, groupId) }}</strong>
                        <small
                          >组长 {{ cellLeaderName(day, shift.shiftId, groupId) }} ·
                          {{ cellMemberCount(day, shift.shiftId, groupId) }} 人</small
                        >
                      </span>
                    </span>
                    <span v-if="!(day.cells[shift.shiftId] || []).length" class="missing-chip">
                      未安排班组
                    </span>
                    <el-tooltip
                      v-if="cellLeaveCount(day, shift.shiftId)"
                      :content="cellLeaveNotes(day, shift.shiftId).join('；')"
                      placement="top"
                    >
                      <span class="leave-badge">请假 {{ cellLeaveCount(day, shift.shiftId) }} 人</span>
                    </el-tooltip>
                    <el-icon v-if="isCellPast(day, shift)" class="cell-lock"><Lock /></el-icon>
                    <ArrowRight v-else class="cell-arrow" />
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
                :class="{
                  'is-selected': selectedDayIndex === day.index,
                  'is-flash': flashDayIndex === day.index,
                }"
                @click="selectedDayIndex = day.index"
              >
                <span class="calendar-date">
                  <strong>{{ day.monthDay }}</strong>
                  <small>{{ day.weekday }}</small>
                  <el-tag v-if="day.specialDate" :type="specialDateTagType(day)" size="small" effect="plain">
                    {{ day.specialDate.dateName }}
                  </el-tag>
                  <el-icon v-if="day.isPast" class="lock-icon"><Lock /></el-icon>
                </span>
                <span
                  v-for="shift in displayShiftDefinitions"
                  :key="shift.shiftId"
                  class="calendar-shift"
                  :class="{ 'is-issue': isCellIssue(day, shift.shiftId), 'is-past': isCellPast(day, shift) }"
                  @click.stop="openAssign(day, shift.shiftId)"
                >
                  <i />
                  <span>{{ shift.label }}</span>
                  <em>
                    {{ (day.cells[shift.shiftId] || []).map((groupId) => cellGroupName(day, shift.shiftId, groupId)).join('、') || '未安排' }}
                  </em>
                  <b v-if="cellLeaveCount(day, shift.shiftId)" class="calendar-leave">请假 {{ cellLeaveCount(day, shift.shiftId) }} 人</b>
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

      <aside v-if="checkPanelOpen" class="white-card issue-card">
        <div class="issue-head">
          <div>
            <strong>{{ published ? '运行预警' : '发布前检查' }}</strong>
            <span>{{
              published
                ? '以下为今日及后续值守风险，可点击直接临时调班'
                : '覆盖班次、班组、人员和已批准请假'
            }}</span>
          </div>
          <el-tag
            v-if="schedule"
            :type="published
              ? (blockerIssues.length ? 'danger' : 'warning')
              : (blockerIssues.length ? 'danger' : warningCount ? 'warning' : 'success')"
            effect="plain"
          >
            {{
              published
                ? (blockerIssues.length ? `${blockerIssues.length} 个高危` : `${warningCount} 条提醒`)
                : (blockerIssues.length ? `${blockerIssues.length} 个阻塞` : warningCount ? `可发布 · ${warningCount} 条提醒` : '可发布')
            }}
          </el-tag>
          <el-button
            v-if="published || (!blockerIssues.length && !warningIssues.length)"
            link
            type="primary"
            class="issue-collapse"
            @click="toggleCheckPanel"
            >收起</el-button
          >
        </div>
        <div class="issue-body">
          <div v-if="!schedule" class="issue-empty">
            <el-icon><Warning /></el-icon>
            <strong>尚未生成排班</strong>
            <span>先选择月份和班组生成草稿</span>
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
              {{ issueActionLabel(issue) }}
            </span>
          </component>
        </div>
        <div class="issue-footer">
          <span>{{
            published
              ? '今日及后续风险可点击直接临时调班；历史日期已锁定'
              : '发布前系统将自动再次核验'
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
    </template>

    <template v-if="activeTab === 'ledger'">
      <div v-loading="ledgerLoading" class="white-card ledger-card">
        <div class="ledger-toolbar">
          <div class="ledger-filters">
            <el-date-picker
              v-model="ledgerYear"
              type="year"
              value-format="YYYY"
              format="YYYY年"
              :clearable="false"
              @change="loadLedger"
            />
            <el-select v-model="ledgerStatus" clearable placeholder="全部状态" @change="loadLedger">
              <el-option label="已发布" value="PUBLISHED" />
              <el-option label="编制中" value="DRAFT" />
            </el-select>
            <el-select v-model="ledgerGroupId" clearable placeholder="全部班组" @change="loadLedger">
              <el-option v-for="group in meta.groups" :key="group.groupId" :label="group.groupName" :value="group.groupId" />
            </el-select>
            <el-select v-model="ledgerUserId" clearable filterable placeholder="全部人员" @change="loadLedger">
              <el-option v-for="user in memberOptions" :key="user.userId" :label="user.nickName" :value="user.userId" />
            </el-select>
          </div>
          <el-button
            v-permission="'emg:duty:schedule:export'"
            :icon="Download"
            @click="exportLedger"
            >导出年度台账</el-button
          >
        </div>
        <div class="ledger-summary">
          <div><span>排班月份</span><strong>{{ ledger?.summary.totalMonths || 0 }}</strong></div>
          <div><span>已发布</span><strong>{{ ledger?.summary.publishedMonths || 0 }}</strong></div>
          <div><span>编制中</span><strong>{{ ledger?.summary.draftMonths || 0 }}</strong></div>
          <div><span>调班次数</span><strong>{{ ledger?.summary.totalChanges || 0 }}</strong></div>
          <div><span>岗位总数</span><strong>{{ ledger?.summary.totalDutySlots || 0 }}</strong></div>
        </div>
        <el-table :data="ledger?.months || []" class="ledger-table">
          <el-table-column prop="scheduleMonth" label="月份" width="100" />
          <el-table-column label="状态" width="90" align="center">
            <template #default="{ row }">
              <el-tag :type="row.status === 'PUBLISHED' ? 'success' : 'info'" effect="plain">
                {{ row.status === 'PUBLISHED' ? '已发布' : '编制中' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="版本" width="70">
            <template #default="{ row }">v{{ row.version }}</template>
          </el-table-column>
          <el-table-column label="班次" min-width="150">
            <template #default="{ row }">{{ row.shiftNames.join('、') || '—' }}</template>
          </el-table-column>
          <el-table-column label="覆盖率" width="90">
            <template #default="{ row }">{{ row.coveragePercent }}%</template>
          </el-table-column>
          <el-table-column prop="publishByName" label="发布人" width="100" />
          <el-table-column label="发布时间" width="150">
            <template #default="{ row }">{{ formatDateTime(row.publishTime) }}</template>
          </el-table-column>
          <el-table-column prop="changeCount" label="调班" width="70" />
          <el-table-column label="考勤正常率" width="110">
            <template #default="{ row }">{{ row.attendanceNormalRate == null ? '—' : `${row.attendanceNormalRate}%` }}</template>
          </el-table-column>
          <el-table-column prop="handoverConfirmedCount" label="已确认交接" width="100" />
          <el-table-column label="操作" width="170" fixed="right" align="right">
            <template #default="{ row }">
              <el-button link type="primary" @click="openMonthFromLedger(row.scheduleMonth)">查看月度</el-button>
              <el-button link type="primary" @click="openLogs(row.scheduleId)">变更记录</el-button>
            </template>
          </el-table-column>
        </el-table>
        <div class="ledger-section-title">班组年度班次均衡</div>
        <el-table :data="ledger?.groupStats || []" class="ledger-table">
          <el-table-column prop="groupName" label="班组" min-width="140" />
          <el-table-column prop="leaderName" label="组长" width="100" />
          <el-table-column prop="totalDays" label="总值班天数" width="110" />
          <el-table-column label="白班 / 中班 / 夜班" min-width="220">
            <template #default="{ row }">
              <el-tag v-for="(count, name) in row.shiftCounts" :key="name" class="shift-count-tag" effect="plain">
                {{ name }} {{ count }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="specialDateDays" label="特殊日期值班" width="120" />
          <el-table-column prop="restDays" label="轮休天数" width="100" />
        </el-table>
      </div>
    </template>

    <template v-if="activeTab === 'my'">
      <div v-loading="myLoading" class="white-card my-schedule-card">
        <div class="my-schedule-toolbar">
          <el-date-picker
            v-model="myMonth"
            type="month"
            value-format="YYYY-MM"
            format="YYYY年MM月"
            :clearable="false"
            @change="loadMy"
          />
        </div>
        <el-alert
          v-if="my && !my.published"
          type="info"
          :closable="false"
          show-icon
          :title="`${my.scheduleMonth} 排班尚未发布`"
        />
        <template v-else-if="my">
          <div class="my-summary">
            <div><span>本月应值</span><strong>{{ my.totalShifts }} 班</strong></div>
            <div v-for="(count, name) in my.shiftCounts" :key="name">
              <span>{{ name }}</span><strong>{{ count }} 班</strong>
            </div>
            <div><span>剩余待值</span><strong>{{ my.upcomingCount }} 班</strong></div>
          </div>
          <el-table :data="my.items" class="my-table">
            <el-table-column label="日期" width="120">
              <template #default="{ row }">{{ row.dutyDate }} {{ row.weekday }}</template>
            </el-table-column>
            <el-table-column label="特殊日期" width="110">
              <template #default="{ row }">
                <el-tag v-if="row.specialDateName" type="warning" effect="plain">{{ row.specialDateName }}</el-tag>
                <span v-else>—</span>
              </template>
            </el-table-column>
            <el-table-column prop="shiftName" label="班次" width="90" />
            <el-table-column prop="shiftTime" label="时间" width="120" />
            <el-table-column prop="groupName" label="班组" min-width="130" />
            <el-table-column label="角色" width="90">
              <template #default="{ row }">{{ row.leader ? '值班长' : '组员' }}</template>
            </el-table-column>
            <el-table-column label="同班同事" min-width="180">
              <template #default="{ row }">{{ row.teammates.join('、') || '—' }}</template>
            </el-table-column>
            <el-table-column label="请假" width="150">
              <template #default="{ row }">
                <el-tag v-if="row.onLeave" type="warning" effect="plain">请假 {{ row.leavePeriod }}</el-tag>
                <span v-else>—</span>
              </template>
            </el-table-column>
          </el-table>
        </template>
      </div>
    </template>

    </div>

    <el-drawer
      v-model="adjustVisible"
      :title="`临时调班 - ${adjustDay?.date || ''} ${adjustShift?.label || ''}`"
      size="var(--drawer-sm)"
      :close-on-click-modal="false"
    >
      <div class="adjust-panel">
        <el-alert
          type="warning"
          :closable="false"
          show-icon
          title="已发布排班可直接调班，不会撤回整月排班，也不会中断考勤与交接班。"
        />
        <el-form label-position="top" class="adjust-form">
          <el-form-item label="当前班组">
            <strong>{{ adjustDay && adjustShift ? cellGroupName(adjustDay, adjustShift.shiftId, scheduleCell(adjustDay, adjustShift.shiftId)?.groupId || 0) : '—' }}</strong>
          </el-form-item>
          <el-form-item label="调整后班组" required>
            <el-select v-model="adjustForm.groupId" placeholder="选择新班组" style="width: 100%">
              <el-option
                v-for="group in meta.groups"
                :key="group.groupId"
                :label="`${group.groupName}（组长 ${group.leaderName || '未设置'}）`"
                :value="group.groupId"
              />
            </el-select>
            <div v-if="adjustSwapHint" class="adjust-swap-hint">{{ adjustSwapHint }}</div>
          </el-form-item>
          <el-form-item label="调班原因" required>
            <el-input v-model="adjustForm.reason" type="textarea" :rows="3" maxlength="200" show-word-limit placeholder="请填写调班原因，至少 2 个字" />
          </el-form-item>
        </el-form>
      </div>
      <template #footer>
        <el-button @click="adjustVisible = false">取消</el-button>
        <el-button type="primary" :loading="adjustSubmitting" @click="saveAdjust">确认调班</el-button>
      </template>
    </el-drawer>

    <el-drawer v-model="logsVisible" title="排班变更记录" size="var(--drawer-md)">
      <div v-loading="logsLoading">
        <el-empty v-if="!logs.length" description="暂无变更记录" />
        <el-timeline v-else class="log-timeline">
          <el-timeline-item v-for="log in logs" :key="log.logId">
            <div class="log-item">
              <div class="log-head">
                <span class="log-main">
                  <el-tag size="small" effect="plain" :type="logActionTagType(log.action)">
                    {{ logActionLabel(log.action) }}
                  </el-tag>
                  <span class="log-version">v{{ log.version }}</span>
                  <span class="log-operator">{{ log.operatorName || '系统' }}</span>
                </span>
                <span class="log-time">{{ formatDateTime(log.occurredAt) }}</span>
              </div>
              <template v-if="log.action === 'ADJUST'">
                <p class="log-detail">
                  {{ log.dutyDate }} {{ log.shiftName }}：{{ log.beforeGroupName || '空' }} → {{ log.afterGroupName || '空' }}
                  <span v-if="log.swappedShiftName">（与 {{ log.swappedShiftName }} 互换）</span>
                </p>
                <p v-if="log.reason" class="log-reason">{{ log.reason }}</p>
              </template>
              <p v-else-if="log.reason && !isDefaultLogReason(log)" class="log-reason">{{ log.reason }}</p>
            </div>
          </el-timeline-item>
        </el-timeline>
      </div>
    </el-drawer>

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
                  <small :title="`${group.memberNames.length} 人 · ${group.memberNames.join('、') || '暂无组员'}`">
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
                <el-icon class="el-icon--right">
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
                    <el-icon v-if="row.locked" class="lock-icon"><Lock /></el-icon>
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
        <el-button @click="generateVisible = false">取消</el-button>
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
  gap: 10px;
}

/* 第 2 层：单行 44px 紧凑工作条 */
.schedule-workbar {
  display: flex;
  flex: 0 0 auto;
  height: 44px;
  align-items: center;
  gap: 10px;
  padding: 0 12px;
  overflow: hidden;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow);
}

.workbar-month {
  width: 132px;
  flex: 0 0 auto;
}

.workbar-status {
  flex: 0 0 auto;
}

.workbar-metrics {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: center;
  gap: 0;
  overflow: hidden;
}

.workbar-metric {
  display: inline-flex;
  height: 24px;
  align-items: baseline;
  gap: 5px;
  padding: 0 12px;
  border-left: 1px solid var(--line-2);
  white-space: nowrap;
}

.workbar-metric em {
  color: var(--ink-3);
  font-size: 12px;
  font-style: normal;
}

.workbar-metric strong {
  color: var(--ink);
  font-family: var(--num-font);
  font-size: 16px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.workbar-metric strong.danger {
  color: var(--danger);
}

.workbar-badge {
  cursor: pointer;
  user-select: none;
}

.workbar-badge + .workbar-badge {
  margin-left: 6px;
}

.workbar-badge:hover,
.workbar-badge:focus-visible {
  filter: brightness(0.97);
}

.workbar-next {
  flex: 0 0 auto;
  padding: 0 4px;
  font-size: 12px;
}

.workbar-right {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}

.check-toggle-btn {
  font-weight: 500;
}

.setup-alert {
  flex: 0 0 auto;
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
  font-size: 16px;
  font-weight: 600;
  line-height: 24px;
}

.header-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.schedule-layout {
  display: grid;
  flex: 1;
  grid-template-columns: minmax(0, 1fr) 280px;
  min-height: 0;
  gap: 12px;
}

/* 检查栏折叠后矩阵 100% 占满全宽 */
.schedule-layout.is-check-hidden {
  grid-template-columns: minmax(0, 1fr);
}

.white-card {
  display: flex;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow);
}

.matrix-card {
  flex: 1;
}

/* 32px 轻图例条：替代原 57px 大标题栏 */
.shift-legend-bar {
  display: flex;
  flex: 0 0 auto;
  height: 32px;
  align-items: center;
  gap: 12px;
  padding: 0 12px;
  overflow: hidden;
  border-bottom: 1px solid var(--line-2);
  background: var(--panel);
}

.legend-title {
  flex: 0 0 auto;
  color: var(--ink-2);
  font-size: 12.5px;
  font-weight: 600;
}

.shift-legend-bar .legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--ink-3);
  font-size: 12px;
  white-space: nowrap;
}

.shift-legend-bar .legend-item i {
  display: block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--brand);
}

.legend-hint {
  margin-left: auto;
  overflow: hidden;
  color: var(--ink-4);
  font-size: 11.5px;
  text-overflow: ellipsis;
  white-space: nowrap;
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
  padding: 7px 12px;
  border-bottom: 1px solid var(--line-2);
  background: var(--thead);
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
  gap: 1px;
}

.shift-head span {
  color: var(--ink-4);
  font-size: 11px;
  font-weight: 400;
}

.coverage-table tbody tr.is-selected td {
  background: var(--primary-soft);
}

.coverage-table tbody tr.is-flash td {
  animation: schedule-row-flash 1.8s ease;
}

.calendar-day.is-flash {
  animation: schedule-row-flash 1.8s ease;
}

@keyframes schedule-row-flash {
  0%,
  35% {
    background-color: var(--warning-bg);
  }

  100% {
    background-color: var(--primary-soft);
  }
}

.date-cell {
  width: 108px;
  padding: 7px 12px;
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
  padding: 7px 12px;
  border-bottom: 1px solid var(--line-2);
  cursor: pointer;
  vertical-align: middle;
}

.coverage-cell:hover {
  background: var(--hover);
}

.coverage-cell.is-issue {
  background: var(--danger-bg);
}

.coverage-cell.is-issue:hover {
  background: #fde8e8;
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

.rest-chip {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--neutral-bg);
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
  width: 6px;
  height: 22px;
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
  padding: 2px 8px;
  border: 1px dashed #fde68a;
  border-radius: var(--r-sm);
  background: var(--warning-bg);
  color: var(--warning);
  font-size: 11px;
}

.cell-arrow {
  position: absolute;
  top: 50%;
  right: 10px;
  width: 12px;
  color: var(--ink-5);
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
  border-color: var(--primary-line);
  background: var(--primary-soft);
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
  background: var(--danger-bg);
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
  flex: 0 0 280px;
}

.issue-head {
  display: flex;
  flex: 0 0 auto;
  min-height: 44px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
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
  font-size: 13px;
  font-weight: 600;
}

.issue-collapse {
  margin-left: 4px;
  font-size: 12px;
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
  background: var(--danger-bg);
  color: var(--danger);
}

.issue-item.warning .issue-icon {
  background: var(--warning-bg);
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
  min-height: 120px;
  align-items: center;
  justify-content: center;
  flex-direction: column;
  gap: 5px;
  color: var(--ink-4);
}

.issue-empty :deep(.el-icon) {
  color: var(--success);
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
  border-color: var(--primary-line);
}

.group-option.is-selected {
  border-color: var(--primary);
  background: var(--primary-soft);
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

.leader-link {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 0;
  margin-top: 1px;
  border: 0;
  background: transparent;
  color: var(--primary);
  font-size: 11px;
  text-align: left;
  cursor: pointer;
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
  background: var(--bg-subtle, #f8fafc);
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

.adjust-swap-hint {
  margin-top: 6px;
  padding: 6px 10px;
  border-radius: 6px;
  background: var(--el-color-warning-light-9, #fdf6ec);
  color: var(--el-color-warning-dark-2, #b88230);
  font-size: 12px;
  line-height: 1.5;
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

.leader-dialog-body p {
  margin: 0 0 14px;
  color: #697782;
  font-size: 13px;
}

.full-width {
  width: 100%;
}

@media (max-width: 1180px) {
  .schedule-layout {
    grid-template-columns: minmax(0, 1fr) 280px;
  }

  .schedule-layout.is-check-hidden {
    grid-template-columns: minmax(0, 1fr);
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

  .schedule-workbar {
    height: auto;
    flex-wrap: wrap;
    padding: 8px 12px;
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
  .legend-hint {
    display: none;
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

.publish-meta {
  color: var(--text-secondary);
  font-size: 12px;
}

.ledger-card,
.my-schedule-card {
  flex: 1;
  min-height: 0;
  padding: 12px 16px;
  overflow: auto;
}

.ledger-toolbar,
.my-schedule-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.ledger-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.ledger-filters .el-select,
.ledger-filters .el-date-editor {
  width: 150px;
}

.ledger-summary,
.my-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 22px;
  margin-bottom: 14px;
  padding: 12px 14px;
  border-radius: var(--r-card);
  background: var(--bg);
}

.ledger-summary div,
.my-summary div {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.ledger-summary span,
.my-summary span {
  color: var(--text-secondary);
  font-size: 12px;
}

.ledger-summary strong,
.my-summary strong {
  font-size: 18px;
}

.ledger-table,
.my-table {
  margin-bottom: 14px;
}

.ledger-section-title {
  margin: 16px 0 10px;
  font-weight: 600;
}

.shift-count-tag {
  margin: 2px 6px 2px 0;
}

.adjust-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.adjust-form {
  margin-top: 4px;
}

.log-timeline :deep(.el-timeline-item) {
  padding-bottom: 10px;
}

.log-timeline :deep(.el-timeline-item:last-child) {
  padding-bottom: 0;
}

.log-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.log-main {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.log-version,
.log-operator,
.log-time,
.log-reason {
  color: var(--text-secondary);
  font-size: 12px;
}

.log-item p {
  margin: 3px 0 0;
}

.log-detail {
  margin: 3px 0 0;
  font-size: 12px;
}

.lock-icon,
.cell-lock {
  color: var(--text-secondary);
}

.coverage-cell.is-past,
.calendar-shift.is-past {
  background: var(--bg);
  cursor: not-allowed;
}

.leave-badge,
.calendar-leave {
  display: inline-block;
  margin-top: 4px;
  padding: 1px 6px;
  border-radius: 8px;
  background: #fff7e6;
  color: #b26a00;
  font-size: 11px;
  font-style: normal;
  font-weight: 500;
}

.calendar-leave {
  display: block;
  width: fit-content;
}
</style>
