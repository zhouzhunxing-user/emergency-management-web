<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import { formatDateTime } from '@/utils/format'
import { ArrowDown, Clock, Collection, Download, Refresh, Tickets, TrendCharts, Upload } from '@element-plus/icons-vue'
import {
  getAttendanceAssessment,
  getAttendanceDaily,
  getAttendanceList,
  getAttendanceSourceStatus,
  getAttendanceSyncLogs,
  handleAttendanceException,
  makeupAttendance,
  makeupPlannedAttendance,
} from '@/api/dutyAttendance'
import { useAuthStore } from '@/stores/auth'
import type {
  AttendanceAssessment,
  AttendanceSourceStatus,
  AttendanceSyncLog,
  DutyAttendance,
  DutyAttendanceSummary,
} from '@/types/dutyAttendance'
import {
  attendanceDates,
  attendanceLabels,
  buildAttendanceMatrix,
  effectiveAttendanceStatus,
  formatAttendanceRate,
  isAttendanceException,
} from '@/utils/attendanceMatrix'
import AttendanceApplications from './components/AttendanceApplications.vue'
import AttendanceRegistry from './components/AttendanceRegistry.vue'
import { downloadBlob } from '@/utils/download'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
const date = ref(today)
const month = ref(today.slice(0, 7))
const mode = ref('daily')
const filter = ref('')
const includeHandled = ref(false)
const records = ref<DutyAttendance[]>([])
const dailySummary = ref<DutyAttendanceSummary>()
const loading = ref(false)
const failed = ref(false)
const sourceStatus = ref<AttendanceSourceStatus>()
const canImportAttendance = computed(() => auth.hasPermission('emg:config:integration:import'))
const cell = ref<{ title: string; date: string; rows: DutyAttendance[] }>()
const handling = ref<DutyAttendance>()
const remark = ref('')
const saving = ref(false)
const showLogs = ref(false)
const logsLoading = ref(false)
const logs = ref<AttendanceSyncLog[]>([])
const registry = ref<InstanceType<typeof AttendanceRegistry>>()
const applications = ref<InstanceType<typeof AttendanceApplications>>()
const canHandle = computed(() => !auth.readOnly && auth.hasPermission('emg:duty:attendance:handle'))
const canApply = computed(() => Boolean(auth.user) && !auth.readOnly)
const canSync = computed(() => auth.hasPermission('emg:duty:attendance:sync-log'))
const canAssess = computed(() => auth.hasPermission('emg:duty:attendance:assess'))
const canMakeup = computed(() => !auth.readOnly && auth.hasPermission('emg:duty:attendance:makeup'))
const assessmentVisible = ref(false)
const assessmentMonth = ref(today.slice(0, 7))
const assessmentLoading = ref(false)
const assessmentRows = ref<AttendanceAssessment[]>([])
const selectedPeriod = computed(() => (mode.value === 'daily' ? date.value : month.value))
const matches = (row: DutyAttendance) =>
  !filter.value ||
  (filter.value === 'EXCEPTION'
    ? isAttendanceException(row) && (includeHandled.value || row.exceptionHandled !== 1)
    : effectiveAttendanceStatus(row) === filter.value)
const filtered = computed(() => records.value.filter(matches))
const matrix = computed(() =>
  buildAttendanceMatrix(records.value).filter((row) => row.records.some(matches)),
)

const attendancePage = ref(1)
const attendancePageSize = ref(20)
const pagedFiltered = computed(() =>
  filtered.value.slice(
    (attendancePage.value - 1) * attendancePageSize.value,
    attendancePage.value * attendancePageSize.value,
  ),
)
watch(filtered, () => {
  attendancePage.value = 1
})
const dates = computed(() => attendanceDates(month.value))
type SummaryTone = 'danger' | 'warning' | 'muted'
interface SummaryStat {
  label: string
  value: number | string
  tone?: SummaryTone
}
const rateHint =
  '出勤率按当月已结束应出勤班次计算（含无打卡记录，不含请假及未到班班次）；尚无应出勤班次时显示“—”'
