<script setup lang="ts">
import { formatDateTime } from '@/utils/format'
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import { ArrowDown, Download, Plus, Refresh, Search } from '@element-plus/icons-vue'
import {
  addPlanTemplate,
  addPlanTemplateFeedback,
  deletePlanTemplate,
  disablePlanTemplate,
  editPlanTemplate,
  exportPlanTemplateLogs,
  getPlanLinkOptions,
  getPlanTemplate,
  listPlanTemplateFeedbacks,
  listPlanTemplateLogs,
  listPlanTemplates,
  publishPlanTemplate,
} from '@/api/plan'
import { useAuthStore } from '@/stores/auth'
import { useDictOptions } from '@/composables/useDictOptions'
import {
  PLAN_EVENT_TYPES,
  type PlanLinkOptions,
  type PlanNode,
  type PlanResourceRef,
  type PlanStaffRule,
  type PlanTask,
  type PlanTemplate,
  type PlanTemplateFeedback,
  type PlanTemplateLog,
  type PlanVariable,
} from '@/types/plan'
import { downloadBlob } from '@/utils/download'
import { materialOptionLabel } from '@/utils/share'
import { useVisualRegions } from '@/composables/useVisualRegions'

const authStore = useAuthStore()
const { dictOptions, loadDictOptions } = useDictOptions(['emg_rescue_post'])
/** 标准区域与路线候选：适用条件统一从一张图区域坐标选择 */
const { regionOptions, roadOptions } = useVisualRegions()
const router = useRouter()
const loading = ref(false)
const submitting = ref(false)

const EVENT_TYPES = PLAN_EVENT_TYPES
const CATEGORIES = ['总体预案', '专项预案', '现场处置方案']
const LEVELS = ['Ⅰ级', 'Ⅱ级', 'Ⅲ级', 'Ⅳ级']
const IMPACTS = ['严重', '较严重', '一般']
const SCOPES = ['全公司', '路段级', '区域级', '点位级']
const DIRECTIONS = ['双向', '北京方向', '石家庄方向', '上行', '下行', '出入口', '单幅']
const STATUS_MAP: Record<string, string> = {
  DRAFT: '草稿',
  PUBLISHED: '已发布',
  DISABLED: '已停用',
}
const SHARE_SCOPE_MAP: Record<string, string> = {
  LOCAL: '仅本级',
  DESCENDANTS: '向下级共享',
  ALL: '全平台共享',
}
const SHARE_SCOPE_OPTIONS = [
  { label: '仅本机构使用', value: 'LOCAL' },
  { label: '向下级单位共享', value: 'DESCENDANTS' },
  { label: '全平台共享', value: 'ALL' },
]
const LOG_ACTIONS: Record<string, string> = {
  CREATE: '新增',
  UPDATE: '修改',
  PUBLISH: '发布',
  DISABLE: '停用',
  FEEDBACK: '反馈',
}

const can = (permission: string) => authStore.hasPermission(permission)
const writable = computed(() => !authStore.readOnly)
const canCreate = computed(() => writable.value && can('plan:template:create'))
const canEdit = computed(() => writable.value && can('plan:template:edit'))
const canDelete = computed(() => writable.value && can('plan:template:delete'))
const canPublish = computed(() => writable.value && can('plan:template:publish'))
const canFeedback = computed(() => writable.value && can('plan:template:feedback'))
const canExport = computed(() => can('plan:template:export'))
/** 用模板编制预案：需预案创建权限，且当前为可写本级视图 */
const canCompose = computed(() => writable.value && can('plan:doc:create'))

/** 行内直通编制：跳到预案编辑器并自动进入模板模式、回填该模板 */
function composeFromTemplate(row: { templateId?: number }) {
  if (!row.templateId || !canCompose.value) return
  void router.push({
    path: '/plan/editor',
    query: { mode: 'template', templateId: String(row.templateId) },
  })
}

