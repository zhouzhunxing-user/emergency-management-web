<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import AppKpiStrip from '@/components/common/AppKpiStrip.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import { formatDateTime } from '@/utils/format'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import { ArrowDown, Download, Plus, Refresh, Search } from '@element-plus/icons-vue'
import {
  abolishPlanDoc,
  addPlanDrill,
  addPlanRefDoc,
  approvePlanDoc,
  cancelPlanDrill,
  deletePlanDoc,
  deletePlanDrill,
  deletePlanRefDoc,
  editPlanDrill,
  editPlanRefDoc,
  exportPlanDocs,
  exportPlanDrills,
  finishPlanDrill,
  getDrillStaffOptions,
  getPlanDoc,
  getPlanSummary,
  listPlanDocs,
  matchPlanDocs,
  listPlanDrills,
  listPlanRefDocs,
  listPlanVersions,
  listPlanGuidances,
  rectifyPlanDrill,
  revisePlanFromDrill,
  submitPlanGuidance,
  type PlanGuidance,
  publishPlanDoc,
  reviewPlanDoc,
  submitPlanDoc,
  withdrawPlanDoc,
} from '@/api/plan'
import { getApprovalByBiz } from '@/api/approval'
import { refreshApprovalTodoCount } from '@/composables/useApprovalBadge'
import { useAuthStore } from '@/stores/auth'
import { useDictOptions } from '@/composables/useDictOptions'
import AppApprovalPanel from '@/components/common/AppApprovalPanel.vue'
import PlanAttachmentDrawer from './PlanAttachmentDrawer.vue'
import {
  type DrillSimStep,
  type DrillStaffOption,
  type PlanBasisDoc,
  type PlanDoc,
  type PlanDrill,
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
const canDrillEdit = computed(() => canWrite('plan:drill:edit'))
const canDrillExport = computed(() => can('plan:doc:export') || can('plan:drill:edit'))
const canDrillRevise = computed(() => canDocEdit.value)
const canMatch = computed(() => can('plan:doc:list') || can('plan:event:match'))

const PLAN_CATEGORIES = ['总体预案', '专项预案', '现场处置方案']
const { dictOptions, loadDictOptions } = useDictOptions(['emg_event_type'])
const EVENT_TYPES = computed(() => (dictOptions.emg_event_type || []).map((item) => item.value))
const LEVELS = ['Ⅰ级', 'Ⅱ级', 'Ⅲ级', 'Ⅳ级']
const IMPACT_SCOPES = ['点位级', '路段级', '区域级', '全网级']
const REF_CATEGORIES = ['总体预案参考', '指导意见', '管理办法', '工作指引']
const DRILL_ATTACHMENT_CATEGORIES = ['方案', '课件', '签到表', '现场照片', '总结报告', '其他']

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

const tab = ref<'docs' | 'ref' | 'drill'>('docs')
const loading = ref(false)
const submitting = ref(false)
const summary = reactive<PlanSummary>(createSummary())

// ------------------------------------------------------------------ 预案库
const docKeyword = ref('')
const docCategory = ref('')
const docEventType = ref('')
const docLevel = ref('')
const docStatus = ref('')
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
const attachmentBizType = ref('BASIS_DOC')
const attachmentBizId = ref<number>()
const attachmentCanUpload = ref(false)
const attachmentTitle = ref('附件')
const attachmentCategories = ref<string[] | undefined>(undefined)

function applyTabFromRoute(raw: unknown) {
  const val = String(raw || '')
  if (val === 'docs' || val === 'ref' || val === 'drill') {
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
    drills.value = []
    drillStaffOptions.value = []
    planPage.value = 1
    Object.assign(summary, createSummary())
    detailVisible.value = false
    reviewVisible.value = false
    auditVisible.value = false
    publishVisible.value = false
    refDialog.value = false
    drillDialog.value = false
    finishVisible.value = false
    rectifyVisible.value = false
    drillDetailVisible.value = false
    attachmentVisible.value = false
    guidanceVisible.value = false
    matchVisible.value = false
    void reload()
  },
)

function today() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
}

function dataSourceLabel(source?: string) {
  return { DEMO: '演示', IMPORT: '导入', MANUAL: '正式' }[source || ''] || '正式'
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
    await Promise.all([loadSummary(), loadDocs(), loadRefDocs(), loadDrills(), loadPublishedPlans()])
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
  planPage.value = 1
  void loadDocs()
}

