<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  CircleCheck,
  Delete,
  Download,
  MagicStick,
  Refresh,
  Warning,
} from '@element-plus/icons-vue'
import {
  deleteDutySchedule,
  getDutySchedule,
  getDutyScheduleLedger,
  getDutyScheduleMeta,
  getMyDutySchedule,
  publishDutySchedule,
  withdrawDutySchedule,
} from '@/api/dutySchedule'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import { useAuthStore } from '@/stores/auth'
import { formatDateTime } from '@/utils/format'
import { useRoute, useRouter } from 'vue-router'
import type {
  DutyGroup,
  DutyMySchedule,
  DutySchedule,
  DutyScheduleIssue,
  DutyScheduleLedger,
  DutyScheduleMeta,
} from '@/types/dutySchedule'
import {
  beijingNow,
  currentMonth,
  firstWeekdayOffset,
  formatMonth,
  nextMonth,
  useScheduleBoard,
  type ScheduleDay,
  type ScheduleTab,
  type ShiftDefinition,
  type ViewMode,
} from '@/composables/useScheduleBoard'
import { downloadScheduleCsv } from '@/composables/useScheduleExport'
import { useScheduleFocus } from '@/composables/useScheduleFocus'
import ScheduleAdjustDrawer from './components/ScheduleAdjustDrawer.vue'
import ScheduleAssignDrawer from './components/ScheduleAssignDrawer.vue'
import ScheduleGenerateDrawer from './components/ScheduleGenerateDrawer.vue'
import ScheduleIssuePanel from './components/ScheduleIssuePanel.vue'
import ScheduleLeaderDialog from './components/ScheduleLeaderDialog.vue'
import ScheduleLedgerPanel from './components/ScheduleLedgerPanel.vue'
import ScheduleLogsDrawer from './components/ScheduleLogsDrawer.vue'
import ScheduleMatrix from './components/ScheduleMatrix.vue'
import ScheduleMyPanel from './components/ScheduleMyPanel.vue'
import ScheduleWorkbar from './components/ScheduleWorkbar.vue'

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
const adjustDay = ref<ScheduleDay>()
const adjustShift = ref<ShiftDefinition>()

const logsVisible = ref(false)
const logsTargetId = ref<number>()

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

const leaderVisible = ref(false)
const leaderGroupId = ref<number>()

const generateVisible = ref(false)

const nextMonthNotice = ref(false)

const {
  displayShiftDefinitions,
  groupMap,
  memberOptions,
  blockerIssues,
  warningIssues,
  scheduleCell,
  cellGroupName,
  cellLeaderName,
  cellMemberCount,
  cellLeaveCount,
  isCellPast,
  buildScheduleDays,
} = useScheduleBoard(schedule, meta, todayText)

const scheduleDays = computed(() => buildScheduleDays(activeMonth.value))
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
const published = computed(() => schedule.value?.published || false)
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

const calendarOffset = computed(() => firstWeekdayOffset(activeMonth.value))
const activeAssignDay = computed(() =>
  assignDayIndex.value === undefined ? undefined : scheduleDays.value[assignDayIndex.value],
)
const activeAssignShift = computed(() =>
  displayShiftDefinitions.value.find((shift) => shift.shiftId === assignShiftId.value),
)
const hasLockedPastDays = computed(() =>
  (schedule.value?.cells || []).some((cell) => cell.dutyDate < todayText.value),
)
const leaderEditingGroup = computed(() =>
  leaderGroupId.value ? groupMap.value.get(leaderGroupId.value) : undefined,
)

const { focusConflicts, focusLeaveAffected } = useScheduleFocus({
  scheduleDays,
  displayShiftDefinitions,
  conflictIssues,
  cellLeaveCount,
  viewMode,
  selectedDayIndex,
  flashDayIndex,
})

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
  adjustVisible.value = true
}

function openLogs(scheduleId?: number) {
  // 只接受数字参数：模板中若直接写 @click="openLogs" 会把 PointerEvent 传进来
  const targetId = typeof scheduleId === 'number' ? scheduleId : schedule.value?.scheduleId
  if (!targetId) return
  logsTargetId.value = targetId
  logsVisible.value = true
}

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
  assignVisible.value = true
}

function canOpenIssue(issue: DutyScheduleIssue) {
  if (issue.code === 'INVALID_SHIFT') return authStore.hasPermission('emg:config:view')
  if (!issue.dutyDate || issue.shiftId === null) return false
  if (issue.dutyDate < todayText.value) return false
  return !authStore.readOnly && authStore.hasPermission('emg:duty:schedule:edit')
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
  generateVisible.value = true
}

function openLeader(group: DutyGroup) {
  leaderGroupId.value = group.groupId
  leaderVisible.value = true
}

function onScheduleSaved(value: DutySchedule) {
  schedule.value = value
}

