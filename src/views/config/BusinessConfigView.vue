<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Calendar, Check, Clock, Delete, Document, Download, Edit, InfoFilled, Plus, Refresh, Upload } from '@element-plus/icons-vue'
import {
  ElMessage,
  ElMessageBox,
  type FormInstance,
  type FormRules,
  type UploadRequestOptions,
} from 'element-plus'
import {
  addDutyGroup,
  deleteDutyGroup,
  editDutyGroup,
  getDutyGroups,
  getDutyMemberCandidates,
} from '@/api/dutySchedule'
import {
  addDutyShift,
  addDutySpecialDate,
  deleteDutyShift,
  deleteDutySpecialDate,
  downloadDutyShiftTemplate,
  editDutyShift,
  editDutySpecialDate,
  exportDutyShifts,
  getDutyAttendanceRule,
  getDutyShifts,
  getDutySpecialDates,
  importDutyShifts,
  saveDutyAttendanceRule,
} from '@/api/dutyConfig'
import PatrolPlansPanel from './PatrolPlansPanel.vue'
import NoticeRulesPanel from './NoticeRulesPanel.vue'
import PlanSettingsPanel from './PlanSettingsPanel.vue'
import EvalIndicatorPanel from './panels/EvalIndicatorPanel.vue'
import EvalSettingPanel from './panels/EvalSettingPanel.vue'
import ResourceSettingsPanel from './ResourceSettingsPanel.vue'
import TemplatePanel from './TemplatePanel.vue'
import IntegrationPanel from './IntegrationPanel.vue'
import ScheduledJobsPanel from './ScheduledJobsPanel.vue'
import ApprovalFlowsPanel from './ApprovalFlowsPanel.vue'
import { useAuthStore } from '@/stores/auth'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import type { DutyLeaderCandidate, DutyGroup, DutyGroupSaveData } from '@/types/dutySchedule'
import type {
  DutyAttendanceRuleSaveData,
  DutyShift,
  DutyShiftSaveData,
  DutySpecialDate,
  DutySpecialDateSaveData,
} from '@/types/dutyConfig'
import { statusLabel, statusTagType } from '@/utils/system'
import { downloadBlob } from '@/utils/download'

interface ShiftFormData {
  shiftName: string
  startTime: string
  endTime: string
  crossDay: number
  sortOrder: number
  status: number
  remark: string
}

interface SpecialDateFormData {
  specialDate: string
  dateName: string
  dateType: 'WORKDAY' | 'REST'
  status: number
  remark: string
}

interface GroupFormData {
  groupName: string
  leaderId: number | null
  memberIds: number[]
  sortOrder: number
  status: number
  remark: string
}

const authStore = useAuthStore()
const readOnly = computed(() => authStore.readOnly)
const switchingScope = ref(false)
const activeTab = ref<
  | 'shifts'
  | 'rule'
  | 'dates'
  | 'groups'
  | 'patrol'
  | 'notice'
  | 'resource'
  | 'template'
  | 'plan'
  | 'integration'
  | 'scheduler'
  | 'approval'
  | 'evalIndicator'
  | 'evalSetting'
>('shifts')
const route = useRoute()
const router = useRouter()

async function switchToLocal() {
  if (!authStore.userInfo || switchingScope.value) {
    return
  }
  switchingScope.value = true
  try {
    await authStore.switchCurrentOrg(authStore.userInfo.currentOrgId, false)
    ElMessage.success('已切换为本级，可以编辑配置')
  } finally {
    switchingScope.value = false
  }
}
const patrolPlans = ref<InstanceType<typeof PatrolPlansPanel>>()
const noticeRules = ref<InstanceType<typeof NoticeRulesPanel>>()
const planSettings = ref<InstanceType<typeof PlanSettingsPanel>>()
const resourceSettings = ref<InstanceType<typeof ResourceSettingsPanel>>()
const templatePanel = ref<InstanceType<typeof TemplatePanel>>()
const integrationPanel = ref<InstanceType<typeof IntegrationPanel>>()
const scheduledJobsPanel = ref<InstanceType<typeof ScheduledJobsPanel>>()
const approvalFlowsPanel = ref<InstanceType<typeof ApprovalFlowsPanel>>()
const shifts = ref<DutyShift[]>([])
const specialDates = ref<DutySpecialDate[]>([])
const groups = ref<DutyGroup[]>([])
const groupCandidates = ref<DutyLeaderCandidate[]>([])
const groupLoading = ref(false)
const groupSubmitting = ref(false)
const groupVisible = ref(false)
const editingGroup = ref<DutyGroup>()
const groupFormRef = ref<FormInstance>()
const groupForm = reactive<GroupFormData>(createGroupForm())
const shiftLoading = ref(false)
const dateLoading = ref(false)
const ruleLoading = ref(false)
const shiftSubmitting = ref(false)
const shiftImporting = ref(false)
const dateSubmitting = ref(false)
const ruleSubmitting = ref(false)
const shiftVisible = ref(false)
const dateVisible = ref(false)
const editingShift = ref<DutyShift>()
const editingDate = ref<DutySpecialDate>()
const shiftFormRef = ref<FormInstance>()
const dateFormRef = ref<FormInstance>()
const ruleFormRef = ref<FormInstance>()
const shiftForm = reactive<ShiftFormData>(createShiftForm())
const dateForm = reactive<SpecialDateFormData>(createDateForm())
const ruleForm = reactive<DutyAttendanceRuleSaveData>(createRuleForm())

const canEditRule = computed(() => authStore.hasPermission('emg:config:duty:rule:edit'))
const canPlanSetting = computed(() => authStore.hasPermission('plan:setting:edit'))
const currentOrgName = computed(() => authStore.currentOrg?.orgName || '当前机构')

type ConfigGroup = 'duty' | 'resource' | 'plan' | 'integration'
type ConfigTabName =
  | 'shifts'
  | 'rule'
  | 'dates'
  | 'groups'
  | 'patrol'
  | 'notice'
  | 'resource'
  | 'template'
  | 'plan'
  | 'integration'
  | 'scheduler'
  | 'approval'
  | 'evalIndicator'
  | 'evalSetting'