// 预案库筛选变化后回到第一页
watch(
  () => [docKeyword.value, docCategory.value, docEventType.value, docLevel.value, docStatus.value],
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
    })
  } catch {
    docs.value = []
  } finally {
    docsLoading.value = false
  }
}

async function loadPublishedPlans() {
  try {
    publishedPlans.value = await listPlanDocs({ status: 'PUBLISHED' })
  } catch {
    publishedPlans.value = []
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
  try {
    const [doc, versions] = await Promise.all([getPlanDoc(planId), listPlanVersions(planId)])
    detailDoc.value = doc
    detailVersions.value = versions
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
  auditPublishNow.value = false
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
    await loadPublishedPlans()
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
    await loadPublishedPlans()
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
    await loadSummary()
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
  finishForm.rectifyOwner = ''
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
    if (!finishForm.rectifyOwner.trim() || !finishForm.rectifyDueDate) {
      ElMessage.warning('需要整改时请填写整改责任人与整改期限')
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
      rectifyDueDate: finishForm.needRectify ? finishForm.rectifyDueDate : undefined,
    })
    ElMessage.success('已完成登记')
    finishVisible.value = false
    await loadDrills()
    await loadSummary()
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
  if (!rectifyNote.value.trim()) {
    ElMessage.warning('请填写整改完成说明')
    return
  }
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
    await Promise.all([loadDrills(), loadDocs(), loadSummary()])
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
    await loadSummary()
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
    await loadSummary()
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
const matchRows = ref<Array<{ plan: PlanDoc; score: number }>>([])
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
          <el-radio-button value="drill">演练与培训</el-radio-button>
        </el-radio-group>
      </template>
      <template #actions>
        <el-button
          :icon="Refresh"
          :loading="tab === 'docs' ? loading : tab === 'ref' ? refLoading : drillLoading"
          circle
          title="刷新"
          @click="tab === 'docs' ? reload() : tab === 'ref' ? loadRefDocs() : loadDrills()"
        />
        <template v-if="tab === 'docs'">
          <el-button v-if="canMatch" :icon="Search" @click="openMatch">预案匹配</el-button>
          <el-button v-if="canDocExport" :icon="Download" @click="exportDocs">导出</el-button>
          <el-button v-if="canDocCreate" type="primary" :icon="Plus" @click="openCreateDoc"
            >新增预案</el-button
          >
        </template>
        <template v-else-if="tab === 'ref'">
          <el-button v-if="canRefEdit" type="primary" :icon="Plus" @click="openRef()"
            >新增参考文件</el-button
          >
        </template>
        <template v-else>
          <el-button v-if="canDrillEdit" type="primary" :icon="Plus" @click="openDrill()"
            >新增演练 / 培训</el-button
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
    <div class="page-card">
      <div v-show="tab === 'docs'" class="tab-pane pane-flex">
        <!-- 预案库 -->
          <div class="toolbar">
            <el-input
              v-model="docKeyword"
              placeholder="预案名称 / 编号 / 关键字"
              clearable
              style="width: 220px"
              @keyup.enter="loadDocs"
            />
            <el-select v-model="docCategory" placeholder="类型" clearable style="width: 130px">
              <el-option v-for="item in PLAN_CATEGORIES" :key="item" :label="item" :value="item" />
            </el-select>
            <el-select
              v-model="docEventType"
              placeholder="事件类别"
              clearable
              filterable
              allow-create
              default-first-option
              style="width: 140px"
            >
              <el-option v-for="item in EVENT_TYPES" :key="item" :label="item" :value="item" />
            </el-select>
            <el-select v-model="docLevel" placeholder="级别" clearable style="width: 100px">
              <el-option v-for="item in LEVELS" :key="item" :label="item" :value="item" />
            </el-select>
            <el-select v-model="docStatus" placeholder="状态" clearable style="width: 120px">
              <el-option label="草稿" value="DRAFT" />
              <el-option label="待审核" value="PENDING" />
              <el-option label="待发布" value="TO_PUBLISH" />
              <el-option label="已发布" value="PUBLISHED" />
              <el-option label="已废止" value="ABOLISHED" />
            </el-select>
            <el-button type="primary" plain :icon="Search" @click="loadDocs">查询</el-button>
            <el-button @click="resetDocs">重置</el-button>
          </div>
          <div class="pane-table">
            <el-table
              v-loading="docsLoading"
              :data="pagedDocs"
              size="small"
              row-key="planId"
              empty-text="暂无预案"
              height="100%"
              @row-click="openDetail"
            >
            <el-table-column label="预案名称" min-width="260">
              <template #default="{ row }">
                <el-button link type="primary" @click.stop="openDetail(row)">{{
                  row.planName
                }}</el-button>
                <el-tag v-if="row.revisionOf" size="small" type="warning">修订稿</el-tag>
                <div class="muted">{{ row.planCode || '—' }}</div>
              </template>
            </el-table-column>
            <el-table-column prop="category" label="类型" width="110" />
            <el-table-column prop="eventType" label="事件类别" width="110" />
            <el-table-column label="适用级别" width="120" show-overflow-tooltip>
              <template #default="{ row }">{{ text(row.levels) }}</template>
            </el-table-column>
            <el-table-column label="影响程度" width="120" show-overflow-tooltip>
              <template #default="{ row }">{{ text(row.impacts) }}</template>
            </el-table-column>
            <el-table-column label="适用路段 / 区域" min-width="220" show-overflow-tooltip>
              <template #default="{ row }">
                {{ text(row.roads) }}
                <span class="muted">｜{{ text(row.region) }}</span>
              </template>
            </el-table-column>
            <el-table-column prop="version" label="版本" width="80" align="center" />
            <el-table-column label="数据来源" width="90" align="center">
              <template #default="{ row }">
                <el-tag :type="row.dataSource === 'DEMO' ? 'info' : 'success'" size="small">{{
                  dataSourceLabel(row.dataSource)
                }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="状态" width="95" align="center">
              <template #default="{ row }">
                <AppStatusTag :status="docStatusLabel(row.status)" />
              </template>
            </el-table-column>
            <el-table-column label="更新人 / 时间" width="170">
              <template #default="{ row }">
                <div>{{ text(row.ownerName) }}</div>
                <span class="muted">{{ formatDateTime(row.updateTime) }}</span>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="240" fixed="right">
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
                      >更多<el-icon><ArrowDown /></el-icon></el-button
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
          <div class="toolbar">
            <el-input
              v-model="refKeyword"
              placeholder="文件名称 / 发文单位 / 发文字号"
              clearable
              style="width: 240px"
              @keyup.enter="loadRefDocs"
            />
            <el-select v-model="refStatus" placeholder="状态" clearable style="width: 120px">
              <el-option label="现行" value="CURRENT" />
              <el-option label="已废止" value="ABOLISHED" />
            </el-select>
            <el-button type="primary" plain :icon="Search" @click="loadRefDocs">查询</el-button>
          </div>
          <div class="pane-table">
            <el-table
              v-loading="refLoading"
              :data="refDocs"
              size="small"
              row-key="docId"
              empty-text="暂无参考文件"
              height="100%"
            >
            <el-table-column prop="title" label="文件名称" min-width="260" show-overflow-tooltip />
            <el-table-column prop="category" label="类型" width="130" />
            <el-table-column prop="issuer" label="发文单位" min-width="170" />
            <el-table-column prop="docNo" label="发文字号" width="180" show-overflow-tooltip />
            <el-table-column label="版本" width="100" align="center">
              <template #default="{ row }">{{ text(row.docVersion) }}</template>
            </el-table-column>
            <el-table-column label="发布日期" width="110" align="center">
              <template #default="{ row }">{{ formatDateTime(row.issuedAt) }}</template>
            </el-table-column>
            <el-table-column label="状态" width="85" align="center">
              <template #default="{ row }">
                <el-tag :type="row.status === 'CURRENT' ? 'success' : 'info'" size="small">{{
                  refStatusLabel(row.status)
                }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="摘要" min-width="220" show-overflow-tooltip>
              <template #default="{ row }">{{ text(row.summary) }}</template>
            </el-table-column>
            <el-table-column label="附件" min-width="180" show-overflow-tooltip>
              <template #default="{ row }">{{ text(row.fileName) }}</template>
            </el-table-column>
            <el-table-column label="操作" width="200" fixed="right">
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
          </el-table>
          </div>
        </div>

        <!-- 演练与培训 -->
        <div v-show="tab === 'drill'" class="tab-pane pane-flex">
          <div class="toolbar">
            <el-input
              v-model="drillKeyword"
              placeholder="名称 / 组织单位 / 参演人员"
              clearable
              style="width: 210px"
              @keyup.enter="loadDrills"
            />
            <el-select
              v-model="drillTypeFilter"
              placeholder="类型"
              clearable
              style="width: 105px"
              @change="loadDrills"
            >
              <el-option label="演练" value="DRILL" />
              <el-option label="培训" value="TRAINING" />
            </el-select>
            <el-select
              v-model="drillStatus"
              placeholder="状态"
              clearable
              style="width: 110px"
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
              style="width: 115px"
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
              style="width: 230px"
              @change="loadDrills"
            />
            <el-button type="primary" plain :icon="Search" @click="loadDrills">查询</el-button>
            <el-button @click="resetDrills">重置</el-button>
            <div class="toolbar-right">
              <el-button v-if="canDrillExport" :icon="Download" @click="exportDrills">导出</el-button>
            </div>
          </div>
          <div class="pane-table">
            <el-table
              v-loading="drillLoading"
              :data="drills"
              size="small"
              row-key="drillId"
              empty-text="暂无演练与培训计划"
              height="100%"
            >
            <el-table-column prop="drillName" label="名称" min-width="210" show-overflow-tooltip />
            <el-table-column label="类型" width="75" align="center">
              <template #default="{ row }">
                <el-tag :type="row.drillType === 'TRAINING' ? 'info' : 'primary'" size="small">{{
                  drillTypeLabel(row.drillType)
                }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="方式" width="95" align="center">
              <template #default="{ row }">
                <el-tag :type="row.drillMode === 'DESKTOP' ? 'warning' : 'info'" size="small" effect="plain">{{
                  drillModeLabel(row.drillMode)
                }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="关联预案" min-width="180" show-overflow-tooltip>
              <template #default="{ row }">{{ text(row.planName) }}</template>
            </el-table-column>
            <el-table-column label="计划日期" width="105" align="center">
              <template #default="{ row }">{{ text(row.plannedDate) }}</template>
            </el-table-column>
            <el-table-column label="实际日期" width="105" align="center">
              <template #default="{ row }">{{ text(row.actualDate) }}</template>
            </el-table-column>
            <el-table-column label="组织单位" width="140" show-overflow-tooltip>
              <template #default="{ row }">{{ text(row.organizer) }}</template>
            </el-table-column>
            <el-table-column label="参加人员" width="150" show-overflow-tooltip>
              <template #default="{ row }">{{ text(row.participants) }}</template>
            </el-table-column>
            <el-table-column label="状态" width="85" align="center">
              <template #default="{ row }">
                <el-tag :type="drillStatusTag(row.status)" size="small">{{
                  drillStatusLabel(row.status)
                }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="整改状态" width="90" align="center">
              <template #default="{ row }">
                <el-tag :type="rectifyStatusTag(row.rectifyStatus)" size="small">{{
                  rectifyStatusLabel(row.rectifyStatus)
                }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column label="结果 / 问题" min-width="190" show-overflow-tooltip>
              <template #default="{ row }">{{ text(row.result || row.issues) }}</template>
            </el-table-column>
            <el-table-column label="操作" width="320" fixed="right">
              <template #default="{ row }">
                <div class="cell-actions">
                  <el-button
                    link
                    type="primary"
                    @click="openAttachments('DRILL', row.drillId, canDrillEdit && isLocalDrill(row), '演练与培训附件', DRILL_ATTACHMENT_CATEGORIES)"
                    >附件</el-button
                  >
                  <el-button
                    v-if="row.status === 'DONE'"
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
                  <el-button
                    v-if="canDrillEdit && isLocalDrill(row) && row.status === 'PLANNED'"
                    link
                    type="success"
                    @click="openFinish(row)"
                    >{{ row.drillMode === 'DESKTOP' ? '模拟推演/完成' : '完成登记' }}</el-button
                  >
                  <el-button
                    v-if="canDrillEdit && isLocalDrill(row) && row.status === 'DONE' && row.rectifyStatus === 'PENDING'"
                    link
                    type="warning"
                    @click="openRectify(row)"
                    >整改闭环</el-button
                  >
                  <el-button
                    v-if="canDrillRevise && isLocalDrill(row) && row.status === 'DONE' && row.planId"
                    link
                    type="primary"
                    @click="handleRevisePlanFromDrill(row)"
                    >{{ row.revisedPlanId ? '查看修订稿' : '一键修订预案' }}</el-button
                  >
                  <el-button
                    v-if="canDrillEdit && isLocalDrill(row) && row.status === 'PLANNED'"
                    link
                    type="warning"
                    @click="cancelDrill(row)"
                    >取消</el-button
                  >
                  <el-button
                    v-if="canDrillEdit && isLocalDrill(row) && row.status !== 'DONE'"
                    link
                    type="danger"
                    @click="removeDrill(row)"
                    >删除</el-button
                  >
                </div>
              </template>
            </el-table-column>
          </el-table>
          </div>
        </div>
      </div>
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
          <el-table :data="detailDoc.nodes || []" size="small" empty-text="暂无处置流程节点">
            <el-table-column prop="no" label="#" width="50" align="center" />
            <el-table-column prop="name" label="节点" min-width="140" />
            <el-table-column prop="duration" label="时限" width="110" />
            <el-table-column prop="owner" label="责任岗位" width="150" />
            <el-table-column prop="output" label="输出" width="130" />
            <el-table-column prop="standard" label="标准" min-width="220" show-overflow-tooltip />
          </el-table>

          <div class="app-drawer-section__head"><h4 class="app-drawer-section__title">任务规则</h4></div>
          <el-table :data="detailDoc.tasks || []" size="small" empty-text="暂无任务规则">
            <el-table-column prop="no" label="#" width="50" align="center" />
            <el-table-column prop="task" label="任务" min-width="160" />
            <el-table-column prop="owner" label="责任岗位" width="150" />
            <el-table-column prop="due" label="时限" width="110" />
            <el-table-column prop="standard" label="标准" min-width="220" show-overflow-tooltip />
          </el-table>

          <div class="app-drawer-section__head"><h4 class="app-drawer-section__title">联动物资</h4></div>
          <el-table :data="detailDoc.resources || []" size="small" empty-text="暂无联动物资">
            <el-table-column prop="name" label="物资" min-width="160" />
            <el-table-column prop="qty" label="数量" width="90" align="right" />
            <el-table-column prop="unit" label="单位" width="90" />
            <el-table-column prop="note" label="说明" min-width="200" show-overflow-tooltip />
          </el-table>

          <div class="app-drawer-section__head"><h4 class="app-drawer-section__title">人员规则</h4></div>
          <el-table :data="detailDoc.staff || []" size="small" empty-text="暂无联动人员规则">
            <el-table-column prop="role" label="角色" min-width="160" />
            <el-table-column prop="count" label="人数" width="80" align="right" />
            <el-table-column prop="post" label="岗位" width="140" />
            <el-table-column prop="note" label="说明" min-width="200" show-overflow-tooltip />
          </el-table>

          <div class="app-drawer-section__head"><h4 class="app-drawer-section__title">编制依据文件</h4></div>
          <el-table :data="detailDoc.basisDocs || []" size="small" empty-text="暂无编制依据文件">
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
          <el-table :data="detailVersions" size="small" empty-text="暂无版本记录">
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
        <el-empty v-else-if="!detailLoading" description="暂无预案详情" />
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
        <el-form-item label="附件名称">
          <el-input v-model="refForm.fileName" placeholder="如 应急预案（指导稿）.pdf" />
        </el-form-item>
        <p class="muted">保存后可在列表中维护附件（上传、下载与删除）。</p>
      </el-form>
      <template #footer>
        <el-button @click="refDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitRef">保存</el-button>
      </template>
    </el-dialog>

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
          <el-col :span="8">
            <el-form-item label="类型">
              <el-select v-model="drillForm.drillType" style="width: 100%" @change="onDrillTypeChange">
                <el-option label="演练" value="DRILL" />
                <el-option label="培训" value="TRAINING" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="开展方式">
              <el-select
                v-model="drillForm.drillMode"
                :disabled="drillForm.drillType === 'TRAINING'"
                style="width: 100%"
              >
                <el-option v-if="drillForm.drillType !== 'TRAINING'" label="现场演练" value="FIELD" />
                <el-option v-if="drillForm.drillType !== 'TRAINING'" label="桌面模拟推演" value="DESKTOP" />
                <el-option v-if="drillForm.drillType === 'TRAINING'" label="专题培训" value="TRAINING" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="状态">
              <el-input :model-value="drillStatusLabel(drillForm.status)" readonly />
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
              <el-input v-model="drillForm.participants" placeholder="如 高速交警 4 人、养护工区 12 人（与已选应急人员自动合并展示）" />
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
          <el-col :span="12">
            <el-form-item label="需要整改闭环">
              <el-switch v-model="finishForm.needRectify" active-text="需要整改" inactive-text="无需整改" />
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
                  <el-input-number v-model="row.actualMinutes" :min="0" :max="9999" size="small" controls-position="right" style="width: 100%" />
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
        <el-form-item label="演练结果（桌面推演留空将按节点检核自动生成摘要）">
          <el-input v-model="finishForm.result" type="textarea" :rows="3" maxlength="1000" />
        </el-form-item>
        <el-form-item label="发现问题与改进建议">
          <el-input v-model="finishForm.issues" type="textarea" :rows="3" maxlength="1000" />
        </el-form-item>
        <el-row v-if="finishForm.needRectify" :gutter="12">
          <el-col :span="12">
            <el-form-item label="整改责任人" required>
              <el-input v-model="finishForm.rectifyOwner" maxlength="100" placeholder="填写整改责任人姓名" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="整改期限" required>
              <el-date-picker
                v-model="finishForm.rectifyDueDate"
                type="date"
                value-format="YYYY-MM-DD"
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
        <el-descriptions-item label="演练名称" :span="2">{{ rectifyRow.drillName }}</el-descriptions-item>
        <el-descriptions-item label="整改责任人">{{ text(rectifyRow.rectifyOwner) }}</el-descriptions-item>
        <el-descriptions-item label="整改期限">{{ text(rectifyRow.rectifyDueDate) }}</el-descriptions-item>
        <el-descriptions-item label="发现问题" :span="2">{{ text(rectifyRow.issues) }}</el-descriptions-item>
      </el-descriptions>
      <el-form label-position="top">
        <el-form-item label="整改完成说明" required>
          <el-input
            v-model="rectifyNote"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
            placeholder="填写整改落实情况与验证结果"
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
          <el-descriptions-item label="名称" :span="2">{{ drillDetailRow.drillName }}</el-descriptions-item>
          <el-descriptions-item label="类型">{{ drillTypeLabel(drillDetailRow.drillType) }}</el-descriptions-item>
          <el-descriptions-item label="开展方式">{{ drillModeLabel(drillDetailRow.drillMode) }}</el-descriptions-item>
          <el-descriptions-item label="关联预案" :span="2">{{ text(drillDetailRow.planName) }}</el-descriptions-item>
          <el-descriptions-item label="计划日期">{{ text(drillDetailRow.plannedDate) }}</el-descriptions-item>
          <el-descriptions-item label="实际日期">{{ text(drillDetailRow.actualDate) }}</el-descriptions-item>
          <el-descriptions-item label="组织单位">{{ text(drillDetailRow.organizer) }}</el-descriptions-item>
          <el-descriptions-item label="参演人员">{{ text(drillDetailRow.participants) }}</el-descriptions-item>
          <el-descriptions-item label="演练结果" :span="2">{{ text(drillDetailRow.result) }}</el-descriptions-item>
          <el-descriptions-item label="发现问题" :span="2">{{ text(drillDetailRow.issues) }}</el-descriptions-item>
          <el-descriptions-item label="整改状态">
            <el-tag :type="rectifyStatusTag(drillDetailRow.rectifyStatus)" size="small">{{
              rectifyStatusLabel(drillDetailRow.rectifyStatus)
            }}</el-tag>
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
                <el-tag :type="simStatusTag(row.status)" size="small">{{ simStatusLabel(row.status) }}</el-tag>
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
            <el-option v-for="item in ['严重', '较严重', '一般']" :key="item" :label="item" :value="item" />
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
        <span class="muted">按事件类别、级别、影响程度、影响范围、路段和关键字在已发布预案中匹配。</span>
      </div>
      <el-table v-loading="matchLoading" :data="matchRows" size="small" empty-text="暂无匹配结果">
        <el-table-column label="预案" min-width="220">
          <template #default="{ row }">
            <b>{{ row.plan.planName }}</b>
            <div class="muted">{{ row.plan.planCode }} · {{ row.plan.version }}</div>
          </template>
        </el-table-column>
        <el-table-column prop="plan.category" label="类型" width="110" />
        <el-table-column prop="plan.eventType" label="事件类别" width="100" />
        <el-table-column prop="plan.levels" label="适用级别" width="130" />
        <el-table-column prop="plan.impactScope" label="影响范围" width="90" />
        <el-table-column prop="plan.roads" label="适用路段" min-width="150" show-overflow-tooltip />
        <el-table-column label="匹配分值" width="90">
          <template #default="{ row }">
            <el-tag :type="row.score >= 50 ? 'success' : 'info'">{{ row.score }}</el-tag>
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
  border-left: 3px solid var(--brand);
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
  .page-header {
    flex-direction: column;
  }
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
