<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import AppKpiStrip from '@/components/common/AppKpiStrip.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import { formatDateTime } from '@/utils/format'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import { ArrowDown, Download, Plus, Refresh, Search } from '@element-plus/icons-vue'
import {
  abolishPlanDoc,
  addPlanRefDoc,
  approvePlanDoc,
  deletePlanDoc,
  deletePlanRefDoc,
  editPlanRefDoc,
  exportPlanDocs,
  getPlanDoc,
  getPlanSummary,
  listPlanDocs,
  matchPlanDocs,
  listPlanRefDocs,
  listPlanVersions,
  listPlanGuidances,
  submitPlanGuidance,
  type PlanGuidance,
  publishPlanDoc,
  reviewPlanDoc,
  submitPlanDoc,
  withdrawPlanDoc,
} from '@/api/plan'
import { getEvalPlanScore } from '@/api/evaluation'
import { getApprovalByBiz } from '@/api/approval'
import { refreshApprovalTodoCount } from '@/composables/useApprovalBadge'
import { useAuthStore } from '@/stores/auth'
import { useDictOptions } from '@/composables/useDictOptions'
import AppApprovalPanel from '@/components/common/AppApprovalPanel.vue'
import PlanAttachmentDrawer from './PlanAttachmentDrawer.vue'
import {
  type PlanBasisDoc,
  type PlanDoc,
  type PlanSummary,
  type PlanVersion,
} from '@/types/plan'
import { downloadBlob } from '@/utils/download'
import { useVisualRegions } from '@/composables/useVisualRegions'

const authStore = useAuthStore()
/** 标准区域与路线候选：预案匹配条件统一从一张图区域坐标选择 */
const { regionOptions, roadOptions } = useVisualRegions()
const route = useRoute()
const router = useRouter()
const readOnly = computed(() => authStore.readOnly)
const can = (permission: string) => authStore.hasPermission(permission)
const canWrite = (permission: string) => !readOnly.value && can(permission)
const canDocCreate = computed(() => canWrite('plan:doc:create'))
const canDocEdit = computed(() => canWrite('plan:doc:edit'))
const canDocDelete = computed(() => canWrite('plan:doc:delete'))
const canDocSubmit = computed(() => canWrite('plan:doc:submit'))
const canDocApprove = computed(() => canWrite('plan:doc:approve'))
const canDocPublish = computed(() => canWrite('plan:doc:publish'))
const canDocReview = computed(() => canDocApprove.value || canDocPublish.value)
const canDocWithdraw = computed(() => canDocSubmit.value || canDocEdit.value)
const canDocAbolish = computed(() => canWrite('plan:doc:abolish'))
const canDocExport = computed(() => can('plan:doc:export'))
const approvalPanelRef = ref<InstanceType<typeof AppApprovalPanel>>()
const canRefEdit = computed(() => canWrite('plan:ref:edit'))
const canMatch = computed(() => can('plan:doc:list') || can('plan:event:match'))

const { dictOptions, loadDictOptions } = useDictOptions([
  'emg_event_type',
  'emg_plan_category',
  'emg_event_level',
  'emg_impact_degree',
  'emg_impact_scope',
])
const EVENT_TYPES = computed(() => (dictOptions.emg_event_type || []).map((item) => item.value))
const PLAN_CATEGORIES = computed(() =>
  (dictOptions.emg_plan_category || []).map((item) => item.value),
)
const LEVELS = computed(() => (dictOptions.emg_event_level || []).map((item) => item.value))
const IMPACT_DEGREES = computed(() =>
  (dictOptions.emg_impact_degree || []).map((item) => item.value),
)
const IMPACT_SCOPES = computed(() => (dictOptions.emg_impact_scope || []).map((item) => item.value))
const REF_CATEGORIES = ['总体预案参考', '指导意见', '管理办法', '工作指引']

const DOC_STATUS: Record<string, string> = {
  DRAFT: '草稿',
  PENDING: '待审核',
  TO_PUBLISH: '待发布',
  PUBLISHED: '已发布',
  ABOLISHED: '已废止',
}
const REF_STATUS: Record<string, string> = { CURRENT: '现行', ABOLISHED: '已废止' }
const VERSION_ACTIONS: Record<string, string> = {
  CREATE: '新建',
  UPDATE: '修改',
  SUBMIT: '提交审核',
  WITHDRAW: '撤回提交',
  APPROVE: '审核通过',
  REJECT: '审核退回',
  PUBLISH: '发布',
  ABOLISH: '废止',
  HISTORY: '历史归档',
  REVIEW: '复审',
}
const tab = ref<'docs' | 'ref'>('docs')
const loading = ref(false)
const submitting = ref(false)
const summary = reactive<PlanSummary>(createSummary())

// ------------------------------------------------------------------ 预案库
const docKeyword = ref('')
const docCategory = ref('')
const docEventType = ref('')
const docLevel = ref('')
const docStatus = ref('')
const docReviewDueOnly = ref(false)
const detailEvalScore = ref<number | null>(null)
const docs = ref<PlanDoc[]>([])
const planPage = ref(1)
const planPageSize = ref(20)
const pagedDocs = computed(() =>
  docs.value.slice((planPage.value - 1) * planPageSize.value, planPage.value * planPageSize.value),
)
const docsLoading = ref(false)

const detailVisible = ref(false)
const detailLoading = ref(false)
const detailDoc = ref<PlanDoc>()
const detailVersions = ref<PlanVersion[]>([])

const reviewVisible = ref(false)
const reviewRemark = ref('')
const reviewRow = ref<PlanDoc>()

/** 统一审核弹窗：通过 / 驳回同一入口，驳回必填意见；有发布权时支持顺手直接发布 */
const auditVisible = ref(false)
const auditMode = ref<'PASS' | 'REJECT'>('PASS')
const auditRemark = ref('')
const auditPublishNow = ref(false)
const auditEffectiveDate = ref(today())
const auditRow = ref<PlanDoc>()

const publishVisible = ref(false)
const publishDate = ref(today())
const publishRow = ref<PlanDoc>()

// ------------------------------------------------------------------ 参考文件
const refKeyword = ref('')
const refStatus = ref('')
const refDocs = ref<PlanBasisDoc[]>([])
const refLoading = ref(false)
const refDialog = ref(false)
const refForm = reactive<Partial<PlanBasisDoc>>({})

// ------------------------------------------------------------------ 附件
const attachmentVisible = ref(false)
const attachmentBizType = ref('BASIS_DOC')
const attachmentBizId = ref<number>()
const attachmentCanUpload = ref(false)
const attachmentTitle = ref('附件')
const attachmentCategories = ref<string[] | undefined>(undefined)

