<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import { ArrowDown, Download, Plus, Refresh, Search } from '@element-plus/icons-vue'
import {
  addPlanDrill,
  cancelPlanDrill,
  deletePlanDrill,
  editPlanDrill,
  exportPlanDrills,
  finishPlanDrill,
  getDrillStaffOptions,
  getPlanDoc,
  listPlanDocs,
  listPlanDrills,
  rectifyPlanDrill,
  revisePlanFromDrill,
} from '@/api/plan'
import { useAuthStore } from '@/stores/auth'
import PlanAttachmentDrawer from './PlanAttachmentDrawer.vue'
import {
  type DrillSimStep,
  type DrillStaffOption,
  type PlanDoc,
  type PlanDrill,
} from '@/types/plan'
import { downloadBlob } from '@/utils/download'

const authStore = useAuthStore()
const router = useRouter()
const readOnly = computed(() => authStore.readOnly)
const can = (permission: string) => authStore.hasPermission(permission)
const canWrite = (permission: string) => !readOnly.value && can(permission)
const canDrillEdit = computed(() => canWrite('plan:drill:edit'))
const canDrillExport = computed(
  () => can('plan:doc:export') || can('plan:drill:edit') || can('plan:drill:list'),
)
const canDrillRevise = computed(() => canWrite('plan:doc:edit'))

const DRILL_STATUS: Record<string, string> = {
  PLANNED: '待开展',
  DONE: '已完成',
  CANCELED: '已取消',
}
const DRILL_TYPE: Record<string, string> = { DRILL: '演练', TRAINING: '培训' }
const DRILL_MODE: Record<string, string> = {
  FIELD: '现场演练',
  DESKTOP: '桌面推演',
  TRAINING: '专题培训',
}
const RECTIFY_STATUS: Record<string, string> = {
  NONE: '无需整改',
  PENDING: '待整改',
  DONE: '已整改',
}
const SIM_STATUS: Record<string, string> = {
  PASS: '达标',
  ISSUE: '发现问题',
  SKIP: '跳过',
}
const DRILL_ATTACHMENT_CATEGORIES = ['方案', '课件', '签到表', '现场照片', '总结报告', '其他']

const loading = ref(false)
const submitting = ref(false)

// ------------------------------------------------------------------ 演练与培训
const drillStatus = ref('')
const drillTypeFilter = ref('')
const drillRectifyFilter = ref('')
const drillDateRange = ref<[string, string] | null>(null)
const drillKeyword = ref('')
const drills = ref<PlanDrill[]>([])
const drillLoading = ref(false)
const publishedPlans = ref<PlanDoc[]>([])
const drillStaffOptions = ref<DrillStaffOption[]>([])
const drillStaffLoading = ref(false)
const drillDialog = ref(false)
const drillForm = reactive<Partial<PlanDrill>>({})
const drillSelectedStaffIds = ref<number[]>([])
const finishVisible = ref(false)
const finishRow = ref<PlanDrill>()
const finishNodesLoading = ref(false)
const finishForm = reactive({
  actualDate: today(),
  result: '',
  issues: '',
  simSteps: [] as DrillSimStep[],
  needRectify: false,
  rectifyOwner: '',
  rectifyDueDate: '',
})
const rectifyVisible = ref(false)
const rectifyRow = ref<PlanDrill>()
const rectifyNote = ref('')
const drillDetailVisible = ref(false)
const drillDetailRow = ref<PlanDrill>()

// ------------------------------------------------------------------ 附件
const attachmentVisible = ref(false)
const attachmentBizType = ref('DRILL')
const attachmentBizId = ref<number>()
const attachmentCanUpload = ref(false)
const attachmentTitle = ref('附件')
const attachmentCategories = ref<string[] | undefined>(undefined)

onMounted(() => {
  void reload()
})

watch(
  () => authStore.scopeVersion,
  () => {
    drills.value = []
    drillStaffOptions.value = []
    drillDialog.value = false
    finishVisible.value = false
    rectifyVisible.value = false
    drillDetailVisible.value = false
    attachmentVisible.value = false
    void reload()
  },
)

function today() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
}

async function reload() {
  loading.value = true
  try {
    await Promise.all([loadDrills(), loadPublishedPlans()])
  } finally {
    loading.value = false
  }
}

async function loadPublishedPlans() {
  try {
    publishedPlans.value = await listPlanDocs({ status: 'PUBLISHED' })
  } catch {
    publishedPlans.value = []
  }
}