const summary = computed<SummaryStat[]>(() => {
  const counts = dailySummary.value
  const isResolvedNormal = (row: DutyAttendance) =>
    row.attendanceStatus === 'NORMAL' || row.appealPassed === 1 || row.makeupFlag === 1
  const countRaw = (status: DutyAttendance['attendanceStatus']) =>
    records.value.filter(
      (row) => row.attendanceStatus === status && row.appealPassed !== 1 && row.makeupFlag !== 1,
    ).length
  if (mode.value === 'daily') {
    const late = counts?.late ?? countRaw('LATE')
    const early = counts?.early ?? countRaw('EARLY')
    const absent = counts?.absent ?? countRaw('ABSENT')
    return [
      { label: '在岗', value: counts?.normal ?? records.value.filter(isResolvedNormal).length },
      { label: '迟到', value: late, tone: late > 0 ? 'danger' : undefined },
      { label: '早退', value: early, tone: early > 0 ? 'danger' : undefined },
      { label: '缺勤', value: absent, tone: absent > 0 ? 'danger' : undefined },
      {
        label: '请假中',
        value: counts?.leave ?? records.value.filter((row) => row.attendanceStatus === 'LEAVE').length,
      },
    ]
  }
  const unrecordedCount = records.value.filter(
    (row) =>
      effectiveAttendanceStatus(row) === 'NOT_SYNCED' && row.businessStatus === '无打卡记录',
  ).length
  const exceptionCount = countRaw('LATE') + countRaw('EARLY') + countRaw('ABSENT')
  const stats: SummaryStat[] = []
  if (unrecordedCount > 0) {
    stats.push({ label: '无打卡记录', value: unrecordedCount, tone: 'warning' })
  }
  stats.push(
    {
      label: '异常',
      value: exceptionCount,
      tone: exceptionCount > 0 ? 'danger' : 'muted',
    },
    { label: '出勤率', value: formatAttendanceRate(records.value) },
  )
  return stats
})

let generation = 0
async function load() {
  const current = ++generation
  loading.value = true
  failed.value = false
  records.value = []
  try {
    if (mode.value === 'daily') {
      const day = await getAttendanceDaily(date.value)
      if (current === generation) {
        records.value = day.records
        dailySummary.value = day
      }
    } else {
      const rows = await getAttendanceList(month.value)
      if (current === generation) records.value = rows
    }
    if (current === generation) {
      sourceStatus.value = await getAttendanceSourceStatus().catch(() => undefined)
    }
  } catch {
    if (current === generation) failed.value = true
  } finally {
    if (current === generation) loading.value = false
  }
}
watch(
  [mode, selectedPeriod],
  () => {
    cell.value = undefined
    void load()
  },
  { immediate: true },
)
watch(
  () => auth.scopeVersion,
  () => {
    cell.value = undefined
    handling.value = undefined
    showLogs.value = false
    logs.value = []
    void load()
  },
)

onMounted(async () => {
  const queryDate = typeof route.query.date === 'string' ? route.query.date : ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(queryDate)) {
    date.value = queryDate
    month.value = queryDate.slice(0, 7)
    mode.value = 'daily'
  }
  if (route.query.applications !== '1') return
  await nextTick()
  applications.value?.open(undefined, {
    team: route.query.team === '1',
    status: 'PENDING',
  })
})

const sourceLabel = (row: DutyAttendance) => {
  if (row.attendanceId == null) return '排班底表'
  if (row.dataSource === 'DEMO') return '初始化'
  if (row.dataSource === 'IMPORT') return '手工导入'
  if (row.dataSource === 'MAKEUP') return '手工补签'
  if (row.dataSource === 'EXTERNAL') return '数据中台'
  return row.dataSource || '—'
}

const businessStatusLabel = (row: DutyAttendance) =>
  row.businessStatus ||
  attendanceLabels[row.attendanceStatus as DutyAttendance['attendanceStatus']]

function matrixLabels(rows: DutyAttendance[]) {
  return [
    ...new Set(
      rows
        .filter(matches)
        .map((row) => {
          const label =
            row.businessStatus ||
            attendanceLabels[row.attendanceStatus as DutyAttendance['attendanceStatus']]
          // 月度矩阵单元格较窄：长文案用简称，避免折成两行
          return label === '无打卡记录' ? '未打卡' : label
        }),
    ),
  ]
}

