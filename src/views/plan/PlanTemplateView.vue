<script setup lang="ts">
import { formatDateTime } from '@/utils/format'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import AppApprovalHistory from '@/components/common/AppApprovalHistory.vue'
import AppApprovalPanel from '@/components/common/AppApprovalPanel.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppTableToolbar from '@/components/common/AppTableToolbar.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import { ArrowDown, Download, Plus, Refresh, Search } from '@element-plus/icons-vue'
import {
  addPlanTemplate,
  addPlanTemplateFeedback,
  addPlanTemplateRule,
  backupPlanTemplate,
  createPlanTemplateApply,
  deletePlanTemplate,
  deletePlanTemplateRule,
  disablePlanTemplate,
  downloadPlanTemplateBackup,
  editPlanTemplate,
  editPlanTemplateRule,
  exportPlanTemplateLogs,
  getPlanLinkOptions,
  getPlanTemplate,
  getPlanTemplateApply,
  getPlanTemplateApplyStats,
  listPlanTemplateApplies,
  listPlanTemplateBackups,
  listPlanTemplateFeedbacks,
  listPlanTemplateLogs,
  listPlanTemplateRules,
  listPlanTemplates,
  publishPlanTemplate,
  restorePlanTemplateBackup,
  updatePlanTemplateApplyValidity,
  validatePlanTemplate,
  withdrawPlanTemplateApply,
} from '@/api/plan'
import { useAuthStore } from '@/stores/auth'
import { refreshApprovalTodoCount } from '@/composables/useApprovalBadge'
import { useDictOptions } from '@/composables/useDictOptions'
import {
  type PlanLinkOptions,
  type PlanNode,
  type PlanResourceRef,
  type PlanStaffRule,
  type PlanTask,
  type PlanTemplate,
  type PlanTemplateApply,
  type PlanTemplateApplyStats,
  type PlanTemplateBackup,
  type PlanTemplateFeedback,
  type PlanTemplateLog,
  type PlanTemplateRule,
  type PlanTemplateValidationResult,
  type PlanVariable,
} from '@/types/plan'
import { downloadBlob } from '@/utils/download'
import { mergeScenarioParams } from '@/utils/planScenarioParams'
import { materialOptionLabel } from '@/utils/share'
import { useVisualRegions } from '@/composables/useVisualRegions'

const authStore = useAuthStore()
const { dictOptions, loadDictOptions } = useDictOptions([
  'emg_rescue_post',
  'emg_event_type',
  'emg_plan_category',
  'emg_event_level',
  'emg_impact_degree',
  'emg_impact_scope',
  'emg_road_direction',
])
/** 标准区域与路线候选：适用条件统一从一张图区域坐标选择 */
const { regionOptions, roadOptions } = useVisualRegions()
const route = useRoute()
const router = useRouter()
const loading = ref(false)
const submitting = ref(false)

const EVENT_TYPES = computed(() => dictOptions.emg_event_type.map((item) => item.value))
const CATEGORIES = computed(() => (dictOptions.emg_plan_category || []).map((item) => item.value))
const LEVELS = computed(() => (dictOptions.emg_event_level || []).map((item) => item.value))
const IMPACTS = computed(() => (dictOptions.emg_impact_degree || []).map((item) => item.value))
const SCOPES = computed(() => (dictOptions.emg_impact_scope || []).map((item) => item.value))
const DIRECTIONS = computed(() => (dictOptions.emg_road_direction || []).map((item) => item.value))
const STATUS_MAP: Record<string, string> = {
  DRAFT: '草稿',
  PUBLISHED: '已发布',
  DISABLED: '已停用',
}
/** 模板使用授权状态：与后端 applyStatus 枚举保持一致 */
const AUTH_STATUS_MAP: Record<string, string> = {
  APPROVED: '已授权',
  PENDING: '审批中',
  EXPIRED: '授权已过期',
  REJECTED: '已退回',
  NONE: '未申请',
}
const LOG_ACTIONS: Record<string, string> = {
  CREATE: '新增',
  UPDATE: '修改',
  PUBLISH: '发布',
  DISABLE: '停用',
  FEEDBACK: '反馈',
  BACKUP: '备份',
  RESTORE: '恢复',
  APPLY_VALIDITY: '调整有效期',
}
const APPLY_STATUS_MAP: Record<string, string> = {
  PENDING: '待审批',
  APPROVED: '已通过',
  REJECTED: '已驳回',
  WITHDRAWN: '已撤回',
  EXPIRED: '已过期',
}
const RULE_TYPE_OPTIONS = [
  { value: 'MIN_NODES', label: '最少处置流程节点' },
  { value: 'REQUIRE_TASKS', label: '处置任务规则要求' },
  { value: 'REQUIRE_RESOURCES', label: '联动物资规则要求' },
  { value: 'REQUIRE_STAFF', label: '联动人员规则要求' },
  { value: 'REQUIRE_SCOPE', label: '适用级别与影响范围必填' },
  { value: 'REQUIRE_KEYWORDS', label: '检索关键字必填' },
]
const FIXED_THRESHOLD_RULE_TYPES = new Set(['REQUIRE_SCOPE', 'REQUIRE_KEYWORDS'])

const can = (permission: string) => authStore.hasPermission(permission)
const writable = computed(() => !authStore.readOnly)
const canCreate = computed(() => writable.value && can('plan:template:create'))
const canEdit = computed(() => writable.value && can('plan:template:edit'))
const canDelete = computed(() => writable.value && can('plan:template:delete'))
const canPublish = computed(() => writable.value && can('plan:template:publish'))
const canFeedback = computed(() => writable.value && can('plan:template:feedback'))
const canExport = computed(() => can('plan:template:export'))
const canApply = computed(() => writable.value && can('plan:template:apply'))
const canGovern = computed(() => writable.value && can('plan:template:govern'))
const canManageRules = computed(
  () => writable.value && (can('plan:template:govern') || can('plan:template:publish')),
)
const canAdjustValidity = computed(
  () => writable.value && (can('plan:template:approve') || can('plan:template:publish')),
)
/** 用模板编制预案：需预案创建权限，且当前为可写本级视图 */
const canCompose = computed(() => writable.value && can('plan:doc:create'))

const activeViewTab = ref<'templates' | 'apply' | 'rules' | 'backups'>('templates')
/** 独立全量可读模板下拉（用于备份筛选）与本级模板下拉（用于手动备份） */
const allReadableTemplates = ref<PlanTemplate[]>([])
const allLocalTemplates = ref<PlanTemplate[]>([])
const publishedLocalTemplates = computed(() =>
  allLocalTemplates.value.filter((item) => item.status === 'PUBLISHED'),
)

/** 行内直通编制：跳到预案编辑器并自动进入模板模式、回填该模板 */
function composeFromTemplate(row: { templateId?: number }) {
  if (!row.templateId || !canCompose.value) return
  void router.push({
    path: '/plan/editor',
    query: { mode: 'template', templateId: String(row.templateId) },
  })
}

const keyword = ref('')
const category = ref('')
const eventType = ref('')
const status = ref('')
const templates = ref<PlanTemplate[]>([])
const templatePage = ref(1)
const templatePageSize = ref(20)
const pagedTemplates = computed(() =>
  templates.value.slice(
    (templatePage.value - 1) * templatePageSize.value,
    templatePage.value * templatePageSize.value,
  ),
)

interface TemplateForm {
  templateId?: number
  templateCode: string
  templateName: string
  category: string
  eventType: string
  levels: string[]
  impacts: string[]
  impactScope: string
  roads: string
  direction: string
  region: string
  envFactors: string
  keywords: string
  version: string
  description: string
  nodes: PlanNode[]
  tasks: PlanTask[]
  resources: PlanResourceRef[]
  staff: PlanStaffRule[]
  variables: PlanVariable[]
}

function createForm(): TemplateForm {
  return {
    templateCode: '',
    templateName: '',
    category: '专项预案',
    eventType: '',
    levels: [],
    impacts: [],
    impactScope: '',
    roads: '',
    direction: '',
    region: '',
    envFactors: '',
    keywords: '',
    version: 'V1.0',
    description: '',
    nodes: [{ name: '' }],
    tasks: [],
    resources: [],
    staff: [],
    variables: [],
  }
}

const form = ref<TemplateForm>(createForm())
const dialogVisible = ref(false)
const editingPublished = ref(false)
const activeTab = ref('base')
/** 默认地域与环境参数折叠区：编辑已有模板且任一项非空时默认展开，否则收起 */
const envCollapse = ref<string[]>([])

function hasDefaultEnvParams(detail: PlanTemplate) {
  return Boolean(
    detail.roads?.trim() ||
      detail.region?.trim() ||
      detail.direction?.trim() ||
      detail.envFactors?.trim() ||
      detail.description?.trim(),
  )
}

const viewVisible = ref(false)
const viewRow = ref<PlanTemplate>()
const viewLoading = ref(false)

const logsVisible = ref(false)
const logsLoading = ref(false)
const logs = ref<PlanTemplateLog[]>([])
const logsRow = ref<PlanTemplate>()

const feedbackVisible = ref(false)
const feedbackLoading = ref(false)
const feedbacks = ref<PlanTemplateFeedback[]>([])
const linkOptions = ref<PlanLinkOptions>({ materials: [], staff: [], teams: [] })
const feedbackRow = ref<PlanTemplate>()
const feedbackForm = reactive<PlanTemplateFeedback>({
  score: 5,
  content: '',
  feedbackDate: today(),
})

onMounted(() => {
  void loadDictOptions()
  void loadTemplates()
  void loadAllLocalTemplates()
  if (canCreate.value || canEdit.value) {
    void loadLinkOptions()
  }
  void syncRouteQuery()
})

watch(
  () => [route.query.tab, route.query.applyId],
  () => {
    void syncRouteQuery()
  },
)

watch(activeViewTab, (tab) => {
  if (tab === 'apply') {
    void loadApplies()
    void loadApplyStats()
  } else if (tab === 'rules') {
    void loadRules()
  } else if (tab === 'backups') {
    void loadBackups()
    void loadAllLocalTemplates()
  }
})

watch(
  () => authStore.scopeVersion,
  () => {
    templatePage.value = 1
    viewVisible.value = false
    dialogVisible.value = false
    logsVisible.value = false
    feedbackVisible.value = false
    publishVisible.value = false
    validateVisible.value = false
    applyDialogVisible.value = false
    applyDetailVisible.value = false
    validityDialogVisible.value = false
    ruleDialogVisible.value = false
    backupFilterTemplateId.value = undefined
    backupTargetTemplateId.value = undefined
    void loadTemplates()
    void loadAllLocalTemplates()
    if (activeViewTab.value === 'apply') {
      void loadApplies()
      void loadApplyStats()
    } else if (activeViewTab.value === 'rules') {
      void loadRules()
    } else if (activeViewTab.value === 'backups') {
      void loadBackups()
    }
    if (canCreate.value || canEdit.value) {
      void loadLinkOptions()
    }
  },
)