interface ConfigTab {
  name: ConfigTabName
  label: string
  group: ConfigGroup
  perm?: string
  /** 任一权限即可见（与 perm 二选一，优先 perms） */
  perms?: string[]
}

const CONFIG_GROUPS: Array<{ value: ConfigGroup; label: string }> = [
  { value: 'duty', label: '应急值守' },
  { value: 'resource', label: '应急资源' },
  { value: 'plan', label: '预案与评估' },
  { value: 'integration', label: '平台协同' },
]

const CONFIG_TABS: ConfigTab[] = [
  { name: 'shifts', label: '班次设置', group: 'duty' },
  { name: 'rule', label: '值守规则', group: 'duty' },
  { name: 'dates', label: '特殊日期', group: 'duty' },
  { name: 'groups', label: '班组与人员', group: 'duty' },
  { name: 'patrol', label: '巡查计划', group: 'duty' },
  {
    name: 'resource',
    label: '资源与仓库配置',
    group: 'resource',
    perms: [
      'resource:setting:edit',
      'resource:category:edit',
      'resource:warehouse:edit',
      'resource:share:rule',
    ],
  },
  { name: 'plan', label: '预案配置', group: 'plan' },
  {
    name: 'evalIndicator',
    label: '评估指标',
    group: 'plan',
    // 只有编辑权的角色也要能进页签查看，避免与接口口径分裂
    perms: ['eval:indicator:view', 'eval:indicator:edit'],
  },
  {
    name: 'evalSetting',
    label: '评估参数',
    group: 'plan',
    perms: ['eval:setting:view', 'eval:setting:edit'],
  },
  { name: 'notice', label: '通知规则', group: 'integration' },
  {
    name: 'template',
    label: '消息模板',
    group: 'integration',
    perms: ['resource:template:edit', 'resource:setting:edit'],
  },
  {
    name: 'integration',
    label: '外部接入',
    group: 'integration',
    perm: 'emg:config:integration:view',
  },
  {
    name: 'scheduler',
    label: '定时任务',
    group: 'integration',
    perms: ['emg:config:job:view', 'emg:config:job:edit', 'emg:config:job:run'],
  },
  {
    name: 'approval',
    label: '审批流程',
    group: 'integration',
    perms: ['emg:config:view', 'emg:config:approval:edit'],
  },
]

const activeGroup = ref<ConfigGroup>('duty')

function tabAllowed(tab: ConfigTab) {
  if (tab.name === 'plan' && !canPlanSetting.value) return false
  if (tab.perms?.length) return tab.perms.some((perm) => authStore.hasPermission(perm))
  return !tab.perm || authStore.hasPermission(tab.perm)
}

function tabsOf(group: ConfigGroup) {
  return CONFIG_TABS.filter((tab) => tab.group === group && tabAllowed(tab))
}

const groupTabs = computed(() => tabsOf(activeGroup.value))

// 没有任何可访问页签的分组不展示，避免点进去是空的
const visibleGroups = computed(() => CONFIG_GROUPS.filter((group) => tabsOf(group.value).length > 0))

function selectTab(group: ConfigGroup, tab: ConfigTabName) {
  activeGroup.value = group
  activeTab.value = tab
  // 双向同步：点击导航时把 ?tab=xxx 写回地址栏，便于复制/刷新直达
  if (String(route.query.tab || '') !== tab) {
    void router.replace({ query: { ...route.query, tab } })
  }
}

/** 旧链接 ?tab=xxx 100% 兼容：初始化与地址栏变化均直达对应分组项 */
function applyTabFromRoute(raw: unknown) {
  const val = String(Array.isArray(raw) ? raw[0] : raw || '')
  if (!val) return
  const matched = CONFIG_TABS.find((tab) => tab.name === val)
  if (matched && tabAllowed(matched)) {
    activeGroup.value = matched.group
    activeTab.value = matched.name
  }
}

watch(activeGroup, () => {
  const tabs = groupTabs.value
  if (tabs.length && !tabs.some((tab) => tab.name === activeTab.value)) {
    activeTab.value = tabs[0].name
  }
})


const shiftRules: FormRules<ShiftFormData> = {
  shiftName: [
    { required: true, message: '请输入班次名称', trigger: 'blur' },
    { max: 100, message: '班次名称不能超过100个字符', trigger: 'blur' },
  ],
  startTime: [{ required: true, message: '请选择开始时间', trigger: 'change' }],
  endTime: [{ required: true, message: '请选择结束时间', trigger: 'change' }],
  sortOrder: [
    { required: true, type: 'number', min: 0, message: '排序不能小于0', trigger: 'change' },
  ],
}

const dateRules: FormRules<SpecialDateFormData> = {
  specialDate: [{ required: true, message: '请选择日期', trigger: 'change' }],
  dateName: [
    { required: true, message: '请输入日期名称', trigger: 'blur' },
    { max: 100, message: '日期名称不能超过100个字符', trigger: 'blur' },
  ],
  dateType: [{ required: true, message: '请选择日期类型', trigger: 'change' }],
}

const ruleRules: FormRules<DutyAttendanceRuleSaveData> = {
  lateToleranceMinutes: [
    {
      required: true,
      type: 'number',
      min: 0,
      max: 120,
      message: '请输入0-120分钟',
      trigger: 'change',
    },
  ],
  earlyToleranceMinutes: [
    {
      required: true,
      type: 'number',
      min: 0,
      max: 120,
      message: '请输入0-120分钟',
      trigger: 'change',
    },
  ],
  overtimeMonthlyLimit: [
    {
      required: true,
      type: 'number',
      min: 0,
      max: 300,
      message: '请输入0-300小时',
      trigger: 'change',
    },
  ],
}

const groupRules: FormRules<GroupFormData> = {
  groupName: [
    { required: true, message: '请输入班组名称', trigger: 'blur' },
    { max: 100, message: '班组名称不能超过100个字符', trigger: 'blur' },
  ],
  leaderId: [{ required: true, type: 'number', message: '请选择组长', trigger: 'change' }],
  memberIds: [{ required: true, type: 'array', min: 1, message: '请选择组员', trigger: 'change' }],
  sortOrder: [
    { required: true, type: 'number', min: 0, message: '排序不能小于0', trigger: 'change' },
  ],
}