const sourceResultText = computed(() => {
  const status = sourceStatus.value?.lastStatus
  if (status === 'SUCCESS') return '成功'
  if (status === 'PARTIAL') return '部分成功'
  if (status === 'FAILED') return '失败'
  return '—'
})

function goImport() {
  void router.push('/config?tab=integration')
}

const dateTime = (value: string | null) => formatDateTime(value)
const clock = (value: string | null) => value?.slice(11, 16) || '—'
const rowKey = (row: DutyAttendance) =>
  row.attendanceId == null ? `plan:${row.plannedKey}` : `source:${row.attendanceId}`
const statusType = (row: DutyAttendance) => {
  if (row.appealPassed === 1 || row.makeupFlag === 1) return 'success'
  return row.attendanceStatus === 'NORMAL'
    ? 'success'
    : row.attendanceStatus === 'ABSENT'
      ? 'danger'
      : ['LATE', 'EARLY'].includes(row.attendanceStatus)
        ? 'warning'
        : 'info'
}
const canMakeupPlanned = (row: DutyAttendance) =>
  canMakeup.value &&
  row.attendanceId == null &&
  row.attendanceStatus === 'NOT_SYNCED' &&
  row.businessStatus === '无打卡记录' &&
  Boolean(row.plannedKey)
const mayAppeal = (row: DutyAttendance) =>
  canApply.value &&
  !auth.readOnly &&
  row.attendanceId != null &&
  row.appealPassed !== 1 &&
  row.makeupFlag !== 1 &&
  row.userId === auth.userInfo?.user.userId &&
  row.orgId === auth.userInfo?.user.orgId &&
  isAttendanceException(row)

function openHandle(row: DutyAttendance) {
  handling.value = row
  remark.value = ''
}

async function openMakeup(row: DutyAttendance) {
  if (!canMakeup.value) return
  if (row.attendanceId == null && !canMakeupPlanned(row)) return
  const result = await ElMessageBox.prompt('填写补签说明（例如：现场核实已到岗）', '补签', {
    inputPattern: /\S+/,
    inputErrorMessage: '请填写补签说明',
    confirmButtonText: '确认补签',
  }).catch(() => undefined)
  if (!result) return
  const text = result.value.trim()
  try {
    if (row.attendanceId != null) {
      await makeupAttendance(row.attendanceId, text)
    } else if (row.plannedKey) {
      await makeupPlannedAttendance(row.plannedKey, row.attendanceDate, text)
    }
    ElMessage.success('补签已记录')
    await load()
    if (cell.value)
      cell.value.rows = cell.value.rows.map(
        (old) =>
          records.value.find(
            (item) =>
              rowKey(item) === rowKey(old) ||
              (old.attendanceId == null &&
                item.userId === old.userId &&
                item.attendanceDate === old.attendanceDate &&
                item.scheduledStart === old.scheduledStart),
          ) ?? old,
      )
  } catch {
    /* Request interceptor displays the error. */
  }
}

async function openAssessment() {
  assessmentVisible.value = true
  assessmentMonth.value = month.value
  await loadAssessment()
}

/** 申请审批/销假后刷新考勤主表；考核汇总仅在有权限且弹窗打开时才拉取，避免普通值班员销假报 403。 */
async function onApplicationChanged() {
  await load()
  if (canAssess.value && assessmentVisible.value) await loadAssessment()
}

/** 考核达标线取后端下发的机构配置，未下发时按 95% 兜底。 */
const passRateText = computed(() => {
  const configured = assessmentRows.value.find((row) => row.passRate != null)?.passRate
  const value = Number(configured ?? 95)
  return `${Number.isFinite(value) ? value.toFixed(1) : '95.0'}%`
})

async function loadAssessment() {
  assessmentLoading.value = true
  try {
    assessmentRows.value = await getAttendanceAssessment(assessmentMonth.value)
  } catch {
    assessmentRows.value = []
  } finally {
    assessmentLoading.value = false
  }
}

