<script setup lang="ts">
import { formatDateTime } from '@/utils/format'
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Refresh } from '@element-plus/icons-vue'
import {
  getAttendanceApplications,
  reviewAttendanceApplication,
  submitAttendanceApplication,
  revokeAttendanceApplication,
  withdrawAttendanceApplication,
} from '@/api/dutyAttendance'
import { useAuthStore } from '@/stores/auth'
import AppApprovalPanel from '@/components/common/AppApprovalPanel.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import type {
  AttendanceApplication,
  AttendanceApplicationStatus,
  AttendanceApplicationType,
  DutyAttendance,
} from '@/types/dutyAttendance'

const emit = defineEmits<{ changed: [] }>()
const auth = useAuthStore()
const currentMonth = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date()).slice(0, 7)
const typeLabels: Record<AttendanceApplicationType, string> = {
  APPEAL: '考勤申诉',
  LEAVE: '请假',
  OVERTIME: '加班',
}
const statusLabels: Record<AttendanceApplicationStatus, string> = {
  PENDING: '待审批',
  APPROVED: '已通过',
  REJECTED: '已驳回',
  WITHDRAWN: '已撤销',
  CANCELLED: '已销假',
}
const visible = ref(false)
const team = ref(false)
const month = ref(currentMonth())
const status = ref('')
const rows = ref<AttendanceApplication[]>([])
const loading = ref(false)
const failed = ref(false)
const formOpen = ref(false)
const kind = ref<AttendanceApplicationType>('LEAVE')
const appeal = ref<DutyAttendance>()
const start = ref('')
const end = ref('')
const reason = ref('')
const detail = ref<AttendanceApplication>()
const reviewRemark = ref('')
const saving = ref(false)
const userId = computed(() => auth.userInfo?.user.userId)
const canApply = computed(() => Boolean(auth.user) && !auth.readOnly)
const canApprove = computed(() => auth.hasPermission('emg:duty:attendance:approve'))
const maySubmit = computed(
  () =>
    canApply.value && !auth.readOnly && auth.userInfo?.user.orgId === auth.userInfo?.currentOrgId,
)
const filtered = computed(() =>
  status.value ? rows.value.filter((row) => row.status === status.value) : rows.value,
)
const time = (value: string | null) => formatDateTime(value)

let generation = 0
async function load() {
  const request = ++generation
  loading.value = true
  failed.value = false
  rows.value = []
  try {
    const data = await getAttendanceApplications(team.value, month.value)
    if (request === generation) rows.value = data
  } catch {
    if (request === generation) failed.value = true
  } finally {
    if (request === generation) loading.value = false
  }
}

watch([visible, team, month], () => {
  if (visible.value) void load()
  else generation++
})
watch(
  () => auth.scopeVersion,
  () => {
    visible.value = false
    formOpen.value = false
    detail.value = undefined
    rows.value = []
    generation++
  },
)

function open(record?: DutyAttendance, options?: { team?: boolean; status?: AttendanceApplicationStatus | '' }) {
  visible.value = true
  team.value =
    options?.team !== undefined
      ? options.team && canApprove.value
      : !canApply.value && canApprove.value
  month.value = currentMonth()
  status.value = options?.status ?? ''
  if (record) startForm(record)
}
defineExpose({ open })

function startForm(record?: DutyAttendance) {
  if (!maySubmit.value) return
  appeal.value = record
  kind.value = record ? 'APPEAL' : 'LEAVE'
  start.value = ''
  end.value = ''
  reason.value = ''
  formOpen.value = true
}

async function submit() {
  if (!maySubmit.value || saving.value || !reason.value.trim()) return
  if (
    kind.value === 'APPEAL'
      ? !appeal.value?.attendanceId
      : !start.value || !end.value || end.value <= start.value
  ) {
    ElMessage.warning(kind.value === 'APPEAL' ? '请从本人异常记录发起申诉' : '请选择有效的起止时间')
    return
  }
  const scope = auth.scopeVersion
  saving.value = true
  try {
    const createdId = await submitAttendanceApplication({
      type: kind.value,
      reason: reason.value.trim(),
      ...(kind.value === 'APPEAL'
        ? { attendanceId: appeal.value!.attendanceId! }
        : { startTime: start.value, endTime: end.value }),
    })
    if (scope !== auth.scopeVersion) return
    formOpen.value = false
    const changesPeriod = team.value || month.value !== currentMonth()
    team.value = false
    month.value = currentMonth()
    status.value = ''
    if (!changesPeriod) await load()
    const created = rows.value.find((item) => item.applicationId === createdId)
    ElMessage.success(created?.status === 'APPROVED' ? '申请已提交并免审通过' : '申请已提交')
    if (created?.status === 'APPROVED') emit('changed')
  } catch {
    /* Request interceptor displays the error. */
  } finally {
    saving.value = false
  }
}

function openDetail(row: AttendanceApplication) {
  detail.value = row
  reviewRemark.value = ''
}