onMounted(() => {
  applyTabFromRoute(route.query.tab)
  void loadShifts()
  void loadRule()
  void loadSpecialDates()
  void loadGroups()
  void loadGroupCandidates()
})

watch(
  () => route.query.tab,
  (value) => applyTabFromRoute(value),
)

function createShiftForm(): ShiftFormData {
  return {
    shiftName: '',
    startTime: '08:00:00',
    endTime: '20:00:00',
    crossDay: 0,
    sortOrder: 0,
    status: 1,
    remark: '',
  }
}

function createDateForm(): SpecialDateFormData {
  return { specialDate: '', dateName: '', dateType: 'REST', status: 1, remark: '' }
}

function createRuleForm(): DutyAttendanceRuleSaveData {
  return {
    lateToleranceMinutes: 10,
    earlyToleranceMinutes: 10,
    overtimeMonthlyLimit: 36,
    reminderEnabled: 1,
    handoverReviewRequired: 0,
    assessmentPassRate: 95,
  }
}

function createGroupForm(): GroupFormData {
  return {
    groupName: '',
    leaderId: null,
    memberIds: [],
    sortOrder: 0,
    status: 1,
    remark: '',
  }
}

async function loadShifts() {
  shiftLoading.value = true
  try {
    shifts.value = await getDutyShifts()
  } catch {
    shifts.value = []
  } finally {
    shiftLoading.value = false
  }
}

async function loadRule() {
  ruleLoading.value = true
  try {
    Object.assign(ruleForm, await getDutyAttendanceRule())
  } catch {
    Object.assign(ruleForm, createRuleForm())
  } finally {
    ruleLoading.value = false
  }
}

async function loadSpecialDates() {
  dateLoading.value = true
  try {
    specialDates.value = await getDutySpecialDates()
  } catch {
    specialDates.value = []
  } finally {
    dateLoading.value = false
  }
}

async function loadGroups() {
  groupLoading.value = true
  try {
    groups.value = await getDutyGroups()
  } catch {
    groups.value = []
  } finally {
    groupLoading.value = false
  }
}

async function loadGroupCandidates() {
  try {
    groupCandidates.value = await getDutyMemberCandidates()
  } catch {
    groupCandidates.value = []
  }
}

const evalIndicatorRef = ref<{ load: () => Promise<void> } | null>(null)
const evalSettingRef = ref<{ load: () => Promise<void> } | null>(null)

async function refreshAll() {
  if (activeTab.value === 'patrol') {
    await patrolPlans.value?.load()
    return
  }
  if (activeTab.value === 'notice') {
    await noticeRules.value?.load()
    return
  }
  if (activeTab.value === 'plan') {
    await planSettings.value?.load()
    return
  }
  if (activeTab.value === 'resource') {
    await resourceSettings.value?.load()
    return
  }
  if (activeTab.value === 'template') {
    await templatePanel.value?.load()
    return
  }
  if (activeTab.value === 'integration') {
    await integrationPanel.value?.load()
    return
  }
  if (activeTab.value === 'scheduler') {
    await scheduledJobsPanel.value?.load()
    return
  }
  if (activeTab.value === 'approval') {
    await approvalFlowsPanel.value?.refresh()
    return
  }
  if (activeTab.value === 'evalIndicator') {
    await evalIndicatorRef.value?.load()
    return
  }
  if (activeTab.value === 'evalSetting') {
    await evalSettingRef.value?.load()
    return
  }
  // 班组与人员页签：原先漏了分支，点刷新会错调值守班次接口
  if (activeTab.value === 'groups') {
    await Promise.all([loadGroups(), loadGroupCandidates()])
    return
  }
  await Promise.all([loadShifts(), loadRule(), loadSpecialDates()])
}

function openShiftCreate() {
  editingShift.value = undefined
  Object.assign(shiftForm, createShiftForm())
  shiftVisible.value = true
  void nextTick(() => shiftFormRef.value?.clearValidate())
}

function openShiftEdit(row: DutyShift) {
  editingShift.value = row
  Object.assign(shiftForm, {
    shiftName: row.shiftName,
    startTime: row.startTime,
    endTime: row.endTime,
    crossDay: row.crossDay,
    sortOrder: row.sortOrder,
    status: row.status,
    remark: row.remark || '',
  })
  shiftVisible.value = true
  void nextTick(() => shiftFormRef.value?.clearValidate())
}

async function submitShift() {
  const valid = await shiftFormRef.value?.validate().catch(() => false)
  if (!valid) return
  const payload: DutyShiftSaveData = {
    shiftName: shiftForm.shiftName.trim(),
    startTime: shiftForm.startTime,
    endTime: shiftForm.endTime,
    crossDay: shiftForm.crossDay,
    sortOrder: shiftForm.sortOrder,
    status: shiftForm.status,
    remark: shiftForm.remark.trim() || null,
  }
  if (editingShift.value) payload.shiftId = editingShift.value.shiftId
  shiftSubmitting.value = true
  try {
    if (editingShift.value) await editDutyShift(payload)
    else await addDutyShift(payload)
    ElMessage.success(editingShift.value ? '班次修改成功' : '班次新增成功')
    shiftVisible.value = false
    await loadShifts()
  } catch {
    return
  } finally {
    shiftSubmitting.value = false
  }
}