type AssessmentStatus = AttendanceAssessment['assessmentStatus']

function resolvedAssessmentStatus(row: AttendanceAssessment): AssessmentStatus {
  if (row.assessmentStatus) return row.assessmentStatus
  if (row.attendanceRate == null) return 'PENDING'
  return row.pass ? 'PASS' : 'FAIL'
}

function assessmentLabel(row: AttendanceAssessment) {
  const status = resolvedAssessmentStatus(row)
  if (status === 'PASS') return '达标'
  if (status === 'FAIL') return '未达标'
  return '待统计'
}

function assessmentTagType(row: AttendanceAssessment): 'success' | 'danger' | 'info' {
  const status = resolvedAssessmentStatus(row)
  if (status === 'PASS') return 'success'
  if (status === 'FAIL') return 'danger'
  return 'info'
}

function formatAssessmentRate(rate: number | null) {
  return rate == null ? '—' : `${rate}%`
}

function exportAssessment() {
  const header = ['人员', '机构', '应出勤', '正常', '迟到', '早退', '缺勤', '请假', '无打卡', '出勤率', '考核']
  const lines = assessmentRows.value.map((row) => [
    row.nickName,
    row.orgName,
    row.expected,
    row.normal,
    row.late,
    row.early,
    row.absent,
    row.leave,
    row.unrecorded,
    formatAssessmentRate(row.attendanceRate),
    assessmentLabel(row),
  ])
  const csv = [header, ...lines]
    .map((line) => line.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
    .join('\r\n')
  downloadBlob(new globalThis.Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }), `考勤考核-${assessmentMonth.value}.csv`)
}

async function handle() {
  const id = handling.value?.attendanceId
  if (id == null || !canHandle.value || !remark.value.trim()) return
  const scope = auth.scopeVersion
  saving.value = true
  try {
    await handleAttendanceException(id, remark.value.trim())
    if (scope !== auth.scopeVersion) return
    ElMessage.success('考勤异常已处理')
    handling.value = undefined
    await load()
    if (cell.value)
      cell.value.rows = cell.value.rows.map(
        (old) => records.value.find((row) => rowKey(row) === rowKey(old)) ?? old,
      )
  } catch {
    /* Request interceptor displays the error. */
  } finally {
    saving.value = false
  }
}

async function openLogs() {
  const scope = auth.scopeVersion
  showLogs.value = true
  logsLoading.value = true
  logs.value = []
  try {
    const result = await getAttendanceSyncLogs()
    if (scope === auth.scopeVersion) logs.value = result
  } catch {
    /* Request interceptor displays the error. */
  } finally {
    if (scope === auth.scopeVersion) logsLoading.value = false
  }
}

function exportCurrent() {
  const rows = [
    ['日期', '机构', '人员', '工号', '班次', '状态', '签到', '签退', '工时（分钟）', '数据来源'],
    ...filtered.value.map((row) => [
      row.attendanceDate,
      row.orgName,
      row.nickName,
      row.externalEmployeeNo,
      row.shiftName,
      businessStatusLabel(row),
      dateTime(row.checkInTime),
      dateTime(row.checkOutTime),
      row.workMinutes,
      sourceLabel(row),
    ]),
  ]
  const csv = rows
    .map((row) =>
      row
        .map((value) => {
          const text = String(value ?? '')
          return `"${(/^(\s*[=+\-@]|[\r\n\t])/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`
        })
        .join(','),
    )
    .join('\r\n')
  downloadBlob(new globalThis.Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }), `考勤明细-${selectedPeriod.value}.csv`)
}
</script>