function mayReview(row: AttendanceApplication) {
  return (
    !!canApprove.value &&
    !auth.readOnly &&
    row.orgId === auth.userInfo?.currentOrgId &&
    row.status === 'PENDING'
  )
}

function mayRevoke(row: AttendanceApplication) {
  return (
    !auth.readOnly &&
    row.orgId === auth.userInfo?.currentOrgId &&
    row.applicationType === 'LEAVE' &&
    row.status === 'APPROVED' &&
    !!row.endTime &&
    new Date(row.endTime) > new Date() &&
    (row.applicantId === userId.value || canApprove.value)
  )
}

function mayWithdraw(row: AttendanceApplication) {
  return (
    canApply.value &&
    !auth.readOnly &&
    row.orgId === auth.userInfo?.currentOrgId &&
    row.applicantId === userId.value &&
    row.status === 'PENDING'
  )
}

async function revoke(row: AttendanceApplication) {
  if (saving.value || !mayRevoke(row)) return
  try {
    await ElMessageBox.confirm(
      `确认撤销 ${row.applicantName || '本人'} 的请假？对应班次考勤会恢复为未同步。`,
      '销假确认',
      { type: 'warning' },
    )
  } catch {
    return
  }
  saving.value = true
  try {
    await revokeAttendanceApplication(row.applicationId)
    ElMessage.success('已销假')
    detail.value = undefined
    await load()
    emit('changed')
  } catch {
    ElMessage.error('销假失败')
  } finally {
    saving.value = false
  }
}