async function loadLinkOptions() {
  try {
    linkOptions.value = await getPlanLinkOptions()
  } catch {
    linkOptions.value = { materials: [], staff: [], teams: [] }
  }
}

function today() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
}

function resetFilters() {
  keyword.value = ''
  category.value = ''
  eventType.value = ''
  status.value = ''
  templatePage.value = 1
  void loadTemplates()
}

/** 模板查询：筛选变化后回到第一页再查。 */
function searchTemplates() {
  templatePage.value = 1
  void loadTemplates()
}

async function loadTemplates() {
  loading.value = true
  try {
    templates.value = await listPlanTemplates({
      keyword: keyword.value.trim(),
      category: category.value,
      eventType: eventType.value,
      status: status.value,
    })
  } catch {
    templates.value = []
  } finally {
    loading.value = false
  }
}

async function loadAllLocalTemplates() {
  try {
    const list = await listPlanTemplates({})
    allReadableTemplates.value = list
    allLocalTemplates.value = list.filter((item) => isLocalRow(item))
  } catch {
    allReadableTemplates.value = []
    allLocalTemplates.value = []
  }
}

function reload() {
  if (activeViewTab.value === 'apply') {
    void loadApplies()
    void loadApplyStats()
  } else if (activeViewTab.value === 'rules') {
    void loadRules()
  } else if (activeViewTab.value === 'backups') {
    void loadBackups()
    void loadAllLocalTemplates()
  } else {
    void loadTemplates()
  }
}

function statusLabel(value: string | undefined) {
  return STATUS_MAP[value || ''] || value || '—'
}

/** 模板使用授权状态文案：已发布模板展示授权标签，草稿/停用展示 — */
function authStatusLabel(row: PlanTemplate) {
  const value = row.applyStatus || 'NONE'
  if (value === 'APPROVED') {
    return row.applyValidUntil ? `已授权（至 ${row.applyValidUntil}）` : '已授权'
  }
  return AUTH_STATUS_MAP[value] || value
}

function authStatusTag(row: PlanTemplate) {
  const value = row.applyStatus || 'NONE'
  if (value === 'APPROVED') return 'success'
  if (value === 'PENDING') return 'warning'
  if (value === 'EXPIRED' || value === 'REJECTED') return 'danger'
  return 'info'
}

function isLocalRow(row: PlanTemplate) {
  return row.orgId === authStore.userInfo?.currentOrgId
}

function dataSourceLabel(source?: string) {
  return { SYSTEM: '标准预置', DEMO: '系统预置', IMPORT: '导入', MANUAL: '自建' }[source || ''] || '自建'
}

function statusTag(value: string | undefined) {
  if (value === 'PUBLISHED') return 'success'
  if (value === 'DISABLED') return 'info'
  return 'warning'
}

function joinText(value: string | undefined) {
  return value ? value.split(',').filter(Boolean).join('、') : '—'
}

function splitText(value: string | undefined) {
  return value ? value.split(',').map((item) => item.trim()).filter(Boolean) : []
}

function logActionLabel(action: string) {
  return LOG_ACTIONS[action] || action
}

function saveBlob(blob: globalThis.Blob, fileName: string) {
  downloadBlob(blob, fileName)
}

// ------------------------------------------------------------------ 新建 / 编辑

async function openTemplate(row?: PlanTemplate) {
  if (row) {
    if (!canEdit.value) {
      ElMessage.warning('当前账号没有编辑模板权限')
      return
    }
    try {
      const detail = await getPlanTemplate(row.templateId!)
      fillForm(detail)
      editingPublished.value = detail.status === 'PUBLISHED'
    } catch {
      return
    }
  } else {
    if (!canCreate.value) {
      ElMessage.warning('当前账号没有新增模板权限')
      return
    }
    form.value = createForm()
    editingPublished.value = false
    envCollapse.value = []
  }
  activeTab.value = 'base'
  dialogVisible.value = true
}

function fillForm(detail: PlanTemplate) {
  form.value = {
    templateId: detail.templateId,
    templateCode: detail.templateCode || '',
    templateName: detail.templateName || '',
    category: detail.category || '专项预案',
    eventType: detail.eventType || '',
    levels: splitText(detail.levels),
    impacts: splitText(detail.impacts),
    impactScope: detail.impactScope || '',
    roads: detail.roads || '',
    direction: detail.direction || '',
    region: detail.region || '',
    envFactors: detail.envFactors || '',
    keywords: detail.keywords || '',
    version: detail.version || 'V1.0',
    description: detail.description || '',
    nodes: detail.nodes?.length ? detail.nodes.map((item) => ({ ...item })) : [{ name: '' }],
    tasks: detail.tasks?.length ? detail.tasks.map((item) => ({ ...item })) : [],
    resources: detail.resources?.length ? detail.resources.map((item) => ({ ...item })) : [],
    staff: detail.staff?.length ? detail.staff.map((item) => ({ ...item })) : [],
    variables: detail.variables?.length ? detail.variables.map((item) => ({ ...item })) : [],
  }
  envCollapse.value = hasDefaultEnvParams(detail) ? ['env'] : []
}

function addNode() {
  form.value.nodes.push({ name: '' })
}
function addTask() {
  form.value.tasks.push({ task: '' })
}
function addResource() {
  form.value.resources.push({ materialId: null, name: '', qty: 1, unit: '' })
}
function addStaff() {
  form.value.staff.push({ role: '', count: 1, staffId: null, teamId: null, post: '' })
}

function onResourceLink(row: PlanResourceRef) {
  const material = linkOptions.value.materials.find((item) => item.materialId === row.materialId)
  if (material) {
    row.name = material.materialName
    row.unit = material.unit
    return
  }
  // 清空台账关联后恢复自由录入自定义物资
  row.name = ''
  row.unit = ''
}

function onStaffLink(row: PlanStaffRule) {
  const staff = linkOptions.value.staff.find((item) => item.staffId === row.staffId)
  if (staff) {
    row.post = staff.post || row.post
    row.teamId = staff.teamId
    if (!row.role?.trim()) {
      row.role = staff.staffName
    }
  }
}
function addVariable() {
  form.value.variables.push({ name: '', value: '' })
}

function removeRow(list: unknown[], index: number) {
  list.splice(index, 1)
}

function moveNode(index: number, offset: number) {
  const target = index + offset
  if (target < 0 || target >= form.value.nodes.length) return
  const [row] = form.value.nodes.splice(index, 1)
  form.value.nodes.splice(target, 0, row)
}