const keyword = ref('')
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
  shareScope: string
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
    shareScope: 'LOCAL',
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
  if (canCreate.value || canEdit.value) {
    void loadLinkOptions()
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
    void loadTemplates()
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
      eventType: eventType.value,
      status: status.value,
    })
  } catch {
    templates.value = []
  } finally {
    loading.value = false
  }
}

function reload() {
  void loadTemplates()
}

function statusLabel(value: string | undefined) {
  return STATUS_MAP[value || ''] || value || '—'
}

function shareScopeLabel(value: string | undefined) {
  return SHARE_SCOPE_MAP[value || 'LOCAL'] || '仅本级'
}

function isLocalRow(row: PlanTemplate) {
  return !row.shared && row.orgId === authStore.userInfo?.currentOrgId
}

function dataSourceLabel(source?: string) {
  return { DEMO: '演示', IMPORT: '导入', MANUAL: '正式' }[source || ''] || '正式'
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
    shareScope: detail.shareScope || 'LOCAL',
    version: detail.version || 'V1.0',
    description: detail.description || '',
    nodes: detail.nodes?.length ? detail.nodes.map((item) => ({ ...item })) : [{ name: '' }],
    tasks: detail.tasks?.length ? detail.tasks.map((item) => ({ ...item })) : [],
    resources: detail.resources?.length ? detail.resources.map((item) => ({ ...item })) : [],
    staff: detail.staff?.length ? detail.staff.map((item) => ({ ...item })) : [],
    variables: detail.variables?.length ? detail.variables.map((item) => ({ ...item })) : [],
  }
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
    shareScope: form.value.shareScope || 'LOCAL',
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
    await loadTemplates()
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
    await loadTemplates()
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
    await loadTemplates()
  } catch {
    /* request 层提示 */
  }
}