function applyTabFromRoute(raw: unknown) {
  const val = String(raw || '')
  // 旧站内信路由兼容：?tab=drill 自动跳转到独立的「演练与培训」页面
  if (val === 'drill') {
    if (can('plan:drill:list')) {
      void router.replace('/plan/drills')
    }
    return
  }
  if (val === 'docs' || val === 'ref') {
    tab.value = val
  }
}

/** 消息铃铛「上级预案指导意见」带 planId 直达对应预案详情抽屉 */
function applyPlanIdFromRoute(raw: unknown) {
  const val = Number(Array.isArray(raw) ? raw[0] : raw)
  if (Number.isFinite(val) && val > 0) void openDetailById(val)
}

onMounted(() => {
  applyTabFromRoute(route.query.tab)
  applyPlanIdFromRoute(route.query.planId)
  void loadDictOptions()
  void reload()
})

watch(
  () => route.query.tab,
  (value) => {
    applyTabFromRoute(value)
  },
)

watch(
  () => route.query.planId,
  (value) => {
    applyPlanIdFromRoute(value)
  },
)

watch(
  () => authStore.scopeVersion,
  () => {
    docs.value = []
    refDocs.value = []
    planPage.value = 1
    Object.assign(summary, createSummary())
    detailVisible.value = false
    reviewVisible.value = false
    auditVisible.value = false
    publishVisible.value = false
    refDialog.value = false
    attachmentVisible.value = false
    guidanceVisible.value = false
    matchVisible.value = false
    void reload()
  },
)

function today() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
}

function createSummary(): PlanSummary {
  return {
    plan: { total: 0, published: 0, pending: 0, drafts: 0, abolished: 0, reviewDue: 0 },
    event: { total: 0, pending: 0, generated: 0, pushed: 0, closed: 0 },
    templatePublished: 0,
    drillPlanned: 0,
  }
}

async function reload() {
  loading.value = true
  try {
    await Promise.all([loadSummary(), loadDocs(), loadRefDocs()])
  } finally {
    loading.value = false
  }
}

async function loadSummary() {
  try {
    Object.assign(summary, await getPlanSummary())
  } catch {
    Object.assign(summary, createSummary())
  }
}

function resetDocs() {
  docKeyword.value = ''
  docCategory.value = ''
  docEventType.value = ''
  docLevel.value = ''
  docStatus.value = ''
  docReviewDueOnly.value = false
  planPage.value = 1
  void loadDocs()
}

// 预案库筛选变化后回到第一页
watch(
  () => [
    docKeyword.value,
    docCategory.value,
    docEventType.value,
    docLevel.value,
    docStatus.value,
    docReviewDueOnly.value,
  ],
  () => {
    planPage.value = 1
  },
)

async function loadDocs() {
  docsLoading.value = true
  try {
    docs.value = await listPlanDocs({
      keyword: docKeyword.value.trim(),
      category: docCategory.value,
      eventType: docEventType.value,
      level: docLevel.value,
      status: docStatus.value,
      reviewDueOnly: docReviewDueOnly.value || undefined,
    })
  } catch {
    docs.value = []
  } finally {
    docsLoading.value = false
  }
}

async function exportDocs() {
  try {
    const blob = await exportPlanDocs({
      keyword: docKeyword.value.trim(),
      category: docCategory.value,
      eventType: docEventType.value,
      level: docLevel.value,
      status: docStatus.value,
    })
    saveBlob(blob, '应急预案台账.csv')
  } catch {
    /* request 层提示 */
  }
}

function saveBlob(blob: globalThis.Blob, fileName: string) {
  downloadBlob(blob, fileName)
}

function openCreateDoc() {
  void router.push('/plan/editor')
}

async function openEditDoc(row: PlanDoc) {
  if (row.status === 'PUBLISHED') {
    const confirmed = await ElMessageBox.confirm(
      `「${row.planName}」已发布，编辑后将生成新的修订版本并重新走审核发布流程，确认继续？`,
      '编辑已发布预案',
      { type: 'warning' },
    ).catch(() => false)
    if (!confirmed) return
  }
  void router.push({ path: '/plan/editor', query: { planId: String(row.planId) } })
}

async function openDetail(row: PlanDoc) {
  const planId = row.planId
  if (!planId) return
  await openDetailById(planId)
}

async function openDetailById(planId: number) {
  detailVisible.value = true
  detailLoading.value = true
  detailDoc.value = undefined
  detailVersions.value = []
  detailEvalScore.value = null
  try {
    const [doc, versions, evalScore] = await Promise.all([
      getPlanDoc(planId),
      listPlanVersions(planId),
      getEvalPlanScore(planId).catch(() => null),
    ])
    detailDoc.value = doc
    detailVersions.value = versions
    detailEvalScore.value = evalScore ?? null
    detailGuidances.value = []
    if (doc.guidances?.length) {
      detailGuidances.value = doc.guidances as PlanGuidance[]
    } else {
      try {
        detailGuidances.value = await listPlanGuidances(planId)
      } catch {
        detailGuidances.value = []
      }
    }
  } catch {
    /* request 层提示 */
  } finally {
    detailLoading.value = false
  }
}

async function submitDoc(row: PlanDoc) {
  const planId = row.planId
  if (!planId) return
  const confirmed = await ElMessageBox.confirm(`确认提交「${row.planName}」审核？`, '提交审核', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await submitPlanDoc(planId)
    await loadDocs()
    await loadSummary()
    const updated = docs.value.find((item) => item.planId === planId)
    ElMessage.success(updated?.status === 'TO_PUBLISH' ? '已免审通过，待发布' : '已提交审核')
    if (detailVisible.value && detailDoc.value?.planId === planId) {
      await openDetailById(planId)
      await approvalPanelRef.value?.refresh()
    }
  } catch {
    /* request 层提示 */
  }
}