function saveBlob(blob: globalThis.Blob, fileName: string) {
  downloadBlob(blob, fileName)
}

// ------------------------------------------------------------------ 演练与培训
function isLocalDrill(row: PlanDrill) {
  return row.orgId === authStore.userInfo?.currentOrgId
}

function currentDrillQuery() {
  return {
    status: drillStatus.value || undefined,
    drillType: drillTypeFilter.value || undefined,
    rectifyStatus: drillRectifyFilter.value || undefined,
    startDate: drillDateRange.value?.[0] || undefined,
    endDate: drillDateRange.value?.[1] || undefined,
    keyword: drillKeyword.value.trim() || undefined,
  }
}

async function loadDrills() {
  drillLoading.value = true
  try {
    drills.value = await listPlanDrills(currentDrillQuery())
  } catch {
    drills.value = []
  } finally {
    drillLoading.value = false
  }
}

function resetDrills() {
  drillStatus.value = ''
  drillTypeFilter.value = ''
  drillRectifyFilter.value = ''
  drillDateRange.value = null
  drillKeyword.value = ''
  void loadDrills()
}

async function exportDrills() {
  try {
    const blob = await exportPlanDrills(currentDrillQuery())
    saveBlob(blob, '演练与培训台账.csv')
  } catch {
    /* request 层提示 */
  }
}

async function loadDrillStaffOptions() {
  drillStaffLoading.value = true
  try {
    drillStaffOptions.value = await getDrillStaffOptions()
  } catch {
    drillStaffOptions.value = []
  } finally {
    drillStaffLoading.value = false
  }
}

function onDrillTypeChange(val: string) {
  if (val === 'TRAINING') {
    drillForm.drillMode = 'TRAINING'
  } else if (drillForm.drillMode === 'TRAINING') {
    drillForm.drillMode = 'FIELD'
  }
}