async function doDelete(row: PlanTemplate) {
  const confirmed = await ElMessageBox.confirm(
    `确认删除「${row.templateName}」？已被预案引用的模板后端会拒绝删除。`,
    '删除模板',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  try {
    await deletePlanTemplate(row.templateId!)
    ElMessage.success('模板已删除')
    await loadTemplates()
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
</script>

<template>
  <section class="plan-page app-page--fixed">
    <AppPageHeader title="预案模板">
      <template #actions>
        <el-button :icon="Refresh" :loading="loading" circle title="刷新" @click="reload" />
        <el-button v-if="canCreate" type="primary" :icon="Plus" @click="openTemplate()"
          >新建模板</el-button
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

    <div class="app-page__body">
    <AppWorkspaceCard :padded="false">
      <template #toolbar>
      <div class="filter-bar">
        <el-input
          v-model="keyword"
          placeholder="模板名称 / 编号 / 关键字"
          clearable
          style="width: 240px"
          @keyup.enter="searchTemplates"
        />
        <el-select v-model="eventType" placeholder="事件类别" clearable style="width: 150px">
          <el-option v-for="item in EVENT_TYPES" :key="item" :label="item" :value="item" />
        </el-select>
        <el-select v-model="status" placeholder="状态" clearable style="width: 130px">
          <el-option
            v-for="(label, value) in STATUS_MAP"
            :key="value"
            :label="label"
            :value="value"
          />
        </el-select>
        <el-button type="primary" plain :icon="Search" @click="searchTemplates">查询</el-button>
        <el-button @click="resetFilters">重置</el-button>
      </div>
      </template>

      <el-table
        v-loading="loading"
        :data="pagedTemplates"
        height="100%"
        size="small"
        row-key="templateId"
        empty-text="暂无预案模板"
      >
        <el-table-column label="模板名称 / 编号" min-width="240">
          <template #default="{ row }">
            <div>{{ row.templateName }}</div>
            <span class="muted">{{ row.templateCode || '—' }}｜{{ row.orgName || '—' }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="category" label="类型" width="120" />
        <el-table-column prop="eventType" label="事件类别" width="110" />
        <el-table-column label="适用级别" width="150">
          <template #default="{ row }">{{ joinText(row.levels) }}</template>
        </el-table-column>
        <el-table-column label="影响程度" width="150">
          <template #default="{ row }">{{ joinText(row.impacts) }}</template>
        </el-table-column>
        <el-table-column label="适用路段 / 区域" min-width="200">
          <template #default="{ row }">
            <div>{{ row.roads || '—' }}</div>
            <span class="muted">{{ row.region || '—' }}｜{{ row.direction || '—' }}</span>
          </template>
        </el-table-column>
        <el-table-column prop="version" label="版本" width="80" />
        <el-table-column label="共享范围" width="110" align="center">
          <template #default="{ row }">
            <el-tag v-if="row.shared" type="primary" size="small">上级共享</el-tag>
            <el-tag
              v-else
              :type="row.shareScope && row.shareScope !== 'LOCAL' ? 'success' : 'info'"
              size="small"
              >{{ shareScopeLabel(row.shareScope) }}</el-tag
            >
          </template>
        </el-table-column>
        <el-table-column label="数据来源" width="90" align="center">
          <template #default="{ row }">
            <el-tag :type="row.dataSource === 'DEMO' ? 'info' : 'success'" size="small">{{
              dataSourceLabel(row.dataSource)
            }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="usageCount" label="使用次数" width="90" align="right" />
        <el-table-column label="状态" width="90" align="center">
          <template #default="{ row }">
            <el-tag :type="statusTag(row.status)" size="small">{{ statusLabel(row.status) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="ownerName" label="维护人" width="90" />
        <el-table-column label="更新时间" width="165">
          <template #default="{ row }">{{ formatDateTime(row.updateTime) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="180" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openView(row)">查看</el-button>
            <el-button
              v-if="canCompose && row.status === 'PUBLISHED'"
              link
              type="primary"
              @click="composeFromTemplate(row)"
              >用此模板编制</el-button
            >
            <el-button v-if="canEdit && isLocalRow(row)" link type="primary" @click="openTemplate(row)"
              >编辑</el-button
            >
            <el-dropdown trigger="click">
              <el-button link type="primary">更多<el-icon><ArrowDown /></el-icon></el-button>
              <template #dropdown>
                <el-dropdown-menu>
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
              <el-col :span="8">
                <el-form-item label="影响范围">
                  <el-select v-model="form.impactScope" clearable style="width: 100%">
                    <el-option v-for="item in SCOPES" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="6">
                <el-form-item label="方向">
                  <el-select v-model="form.direction" clearable filterable allow-create style="width: 100%">
                    <el-option v-for="item in DIRECTIONS" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="6">
                <el-form-item label="共享范围">
                  <el-select v-model="form.shareScope" style="width: 100%">
                    <el-option
                      v-for="item in SHARE_SCOPE_OPTIONS"
                      :key="item.value"
                      :label="item.label"
                      :value="item.value"
                    />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="4">
                <el-form-item label="版本">
                  <el-input :model-value="form.version" readonly />
                </el-form-item>
              </el-col>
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
                <el-form-item label="环境因素（逗号分隔）">
                  <el-input v-model="form.envFactors" placeholder="如 大雾,冰雪,暴雨,大风" />
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="关键字（逗号分隔）">
                  <el-input v-model="form.keywords" placeholder="如 雾,能见度,保畅,管制" />
                </el-form-item>
              </el-col>
              <el-col :span="24">
                <el-form-item label="说明">
                  <el-input v-model="form.description" type="textarea" :rows="3" maxlength="500" />
                </el-form-item>
              </el-col>
            </el-row>
          </el-tab-pane>

          <el-tab-pane label="处置流程" name="nodes">
            <div class="table-head">
              <span>处置流程节点</span>
              <el-button size="small" :icon="Plus" @click="addNode">新增节点</el-button>
            </div>
            <el-table :data="form.nodes" size="small" empty-text="请至少填写一个处置流程节点">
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
            <el-table :data="form.tasks" size="small" empty-text="暂无任务规则">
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
            <el-table :data="form.resources" size="small" empty-text="暂无联动物资">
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
            <el-table :data="form.staff" size="small" empty-text="暂无人员规则">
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
              <el-button size="small" :icon="Plus" @click="addVariable">新增变量</el-button>
            </div>
            <el-table :data="form.variables" size="small" empty-text="暂无模板变量">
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
      <p class="muted">发布后模板可用于预案编制、批量生成和事件匹配；缺少处置流程节点时后端会拒绝发布。</p>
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
            <el-descriptions-item label="共享范围">{{
              viewRow.shared ? `上级共享（${viewRow.orgName || '上级单位'}）` : shareScopeLabel(viewRow.shareScope)
            }}</el-descriptions-item>
            <el-descriptions-item label="使用次数">{{ viewRow.usageCount ?? 0 }}</el-descriptions-item>
            <el-descriptions-item label="维护人">{{ viewRow.ownerName || '—' }}</el-descriptions-item>
          </el-descriptions>
          <p class="desc-text">{{ viewRow.description || '暂无说明' }}</p>

          <div class="table-head"><span>处置流程节点</span></div>
          <el-table :data="viewRow.nodes || []" size="small" empty-text="暂无节点">
            <el-table-column prop="no" label="#" width="50" align="center" />
            <el-table-column prop="name" label="节点" min-width="180" />
            <el-table-column prop="duration" label="时限" width="120" />
            <el-table-column prop="owner" label="责任岗位" width="150" />
            <el-table-column prop="output" label="输出物" width="130" />
            <el-table-column prop="standard" label="标准" min-width="200" show-overflow-tooltip />
          </el-table>

          <div class="table-head"><span>任务规则</span></div>
          <el-table :data="viewRow.tasks || []" size="small" empty-text="暂无任务规则">
            <el-table-column prop="no" label="#" width="50" align="center" />
            <el-table-column prop="task" label="任务" min-width="180" />
            <el-table-column prop="owner" label="责任单位" width="150" />
            <el-table-column prop="due" label="时限" width="120" />
            <el-table-column prop="standard" label="标准" min-width="200" show-overflow-tooltip />
          </el-table>

          <div class="table-head"><span>联动物资</span></div>
          <el-table :data="viewRow.resources || []" size="small" empty-text="暂无联动物资">
            <el-table-column prop="name" label="物资" min-width="180" />
            <el-table-column prop="qty" label="数量" width="90" align="right" />
            <el-table-column prop="unit" label="单位" width="80" />
            <el-table-column prop="note" label="说明" min-width="200" />
          </el-table>

          <div class="table-head"><span>人员规则</span></div>
          <el-table :data="viewRow.staff || []" size="small" empty-text="暂无人员规则">
            <el-table-column prop="role" label="角色" min-width="160" />
            <el-table-column prop="count" label="人数" width="80" align="right" />
            <el-table-column prop="post" label="岗位" width="130" />
            <el-table-column prop="note" label="说明" min-width="200" />
          </el-table>

          <div class="table-head"><span>模板变量</span></div>
          <el-table :data="viewRow.variables || []" size="small" empty-text="暂无模板变量">
            <el-table-column prop="name" label="名称" min-width="180" />
            <el-table-column prop="value" label="值" min-width="240" />
          </el-table>
        </template>
        <el-empty v-else description="暂无模板详情" />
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
      <el-table v-loading="logsLoading" :data="logs" size="small" empty-text="暂无修改记录">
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
      <el-table v-loading="feedbackLoading" :data="feedbacks" size="small" empty-text="暂无反馈">
        <el-table-column prop="userName" label="反馈人" width="100" />
        <el-table-column prop="roleName" label="角色" width="110" />
        <el-table-column label="评分" width="90" align="center">
          <template #default="{ row }">{{ row.score ?? '—' }}</template>
        </el-table-column>
        <el-table-column prop="content" label="内容" min-width="200" show-overflow-tooltip />
        <el-table-column prop="feedbackDate" label="日期" width="110" />
      </el-table>
    </el-drawer>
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
</style>