async function removeShift(row: DutyShift) {
  try {
    await ElMessageBox.confirm(`确定删除班次“${row.shiftName}”吗？`, '删除确认', {
      type: 'warning',
      confirmButtonText: '确定删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  try {
    await deleteDutyShift(row.shiftId)
    ElMessage.success('班次删除成功')
    await loadShifts()
  } catch {
    return
  }
}

async function submitRule() {
  const valid = await ruleFormRef.value?.validate().catch(() => false)
  if (!valid) return
  ruleSubmitting.value = true
  try {
    const {
      lateToleranceMinutes,
      earlyToleranceMinutes,
      overtimeMonthlyLimit,
      reminderEnabled,
      handoverReviewRequired,
      assessmentPassRate,
    } = ruleForm
    await saveDutyAttendanceRule({
      lateToleranceMinutes,
      earlyToleranceMinutes,
      overtimeMonthlyLimit,
      reminderEnabled,
      handoverReviewRequired,
      assessmentPassRate,
    })
    ElMessage.success('考勤规则保存成功')
    await loadRule()
  } catch {
    return
  } finally {
    ruleSubmitting.value = false
  }
}

async function exportShifts() {
  try {
    const blob = await exportDutyShifts()
    saveBlob(blob, `班次配置-${currentOrgName.value}.csv`)
  } catch {
    /* request 层统一提示 */
  }
}

async function downloadShiftTemplate() {
  try {
    const blob = await downloadDutyShiftTemplate()
    saveBlob(blob, '班次导入模板.csv')
  } catch {
    /* request 层统一提示 */
  }
}

async function importShifts(options: UploadRequestOptions) {
  if (shiftImporting.value || readOnly.value) return
  shiftImporting.value = true
  try {
    const count = await importDutyShifts(options.file)
    ElMessage.success(`已导入 ${count} 个班次`)
    await loadShifts()
  } catch {
    /* request 层统一提示 */
  } finally {
    shiftImporting.value = false
  }
}

function saveBlob(blob: globalThis.Blob, fileName: string) {
  downloadBlob(blob, fileName)
}

function openDateCreate() {
  editingDate.value = undefined
  Object.assign(dateForm, createDateForm())
  dateVisible.value = true
  void nextTick(() => dateFormRef.value?.clearValidate())
}

function openDateEdit(row: DutySpecialDate) {
  editingDate.value = row
  Object.assign(dateForm, {
    specialDate: row.specialDate,
    dateName: row.dateName,
    dateType: row.dateType,
    status: row.status,
    remark: row.remark || '',
  })
  dateVisible.value = true
  void nextTick(() => dateFormRef.value?.clearValidate())
}

async function submitDate() {
  const valid = await dateFormRef.value?.validate().catch(() => false)
  if (!valid) return
  const payload: DutySpecialDateSaveData = {
    specialDate: dateForm.specialDate,
    dateName: dateForm.dateName.trim(),
    dateType: dateForm.dateType,
    status: dateForm.status,
    remark: dateForm.remark.trim() || null,
  }
  if (editingDate.value) payload.specialDateId = editingDate.value.specialDateId
  dateSubmitting.value = true
  try {
    if (editingDate.value) await editDutySpecialDate(payload)
    else await addDutySpecialDate(payload)
    ElMessage.success(editingDate.value ? '特殊日期修改成功' : '特殊日期新增成功')
    dateVisible.value = false
    await loadSpecialDates()
  } catch {
    return
  } finally {
    dateSubmitting.value = false
  }
}

async function removeDate(row: DutySpecialDate) {
  try {
    await ElMessageBox.confirm(`确定删除“${row.dateName}”吗？`, '删除确认', {
      type: 'warning',
      confirmButtonText: '确定删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  try {
    await deleteDutySpecialDate(row.specialDateId)
    ElMessage.success('特殊日期删除成功')
    await loadSpecialDates()
  } catch {
    return
  }
}

function openGroupCreate() {
  editingGroup.value = undefined
  Object.assign(groupForm, createGroupForm())
  groupVisible.value = true
  void nextTick(() => groupFormRef.value?.clearValidate())
}

function openGroupEdit(group: DutyGroup) {
  editingGroup.value = group
  Object.assign(groupForm, {
    groupName: group.groupName,
    leaderId: group.leaderId,
    memberIds: [...group.memberIds],
    sortOrder: group.sortOrder,
    status: group.status,
    remark: group.remark || '',
  })
  groupVisible.value = true
  void nextTick(() => groupFormRef.value?.clearValidate())
}

async function submitGroup() {
  const valid = await groupFormRef.value?.validate().catch(() => false)
  if (!valid) return
  const memberIds = [...new Set(groupForm.memberIds)]
  if (groupForm.leaderId && !memberIds.includes(groupForm.leaderId)) {
    memberIds.push(groupForm.leaderId)
  }
  const payload: DutyGroupSaveData = {
    groupName: groupForm.groupName.trim(),
    leaderId: groupForm.leaderId,
    memberIds,
    sortOrder: groupForm.sortOrder,
    status: groupForm.status,
    remark: groupForm.remark.trim() || null,
  }
  if (editingGroup.value) payload.groupId = editingGroup.value.groupId
  groupSubmitting.value = true
  try {
    if (editingGroup.value) await editDutyGroup(payload)
    else await addDutyGroup(payload)
    ElMessage.success(editingGroup.value ? '班组修改成功' : '班组新增成功')
    groupVisible.value = false
    await loadGroups()
  } catch {
    return
  } finally {
    groupSubmitting.value = false
  }
}

async function removeGroup(group: DutyGroup) {
  try {
    await ElMessageBox.confirm(`确定删除班组“${group.groupName}”吗？`, '删除确认', {
      type: 'warning',
      confirmButtonText: '确定删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  try {
    await deleteDutyGroup(group.groupId)
    ElMessage.success('班组删除成功')
    await loadGroups()
  } catch {
    return
  }
}

function memberNames(group: DutyGroup) {
  return group.memberNames.length ? group.memberNames.join('、') : '暂无组员'
}

function formatShiftTime(row: DutyShift) {
  return `${row.startTime.slice(0, 5)} - ${row.endTime.slice(0, 5)}`
}

function dateTypeLabel(type: string) {
  return type === 'WORKDAY' ? '工作日' : '休息日'
}
</script>

<template>
  <section class="module-page config-page app-page--fixed">
    <AppPageHeader title="业务配置">
      <template #actions>
        <el-tooltip content="刷新配置" placement="bottom">
          <el-button :icon="Refresh" circle @click="refreshAll" />
        </el-tooltip>
      </template>
    </AppPageHeader>

    <div class="config-layout">
      <aside class="config-nav white-card">
        <div v-for="group in visibleGroups" :key="group.value" class="config-nav__group">
          <div class="config-nav__title">{{ group.label }}</div>
          <button
            v-for="tab in tabsOf(group.value)"
            :key="tab.name"
            type="button"
            class="config-nav__item"
            :class="{ 'is-active': activeTab === tab.name }"
            @click="selectTab(group.value, tab.name)"
          >
            {{ tab.label }}
          </button>
        </div>
      </aside>

      <div class="white-card">
        <el-alert
          v-if="readOnly"
          class="readonly-alert"
          type="warning"
          :closable="false"
          show-icon
          title="当前为含下级监管视图，配置只读"
        >
          <div class="readonly-body">
            <span>需要修改班次、考勤规则、特殊日期、班组或巡查计划时，请切换到本级。</span>
            <el-button
              size="small"
              type="primary"
              plain
              :loading="switchingScope"
              @click="switchToLocal"
              >切换为本级</el-button
            >
          </div>
        </el-alert>
        <div class="card-toolbar">
          <div class="filter-group config-toolbar-left"></div>
          <div class="card-actions">
          <el-upload
            v-if="activeTab === 'shifts' && !readOnly"
            v-permission="'emg:config:duty:shift:create'"
            :show-file-list="false"
            accept=".csv,text/csv"
            :disabled="shiftImporting"
            :http-request="importShifts"
          >
            <el-button :icon="Upload" :loading="shiftImporting">导入班次</el-button>
          </el-upload>
          <el-button v-if="activeTab === 'shifts'" :icon="Download" @click="exportShifts"
            >导出班次</el-button
          >
          <el-button
            v-if="activeTab === 'shifts' && !readOnly"
            v-permission="'emg:config:duty:shift:create'"
            :icon="Document"
            @click="downloadShiftTemplate"
            >下载模板</el-button
          >
          <el-button
            v-if="activeTab === 'shifts' && !readOnly"
            v-permission="'emg:config:duty:shift:create'"
            type="primary"
            :icon="Plus"
            @click="openShiftCreate"
            >新增班次</el-button
          >
          <el-button
            v-if="activeTab === 'rule'"
            v-permission="'emg:config:duty:rule:edit'"
            type="primary"
            :icon="Check"
            :loading="ruleSubmitting"
            :disabled="readOnly"
            @click="submitRule"
            >保存规则</el-button
          >
          <el-button
            v-if="activeTab === 'dates' && !readOnly"
            v-permission="'emg:config:duty:date:create'"
            type="primary"
            :icon="Plus"
            @click="openDateCreate"
            >新增日期</el-button
          >
          <el-button
            v-if="activeTab === 'groups' && !readOnly"
            v-permission="'emg:config:duty:group:create'"
            type="primary"
            :icon="Plus"
            @click="openGroupCreate"
            >新增班组</el-button
          >
        </div>
      </div>

      <div class="card-body" :class="{ 'is-form': activeTab === 'rule' }">
        <PatrolPlansPanel
          v-if="activeTab === 'patrol'"
          :key="authStore.scopeVersion"
          ref="patrolPlans"
        />
        <NoticeRulesPanel
          v-if="activeTab === 'notice'"
          :key="authStore.scopeVersion"
          ref="noticeRules"
        />
        <ResourceSettingsPanel
          v-if="activeTab === 'resource'"
          ref="resourceSettings"
          :key="authStore.scopeVersion"
        />
        <TemplatePanel
          v-if="activeTab === 'template'"
          ref="templatePanel"
          :key="authStore.scopeVersion"
        />
        <IntegrationPanel
          v-if="activeTab === 'integration'"
          ref="integrationPanel"
          :key="authStore.scopeVersion"
        />
        <ScheduledJobsPanel v-if="activeTab === 'scheduler'" ref="scheduledJobsPanel" />
        <ApprovalFlowsPanel
          v-if="activeTab === 'approval'"
          ref="approvalFlowsPanel"
          :key="authStore.scopeVersion"
        />
        <PlanSettingsPanel
          v-if="activeTab === 'plan' && canPlanSetting"
          :key="authStore.scopeVersion"
          ref="planSettings"
        />
        <EvalIndicatorPanel
          v-if="activeTab === 'evalIndicator'"
          :key="authStore.scopeVersion"
          ref="evalIndicatorRef"
        />
        <EvalSettingPanel
          v-if="activeTab === 'evalSetting'"
          :key="authStore.scopeVersion"
          ref="evalSettingRef"
        />
        <el-table
          v-if="activeTab === 'shifts'"
          v-loading="shiftLoading"
          :data="shifts"
          row-key="shiftId"
          stripe
          size="small"
          height="100%"
          empty-text="暂无班次"
        >
          <el-table-column prop="shiftName" label="班次名称" min-width="160" align="center" />
          <el-table-column label="时间" min-width="170" align="center">
            <template #default="{ row }">
              <span class="time-cell">
                <el-icon><Clock /></el-icon>
                {{ formatShiftTime(row) }}
              </span>
            </template>
          </el-table-column>
          <el-table-column label="跨天" width="90" align="center">
            <template #default="{ row }">
              <el-tag v-if="row.crossDay === 1" size="small" effect="plain">次日</el-tag>
              <span v-else class="muted">当日</span>
            </template>
          </el-table-column>
          <el-table-column prop="sortOrder" label="排序" width="80" align="center" />
          <el-table-column label="状态" width="96" align="center">
            <template #default="{ row }">
              <el-tag :type="statusTagType(row.status)" effect="light">{{
                statusLabel(row.status)
              }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column
            v-if="!readOnly"
            label="操作"
            width="150"
            fixed="right"
            align="center"
            class-name="operation-cell"
          >
            <template #default="{ row }">
              <div class="cell-actions">
                <el-button
                  v-permission="'emg:config:duty:shift:edit'"
                  link
                  type="primary"
                  size="small"
                  :icon="Edit"
                  @click="openShiftEdit(row)"
                  >编辑</el-button
                >
                <el-button
                  v-permission="'emg:config:duty:shift:delete'"
                  link
                  type="danger"
                  size="small"
                  :icon="Delete"
                  @click="removeShift(row)"
                  >删除</el-button
                >
              </div>
            </template>
          </el-table-column>
        </el-table>

        <el-form
          v-if="activeTab === 'rule'"
          ref="ruleFormRef"
          v-loading="ruleLoading"
          :model="ruleForm"
          :rules="ruleRules"
          label-position="top"
          class="rule-form"
        >
          <section class="setting-block">
            <div class="setting-block__head">
              <span class="setting-block__title">考勤判定</span>
            </div>
            <div class="rule-grid">
              <el-form-item label="迟到容忍（分钟）" prop="lateToleranceMinutes">
                <el-input-number
                  v-model="ruleForm.lateToleranceMinutes"
                  :min="0"
                  :max="120"
                  controls-position="right"
                  :disabled="!canEditRule"
                />
              </el-form-item>
              <el-form-item label="早退容忍（分钟）" prop="earlyToleranceMinutes">
                <el-input-number
                  v-model="ruleForm.earlyToleranceMinutes"
                  :min="0"
                  :max="120"
                  controls-position="right"
                  :disabled="!canEditRule"
                />
              </el-form-item>
              <el-form-item label="月度加班上限（小时）" prop="overtimeMonthlyLimit">
                <el-input-number
                  v-model="ruleForm.overtimeMonthlyLimit"
                  :min="0"
                  :max="300"
                  controls-position="right"
                  :disabled="!canEditRule"
                />
              </el-form-item>
              <el-form-item label="考核达标线（%）" prop="assessmentPassRate">
                <el-input-number
                  v-model="ruleForm.assessmentPassRate"
                  :min="0"
                  :max="100"
                  controls-position="right"
                  :disabled="!canEditRule"
                />
              </el-form-item>
            </div>
          </section>

          <section class="setting-block">
            <div class="setting-block__head">
              <span class="setting-block__title">审核与提醒</span>
            </div>
            <div class="rule-switch-list">
              <div class="rule-switch-row">
                <div class="rule-switch-text">
                  <b>交接主管审核</b>
                  <span
                    >关闭后交接单提交直接进入待接班确认，由接班人签字；开启后须由交接双方以外的授权人员审核。</span
                  >
                </div>
                <el-form-item prop="handoverReviewRequired">
                  <el-switch
                    v-model="ruleForm.handoverReviewRequired"
                    :active-value="1"
                    :inactive-value="0"
                    :disabled="!canEditRule"
                  />
                </el-form-item>
              </div>
              <div class="rule-switch-row">
                <div class="rule-switch-text">
                  <b>考勤异常提醒</b>
                  <span
                    >开启后，当天出现迟到、早退、缺勤时通过站内消息提醒本人及考勤管理员；已处理的异常不再提醒。</span
                  >
                </div>
                <el-form-item prop="reminderEnabled">
                  <el-switch
                    v-model="ruleForm.reminderEnabled"
                    :active-value="1"
                    :inactive-value="0"
                    :disabled="!canEditRule"
                  />
                </el-form-item>
              </div>
            </div>
          </section>

          <div class="setting-hint">
            <el-icon :size="14"><InfoFilled /></el-icon>
            <span>
              考勤机推送未带状态时，按应上下班时间与容忍分钟自动判定迟到、早退、缺勤；
              加班申请提交时按本月已批累计校验上限，0 表示不限制。
            </span>
          </div>
        </el-form>

        <el-table
          v-if="activeTab === 'dates'"
          v-loading="dateLoading"
          :data="specialDates"
          row-key="specialDateId"
          stripe
          size="small"
          height="100%"
          empty-text="暂无特殊日期"
        >
          <el-table-column label="日期" width="140" align="center">
            <template #default="{ row }">
              <span class="time-cell">
                <el-icon><Calendar /></el-icon>
                {{ row.specialDate }}
              </span>
            </template>
          </el-table-column>
          <el-table-column prop="dateName" label="名称" min-width="180" align="center" />
          <el-table-column label="类型" width="100" align="center">
            <template #default="{ row }">
              <el-tag :type="row.dateType === 'REST' ? 'info' : 'success'" effect="plain">
                {{ dateTypeLabel(row.dateType) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="remark" label="备注" min-width="180" align="center">
            <template #default="{ row }">{{ row.remark || '-' }}</template>
          </el-table-column>
          <el-table-column label="状态" width="96" align="center">
            <template #default="{ row }">
              <el-tag :type="statusTagType(row.status)" effect="light">{{
                statusLabel(row.status)
              }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column
            v-if="!readOnly"
            label="操作"
            width="150"
            fixed="right"
            align="center"
            class-name="operation-cell"
          >
            <template #default="{ row }">
              <div class="cell-actions">
                <el-button
                  v-permission="'emg:config:duty:date:edit'"
                  link
                  type="primary"
                  size="small"
                  :icon="Edit"
                  @click="openDateEdit(row)"
                  >编辑</el-button
                >
                <el-button
                  v-permission="'emg:config:duty:date:delete'"
                  link
                  type="danger"
                  size="small"
                  :icon="Delete"
                  @click="removeDate(row)"
                  >删除</el-button
                >
              </div>
            </template>
          </el-table-column>
        </el-table>

        <el-table
          v-if="activeTab === 'groups'"
          v-loading="groupLoading"
          :data="groups"
          row-key="groupId"
          stripe
          size="small"
          height="100%"
          empty-text="暂无班组"
        >
          <el-table-column prop="groupName" label="班组名称" min-width="150" align="center" />
          <el-table-column label="组长" min-width="130" align="center">
            <template #default="{ row }">{{ row.leaderName || '未设置' }}</template>
          </el-table-column>
          <el-table-column label="组员" min-width="260" align="center" show-overflow-tooltip>
            <template #default="{ row }">{{ memberNames(row) }}</template>
          </el-table-column>
          <el-table-column prop="sortOrder" label="排序" width="80" align="center" />
          <el-table-column label="状态" width="96" align="center">
            <template #default="{ row }">
              <el-tag :type="statusTagType(row.status)" effect="light">{{
                statusLabel(row.status)
              }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column
            v-if="!readOnly"
            label="操作"
            width="150"
            fixed="right"
            align="center"
            class-name="operation-cell"
          >
            <template #default="{ row }">
              <div class="cell-actions">
                <el-button
                  v-permission="'emg:config:duty:group:edit'"
                  link
                  type="primary"
                  size="small"
                  :icon="Edit"
                  @click="openGroupEdit(row)"
                  >编辑</el-button
                >
                <el-button
                  v-permission="'emg:config:duty:group:delete'"
                  link
                  type="danger"
                  size="small"
                  :icon="Delete"
                  @click="removeGroup(row)"
                  >删除</el-button
                >
              </div>
            </template>
          </el-table-column>
        </el-table>
      </div>

      <div class="card-footer">
        <span v-if="activeTab === 'shifts'">共 {{ shifts.length }} 个班次</span>
        <span v-else-if="activeTab === 'dates'">共 {{ specialDates.length }} 个特殊日期</span>
        <span v-else-if="activeTab === 'groups'">共 {{ groups.length }} 个班组</span>
        <span v-else-if="activeTab === 'rule'">规则修改后点击“保存规则”生效</span>
        <span v-else-if="activeTab === 'resource'">资质提醒、盘点周期、分类仓库与共享规则</span>
        <span v-else-if="activeTab === 'template'">模板修改后回到草稿，需重新发布生效</span>
        <span v-else-if="activeTab === 'plan'">复审与演练提醒由调度每日扫描生成</span>
        <span v-else-if="activeTab === 'evalIndicator'"
          >已发布的指标体系不能修改，需要调整时复制为本单位版本</span
        >
        <span v-else-if="activeTab === 'evalSetting'">成本单价用于处置成本自动测算</span>
        <span v-else-if="activeTab === 'patrol'">巡查计划用于生成日常巡查任务</span>
        <span v-else-if="activeTab === 'notice'">通知规则按场景匹配接收角色</span>
        <span v-else-if="activeTab === 'integration'">外部能力状态与同步记录按实际接入情况显示</span>
        <span v-else-if="activeTab === 'scheduler'"
          >任务按机构独立调度，配置保存后下一次心跳立即生效，执行时间为北京时间</span
        >
        <span v-else-if="activeTab === 'approval'"
          >各业务审批流程支持本机构独立覆盖，配置保存后对新提交与在途待审单据同步生效</span
        >
        <span>{{ currentOrgName }}</span>
      </div>
    </div>
    </div>

    <el-drawer
      v-model="shiftVisible"
      :title="editingShift ? '编辑班次' : '新增班次'"
      size="var(--drawer-sm)"
      :close-on-click-modal="false"
      :close-on-press-escape="!shiftSubmitting"
      :before-close="(done: () => void) => !shiftSubmitting && done()"
    >
      <el-form
        ref="shiftFormRef"
        :model="shiftForm"
        :rules="shiftRules"
        label-position="top"
        class="drawer-form"
      >
        <el-form-item label="班次名称" prop="shiftName">
          <el-input v-model="shiftForm.shiftName" maxlength="100" placeholder="如白班、夜班" />
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="开始时间" prop="startTime">
            <el-time-picker
              v-model="shiftForm.startTime"
              type="time"
              format="HH:mm"
              value-format="HH:mm:ss"
              placeholder="开始时间"
              class="full-width"
            />
          </el-form-item>
          <el-form-item label="结束时间" prop="endTime">
            <el-time-picker
              v-model="shiftForm.endTime"
              type="time"
              format="HH:mm"
              value-format="HH:mm:ss"
              placeholder="结束时间"
              class="full-width"
            />
          </el-form-item>
        </div>
        <el-form-item label="是否跨天">
          <el-radio-group v-model="shiftForm.crossDay">
            <el-radio-button :value="0">当日</el-radio-button>
            <el-radio-button :value="1">次日</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="排序" prop="sortOrder">
            <el-input-number v-model="shiftForm.sortOrder" :min="0" controls-position="right" />
          </el-form-item>
          <el-form-item label="状态">
            <el-radio-group v-model="shiftForm.status">
              <el-radio-button :value="1">启用</el-radio-button>
              <el-radio-button :value="0">停用</el-radio-button>
            </el-radio-group>
          </el-form-item>
        </div>
        <el-form-item label="备注">
          <el-input
            v-model="shiftForm.remark"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
            placeholder="可选"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="shiftSubmitting" @click="shiftVisible = false">取消</el-button>
        <el-button type="primary" :loading="shiftSubmitting" :disabled="readOnly" @click="submitShift">保存</el-button>
      </template>
    </el-drawer>

    <el-drawer
      v-model="dateVisible"
      :title="editingDate ? '编辑特殊日期' : '新增特殊日期'"
      size="var(--drawer-sm)"
      :close-on-click-modal="false"
      :close-on-press-escape="!dateSubmitting"
      :before-close="(done: () => void) => !dateSubmitting && done()"
    >
      <el-form
        ref="dateFormRef"
        :model="dateForm"
        :rules="dateRules"
        label-position="top"
        class="drawer-form"
      >
        <el-form-item label="日期" prop="specialDate">
          <el-date-picker
            v-model="dateForm.specialDate"
            type="date"
            format="YYYY-MM-DD"
            value-format="YYYY-MM-DD"
            placeholder="选择日期"
            class="full-width"
          />
        </el-form-item>
        <el-form-item label="日期名称" prop="dateName">
          <el-input v-model="dateForm.dateName" maxlength="100" placeholder="如国庆节、调休上班" />
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="日期类型" prop="dateType">
            <el-radio-group v-model="dateForm.dateType">
              <el-radio-button value="WORKDAY">工作日</el-radio-button>
              <el-radio-button value="REST">休息日</el-radio-button>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="状态">
            <el-radio-group v-model="dateForm.status">
              <el-radio-button :value="1">启用</el-radio-button>
              <el-radio-button :value="0">停用</el-radio-button>
            </el-radio-group>
          </el-form-item>
        </div>
        <el-form-item label="备注">
          <el-input
            v-model="dateForm.remark"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
            placeholder="可选"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="dateSubmitting" @click="dateVisible = false">取消</el-button>
        <el-button type="primary" :loading="dateSubmitting" :disabled="readOnly" @click="submitDate">保存</el-button>
      </template>
    </el-drawer>

    <el-drawer
      v-model="groupVisible"
      :title="editingGroup ? '编辑班组' : '新增班组'"
      size="var(--drawer-sm)"
      :close-on-click-modal="false"
      :close-on-press-escape="!groupSubmitting"
      :before-close="(done: () => void) => !groupSubmitting && done()"
    >
      <el-form
        ref="groupFormRef"
        :model="groupForm"
        :rules="groupRules"
        label-position="top"
        class="drawer-form"
      >
        <el-form-item label="班组名称" prop="groupName">
          <el-input v-model="groupForm.groupName" maxlength="100" placeholder="如监控一组" />
        </el-form-item>
        <el-form-item label="组长" prop="leaderId">
          <el-select
            v-model="groupForm.leaderId"
            filterable
            placeholder="请选择组长"
            class="full-width"
          >
            <el-option
              v-for="candidate in groupCandidates"
              :key="candidate.userId"
              :label="candidate.nickName"
              :value="candidate.userId"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="组员" prop="memberIds">
          <el-select
            v-model="groupForm.memberIds"
            multiple
            filterable
            placeholder="请选择组员"
            class="full-width"
          >
            <el-option
              v-for="candidate in groupCandidates"
              :key="candidate.userId"
              :label="candidate.nickName"
              :value="candidate.userId"
            />
          </el-select>
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="排序" prop="sortOrder">
            <el-input-number v-model="groupForm.sortOrder" :min="0" controls-position="right" />
          </el-form-item>
          <el-form-item label="状态">
            <el-radio-group v-model="groupForm.status">
              <el-radio-button :value="1">启用</el-radio-button>
              <el-radio-button :value="0">停用</el-radio-button>
            </el-radio-group>
          </el-form-item>
        </div>
        <el-form-item label="备注">
          <el-input
            v-model="groupForm.remark"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
            placeholder="可选"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="groupSubmitting" @click="groupVisible = false">取消</el-button>
        <el-button type="primary" :loading="groupSubmitting" :disabled="readOnly" @click="submitGroup">保存</el-button>
      </template>
    </el-drawer>
  </section>
</template>

<style scoped>
.readonly-alert {
  flex: 0 0 auto;
}

.readonly-body {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  justify-content: space-between;
}
.config-page {
  display: flex;
  height: 100%;
  min-height: 0;
  max-width: none;
  flex-direction: column;
  margin: 0;
}

.page-header {
  display: flex;
  flex: 0 0 auto;
  min-height: 36px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.page-header h2 {
  cursor: help;
  margin: 0;
  color: var(--ink);
  font-size: 18px;
  font-weight: 600;
  line-height: 26px;
}

.header-actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
}

.white-card {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow);
}

.card-toolbar {
  display: flex;
  flex: 0 0 auto;
  min-height: 40px;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 0 12px;
  border-bottom: 1px solid var(--line-2);
  background: var(--panel);
}

.config-toolbar-left {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: center;
  gap: 16px;
}

.config-layout {
  display: flex;
  flex: 1;
  min-height: 0;
  gap: 12px;
}

.config-nav {
  display: flex;
  flex: 0 0 196px;
  flex-direction: column;
  gap: 14px;
  overflow-y: auto;
  padding: 12px 10px;
}

.config-nav__title {
  padding: 0 10px 6px;
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 600;
  line-height: 18px;
}

.config-nav__item {
  display: block;
  width: 100%;
  height: 38px;
  padding: 0 10px;
  border: 0;
  border-left: 3px solid transparent;
  border-radius: 4px;
  background: transparent;
  color: var(--text-regular);
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}

.config-nav__item:hover {
  background: var(--bg-hover);
}

.config-nav__item.is-active {
  border-left-color: var(--primary);
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 600;
}

.config-tabs {
  min-width: 0;
  flex: 1;
}

.config-tabs :deep(.el-tabs__header) {
  margin: 0;
}

.config-tabs :deep(.el-tabs__nav-wrap::after) {
  display: none;
}

.config-tabs :deep(.el-tabs__item) {
  height: 56px;
  padding: 0 18px;
  color: var(--text-secondary);
  font-size: 13px;
}

.config-tabs :deep(.el-tabs__item.is-active) {
  color: var(--brand);
  font-weight: 600;
}

.config-tabs :deep(.el-tabs__active-bar) {
  height: 2px;
  background-color: var(--brand);
}

.card-actions {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
}

.card-body {
  flex: 1;
  min-height: 0;
  overflow: hidden;
  padding: 0;
}

.card-body.is-form {
  overflow: auto;
  padding: 16px 18px;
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

.card-body :deep(.el-table) {
  --el-table-border-color: var(--line-2);
  --el-table-header-bg-color: var(--hover);
  --el-table-row-hover-bg-color: #f6f9fe;
  height: 100%;
}

.card-body :deep(.el-table th.el-table__cell) {
  height: 42px;
  color: var(--ink-3);
  font-size: 12px;
  font-weight: 600;
}

.card-body :deep(.el-table td.el-table__cell) {
  height: 44px;
}

.card-body :deep(.el-table .cell) {
  padding: 0 16px;
  font-size: 13px;
}

.card-body :deep(.operation-cell .cell) {
  padding: 0 8px;
}

.cell-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}

.time-cell {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.muted {
  color: #94a3b8;
  font-size: 12px;
}

.rule-form {
  display: flex;
  max-width: 1040px;
  flex-direction: column;
  gap: 12px;
}

.rule-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0 16px;
}

.rule-form :deep(.el-form-item) {
  margin-bottom: 0;
}

.rule-switch-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.rule-switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  padding: 10px 12px;
  border: 1px solid var(--line-2);
  border-radius: 8px;
  background: #fff;
}

.rule-switch-text {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
}

.rule-switch-text b {
  color: var(--ink);
  font-size: 13px;
  font-weight: 500;
}

.rule-switch-text span {
  color: var(--ink-4);
  font-size: 12px;
  line-height: 1.6;
}

.rule-switch-row :deep(.el-form-item) {
  flex: none;
  margin: 0;
}

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 16px;
}

.full-width {
  width: 100%;
}

.drawer-form {
  padding: 4px 2px;
}

@media (max-width: 900px) {
  .card-toolbar {
    align-items: flex-start;
    flex-direction: column;
    padding: 10px 12px;
  }

  .config-toolbar-left {
    width: 100%;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }

  .config-tabs {
    width: 100%;
  }

  .card-actions {
    width: 100%;
  }

  .rule-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    row-gap: 12px;
  }
}

@media (max-width: 700px) {
  .page-header {
    align-items: flex-start;
    flex-direction: column;
    gap: 8px;
  }

  .rule-grid,
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