async function update(decision: 'APPROVED' | 'REJECTED' | 'WITHDRAWN') {
  const row = detail.value
  if (!row || saving.value || !(decision === 'WITHDRAWN' ? mayWithdraw(row) : mayReview(row)))
    return
  const scope = auth.scopeVersion
  const remark = reviewRemark.value.trim()
  if (decision === 'REJECTED' && !remark) {
    ElMessage.warning('请填写驳回原因')
    return
  }
  if (decision === 'WITHDRAWN') {
    try {
      await ElMessageBox.confirm('撤销后该申请不再进入审批，确认撤销？', '撤销申请', {
        type: 'warning',
      })
    } catch {
      return
    }
    if (scope !== auth.scopeVersion || saving.value) return
  }
  saving.value = true
  try {
    if (decision === 'WITHDRAWN') await withdrawAttendanceApplication(row.applicationId)
    else await reviewAttendanceApplication(row.applicationId, decision, remark)
    if (scope !== auth.scopeVersion) return
    detail.value = undefined
    await load()
    const updated = rows.value.find((item) => item.applicationId === row.applicationId)
    if (decision === 'APPROVED' && updated?.status === 'PENDING') {
      ElMessage.success('当前节点已通过，已流转至下一审批节点')
    } else {
      ElMessage.success(statusLabels[decision])
    }
    emit('changed')
  } catch {
    /* Request interceptor displays the error. */
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <el-drawer v-model="visible" title="考勤申请中心" size="var(--drawer-lg)">
    <AppFilterBar actions-end>
      <el-radio-group
        v-if="canApprove && canApply"
        v-model="team"
        class="app-pill-tabs"
        aria-label="申请范围"
      >
        <el-radio-button :value="false">我的申请</el-radio-button>
        <el-radio-button :value="true">机构审批</el-radio-button>
      </el-radio-group>
      <el-date-picker
        v-model="month"
        class="month-filter"
        type="month"
        value-format="YYYY-MM"
        :clearable="false"
        aria-label="提交月份"
      />
      <el-select v-model="status" aria-label="审批状态">
        <el-option label="全部状态" value="" />
        <el-option
          v-for="(label, value) in statusLabels"
          :key="value"
          :label="label"
          :value="value"
        />
      </el-select>
      <template #actions>
        <el-button v-if="maySubmit && !team" type="primary" @click="startForm()">发起申请</el-button>
        <el-button :icon="Refresh" circle title="刷新" aria-label="刷新" :loading="loading" @click="load" />
      </template>
    </AppFilterBar>
    <p class="application-note">
      按提交月份查看。考勤申诉从本人考勤异常记录发起；审批留痕，不改写外部打卡。
    </p>
    <el-table
      v-loading="loading"
      :data="filtered"
      row-key="applicationId"
    >
      <el-table-column label="类型" width="98"
        ><template #default="{ row }">{{
          typeLabels[row.applicationType as AttendanceApplicationType]
        }}</template></el-table-column
      >
      <el-table-column v-if="team" prop="applicantName" label="申请人" min-width="90" />
      <el-table-column
        v-if="team"
        prop="orgName"
        label="机构"
        min-width="120"
        show-overflow-tooltip
      />
      <el-table-column label="提交时间" width="156"
        ><template #default="{ row }">{{ time(row.createTime) }}</template></el-table-column
      >
      <el-table-column label="状态" width="94" align="center"><template #default="{ row }">{{
          statusLabels[row.status as AttendanceApplicationStatus]
        }}</template></el-table-column
      >
      <el-table-column label="操作" width="78" fixed="right" align="center"><template #default="{ row }"
          ><el-button link type="primary" @click="openDetail(row)">{{
            mayReview(row) ? '审批' : '查看'
          }}</el-button></template
        ></el-table-column
      >
      <template #empty>
        <AppEmptyState
          compact
          :description="failed ? '数据加载失败，请刷新' : '暂无符合条件的申请'"
        />
      </template>
    </el-table>
  </el-drawer>

  <el-dialog
    v-model="formOpen"
    title="发起考勤申请"
    width="min(510px, 94vw)"
    :close-on-click-modal="false"
    append-to-body
  >
    <el-form label-position="top">
      <el-form-item label="申请类型">
        <el-radio-group v-if="!appeal" v-model="kind"
          ><el-radio-button value="LEAVE">请假</el-radio-button
          ><el-radio-button value="OVERTIME">加班</el-radio-button></el-radio-group
        >
        <span v-else
          >考勤申诉 · {{ appeal.attendanceDate }} · {{ appeal.shiftName || '未标记班次' }}</span
        >
      </el-form-item>
      <template v-if="!appeal">
        <el-form-item label="开始时间" required
          ><el-date-picker v-model="start" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss"
        /></el-form-item>
        <el-form-item label="结束时间" required
          ><el-date-picker v-model="end" type="datetime" value-format="YYYY-MM-DDTHH:mm:ss"
        /></el-form-item>
      </template>
      <el-form-item label="申请原因" required
        ><el-input v-model="reason" type="textarea" :rows="4" maxlength="1000" show-word-limit
      /></el-form-item>
    </el-form>
    <template #footer
      ><el-button @click="formOpen = false">取消</el-button
      ><el-button
        type="primary"
        :loading="saving"
        :disabled="!reason.trim() || !maySubmit"
        @click="submit"
        >提交申请</el-button
      ></template
    >
  </el-dialog>

  <el-dialog
    :model-value="!!detail"
    title="申请详情"
    width="min(560px, 94vw)"
    :close-on-click-modal="false"
    append-to-body
    @close="detail = undefined"
  >
    <template v-if="detail">
      <el-descriptions :column="1" border>
        <el-descriptions-item label="类型 / 状态"
          >{{ typeLabels[detail.applicationType] }} /
          {{ statusLabels[detail.status] }}</el-descriptions-item
        >
        <el-descriptions-item label="申请人"
          >{{ detail.applicantName || '—' }} · {{ detail.orgName || '—' }}</el-descriptions-item
        >
        <el-descriptions-item label="提交时间">{{ time(detail.createTime) }}</el-descriptions-item>
        <el-descriptions-item v-if="detail.attendanceId" label="关联考勤"
          >记录 #{{ detail.attendanceId }}</el-descriptions-item
        >
        <el-descriptions-item v-else label="起止时间"
          >{{ time(detail.startTime) }} 至 {{ time(detail.endTime) }}</el-descriptions-item
        >
        <el-descriptions-item label="申请原因"
          ><span class="reason">{{ detail.reason }}</span></el-descriptions-item
        >
        <el-descriptions-item v-if="detail.reviewedAt" label="审批"
          >{{ detail.reviewerName || '—' }} · {{ time(detail.reviewedAt) }}<br />{{
            detail.reviewRemark || '无附加意见'
          }}</el-descriptions-item
        >
        <el-descriptions-item v-if="detail.withdrawnAt" label="撤销时间">{{
          time(detail.withdrawnAt)
        }}</el-descriptions-item>
      </el-descriptions>
      <div class="approval-block">
        <AppApprovalPanel
          biz-type="ATTENDANCE_APP"
          :biz-id="detail.applicationId"
          :show-actions="false"
        />
      </div>
      <el-form v-if="mayReview(detail)" label-position="top" class="review-form"
        ><el-form-item label="审批意见（驳回时必填）"
          ><el-input
            v-model="reviewRemark"
            type="textarea"
            :rows="3"
            maxlength="1000"
            show-word-limit /></el-form-item
      ></el-form>
    </template>
    <template #footer>
      <el-button @click="detail = undefined">关闭</el-button>
      <el-button
        v-if="detail && mayWithdraw(detail)"
        type="warning"
        :loading="saving"
        @click="update('WITHDRAWN')"
        >撤销申请</el-button
      >
      <el-button
        v-if="detail && mayRevoke(detail)"
        type="danger"
        plain
        :loading="saving"
        @click="revoke(detail)"
        >销假</el-button
      >
      <template v-if="detail && mayReview(detail)">
        <el-button type="danger" plain :loading="saving" @click="update('REJECTED')"
          >驳回</el-button
        >
        <el-button type="primary" :loading="saving" @click="update('APPROVED')">通过</el-button>
      </template>
    </template>
  </el-dialog>
</template>

<style scoped>
.month-filter {
  width: 150px;
}
.application-note {
  color: var(--ink-3);
  font-size: 13px;
}
.review-form {
  margin-top: 16px;
}
.approval-block {
  margin-top: 16px;
}
.reason {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
</style>