<template>
  <section class="attendance-page app-page--fixed">
    <AppPageHeader title="考勤管理">
      <template #tabs>
        <el-radio-group v-model="mode" aria-label="考勤视图">
          <el-radio-button value="daily">日明细</el-radio-button>
          <el-radio-button value="month">月度矩阵</el-radio-button>
        </el-radio-group>
      </template>
      <template #meta>
        <span v-if="auth.includeChildren" class="scope">含下级（只读）</span>
      </template>
      <template #actions>
        <el-dropdown
          v-if="canSync || canImportAttendance"
          trigger="click"
        >
          <el-button>更多<el-icon class="el-icon--right" aria-hidden="true"><ArrowDown /></el-icon></el-button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item v-if="canSync" :icon="Clock" @click="openLogs">同步记录</el-dropdown-item>
              <el-dropdown-item v-if="canImportAttendance" :icon="Upload" @click="goImport">导入打卡数据</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
        <el-button
          v-if="auth.hasPermission('emg:duty:attendance:registry:list')"
          :icon="Collection"
          @click="registry?.open()"
          >人员与设备</el-button
        >
        <el-button
          v-if="Boolean(auth.user)"
          type="primary"
          :icon="Tickets"
          @click="applications?.open()"
          >申请中心</el-button
        >
      </template>
    </AppPageHeader>
    <ReadOnlyAlert v-if="auth.readOnly" />

    <!-- 单行紧凑工作条：数据来源 + 考勤汇总 + 导入入口 -->
    <div class="attendance-workbar">
      <span class="source-label">考勤数据来源</span>
      <b>{{ sourceStatus?.provider || '物联中台' }}</b>
      <span v-if="sourceStatus?.lastSyncTime" class="source-sync">
        最近同步 {{ formatDateTime(sourceStatus.lastSyncTime) }} · {{ sourceResultText }}
      </span>
      <span v-else class="source-empty">尚未收到同步数据，请等待物联中台推送或导入打卡数据</span>
      <div class="workbar-metrics" aria-label="考勤汇总">
        <span
          v-for="stat in summary"
          :key="stat.label"
          class="summary-stat"
          :class="{
            'summary-stat--attention': stat.tone === 'danger',
            'summary-stat--warning': stat.tone === 'warning',
            'summary-stat--muted': stat.tone === 'muted',
          }"
        >
          <span>{{ stat.label }}</span><strong>{{ loading || failed ? '—' : stat.value }}</strong>
        </span>
      </div>
    </div>

    <div class="app-page__body">
      <AppWorkspaceCard :padded="false">
        <template #toolbar>
          <AppFilterBar actions-end>
            <el-date-picker
              v-if="mode === 'daily'"
              v-model="date"
              type="date"
              value-format="YYYY-MM-DD"
              :clearable="false"
              aria-label="考勤日期"
            />
            <el-date-picker
              v-else
              v-model="month"
              type="month"
              format="YYYY 年 MM 月"
              value-format="YYYY-MM"
              :clearable="false"
              aria-label="考勤月份"
            />
            <el-select
              v-model="filter"
              class="status-filter"
              placeholder="全部状态"
              aria-label="考勤状态"
            >
              <el-option label="全部状态" value="" />
              <el-option label="仅看异常" value="EXCEPTION" />
              <el-option
                v-for="(label, value) in attendanceLabels"
                :key="value"
                :label="label"
                :value="value"
              />
            </el-select>
            <el-checkbox v-if="filter === 'EXCEPTION'" v-model="includeHandled">含已处理</el-checkbox>
            <template #actions>
              <el-button
                v-if="auth.hasPermission('emg:duty:attendance:export')"
                :icon="Download"
                :disabled="!filtered.length"
                @click="exportCurrent"
                >导出明细</el-button
              >
              <el-button v-if="canAssess" :icon="TrendCharts" @click="openAssessment"
                >考核汇总</el-button
              >
              <el-button
                :icon="Refresh"
                circle
                title="刷新"
                aria-label="刷新"
                :loading="loading"
                @click="load"
              />
            </template>
          </AppFilterBar>
        </template>

      <div class="attendance-table-wrap">
      <el-table
        v-if="mode === 'daily'"
        v-loading="loading"
        :data="pagedFiltered"
        :row-key="rowKey"
        height="100%"
      >
        <el-table-column prop="nickName" label="人员" min-width="100" />
        <el-table-column prop="orgName" label="机构" min-width="140" show-overflow-tooltip />
        <el-table-column prop="shiftName" label="班次" min-width="95" />
        <el-table-column label="计划时间" width="135"
          ><template #default="{ row }"
            >{{ clock(row.scheduledStart) }} 至 {{ clock(row.scheduledEnd) }}</template
          ></el-table-column
        >
        <el-table-column label="签到 / 签退" width="135"
          ><template #default="{ row }"
            >{{ clock(row.checkInTime) }} / {{ clock(row.checkOutTime) }}</template
          ></el-table-column
        >
        <el-table-column label="状态" width="95" align="center"><template #default="{ row }"
            ><AppStatusTag :status="businessStatusLabel(row)" :type="statusType(row)" /></template
          ></el-table-column
        >
        <el-table-column label="来源" width="92">
          <template #default="{ row }">{{ sourceLabel(row) }}</template>
        </el-table-column>
        <el-table-column label="异常处理" min-width="135" fixed="right" align="center">
          <template #default="{ row }">
            <el-tooltip
              v-if="row.makeupFlag === 1"
              :content="row.exceptionRemark || '已补签'"
              ><span>已补签</span></el-tooltip
            >
            <el-tooltip
              v-else-if="row.appealPassed === 1"
              :content="row.exceptionRemark || '申诉通过'"
              ><span>申诉通过</span></el-tooltip
            >
            <el-button
              v-else-if="canMakeupPlanned(row)"
              type="primary"
              link
              @click="openMakeup(row)"
              >补签</el-button
            >
            <span v-else-if="!isAttendanceException(row)" class="scope">—</span>
            <el-tooltip
              v-else-if="row.exceptionHandled === 1"
              :content="row.exceptionRemark || '已处理'"
              ><span>已处理</span></el-tooltip
            >
            <template v-else>
              <el-button v-if="canHandle" type="primary" link @click="openHandle(row)"
                >处理</el-button
              >
              <el-button v-if="canMakeup" type="primary" link @click="openMakeup(row)"
                >补签</el-button
              >
              <span v-if="!canHandle && !canMakeup">待处理</span>
            </template>
            <el-button v-if="mayAppeal(row)" type="primary" link @click="applications?.open(row)"
              >申诉</el-button
            >
          </template>
        </el-table-column>
        <template #empty>
          <AppEmptyState
            compact
            :description="failed ? '数据加载失败，请刷新' : '没有符合条件的考勤记录'"
          />
        </template>
      </el-table>

      <el-table
        v-else
        v-loading="loading"
        :data="matrix"
        row-key="key"
        height="100%"
      >
        <el-table-column fixed label="人员 / 机构" width="176"
          ><template #default="{ row }"
            ><strong>{{ row.nickName }}</strong
            ><span class="matrix-org">{{ row.orgName }}</span></template
          ></el-table-column
        >
        <el-table-column fixed label="出勤率" width="85" align="center"
          ><template #default="{ row }">{{
            formatAttendanceRate(row.records)
          }}</template></el-table-column
        >
        <el-table-column
          v-for="day in dates"
          :key="day"
          :label="day.slice(-2)"
          width="73"
          align="center"
        >
          <template #default="{ row }">
            <button
              v-if="row.days[day]?.some(matches)"
              type="button"
              class="matrix-cell"
              :aria-label="`${row.nickName} ${day} 明细`"
              @click="cell = { title: row.nickName, date: day, rows: row.days[day] }"
            >
              <span
                v-for="label in matrixLabels(row.days[day])"
                :key="label"
                class="tone-info"
                >{{ label }}</span
              >
              <small v-if="row.days[day].length > 1">{{ row.days[day].length }} 班</small>
            </button>
            <span v-else class="scope">·</span>
          </template>
        </el-table-column>
        <template #empty>
          <AppEmptyState
            compact
            :description="failed ? '数据加载失败，请刷新' : '没有符合条件的考勤记录'"
          />
        </template>
      </el-table>
      </div>
        <template #footer>
          <AppPagination
            v-if="mode === 'daily'"
            v-model:page="attendancePage"
            v-model:page-size="attendancePageSize"
            :total="filtered.length"
          >
            共 {{ filtered.length }} 条明细 · {{ rateHint }}
          </AppPagination>
          <template v-else>
            <span>{{ matrix.length }} 人</span><span>{{ rateHint }}</span>
          </template>
        </template>
      </AppWorkspaceCard>
    </div>

    <el-dialog
      :model-value="!!cell"
      :title="`考勤明细：${cell?.title || ''} · ${cell?.date || ''}`"
      width="min(800px, 94vw)"
      @close="cell = undefined"
    >
      <el-table :data="cell?.rows || []" :row-key="rowKey">
        <el-table-column prop="shiftName" label="班次" min-width="100" />
        <el-table-column label="签到" min-width="145"
          ><template #default="{ row }">{{ dateTime(row.checkInTime) }}</template></el-table-column
        >
        <el-table-column label="签退" min-width="145"
          ><template #default="{ row }">{{ dateTime(row.checkOutTime) }}</template></el-table-column
        >
        <el-table-column label="状态" width="90" align="center"><template #default="{ row }">{{ businessStatusLabel(row) }}</template></el-table-column
        >
        <el-table-column label="来源" width="92">
          <template #default="{ row }">{{ sourceLabel(row) }}</template>
        </el-table-column>
        <el-table-column label="操作" min-width="100" fixed="right" align="center"><template #default="{ row }">
            <el-button
              v-if="canHandle && row.exceptionHandled !== 1 && isAttendanceException(row)"
              link
              type="primary"
              @click="openHandle(row)"
              >处理</el-button
            >
            <el-button
              v-if="
                canMakeupPlanned(row) ||
                (canMakeup && row.exceptionHandled !== 1 && isAttendanceException(row))
              "
              link
              type="primary"
              @click="openMakeup(row)"
              >补签</el-button
            >
            <el-button v-if="mayAppeal(row)" link type="primary" @click="applications?.open(row)"
              >申诉</el-button
            >
          </template></el-table-column
        >
      </el-table>
    </el-dialog>

    <el-dialog
      :model-value="!!handling"
      title="处理考勤异常"
      width="min(480px, 94vw)"
      :close-on-click-modal="false"
      @close="handling = undefined"
    >
      <el-form label-position="top"
        ><el-form-item label="处理说明" required
          ><el-input
            v-model="remark"
            type="textarea"
            :rows="4"
            maxlength="500"
            show-word-limit /></el-form-item
      ></el-form>
      <template #footer
        ><el-button @click="handling = undefined">取消</el-button
        ><el-button
          type="primary"
          :disabled="!remark.trim() || !canHandle"
          :loading="saving"
          @click="handle"
          >确认处理</el-button
        ></template
      >
    </el-dialog>

    <el-dialog v-model="showLogs" title="全局考勤同步记录" width="min(900px, 94vw)">
      <el-table
        v-loading="logsLoading"
        :data="logs"
        row-key="syncLogId"
        max-height="440"
      >
        <el-table-column prop="batchNo" label="批次" min-width="150" show-overflow-tooltip />
        <el-table-column label="来源" width="90">
          <template #default="{ row }">{{
            row.source === 'DEMO'
              ? '站内同步'
              : row.source === 'IMPORT'
                ? '手工导入'
                : '外部同步'
          }}</template>
        </el-table-column>
        <el-table-column prop="successCount" label="成功" width="80" />
        <el-table-column prop="failedCount" label="失败" width="80" />
        <el-table-column label="同步时间" width="170"
          ><template #default="{ row }">{{ dateTime(row.syncTime) }}</template></el-table-column
        >
        <el-table-column prop="message" label="同步说明" min-width="190" show-overflow-tooltip />
        <template #empty>
          <AppEmptyState compact description="暂无同步记录" />
        </template>
      </el-table>
    </el-dialog>

    <el-dialog v-model="assessmentVisible" title="月度出勤考核汇总" width="min(1000px, 96vw)">
      <div class="assessment-tools">
        <el-date-picker
          v-model="assessmentMonth"
          type="month"
          value-format="YYYY-MM"
          :clearable="false"
          @change="loadAssessment"
        />
        <el-button :icon="Refresh" :loading="assessmentLoading" circle title="刷新" aria-label="刷新" @click="loadAssessment" />
        <el-button :icon="Download" :disabled="!assessmentRows.length" @click="exportAssessment"
          >导出考核</el-button
        >
        <span class="scope">达标线：出勤率不低于 {{ passRateText }}</span>
      </div>
      <el-table
        v-loading="assessmentLoading"
        :data="assessmentRows"
        row-key="userId"
        max-height="480"
      >
        <el-table-column prop="nickName" label="人员" width="110" />
        <el-table-column prop="orgName" label="机构" min-width="140" show-overflow-tooltip />
        <el-table-column prop="expected" label="应出勤" width="80" />
        <el-table-column prop="normal" label="正常" width="70" />
        <el-table-column prop="late" label="迟到" width="70" />
        <el-table-column prop="early" label="早退" width="70" />
        <el-table-column prop="absent" label="缺勤" width="70" />
        <el-table-column prop="leave" label="请假" width="70" />
        <el-table-column prop="unrecorded" label="无打卡" width="70" />
        <el-table-column label="出勤率" width="90"
          ><template #default="{ row }">{{ formatAssessmentRate(row.attendanceRate) }}</template></el-table-column
        >
        <el-table-column label="考核" width="90">
          <template #default="{ row }">
            <AppStatusTag :status="assessmentLabel(row)" :type="assessmentTagType(row)" />
          </template>
        </el-table-column>
        <template #empty>
          <AppEmptyState compact description="该月暂无考勤数据" />
        </template>
      </el-table>
    </el-dialog>

    <AttendanceApplications ref="applications" @changed="onApplicationChanged" />
    <AttendanceRegistry ref="registry" />
  </section>