async function submitTemplate(publishNow = false) {
  const nodes = form.value.nodes
    .filter((node) => node.name?.trim())
    .map((node, index) => ({ ...node, name: node.name.trim(), no: index + 1 }))
  const tasks = form.value.tasks
    .filter((task) => task.task?.trim())
    .map((task, index) => ({ ...task, task: task.task.trim(), no: index + 1 }))
  if (!form.value.templateName.trim()) {
    ElMessage.warning('请填写模板名称')
    return
  }
  if (!form.value.category) {
    ElMessage.warning('请选择模板类型')
    return
  }
  if (!form.value.eventType) {
    ElMessage.warning('请选择事件类别')
    return
  }
  if (!nodes.length) {
    ElMessage.warning('至少需要一个处置流程节点')
    return
  }

  const payload: PlanTemplate = {
    templateId: form.value.templateId,
    templateName: form.value.templateName.trim(),
    category: form.value.category,
    eventType: form.value.eventType,
    levels: form.value.levels.join(',') || undefined,
    impacts: form.value.impacts.join(',') || undefined,
    impactScope: form.value.impactScope || undefined,
    roads: form.value.roads.trim() || undefined,
    direction: form.value.direction || undefined,
    region: form.value.region.trim() || undefined,
    envFactors: form.value.envFactors.trim() || undefined,
    keywords: form.value.keywords.trim() || undefined,
    version: form.value.version || undefined,
    description: form.value.description.trim() || undefined,
    nodes,
    tasks,
    resources: form.value.resources.filter((item) => item.name?.trim()),
    staff: form.value.staff.filter((item) => item.role?.trim()),
    variables: form.value.variables.filter((item) => item.name?.trim()),
  }

  submitting.value = true
  try {
    if (payload.templateId) {
      await editPlanTemplate(payload, publishNow)
      ElMessage.success(
        publishNow
          ? editingPublished.value
            ? '模板修订已保存并保持发布生效'
            : '模板已保存并发布生效'
          : editingPublished.value
            ? '模板已修改为草稿（版本已升级），请重新发布后生效'
            : '模板草稿已更新',
      )
    } else {
      await addPlanTemplate(payload, publishNow)
      ElMessage.success(publishNow ? '模板已创建并发布生效' : '模板已创建，状态为草稿')
    }
    dialogVisible.value = false
    await Promise.all([loadTemplates(), loadAllLocalTemplates()])
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

// ------------------------------------------------------------------ 查看

async function openView(row: PlanTemplate) {
  viewLoading.value = true
  viewVisible.value = true
  try {
    viewRow.value = await getPlanTemplate(row.templateId!)
  } catch {
    viewRow.value = undefined
  } finally {
    viewLoading.value = false
  }
}

// ------------------------------------------------------------------ 发布 / 停用 / 删除

const publishVisible = ref(false)
const publishRow = ref<PlanTemplate>()
const publishDate = ref(today())

function openPublish(row: PlanTemplate) {
  publishRow.value = row
  publishDate.value = today()
  publishVisible.value = true
}

async function submitPublish() {
  if (!publishRow.value?.templateId) return
  submitting.value = true
  try {
    await publishPlanTemplate(publishRow.value.templateId, publishDate.value || undefined)
    ElMessage.success('模板已发布，可用于预案编制与事件匹配')
    publishVisible.value = false
    await Promise.all([loadTemplates(), loadAllLocalTemplates()])
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function doDisable(row: PlanTemplate) {
  const confirmed = await ElMessageBox.confirm(
    `确认停用「${row.templateName}」？停用后不能再用于生成预案，可重新发布。`,
    '停用模板',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  try {
    await disablePlanTemplate(row.templateId!)
    ElMessage.success('模板已停用')
    await Promise.all([loadTemplates(), loadAllLocalTemplates()])
  } catch {
    /* request 层提示 */
  }
}

async function doDelete(row: PlanTemplate) {
  const confirmed = await ElMessageBox.confirm(
    `确认删除「${row.templateName}」？已被预案引用的模板不可删除。`,
    '删除模板',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  try {
    await deletePlanTemplate(row.templateId!)
    ElMessage.success('模板已删除')
    await Promise.all([loadTemplates(), loadAllLocalTemplates()])
  } catch {
    /* request 层提示 */
  }
}

// ------------------------------------------------------------------ 修改记录

async function openLogs(row: PlanTemplate) {
  logsRow.value = row
  logsVisible.value = true
  logsLoading.value = true
  try {
    logs.value = await listPlanTemplateLogs(row.templateId!)
  } catch {
    logs.value = []
  } finally {
    logsLoading.value = false
  }
}

async function exportLogs() {
  if (!logsRow.value?.templateId) return
  try {
    const blob = await exportPlanTemplateLogs(logsRow.value.templateId)
    saveBlob(blob, `模板修改记录-${logsRow.value.templateCode || logsRow.value.templateId}.csv`)
  } catch {
    /* request 层提示 */
  }
}

// ------------------------------------------------------------------ 反馈

async function openFeedback(row: PlanTemplate) {
  feedbackRow.value = row
  feedbacks.value = []
  feedbackForm.score = 5
  feedbackForm.content = ''
  feedbackForm.feedbackDate = today()
  feedbackVisible.value = true
  await loadFeedbacks()
}

async function loadFeedbacks() {
  if (!feedbackRow.value?.templateId) return
  feedbackLoading.value = true
  try {
    feedbacks.value = await listPlanTemplateFeedbacks(feedbackRow.value.templateId)
  } catch {
    feedbacks.value = []
  } finally {
    feedbackLoading.value = false
  }
}

async function submitFeedback() {
  if (!feedbackRow.value?.templateId) return
  if (!feedbackForm.score || !feedbackForm.content?.trim()) {
    ElMessage.warning('请填写 1—5 分评分和反馈内容')
    return
  }
  submitting.value = true
  try {
    await addPlanTemplateFeedback(feedbackRow.value.templateId, {
      score: feedbackForm.score,
      content: feedbackForm.content.trim(),
      feedbackDate: feedbackForm.feedbackDate || today(),
    })
    ElMessage.success('反馈已提交')
    feedbackForm.content = ''
    await loadFeedbacks()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

// ------------------------------------------------------------------ 场景推荐参数

function loadScenarioRecommendedParams() {
  const { merged, addedCount } = mergeScenarioParams(form.value.variables, form.value.eventType)
  if (addedCount === 0) {
    ElMessage.info(
      form.value.eventType
        ? `当前「${form.value.eventType}」场景推荐参数已全部载入或暂无预置参数`
        : '请先在基本信息中选择事件类别',
    )
    return
  }
  form.value.variables = merged
  ElMessage.success(`已追加 ${addedCount} 项「${form.value.eventType}」场景推荐参数`)
}

// ------------------------------------------------------------------ 合规校验

const validateVisible = ref(false)
const validateLoading = ref(false)
const validateTarget = ref<PlanTemplate>()
const validateResult = ref<PlanTemplateValidationResult | null>(null)

async function openValidate(row: PlanTemplate) {
  if (!row.templateId) return
  validateTarget.value = row
  validateResult.value = null
  validateVisible.value = true
  validateLoading.value = true
  try {
    validateResult.value = await validatePlanTemplate(row.templateId)
  } catch {
    validateResult.value = null
  } finally {
    validateLoading.value = false
  }
}

// ------------------------------------------------------------------ 使用申请与审批

const applyLoading = ref(false)
const applyKeyword = ref('')
const applyStatusFilter = ref('')
const applies = ref<PlanTemplateApply[]>([])
const applyStats = ref<PlanTemplateApplyStats>({
  total: 0,
  pending: 0,
  activeApproved: 0,
  expired: 0,
  rejected: 0,
  withdrawn: 0,
  topTemplates: [],
})

const applyDialogVisible = ref(false)
const applySubmitting = ref(false)
const applyTargetTemplate = ref<PlanTemplate>()
const applyForm = reactive({
  templateId: undefined as number | undefined,
  applicantUnit: '',
  usageScene: '',
  validUntil: '',
})

const applyDetailVisible = ref(false)
const applyDetailLoading = ref(false)
const applyDetail = ref<PlanTemplateApply | null>(null)

const validityDialogVisible = ref(false)
const validitySubmitting = ref(false)
const validityTarget = ref<PlanTemplateApply | null>(null)
const validityForm = reactive({
  validUntil: '',
  remark: '',
})

function defaultValidUntil() {
  const d = new Date()
  d.setDate(d.getDate() + 30)
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(d)
}

function resetApplyFilters() {
  applyKeyword.value = ''
  applyStatusFilter.value = ''
  void loadApplies()
}

function applyStatusLabel(value?: string) {
  return APPLY_STATUS_MAP[value || ''] || value || '—'
}

function applyStatusTag(value?: string) {
  if (value === 'APPROVED') return 'success'
  if (value === 'PENDING') return 'warning'
  if (value === 'REJECTED') return 'danger'
  return 'info'
}

async function syncRouteQuery() {
  const rawTab = typeof route.query.tab === 'string' ? route.query.tab : ''
  if (rawTab === 'apply' || rawTab === 'rules' || rawTab === 'backups' || rawTab === 'templates') {
    activeViewTab.value = rawTab
  }
  const rawApplyId = typeof route.query.applyId === 'string' ? Number(route.query.applyId) : 0
  if (Number.isFinite(rawApplyId) && rawApplyId > 0) {
    activeViewTab.value = 'apply'
    await loadApplies()
    await loadApplyStats()
    await openApplyDetailById(rawApplyId)
  }
}

async function loadApplies() {
  applyLoading.value = true
  try {
    applies.value = await listPlanTemplateApplies({
      status: applyStatusFilter.value || undefined,
      keyword: applyKeyword.value.trim() || undefined,
    })
  } catch {
    applies.value = []
  } finally {
    applyLoading.value = false
  }
}

async function loadApplyStats() {
  try {
    applyStats.value = await getPlanTemplateApplyStats()
  } catch {
    /* ignore */
  }
}

function openApplyDialog(row?: PlanTemplate) {
  applyTargetTemplate.value = row
  applyForm.templateId = row?.templateId ?? publishedLocalTemplates.value[0]?.templateId
  applyForm.applicantUnit = authStore.currentOrg?.orgName || ''
  applyForm.usageScene = ''
  applyForm.validUntil = defaultValidUntil()
  applyDialogVisible.value = true
}

async function submitApply() {
  const targetTemplateId = applyTargetTemplate.value?.templateId || applyForm.templateId
  if (!targetTemplateId) {
    ElMessage.warning('请选择要申请使用的已发布模板')
    return
  }
  if (!applyForm.validUntil) {
    ElMessage.warning('请选择使用有效期')
    return
  }
  applySubmitting.value = true
  try {
    await createPlanTemplateApply({
      templateId: targetTemplateId,
      applicantUnit: applyForm.applicantUnit.trim(),
      usageScene: applyForm.usageScene.trim(),
      validUntil: applyForm.validUntil,
    })
    ElMessage.success('模板使用申请已提交，已进入本机构审批流')
    applyDialogVisible.value = false
    activeViewTab.value = 'apply'
    void refreshApprovalTodoCount()
    await Promise.all([loadApplies(), loadApplyStats(), loadTemplates()])
  } catch {
    /* request 层提示 */
  } finally {
    applySubmitting.value = false
  }
}

const applyHistoryRef = ref<{ refresh: () => Promise<void> | void } | null>(null)

async function openApplyDetail(row: PlanTemplateApply) {
  if (!row.applyId) return
  await openApplyDetailById(row.applyId)
}

async function openApplyDetailById(applyId: number) {
  applyDetailVisible.value = true
  applyDetailLoading.value = true
  try {
    applyDetail.value = await getPlanTemplateApply(applyId)
  } catch {
    applyDetail.value = null
  } finally {
    applyDetailLoading.value = false
  }
}

async function onApplyApprovalChanged() {
  if (applyDetail.value?.applyId) {
    await openApplyDetailById(applyDetail.value.applyId)
  }
  await applyHistoryRef.value?.refresh()
  void refreshApprovalTodoCount()
  await Promise.all([loadApplies(), loadApplyStats(), loadTemplates()])
}

async function doWithdrawApply(row: PlanTemplateApply) {
  if (!row.applyId) return
  try {
    await ElMessageBox.confirm(`确认撤回申请单「${row.applyNo || row.applyId}」吗？`, '撤回申请', {
      type: 'warning',
    })
  } catch {
    return
  }
  try {
    await withdrawPlanTemplateApply(row.applyId)
    ElMessage.success('申请已撤回')
    void refreshApprovalTodoCount()
    await Promise.all([loadApplies(), loadApplyStats(), loadTemplates()])
  } catch {
    /* request 层提示 */
  }
}

function openValidityDialog(row: PlanTemplateApply) {
  validityTarget.value = row
  validityForm.validUntil = row.validUntil || defaultValidUntil()
  validityForm.remark = ''
  validityDialogVisible.value = true
}

async function submitValidityUpdate() {
  if (!validityTarget.value?.applyId || !validityForm.validUntil) {
    ElMessage.warning('请选择新的使用有效期')
    return
  }
  validitySubmitting.value = true
  try {
    await updatePlanTemplateApplyValidity(validityTarget.value.applyId, {
      validUntil: validityForm.validUntil,
      remark: validityForm.remark.trim() || undefined,
    })
    ElMessage.success('有效期已更新')
    validityDialogVisible.value = false
    await Promise.all([loadApplies(), loadApplyStats(), loadTemplates()])
    if (applyDetailVisible.value && applyDetail.value?.applyId === validityTarget.value.applyId) {
      await openApplyDetailById(validityTarget.value.applyId)
    }
  } catch {
    /* request 层提示 */
  } finally {
    validitySubmitting.value = false
  }
}

// ------------------------------------------------------------------ 校验规则管理

const rulesLoading = ref(false)
const rules = ref<PlanTemplateRule[]>([])
const ruleDialogVisible = ref(false)
const ruleSubmitting = ref(false)
const editingRuleCodeLocked = ref(false)
const ruleForm = reactive<PlanTemplateRule>({
  ruleId: undefined,
  ruleCode: '',
  ruleName: '',
  ruleType: 'MIN_NODES',
  thresholdVal: 1,
  severity: 'BLOCK',
  enabled: 1,
  description: '',
})

const isFixedThresholdRule = computed(() => FIXED_THRESHOLD_RULE_TYPES.has(ruleForm.ruleType))
watch(
  () => ruleForm.ruleType,
  (val) => {
    if (FIXED_THRESHOLD_RULE_TYPES.has(val)) {
      ruleForm.thresholdVal = 1
    }
  },
)

function ruleTypeLabel(type?: string) {
  return RULE_TYPE_OPTIONS.find((item) => item.value === type)?.label || type || '—'
}

async function loadRules() {
  rulesLoading.value = true
  try {
    rules.value = await listPlanTemplateRules()
  } catch {
    rules.value = []
  } finally {
    rulesLoading.value = false
  }
}

function openRuleDialog(row?: PlanTemplateRule) {
  if (row) {
    editingRuleCodeLocked.value = true
    Object.assign(ruleForm, {
      ruleId: row.ruleId,
      ruleCode: row.ruleCode,
      ruleName: row.ruleName,
      ruleType: row.ruleType,
      thresholdVal: row.thresholdVal,
      severity: row.severity,
      enabled: row.enabled,
      description: row.description || '',
    })
  } else {
    editingRuleCodeLocked.value = false
    Object.assign(ruleForm, {
      ruleId: undefined,
      ruleCode: '',
      ruleName: '',
      ruleType: 'MIN_NODES',
      thresholdVal: 1,
      severity: 'BLOCK',
      enabled: 1,
      description: '',
    })
  }
  ruleDialogVisible.value = true
}

async function submitRule() {
  if (!ruleForm.ruleName.trim()) {
    ElMessage.warning('请填写规则名称')
    return
  }
  ruleSubmitting.value = true
  try {
    const payload: PlanTemplateRule = {
      ruleId: ruleForm.ruleId,
      ruleCode: ruleForm.ruleCode.trim(),
      ruleName: ruleForm.ruleName.trim(),
      ruleType: ruleForm.ruleType,
      thresholdVal: isFixedThresholdRule.value ? 1 : Math.max(1, Number(ruleForm.thresholdVal ?? 1)),
      severity: ruleForm.severity,
      enabled: ruleForm.enabled,
      description: ruleForm.description?.trim() || '',
    }
    if (editingRuleCodeLocked.value) {
      await editPlanTemplateRule(payload)
      ElMessage.success('校验规则已保存')
    } else {
      await addPlanTemplateRule(payload)
      ElMessage.success('校验规则已新增')
    }
    ruleDialogVisible.value = false
    await loadRules()
  } catch {
    /* request 层提示 */
  } finally {
    ruleSubmitting.value = false
  }
}

async function toggleRuleEnabled(row: PlanTemplateRule, enabled: number) {
  try {
    await editPlanTemplateRule({ ...row, enabled })
    ElMessage.success(enabled === 1 ? '已启用该规则' : '已停用该规则')
    await loadRules()
  } catch {
    await loadRules()
  }
}

async function doDeleteRule(row: PlanTemplateRule) {
  if (!row.ruleId) return
  const actionTitle = row.overridden ? '恢复平台默认' : '删除规则'
  try {
    await ElMessageBox.confirm(`确认${actionTitle}「${row.ruleName}」吗？`, actionTitle, {
      type: 'warning',
    })
  } catch {
    return
  }
  try {
    await deletePlanTemplateRule(row.ruleId)
    ElMessage.success(`${actionTitle}成功`)
    await loadRules()
  } catch {
    /* request 层提示 */
  }
}

// ------------------------------------------------------------------ 备份管理

const backupsLoading = ref(false)
const backups = ref<PlanTemplateBackup[]>([])
const backupSummary = ref({
  totalBackups: 0,
  backedTemplateCount: 0,
  latestBackupTime: null as string | null,
})
const backupFilterTemplateId = ref<number | undefined>(undefined)
const backupTargetTemplateId = ref<number | undefined>(undefined)
const backupSubmitting = ref(false)

function formatBytes(size?: number) {
  if (!size) return '0 B'
  if (size < 1024) return `${size} B`
  return `${(size / 1024).toFixed(1)} KB`
}

async function loadBackups() {
  backupsLoading.value = true
  try {
    const res = await listPlanTemplateBackups(backupFilterTemplateId.value)
    backups.value = res.records || []
    backupSummary.value = {
      totalBackups: res.summary?.totalBackups ?? 0,
      backedTemplateCount: res.summary?.backedTemplateCount ?? 0,
      latestBackupTime: res.summary?.latestBackupTime ?? null,
    }
  } catch {
    backups.value = []
  } finally {
    backupsLoading.value = false
  }
}

async function doBackupTemplate(row: PlanTemplate) {
  if (!row.templateId) return
  backupSubmitting.value = true
  try {
    await backupPlanTemplate(row.templateId)
    ElMessage.success(`已为「${row.templateName}」生成备份快照`)
    if (activeViewTab.value === 'backups') {
      await loadBackups()
    }
  } catch {
    /* request 层提示 */
  } finally {
    backupSubmitting.value = false
  }
}

async function doManualBackupSelected() {
  if (!backupTargetTemplateId.value) {
    ElMessage.warning('请先选择需要备份的本机构模板')
    return
  }
  const target = allLocalTemplates.value.find((item) => item.templateId === backupTargetTemplateId.value)
  if (!target) {
    ElMessage.warning('所选模板不在当前机构范围内')
    return
  }
  await doBackupTemplate(target)
  await loadBackups()
}

async function doDownloadBackup(row: PlanTemplateBackup) {
  try {
    const blob = await downloadPlanTemplateBackup(row.backupId)
    saveBlob(blob, `template-backup-${row.templateCode || row.templateId}-${row.backupId}.json`)
  } catch {
    /* request 层提示 */
  }
}

async function doRestoreBackup(row: PlanTemplateBackup) {
  try {
    await ElMessageBox.confirm(
      `确认将模板「${row.templateName}」恢复到快照版本 ${row.version || ''} 吗？恢复后模板状态将回退为草稿，需重新发布生效。`,
      '恢复模板快照',
      { type: 'warning' },
    )
  } catch {
    return
  }
  try {
    await restorePlanTemplateBackup(row.backupId)
    ElMessage.success('模板快照已恢复（当前状态为草稿）')
    await Promise.all([loadTemplates(), loadBackups(), loadAllLocalTemplates()])
  } catch {
    /* request 层提示 */
  }
}

defineExpose({ RULE_TYPE_OPTIONS })
</script>

<template>
  <section class="plan-page app-page--fixed">
    <AppPageHeader title="预案模板">
      <template #tabs>
        <el-radio-group v-model="activeViewTab" aria-label="预案模板视图">
          <el-radio-button value="templates">模板库</el-radio-button>
          <el-radio-button value="apply">使用申请</el-radio-button>
          <el-radio-button value="rules">校验规则</el-radio-button>
          <el-radio-button value="backups">备份管理</el-radio-button>
        </el-radio-group>
      </template>
      <template #actions>
        <el-button
          v-if="activeViewTab === 'templates' && canCreate"
          type="primary"
          :icon="Plus"
          @click="openTemplate()"
          >新建模板</el-button
        >
        <el-button
          v-if="activeViewTab === 'apply' && canApply"
          type="primary"
          :icon="Plus"
          @click="openApplyDialog()"
          >发起使用申请</el-button
        >
        <el-button
          v-if="activeViewTab === 'rules' && canManageRules"
          type="primary"
          :icon="Plus"
          @click="openRuleDialog()"
          >新增机构规则</el-button
        >
      </template>
    </AppPageHeader>

    <el-alert
      v-if="authStore.readOnly"
      type="warning"
      :closable="false"
      show-icon
      title="当前为含下级监管视图，模板维护为只读，如需新增或修改请切换到本级。"
    />

    <div v-if="activeViewTab === 'templates'" class="app-page__body">
    <AppWorkspaceCard :padded="false">
      <template #toolbar>
        <AppFilterBar
          actions-end
          :loading="loading"
          @search="searchTemplates"
          @reset="resetFilters"
        >
          <el-input
            v-model="keyword"
            class="app-filter-keyword"
            placeholder="模板名称 / 编号 / 关键字"
            clearable
            @keyup.enter="searchTemplates"
          />
          <el-select v-model="category" placeholder="模板类型" clearable>
            <el-option v-for="item in CATEGORIES" :key="item" :label="item" :value="item" />
          </el-select>
          <el-select v-model="eventType" placeholder="事件类别" clearable>
            <el-option v-for="item in EVENT_TYPES" :key="item" :label="item" :value="item" />
          </el-select>
          <el-select v-model="status" placeholder="状态" clearable>
            <el-option
              v-for="(label, value) in STATUS_MAP"
              :key="value"
              :label="label"
              :value="value"
            />
          </el-select>
          <template #actions>
            <el-button type="primary" :icon="Search" :loading="loading" @click="searchTemplates"
              >查询</el-button
            >
            <el-button @click="resetFilters">重置</el-button>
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
      </template>

      <el-table
        v-loading="loading"
        :data="pagedTemplates"
        height="100%"
        size="small"
        row-key="templateId"
      >
        <el-table-column label="模板名称 / 编号" min-width="150" show-overflow-tooltip>
          <template #default="{ row }">
            <el-button link type="primary" @click="openView(row)">{{ row.templateName }}</el-button>
            <span class="muted"
              >{{ row.templateCode || '—' }}｜{{ row.orgName || '—' }}｜{{
                dataSourceLabel(row.dataSource)
              }}｜使用 {{ row.usageCount ?? 0 }} 次｜{{ formatDateTime(row.updateTime) }}</span
            >
          </template>
        </el-table-column>
        <el-table-column prop="category" label="类型" width="104" align="center" />
        <el-table-column prop="eventType" label="事件类别" width="90" align="center" />
        <el-table-column label="适用条件" width="120" show-overflow-tooltip>
          <template #default="{ row }"
            >{{ joinText(row.levels) }}｜{{ joinText(row.impacts) }}</template
          >
        </el-table-column>
        <el-table-column label="适用路段 / 区域" min-width="120" show-overflow-tooltip>
          <template #default="{ row }">
            <div>{{ row.roads || '—' }}</div>
            <span v-if="row.region || row.direction" class="muted">{{
              [row.region, row.direction].filter(Boolean).join('｜')
            }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="version" label="版本" width="52" align="center" />
        <el-table-column label="使用授权" width="162" align="center">
          <template #default="{ row }">
            <AppStatusTag
              v-if="row.status === 'PUBLISHED'"
              :status="row.applyStatus || 'NONE'"
              :label="authStatusLabel(row)"
              :type="authStatusTag(row)"
            />
            <span v-else>—</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="72" align="center">
          <template #default="{ row }">
            <AppStatusTag
              :status="statusLabel(row.status)"
              :type="statusTag(row.status)"
            />
          </template>
        </el-table-column>
        <el-table-column label="操作" width="200" fixed="right" align="center">
          <template #default="{ row }">
            <el-button
              v-if="
                canCompose && isLocalRow(row) && row.status === 'PUBLISHED' && row.canUse === true
              "
              link
              type="primary"
              @click="composeFromTemplate(row)"
              >用此模板编制</el-button
            >
            <el-button v-if="canEdit && isLocalRow(row)" link type="primary" @click="openTemplate(row)"
              >编辑</el-button
            >
            <el-dropdown trigger="click">
              <el-button link type="primary">更多<el-icon aria-hidden="true"><ArrowDown /></el-icon></el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item
                    v-if="isLocalRow(row) && row.status === 'PUBLISHED' && row.applyStatus === 'PENDING' && row.applyId"
                    @click="openApplyDetailById(row.applyId)"
                    >查看使用审批</el-dropdown-item
                  >
                  <el-dropdown-item
                    v-if="isLocalRow(row) && row.status === 'PUBLISHED' && row.applyStatus !== 'PENDING' && canApply"
                    @click="openApplyDialog(row)"
                    >{{ row.applyStatus === 'EXPIRED' ? '重新申请使用' : '申请使用留痕' }}</el-dropdown-item
                  >
                  <el-dropdown-item @click="openValidate(row)">合规校验</el-dropdown-item>
                  <el-dropdown-item
                    v-if="(canGovern || canEdit || canPublish) && isLocalRow(row)"
                    @click="doBackupTemplate(row)"
                    >立即备份</el-dropdown-item
                  >
                  <el-dropdown-item
                    v-if="canPublish && isLocalRow(row) && row.status !== 'PUBLISHED'"
                    @click="openPublish(row)"
                    >发布</el-dropdown-item
                  >
                  <el-dropdown-item
                    v-if="canPublish && isLocalRow(row) && row.status === 'PUBLISHED'"
                    @click="doDisable(row)"
                    >停用</el-dropdown-item
                  >
                  <el-dropdown-item
                    v-if="canDelete && isLocalRow(row) && row.status !== 'PUBLISHED'"
                    @click="doDelete(row)"
                    >删除</el-dropdown-item
                  >
                  <el-dropdown-item @click="openLogs(row)">修改记录</el-dropdown-item>
                  <el-dropdown-item v-if="canFeedback && isLocalRow(row)" @click="openFeedback(row)"
                    >反馈</el-dropdown-item
                  >
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </template>
        </el-table-column>
        <template #empty>
          <AppEmptyState compact description="暂无预案模板" />
        </template>
      </el-table>
      <template #footer>
        <AppPagination
          v-model:page="templatePage"
          v-model:page-size="templatePageSize"
          :total="templates.length"
        />
      </template>
    </AppWorkspaceCard>
    </div>

    <!-- 使用申请页签 -->
    <div v-else-if="activeViewTab === 'apply'" class="app-page__body gov-stack">
      <div class="kpi-strip">
        <div class="kpi-card">
          <span class="kpi-label">总申请数</span>
          <strong class="kpi-val">{{ applyStats.total }}</strong>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">待审批</span>
          <strong class="kpi-val kpi-val--warn">{{ applyStats.pending }}</strong>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">有效授权</span>
          <strong class="kpi-val kpi-val--ok">{{ applyStats.activeApproved }}</strong>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">已过期</span>
          <strong class="kpi-val">{{ applyStats.expired }}</strong>
        </div>
      </div>

      <div v-if="applyStats.topTemplates.length > 0" class="top-templates-bar">
        <span class="muted">高频申请模板：</span>
        <el-tag
          v-for="item in applyStats.topTemplates"
          :key="item.templateId"
          size="small"
          type="info"
        >
          {{ item.templateName }}（申请 {{ item.applyCount }} / 使用 {{ item.usageCount }}）
        </el-tag>
      </div>

      <AppWorkspaceCard :padded="false">
        <template #toolbar>
          <AppFilterBar
            actions-end
            :loading="applyLoading"
            @search="loadApplies"
            @reset="resetApplyFilters"
          >
            <el-input
              v-model="applyKeyword"
              class="app-filter-keyword"
              placeholder="申请单号 / 模板名称 / 申请人"
              clearable
              @keyup.enter="loadApplies"
            />
            <el-select v-model="applyStatusFilter" placeholder="审批状态" clearable>
              <el-option
                v-for="(label, value) in APPLY_STATUS_MAP"
                :key="value"
                :label="label"
                :value="value"
              />
            </el-select>
            <template #actions>
              <el-button type="primary" :icon="Search" :loading="applyLoading" @click="loadApplies"
                >查询</el-button
              >
              <el-button @click="resetApplyFilters">重置</el-button>
              <el-button
                :icon="Refresh"
                circle
                title="刷新"
                aria-label="刷新"
                :loading="applyLoading"
                @click="reload"
              />
            </template>
          </AppFilterBar>
        </template>

        <el-table
          v-loading="applyLoading"
          :data="applies"
          height="100%"
          size="small"
          row-key="applyId"
        >
          <el-table-column prop="applyNo" label="申请单号" width="130" show-overflow-tooltip />
          <el-table-column label="申请模板" min-width="150" show-overflow-tooltip>
            <template #default="{ row }">
              <div>{{ row.templateName }}</div>
              <span class="muted">{{ row.templateCode || '—' }}｜{{ row.orgName || '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="applicantName" label="申请人" width="76" />
          <el-table-column prop="applicantUnitMask" label="申请单位" min-width="96" show-overflow-tooltip />
          <el-table-column
            prop="usageSceneMask"
            label="使用场景"
            min-width="110"
            show-overflow-tooltip
          />
          <el-table-column prop="validUntil" label="有效期至" width="96" />
          <el-table-column label="状态" width="82" align="center">
            <template #default="{ row }">
              <AppStatusTag
                :status="row.dynamicStatus || row.status || ''"
                :label="applyStatusLabel(row.dynamicStatus || row.status)"
                :type="applyStatusTag(row.dynamicStatus || row.status)"
              />
            </template>
          </el-table-column>
          <el-table-column label="提交时间" width="132">
            <template #default="{ row }">{{ formatDateTime(row.createTime) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="176" fixed="right" align="center">
            <template #default="{ row }">
              <el-button link type="primary" @click="openApplyDetail(row)">详情 / 审批</el-button>
              <el-button
                v-if="
                  writable &&
                  row.status === 'PENDING' &&
                  row.applicantId === authStore.userInfo?.user?.userId
                "
                link
                type="warning"
                @click="doWithdrawApply(row)"
                >撤回</el-button
              >
              <el-button
                v-if="
                  canAdjustValidity &&
                  row.status === 'APPROVED' &&
                  row.orgId === authStore.userInfo?.currentOrgId
                "
                link
                type="primary"
                @click="openValidityDialog(row)"
                >调整有效期</el-button
              >
            </template>
          </el-table-column>
          <template #empty>
            <AppEmptyState compact description="暂无模板使用申请" />
          </template>
        </el-table>
      </AppWorkspaceCard>
    </div>

    <!-- 校验规则页签 -->
    <div v-else-if="activeViewTab === 'rules'" class="app-page__body">
      <AppWorkspaceCard :padded="false">
        <template #toolbar>
          <AppTableToolbar :loading="rulesLoading" @refresh="reload">
            <template #left>
              <span class="muted"
                >模板发布时将按以下生效规则执行校验；编辑平台默认规则会自动生成本机构覆盖规则。</span
              >
            </template>
          </AppTableToolbar>
        </template>

        <el-table
          v-loading="rulesLoading"
          :data="rules"
          height="100%"
          size="small"
          row-key="ruleCode"
        >
          <el-table-column prop="ruleCode" label="规则编码" width="130" />
          <el-table-column prop="ruleName" label="规则名称" min-width="150" show-overflow-tooltip />
          <el-table-column label="规则类型" width="130">
            <template #default="{ row }">{{ ruleTypeLabel(row.ruleType) }}</template>
          </el-table-column>
          <el-table-column prop="thresholdVal" label="阈值" width="64" align="right" />
          <el-table-column label="级别" width="88" align="center">
            <template #default="{ row }">
              <el-tag :type="row.severity === 'BLOCK' ? 'danger' : 'warning'" size="small">
                {{ row.severity === 'BLOCK' ? '强制校验' : '提示建议' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="来源" width="100" align="center">
            <template #default="{ row }">
              <el-tag v-if="row.platformDefault" type="info" size="small">平台默认</el-tag>
              <el-tag v-else-if="row.overridden" type="primary" size="small">本机构覆盖</el-tag>
              <el-tag v-else type="success" size="small">本机构自建</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="启用" width="70" align="center">
            <template #default="{ row }">
              <el-switch
                :model-value="row.enabled === 1"
                :disabled="!canManageRules"
                @change="(val: string | number | boolean) => toggleRuleEnabled(row, val ? 1 : 0)"
              />
            </template>
          </el-table-column>
          <el-table-column prop="description" label="说明" min-width="140" show-overflow-tooltip />
          <el-table-column label="操作" width="140" fixed="right" align="center">
            <template #default="{ row }">
              <el-button v-if="canManageRules" link type="primary" @click="openRuleDialog(row)"
                >编辑</el-button
              >
              <el-button
                v-if="canManageRules && !row.platformDefault"
                link
                type="danger"
                @click="doDeleteRule(row)"
                >{{ row.overridden ? '恢复默认' : '删除' }}</el-button
              >
            </template>
          </el-table-column>
          <template #empty>
            <AppEmptyState compact description="暂无校验规则" />
          </template>
        </el-table>
      </AppWorkspaceCard>
    </div>

    <!-- 备份管理页签 -->
    <div v-else class="app-page__body gov-stack">
      <div class="kpi-strip">
        <div class="kpi-card">
          <span class="kpi-label">总快照数</span>
          <strong class="kpi-val">{{ backupSummary.totalBackups }}</strong>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">已备份模板数</span>
          <strong class="kpi-val">{{ backupSummary.backedTemplateCount }}</strong>
        </div>
        <div class="kpi-card">
          <span class="kpi-label">最近备份时间</span>
          <strong class="kpi-val kpi-val--sm">{{ formatDateTime(backupSummary.latestBackupTime) }}</strong>
        </div>
      </div>

      <AppWorkspaceCard :padded="false">
        <template #toolbar>
          <AppFilterBar actions-end :loading="backupsLoading" @search="loadBackups">
            <el-select
              v-model="backupFilterTemplateId"
              class="app-filter-keyword"
              placeholder="按模板筛选快照"
              clearable
              filterable
              @change="loadBackups"
            >
              <el-option
                v-for="item in allReadableTemplates"
                :key="item.templateId"
                :label="`${item.templateName}（${item.templateCode || item.templateId}）`"
                :value="item.templateId"
              />
            </el-select>
            <el-select
              v-if="canGovern || canEdit || canPublish"
              v-model="backupTargetTemplateId"
              placeholder="待备份本机构模板"
              clearable
              filterable
            >
              <el-option
                v-for="item in allLocalTemplates"
                :key="item.templateId"
                :label="`${item.templateName}（${item.version || 'V1.0'}）`"
                :value="item.templateId"
              />
            </el-select>
            <template #actions>
              <el-button
                v-if="canGovern || canEdit || canPublish"
                type="primary"
                :loading="backupSubmitting"
                @click="doManualBackupSelected"
                >立即手动备份</el-button
              >
              <el-button
                :icon="Refresh"
                circle
                title="刷新"
                aria-label="刷新"
                :loading="backupsLoading"
                @click="reload"
              />
            </template>
          </AppFilterBar>
        </template>

        <el-table
          v-loading="backupsLoading"
          :data="backups"
          height="100%"
          size="small"
          row-key="backupId"
        >
          <el-table-column label="模板名称 / 编号" min-width="220">
            <template #default="{ row }">
              <div>{{ row.templateName }}</div>
              <span class="muted">{{ row.templateCode || '—' }}｜{{ row.orgName || '—' }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="version" label="快照版本" width="100" />
          <el-table-column label="备份类型" width="125" align="center">
            <template #default="{ row }">
              <el-tag :type="row.backupType === 'AUTO_PUBLISH' ? 'success' : 'primary'" size="small">
                {{ row.backupType === 'AUTO_PUBLISH' ? '发布自动备份' : '手动备份' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="快照大小" width="100" align="right">
            <template #default="{ row }">{{ formatBytes(row.fileSize) }}</template>
          </el-table-column>
          <el-table-column prop="operatorName" label="操作人" width="100" />
          <el-table-column label="备份时间" width="165">
            <template #default="{ row }">{{ formatDateTime(row.createTime) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="160" fixed="right" align="center">
            <template #default="{ row }">
              <el-button link type="primary" @click="doDownloadBackup(row)">导出备份</el-button>
              <el-button
                v-if="(canGovern || canEdit) && row.orgId === authStore.userInfo?.currentOrgId"
                link
                type="warning"
                @click="doRestoreBackup(row)"
                >恢复快照</el-button
              >
            </template>
          </el-table-column>
          <template #empty>
            <AppEmptyState compact description="暂无模板备份快照" />
          </template>
        </el-table>
      </AppWorkspaceCard>
    </div>

    <!-- 新建 / 编辑 -->
    <el-dialog
      v-model="dialogVisible"
      :title="form.templateId ? '编辑预案模板' : '新建预案模板'"
      width="min(1120px, 96vw)"
      top="6vh"
    >
      <el-form label-position="top">
        <el-tabs v-model="activeTab">
          <el-tab-pane label="基础信息" name="base">
            <el-row :gutter="12">
              <el-col :span="10">
                <el-form-item label="模板名称" required>
                  <el-input v-model="form.templateName" maxlength="120" />
                </el-form-item>
              </el-col>
              <el-col :span="7">
                <el-form-item label="模板类型" required>
                  <el-select v-model="form.category" style="width: 100%">
                    <el-option v-for="item in CATEGORIES" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="7">
                <el-form-item label="事件类别" required>
                  <el-select v-model="form.eventType" filterable style="width: 100%">
                    <el-option v-for="item in EVENT_TYPES" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="适用级别（多选）">
                  <el-select
                    v-model="form.levels"
                    multiple
                    collapse-tags
                    placeholder="请选择适用事件级别"
                    style="width: 100%"
                  >
                    <el-option v-for="item in LEVELS" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="影响程度（多选）">
                  <el-select
                    v-model="form.impacts"
                    multiple
                    collapse-tags
                    placeholder="请选择影响程度"
                    style="width: 100%"
                  >
                    <el-option v-for="item in IMPACTS" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="影响范围">
                  <el-select v-model="form.impactScope" clearable style="width: 100%">
                    <el-option v-for="item in SCOPES" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="关键字（逗号分隔）">
                  <el-input v-model="form.keywords" placeholder="如 雾,能见度,保畅,管制" />
                </el-form-item>
              </el-col>
            </el-row>
            <el-collapse v-model="envCollapse" class="env-collapse">
              <el-collapse-item name="env" title="默认地域与环境参数（选填，通用模板可留空）">
                <el-row :gutter="12">
                  <el-col :span="12">
                    <el-form-item label="适用路段">
                      <el-select
                        v-model="form.roads"
                        filterable
                        clearable
                        allow-create
                        default-first-option
                        placeholder="选择或录入适用路段"
                        style="width: 100%"
                      >
                        <el-option v-for="item in roadOptions" :key="item" :label="item" :value="item" />
                      </el-select>
                    </el-form-item>
                  </el-col>
                  <el-col :span="12">
                    <el-form-item label="管辖区域">
                      <el-select
                        v-model="form.region"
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
                  </el-col>
                  <el-col :span="12">
                    <el-form-item label="行车方向">
                      <el-select v-model="form.direction" clearable filterable style="width: 100%">
                        <el-option v-for="item in DIRECTIONS" :key="item" :label="item" :value="item" />
                      </el-select>
                    </el-form-item>
                  </el-col>
                  <el-col :span="12">
                    <el-form-item label="环境因素（逗号分隔）">
                      <el-input v-model="form.envFactors" placeholder="如 大雾,冰雪,暴雨,大风" />
                    </el-form-item>
                  </el-col>
                  <el-col :span="24">
                    <el-form-item label="说明">
                      <el-input v-model="form.description" type="textarea" :rows="3" maxlength="500" />
                    </el-form-item>
                  </el-col>
                </el-row>
              </el-collapse-item>
            </el-collapse>
          </el-tab-pane>

          <el-tab-pane label="处置流程" name="nodes">
            <div class="table-head">
              <span>处置流程节点</span>
              <el-button size="small" :icon="Plus" @click="addNode">新增节点</el-button>
            </div>
            <el-table :data="form.nodes" size="small">
              <template #empty>
                <AppEmptyState compact description="请至少填写一个处置流程节点" />
              </template>
              <el-table-column label="#" width="56" align="center">
                <template #default="{ $index }">{{ $index + 1 }}</template>
              </el-table-column>
              <el-table-column label="节点名称" min-width="180">
                <template #default="{ row }">
                  <el-input v-model="row.name" placeholder="如 接收预警与路网监测" />
                </template>
              </el-table-column>
              <el-table-column label="时限" width="140">
                <template #default="{ row }">
                  <el-input v-model="row.duration" placeholder="如 0—10 分钟" />
                </template>
              </el-table-column>
              <el-table-column label="责任岗位" width="170">
                <template #default="{ row }">
                  <el-select
                    v-model="row.owner"
                    filterable
                    clearable
                    allow-create
                    default-first-option
                    placeholder="选择或录入岗位"
                    style="width: 100%"
                  >
                    <el-option
                      v-for="item in dictOptions.emg_rescue_post"
                      :key="item.value"
                      :label="item.label"
                      :value="item.value"
                    />
                  </el-select>
                </template>
              </el-table-column>
              <el-table-column label="输出物" width="150">
                <template #default="{ row }">
                  <el-input v-model="row.output" placeholder="如 预警确认单" />
                </template>
              </el-table-column>
              <el-table-column label="标准" min-width="220">
                <template #default="{ row }">
                  <el-input v-model="row.standard" placeholder="判定或执行标准" />
                </template>
              </el-table-column>
              <el-table-column label="操作" width="150" align="center">
                <template #default="{ $index }">
                  <el-button link type="primary" @click="moveNode($index, -1)">上移</el-button>
                  <el-button link type="primary" @click="moveNode($index, 1)">下移</el-button>
                  <el-button link type="danger" @click="removeRow(form.nodes, $index)">删除</el-button>
                </template>
              </el-table-column>
            </el-table>
          </el-tab-pane>

          <el-tab-pane label="任务规则" name="tasks">
            <div class="table-head">
              <span>任务规则</span>
              <el-button size="small" :icon="Plus" @click="addTask">新增任务</el-button>
            </div>
            <el-table :data="form.tasks" size="small">
              <template #empty>
                <AppEmptyState compact description="暂无任务规则" />
              </template>
              <el-table-column label="#" width="56" align="center">
                <template #default="{ $index }">{{ $index + 1 }}</template>
              </el-table-column>
              <el-table-column label="任务" min-width="220">
                <template #default="{ row }">
                  <el-input v-model="row.task" placeholder="如 路段巡查" />
                </template>
              </el-table-column>
              <el-table-column label="责任单位" width="200">
                <template #default="{ row }">
                  <el-select
                    v-model="row.owner"
                    filterable
                    clearable
                    allow-create
                    default-first-option
                    placeholder="选择部门/队伍或录入"
                    style="width: 100%"
                  >
                    <el-option-group v-if="linkOptions.departments?.length" label="本机构部门">
                      <el-option
                        v-for="item in linkOptions.departments"
                        :key="`dept-${item.deptId}`"
                        :label="item.deptName"
                        :value="item.deptName"
                      />
                    </el-option-group>
                    <el-option-group v-if="linkOptions.teams.length" label="应急队伍">
                      <el-option
                        v-for="item in linkOptions.teams"
                        :key="`team-${item.teamId}`"
                        :label="item.teamName"
                        :value="item.teamName"
                      />
                    </el-option-group>
                  </el-select>
                </template>
              </el-table-column>
              <el-table-column label="时限" width="160">
                <template #default="{ row }">
                  <el-input v-model="row.due" placeholder="如 30 分钟内" />
                </template>
              </el-table-column>
              <el-table-column label="标准" min-width="240">
                <template #default="{ row }">
                  <el-input v-model="row.standard" placeholder="执行标准" />
                </template>
              </el-table-column>
              <el-table-column label="操作" width="80" align="center">
                <template #default="{ $index }">
                  <el-button link type="danger" @click="removeRow(form.tasks, $index)">删除</el-button>
                </template>
              </el-table-column>
            </el-table>
          </el-tab-pane>

          <el-tab-pane label="资源联动" name="resource">
            <div class="table-head">
              <span>联动物资</span>
              <el-button size="small" :icon="Plus" @click="addResource">新增物资</el-button>
            </div>
            <el-table :data="form.resources" size="small">
              <template #empty>
                <AppEmptyState compact description="暂无联动物资" />
              </template>
              <el-table-column label="关联物资" width="210">
                <template #default="{ row }">
                  <el-select
                    v-model="row.materialId"
                    clearable
                    filterable
                    placeholder="可选，优先精确匹配"
                    style="width: 100%"
                    @change="onResourceLink(row)"
                  >
                    <el-option
                      v-for="item in linkOptions.materials"
                      :key="item.materialId"
                      :label="materialOptionLabel(item)"
                      :value="item.materialId"
                    />
                  </el-select>
                </template>
              </el-table-column>
              <el-table-column label="名称" min-width="200">
                <template #default="{ row }">
                  <el-input v-model="row.name" placeholder="如 反光锥桶" :disabled="row.materialId != null" />
                </template>
              </el-table-column>
              <el-table-column label="数量" width="150">
                <template #default="{ row }">
                  <el-input-number v-model="row.qty" :min="1" :precision="2" style="width: 100%" />
                </template>
              </el-table-column>
              <el-table-column label="单位" width="110">
                <template #default="{ row }">
                  <el-input v-model="row.unit" placeholder="个 / 套" :disabled="row.materialId != null" />
                </template>
              </el-table-column>
              <el-table-column label="说明" min-width="240">
                <template #default="{ row }">
                  <el-input v-model="row.note" placeholder="用途或补充说明" />
                </template>
              </el-table-column>
              <el-table-column label="操作" width="80" align="center">
                <template #default="{ $index }">
                  <el-button link type="danger" @click="removeRow(form.resources, $index)"
                    >删除</el-button
                  >
                </template>
              </el-table-column>
            </el-table>

            <div class="table-head">
              <span>人员规则</span>
              <el-button size="small" :icon="Plus" @click="addStaff">新增人员规则</el-button>
            </div>
            <el-table :data="form.staff" size="small">
              <template #empty>
                <AppEmptyState compact description="暂无人员规则" />
              </template>
              <el-table-column label="关联人员" width="190">
                <template #default="{ row }">
                  <el-select
                    v-model="row.staffId"
                    clearable
                    filterable
                    placeholder="可选，优先精确匹配"
                    style="width: 100%"
                    @change="onStaffLink(row)"
                  >
                    <el-option
                      v-for="item in linkOptions.staff"
                      :key="item.staffId"
                      :label="`${item.staffName}（${item.teamName}）`"
                      :value="item.staffId"
                    />
                  </el-select>
                </template>
              </el-table-column>
              <el-table-column label="关联队伍" width="170">
                <template #default="{ row }">
                  <el-select v-model="row.teamId" clearable filterable placeholder="可选" style="width: 100%">
                    <el-option
                      v-for="item in linkOptions.teams"
                      :key="item.teamId"
                      :label="item.teamName"
                      :value="item.teamId"
                    />
                  </el-select>
                </template>
              </el-table-column>
              <el-table-column label="角色" min-width="180">
                <template #default="{ row }">
                  <el-input v-model="row.role" placeholder="如 养护人员" />
                </template>
              </el-table-column>
              <el-table-column label="人数" width="150">
                <template #default="{ row }">
                  <el-input-number v-model="row.count" :min="1" style="width: 100%" />
                </template>
              </el-table-column>
              <el-table-column label="岗位" width="170">
                <template #default="{ row }">
                  <el-select
                    v-model="row.post"
                    filterable
                    clearable
                    allow-create
                    default-first-option
                    placeholder="如 抢险队员"
                    style="width: 100%"
                  >
                    <el-option
                      v-for="item in dictOptions.emg_rescue_post"
                      :key="item.value"
                      :label="item.label"
                      :value="item.value"
                    />
                  </el-select>
                </template>
              </el-table-column>
              <el-table-column label="说明" min-width="240">
                <template #default="{ row }">
                  <el-input v-model="row.note" placeholder="队伍或职责说明" />
                </template>
              </el-table-column>
              <el-table-column label="操作" width="80" align="center">
                <template #default="{ $index }">
                  <el-button link type="danger" @click="removeRow(form.staff, $index)">删除</el-button>
                </template>
              </el-table-column>
            </el-table>
          </el-tab-pane>

          <el-tab-pane label="模板变量" name="variables">
            <div class="table-head">
              <span>模板变量</span>
              <div class="inline-actions">
                <el-button size="small" plain @click="loadScenarioRecommendedParams"
                  >载入场景推荐参数</el-button
                >
                <el-button size="small" :icon="Plus" @click="addVariable">新增变量</el-button>
              </div>
            </div>
            <el-table :data="form.variables" size="small">
              <template #empty>
                <AppEmptyState compact description="暂无模板变量" />
              </template>
              <el-table-column label="名称" min-width="220">
                <template #default="{ row }">
                  <el-input v-model="row.name" placeholder="如 适用路段" />
                </template>
              </el-table-column>
              <el-table-column label="值" min-width="280">
                <template #default="{ row }">
                  <el-input v-model="row.value" placeholder="如 G4 K45—K230" />
                </template>
              </el-table-column>
              <el-table-column label="操作" width="80" align="center">
                <template #default="{ $index }">
                  <el-button link type="danger" @click="removeRow(form.variables, $index)"
                    >删除</el-button
                  >
                </template>
              </el-table-column>
            </el-table>
            <p class="muted">变量用于记录模板中的路段、阈值等占位信息，生成预案时可被实际值替换。</p>
          </el-tab-pane>
        </el-tabs>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button :loading="submitting" @click="submitTemplate(false)">
          {{ editingPublished || canPublish ? '保存为草稿' : '保存' }}
        </el-button>
        <el-button
          v-if="canPublish"
          type="primary"
          :loading="submitting"
          @click="submitTemplate(true)"
        >
          保存并发布
        </el-button>
      </template>
    </el-dialog>

    <!-- 发布 -->
    <el-dialog v-model="publishVisible" title="发布模板" width="460px">
      <el-form label-position="top">
        <el-form-item label="模板">
          <el-input :model-value="publishRow?.templateName" readonly />
        </el-form-item>
        <el-form-item label="生效日期">
          <el-date-picker
            v-model="publishDate"
            type="date"
            value-format="YYYY-MM-DD"
            style="width: 100%"
          />
        </el-form-item>
      </el-form>
      <p class="muted">发布后模板可用于预案编制、批量生成和事件匹配；发布前请至少配置 1 个处置流程节点。</p>
      <template #footer>
        <el-button @click="publishVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitPublish">确认发布</el-button>
      </template>
    </el-dialog>

    <!-- 查看 -->
    <el-drawer v-model="viewVisible" title="模板详情" size="var(--drawer-md)">
      <div v-loading="viewLoading">
        <template v-if="viewRow">
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="模板名称">{{ viewRow.templateName }}</el-descriptions-item>
            <el-descriptions-item label="模板编号">{{ viewRow.templateCode || '—' }}</el-descriptions-item>
            <el-descriptions-item label="类型">{{ viewRow.category }}</el-descriptions-item>
            <el-descriptions-item label="事件类别">{{ viewRow.eventType }}</el-descriptions-item>
            <el-descriptions-item label="适用级别">{{ joinText(viewRow.levels) }}</el-descriptions-item>
            <el-descriptions-item label="影响程度">{{ joinText(viewRow.impacts) }}</el-descriptions-item>
            <el-descriptions-item label="影响范围">{{ viewRow.impactScope || '—' }}</el-descriptions-item>
            <el-descriptions-item label="适用路段">{{ viewRow.roads || '—' }}</el-descriptions-item>
            <el-descriptions-item label="方向">{{ viewRow.direction || '—' }}</el-descriptions-item>
            <el-descriptions-item label="管辖区域">{{ viewRow.region || '—' }}</el-descriptions-item>
            <el-descriptions-item label="环境因素">{{ viewRow.envFactors || '—' }}</el-descriptions-item>
            <el-descriptions-item label="关键字">{{ viewRow.keywords || '—' }}</el-descriptions-item>
            <el-descriptions-item label="版本">{{ viewRow.version || '—' }}</el-descriptions-item>
            <el-descriptions-item label="状态">{{ statusLabel(viewRow.status) }}</el-descriptions-item>
            <el-descriptions-item label="使用授权状态">
              <AppStatusTag
                v-if="viewRow.status === 'PUBLISHED'"
                :status="viewRow.applyStatus || 'NONE'"
                :label="authStatusLabel(viewRow)"
                :type="authStatusTag(viewRow)"
              />
              <span v-else>—</span>
            </el-descriptions-item>
            <el-descriptions-item label="使用次数">{{ viewRow.usageCount ?? 0 }}</el-descriptions-item>
            <el-descriptions-item label="维护人">{{ viewRow.ownerName || '—' }}</el-descriptions-item>
          </el-descriptions>
          <p class="desc-text">{{ viewRow.description || '暂无说明' }}</p>

          <div class="table-head"><span>处置流程节点</span></div>
          <el-table :data="viewRow.nodes || []" size="small">
            <template #empty>
              <AppEmptyState compact description="暂无节点" />
            </template>
            <el-table-column prop="no" label="#" width="50" align="center" />
            <el-table-column prop="name" label="节点" min-width="180" />
            <el-table-column prop="duration" label="时限" width="120" />
            <el-table-column prop="owner" label="责任岗位" width="150" />
            <el-table-column prop="output" label="输出物" width="130" />
            <el-table-column prop="standard" label="标准" min-width="200" show-overflow-tooltip />
          </el-table>

          <div class="table-head"><span>任务规则</span></div>
          <el-table :data="viewRow.tasks || []" size="small">
            <template #empty>
              <AppEmptyState compact description="暂无任务规则" />
            </template>
            <el-table-column prop="no" label="#" width="50" align="center" />
            <el-table-column prop="task" label="任务" min-width="180" />
            <el-table-column prop="owner" label="责任单位" width="150" />
            <el-table-column prop="due" label="时限" width="120" />
            <el-table-column prop="standard" label="标准" min-width="200" show-overflow-tooltip />
          </el-table>

          <div class="table-head"><span>联动物资</span></div>
          <el-table :data="viewRow.resources || []" size="small">
            <template #empty>
              <AppEmptyState compact description="暂无联动物资" />
            </template>
            <el-table-column prop="name" label="物资" min-width="180" />
            <el-table-column prop="qty" label="数量" width="90" align="right" />
            <el-table-column prop="unit" label="单位" width="80" />
            <el-table-column prop="note" label="说明" min-width="200" />
          </el-table>

          <div class="table-head"><span>人员规则</span></div>
          <el-table :data="viewRow.staff || []" size="small">
            <template #empty>
              <AppEmptyState compact description="暂无人员规则" />
            </template>
            <el-table-column prop="role" label="角色" min-width="160" />
            <el-table-column prop="count" label="人数" width="80" align="right" />
            <el-table-column prop="post" label="岗位" width="130" />
            <el-table-column prop="note" label="说明" min-width="200" />
          </el-table>

          <div class="table-head"><span>模板变量</span></div>
          <el-table :data="viewRow.variables || []" size="small">
            <template #empty>
              <AppEmptyState compact description="暂无模板变量" />
            </template>
            <el-table-column prop="name" label="名称" min-width="180" />
            <el-table-column prop="value" label="值" min-width="240" />
          </el-table>
        </template>
        <AppEmptyState v-else description="暂无模板详情" />
      </div>
    </el-drawer>

    <!-- 修改记录 -->
    <el-drawer v-model="logsVisible" title="模板修改记录" size="var(--drawer-md)">
      <div class="drawer-actions">
        <span class="muted">{{ logsRow?.templateName }}</span>
        <el-button v-if="canExport" size="small" :icon="Download" @click="exportLogs"
          >导出记录</el-button
        >
      </div>
      <el-table v-loading="logsLoading" :data="logs" size="small">
        <template #empty>
          <AppEmptyState compact description="暂无修改记录" />
        </template>
        <el-table-column label="动作" width="90">
          <template #default="{ row }">{{ logActionLabel(row.action) }}</template>
        </el-table-column>
        <el-table-column prop="version" label="版本" width="90" />
        <el-table-column prop="operator" label="操作人" width="100" />
        <el-table-column prop="note" label="说明" min-width="180" show-overflow-tooltip />
        <el-table-column label="时间" width="165">
          <template #default="{ row }">{{ formatDateTime(row.createTime) }}</template>
        </el-table-column>
      </el-table>
    </el-drawer>

    <!-- 反馈 -->
    <el-drawer v-model="feedbackVisible" title="模板使用反馈" size="var(--drawer-md)">
      <div class="feedback-form">
        <el-form label-position="top">
          <el-row :gutter="12">
            <el-col :span="10">
              <el-form-item label="评分">
                <el-rate v-model="feedbackForm.score" :max="5" show-score />
              </el-form-item>
            </el-col>
            <el-col :span="14">
              <el-form-item label="反馈日期">
                <el-date-picker
                  v-model="feedbackForm.feedbackDate"
                  type="date"
                  value-format="YYYY-MM-DD"
                  style="width: 100%"
                />
              </el-form-item>
            </el-col>
          </el-row>
          <el-form-item label="反馈内容">
            <el-input
              v-model="feedbackForm.content"
              type="textarea"
              :rows="3"
              maxlength="500"
              show-word-limit
              placeholder="如流程节点是否可执行、物资数量是否满足等"
            />
          </el-form-item>
          <div class="form-actions">
            <el-button v-if="canFeedback" type="primary" :loading="submitting" @click="submitFeedback"
              >提交反馈</el-button
            >
          </div>
        </el-form>
      </div>
      <el-table v-loading="feedbackLoading" :data="feedbacks" size="small">
        <template #empty>
          <AppEmptyState compact description="暂无反馈" />
        </template>
        <el-table-column prop="userName" label="反馈人" width="100" />
        <el-table-column prop="roleName" label="角色" width="110" />
        <el-table-column label="评分" width="90" align="center">
          <template #default="{ row }">{{ row.score ?? '—' }}</template>
        </el-table-column>
        <el-table-column prop="content" label="内容" min-width="200" show-overflow-tooltip />
        <el-table-column prop="feedbackDate" label="日期" width="110" />
      </el-table>
    </el-drawer>

    <!-- 合规校验结果弹窗 -->
    <el-dialog v-model="validateVisible" title="模板合规校验结果" width="540px">
      <div v-loading="validateLoading">
        <template v-if="validateResult">
          <el-alert
            :type="validateResult.passed ? 'success' : 'error'"
            :closable="false"
            show-icon
            :title="
              validateResult.passed
                ? `模板「${validateTarget?.templateName || ''}」已通过全部强制校验`
                : `模板「${validateTarget?.templateName || ''}」尚有未通过项，请补充后再发布`
            "
          />
          <div v-if="validateResult.errors.length > 0" class="val-group">
            <div class="val-title val-title--err">阻断项（必须修正）</div>
            <ul class="val-list">
              <li v-for="(msg, idx) in validateResult.errors" :key="`e-${idx}`">{{ msg }}</li>
            </ul>
          </div>
          <div v-if="validateResult.warnings.length > 0" class="val-group">
            <div class="val-title val-title--warn">提示项（建议完善）</div>
            <ul class="val-list">
              <li v-for="(msg, idx) in validateResult.warnings" :key="`w-${idx}`">{{ msg }}</li>
            </ul>
          </div>
        </template>
      </div>
      <template #footer>
        <el-button type="primary" @click="validateVisible = false">我知道了</el-button>
      </template>
    </el-dialog>

    <!-- 提交模板使用申请弹窗 -->
    <el-dialog v-model="applyDialogVisible" title="申请使用预案模板" width="520px">
      <el-form label-position="top">
        <el-form-item label="申请模板" required>
          <el-input
            v-if="applyTargetTemplate"
            :model-value="applyTargetTemplate.templateName"
            readonly
          />
          <el-select
            v-else
            v-model="applyForm.templateId"
            filterable
            placeholder="请选择本机构已发布模板"
            style="width: 100%"
          >
            <el-option
              v-for="item in publishedLocalTemplates"
              :key="item.templateId"
              :label="`${item.templateName}（${item.templateCode || item.version || ''}）`"
              :value="item.templateId"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="申请单位">
          <el-input
            v-model="applyForm.applicantUnit"
            disabled
            placeholder="自动取当前登录单位"
          />
        </el-form-item>
        <el-form-item label="使用场景">
          <el-input
            v-model="applyForm.usageScene"
            type="textarea"
            :rows="3"
            maxlength="300"
            show-word-limit
            placeholder="选填，可说明本次引用模板编制或修订预案的业务场景"
          />
        </el-form-item>
        <el-form-item label="使用有效期至" required>
          <el-date-picker
            v-model="applyForm.validUntil"
            type="date"
            value-format="YYYY-MM-DD"
            style="width: 100%"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="applyDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="applySubmitting" @click="submitApply">提交申请</el-button>
      </template>
    </el-dialog>

    <!-- 使用申请详情与审批抽屉 -->
    <el-drawer v-model="applyDetailVisible" title="模板使用申请详情" size="var(--drawer-md)">
      <div v-loading="applyDetailLoading">
        <template v-if="applyDetail">
          <el-alert
            v-if="applyDetail.applicantUnitPlain || applyDetail.usageScenePlain"
            type="info"
            :closable="false"
            show-icon
            style="margin-bottom: 12px"
            title="当前展示该条申请的完整信息，请按权限规范查阅。"
          />
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item label="申请单号">{{ applyDetail.applyNo || '—' }}</el-descriptions-item>
            <el-descriptions-item label="当前状态">
              <AppStatusTag
                :status="applyDetail.dynamicStatus || applyDetail.status || ''"
                :label="applyStatusLabel(applyDetail.dynamicStatus || applyDetail.status)"
                :type="applyStatusTag(applyDetail.dynamicStatus || applyDetail.status)"
              />
            </el-descriptions-item>
            <el-descriptions-item label="申请模板" :span="2">
              {{ applyDetail.templateName }}（{{ applyDetail.templateCode || '—' }}）
            </el-descriptions-item>
            <el-descriptions-item label="申请人">{{ applyDetail.applicantName || '—' }}</el-descriptions-item>
            <el-descriptions-item label="有效期至">{{ applyDetail.validUntil || '—' }}</el-descriptions-item>
            <el-descriptions-item label="申请单位" :span="2">
              {{ applyDetail.applicantUnitPlain || applyDetail.applicantUnitMask || '—' }}
            </el-descriptions-item>
            <el-descriptions-item label="使用场景" :span="2">
              {{ applyDetail.usageScenePlain || applyDetail.usageSceneMask || '—' }}
            </el-descriptions-item>
            <el-descriptions-item label="审批人">{{ applyDetail.approver || '—' }}</el-descriptions-item>
            <el-descriptions-item label="审批时间">{{ formatDateTime(applyDetail.approveTime) }}</el-descriptions-item>
            <el-descriptions-item v-if="applyDetail.approveRemark" label="审批意见" :span="2">
              {{ applyDetail.approveRemark }}
            </el-descriptions-item>
          </el-descriptions>

          <div v-if="applyDetail.applyId" class="approval-section">
            <AppApprovalPanel
              biz-type="PLAN_TEMPLATE_APPLY"
              :biz-id="applyDetail.applyId"
              :show-actions="writable"
              @changed="onApplyApprovalChanged"
            />
            <AppApprovalHistory
              ref="applyHistoryRef"
              biz-type="PLAN_TEMPLATE_APPLY"
              :biz-id="applyDetail.applyId"
            />
          </div>
        </template>
        <AppEmptyState v-else description="未找到申请单详情" />
      </div>
    </el-drawer>

    <!-- 调整有效期弹窗 -->
    <el-dialog v-model="validityDialogVisible" title="调整模板使用有效期" width="440px">
      <el-form label-position="top">
        <el-form-item label="申请单号">
          <el-input :model-value="validityTarget?.applyNo" readonly />
        </el-form-item>
        <el-form-item label="新有效期至" required>
          <el-date-picker
            v-model="validityForm.validUntil"
            type="date"
            value-format="YYYY-MM-DD"
            style="width: 100%"
          />
        </el-form-item>
        <el-form-item label="调整说明">
          <el-input v-model="validityForm.remark" maxlength="200" placeholder="选填，将写入模板操作日志" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="validityDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="validitySubmitting" @click="submitValidityUpdate"
          >确认调整</el-button
        >
      </template>
    </el-dialog>

    <!-- 新增 / 编辑校验规则弹窗 -->
    <el-dialog
      v-model="ruleDialogVisible"
      :title="editingRuleCodeLocked ? '编辑校验规则' : '新增机构校验规则'"
      width="520px"
    >
      <el-form label-position="top">
        <el-form-item label="规则编码">
          <el-input
            v-model="ruleForm.ruleCode"
            :disabled="editingRuleCodeLocked"
            maxlength="50"
            placeholder="留空自动生成"
          />
        </el-form-item>
        <el-form-item label="规则名称" required>
          <el-input v-model="ruleForm.ruleName" maxlength="120" placeholder="请输入规则名称" />
        </el-form-item>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="规则类型">
              <el-select v-model="ruleForm.ruleType" style="width: 100%">
                <el-option
                  v-for="item in RULE_TYPE_OPTIONS"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="阈值">
              <el-input-number
                v-model="ruleForm.thresholdVal"
                :min="1"
                :max="99"
                :disabled="isFixedThresholdRule"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
        </el-row>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="告警级别">
              <el-select v-model="ruleForm.severity" style="width: 100%">
                <el-option label="强制校验" value="BLOCK" />
                <el-option label="提示建议" value="WARN" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="启用状态">
              <el-switch
                :model-value="ruleForm.enabled === 1"
                @change="(val: string | number | boolean) => (ruleForm.enabled = val ? 1 : 0)"
              />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="规则说明">
          <el-input v-model="ruleForm.description" type="textarea" :rows="2" maxlength="300" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="ruleDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="ruleSubmitting" @click="submitRule">保存</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.plan-page {
  gap: var(--space-3);
}
.filter-bar {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.table-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 14px 0 8px;
  font-weight: 600;
}
.table-head:first-child {
  margin-top: 0;
}
.muted {
  color: var(--ink-4);
  font-size: 12px;
}
.desc-text {
  margin: 12px 0 4px;
  color: var(--ink-3);
  font-size: 13px;
  line-height: 1.7;
  white-space: pre-wrap;
}
.drawer-actions,
.form-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
}
.feedback-form {
  margin-bottom: 16px;
  padding: 12px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--hover);
}
.form-actions {
  justify-content: flex-end;
  margin-bottom: 0;
}
.gov-stack {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.kpi-strip {
  display: flex;
  min-height: 38px;
  flex-wrap: wrap;
  align-items: center;
  padding: 4px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: #fff;
}
.kpi-card {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  padding: 2px 14px;
}
.kpi-card + .kpi-card {
  border-left: 1px solid var(--line-2);
}
.kpi-label {
  font-size: 12px;
  color: var(--ink-3);
  white-space: nowrap;
}
.kpi-val {
  font-family: var(--num-font);
  font-size: 16px;
  font-weight: 700;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}
.kpi-val--warn {
  color: var(--el-color-warning);
}
.kpi-val--ok {
  color: var(--el-color-success);
}
.kpi-val--sm {
  font-size: 13px;
  font-weight: 600;
}
.top-templates-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.inline-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.val-group {
  margin-top: 12px;
}
.val-title {
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 6px;
}
.val-title--err {
  color: var(--el-color-danger);
}
.val-title--warn {
  color: var(--el-color-warning);
}
.val-list {
  margin: 0;
  padding-left: 18px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--ink-2);
}
.approval-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 16px;
}
.env-collapse {
  margin-top: 4px;
}
</style>