function onGenerated(payload: { schedule: DutySchedule; month: string }) {
  schedule.value = payload.schedule
  activeMonth.value = payload.month
}

function exportSchedule() {
  if (!schedule.value) {
    ElMessage.warning('暂无可导出的排班')
    return
  }
  downloadScheduleCsv({
    days: scheduleDays.value,
    shifts: displayShiftDefinitions.value,
    month: activeMonth.value,
    cellGroupName,
    cellLeaderName,
    cellMemberCount,
  })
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
    <ScheduleWorkbar
      v-if="activeTab === 'month'"
      v-model:active-month="activeMonth"
      v-model:view-mode="viewMode"
      :has-schedule="Boolean(schedule)"
      :published="published"
      :missing-count="missingCount"
      :conflict-count="conflictCount"
      :leave-affected-cell-count="leaveAffectedCellCount"
      :next-month-notice="nextMonthNotice"
      :show-check-toggle="showCheckToggle"
      :check-toggle-type="checkToggleType"
      :check-toggle-text="checkToggleText"
      :check-healthy="checkHealthy"
      :disabled="publishing || checking"
      :loading="loading"
      @change="loadSchedule"
      @refresh="loadSchedule"
      @focus-conflicts="focusConflicts"
      @focus-leave-affected="focusLeaveAffected"
      @switch-next-month="switchToNextMonth"
      @toggle-check="toggleCheckPanel"
    />

    <div
      v-if="canManageList && !metaLoading && (!meta.shifts.length || !meta.groups.length)"
      class="app-inline-banner app-inline-banner--warning"
    >
      <el-icon aria-hidden="true"><Warning /></el-icon>
      值班安排尚未准备好：请先在业务配置中维护班次，并确保当前机构已建立班组。
    </div>

    <div class="app-page__body">
    <template v-if="activeTab === 'month'">
    <div class="schedule-layout" :class="{ 'is-check-hidden': !checkPanelOpen }">
      <ScheduleMatrix
        v-model:selected-day-index="selectedDayIndex"
        :schedule="schedule"
        :days="scheduleDays"
        :shifts="displayShiftDefinitions"
        :meta="meta"
        :loading="loading"
        :view-mode="viewMode"
        :flash-day-index="flashDayIndex"
        :calendar-offset="calendarOffset"
        :read-only="authStore.readOnly"
        :is-history-month="isHistoryMonth"
        @generate="openGenerate"
        @assign="openAssign"
      />

      <ScheduleIssuePanel
        v-if="checkPanelOpen"
        :schedule="schedule"
        :issues="allIssues"
        :blocker-count="blockerIssues.length"
        :warning-count="warningCount"
        :published="published"
        :checking="checking"
        :loading="loading"
        :publishing="publishing"
        :today-text="todayText"
        @toggle-check="toggleCheckPanel"
        @jump="jumpToIssue"
        @refresh="refreshChecks"
      />
    </div>
    </template>

    <ScheduleLedgerPanel
      v-if="activeTab === 'ledger'"
      v-model:year="ledgerYear"
      v-model:status="ledgerStatus"
      v-model:group-id="ledgerGroupId"
      v-model:user-id="ledgerUserId"
      :ledger="ledger"
      :loading="ledgerLoading"
      :groups="meta.groups"
      :users="memberOptions"
      @change="loadLedger"
      @open-month="openMonthFromLedger"
      @open-logs="openLogs"
    />

    <ScheduleMyPanel
      v-if="activeTab === 'my'"
      v-model:month="myMonth"
      :my="my"
      :loading="myLoading"
      @change="loadMy"
    />

    </div>

    <ScheduleAdjustDrawer
      v-model="adjustVisible"
      :schedule="schedule"
      :day="adjustDay"
      :shift="adjustShift"
      :meta="meta"
      @saved="onScheduleSaved"
    />

    <ScheduleLogsDrawer v-model="logsVisible" :schedule-id="logsTargetId" />

    <ScheduleAssignDrawer
      v-model="assignVisible"
      :schedule="schedule"
      :day="activeAssignDay"
      :shift="activeAssignShift"
      :meta="meta"
      @saved="onScheduleSaved"
    />

    <ScheduleGenerateDrawer
      v-model="generateVisible"
      :month="activeMonth"
      :meta="meta"
      @generated="onGenerated"
      @open-leader="openLeader"
    />

    <ScheduleLeaderDialog v-model="leaderVisible" :group="leaderEditingGroup" @saved="loadMeta" />
  </section>
</template>

<style scoped>
.schedule-page {
  gap: 10px;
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

.matrix-card {
  flex: 1;
}

.publish-meta {
  color: var(--text-secondary);
  font-size: 12px;
}

@media (max-width: 1180px) {
  .schedule-layout {
    grid-template-columns: minmax(0, 1fr) 280px;
  }

  .schedule-layout.is-check-hidden {
    grid-template-columns: minmax(0, 1fr);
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
}
</style>