async function openDrill(row?: PlanDrill) {
  const parsedIds = (row?.participantIds || '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isFinite(n) && n > 0)
  drillSelectedStaffIds.value = parsedIds
  Object.assign(drillForm, {
    drillId: row?.drillId,
    drillName: row?.drillName || '',
    drillType: row?.drillType || 'DRILL',
    drillMode: row?.drillMode || (row?.drillType === 'TRAINING' ? 'TRAINING' : 'FIELD'),
    planId: row?.planId ?? null,
    plannedDate: row?.plannedDate || today(),
    organizer: row?.organizer || '',
    participants: row?.participants || '',
    status: row?.status || 'PLANNED',
  })
  drillDialog.value = true
  await loadDrillStaffOptions()
  if (parsedIds.length && drillForm.participants) {
    // 编辑回显时将已选台账人员姓名从外部补充文案中拆出，避免重复拼接
    const selectedNames = new Set(
      drillStaffOptions.value
        .filter((s) => parsedIds.includes(s.staffId))
        .map((s) => s.staffName),
    )
    const extra = drillForm.participants
      .split(/[、,，;；]+/)
      .map((s) => s.trim())
      .filter((s) => s && !selectedNames.has(s))
    drillForm.participants = extra.join('、')
  }
}

async function submitDrill() {
  if (!drillForm.drillName?.trim() || !drillForm.plannedDate) {
    ElMessage.warning('请填写名称与计划日期')
    return
  }
  if (drillForm.drillMode === 'DESKTOP' && !drillForm.planId) {
    ElMessage.warning('桌面模拟推演必须关联一份已发布预案')
    return
  }
  const confirmed = await ElMessageBox.confirm(
    drillForm.drillId ? '确认保存演练计划修改？' : '确认新增该演练计划？',
    '保存演练计划',
  ).catch(() => false)
  if (!confirmed) return
  submitting.value = true
  try {
    const payload: PlanDrill = {
      drillId: drillForm.drillId,
      drillName: drillForm.drillName?.trim() || '',
      drillType: drillForm.drillType,
      drillMode: drillForm.drillMode || (drillForm.drillType === 'TRAINING' ? 'TRAINING' : 'FIELD'),
      planId: drillForm.planId ?? null,
      plannedDate: drillForm.plannedDate,
      organizer: drillForm.organizer,
      participants: drillForm.participants,
      participantIds: drillSelectedStaffIds.value.length
        ? drillSelectedStaffIds.value.join(',')
        : null,
      status: drillForm.status,
    }
    if (payload.drillId) await editPlanDrill(payload)
    else await addPlanDrill(payload)
    ElMessage.success(drillForm.drillId ? '演练计划已更新' : '演练计划已新增')
    drillDialog.value = false
    await loadDrills()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function openFinish(row: PlanDrill) {
  finishRow.value = row
  finishForm.actualDate = today()
  finishForm.result = ''
  finishForm.issues = ''
  finishForm.simSteps = []
  finishForm.needRectify = false
  finishForm.rectifyOwner =
    row.organizer || authStore.user?.nickName || authStore.user?.username || ''
  finishForm.rectifyDueDate = ''
  finishVisible.value = true
  if (row.drillMode === 'DESKTOP' && row.planId) {
    finishNodesLoading.value = true
    try {
      const doc = await getPlanDoc(row.planId)
      finishForm.simSteps = (doc.nodes || []).map((node, index) => ({
        no: node.no ?? index + 1,
        name: node.name || `节点 ${index + 1}`,
        owner: node.owner || '',
        duration: node.duration || '',
        status: 'PASS',
        actualMinutes: null,
        note: '',
      }))
    } catch {
      finishForm.simSteps = []
    } finally {
      finishNodesLoading.value = false
    }
  }
}

async function submitFinish() {
  const row = finishRow.value
  if (!row?.drillId) return
  if (finishForm.needRectify) {
    if (!finishForm.rectifyOwner.trim()) {
      ElMessage.warning('需要整改时请填写整改责任人')
      return
    }
  }
  const confirmed = await ElMessageBox.confirm(`确认登记「${row.drillName}」完成情况？`, '完成登记', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  submitting.value = true
  try {
    await finishPlanDrill(row.drillId, {
      actualDate: finishForm.actualDate || undefined,
      result: finishForm.result.trim() || undefined,
      issues: finishForm.issues.trim() || undefined,
      simSteps: finishForm.simSteps.length ? finishForm.simSteps : undefined,
      needRectify: finishForm.needRectify,
      rectifyOwner: finishForm.needRectify ? finishForm.rectifyOwner.trim() : undefined,
      rectifyDueDate:
        finishForm.needRectify && finishForm.rectifyDueDate ? finishForm.rectifyDueDate : undefined,
    })
    ElMessage.success('已完成登记')
    finishVisible.value = false
    await loadDrills()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

function openRectify(row: PlanDrill) {
  rectifyRow.value = row
  rectifyNote.value = ''
  rectifyVisible.value = true
}

async function submitRectify() {
  const row = rectifyRow.value
  if (!row?.drillId) return
  submitting.value = true
  try {
    await rectifyPlanDrill(row.drillId, { rectifyNote: rectifyNote.value.trim() })
    ElMessage.success('整改闭环已登记')
    rectifyVisible.value = false
    await loadDrills()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

function openDrillDetail(row: PlanDrill) {
  drillDetailRow.value = row
  drillDetailVisible.value = true
}

async function handleRevisePlanFromDrill(row: PlanDrill) {
  if (!row.drillId) return
  if (row.revisedPlanId) {
    drillDetailVisible.value = false
    void router.push({ path: '/plan/editor', query: { planId: String(row.revisedPlanId) } })
    return
  }
  const confirmed = await ElMessageBox.confirm(
    `确认基于演练「${row.drillName}」的评估问题，为预案「${row.planName || ''}」发起修订稿？`,
    '一键发起预案修订',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  submitting.value = true
  try {
    const newPlanId = await revisePlanFromDrill(row.drillId)
    ElMessage.success('已生成预案修订稿，正在打开编辑器')
    await loadDrills()
    drillDetailVisible.value = false
    void router.push({ path: '/plan/editor', query: { planId: String(newPlanId) } })
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function cancelDrill(row: PlanDrill) {
  const drillId = row.drillId
  if (!drillId) return
  const confirmed = await ElMessageBox.confirm(`确认取消「${row.drillName}」？`, '取消演练计划', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await cancelPlanDrill(drillId)
    ElMessage.success('已取消')
    await loadDrills()
  } catch {
    /* request 层提示 */
  }
}

async function removeDrill(row: PlanDrill) {
  const drillId = row.drillId
  if (!drillId) return
  const confirmed = await ElMessageBox.confirm(`确认删除「${row.drillName}」？`, '删除演练计划', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deletePlanDrill(drillId)
    ElMessage.success('已删除')
    await loadDrills()
  } catch {
    /* request 层提示 */
  }
}

// ------------------------------------------------------------------ 附件
function openAttachments(
  bizType: string,
  bizId: number | undefined,
  canUpload: boolean,
  title: string,
  categories?: string[],
) {
  if (!bizId) {
    ElMessage.warning('请先保存记录后再维护附件')
    return
  }
  attachmentBizType.value = bizType
  attachmentBizId.value = bizId
  attachmentCanUpload.value = canUpload
  attachmentTitle.value = title
  attachmentCategories.value = categories
  attachmentVisible.value = true
}

// ------------------------------------------------------------------ 展示
function drillStatusLabel(status?: string) {
  return status ? DRILL_STATUS[status] || status : '—'
}
function drillStatusTag(status?: string) {
  if (status === 'DONE') return 'success'
  if (status === 'CANCELED') return 'info'
  return 'warning'
}
function drillTypeLabel(type?: string) {
  return type ? DRILL_TYPE[type] || type : '—'
}
function drillModeLabel(mode?: string) {
  return mode ? DRILL_MODE[mode] || mode : '现场演练'
}
function rectifyStatusLabel(status?: string) {
  return status ? RECTIFY_STATUS[status] || status : '无需整改'
}
function rectifyStatusTag(status?: string) {
  if (status === 'DONE') return 'success'
  if (status === 'PENDING') return 'warning'
  return 'info'
}
function simStatusLabel(status?: string) {
  return status ? SIM_STATUS[status] || status : '—'
}
function simStatusTag(status?: string) {
  if (status === 'PASS') return 'success'
  if (status === 'ISSUE') return 'danger'
  return 'info'
}
function text(value?: string | number | null) {
  return value === null || value === undefined || value === '' ? '—' : value
}
</script>

<template>
  <section class="plan-page app-page--fixed">
    <AppPageHeader title="演练与培训">
      <template #actions>
        <el-button v-if="canDrillEdit" type="primary" :icon="Plus" @click="openDrill()"
          >新增演练 / 培训</el-button
        >
      </template>
    </AppPageHeader>

    <ReadOnlyAlert v-if="readOnly" />

    <div class="app-page__body">
      <AppWorkspaceCard :padded="false">
        <div class="tab-pane pane-flex">
          <AppFilterBar
            class="pane-filter"
            actions-end
            :loading="drillLoading"
            @search="loadDrills"
            @reset="resetDrills"
          >
            <el-input
              v-model="drillKeyword"
              class="app-filter-keyword"
              placeholder="名称 / 组织单位 / 参演人员"
              clearable
              @keyup.enter="loadDrills"
            />
            <el-select
              v-model="drillTypeFilter"
              placeholder="类型"
              clearable
              @change="loadDrills"
            >
              <el-option label="演练" value="DRILL" />
              <el-option label="培训" value="TRAINING" />
            </el-select>
            <el-select
              v-model="drillStatus"
              placeholder="状态"
              clearable
              @change="loadDrills"
            >
              <el-option label="待开展" value="PLANNED" />
              <el-option label="已完成" value="DONE" />
              <el-option label="已取消" value="CANCELED" />
            </el-select>
            <el-select
              v-model="drillRectifyFilter"
              placeholder="整改状态"
              clearable
              @change="loadDrills"
            >
              <el-option label="无需整改" value="NONE" />
              <el-option label="待整改" value="PENDING" />
              <el-option label="已整改" value="DONE" />
            </el-select>
            <el-date-picker
              v-model="drillDateRange"
              type="daterange"
              value-format="YYYY-MM-DD"
              start-placeholder="计划起"
              end-placeholder="计划止"
              @change="loadDrills"
            />
            <template #actions>
              <el-button v-if="canDrillExport" :icon="Download" @click="exportDrills"
                >导出</el-button
              >
              <el-button type="primary" :icon="Search" :loading="drillLoading" @click="loadDrills"
                >查询</el-button
              >
              <el-button @click="resetDrills">重置</el-button>
              <el-button
                :icon="Refresh"
                circle
                title="刷新"
                aria-label="刷新"
                :loading="loading"
                @click="reload"
              />
            </template>
          </AppFilterBar>
          <div class="pane-table">
            <el-table
              v-loading="drillLoading"
              :data="drills"
              size="small"
              row-key="drillId"
              height="100%"
            >
              <el-table-column label="名称" min-width="150" show-overflow-tooltip>
                <template #default="{ row }">
                  <div>{{ row.drillName }}</div>
                  <span class="muted">{{ text(row.organizer) }}</span>
                </template>
              </el-table-column>
              <el-table-column label="类型 / 方式" width="96" align="center">
                <template #default="{ row }">
                  <el-tag :type="row.drillType === 'TRAINING' ? 'info' : 'primary'" size="small">{{
                    drillTypeLabel(row.drillType)
                  }}</el-tag>
                  <div class="muted">{{ drillModeLabel(row.drillMode) }}</div>
                </template>
              </el-table-column>
              <el-table-column label="关联预案" min-width="110" show-overflow-tooltip>
                <template #default="{ row }">{{ text(row.planName) }}</template>
              </el-table-column>
              <el-table-column label="计划 / 实际日期" width="110" align="center">
                <template #default="{ row }">
                  <div>{{ text(row.plannedDate) }}</div>
                  <span class="muted">{{ text(row.actualDate) }}</span>
                </template>
              </el-table-column>
              <el-table-column label="参加人员" width="104" show-overflow-tooltip>
                <template #default="{ row }">{{ text(row.participants) }}</template>
              </el-table-column>
              <el-table-column label="状态" width="72" align="center">
                <template #default="{ row }">
                  <AppStatusTag
                    :status="drillStatusLabel(row.status)"
                    :type="drillStatusTag(row.status)"
                  />
                </template>
              </el-table-column>
              <el-table-column label="整改状态" width="76" align="center">
                <template #default="{ row }">
                  <AppStatusTag
                    :status="rectifyStatusLabel(row.rectifyStatus)"
                    :type="rectifyStatusTag(row.rectifyStatus)"
                  />
                </template>
              </el-table-column>
              <el-table-column label="结果 / 问题" min-width="110" show-overflow-tooltip>
                <template #default="{ row }">{{ text(row.result || row.issues) }}</template>
              </el-table-column>
              <el-table-column label="操作" width="176" fixed="right" align="center">
                <template #default="{ row }">
                  <div class="cell-actions">
                    <el-button
                      v-if="canDrillEdit && isLocalDrill(row) && row.status === 'PLANNED'"
                      link
                      type="success"
                      @click="openFinish(row)"
                      >{{ row.drillMode === 'DESKTOP' ? '模拟推演/完成' : '完成登记' }}</el-button
                    >
                    <el-button
                      v-else-if="
                        canDrillEdit &&
                        isLocalDrill(row) &&
                        row.status === 'DONE' &&
                        row.rectifyStatus === 'PENDING'
                      "
                      link
                      type="warning"
                      @click="openRectify(row)"
                      >整改闭环</el-button
                    >
                    <el-button
                      v-else-if="row.status === 'DONE'"
                      link
                      type="primary"
                      @click="openDrillDetail(row)"
                      >详情</el-button
                    >
                    <el-button
                      v-if="canDrillEdit && isLocalDrill(row) && row.status === 'PLANNED'"
                      link
                      type="primary"
                      @click="openDrill(row)"
                      >编辑</el-button
                    >
                    <el-dropdown trigger="click">
                      <el-button link type="primary"
                        >更多<el-icon aria-hidden="true"><ArrowDown /></el-icon></el-button
                      >
                      <template #dropdown>
                        <el-dropdown-menu>
                          <el-dropdown-item
                            v-if="row.status === 'DONE' && row.rectifyStatus === 'PENDING'"
                            @click="openDrillDetail(row)"
                            >查看详情</el-dropdown-item
                          >
                          <el-dropdown-item
                            @click="
                              openAttachments(
                                'DRILL',
                                row.drillId,
                                canDrillEdit && isLocalDrill(row),
                                '演练与培训附件',
                                DRILL_ATTACHMENT_CATEGORIES,
                              )
                            "
                            >附件</el-dropdown-item
                          >
                          <el-dropdown-item
                            v-if="canDrillRevise && isLocalDrill(row) && row.status === 'DONE' && row.planId"
                            @click="handleRevisePlanFromDrill(row)"
                            >{{ row.revisedPlanId ? '查看修订稿' : '一键修订预案' }}</el-dropdown-item
                          >
                          <el-dropdown-item
                            v-if="canDrillEdit && isLocalDrill(row) && row.status === 'PLANNED'"
                            divided
                            @click="cancelDrill(row)"
                            >取消计划</el-dropdown-item
                          >
                          <el-dropdown-item
                            v-if="canDrillEdit && isLocalDrill(row) && row.status !== 'DONE'"
                            @click="removeDrill(row)"
                            >删除</el-dropdown-item
                          >
                        </el-dropdown-menu>
                      </template>
                    </el-dropdown>
                  </div>
                </template>
              </el-table-column>
              <template #empty>
                <AppEmptyState compact description="暂无演练与培训计划" />
              </template>
            </el-table>
          </div>
        </div>
      </AppWorkspaceCard>
    </div>

    <!-- 演练表单 -->
    <el-dialog
      v-model="drillDialog"
      :title="drillForm.drillId ? '编辑演练 / 培训' : '新增演练 / 培训'"
      width="680px"
    >
      <el-form label-position="top">
        <el-form-item label="名称" required>
          <el-input v-model="drillForm.drillName" maxlength="200" />
        </el-form-item>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="类型">
              <el-select v-model="drillForm.drillType" style="width: 100%" @change="onDrillTypeChange">
                <el-option label="演练" value="DRILL" />
                <el-option label="培训" value="TRAINING" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="开展方式">
              <el-select
                v-model="drillForm.drillMode"
                :disabled="drillForm.drillType === 'TRAINING'"
                style="width: 100%"
              >
                <el-option v-if="drillForm.drillType !== 'TRAINING'" label="现场演练" value="FIELD" />
                <el-option
                  v-if="drillForm.drillType !== 'TRAINING'"
                  label="桌面模拟推演"
                  value="DESKTOP"
                />
                <el-option
                  v-if="drillForm.drillType === 'TRAINING'"
                  label="专题培训"
                  value="TRAINING"
                />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item
              :label="drillForm.drillMode === 'DESKTOP' ? '关联预案（桌面推演必填）' : '关联预案（可选）'"
              :required="drillForm.drillMode === 'DESKTOP'"
            >
              <el-select
                v-model="drillForm.planId"
                filterable
                clearable
                placeholder="仅可选择已发布预案"
                style="width: 100%"
              >
                <el-option
                  v-for="item in publishedPlans"
                  :key="item.planId"
                  :label="`${item.planName}（${item.version}）`"
                  :value="item.planId"
                />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="计划日期" required>
              <el-date-picker
                v-model="drillForm.plannedDate"
                type="date"
                value-format="YYYY-MM-DD"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="组织单位">
              <el-input v-model="drillForm.organizer" />
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="参演应急人员（本机构已审台账）">
              <el-select
                v-model="drillSelectedStaffIds"
                multiple
                filterable
                clearable
                collapse-tags
                collapse-tags-tooltip
                :loading="drillStaffLoading"
                placeholder="可多选本机构已审核通过的应急人员"
                style="width: 100%"
              >
                <el-option
                  v-for="s in drillStaffOptions"
                  :key="s.staffId"
                  :label="`${s.staffName}${s.post ? `（${s.post}）` : ''}${s.teamName ? ` - ${s.teamName}` : ''}`"
                  :value="s.staffId"
                />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item label="外部 / 补充参演人员">
              <el-input
                v-model="drillForm.participants"
                placeholder="如 高速交警 4 人、养护工区 12 人（与已选应急人员自动合并展示）"
              />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button @click="drillDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitDrill">保存</el-button>
      </template>
    </el-dialog>

    <!-- 完成登记 / 桌面模拟推演 -->
    <el-dialog
      v-model="finishVisible"
      :title="finishRow?.drillMode === 'DESKTOP' ? '桌面模拟推演与完成登记' : '演练 / 培训完成登记'"
      :width="finishRow?.drillMode === 'DESKTOP' ? '820px' : '560px'"
    >
      <el-form label-position="top">
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="实际日期">
              <el-date-picker
                v-model="finishForm.actualDate"
                type="date"
                value-format="YYYY-MM-DD"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col v-if="finishRow?.drillType !== 'TRAINING'" :span="12">
            <el-form-item label="需要整改闭环">
              <el-switch
                v-model="finishForm.needRectify"
                active-text="需要整改"
                inactive-text="无需整改"
              />
            </el-form-item>
          </el-col>
        </el-row>
        <template v-if="finishRow?.drillMode === 'DESKTOP'">
          <div class="sim-section-head">
            <span>模拟推演节点检核（来源于关联预案流程节点）</span>
          </div>
          <div v-loading="finishNodesLoading" style="margin-bottom: 12px">
            <el-table
              v-if="finishForm.simSteps.length"
              :data="finishForm.simSteps"
              size="small"
              max-height="260"
            >
              <el-table-column prop="no" label="#" width="46" align="center" />
              <el-table-column prop="name" label="流程节点" min-width="140" show-overflow-tooltip />
              <el-table-column prop="owner" label="责任岗位" width="110" show-overflow-tooltip />
              <el-table-column prop="duration" label="计划时限" width="90" />
              <el-table-column label="推演结论" width="120">
                <template #default="{ row }">
                  <el-select v-model="row.status" size="small" style="width: 100%">
                    <el-option label="达标" value="PASS" />
                    <el-option label="发现问题" value="ISSUE" />
                    <el-option label="跳过" value="SKIP" />
                  </el-select>
                </template>
              </el-table-column>
              <el-table-column label="实耗(分)" width="100">
                <template #default="{ row }">
                  <el-input-number
                    v-model="row.actualMinutes"
                    :min="0"
                    :max="9999"
                    size="small"
                    controls-position="right"
                    style="width: 100%"
                  />
                </template>
              </el-table-column>
              <el-table-column label="节点记录" min-width="150">
                <template #default="{ row }">
                  <el-input v-model="row.note" size="small" maxlength="200" placeholder="检核记录" />
                </template>
              </el-table-column>
            </el-table>
            <el-alert
              v-else-if="!finishNodesLoading"
              type="info"
              :closable="false"
              show-icon
              title="关联预案暂未配置流程节点，可直接填写下方演练结果与发现问题后提交。"
            />
          </div>
        </template>
        <el-form-item
          :label="
            finishRow?.drillType === 'TRAINING'
              ? '培训总结'
              : finishRow?.drillMode === 'DESKTOP'
                ? '演练结果（留空将按节点检核自动生成摘要）'
                : '演练结果'
          "
        >
          <el-input v-model="finishForm.result" type="textarea" :rows="3" maxlength="1000" />
        </el-form-item>
        <el-form-item :label="finishRow?.drillType === 'TRAINING' ? '备注与建议' : '发现问题与改进建议'">
          <el-input v-model="finishForm.issues" type="textarea" :rows="3" maxlength="1000" />
        </el-form-item>
        <el-row v-if="finishRow?.drillType !== 'TRAINING' && finishForm.needRectify" :gutter="12">
          <el-col :span="12">
            <el-form-item label="整改责任人" required>
              <el-input
                v-model="finishForm.rectifyOwner"
                maxlength="100"
                placeholder="填写整改责任人姓名"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="整改期限">
              <el-date-picker
                v-model="finishForm.rectifyDueDate"
                type="date"
                value-format="YYYY-MM-DD"
                placeholder="选填"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button @click="finishVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitFinish">登记完成</el-button>
      </template>
    </el-dialog>

    <!-- 整改闭环登记 -->
    <el-dialog v-model="rectifyVisible" title="演练整改闭环登记" width="520px">
      <el-descriptions v-if="rectifyRow" :column="2" border size="small" style="margin-bottom: 12px">
        <el-descriptions-item label="演练名称" :span="2">{{
          rectifyRow.drillName
        }}</el-descriptions-item>
        <el-descriptions-item label="整改责任人">{{
          text(rectifyRow.rectifyOwner)
        }}</el-descriptions-item>
        <el-descriptions-item label="整改期限">{{
          text(rectifyRow.rectifyDueDate)
        }}</el-descriptions-item>
        <el-descriptions-item label="发现问题" :span="2">{{
          text(rectifyRow.issues)
        }}</el-descriptions-item>
      </el-descriptions>
      <el-form label-position="top">
        <el-form-item label="整改完成说明">
          <el-input
            v-model="rectifyNote"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
            placeholder="选填，留空默认记录“已完成整改”"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="rectifyVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitRectify">确认闭环</el-button>
      </template>
    </el-dialog>

    <!-- 演练与推演详情 -->
    <el-drawer v-model="drillDetailVisible" title="演练与推演详情" size="var(--drawer-md)">
      <template v-if="drillDetailRow">
        <el-descriptions :column="2" border size="small" style="margin-bottom: 14px">
          <el-descriptions-item label="名称" :span="2">{{
            drillDetailRow.drillName
          }}</el-descriptions-item>
          <el-descriptions-item label="类型">{{
            drillTypeLabel(drillDetailRow.drillType)
          }}</el-descriptions-item>
          <el-descriptions-item label="开展方式">{{
            drillModeLabel(drillDetailRow.drillMode)
          }}</el-descriptions-item>
          <el-descriptions-item label="关联预案" :span="2">{{
            text(drillDetailRow.planName)
          }}</el-descriptions-item>
          <el-descriptions-item label="计划日期">{{
            text(drillDetailRow.plannedDate)
          }}</el-descriptions-item>
          <el-descriptions-item label="实际日期">{{
            text(drillDetailRow.actualDate)
          }}</el-descriptions-item>
          <el-descriptions-item label="组织单位">{{
            text(drillDetailRow.organizer)
          }}</el-descriptions-item>
          <el-descriptions-item label="参演人员">{{
            text(drillDetailRow.participants)
          }}</el-descriptions-item>
          <el-descriptions-item label="演练结果" :span="2">{{
            text(drillDetailRow.result)
          }}</el-descriptions-item>
          <el-descriptions-item label="发现问题" :span="2">{{
            text(drillDetailRow.issues)
          }}</el-descriptions-item>
          <el-descriptions-item label="整改状态">
            <AppStatusTag
              :status="rectifyStatusLabel(drillDetailRow.rectifyStatus)"
              :type="rectifyStatusTag(drillDetailRow.rectifyStatus)"
            />
          </el-descriptions-item>
          <el-descriptions-item label="整改责任人 / 期限">
            {{ text(drillDetailRow.rectifyOwner) }} / {{ text(drillDetailRow.rectifyDueDate) }}
          </el-descriptions-item>
          <el-descriptions-item v-if="drillDetailRow.rectifyNote" label="整改说明" :span="2">
            {{ drillDetailRow.rectifyNote }}
          </el-descriptions-item>
          <el-descriptions-item v-if="drillDetailRow.revisedPlanId" label="关联修订稿" :span="2">
            <el-button
              v-if="canDrillRevise && isLocalDrill(drillDetailRow)"
              link
              type="primary"
              @click="handleRevisePlanFromDrill(drillDetailRow)"
            >
              {{ drillDetailRow.revisedPlanName || '打开修订稿' }}
              {{ drillDetailRow.revisedPlanVersion ? `（${drillDetailRow.revisedPlanVersion}）` : '' }}
            </el-button>
            <span v-else>
              {{ drillDetailRow.revisedPlanName || '修订稿' }}
              {{ drillDetailRow.revisedPlanVersion ? `（${drillDetailRow.revisedPlanVersion}）` : '' }}
            </span>
          </el-descriptions-item>
        </el-descriptions>
        <template v-if="drillDetailRow.simSteps?.length">
          <div class="sim-section-head"><span>桌面推演节点检核记录</span></div>
          <el-table :data="drillDetailRow.simSteps" size="small">
            <el-table-column prop="no" label="#" width="46" align="center" />
            <el-table-column prop="name" label="节点" min-width="140" />
            <el-table-column prop="owner" label="责任岗位" width="110" />
            <el-table-column label="结论" width="90" align="center">
              <template #default="{ row }">
                <AppStatusTag
                  :status="simStatusLabel(row.status)"
                  :type="simStatusTag(row.status)"
                />
              </template>
            </el-table-column>
            <el-table-column label="实耗(分)" width="80" align="right">
              <template #default="{ row }">{{ row.actualMinutes ?? '—' }}</template>
            </el-table-column>
            <el-table-column prop="note" label="节点记录" min-width="150" show-overflow-tooltip />
          </el-table>
        </template>
      </template>
    </el-drawer>

    <PlanAttachmentDrawer
      v-model="attachmentVisible"
      :biz-type="attachmentBizType"
      :biz-id="attachmentBizId"
      :can-upload="attachmentCanUpload"
      :title="attachmentTitle"
      :categories="attachmentCategories"
    />
  </section>
</template>

<style scoped>
.plan-page {
  gap: var(--space-3);
}
.toolbar,
.toolbar-right,
.cell-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.toolbar {
  margin-bottom: 10px;
}
.toolbar-right {
  margin-left: auto;
}
.cell-actions {
  gap: 4px;
}
.page-card {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  overflow: hidden;
  padding: 0;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow);
}
.tab-pane {
  display: flex;
  height: 100%;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  overflow: hidden;
  padding: 10px 16px;
}
.tab-pane > .toolbar {
  flex: 0 0 auto;
  margin-bottom: 10px;
}
.pane-filter {
  flex: 0 0 auto;
  margin-bottom: 4px;
}
.pane-table {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
}
.sim-section-head {
  margin: 4px 0 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-1, var(--el-text-color-primary));
}
</style>
