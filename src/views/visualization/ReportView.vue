<script setup lang="ts">
/* global File, FormData */
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Refresh, Search } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppApprovalPanel from '@/components/common/AppApprovalPanel.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import { formatDateTime } from '@/utils/format'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import {
  archiveReport,
  confirmReport,
  deleteReportDraft,
  downloadAttachment,
  exportReportPdf,
  exportReportWord,
  exportStatReport,
  generateReport,
  getReport,
  getVisualStatOptions,
  pageReports,
  previewStatReport,
  replaceExternalReportFile,
  resyncReport,
  revokeReport,
  submitReport,
  updateReport,
  uploadExternalReport,
} from '@/api/visualization'
import { pageEvalTasks } from '@/api/evaluation'
import { useAuthStore } from '@/stores/auth'
import { printDocument } from '@/utils/printDocument'
import {
  REPORT_STATUS_TONES,
  REPORT_TYPE_LABELS,
  formatDate,
  parseReportContent,
  reportStatusLabel,
  reportTypeLabel,
  saveBlob,
} from '@/utils/visualization'
import type { EvalTask } from '@/types/evaluation'
import type {
  Report,
  ReportContent,
  ReportPageQuery,
  ReportVersion,
  StatReportPreview,
  StatReportRequest,
} from '@/types/visualization'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()

const activeTab = ref<'stat' | 'report'>('stat')
const approvalCollapse = ref<string[]>(['approval'])
const currentYear = new Date().getFullYear()
const readOnly = computed(() => authStore.readOnly)

// ------------------------------------------------------------------ 统计报表
type StatTemplate = 'STAT_MONTH' | 'STAT_YEAR' | 'STAT_REGION' | 'STAT_CUSTOM'

const STAT_TEMPLATES: Array<{ value: StatTemplate; label: string; caliber: string; description: string }> = [
  { value: 'STAT_MONTH', label: '月度应急事件处置统计报表', caliber: '行业标准口径', description: '按事件类别统计当月处置情况' },
  { value: 'STAT_YEAR', label: '年度应急事件统计报表', caliber: '行业标准口径', description: '按月份统计全年事件与损失' },
  { value: 'STAT_REGION', label: '路段事件处置效率分析报表', caliber: '自定义报表', description: '按区域对比处置效率与损失' },
  { value: 'STAT_CUSTOM', label: '自定义统计报表', caliber: '自定义报表', description: '自选维度与指标生成报表' },
]

const METRIC_OPTIONS = [
  { label: '事件数', value: 'eventCount' },
  { label: '较大及以上数量', value: 'majorCount' },
  { label: '平均上报时长', value: 'avgReportMinutes' },
  { label: '平均处置时长', value: 'avgDisposeMinutes' },
  { label: '直接经济损失', value: 'directLoss' },
  { label: '处置成本', value: 'disposalCost' },
  { label: '伤亡人数', value: 'casualtyCount' },
]

const DIMENSION_OPTIONS = [
  { label: '按事件类型', value: 'TYPE' },
  { label: '按时间（月）', value: 'TIME' },
  { label: '按地域', value: 'REGION' },
  { label: '按事件等级', value: 'LEVEL' },
]

const EDIT_SECTIONS: Array<{ key: 'conclusion' | 'problems' | 'suggestions'; label: string }> = [
  { key: 'conclusion', label: '评估结论' },
  { key: 'problems', label: '主要问题' },
  { key: 'suggestions', label: '工作建议' },
]

const template = ref<StatTemplate>('STAT_MONTH')
const statMonth = ref(`${currentYear}-${String(new Date().getMonth() + 1).padStart(2, '0')}`)
const statYear = ref(String(currentYear))
const statRange = ref<[string, string]>([`${currentYear}-01-01`, formatDate(new Date())])
const customDimension = ref('TYPE')
const customMetrics = ref<string[]>(['eventCount', 'majorCount', 'directLoss'])
const customRegion = ref('')
const customCategory = ref('')
const statFormat = ref<'EXCEL' | 'WORD' | 'PDF'>('EXCEL')
const statRegions = ref<string[]>([])
const statCategories = ref<string[]>([])
const preview = ref<StatReportPreview | null>(null)
/** 最近一次成功预览的请求快照：导出、打印与文件名必须与所见结果同源 */
const previewRequest = ref<StatReportRequest | null>(null)
const statLoading = ref(false)
const statExporting = ref(false)

const canExport = computed(
  () => authStore.hasPermission('visual:export') || authStore.hasPermission('visual:report:export'),
)

function statRequest(): StatReportRequest | null {
  if (template.value === 'STAT_MONTH') {
    if (!statMonth.value) {
      ElMessage.warning('请选择统计月份')
      return null
    }
    return { template: template.value, period: statMonth.value }
  }
  if (template.value === 'STAT_YEAR') {
    if (!statYear.value) {
      ElMessage.warning('请选择统计年度')
      return null
    }
    return { template: template.value, period: statYear.value }
  }
  if (!statRange.value || !statRange.value[0] || !statRange.value[1]) {
    ElMessage.warning('请选择统计期间')
    return null
  }
  const request: StatReportRequest = {
    template: template.value,
    from: `${statRange.value[0]} 00:00:00`,
    to: `${statRange.value[1]} 23:59:59`,
  }
  if (template.value === 'STAT_CUSTOM') {
    request.dimension = customDimension.value
    request.metrics = customMetrics.value
    if (customRegion.value) request.region = customRegion.value
    if (customCategory.value) request.category = customCategory.value
  }
  request.format = statFormat.value
  return request
}

async function loadPreview() {
  if (template.value === 'STAT_CUSTOM' && !customMetrics.value.length) {
    ElMessage.warning('统计指标至少选择一项')
    return
  }
  const request = statRequest()
  if (!request) return
  statLoading.value = true
  try {
    preview.value = await previewStatReport(request)
    previewRequest.value = {
      ...request,
      metrics: request.metrics ? [...request.metrics] : undefined,
    }
  } catch {
    preview.value = null
  } finally {
    statLoading.value = false
  }
}

async function exportStat() {
  if (!preview.value || !previewRequest.value) {
    ElMessage.warning('请先查询统计结果再导出')
    return
  }
  statExporting.value = true
  try {
    const req: StatReportRequest = { ...previewRequest.value, format: statFormat.value }
    const blob = await exportStatReport(req)
    const ext = statFormat.value === 'WORD' ? 'docx' : statFormat.value === 'PDF' ? 'pdf' : 'xlsx'
    saveBlob(blob, `${preview.value.title || '统计报表'}-${formatDate(new Date())}.${ext}`)
  } finally {
    statExporting.value = false
  }
}

function printStat() {
  if (!preview.value) return
  const rows = [...preview.value.rows, preview.value.totalRow].map((row) =>
    row.map((cell) => String(cell)),
  )
  printDocument(preview.value.title, [
    { heading: '统计期间', text: preview.value.period },
    { heading: '统计结果', columns: preview.value.headers, rows },
    {
      heading: '编制信息',
      text: `编制单位：${preview.value.orgName}，编制时间：${preview.value.compiledAt}`,
    },
  ])
}