async function withdrawDoc(row: PlanDoc) {
  const planId = row.planId
  if (!planId) return
  const confirmed = await ElMessageBox.confirm(
    `确认撤回「${row.planName}」？撤回后将退回草稿状态并清空旧审核意见，可重新编辑提交。`,
    '撤回提交',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  try {
    await withdrawPlanDoc(planId)
    ElMessage.success('已撤回至草稿')
    await loadDocs()
    await loadSummary()
    if (detailVisible.value && detailDoc.value?.planId === planId) {
      await openDetailById(planId)
      await approvalPanelRef.value?.refresh()
    }
  } catch {
    /* request 层提示 */
  }
}

const auditIsFinalStep = ref(false)
const auditStepChecking = ref(false)

function openAudit(row: PlanDoc) {
  auditRow.value = row
  auditMode.value = 'PASS'
  auditRemark.value = ''
  auditPublishNow.value = canDocPublish.value
  auditEffectiveDate.value = today()
  auditIsFinalStep.value = false
  auditStepChecking.value = Boolean(row.planId)
  auditVisible.value = true
  if (row.planId) {
    void getApprovalByBiz('PLAN_DOC', row.planId)
      .then((detail) => {
        if (auditRow.value?.planId === row.planId) {
          auditIsFinalStep.value = detail?.isFinalStep ?? true
          if (!auditIsFinalStep.value) auditPublishNow.value = false
        }
      })
      .catch(() => {
        if (auditRow.value?.planId === row.planId) auditIsFinalStep.value = true
      })
      .finally(() => {
        if (auditRow.value?.planId === row.planId) auditStepChecking.value = false
      })
  }
}

async function submitAudit() {
  const row = auditRow.value
  if (!row?.planId) return
  const approved = auditMode.value === 'PASS'
  if (!approved && !auditRemark.value.trim()) {
    ElMessage.warning('请填写驳回原因')
    return
  }
  const publishNow = approved && canDocPublish.value && auditIsFinalStep.value && auditPublishNow.value
  submitting.value = true
  try {
    await approvePlanDoc(
      row.planId,
      approved,
      auditRemark.value.trim(),
      publishNow ? { publishNow: true, effectiveDate: auditEffectiveDate.value || undefined } : undefined,
    )
    auditVisible.value = false
    void refreshApprovalTodoCount()
    await loadDocs()
    await loadSummary()
    const updated = docs.value.find((item) => item.planId === row.planId)
    if (!approved) {
      ElMessage.success('已驳回')
    } else if (updated?.status === 'PENDING') {
      ElMessage.success('当前节点已通过，已流转至下一审批节点')
    } else if (updated?.status === 'PUBLISHED' || publishNow) {
      ElMessage.success('审核通过并已发布生效')
    } else {
      ElMessage.success('审核通过，待发布')
    }
    if (detailVisible.value && detailDoc.value?.planId === row.planId) {
      await openDetailById(row.planId)
      await approvalPanelRef.value?.refresh()
    }
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

/** 行内「更多」：无可用子项时必须返回空数组以隐藏下拉 */
function rowMoreActions(row: PlanDoc) {
  const actions: Array<{ key: string; label: string; run: () => void }> = []
  if (canDocWithdraw.value && ['PENDING', 'TO_PUBLISH'].includes(row.status || '')) {
    actions.push({ key: 'withdraw', label: '撤回提交', run: () => void withdrawDoc(row) })
  }
  if (canDocAbolish.value && row.status === 'PUBLISHED') {
    actions.push({ key: 'abolish', label: '废止', run: () => void abolishDoc(row) })
  }
  if (canDocDelete.value && row.status === 'DRAFT') {
    actions.push({ key: 'delete', label: '删除', run: () => void removeDoc(row) })
  }
  return actions
}

function openPublish(row: PlanDoc) {
  publishRow.value = row
  publishDate.value = today()
  publishVisible.value = true
}

async function submitPublish() {
  const row = publishRow.value
  if (!row?.planId) return
  const confirmed = await ElMessageBox.confirm(
    `确认发布「${row.planName}」？生效日期：${publishDate.value || '发布即生效'}。`,
    '发布预案',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  submitting.value = true
  try {
    await publishPlanDoc(row.planId, publishDate.value || undefined)
    ElMessage.success('预案已发布')
    publishVisible.value = false
    await loadDocs()
    await loadSummary()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

function openReview(row: PlanDoc | undefined) {
  if (!row?.planId) return
  reviewRow.value = row
  reviewRemark.value = ''
  reviewVisible.value = true
}

async function submitReview() {
  const row = reviewRow.value
  if (!row?.planId) return
  submitting.value = true
  try {
    await reviewPlanDoc(row.planId, reviewRemark.value.trim() || undefined)
    ElMessage.success('复审已登记，下次复审日期已顺延')
    reviewVisible.value = false
    await loadDocs()
    await loadSummary()
    if (detailVisible.value) await openDetail(row)
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function abolishDoc(row: PlanDoc) {
  const planId = row.planId
  if (!planId) return
  const result = await ElMessageBox.prompt(`请填写废止「${row.planName}」的原因`, '废止预案', {
    inputValidator: (value) => (value?.trim() ? true : '请填写废止原因'),
    confirmButtonText: '确认废止',
    type: 'warning',
  }).catch(() => undefined)
  if (!result) return
  try {
    await abolishPlanDoc(planId, result.value.trim())
    ElMessage.success('预案已废止')
    await loadDocs()
    await loadSummary()
  } catch {
    /* request 层提示 */
  }
}

async function removeDoc(row: PlanDoc) {
  const planId = row.planId
  if (!planId) return
  const promptRes = await ElMessageBox.prompt(
    `确认删除草稿预案「${row.planName}」？系统将核查无事件、处置方案、演练及案例关联后删除。`,
    '删除预案',
    {
      type: 'warning',
      inputPlaceholder: '请输入删除原因（可选，将记录到操作审计日志）',
      confirmButtonText: '确认删除',
      cancelButtonText: '取消',
    },
  ).catch(() => null)
  if (!promptRes) return
  try {
    await deletePlanDoc(planId, promptRes.value)
    ElMessage.success('已删除')
    await loadDocs()
    await loadSummary()
  } catch {
    /* request 层提示 */
  }
}

/* ------------------------------------------------------- 上级指导意见（FLOW-04） */
const guidanceVisible = ref(false)
const guidanceSaving = ref(false)
const guidanceComment = ref('')
const guidanceTarget = ref<PlanDoc>()
const detailGuidances = ref<PlanGuidance[]>([])

/** 上级视角：含下级视图且预案属于下级机构时，只能下发指导意见，不能审批/发布/编辑 */
const canGuideDetail = computed(() => {
  const doc = detailDoc.value
  if (!doc || !readOnly.value) return false
  if (doc.orgId === authStore.userInfo?.currentOrgId) return false
  return authStore.hasPermission('plan:doc:approve')
})

function openGuidance() {
  const doc = detailDoc.value
  if (!doc?.planId) return
  guidanceTarget.value = doc
  guidanceComment.value = ''
  guidanceVisible.value = true
}

async function submitGuidance() {
  const doc = guidanceTarget.value
  if (!doc?.planId || guidanceSaving.value) return
  const comment = guidanceComment.value.trim()
  if (!comment) {
    ElMessage.warning('请填写指导意见')
    return
  }
  if (comment.length > 1000) {
    ElMessage.warning('指导意见不能超过 1000 字')
    return
  }
  guidanceSaving.value = true
  try {
    await submitPlanGuidance(doc.planId, comment)
    ElMessage.success('指导意见已下发，下级单位将收到站内通知')
    guidanceVisible.value = false
    detailGuidances.value = await listPlanGuidances(doc.planId)
  } catch {
    /* request 层提示 */
  } finally {
    guidanceSaving.value = false
  }
}

function isLocalRef(row: PlanBasisDoc) {
  return row.orgId === authStore.userInfo?.currentOrgId
}

// ------------------------------------------------------------------ 参考文件
async function loadRefDocs() {
  refLoading.value = true
  try {
    refDocs.value = await listPlanRefDocs({
      keyword: refKeyword.value.trim(),
      status: refStatus.value,
    })
  } catch {
    refDocs.value = []
  } finally {
    refLoading.value = false
  }
}

function openRef(row?: PlanBasisDoc) {
  Object.assign(refForm, {
    docId: row?.docId,
    title: row?.title || '',
    category: row?.category || '指导意见',
    issuer: row?.issuer || '',
    docNo: row?.docNo || '',
    docVersion: row?.docVersion || '',
    issuedAt: row?.issuedAt || '',
    status: row?.status || 'CURRENT',
    summary: row?.summary || '',
    fileName: row?.fileName || '',
  })
  refDialog.value = true
}

async function submitRef() {
  if (!refForm.title?.trim()) {
    ElMessage.warning('请填写文件名称')
    return
  }
  const confirmed = await ElMessageBox.confirm(
    refForm.docId ? '确认保存参考文件修改？' : '确认新增该参考文件？',
    '保存参考文件',
  ).catch(() => false)
  if (!confirmed) return
  submitting.value = true
  try {
    const payload: PlanBasisDoc = {
      docId: refForm.docId,
      title: refForm.title?.trim() || '',
      category: refForm.category,
      issuer: refForm.issuer,
      docNo: refForm.docNo,
      docVersion: refForm.docVersion,
      issuedAt: refForm.issuedAt,
      status: refForm.status,
      summary: refForm.summary,
      fileName: refForm.fileName,
    }
    if (payload.docId) await editPlanRefDoc(payload)
    else await addPlanRefDoc(payload)
    ElMessage.success(refForm.docId ? '参考文件已更新' : '参考文件已新增')
    refDialog.value = false
    await loadRefDocs()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function removeRef(row: PlanBasisDoc) {
  const docId = row.docId
  if (!docId) return
  const confirmed = await ElMessageBox.confirm(`确认删除参考文件「${row.title}」？`, '删除参考文件', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deletePlanRefDoc(docId)
    ElMessage.success('已删除')
    await loadRefDocs()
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

// ------------------------------------------------------------------ 预案匹配
const matchVisible = ref(false)
const matchLoading = ref(false)
const matchRows = ref<
  Array<{ sourceType?: 'PLAN' | 'TEMPLATE'; templateId?: number; plan: PlanDoc; score: number }>
>([])
const matchForm = reactive({
  category: '',
  level: '',
  impact: '',
  impactScope: '',
  road: '',
  region: '',
  keyword: '',
})

function openMatch() {
  Object.assign(matchForm, {
    category: '',
    level: '',
    impact: '',
    impactScope: '',
    road: '',
    region: '',
    keyword: '',
  })
  matchRows.value = []
  matchVisible.value = true
}

async function runMatch() {
  matchLoading.value = true
  try {
    matchRows.value = await matchPlanDocs({ ...matchForm })
  } catch {
    matchRows.value = []
  } finally {
    matchLoading.value = false
  }
}

// ------------------------------------------------------------------ 展示
function docStatusLabel(status?: string) {
  return status ? DOC_STATUS[status] || status : '—'
}
function versionActionLabel(action?: string) {
  return action ? VERSION_ACTIONS[action] || action : '—'
}
function refStatusLabel(status?: string) {
  return status ? REF_STATUS[status] || status : '—'
}
function text(value?: string | number | null) {
  return value === undefined || value === null || value === '' ? '—' : String(value)
}
</script>

<template>
  <section class="plan-page app-page--fixed">
    <AppPageHeader title="预案库">
      <template #tabs>
        <el-radio-group v-model="tab" aria-label="预案库视图">
          <el-radio-button value="docs">预案库</el-radio-button>
          <el-radio-button value="ref">参考文件</el-radio-button>
        </el-radio-group>
      </template>
      <template #actions>
        <template v-if="tab === 'docs'">
          <el-button v-if="canMatch" :icon="Search" @click="openMatch">预案匹配</el-button>
          <el-button v-if="canDocCreate" type="primary" :icon="Plus" @click="openCreateDoc"
            >新增预案</el-button
          >
        </template>
        <template v-else>
          <el-button v-if="canRefEdit" type="primary" :icon="Plus" @click="openRef()"
            >新增参考文件</el-button
          >
        </template>
      </template>
    </AppPageHeader>

    <ReadOnlyAlert v-if="readOnly" />

    <AppKpiStrip
      compact
      :items="[
        { label: '预案总数', value: `${summary.plan.total} 个`, tone: 'primary' },
        { label: '已发布', value: `${summary.plan.published} 个`, tone: 'success' },
        { label: '待审核待发布', value: `${summary.plan.pending} 个`, tone: 'warning' },
        { label: '草稿', value: `${summary.plan.drafts} 个` },
        { label: '待复审', value: `${summary.plan.reviewDue} 个`, tone: 'warning' },
        { label: '模板已发布', value: `${summary.templatePublished} 个` },
        { label: '事件待生成', value: `${summary.event.pending} 起`, tone: 'warning' },
        { label: '演练待办', value: `${summary.drillPlanned} 项`, tone: 'warning' },
      ]"
    />

    <div class="app-page__body">
    <AppWorkspaceCard :padded="false">
      <div v-show="tab === 'docs'" class="tab-pane pane-flex">
        <!-- 预案库 -->
          <div class="category-switch">
            <el-radio-group v-model="docCategory" aria-label="预案类型快捷切换" @change="loadDocs">
              <el-radio-button value="">全部</el-radio-button>
              <el-radio-button
                v-for="item in PLAN_CATEGORIES"
                :key="item"
                :value="item"
                >{{ item }}</el-radio-button
              >
            </el-radio-group>
          </div>
          <AppFilterBar
            class="pane-filter"
            actions-end
            :loading="docsLoading"
            @search="loadDocs"
            @reset="resetDocs"
          >
            <el-input
              v-model="docKeyword"
              class="app-filter-keyword"
              placeholder="预案名称 / 编号 / 关键字"
              clearable
              @keyup.enter="loadDocs"
            />
            <el-select
              v-model="docEventType"
              placeholder="事件类别"
              clearable
              filterable
              allow-create
              default-first-option
            >
              <el-option v-for="item in EVENT_TYPES" :key="item" :label="item" :value="item" />
            </el-select>
            <el-select v-model="docLevel" placeholder="级别" clearable>
              <el-option v-for="item in LEVELS" :key="item" :label="item" :value="item" />
            </el-select>
            <el-select v-model="docStatus" placeholder="状态" clearable>
              <el-option label="草稿" value="DRAFT" />
              <el-option label="待审核" value="PENDING" />
              <el-option label="待发布" value="TO_PUBLISH" />
              <el-option label="已发布" value="PUBLISHED" />
              <el-option label="已废止" value="ABOLISHED" />
            </el-select>
            <el-checkbox v-model="docReviewDueOnly" border @change="loadDocs">
              仅待复审 ({{ summary.plan.reviewDue }})
            </el-checkbox>
            <template #actions>
              <el-button v-if="canDocExport" :icon="Download" @click="exportDocs">导出</el-button>
              <el-button type="primary" :icon="Search" :loading="docsLoading" @click="loadDocs"
                >查询</el-button
              >
              <el-button @click="resetDocs">重置</el-button>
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
              v-loading="docsLoading"
              :data="pagedDocs"
              size="small"
              row-key="planId"
              height="100%"
              @row-click="openDetail"
            >
            <el-table-column label="预案名称" min-width="180" show-overflow-tooltip>
              <template #default="{ row }">
                <el-button link type="primary" @click.stop="openDetail(row)">{{
                  row.planName
                }}</el-button>
                <el-tag v-if="row.revisionOf" size="small" type="warning">修订稿</el-tag>
                <div class="muted">{{ row.planCode || '—' }}</div>
              </template>
            </el-table-column>
            <el-table-column prop="category" label="类型" width="80" />
            <el-table-column prop="orgName" label="所属单位" min-width="110" show-overflow-tooltip>
              <template #default="{ row }">{{ text(row.orgName) }}</template>
            </el-table-column>
            <el-table-column prop="eventType" label="事件类别" width="88" />
            <el-table-column label="级别 / 影响" width="110" show-overflow-tooltip>
              <template #default="{ row }">{{ text(row.levels) }}｜{{ text(row.impacts) }}</template>
            </el-table-column>
            <el-table-column label="适用路段 / 区域" min-width="140" show-overflow-tooltip>
              <template #default="{ row }">
                {{ text(row.roads) }}
                <span class="muted">｜{{ text(row.region) }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="version" label="版本" width="56" align="center" />
            <el-table-column label="状态" width="78" align="center">
              <template #default="{ row }">
                <AppStatusTag :status="docStatusLabel(row.status)" />
              </template>
            </el-table-column>
            <el-table-column label="更新人 / 时间" width="116">
              <template #default="{ row }">
                <div>{{ text(row.ownerName) }}</div>
                <span class="muted">{{ formatDateTime(row.updateTime) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="180" fixed="right" align="center">
              <template #default="{ row }">
                <div class="cell-actions" @click.stop>
                  <el-button link type="primary" @click="openDetail(row)">查看</el-button>
                  <el-button
                    v-if="canDocEdit && row.status === 'DRAFT'"
                    link
                    type="primary"
                    @click="openEditDoc(row)"
                    >编辑</el-button
                  >
                  <el-button
                    v-if="canDocSubmit && row.status === 'DRAFT'"
                    link
                    type="primary"
                    @click="submitDoc(row)"
                    >提交审核</el-button
                  >
                  <el-button
                    v-if="canDocApprove && row.status === 'PENDING'"
                    link
                    type="success"
                    @click="openAudit(row)"
                    >审核</el-button
                  >
                  <el-button
                    v-if="canDocPublish && row.status === 'TO_PUBLISH'"
                    link
                    type="primary"
                    @click="openPublish(row)"
                    >发布</el-button
                  >
                  <el-button
                    v-if="canDocEdit && row.status === 'PUBLISHED'"
                    link
                    type="primary"
                    @click="openEditDoc(row)"
                    >编辑</el-button
                  >
                  <el-dropdown v-if="rowMoreActions(row).length" trigger="click">
                    <el-button link type="primary"
                      >更多<el-icon aria-hidden="true"><ArrowDown /></el-icon></el-button
                    >
                    <template #dropdown>
                      <el-dropdown-menu>
                        <el-dropdown-item
                          v-for="action in rowMoreActions(row)"
                          :key="action.key"
                          @click="action.run()"
                          >{{ action.label }}</el-dropdown-item
                        >
                      </el-dropdown-menu>
                    </template>
                  </el-dropdown>
                </div>
              </template>
            </el-table-column>
            <template #empty>
              <AppEmptyState compact description="暂无预案" />
            </template>
          </el-table>
          </div>
          <AppPagination
            v-model:page="planPage"
            v-model:page-size="planPageSize"
            :total="docs.length"
          />
        </div>

        <!-- 参考文件 -->
        <div v-show="tab === 'ref'" class="tab-pane pane-flex">
          <AppFilterBar
            class="pane-filter"
            actions-end
            :loading="refLoading"
            @search="loadRefDocs"
          >
            <el-input
              v-model="refKeyword"
              class="app-filter-keyword"
              placeholder="文件名称 / 发文单位 / 发文字号"
              clearable
              @keyup.enter="loadRefDocs"
            />
            <el-select v-model="refStatus" placeholder="状态" clearable>
              <el-option label="现行" value="CURRENT" />
              <el-option label="已废止" value="ABOLISHED" />
            </el-select>
            <template #actions>
              <el-button type="primary" :icon="Search" :loading="refLoading" @click="loadRefDocs"
                >查询</el-button
              >
              <el-button
                :icon="Refresh"
                circle
                title="刷新"
                aria-label="刷新"
                :loading="loading"
                @click="loadRefDocs"
              />
            </template>
          </AppFilterBar>
          <div class="pane-table">
            <el-table
              v-loading="refLoading"
              :data="refDocs"
              size="small"
              row-key="docId"
              height="100%"
            >
            <el-table-column prop="title" label="文件名称" min-width="180" show-overflow-tooltip />
            <el-table-column prop="category" label="类型" width="90" />
            <el-table-column prop="issuer" label="发文单位" min-width="120" show-overflow-tooltip />
            <el-table-column prop="docNo" label="发文字号" width="130" show-overflow-tooltip />
            <el-table-column label="版本" width="60" align="center">
              <template #default="{ row }">{{ text(row.docVersion) }}</template>
            </el-table-column>
            <el-table-column label="发布日期" width="100" align="center">
              <template #default="{ row }">{{ formatDateTime(row.issuedAt) }}</template>
            </el-table-column>
            <el-table-column label="状态" width="76" align="center">
              <template #default="{ row }">
                <AppStatusTag
                  :status="refStatusLabel(row.status)"
                  :type="row.status === 'CURRENT' ? 'success' : 'info'"
                />
              </template>
            </el-table-column>
            <el-table-column label="操作" width="150" fixed="right" align="center">
              <template #default="{ row }">
                <el-button
                  link
                  type="primary"
                  @click="openAttachments('BASIS_DOC', row.docId, canRefEdit && isLocalRef(row), '参考文件附件')"
                  >附件</el-button
                >
                <el-button v-if="canRefEdit && isLocalRef(row)" link type="primary" @click="openRef(row)"
                  >编辑</el-button
                >
                <el-button v-if="canRefEdit && isLocalRef(row)" link type="danger" @click="removeRef(row)"
                  >删除</el-button
                >
              </template>
            </el-table-column>
            <template #empty>
              <AppEmptyState compact description="暂无参考文件" />
            </template>
          </el-table>
          </div>
        </div>
    </AppWorkspaceCard>
    </div>

    <!-- 预案详情 -->
    <el-drawer v-model="detailVisible" title="预案详情" size="var(--drawer-lg)">
      <div v-loading="detailLoading" class="detail-body">
        <template v-if="detailDoc">
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="预案名称">{{ detailDoc.planName }}</el-descriptions-item>
            <el-descriptions-item label="预案编号">{{ text(detailDoc.planCode) }}</el-descriptions-item>
            <el-descriptions-item label="类型">{{ detailDoc.category }}</el-descriptions-item>
            <el-descriptions-item label="事件类别">{{ detailDoc.eventType }}</el-descriptions-item>
            <el-descriptions-item label="版本">{{ text(detailDoc.version) }}</el-descriptions-item>
            <el-descriptions-item label="状态">{{
              docStatusLabel(detailDoc.status)
            }}</el-descriptions-item>
            <el-descriptions-item label="所属单位">{{ text(detailDoc.orgName) }}</el-descriptions-item>
            <el-descriptions-item label="最近评估得分">
              <span v-if="detailEvalScore !== null">{{ detailEvalScore }} 分</span>
              <span v-else class="muted">暂无评估记录</span>
            </el-descriptions-item>
            <el-descriptions-item label="适用级别">{{ text(detailDoc.levels) }}</el-descriptions-item>
            <el-descriptions-item label="影响程度">{{ text(detailDoc.impacts) }}</el-descriptions-item>
            <el-descriptions-item label="影响范围">{{
              text(detailDoc.impactScope)
            }}</el-descriptions-item>
            <el-descriptions-item label="适用路段">{{ text(detailDoc.roads) }}</el-descriptions-item>
            <el-descriptions-item label="行车方向">{{ text(detailDoc.direction) }}</el-descriptions-item>
            <el-descriptions-item label="管辖区域">{{ text(detailDoc.region) }}</el-descriptions-item>
            <el-descriptions-item label="环境因素">{{
              text(detailDoc.envFactors)
            }}</el-descriptions-item>
            <el-descriptions-item label="关键字">{{ text(detailDoc.keywords) }}</el-descriptions-item>
            <el-descriptions-item label="生效日期">{{
              text(detailDoc.effectiveDate)
            }}</el-descriptions-item>
            <el-descriptions-item label="下次复审">{{
              text(detailDoc.reviewDueDate)
            }}</el-descriptions-item>
            <el-descriptions-item label="编制人">{{ text(detailDoc.ownerName) }}</el-descriptions-item>
            <el-descriptions-item label="审核人 / 意见">
              {{ text(detailDoc.approver) }}｜{{ text(detailDoc.approveRemark) }}
            </el-descriptions-item>
            <el-descriptions-item label="发布人 / 时间">
              {{ text(detailDoc.publishBy) }}｜{{ formatDateTime(detailDoc.publishTime) }}
            </el-descriptions-item>
            <el-descriptions-item label="废止原因">{{
              text(detailDoc.abolishReason)
            }}</el-descriptions-item>
            <el-descriptions-item label="说明" :span="2">{{
              text(detailDoc.description)
            }}</el-descriptions-item>
          </el-descriptions>

          <div class="app-drawer-section__head"><h4 class="app-drawer-section__title">适用条件与处置流程</h4></div>
          <el-table :data="detailDoc.nodes || []" size="small">
            <template #empty>
              <AppEmptyState compact description="暂无处置流程节点" />
            </template>
            <el-table-column prop="no" label="#" width="50" align="center" />
            <el-table-column prop="name" label="节点" min-width="140" />
            <el-table-column prop="duration" label="时限" width="110" />
            <el-table-column prop="owner" label="责任岗位" width="150" />
            <el-table-column prop="output" label="输出" width="130" />
            <el-table-column prop="standard" label="标准" min-width="220" show-overflow-tooltip />
          </el-table>

          <div class="app-drawer-section__head"><h4 class="app-drawer-section__title">任务规则</h4></div>
          <el-table :data="detailDoc.tasks || []" size="small">
            <template #empty>
              <AppEmptyState compact description="暂无任务规则" />
            </template>
            <el-table-column prop="no" label="#" width="50" align="center" />
            <el-table-column prop="task" label="任务" min-width="160" />
            <el-table-column prop="owner" label="责任岗位" width="150" />
            <el-table-column prop="due" label="时限" width="110" />
            <el-table-column prop="standard" label="标准" min-width="220" show-overflow-tooltip />
          </el-table>

          <div class="app-drawer-section__head"><h4 class="app-drawer-section__title">联动物资</h4></div>
          <el-table :data="detailDoc.resources || []" size="small">
            <template #empty>
              <AppEmptyState compact description="暂无联动物资" />
            </template>
            <el-table-column prop="name" label="物资" min-width="160" />
            <el-table-column prop="qty" label="数量" width="90" align="right" />
            <el-table-column prop="unit" label="单位" width="90" />
            <el-table-column prop="note" label="说明" min-width="200" show-overflow-tooltip />
          </el-table>

          <div class="app-drawer-section__head"><h4 class="app-drawer-section__title">人员规则</h4></div>
          <el-table :data="detailDoc.staff || []" size="small">
            <template #empty>
              <AppEmptyState compact description="暂无联动人员规则" />
            </template>
            <el-table-column prop="role" label="角色" min-width="160" />
            <el-table-column prop="count" label="人数" width="80" align="right" />
            <el-table-column prop="post" label="岗位" width="140" />
            <el-table-column prop="note" label="说明" min-width="200" show-overflow-tooltip />
          </el-table>

          <div class="app-drawer-section__head"><h4 class="app-drawer-section__title">编制依据文件</h4></div>
          <el-table :data="detailDoc.basisDocs || []" size="small">
            <template #empty>
              <AppEmptyState compact description="暂无编制依据文件" />
            </template>
            <el-table-column prop="title" label="文件名称" min-width="240" show-overflow-tooltip />
            <el-table-column prop="docNo" label="发文字号" width="180" show-overflow-tooltip />
            <el-table-column prop="issuer" label="发文单位" width="160" />
            <el-table-column label="状态" width="90" align="center">
              <template #default="{ row }">{{ refStatusLabel(row.status) }}</template>
            </el-table-column>
          </el-table>

          <template v-if="detailGuidances.length">
            <div class="app-drawer-section__head">
              <h4 class="app-drawer-section__title">上级指导意见</h4>
            </div>
            <div class="guidance-list">
              <div v-for="item in detailGuidances" :key="item.reviewId" class="guidance-item">
                <div class="guidance-head">
                  <span class="guidance-org">{{ item.superiorOrgName || '上级单位' }}</span>
                  <span class="muted">{{ item.reviewerName || '—' }}</span>
                  <span class="guidance-time">{{ formatDateTime(item.createTime) }}</span>
                </div>
                <p class="guidance-text">{{ item.opinion }}</p>
              </div>
            </div>
          </template>

          <div class="app-drawer-section__head"><h4 class="app-drawer-section__title">版本记录</h4></div>
          <el-table :data="detailVersions" size="small">
            <template #empty>
              <AppEmptyState compact description="暂无版本记录" />
            </template>
            <el-table-column prop="version" label="版本" width="90" align="center" />
            <el-table-column label="状态" width="100" align="center">
              <template #default="{ row }">{{ versionActionLabel(row.status) }}</template>
            </el-table-column>
            <el-table-column prop="operator" label="操作人" width="110" />
            <el-table-column prop="changeNote" label="变更说明" min-width="220" show-overflow-tooltip />
            <el-table-column label="时间" width="170">
              <template #default="{ row }">{{ formatDateTime(row.createTime) }}</template>
            </el-table-column>
          </el-table>

          <div class="app-drawer-section__head"><h4 class="app-drawer-section__title">审批进度与记录</h4></div>
          <AppApprovalPanel
            v-if="detailDoc.planId"
            ref="approvalPanelRef"
            biz-type="PLAN_DOC"
            :biz-id="detailDoc.planId"
            :show-actions="!readOnly"
            @changed="() => { loadDocs(); if (detailDoc?.planId) openDetailById(detailDoc.planId) }"
          />
        </template>
        <AppEmptyState v-else-if="!detailLoading" description="暂无预案详情" />
      </div>
      <template v-if="detailDoc" #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
        <el-button v-if="canGuideDetail" type="primary" @click="openGuidance"
          >下发指导意见</el-button
        >
        <el-button
          v-if="detailDoc.status === 'PUBLISHED' && canDocReview && !readOnly"
          type="primary"
          @click="openReview(detailDoc)"
          >复审登记</el-button
        >
      </template>
    </el-drawer>

    <el-dialog v-model="guidanceVisible" title="下发指导意见" width="520px" align-center>
      <p v-if="guidanceTarget" class="muted guidance-target">
        {{ guidanceTarget.planName }}（{{ guidanceTarget.orgName || '下级单位' }}）
      </p>
      <el-alert
        type="info"
        :closable="false"
        show-icon
        title="指导意见仅通知下级单位，不会修改下级预案状态"
        class="guidance-alert"
      />
      <el-input
        v-model="guidanceComment"
        type="textarea"
        :rows="5"
        maxlength="1000"
        show-word-limit
        placeholder="请填写督导意见或修改要求，下发后下级单位将收到站内通知"
      />
      <template #footer>
        <el-button @click="guidanceVisible = false">取消</el-button>
        <el-button type="primary" :loading="guidanceSaving" @click="submitGuidance"
          >确认下发</el-button
        >
      </template>
    </el-dialog>

    <!-- 统一审核弹窗：通过 / 驳回同一入口 -->
    <el-dialog v-model="auditVisible" title="预案审核" width="480px" align-center>
      <p v-if="auditRow" class="muted audit-target">{{ auditRow.planName }}</p>
      <el-form label-position="top">
        <el-form-item label="审核结果">
          <el-radio-group v-model="auditMode">
            <el-radio-button value="PASS">审核通过</el-radio-button>
            <el-radio-button value="REJECT">驳回修改</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item
          :label="auditMode === 'PASS' ? '审核意见（选填）' : '驳回原因'"
          :required="auditMode === 'REJECT'"
        >
          <el-input
            v-model="auditRemark"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
            :placeholder="
              auditMode === 'PASS' ? '如：内容符合要求，同意发布' : '请填写需要修改的内容'
            "
          />
        </el-form-item>
        <template v-if="auditMode === 'PASS' && canDocPublish && !auditStepChecking">
          <template v-if="auditIsFinalStep">
            <el-form-item label="同时发布">
              <el-switch
                v-model="auditPublishNow"
                active-text="通过后立即发布生效"
                inactive-text="仅审核通过（保持待发布）"
              />
            </el-form-item>
            <el-form-item v-if="auditPublishNow" label="生效日期">
              <el-date-picker
                v-model="auditEffectiveDate"
                type="date"
                value-format="YYYY-MM-DD"
                style="width: 100%"
              />
            </el-form-item>
          </template>
          <p v-else class="muted" style="margin: 0 0 8px">
            当前为多级审批中间节点，末级审批通过后才可一并发布生效。
          </p>
        </template>
      </el-form>
      <template #footer>
        <el-button @click="auditVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitAudit">{{
          auditMode === 'PASS'
            ? canDocPublish && auditIsFinalStep && auditPublishNow
              ? '通过并发布'
              : '确认通过'
            : '确认驳回'
        }}</el-button>
      </template>
    </el-dialog>

    <!-- 发布 -->
    <el-dialog v-model="publishVisible" title="发布预案" width="420px">
      <el-form label-position="top">
        <el-form-item label="生效日期">
          <el-date-picker
            v-model="publishDate"
            type="date"
            value-format="YYYY-MM-DD"
            clearable
            placeholder="留空为发布即生效"
            style="width: 100%"
          />
        </el-form-item>
        <p class="muted">发布后预案可用于事件匹配与处置方案生成。</p>
      </el-form>
      <template #footer>
        <el-button @click="publishVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitPublish">确认发布</el-button>
      </template>
    </el-dialog>

    <!-- 参考文件表单 -->
    <el-dialog
      v-model="refDialog"
      :title="refForm.docId ? '编辑参考文件' : '新增参考文件'"
      width="640px"
    >
      <el-form label-position="top">
        <el-form-item label="文件名称" required>
          <el-input v-model="refForm.title" maxlength="200" />
        </el-form-item>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="类型">
              <el-select
                v-model="refForm.category"
                filterable
                allow-create
                default-first-option
                style="width: 100%"
              >
                <el-option v-for="item in REF_CATEGORIES" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="发文单位">
              <el-input v-model="refForm.issuer" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="发文字号">
              <el-input v-model="refForm.docNo" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="版本">
              <el-input v-model="refForm.docVersion" placeholder="如 V1.0 / 2026 修订" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="发布日期">
              <el-date-picker
                v-model="refForm.issuedAt"
                type="date"
                value-format="YYYY-MM-DD"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="状态">
              <el-select v-model="refForm.status" style="width: 100%">
                <el-option label="现行" value="CURRENT" />
                <el-option label="已废止" value="ABOLISHED" />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="摘要">
          <el-input v-model="refForm.summary" type="textarea" :rows="3" maxlength="1000" />
        </el-form-item>
        <p class="muted">保存后可在列表中上传、下载或管理参考文件附件。</p>
      </el-form>
      <template #footer>
        <el-button @click="refDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitRef">保存</el-button>
      </template>
    </el-dialog>

    <!-- 预案匹配 -->
    <el-dialog v-model="matchVisible" title="按事件特征匹配预案" width="800px">
      <el-form label-position="top" class="match-form">
        <el-form-item label="事件类别">
          <el-select v-model="matchForm.category" clearable placeholder="全部类别">
            <el-option v-for="item in EVENT_TYPES" :key="item" :label="item" :value="item" />
          </el-select>
        </el-form-item>
        <el-form-item label="事件级别">
          <el-select v-model="matchForm.level" clearable placeholder="全部级别">
            <el-option v-for="item in LEVELS" :key="item" :label="item" :value="item" />
          </el-select>
        </el-form-item>
        <el-form-item label="影响程度">
          <el-select v-model="matchForm.impact" clearable placeholder="全部程度">
            <el-option v-for="item in IMPACT_DEGREES" :key="item" :label="item" :value="item" />
          </el-select>
        </el-form-item>
        <el-form-item label="影响范围">
          <el-select v-model="matchForm.impactScope" clearable placeholder="全部范围">
            <el-option v-for="item in IMPACT_SCOPES" :key="item" :label="item" :value="item" />
          </el-select>
        </el-form-item>
        <el-form-item label="路段">
          <el-select
            v-model="matchForm.road"
            filterable
            clearable
            allow-create
            default-first-option
            placeholder="选择或录入路段"
            style="width: 100%"
          >
            <el-option v-for="item in roadOptions" :key="item" :label="item" :value="item" />
          </el-select>
        </el-form-item>
        <el-form-item label="区域">
          <el-select
            v-model="matchForm.region"
            filterable
            clearable
            allow-create
            default-first-option
            placeholder="选择或录入区域"
            style="width: 100%"
          >
            <el-option
              v-for="item in regionOptions"
              :key="item.regionId"
              :label="item.regionName"
              :value="item.regionName"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="关键字">
          <el-input v-model="matchForm.keyword" placeholder="如：追尾、雾、清障" />
        </el-form-item>
      </el-form>
      <div class="match-actions">
        <el-button type="primary" :loading="matchLoading" :icon="Search" @click="runMatch"
          >开始匹配</el-button
        >
        <span class="muted">按事件类别、级别、影响程度、影响范围、路段和关键字在已发布预案与已发布模板中联合匹配。</span>
      </div>
      <el-table v-loading="matchLoading" :data="matchRows" size="small">
        <template #empty>
          <AppEmptyState compact description="暂无匹配结果" />
        </template>
        <el-table-column label="来源" width="76" align="center">
          <template #default="{ row }">
            <el-tag size="small" :type="row.sourceType === 'TEMPLATE' ? 'warning' : 'primary'">
              {{ row.sourceType === 'TEMPLATE' ? '模板' : '预案' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="预案 / 模板" min-width="200">
          <template #default="{ row }">
            <b>{{ row.plan.planName }}</b>
            <div class="muted">{{ row.plan.planCode }} · {{ row.plan.version }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="plan.category" label="类型" width="100" />
        <el-table-column prop="plan.eventType" label="事件类别" width="96" />
        <el-table-column prop="plan.levels" label="适用级别" width="120" />
        <el-table-column prop="plan.roads" label="适用路段" min-width="140" show-overflow-tooltip />
        <el-table-column label="匹配分值" width="84" align="center">
          <template #default="{ row }">
            <el-tag :type="row.score >= 50 ? 'success' : 'info'">{{ row.score }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="120" align="center" fixed="right">
          <template #default="{ row }">
            <el-button
              v-if="row.sourceType === 'TEMPLATE'"
              link
              type="primary"
              @click="
                matchVisible = false;
                router.push({ path: '/plan/editor', query: { templateId: String(row.templateId || row.plan.planId) } })
              "
            >
              用此模板编制
            </el-button>
            <el-button
              v-else
              link
              type="primary"
              @click="
                matchVisible = false;
                openDetailById(row.plan.planId!)
              "
            >
              查看详情
            </el-button>
          </template>
        </el-table-column>
      </el-table>
      <template #footer>
        <el-button @click="matchVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <!-- 复审登记 -->
    <el-dialog v-model="reviewVisible" title="预案复审登记" width="520px">
      <el-alert
        type="info"
        :closable="false"
        show-icon
        title="登记后按机构复审周期顺延下次复审日期，并写入版本记录。"
        style="margin-bottom: 12px"
      />
      <el-form label-position="top">
        <el-form-item label="复审说明">
          <el-input
            v-model="reviewRemark"
            type="textarea"
            :rows="3"
            maxlength="300"
            placeholder="如：内容仍适用，无需修订；或说明本次调整内容"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="reviewVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitReview">确认复审</el-button>
      </template>
    </el-dialog>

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
.guidance-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.guidance-item {
  padding: 8px 10px;
  border: 1px solid var(--line-2);
  border-left: 1px solid var(--primary-line);
  border-radius: var(--r-card);
  background: var(--panel);
}

.guidance-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12px;
}

.guidance-org {
  color: var(--ink-1);
  font-weight: 500;
}

.guidance-time {
  margin-left: auto;
  color: var(--ink-4);
  font-family: var(--num-font);
}

.guidance-text {
  margin: 4px 0 0;
  color: var(--ink-2);
  font-size: 13px;
  line-height: 1.7;
  white-space: pre-wrap;
}

.guidance-target {
  margin: 0 0 8px;
}

.guidance-alert {
  margin-bottom: 10px;
}

.plan-page {
  gap: var(--space-3);
}
.header-actions,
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
.category-switch {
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
  margin-bottom: 10px;
}

.detail-body {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 120px;
}
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.audit-target {
  margin: 0 0 12px;
  color: var(--ink-3);
  font-size: 13px;
}
.match-form {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0 12px;
}
.match-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 10px;
}
@media (max-width: 900px) {
  .match-form {
    grid-template-columns: 1fr;
  }
}

/* 单表页签：Flex 锁高 + el-table height=100%，实现真表头吸顶与分页吸底 */
.pane-table {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
}

.page-card :deep(.app-pagination) {
  flex: 0 0 auto;
}
.sim-section-head {
  margin: 4px 0 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-1, var(--el-text-color-primary));
}
</style>