</template>

<style scoped>
.attendance-page {
  gap: var(--space-3);
}
/* 单行紧凑工作条：数据来源 + 汇总指标 + 导入 */
.attendance-workbar {
  display: flex;
  flex: 0 0 auto;
  height: 44px;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  overflow: hidden;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow);
  color: var(--ink-3);
  font-size: 12.5px;
}
.attendance-workbar > b {
  color: var(--ink-2);
  font-weight: 600;
}
.source-label {
  flex: 0 0 auto;
  color: var(--ink-4);
}
.source-sync {
  flex: 0 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.source-empty {
  flex: 0 1 auto;
  overflow: hidden;
  color: var(--warning, var(--warning));
  text-overflow: ellipsis;
  white-space: nowrap;
}
.workbar-metrics {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: center;
  justify-content: flex-end;
  overflow: hidden;
}
.assessment-tools {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}
.scope,
.matrix-org {
  color: var(--ink-4);
  font-size: 12px;
}
.summary-stat {
  display: inline-flex;
  height: 26px;
  flex: 0 0 auto;
  align-items: baseline;
  gap: 6px;
  padding: 0 12px;
  border-left: 1px solid var(--line-2);
  white-space: nowrap;
}
.summary-stat span {
  color: var(--ink-3);
  font-size: 12px;
}
.summary-stat strong {
  color: var(--ink);
  font-family: var(--num-font);
  font-size: 17px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}
.summary-stat--attention strong {
  color: var(--danger);
}
.summary-stat--warning strong {
  color: var(--warning, var(--warning));
}
.summary-stat--muted strong,
.summary-stat--muted span {
  color: var(--ink-4);
}
.summary-stat--muted strong {
  font-weight: 500;
}
.attendance-table-toolbar {
  padding: 10px 16px 0;
}

.attendance-table-wrap {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.matrix-org {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.matrix-cell {
  display: flex;
  min-height: 26px;
  flex-wrap: nowrap;
  gap: 2px;
  justify-content: center;
  align-items: center;
  width: 100%;
  padding: 2px 0;
  border: 0;
  border-radius: 3px;
  background: transparent;
  font-size: 12px;
  cursor: pointer;
}

.matrix-cell > span {
  white-space: nowrap;
}
.matrix-cell:hover,
.matrix-cell:focus-visible {
  background: var(--hover);
}
.matrix-cell small {
  color: var(--ink-3);
  white-space: nowrap;
}
.tone-success {
  color: var(--success-ink);
}
.tone-warning {
  color: var(--warning-ink);
}
.tone-danger {
  color: var(--danger-ink);
}
.tone-info {
  color: var(--ink-3);
}
</style>