// ------------------------------------------------------------------ 评估报告
const canGenerate = computed(() => authStore.hasPermission('visual:report:generate'))
const canEdit = computed(() => authStore.hasPermission('visual:report:edit'))
const canConfirm = computed(() => authStore.hasPermission('visual:report:confirm'))
const canArchive = computed(() => authStore.hasPermission('visual:report:archive'))
const canUpload = computed(() => authStore.hasPermission('visual:report:upload'))
const canExportReport = computed(() => authStore.hasPermission('visual:report:export'))
const canViewStatReport = computed(
  () => authStore.hasPermission('visual:report:list') || authStore.hasPermission('emg:visual:report:list'),
)
/** 草稿重同步与删除：报告编辑权或评估报告生成权任一即可 */
const canManageDraft = computed(
  () => authStore.hasPermission('visual:report:edit') || authStore.hasPermission('eval:report:generate'),
)
const isUploaded = computed(() => selected.value?.source === 'UPLOADED')
const canResyncDraft = computed(
  () =>
    canManageDraft.value &&
    selected.value?.status === 'DRAFT' &&
    selected.value?.source === 'GENERATED' &&
    (selected.value?.relatedType === 'EVAL_TASK' || selected.value?.relatedType === 'EVAL_REPLAY'),
)

/** 生成弹窗可选报告类型：全部评估报告与能力专项报告 */
const GENERATE_TYPE_OPTIONS = Object.entries(REPORT_TYPE_LABELS)
  .filter(([value]) => value.startsWith('EVAL_'))
  .map(([value, label]) => ({ value, label }))
/** 列表筛选类型：去掉不能存库的 STAT_* 与外部上传 */
const FILTER_TYPE_OPTIONS = Object.entries(REPORT_TYPE_LABELS)
  .filter(([value]) => value.startsWith('EVAL_') || value === 'EXTERNAL')
  .map(([value, label]) => ({ value, label }))

const reportFilter = reactive<ReportPageQuery>({
  keyword: '',
  reportType: '',
  status: '',
  pageNum: 1,
  pageSize: 10,
})
const reports = ref<Report[]>([])
const reportTotal = ref(0)
const draftTotal = ref(0)
const reportLoading = ref(false)
const detailLoading = ref(false)
const detailDrawerVisible = ref(false)
const selected = ref<Report | null>(null)
const approvalPanelRef = ref<InstanceType<typeof AppApprovalPanel>>()

const generateVisible = ref(false)
const generateForm = reactive<{ reportType: string; taskId?: number; title: string; summary: string }>({
  reportType: '',
  taskId: undefined,
  title: '',
  summary: '',
})
const confirmedTasks = ref<EvalTask[]>([])
const taskLoading = ref(false)
const generating = ref(false)
const resyncing = ref(false)
const savingEdit = ref(false)
const confirming = ref(false)
const uploading = ref(false)

const editVisible = ref(false)
const editForm = reactive({
  title: '',
  summary: '',
  conclusion: [] as string[],
  problems: [] as string[],
  suggestions: [] as string[],
  changeNote: '',
  tables: [] as Array<{ title: string; headers: string[]; rows: string[][] }>,
})

const confirmVisible = ref(false)
const confirmNote = ref('')
const confirmArchiveNow = ref(false)
const uploadVisible = ref(false)
const uploadTitle = ref('')
const uploadFile = ref<File | null>(null)
const uploadRef = ref<{ clearFiles: () => void }>()
const uploadReportType = ref('EXTERNAL')
/** 外部报告可归档的类型：全部评估与专项报告 + EXTERNAL */
const UPLOAD_TYPE_OPTIONS = [
  'EVAL_SYSTEM',
  'EVAL_CAPABILITY',
  'EVAL_TEAM',
  'EVAL_RESOURCE',
  'EVAL_EQUIPMENT',
  'EVAL_TECH',
  'EVAL_PLAN',
  'EVAL_EFFECT',
  'EVAL_LOSS',
  'EXTERNAL',
]
const versionVisible = ref(false)
const activeVersion = ref<ReportVersion | null>(null)
const diffVisible = ref(false)
const diffCurrent = ref<ReportVersion | null>(null)
const diffPrev = ref<ReportVersion | null>(null)
const replacingFile = ref(false)

function openVersionDiff(version: ReportVersion, index: number) {
  const list = selected.value?.versions || []
  const prev = list[index + 1] || null
  diffCurrent.value = version
  diffPrev.value = prev
  diffVisible.value = true
}

function diffLines(currText: string, prevText: string) {
  const c = currText.trim()
  const p = prevText.trim()
  if (c === p) return { kind: 'same' as const, label: '未变更', curr: c || '—', prev: p || '—' }
  if (!p && c) return { kind: 'add' as const, label: '新增', curr: c, prev: '（无）' }
  if (p && !c) return { kind: 'del' as const, label: '删除', curr: '（已清空）', prev: p }
  return { kind: 'mod' as const, label: '变更', curr: c, prev: p }
}

const versionDiffRows = computed(() => {
  if (!diffCurrent.value) return []
  const cContent = parseReportContent(diffCurrent.value.contentJson || null)
  const pContent = parseReportContent(diffPrev.value?.contentJson || null)
  const fields = [
    { name: '报告标题', curr: diffCurrent.value.title || '', prev: diffPrev.value?.title || '' },
    { name: '报告摘要', curr: diffCurrent.value.summary || '', prev: diffPrev.value?.summary || '' },
    { name: '评估结论', curr: cContent.conclusion.join('\n'), prev: pContent.conclusion.join('\n') },
    { name: '主要问题', curr: cContent.problems.join('\n'), prev: pContent.problems.join('\n') },
    { name: '工作建议', curr: cContent.suggestions.join('\n'), prev: pContent.suggestions.join('\n') },
  ]
  return fields.map((f) => ({ name: f.name, ...diffLines(f.curr, f.prev) }))
})

async function handleReplaceFile(options: { file: File }) {
  if (!selected.value?.reportId) return
  replacingFile.value = true
  try {
    await replaceExternalReportFile(selected.value.reportId, options.file)
    ElMessage.success('原件已替换')
    selected.value = await getReport(selected.value.reportId)
  } catch {
    /* request 层提示 */
  } finally {
    replacingFile.value = false
  }
}

const parsedSelected = computed(() => parseReportContent(selected.value?.contentJson || null))
const selectedStatus = computed(() => selected.value?.status || '')
const dataStatuses = computed(() => {
  if (!selected.value?.dataStatusJson) return []
  try {
    return JSON.parse(selected.value.dataStatusJson) as Array<{ label: string; status: string }>
  } catch {
    return []
  }
})

onMounted(async () => {
  const rawTab = route.query.tab
  const tabValue = String(Array.isArray(rawTab) ? rawTab[0] : rawTab || '')
  if (!canViewStatReport.value) {
    activeTab.value = 'report'
  } else if (tabValue === 'report' || tabValue === 'stat') {
    activeTab.value = tabValue
  }
  await openFromQuery()
  await loadReports()
  if (canViewStatReport.value) {
    void loadPreview()
    void getVisualStatOptions()
      .then((opts) => {
        statRegions.value = opts.regions || []
        statCategories.value = opts.categories || []
      })
      .catch(() => {})
  }
})

/** 从其它页面带 ?reportId= 跳转：切到报告页签并打开详情抽屉 */
async function openFromQuery() {
  const raw = route.query.reportId
  const reportId = Number(Array.isArray(raw) ? raw[0] : raw)
  if (!raw || Number.isNaN(reportId) || reportId <= 0) return
  activeTab.value = 'report'
  detailDrawerVisible.value = true
  detailLoading.value = true
  try {
    selected.value = await getReport(reportId)
  } catch {
    selected.value = null
  } finally {
    detailLoading.value = false
  }
}

watch(
  () => route.query.reportId,
  () => {
    void openFromQuery()
  },
)

// 切换机构/含下级后重置并重拉，避免残留上一机构的数据
watch(
  () => authStore.scopeVersion,
  () => {
    detailDrawerVisible.value = false
    selected.value = null
    preview.value = null
    previewRequest.value = null
    reportFilter.pageNum = 1
    void loadPreview()
    void loadReports()
  },
)

watch(template, () => {
  void loadPreview()
})

async function loadReports() {
  reportLoading.value = true
  try {
    const [page, draftPage] = await Promise.all([
      pageReports({ ...reportFilter }),
      pageReports({ status: 'DRAFT', pageNum: 1, pageSize: 1 }),
    ])
    reports.value = page.records
    reportTotal.value = page.total
    draftTotal.value = draftPage.total
  } catch {
    reports.value = []
    reportTotal.value = 0
  } finally {
    reportLoading.value = false
  }
}

function searchReports() {
  reportFilter.pageNum = 1
  void loadReports()
}

function resetReportFilter() {
  reportFilter.keyword = ''
  reportFilter.reportType = ''
  reportFilter.status = ''
  reportFilter.pageNum = 1
  void loadReports()
}

async function selectReport(row: Report) {
  detailLoading.value = true
  try {
    selected.value = await getReport(row.reportId)
  } catch {
    selected.value = null
  } finally {
    detailLoading.value = false
  }
}

async function openReportDetail(row: Report) {
  detailDrawerVisible.value = true
  await selectReport(row)
}

/** 报告类型 → 评估任务类型 */
const TYPE_TO_EVAL: Record<string, string> = {
  EVAL_SYSTEM: 'SYSTEM',
  EVAL_CAPABILITY: 'CAPABILITY',
  EVAL_TEAM: 'CAPABILITY',
  EVAL_RESOURCE: 'CAPABILITY',
  EVAL_EQUIPMENT: 'CAPABILITY',
  EVAL_TECH: 'CAPABILITY',
  EVAL_PLAN: 'PLAN',
  EVAL_EFFECT: 'EFFECT',
  EVAL_LOSS: 'LOSS',
}

async function openGenerate() {
  generateForm.reportType = ''
  generateForm.taskId = undefined
  generateForm.title = ''
  generateForm.summary = ''
  generateVisible.value = true
  await loadGenerateTasks()
}

/** 评估任务是否已生成对应类型报告：事件流程再现报告单独按 replayReportId 判断 */
function isGenerateTaskReported(task: EvalTask): boolean {
  if (generateForm.reportType === 'EVAL_REPLAY') {
    return task.replayReportId != null && Number(task.replayReportId) > 0
  }
  return Boolean(task.reportId)
}

function generateTaskLabel(task: EvalTask): string {
  const suffix = isGenerateTaskReported(task) ? '（已生成报告）' : ''
  return `${task.taskNo} · ${task.title}${suffix}`
}

/** 按所选报告类型拉取可选任务：再现报告要已完成的再现，其它按评估类型取已确认/已出报告 */
async function loadGenerateTasks() {
  taskLoading.value = true
  try {
    if (generateForm.reportType === 'EVAL_REPLAY') {
      const page = await pageEvalTasks({ page: 1, pageSize: 200 })
      confirmedTasks.value = page.records.filter(
        (task) => task.status !== 'CANCELLED' && task.replayStatus === 'REPLAYED',
      )
      return
    }
    const request: { page: number; pageSize: number; evalType?: string; status?: string } = {
      page: 1,
      pageSize: 200,
    }
    const evalType = TYPE_TO_EVAL[generateForm.reportType]
    if (evalType) {
      request.evalType = evalType
    }
    const page = await pageEvalTasks(request)
    confirmedTasks.value = page.records.filter(
      (task) =>
        ['CONFIRMED', 'REPORTED'].includes(task.status) &&
        (task as EvalTask & { isHistory?: number }).isHistory !== 1,
    )
  } catch {
    confirmedTasks.value = []
  } finally {
    taskLoading.value = false
  }
}

watch(
  () => generateForm.reportType,
  (value, oldValue) => {
    if (!generateVisible.value || value === oldValue) return
    // 切换类型后清空已选任务，避免类型与任务不匹配
    generateForm.taskId = undefined
    void loadGenerateTasks()
  },
)

async function submitGenerate() {
  if (!generateForm.taskId) {
    ElMessage.warning('请选择关联的评估任务')
    return
  }
  if (generating.value) return
  generating.value = true
  try {
    const id = await generateReport({
      reportType: generateForm.reportType || undefined,
      taskId: generateForm.taskId,
      title: generateForm.title || undefined,
      summary: generateForm.summary || undefined,
    })
    ElMessage.success('报告草稿已生成')
    generateVisible.value = false
    await loadReports()
    const created = reports.value.find((item) => item.reportId === id)
    detailDrawerVisible.value = true
    if (created) {
      await selectReport(created)
    } else {
      selected.value = await getReport(id)
    }
  } catch {
    // 错误提示由请求层处理
  } finally {
    generating.value = false
  }
}

/** 按最新评估结果/再现节点重同步草稿 */
async function resyncDraft() {
  if (!selected.value || resyncing.value) return
  try {
    await ElMessageBox.confirm('按最新数据重写草稿正文并生成新版本，确定重同步吗？', '重同步草稿', {
      type: 'warning',
    })
  } catch {
    return
  }
  resyncing.value = true
  try {
    await resyncReport(selected.value.reportId)
    ElMessage.success('草稿已按最新数据刷新')
    await selectReport(selected.value)
    await loadReports()
  } catch {
    // 错误提示由请求层处理
  } finally {
    resyncing.value = false
  }
}

/** 删除草稿报告（后端级联清理报告附件与关联绑定） */
async function removeDraft() {
  if (!selected.value) return
  try {
    await ElMessageBox.confirm('删除后草稿与附件一并清除，且不可恢复，确定删除吗？', '删除草稿', {
      type: 'warning',
      confirmButtonText: '删除',
    })
  } catch {
    return
  }
  try {
    await deleteReportDraft(selected.value.reportId)
    ElMessage.success('草稿已删除')
    detailDrawerVisible.value = false
    selected.value = null
    await loadReports()
  } catch {
    // 错误提示由请求层处理
  }
}

function openEdit() {
  if (!selected.value) return
  const content = parsedSelected.value
  editForm.title = selected.value.title
  editForm.summary = selected.value.summary || ''
  editForm.conclusion = [...content.conclusion]
  editForm.problems = [...content.problems]
  editForm.suggestions = [...content.suggestions]
  editForm.tables = content.tables.map((table) => ({ ...table }))
  editForm.changeNote = ''
  editVisible.value = true
}

function addItem(list: string[]) {
  list.push('')
}

function removeItem(list: string[], index: number) {
  list.splice(index, 1)
}

function moveItem(list: string[], index: number, offset: number) {
  const target = index + offset
  if (target < 0 || target >= list.length) return
  const [item] = list.splice(index, 1)
  list.splice(target, 0, item)
}

async function saveEdit() {
  if (!selected.value || savingEdit.value) return
  if (!editForm.title.trim()) {
    ElMessage.warning('报告标题不能为空')
    return
  }
  const content: ReportContent = {
    conclusion: editForm.conclusion.filter((item) => item.trim()),
    problems: editForm.problems.filter((item) => item.trim()),
    suggestions: editForm.suggestions.filter((item) => item.trim()),
    tables: editForm.tables,
  }
  savingEdit.value = true
  try {
    await updateReport(selected.value.reportId, {
      title: editForm.title,
      summary: editForm.summary,
      content,
      changeNote: editForm.changeNote || '编辑报告',
    })
    ElMessage.success('报告已保存，并生成新版本')
    editVisible.value = false
    await selectReport(selected.value)
    await loadReports()
  } catch {
    // 错误提示由请求层处理
  } finally {
    savingEdit.value = false
  }
}

async function submitForApproval() {
  if (!selected.value) return
  try {
    await ElMessageBox.confirm('提交后报告将进入统一审批流程，确定提交审批吗？', '提交审批', {
      type: 'info',
    })
    const target = selected.value
    await submitReport(target.reportId)
    await selectReport(target)
    await approvalPanelRef.value?.refresh()
    await loadReports()
    ElMessage.success(selected.value?.status === 'CONFIRMED' ? '已免审通过并确认' : '已提交审批')
  } catch {
    // 取消或请求错误
  }
}

async function onApprovalChanged() {
  await loadReports()
  if (selected.value) {
    await selectReport(selected.value)
  }
}

function openConfirm() {
  confirmNote.value = ''
  confirmArchiveNow.value = false
  confirmVisible.value = true
}

async function submitConfirm() {
  if (!selected.value || confirming.value) return
  const archiveNow = confirmArchiveNow.value && canArchive.value
  const target = selected.value
  confirming.value = true
  try {
    await confirmReport(target.reportId, confirmNote.value.trim() || '同意', archiveNow)
    confirmVisible.value = false
    await selectReport(target)
    await approvalPanelRef.value?.refresh()
    await loadReports()
    const nextStatus = selected.value?.status
    if (nextStatus === 'PENDING') {
      ElMessage.success('当前节点已通过，已流转至下一审批节点')
    } else if (nextStatus === 'ARCHIVED') {
      ElMessage.success('报告已确认并归档')
    } else {
      ElMessage.success('报告已确认')
    }
  } catch {
    // 错误提示由请求层处理
  } finally {
    confirming.value = false
  }
}

async function revoke() {
  if (!selected.value) return
  const isPending = selected.value.status === 'PENDING'
  try {
    await ElMessageBox.confirm(
      isPending
        ? '撤回后审批流程将中止，报告回到草稿状态，确定撤回吗？'
        : '撤回后报告回到草稿状态，需要重新确认，确定撤回吗？',
      isPending ? '撤回审批' : '撤回确认',
      { type: 'warning' },
    )
    const target = selected.value
    await revokeReport(target.reportId)
    ElMessage.success(isPending ? '已撤回审批' : '已撤回确认')
    await selectReport(target)
    await approvalPanelRef.value?.refresh()
    await loadReports()
  } catch {
    // 取消或失败
  }
}

async function archive() {
  if (!selected.value) return
  try {
    await ElMessageBox.confirm('归档后报告不能修改，确定归档吗？', '归档报告', { type: 'warning' })
    await archiveReport(selected.value.reportId)
    ElMessage.success('报告已归档')
    await selectReport(selected.value)
    await loadReports()
  } catch {
    // 取消或失败
  }
}

function openUpload() {
  uploadTitle.value = ''
  uploadFile.value = null
  uploadReportType.value = 'EXTERNAL'
  uploadVisible.value = true
  void nextTick(() => uploadRef.value?.clearFiles())
}

function onUploadChange(file: { raw?: File }) {
  uploadFile.value = file.raw || null
}

function onUploadExceed(files: File[]) {
  const next = files[0]
  if (!next) return
  uploadRef.value?.clearFiles()
  uploadFile.value = next
}

function resetUploadDialog() {
  uploadRef.value?.clearFiles()
  uploadFile.value = null
}

async function submitUpload() {
  if (!uploadTitle.value.trim()) {
    ElMessage.warning('请填写报告标题')
    return
  }
  if (!uploadFile.value) {
    ElMessage.warning('请选择报告文件')
    return
  }
  if (uploading.value) return
  const form = new FormData()
  form.append('title', uploadTitle.value)
  form.append('reportType', uploadReportType.value || 'EXTERNAL')
  form.append('file', uploadFile.value)
  uploading.value = true
  try {
    const id = await uploadExternalReport(form)
    ElMessage.success('外部报告已上传')
    uploadVisible.value = false
    await loadReports()
    detailDrawerVisible.value = true
    selected.value = await getReport(id)
  } catch {
    // 错误提示由请求层处理
  } finally {
    uploading.value = false
  }
}

async function exportWord() {
  if (!selected.value) return
  try {
    const blob = await exportReportWord(selected.value.reportId)
    saveBlob(blob, `${selected.value.reportNo}.docx`)
  } catch {
    // 错误提示由请求层处理
  }
}

async function exportPdf() {
  if (!selected.value) return
  try {
    const blob = await exportReportPdf(selected.value.reportId)
    saveBlob(blob, `${selected.value.reportNo}.pdf`)
  } catch {
    // 错误提示由请求层处理
  }
}

function printReport() {
  if (!selected.value) return
  void router.push(`/visualization/reports/print/${selected.value.reportId}`)
}

async function downloadFile(attachmentId: number, fileName: string) {
  try {
    const blob = await downloadAttachment(attachmentId)
    saveBlob(blob, fileName)
  } catch {
    // 错误提示由请求层处理
  }
}

function openVersion(version: ReportVersion) {
  activeVersion.value = version
  versionVisible.value = true
}

/** 外部上传报告只提供原件下载，不提供 Word 导出 */
function downloadOrigin() {
  const report = selected.value
  if (!report) return
  const attachment = report.attachments?.find((item) => item.attachmentId === report.fileAttachmentId)
    || report.attachments?.[0]
  if (!attachment) {
    ElMessage.warning('该报告没有可下载的原件')
    return
  }
  void downloadFile(attachment.attachmentId, attachment.fileName)
}

const activeVersionContent = computed(() => parseReportContent(activeVersion.value?.contentJson || null))

function changePage(value: number) {
  reportFilter.pageNum = value
  void loadReports()
}

function changePageSize(value: number) {
  reportFilter.pageSize = value
  reportFilter.pageNum = 1
  void loadReports()
}
</script>

<template>
  <section class="report-page app-page--scroll">
    <AppPageHeader :title="canViewStatReport ? '报表与报告' : '评估报告'">
      <template v-if="canViewStatReport" #tabs>
        <el-radio-group v-model="activeTab" aria-label="报表视图">
          <el-radio-button value="stat">统计报表</el-radio-button>
          <el-radio-button value="report">评估报告</el-radio-button>
        </el-radio-group>
      </template>
      <template #actions>
        <template v-if="activeTab === 'stat'">
          <el-button :loading="statExporting" :disabled="!canExport || !preview" @click="exportStat">导出 Excel</el-button>
          <el-button :disabled="!preview" @click="printStat">打印</el-button>
        </template>
        <template v-else>
          <el-button v-if="canUpload && !readOnly" @click="openUpload">上传报告</el-button>
          <el-button v-if="canGenerate && !readOnly" type="primary" @click="openGenerate">生成评估报告</el-button>
        </template>
      </template>
    </AppPageHeader>

    <ReadOnlyAlert v-if="readOnly" />

    <div class="page-card">
      <div v-show="activeTab === 'stat'" class="report-pane">
          <div class="stat-layout">
            <div class="template-column">
              <button
                v-for="item in STAT_TEMPLATES"
                :key="item.value"
                class="template-card"
                :class="{ 'is-active': template === item.value }"
                type="button"
                @click="template = item.value"
              >
                <span class="template-card__name">{{ item.label }}</span>
                <span class="template-card__caliber">{{ item.caliber }}</span>
                <span class="template-card__desc">{{ item.description }}</span>
              </button>
            </div>

            <div class="preview-column">
              <AppFilterBar actions-end>
                <el-date-picker
                  v-if="template === 'STAT_MONTH'"
                  v-model="statMonth"
                  type="month"
                  value-format="YYYY-MM"
                  placeholder="统计月份"
                  :clearable="false"
                  style="width: 150px"
                />
                <el-select v-if="template === 'STAT_YEAR'" v-model="statYear">
                  <el-option v-for="year in [currentYear, currentYear - 1, currentYear - 2]" :key="year" :label="`${year} 年`" :value="String(year)" />
                </el-select>
                <el-date-picker
                  v-if="template === 'STAT_REGION' || template === 'STAT_CUSTOM'"
                  v-model="statRange"
                  type="daterange"
                  value-format="YYYY-MM-DD"
                  start-placeholder="开始日期"
                  end-placeholder="结束日期"
                  :clearable="false"
                  style="width: 250px"
                />
                <el-select v-if="template === 'STAT_CUSTOM'" v-model="customDimension">
                  <el-option v-for="item in DIMENSION_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
                </el-select>
                <el-select
                  v-if="template === 'STAT_CUSTOM' && statRegions.length"
                  v-model="customRegion"
                  clearable
                  placeholder="全部区域"
                  style="width: 140px"
                >
                  <el-option v-for="item in statRegions" :key="item" :label="item" :value="item" />
                </el-select>
                <el-select
                  v-if="template === 'STAT_CUSTOM' && statCategories.length"
                  v-model="customCategory"
                  clearable
                  placeholder="全部事件类别"
                  style="width: 150px"
                >
                  <el-option v-for="item in statCategories" :key="item" :label="item" :value="item" />
                </el-select>
                <el-select v-model="statFormat" style="width: 112px" aria-label="导出格式">
                  <el-option label="Excel" value="EXCEL" />
                  <el-option label="Word" value="WORD" />
                  <el-option label="PDF" value="PDF" />
                </el-select>
                <template #actions>
                  <el-button type="primary" :icon="Search" :loading="statLoading" @click="loadPreview">查询</el-button>
                  <el-button :icon="Refresh" circle title="刷新" aria-label="刷新" :loading="statLoading" @click="loadPreview" />
                </template>
              </AppFilterBar>

              <div v-if="template === 'STAT_CUSTOM'" class="metric-picker">
                <span class="metric-picker__label">统计指标：</span>
                <el-checkbox-group v-model="customMetrics">
                  <el-checkbox v-for="item in METRIC_OPTIONS" :key="item.value" :value="item.value">
                    {{ item.label }}
                  </el-checkbox>
                </el-checkbox-group>
              </div>

              <div v-loading="statLoading" class="preview-panel">
                <template v-if="preview">
                  <h2 class="preview-title">{{ preview.title }}</h2>
                  <p class="preview-period">统计期间：{{ preview.period }}</p>
                  <table class="preview-table">
                    <thead>
                      <tr>
                        <th v-for="header in preview.headers" :key="header">{{ header }}</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-for="(row, index) in preview.rows" :key="index">
                        <td v-for="(cell, cellIndex) in row" :key="cellIndex">{{ cell }}</td>
                      </tr>
                      <tr class="is-total">
                        <td v-for="(cell, cellIndex) in preview.totalRow" :key="cellIndex">{{ cell }}</td>
                      </tr>
                    </tbody>
                  </table>
                  <div class="preview-footer">
                    <span>编制单位：{{ preview.orgName }}</span>
                    <span>编制时间：{{ formatDateTime(preview.compiledAt) }}</span>
                  </div>
                </template>
                <AppEmptyState v-else description="请选择报表模板并查询" />
              </div>
            </div>
          </div>
      </div>

        <div v-show="activeTab === 'report'" class="report-pane">
          <div class="page-card page-card--inner">
            <AppFilterBar actions-end>
              <el-input
                v-model="reportFilter.keyword"
                class="app-filter-keyword"
                placeholder="报告标题 / 编号 / 摘要 / 正文关键词"
                clearable
                @keyup.enter="searchReports"
              />
              <el-select v-model="reportFilter.reportType" placeholder="报告类型" clearable>
                <el-option
                  v-for="item in FILTER_TYPE_OPTIONS"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select>
              <el-select v-model="reportFilter.status" placeholder="状态" clearable @change="searchReports">
                <el-option label="草稿" value="DRAFT" />
                <el-option label="待审批" value="PENDING" />
                <el-option label="已确认" value="CONFIRMED" />
                <el-option label="已归档" value="ARCHIVED" />
              </el-select>
              <template #actions>
                <el-button type="primary" :icon="Search" :loading="reportLoading" @click="searchReports">查询</el-button>
                <el-button @click="resetReportFilter">重置</el-button>
                <el-button :icon="Refresh" circle title="刷新" aria-label="刷新" :loading="reportLoading" @click="loadReports" />
              </template>
            </AppFilterBar>
          </div>

          <div class="page-card">
            <div class="section-head">
              <span>报告列表</span>
              <span class="muted">草稿 {{ draftTotal }} 份</span>
            </div>
            <el-table
              v-loading="reportLoading"
              :data="reports"
              style="width: 100%; cursor: pointer"
              @row-click="openReportDetail"
            >
              <template #empty>
                <AppEmptyState compact description="暂无评估报告" />
              </template>
              <el-table-column prop="reportNo" label="报告编号" width="160" show-overflow-tooltip />
              <el-table-column prop="title" label="报告标题" min-width="240" show-overflow-tooltip />
              <el-table-column label="报告类型" width="130" show-overflow-tooltip>
                <template #default="{ row }">{{ reportTypeLabel(row.reportType) }}</template>
              </el-table-column>
              <el-table-column prop="orgName" label="所属机构" width="140" show-overflow-tooltip>
                <template #default="{ row }">{{ row.orgName || '—' }}</template>
              </el-table-column>
              <el-table-column label="状态" width="96" align="center">
                <template #default="{ row }">
                  <AppStatusTag :status="reportStatusLabel(row.status)" :type="REPORT_STATUS_TONES[row.status]" />
                </template>
              </el-table-column>
              <el-table-column label="更新时间" width="164">
                <template #default="{ row }">{{ formatDateTime(row.updateTime || row.createTime) }}</template>
              </el-table-column>
              <el-table-column label="操作" width="100" fixed="right" align="center">
                <template #default="{ row }">
                  <el-button link type="primary" @click.stop="openReportDetail(row)">查看详情</el-button>
                </template>
              </el-table-column>
            </el-table>
            <AppPagination
              :page="reportFilter.pageNum || 1"
              :page-size="reportFilter.pageSize || 20"
              :total="reportTotal"
              @update:page="changePage"
              @update:page-size="changePageSize"
            />
          </div>

          <el-drawer
            v-model="detailDrawerVisible"
            size="var(--drawer-lg)"
            destroy-on-close
            :title="selected ? selected.title : '报告详情'"
          >
            <div v-loading="detailLoading" class="detail-card">
              <template v-if="selected">
                <div class="detail-head">
                  <div>
                    <p class="muted" style="margin: 0">
                      {{ selected.reportNo }} · {{ reportTypeLabel(selected.reportType) }} ·
                      {{ selected.orgName || '' }} · v{{ selected.versionNo }}
                    </p>
                  </div>
                  <AppStatusTag :status="reportStatusLabel(selected.status)" :type="REPORT_STATUS_TONES[selected.status]" />
                </div>

                <div class="detail-actions">
                  <template v-if="selectedStatus === 'DRAFT'">
                    <el-button v-if="canEdit && !readOnly && !isUploaded" size="small" @click="openEdit">编辑</el-button>
                    <el-upload
                      v-if="(canEdit || canUpload) && !readOnly && isUploaded"
                      :show-file-list="false"
                      :http-request="handleReplaceFile"
                      :disabled="replacingFile"
                      style="display: inline-block"
                    >
                      <el-button size="small" :loading="replacingFile">替换原件</el-button>
                    </el-upload>
                    <el-button v-if="(canEdit || canConfirm) && !readOnly" size="small" type="primary" @click="submitForApproval">提交审批</el-button>
                    <el-dropdown
                      v-if="!readOnly && (canConfirm || canResyncDraft || canManageDraft)"
                      trigger="click"
                      @command="(cmd: string) => cmd === 'confirm' ? openConfirm() : cmd === 'resync' ? resyncDraft() : removeDraft()"
                    >
                      <el-button size="small">更多操作</el-button>
                      <template #dropdown>
                        <el-dropdown-menu>
                          <el-dropdown-item v-if="canConfirm" command="confirm">直接审核确认</el-dropdown-item>
                          <el-dropdown-item v-if="canResyncDraft" command="resync" :disabled="resyncing">刷新评估数据</el-dropdown-item>
                          <el-dropdown-item v-if="canManageDraft" command="delete" divided>删除草稿</el-dropdown-item>
                        </el-dropdown-menu>
                      </template>
                    </el-dropdown>
                  </template>
                  <template v-else-if="selectedStatus === 'PENDING'">
                    <el-button v-if="(canEdit || canConfirm) && !readOnly" size="small" @click="revoke">撤回审批</el-button>
                  </template>
                  <template v-else-if="selectedStatus === 'CONFIRMED'">
                    <el-button v-if="canConfirm && !readOnly" size="small" @click="revoke">撤回确认</el-button>
                    <el-button v-if="canArchive && !readOnly" size="small" type="primary" @click="archive">归档</el-button>
                  </template>
                  <el-button v-if="isUploaded" size="small" type="primary" @click="downloadOrigin">下载原件</el-button>
                  <template v-else>
                    <el-button v-if="canExportReport" size="small" @click="exportWord">导出 Word</el-button>
                    <el-button v-if="canExportReport" size="small" type="primary" @click="exportPdf"
                      >导出 PDF</el-button
                    >
                    <el-button v-if="canExportReport" size="small" @click="printReport">打印</el-button>
                  </template>
                </div>

                <div class="detail-section">
                  <h3>报告摘要</h3>
                  <p class="detail-text">{{ selected.summary || '暂无摘要' }}</p>
                </div>
                <div class="detail-section">
                  <h3>评估结论</h3>
                  <ol v-if="parsedSelected.conclusion.length" class="detail-list">
                    <li v-for="(item, index) in parsedSelected.conclusion" :key="index">{{ item }}</li>
                  </ol>
                  <p v-else class="muted">暂无结论</p>
                </div>
                <div class="detail-section">
                  <h3>主要问题</h3>
                  <ol v-if="parsedSelected.problems.length" class="detail-list">
                    <li v-for="(item, index) in parsedSelected.problems" :key="index">{{ item }}</li>
                  </ol>
                  <p v-else class="muted">暂无问题</p>
                </div>
                <div class="detail-section">
                  <h3>工作建议</h3>
                  <ol v-if="parsedSelected.suggestions.length" class="detail-list">
                    <li v-for="(item, index) in parsedSelected.suggestions" :key="index">{{ item }}</li>
                  </ol>
                  <p v-else class="muted">暂无建议</p>
                </div>

                <div v-if="dataStatuses.length" class="detail-section">
                  <h3>数据确认状态</h3>
                  <div class="status-tags">
                    <el-tag v-for="item in dataStatuses" :key="item.label" size="small" type="info">
                      {{ item.label }}：{{ item.status }}
                    </el-tag>
                  </div>
                </div>

                <div v-if="parsedSelected.tables.length" class="detail-section">
                  <h3>报告表格</h3>
                  <div v-for="(table, tableIndex) in parsedSelected.tables" :key="tableIndex" class="detail-table">
                    <div class="detail-table__title">{{ table.title }}</div>
                    <table class="preview-table">
                      <thead>
                        <tr>
                          <th v-for="header in table.headers" :key="header">{{ header }}</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr v-for="(row, rowIndex) in table.rows" :key="rowIndex">
                          <td v-for="(cell, cellIndex) in row" :key="cellIndex">{{ cell }}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                <div class="detail-section">
                  <h3>关联对象</h3>
                  <p class="detail-text">
                    {{ selected.relatedLabel || selected.relatedType || '无' }}
                    <span v-if="selected.period"> · 期间 {{ selected.period }}</span>
                  </p>
                  <p v-if="selected.confirmedAt || selected.archivedAt" class="muted">
                    <span v-if="selected.confirmedAt">确认时间 {{ formatDateTime(selected.confirmedAt) }}</span>
                    <span v-if="selected.archivedAt"> · 归档时间 {{ formatDateTime(selected.archivedAt) }}</span>
                  </p>
                </div>

                <div class="detail-section">
                  <h3>报告文件</h3>
                  <div v-if="selected.attachments?.length">
                    <el-button
                      v-for="file in selected.attachments"
                      :key="file.attachmentId"
                      link
                      type="primary"
                      @click="downloadFile(file.attachmentId, file.fileName)"
                    >
                      {{ file.fileName }}
                    </el-button>
                  </div>
                  <p v-else class="muted">
                    {{
                      isUploaded
                        ? '暂未上传原件附件'
                        : '系统生成的报告不附带原件，可直接导出 Word / PDF 或打印'
                    }}
                  </p>
                </div>

                <div class="detail-section">
                  <h3>变更记录</h3>
                  <el-timeline v-if="selected.versions?.length">
                    <el-timeline-item
                      v-for="(version, index) in selected.versions"
                      :key="version.versionId"
                      :timestamp="`v${version.versionNo} · ${version.editorName || ''} · ${version.editedAt || ''}`"
                    >
                      <el-button link type="primary" @click="openVersion(version)">查看版本内容</el-button>
                      <el-button
                        v-if="index < selected.versions.length - 1"
                        link
                        type="primary"
                        @click="openVersionDiff(version, index)"
                      >
                        与上一版对比
                      </el-button>
                      <span class="muted version-note">{{ version.changeNote || '' }}</span>
                    </el-timeline-item>
                  </el-timeline>
                  <p v-else class="muted">暂无变更记录</p>
                </div>

                <div v-if="selected.confirmNote" class="detail-section">
                  <h3>确认意见</h3>
                  <p class="detail-text">{{ selected.confirmNote }}</p>
                </div>

                <el-collapse v-model="approvalCollapse" class="approval-collapse">
                  <el-collapse-item title="审批进度与记录" name="approval">
                    <AppApprovalPanel
                      ref="approvalPanelRef"
                      biz-type="EVAL_REPORT"
                      :biz-id="selected.reportId"
                      :show-actions="!readOnly"
                      @changed="onApprovalChanged"
                    />
                  </el-collapse-item>
                </el-collapse>
              </template>
              <AppEmptyState v-else-if="!detailLoading" description="暂无报告详情" />
            </div>
          </el-drawer>
        </div>
      </div>

    <el-dialog v-model="generateVisible" title="生成评估报告" width="560px">
      <el-form label-position="top">
        <el-form-item label="报告类型">
          <el-select v-model="generateForm.reportType" placeholder="留空按评估任务类型自动确定" clearable style="width: 100%">
            <el-option
              v-for="item in GENERATE_TYPE_OPTIONS"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="关联评估任务" required>
          <el-select v-model="generateForm.taskId" :loading="taskLoading" filterable style="width: 100%">
            <el-option
              v-for="task in confirmedTasks"
              :key="task.taskId"
              :label="generateTaskLabel(task)"
              :value="task.taskId"
              :disabled="isGenerateTaskReported(task)"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="标题（可空，留空使用系统默认标题）">
          <el-input v-model="generateForm.title" maxlength="200" />
        </el-form-item>
        <el-form-item label="摘要（可空）">
          <el-input v-model="generateForm.summary" type="textarea" :rows="3" maxlength="500" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="generateVisible = false">取消</el-button>
        <el-button type="primary" :loading="generating" @click="submitGenerate">生成草稿</el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="editVisible" title="编辑报告" size="var(--drawer-lg)" destroy-on-close>
      <div class="edit-layout">
        <div class="edit-side">
          <div class="edit-side__title">章节目录</div>
          <ul class="edit-directory">
            <li>报告摘要</li>
            <li>评估结论</li>
            <li>主要问题</li>
            <li>工作建议</li>
            <li v-for="table in editForm.tables" :key="table.title">{{ table.title }}（只读）</li>
          </ul>
          <div v-if="dataStatuses.length" class="edit-side__status">
            <div class="edit-side__title">引用数据确认状态</div>
            <el-tag v-for="item in dataStatuses" :key="item.label" size="small" type="info" class="status-tag">
              {{ item.label }}：{{ item.status }}
            </el-tag>
          </div>
        </div>
        <div class="edit-main">
          <el-form label-position="top">
            <el-form-item label="报告标题" required>
              <el-input v-model="editForm.title" maxlength="200" />
            </el-form-item>
            <el-form-item label="报告摘要">
              <el-input v-model="editForm.summary" type="textarea" :rows="3" />
            </el-form-item>
          </el-form>

          <div v-for="section in EDIT_SECTIONS" :key="section.key" class="edit-section">
            <div class="edit-section__head">
              <span>{{ section.label }}</span>
              <el-button size="small" @click="addItem(editForm[section.key])">添加条目</el-button>
            </div>
            <div v-for="(_, index) in editForm[section.key]" :key="index" class="edit-item">
              <el-input v-model="editForm[section.key][index]" type="textarea" :rows="2" />
              <div class="edit-item__actions">
                <el-button link size="small" @click="moveItem(editForm[section.key], index, -1)">上移</el-button>
                <el-button link size="small" @click="moveItem(editForm[section.key], index, 1)">下移</el-button>
                <el-button link size="small" type="danger" @click="removeItem(editForm[section.key], index)">删除</el-button>
              </div>
            </div>
            <p v-if="!editForm[section.key].length" class="muted">暂无条目</p>
          </div>

          <div v-if="editForm.tables.length" class="edit-section">
            <div class="edit-section__head"><span>报告表格（只读）</span></div>
            <div v-for="table in editForm.tables" :key="table.title" class="detail-table">
              <div class="detail-table__title">{{ table.title }}</div>
              <table class="preview-table">
                <thead>
                  <tr>
                    <th v-for="header in table.headers" :key="header">{{ header }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(row, rowIndex) in table.rows" :key="rowIndex">
                    <td v-for="(cell, cellIndex) in row" :key="cellIndex">{{ cell }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <el-form label-position="top">
            <el-form-item label="修改说明">
              <el-input v-model="editForm.changeNote" maxlength="500" placeholder="例如：补充处置结论第二条" />
            </el-form-item>
          </el-form>
        </div>
      </div>
      <template #footer>
        <el-button @click="editVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingEdit" @click="saveEdit">保存并生成版本</el-button>
      </template>
    </el-drawer>

    <el-dialog v-model="confirmVisible" title="审核确认" width="480px">
      <el-form label-position="top">
        <el-form-item label="确认意见（选填，留空默认“同意”）">
          <el-input v-model="confirmNote" type="textarea" :rows="4" maxlength="500" placeholder="可留空，默认填“同意”" />
        </el-form-item>
        <el-form-item v-if="canArchive">
          <el-checkbox v-model="confirmArchiveNow">审核确认后直接归档</el-checkbox>
          <div style="width: 100%; font-size: 12px; color: var(--el-text-color-secondary); line-height: 1.4">
            归档后报告将锁定，不可再撤回或修改
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="confirmVisible = false">取消</el-button>
        <el-button type="primary" :loading="confirming" @click="submitConfirm">
          {{ confirmArchiveNow && canArchive ? '确认并归档' : '确认' }}
        </el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="uploadVisible"
      title="上传外部报告"
      width="520px"
      destroy-on-close
      @closed="resetUploadDialog"
    >
      <el-form label-position="top">
        <el-form-item label="报告标题" required>
          <el-input v-model="uploadTitle" maxlength="200" />
        </el-form-item>
        <el-form-item label="报告类型">
          <el-select v-model="uploadReportType" style="width: 100%">
            <el-option
              v-for="value in UPLOAD_TYPE_OPTIONS"
              :key="value"
              :label="REPORT_TYPE_LABELS[value] || value"
              :value="value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="报告文件" required>
          <el-upload
            ref="uploadRef"
            :auto-upload="false"
            :limit="1"
            :on-change="onUploadChange"
            :on-remove="() => (uploadFile = null)"
            :on-exceed="onUploadExceed"
          >
            <el-button>选择文件</el-button>
            <template #tip>
              <div class="muted">支持 PDF、Word 等格式，上传后报告状态为草稿。</div>
            </template>
          </el-upload>
          <div v-if="uploadFile" class="muted">已选择：{{ uploadFile.name }}</div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="uploadVisible = false">取消</el-button>
        <el-button type="primary" :loading="uploading" @click="submitUpload">上传</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="versionVisible" title="版本内容" width="720px">
      <template v-if="activeVersion">
        <el-descriptions :column="2" border size="small">
          <el-descriptions-item label="版本号">v{{ activeVersion.versionNo }}</el-descriptions-item>
          <el-descriptions-item label="编辑人">{{ activeVersion.editorName || '—' }}</el-descriptions-item>
          <el-descriptions-item label="编辑时间">{{ formatDateTime(activeVersion.editedAt) }}</el-descriptions-item>
          <el-descriptions-item label="修改说明">{{ activeVersion.changeNote || '—' }}</el-descriptions-item>
        </el-descriptions>
        <h3 class="version-title">{{ activeVersion.title }}</h3>
        <p class="detail-text">{{ activeVersion.summary || '暂无摘要' }}</p>
        <div v-if="activeVersionContent.conclusion.length" class="detail-section">
          <h3>评估结论</h3>
          <ol class="detail-list">
            <li v-for="(item, index) in activeVersionContent.conclusion" :key="index">{{ item }}</li>
          </ol>
        </div>
        <div v-if="activeVersionContent.problems.length" class="detail-section">
          <h3>主要问题</h3>
          <ol class="detail-list">
            <li v-for="(item, index) in activeVersionContent.problems" :key="index">{{ item }}</li>
          </ol>
        </div>
        <div v-if="activeVersionContent.suggestions.length" class="detail-section">
          <h3>工作建议</h3>
          <ol class="detail-list">
            <li v-for="(item, index) in activeVersionContent.suggestions" :key="index">{{ item }}</li>
          </ol>
        </div>
        <div v-if="activeVersionContent.tables.length" class="detail-section">
          <h3>报告表格</h3>
          <div v-for="(table, tableIndex) in activeVersionContent.tables" :key="tableIndex" class="detail-table">
            <div class="detail-table__title">{{ table.title }}</div>
            <table class="preview-table">
              <thead>
                <tr>
                  <th v-for="header in table.headers" :key="header">{{ header }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="(row, rowIndex) in table.rows" :key="rowIndex">
                  <td v-for="(cell, cellIndex) in row" :key="cellIndex">{{ cell }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>
      <template #footer>
        <el-button @click="versionVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="diffVisible" title="版本差异对比" width="760px" append-to-body>
      <div v-if="diffCurrent" class="muted" style="margin-bottom: 10px">
        对比：v{{ diffPrev?.versionNo ?? '—' }} → v{{ diffCurrent.versionNo }}
      </div>
      <el-table :data="versionDiffRows" size="small" border>
        <el-table-column prop="name" label="字段" width="96" />
        <el-table-column label="变化" width="78" align="center">
          <template #default="{ row }">
            <el-tag
              size="small"
              :type="row.kind === 'add' ? 'success' : row.kind === 'del' ? 'danger' : row.kind === 'mod' ? 'warning' : 'info'"
            >
              {{ row.label }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="上一版本" min-width="220">
          <template #default="{ row }">
            <div style="white-space: pre-wrap" :class="`diff-cell--${row.kind === 'del' ? 'del' : row.kind === 'mod' ? 'old' : 'plain'}`">
              {{ row.prev }}
            </div>
          </template>
        </el-table-column>
        <el-table-column label="当前版本" min-width="220">
          <template #default="{ row }">
            <div style="white-space: pre-wrap" :class="`diff-cell--${row.kind === 'add' ? 'add' : row.kind === 'mod' ? 'new' : 'plain'}`">
              {{ row.curr }}
            </div>
          </template>
        </el-table-column>
      </el-table>
      <template #footer>
        <el-button @click="diffVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.report-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.page-card--inner {
  padding: 12px 20px;
}

.diff-cell--add,
.diff-cell--new {
  background: rgba(34, 197, 94, 0.12);
  padding: 2px 6px;
  border-radius: 4px;
}

.diff-cell--del,
.diff-cell--old {
  background: rgba(239, 68, 68, 0.1);
  padding: 2px 6px;
  border-radius: 4px;
}

.stat-layout {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 16px;
}

.template-column {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.template-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 14px;
  border: 1px solid var(--border-light);
  border-radius: 8px;
  background: var(--bg-card);
  text-align: left;
  cursor: pointer;
}

.template-card:hover,
.template-card.is-active {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.template-card__name {
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 600;
}

.template-card__caliber {
  color: var(--primary);
  font-size: 12px;
}

.template-card__desc {
  color: var(--text-muted);
  font-size: 12px;
}

.preview-column {
  min-width: 0;
}

.metric-picker {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px dashed var(--border-base);
  border-radius: 8px;
}

.metric-picker__label {
  color: var(--text-secondary);
  font-size: 12px;
}

.preview-panel {
  margin-top: 14px;
  padding: 20px 24px;
  border: 1px solid var(--border-light);
  border-radius: 8px;
  min-height: 260px;
}

.preview-title {
  margin: 0;
  color: var(--text-primary);
  font-size: 18px;
  text-align: center;
}

.preview-period {
  margin: 6px 0 14px;
  color: var(--text-secondary);
  font-size: 12px;
  text-align: center;
}

.preview-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.preview-table th,
.preview-table td {
  padding: 8px 10px;
  border: 1px solid var(--border-divider);
  text-align: left;
  font-variant-numeric: tabular-nums;
}

.preview-table th {
  background: var(--bg-subtle);
  color: var(--text-secondary);
  font-weight: 600;
}

.preview-table tr.is-total td {
  font-weight: 700;
  background: var(--bg-subtle);
}

.preview-footer {
  display: flex;
  justify-content: space-between;
  margin-top: 16px;
  color: var(--text-muted);
  font-size: 12px;
}

.report-layout {
  display: grid;
  grid-template-columns: 380px minmax(0, 1fr);
  gap: 12px;
}

.list-card {
  display: flex;
  flex-direction: column;
  min-height: 520px;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
  color: var(--text-primary);
  font-size: 15px;
  font-weight: 600;
}

.muted {
  color: var(--text-muted);
  font-size: 12px;
  font-weight: 400;
}

.report-list {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  overflow: auto;
}

.report-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 10px 12px;
  border: 1px solid var(--border-light);
  border-radius: 8px;
  background: var(--bg-card);
  text-align: left;
  cursor: pointer;
}

.report-item:hover,
.report-item.is-active {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.report-item__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.report-item__no {
  color: var(--text-muted);
  font-size: 12px;
}

.report-item__title {
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 600;
}

.report-item__meta,
.report-item__time {
  color: var(--text-muted);
  font-size: 12px;
}

.detail-card {
  min-height: 520px;
}

.detail-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.detail-head h2 {
  margin: 0;
  color: var(--text-primary);
  font-size: 17px;
}

.detail-head p {
  margin: 4px 0 0;
}

.detail-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 12px 0;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border-divider);
}

.detail-section {
  margin-top: 16px;
}

.approval-collapse {
  margin-top: 16px;
  border-top: 1px solid var(--border-divider);
}

.detail-section h3 {
  margin: 0 0 6px;
  color: var(--text-primary);
  font-size: 14px;
  font-weight: 600;
}

.detail-text {
  margin: 0;
  color: var(--text-regular);
  font-size: 13px;
  line-height: 22px;
  white-space: pre-wrap;
}

.detail-list {
  margin: 0;
  padding-left: 20px;
  color: var(--text-regular);
  font-size: 13px;
  line-height: 22px;
}

.status-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.detail-table {
  margin-bottom: 12px;
  overflow-x: auto;
}

.detail-table__title {
  margin-bottom: 6px;
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 600;
}

.version-note {
  margin-left: 8px;
}

.edit-layout {
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  gap: 16px;
}

.edit-side {
  padding-right: 16px;
  border-right: 1px solid var(--border-divider);
}

.edit-side__title {
  margin-bottom: 8px;
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 600;
}

.edit-directory {
  margin: 0;
  padding-left: 18px;
  color: var(--text-secondary);
  font-size: 13px;
  line-height: 26px;
}

.edit-side__status {
  margin-top: 20px;
}

.status-tag {
  margin: 0 6px 6px 0;
}

.edit-section {
  margin: 16px 0;
  padding-top: 12px;
  border-top: 1px solid var(--border-divider);
}

.edit-section__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  color: var(--text-primary);
  font-size: 14px;
  font-weight: 600;
}

.edit-item {
  margin-bottom: 8px;
}

.edit-item__actions {
  display: flex;
  justify-content: flex-end;
  gap: 4px;
  margin-top: 2px;
}

.version-title {
  margin: 14px 0 6px;
  color: var(--text-primary);
  font-size: 15px;
}

@media (max-width: 1100px) {
  .stat-layout,
  .report-layout,
  .edit-layout {
    grid-template-columns: minmax(0, 1fr);
  }

  .edit-side {
    border-right: none;
  }
}
</style>
