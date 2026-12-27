<script setup lang="ts">
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Check, Plus, Refresh, Right } from '@element-plus/icons-vue'
import {
  addPlanDoc,
  batchGeneratePlans,
  createPlanFromTemplate,
  editPlanDoc,
  getPlanDoc,
  getPlanLinkOptions,
  listPlanRefDocs,
  listPlanTemplates,
  submitPlanDoc,
} from '@/api/plan'
import { useAuthStore } from '@/stores/auth'
import { useDictOptions } from '@/composables/useDictOptions'
import {
  type PlanBasisDoc,
  type PlanDoc,
  type PlanLinkOptions,
  type PlanNode,
  type PlanResourceRef,
  type PlanStaffRule,
  type PlanTask,
  type PlanTemplate,
} from '@/types/plan'
import { materialOptionLabel } from '@/utils/share'
import { useVisualRegions } from '@/composables/useVisualRegions'

const route = useRoute()
const router = useRouter()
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

const loading = ref(false)
const submitting = ref(false)
const mode = ref<'wizard' | 'template' | 'batch'>('wizard')
const step = ref(0)

const EVENT_TYPES = computed(() => (dictOptions.emg_event_type || []).map((item) => item.value))
const CATEGORIES = computed(() => (dictOptions.emg_plan_category || []).map((item) => item.value))
const LEVELS = computed(() => (dictOptions.emg_event_level || []).map((item) => item.value))
const IMPACTS = computed(() => (dictOptions.emg_impact_degree || []).map((item) => item.value))
const SCOPES = computed(() => (dictOptions.emg_impact_scope || []).map((item) => item.value))
const DIRECTIONS = computed(() => (dictOptions.emg_road_direction || []).map((item) => item.value))
const STATUS_MAP: Record<string, string> = {
  DRAFT: '草稿',
  PENDING: '待审核',
  TO_PUBLISH: '待发布',
  PUBLISHED: '已发布',
  ABOLISHED: '已废止',
}

const can = (permission: string) => authStore.hasPermission(permission)
const writable = computed(() => !authStore.readOnly)
const canCreate = computed(() => writable.value && can('plan:doc:create'))
const canEdit = computed(() => writable.value && can('plan:doc:edit'))
const canSubmit = computed(() => writable.value && can('plan:doc:submit'))
const canBatch = computed(() => writable.value && can('plan:doc:batch'))
// 编制页可进入的权限集合；含下级视图只读单独用 writable 控制，不再误报无权限
const hasEditorPermission = computed(
  () =>
    can('plan:doc:create') ||
    can('plan:doc:edit') ||
    can('plan:doc:batch') ||
    can('plan:doc:compose'),
)

interface EditorForm {
  planId?: number
  planName: string
  category: string
  eventType: string
  description: string
  basisDocIds: number[]
  levels: string[]
  impacts: string[]
  impactScope: string
  roads: string
  direction: string
  region: string
  envFactors: string
  keywords: string
  nodes: PlanNode[]
  tasks: PlanTask[]
  resources: PlanResourceRef[]
  staff: PlanStaffRule[]
}

function createForm(): EditorForm {
  return {
    planName: '',
    category: '专项预案',
    eventType: '',
    description: '',
    basisDocIds: [],
    levels: [],
    impacts: [],
    impactScope: '',
    roads: '',
    direction: '',
    region: '',
    envFactors: '',
    keywords: '',
    nodes: [{ name: '' }],
    tasks: [],
    resources: [],
    staff: [],
  }
}

const form = ref<EditorForm>(createForm())
const dirty = ref(false)

watch(
  form,
  () => {
    if (!loading.value) {
      dirty.value = true
    }
  },
  { deep: true, flush: 'sync' },
)

onBeforeRouteLeave(async () => {
  if (!dirty.value || submitting.value) {
    return true
  }
  return Boolean(
    await ElMessageBox.confirm('当前内容尚未保存，确定离开吗？', '离开确认', {
      type: 'warning',
      confirmButtonText: '离开',
      cancelButtonText: '继续编辑',
    }).catch(() => false),
  )
})

function onBeforeUnload(event: { preventDefault: () => void; returnValue: string }) {
  if (!dirty.value) return
  event.preventDefault()
  event.returnValue = ''
}

onMounted(() => window.addEventListener('beforeunload', onBeforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', onBeforeUnload))
const planVersion = ref('')
const planStatus = ref('')
const planCode = ref('')
const templateId = ref<number | null>(null)
const basisDocs = ref<PlanBasisDoc[]>([])
const templates = ref<PlanTemplate[]>([])
const templateLoading = ref(false)

const editingPublished = computed(() => planStatus.value === 'PUBLISHED')
const lockedStatus = computed(() =>
  ['PENDING', 'TO_PUBLISH', 'ABOLISHED'].includes(planStatus.value),
)
const canEditCurrent = computed(() => (form.value.planId ? canEdit.value : canCreate.value))
const noPermission = computed(() => !hasEditorPermission.value)

const templateForm = reactive({
  templateId: undefined as number | undefined,
  planName: '',
  roads: '',
  direction: '',
  region: '',
})

const batchForm = reactive({
  templateId: undefined as number | undefined,
  region: '',
  roads: '',
  directions: [] as string[],
})
const batchResult = ref<number[]>([])
const linkOptions = ref<PlanLinkOptions>({ materials: [], staff: [], teams: [] })

onMounted(() => {
  void loadDictOptions()
  if (canCreate.value || canEdit.value) {
    void loadLinkOptions()
  }
})

async function loadLinkOptions() {
  try {
    linkOptions.value = await getPlanLinkOptions()
  } catch {
    linkOptions.value = { materials: [], staff: [], teams: [] }
  }
}

async function loadPlanById(planId: number) {
  loading.value = true
  try {
    const doc = await getPlanDoc(planId)
    fillForm(doc)
    mode.value = 'wizard'
    dirty.value = false
  } catch {
    /* request 层提示 */
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  loading.value = true
  try {
    const planId = Number(route.query.planId)
    if (Number.isFinite(planId) && planId > 0) {
      const doc = await getPlanDoc(planId)
      fillForm(doc)
      mode.value = 'wizard'
    }
    const templateQuery = Number(route.query.templateId)
    if (Number.isFinite(templateQuery) && templateQuery > 0) {
      mode.value = 'template'
      templateForm.templateId = templateQuery
      await loadTemplates()
      const matched = templates.value.find((item) => item.templateId === templateQuery)
      if (matched) {
        if (!matched.canUse) {
          // 未取得有效使用授权的模板不可用于编制，清空深链带入的模板选择并提示
          templateForm.templateId = undefined
          ElMessage.warning('该模板尚未取得有效使用授权，请先前往预案模板提交申请')
        } else {
          templateForm.roads = matched.roads || ''
          templateForm.direction = matched.direction || ''
          templateForm.region = matched.region || ''
        }
      }
    }
    await loadBasisDocs()
    dirty.value = false
  } catch {
    /* request 层提示 */
  } finally {
    loading.value = false
  }
})

watch(
  () => route.query.planId,
  (raw) => {
    const planId = Number(raw)
    if (Number.isFinite(planId) && planId > 0 && planId !== form.value.planId) {
      void loadPlanById(planId)
    }
  },
)

watch(mode, (value) => {
  if ((value === 'template' || value === 'batch') && !templates.value.length) {
    void loadTemplates()
  }
})

watch(
  () => authStore.scopeVersion,
  () => {
    // 切机构后旧机构数据一律作废：清空表单与模板/批量状态，再按新机构重载选项
    form.value = createForm()
    // form 的同步 deep watcher 会把 dirty 置 true，这里必须显式复位，否则切机构即误触发离开拦截
    dirty.value = false
    planCode.value = ''
    planVersion.value = ''
    planStatus.value = ''
    templateId.value = null
    Object.assign(templateForm, {
      templateId: undefined,
      planName: '',
      roads: '',
      direction: '',
      region: '',
    })
    Object.assign(batchForm, { templateId: undefined, region: '', roads: '', directions: [] })
    void loadBasisDocs()
    if (templates.value.length || mode.value !== 'wizard') {
      void loadTemplates()
    }
    if (canCreate.value || canEdit.value) {
      void loadLinkOptions()
    }
  },
)

function statusLabel(value: string) {
  return STATUS_MAP[value] || value || '—'
}

function fillForm(doc: PlanDoc) {
  planVersion.value = doc.version || ''
  planStatus.value = doc.status || ''
  planCode.value = doc.planCode || ''
  templateId.value = doc.templateId ?? null
  form.value = {
    planId: doc.planId,
    planName: doc.planName || '',
    category: doc.category || '专项预案',
    eventType: doc.eventType || '',
    description: doc.description || '',
    basisDocIds: (doc.basisDocIds || '')
      .split(',')
      .map((item) => Number(item.trim()))
      .filter((item) => Number.isFinite(item) && item > 0),
    levels: (doc.levels || '').split(',').map((item) => item.trim()).filter(Boolean),
    impacts: (doc.impacts || '').split(',').map((item) => item.trim()).filter(Boolean),
    impactScope: doc.impactScope || '',
    roads: doc.roads || '',
    direction: doc.direction || '',
    region: doc.region || '',
    envFactors: doc.envFactors || '',
    keywords: doc.keywords || '',
    nodes: doc.nodes?.length ? doc.nodes.map((item) => ({ ...item })) : [{ name: '' }],
    tasks: doc.tasks?.length ? doc.tasks.map((item) => ({ ...item })) : [],
    resources: doc.resources?.length ? doc.resources.map((item) => ({ ...item })) : [],
    staff: doc.staff?.length ? doc.staff.map((item) => ({ ...item })) : [],
  }
  step.value = 0
}

async function loadBasisDocs() {
  try {
    basisDocs.value = await listPlanRefDocs({})
  } catch {
    basisDocs.value = []
  }
}

async function loadTemplates() {
  templateLoading.value = true
  try {
    templates.value = await listPlanTemplates({ status: 'PUBLISHED' })
  } catch {
    templates.value = []
  } finally {
    templateLoading.value = false
  }
}

function reloadTemplates() {
  void loadTemplates()
}

const TEMPLATE_UNAVAILABLE_LABEL: Record<string, string> = {
  NONE: '未申请授权',
  PENDING: '审批中',
  EXPIRED: '授权已过期',
  REJECTED: '已退回',
}

function templateStatusText(item: PlanTemplate) {
  if (item.canUse) return ''
  return TEMPLATE_UNAVAILABLE_LABEL[item.applyStatus || 'NONE'] || '未申请授权'
}

function templateOptionLabel(item: PlanTemplate) {
  const status = templateStatusText(item)
  return `${item.templateName}（${item.eventType}${status ? ` · ${status}` : ''}）`
}

// ------------------------------------------------------------------ 编辑表格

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
function removeRow(list: unknown[], index: number) {
  list.splice(index, 1)
}
function moveNode(index: number, offset: number) {
  const target = index + offset
  if (target < 0 || target >= form.value.nodes.length) return
  const [row] = form.value.nodes.splice(index, 1)
  form.value.nodes.splice(target, 0, row)
}

// ------------------------------------------------------------------ 校验与保存

function missingFields(current: number): string[] {
  const missing: string[] = []
  if (current === 0) {
    if (!form.value.planName.trim()) missing.push('预案名称')
    if (!form.value.category) missing.push('预案类型')
    if (!form.value.eventType) missing.push('事件类别')
  }
  if (current === 1) {
    if (!form.value.levels.length) missing.push('适用事件级别')
  }
  if (current === 2) {
    if (!form.value.nodes.some((node) => node.name?.trim())) missing.push('至少一个处置流程节点')
  }
  if (current === 3) {
    const filled = form.value.resources.filter((item) => item.name?.trim())
    if (filled.some((item) => !item.qty || item.qty <= 0)) missing.push('联动物资数量需大于 0')
  }
  return missing
}

function validateDraft() {
  const missing = missingFields(0)
  const filledResources = form.value.resources.filter((item) => item.name?.trim())
  if (filledResources.some((item) => !item.qty || item.qty <= 0)) {
    missing.push('联动物资数量需大于 0')
  }
  const unique = [...new Set(missing)]
  if (unique.length) {
    ElMessage.warning(`保存草稿前请先补全：${unique.join('、')}`)
    return false
  }
  return true
}

function validateAll() {
  const missing = [0, 1, 2, 3].flatMap((index) => missingFields(index))
  const unique = [...new Set(missing)]
  if (unique.length) {
    ElMessage.warning(`提交审核前请先补全：${unique.join('、')}`)
    return false
  }
  return true
}

function nextStep() {
  if (step.value === 0) {
    const missing = missingFields(0)
    if (missing.length) {
      ElMessage.warning(`请先补全：${[...new Set(missing)].join('、')}`)
      return
    }
  }
  if (step.value < 4) step.value += 1
}

function prevStep() {
  if (step.value > 0) step.value -= 1
}

function buildPayload(): PlanDoc {
  const nodes = form.value.nodes
    .filter((node) => node.name?.trim())
    .map((node, index) => ({ ...node, name: node.name.trim(), no: index + 1 }))
  const tasks = form.value.tasks
    .filter((task) => task.task?.trim())
    .map((task, index) => ({ ...task, task: task.task.trim(), no: index + 1 }))
  return {
    planId: form.value.planId,
    planName: form.value.planName.trim(),
    category: form.value.category,
    eventType: form.value.eventType,
    levels: form.value.levels.join(','),
    impacts: form.value.impacts.join(','),
    impactScope: form.value.impactScope || undefined,
    roads: form.value.roads.trim(),
    direction: form.value.direction || undefined,
    region: form.value.region.trim(),
    envFactors: form.value.envFactors.trim() || undefined,
    keywords: form.value.keywords.trim() || undefined,
    description: form.value.description.trim() || undefined,
    basisDocIds: form.value.basisDocIds.join(',') || undefined,
    templateId: templateId.value,
    nodes,
    tasks,
    resources: form.value.resources.filter((item) => item.name?.trim()),
    staff: form.value.staff.filter((item) => item.role?.trim()),
  }
}

async function savePlan(withSubmit: boolean) {
  if (withSubmit ? !validateAll() : !validateDraft()) return
  if (lockedStatus.value) {
    ElMessage.warning(`当前状态为「${statusLabel(planStatus.value)}」，不可直接编辑`)
    return
  }
  submitting.value = true
  try {
    let planId = form.value.planId
    if (planId) {
      if (!canEdit.value) {
        ElMessage.warning('当前账号没有编辑预案权限')
        return
      }
      const savedId = await editPlanDoc(buildPayload())
      if (savedId && savedId !== planId) {
        planId = savedId
        form.value.planId = savedId
      }
      const wasPublished = editingPublished.value
      planStatus.value = 'DRAFT'
      if (!withSubmit) {
        ElMessage.success(
          wasPublished ? '已生成修订稿，原版本继续生效，请提交审核' : '预案已保存',
        )
      }
    } else {
      if (!canCreate.value) {
        ElMessage.warning('当前账号没有新增预案权限')
        return
      }
      planId = await addPlanDoc(buildPayload())
      // 立即回写 planId，避免提交失败后再点保存重复新建草稿
      if (planId) {
        form.value.planId = planId
        planStatus.value = 'DRAFT'
      }
      ElMessage.success('预案草稿已保存')
    }
    if (withSubmit) {
      if (!planId) {
        ElMessage.warning('保存后再提交审核')
        return
      }
      if (!canSubmit.value) {
        ElMessage.warning('当前账号没有提交审核权限')
        return
      }
      await submitPlanDoc(planId)
      ElMessage.success('预案已提交审核')
      dirty.value = false
      router.push('/plan/library')
      return
    }
    dirty.value = false
    if (planId && String(route.query.planId || '') !== String(planId)) {
      await router.replace({ path: '/plan/editor', query: { planId: String(planId) } })
    }
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

// ------------------------------------------------------------------ 模板生成

const templateVarValues = reactive<Record<string, string>>({})

const selectedTemplateObj = computed(() =>
  templates.value.find((item) => item.templateId === templateForm.templateId),
)

const templatePlaceholders = computed(() => {
  const tpl = selectedTemplateObj.value
  if (!tpl) return [] as string[]
  const hay = [
    tpl.description || '',
    JSON.stringify(tpl.nodes || []),
    JSON.stringify(tpl.tasks || []),
    JSON.stringify(tpl.resources || []),
  ].join(' ')
  const found = new Set<string>()
  const re = /\{\{\s*([^{}\s]+)\s*\}\}/g
  let m: RegExpExecArray | null
  while ((m = re.exec(hay)) !== null) {
    if (m[1]) found.add(m[1])
  }
  return Array.from(found)
})

watch(templatePlaceholders, (keys) => {
  for (const key of keys) {
    if (templateVarValues[key] === undefined) {
      templateVarValues[key] = ''
    }
  }
})

async function generateFromTemplate() {
  if (!canCreate.value) {
    ElMessage.warning('当前账号没有编制预案权限')
    return
  }
  if (!templateForm.templateId) {
    ElMessage.warning('请选择已发布的预案模板')
    return
  }
  submitting.value = true
  try {
    const vars: Record<string, string> = {}
    for (const key of templatePlaceholders.value) {
      const val = (templateVarValues[key] || '').trim()
      if (val) vars[key] = val
    }
    const payload: PlanDoc & { variableValues?: Record<string, string> } = {
      planName: templateForm.planName.trim(),
      category: '',
      eventType: '',
      levels: '',
      impacts: '',
      roads: templateForm.roads.trim(),
      direction: templateForm.direction || undefined,
      region: templateForm.region.trim(),
      templateId: templateForm.templateId,
      variableValues: Object.keys(vars).length ? vars : undefined,
    }
    const planId = await createPlanFromTemplate(payload)
    ElMessage.success('已基于模板生成预案初稿，请继续补全并提交审核')
    await loadPlanById(planId)
    await router.replace({ path: '/plan/editor', query: { planId: String(planId) } })
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

// ------------------------------------------------------------------ 批量生成

const batchRoads = computed(() =>
  batchForm.roads
    .split(/[\n,，;；]/)
    .map((item) => item.trim())
    .filter(Boolean),
)

const batchCount = computed(() => batchRoads.value.length * (batchForm.directions.length || 1))

async function submitBatch() {
  if (!canBatch.value) {
    ElMessage.warning('当前账号没有批量生成预案权限')
    return
  }
  if (!batchForm.templateId) {
    ElMessage.warning('请选择已发布的预案模板')
    return
  }
  if (!batchRoads.value.length) {
    ElMessage.warning('请至少填写一个路段')
    return
  }
  const confirmed = await ElMessageBox.confirm(
    `将按 ${batchRoads.value.length} 个路段 × ${
      batchForm.directions.length || 1
    } 个方向生成 ${batchCount.value} 份预案草稿，已存在的组合会自动跳过。是否继续？`,
    '批量生成预案',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  submitting.value = true
  try {
    batchResult.value = await batchGeneratePlans({
      templateId: batchForm.templateId,
      region: batchForm.region.trim() || undefined,
      roads: batchRoads.value,
      directions: batchForm.directions,
    })
    ElMessage.success(`已生成 ${batchResult.value.length} 份预案草稿，请到预案库逐条审核`)
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

const summaryRows = computed(() => [
  { label: '预案名称', value: form.value.planName || '—' },
  { label: '预案类型', value: form.value.category || '—' },
  { label: '事件类别', value: form.value.eventType || '—' },
  { label: '适用级别', value: form.value.levels.join('、') || '—' },
  { label: '影响程度', value: form.value.impacts.join('、') || '—' },
  { label: '影响范围', value: form.value.impactScope || '—' },
  { label: '适用路段', value: form.value.roads || '—' },
  { label: '方向 / 区域', value: `${form.value.direction || '—'} / ${form.value.region || '—'}` },
  {
    label: '流程节点 / 任务',
    value: `${form.value.nodes.filter((node) => node.name?.trim()).length} / ${
      form.value.tasks.filter((task) => task.task?.trim()).length
    }`,
  },
  {
    label: '联动物资 / 人员规则',
    value: `${form.value.resources.filter((item) => item.name?.trim()).length} / ${
      form.value.staff.filter((item) => item.role?.trim()).length
    }`,
  },
])
</script>

<template>
  <section v-loading="loading" class="plan-page app-page--scroll">
    <AppPageHeader title="预案编制" force-title>
      <template #actions>
        <el-button :icon="Refresh" @click="reloadTemplates">刷新模板</el-button>
        <el-button :icon="Right" @click="router.push('/plan/library')">去预案库</el-button>
      </template>
    </AppPageHeader>

    <el-result
      v-if="noPermission"
      icon="warning"
      title="无预案编制权限"
      sub-title="当前账号没有新增或编辑预案的权限，请联系管理员配置对应角色权限。"
    />

    <template v-else>
      <el-alert
        v-if="lockedStatus"
        type="warning"
        :closable="false"
        show-icon
        :title="`当前预案状态为「${statusLabel(planStatus)}」，不可直接编辑，请等待审核发布完成或撤回后再修改。`"
      />
      <el-alert
        v-else-if="form.planId && editingPublished"
        type="warning"
        :closable="false"
        show-icon
        :title="`该预案已发布（${planVersion}），保存将生成修订版本并回到草稿状态，需重新提交审核。`"
      />
      <el-alert
        v-else-if="form.planId"
        type="info"
        :closable="false"
        show-icon
        :title="`正在编辑 ${planCode || '预案'}（${planVersion || '—'}），当前状态：${statusLabel(planStatus)}`"
      />
      <el-alert
        v-if="authStore.readOnly"
        type="warning"
        :closable="false"
        show-icon
        title="当前为含下级监管视图，预案编制为只读，如需修改请切换到本级。"
      />
      <el-alert
        v-if="!canCreate && !form.planId"
        type="info"
        :closable="false"
        show-icon
        title="当前账号没有新建预案权限，可从预案库打开已有预案进行编辑。"
      />

      <div class="page-card">
        <el-radio-group v-model="mode" class="mode-switch">
          <el-radio-button value="wizard">分步录入</el-radio-button>
          <el-radio-button value="template">模板生成</el-radio-button>
          <el-radio-button value="batch">批量生成</el-radio-button>
        </el-radio-group>

        <!-- 分步录入 -->
        <template v-if="mode === 'wizard'">
          <el-steps :active="step" finish-status="success" align-center class="wizard-steps">
            <el-step title="基础信息" style="cursor: pointer" @click="step = 0" />
            <el-step title="适用条件" style="cursor: pointer" @click="step = 1" />
            <el-step title="处置流程" style="cursor: pointer" @click="step = 2" />
            <el-step title="资源联动" style="cursor: pointer" @click="step = 3" />
            <el-step title="审核发布" style="cursor: pointer" @click="step = 4" />
          </el-steps>

          <el-form label-position="top" class="wizard-body">
            <!-- 1 基础信息 -->
            <el-row v-if="step === 0" :gutter="12">
              <el-col :span="12">
                <el-form-item label="预案名称" required>
                  <el-input v-model="form.planName" maxlength="150" placeholder="如 京石公司恶劣天气专项应急预案" />
                </el-form-item>
              </el-col>
              <el-col :span="6">
                <el-form-item label="预案类型" required>
                  <el-select v-model="form.category" style="width: 100%">
                    <el-option v-for="item in CATEGORIES" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="6">
                <el-form-item label="事件类别" required>
                  <el-select v-model="form.eventType" filterable style="width: 100%">
                    <el-option v-for="item in EVENT_TYPES" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="24">
                <el-form-item label="编制依据文件">
                  <el-select
                    v-model="form.basisDocIds"
                    multiple
                    filterable
                    collapse-tags
                    placeholder="选择参考文件"
                    style="width: 100%"
                  >
                    <el-option
                      v-for="item in basisDocs"
                      :key="item.docId"
                      :label="`${item.title}${item.docNo ? '（' + item.docNo + '）' : ''}`"
                      :value="item.docId"
                    />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="24">
                <el-form-item label="说明">
                  <el-input
                    v-model="form.description"
                    type="textarea"
                    :rows="4"
                    maxlength="600"
                    show-word-limit
                  />
                </el-form-item>
              </el-col>
            </el-row>

            <!-- 2 适用条件 -->
            <el-row v-else-if="step === 1" :gutter="12">
              <el-col :span="8">
                <el-form-item label="适用事件级别（多选）" required>
                  <el-select v-model="form.levels" multiple collapse-tags style="width: 100%">
                    <el-option v-for="item in LEVELS" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="8">
                <el-form-item label="影响程度（多选）">
                  <el-select v-model="form.impacts" multiple collapse-tags style="width: 100%">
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
              <el-col :span="12">
                <el-form-item label="适用路段">
                  <el-select
                    v-model="form.roads"
                    filterable
                    clearable
                    allow-create
                    default-first-option
                    placeholder="选填，留空表示本机构全路段适用"
                    style="width: 100%"
                  >
                    <el-option v-for="item in roadOptions" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="6">
                <el-form-item label="方向">
                  <el-select
                    v-model="form.direction"
                    clearable
                    filterable
                    allow-create
                    style="width: 100%"
                  >
                    <el-option v-for="item in DIRECTIONS" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="6">
                <el-form-item label="管辖区域">
                  <el-select
                    v-model="form.region"
                    filterable
                    clearable
                    allow-create
                    default-first-option
                    placeholder="选填，留空表示本机构全区域适用"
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
                  <el-input v-model="form.envFactors" placeholder="如 大雾,冰雪,暴雨" />
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="关键字（逗号分隔）">
                  <el-input v-model="form.keywords" placeholder="如 雾,能见度,保畅" />
                </el-form-item>
              </el-col>
            </el-row>

            <!-- 3 处置流程 -->
            <template v-else-if="step === 2">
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
                <el-table-column label="时限" width="130">
                  <template #default="{ row }">
                    <el-input v-model="row.duration" placeholder="0—10 分钟" />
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
                <el-table-column label="输出物" width="140">
                  <template #default="{ row }">
                    <el-input v-model="row.output" placeholder="预警确认单" />
                  </template>
                </el-table-column>
                <el-table-column label="标准" min-width="200">
                  <template #default="{ row }">
                    <el-input v-model="row.standard" placeholder="执行标准" />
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
                <el-table-column label="任务" min-width="200">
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
                <el-table-column label="时限" width="140">
                  <template #default="{ row }">
                    <el-input v-model="row.due" placeholder="30 分钟内" />
                  </template>
                </el-table-column>
                <el-table-column label="标准" min-width="200">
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
            </template>

            <!-- 4 资源联动 -->
            <template v-else-if="step === 3">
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
                    <el-input-number v-model="row.qty" :min="0" :precision="2" style="width: 100%" />
                  </template>
                </el-table-column>
                <el-table-column label="单位" width="110">
                  <template #default="{ row }">
                    <el-input v-model="row.unit" placeholder="个 / 套" :disabled="row.materialId != null" />
                  </template>
                </el-table-column>
                <el-table-column label="说明" min-width="220">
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
                <el-table-column label="说明" min-width="220">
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
            </template>

            <!-- 5 审核发布 -->
            <template v-else>
              <el-descriptions :column="2" border size="small">
                <el-descriptions-item
                  v-for="item in summaryRows"
                  :key="item.label"
                  :label="item.label"
                >
                  {{ item.value }}
                </el-descriptions-item>
              </el-descriptions>

              <div class="table-head"><span>流程节点预览</span></div>
              <el-table
                :data="form.nodes.filter((node) => node.name?.trim())"
                size="small"
              >
                <template #empty>
                  <AppEmptyState compact description="暂无节点" />
                </template>
                <el-table-column label="#" width="50" align="center">
                  <template #default="{ $index }">{{ $index + 1 }}</template>
                </el-table-column>
                <el-table-column prop="name" label="节点" min-width="180" />
                <el-table-column prop="duration" label="时限" width="120" />
                <el-table-column prop="owner" label="责任岗位" width="150" />
                <el-table-column prop="output" label="输出物" width="130" />
              </el-table>

              <div class="table-head"><span>物资与人员预览</span></div>
              <el-table
                :data="form.resources.filter((item) => item.name?.trim())"
                size="small"
              >
                <template #empty>
                  <AppEmptyState compact description="暂无联动物资" />
                </template>
                <el-table-column prop="name" label="物资" min-width="180" />
                <el-table-column prop="qty" label="数量" width="90" align="right" />
                <el-table-column prop="unit" label="单位" width="80" />
                <el-table-column prop="note" label="说明" min-width="200" />
              </el-table>
              <el-table
                :data="form.staff.filter((item) => item.role?.trim())"
                size="small"
                class="preview-table"
              >
                <template #empty>
                  <AppEmptyState compact description="暂无人员规则" />
                </template>
                <el-table-column prop="role" label="角色" min-width="160" />
                <el-table-column prop="count" label="人数" width="80" align="right" />
                <el-table-column prop="post" label="岗位" width="130" />
                <el-table-column prop="note" label="说明" min-width="200" />
              </el-table>
            </template>
          </el-form>

          <div class="wizard-footer">
            <el-button v-if="step > 0" @click="prevStep">上一步</el-button>
            <div class="footer-right">
              <el-button
                :loading="submitting"
                :disabled="!canEditCurrent || authStore.readOnly || lockedStatus"
                @click="savePlan(false)"
                >保存草稿</el-button
              >
              <el-button
                v-if="step === 4"
                type="primary"
                :loading="submitting"
                :disabled="!canEditCurrent || !canSubmit || authStore.readOnly || lockedStatus"
                :icon="Check"
                @click="savePlan(true)"
                >保存并提交审核</el-button
              >
              <el-button v-if="step < 4" type="primary" @click="nextStep">下一步</el-button>
            </div>
          </div>
        </template>

        <!-- 模板生成 -->
        <template v-else-if="mode === 'template'">
          <el-alert
            type="info"
            :closable="false"
            show-icon
            title="选择本机构已发布模板并填写适用路段、方向与区域，系统将带入模板流程、任务、物资与人员规则生成初稿。"
          />
          <el-form label-position="top" class="panel-form">
            <el-row :gutter="12">
              <el-col :span="12">
                <el-form-item label="预案模板" required>
                  <el-select
                    v-model="templateForm.templateId"
                    filterable
                    :loading="templateLoading"
                    placeholder="选择本机构已发布模板"
                    style="width: 100%"
                  >
                    <el-option
                      v-for="item in templates"
                      :key="item.templateId"
                      :label="templateOptionLabel(item)"
                      :value="item.templateId"
                      :disabled="!item.canUse"
                    />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="预案名称（留空自动生成）">
                  <el-input v-model="templateForm.planName" placeholder="留空则按模板名称生成预案名称" />
                </el-form-item>
              </el-col>
              <el-col :span="10">
                <el-form-item label="适用路段">
                  <el-input v-model="templateForm.roads" placeholder="留空则沿用模板路段" />
                </el-form-item>
              </el-col>
              <el-col :span="6">
                <el-form-item label="方向">
                  <el-select
                    v-model="templateForm.direction"
                    clearable
                    filterable
                    allow-create
                    style="width: 100%"
                  >
                    <el-option v-for="item in DIRECTIONS" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="8">
                <el-form-item label="管辖区域">
                  <el-input v-model="templateForm.region" placeholder="留空则沿用模板区域" />
                </el-form-item>
              </el-col>
              <template v-if="templatePlaceholders.length">
                <el-col v-for="varKey in templatePlaceholders" :key="varKey" :span="8">
                  <el-form-item :label="`模板变量：${varKey}`">
                    <el-input
                      v-model="templateVarValues[varKey]"
                      :placeholder="`填写「${varKey}」替换值`"
                    />
                  </el-form-item>
                </el-col>
              </template>
            </el-row>
            <div class="form-actions">
              <el-button
                type="primary"
                :loading="submitting"
                :disabled="!canCreate || authStore.readOnly"
                @click="generateFromTemplate"
                >生成预案初稿</el-button
              >
            </div>
            <AppEmptyState
              v-if="!templateLoading && !templates.length"
              description="暂无已发布模板，请先到预案模板发布"
            />
          </el-form>
        </template>

        <!-- 批量生成 -->
        <template v-else>
          <el-alert
            type="info"
            :closable="false"
            show-icon
            title="按路段与方向组合批量生成草稿，已存在的同名同路段同方向预案会自动跳过。"
          />
          <el-form label-position="top" class="panel-form">
            <el-row :gutter="12">
              <el-col :span="12">
                <el-form-item label="预案模板" required>
                  <el-select
                    v-model="batchForm.templateId"
                    filterable
                    :loading="templateLoading"
                    placeholder="选择本机构已发布模板"
                    style="width: 100%"
                  >
                    <el-option
                      v-for="item in templates"
                      :key="item.templateId"
                      :label="templateOptionLabel(item)"
                      :value="item.templateId"
                      :disabled="!item.canUse"
                    />
                  </el-select>
                </el-form-item>
              </el-col>
              <el-col :span="12">
                <el-form-item label="管辖区域">
                  <el-input v-model="batchForm.region" placeholder="留空则沿用模板区域" />
                </el-form-item>
              </el-col>
              <el-col :span="14">
                <el-form-item label="路段（每行一个，或用逗号分隔）" required>
                  <el-input
                    v-model="batchForm.roads"
                    type="textarea"
                    :rows="6"
                    placeholder="G4 京港澳高速 K45—K80&#10;G4 京港澳高速 K80—K120"
                  />
                </el-form-item>
              </el-col>
              <el-col :span="10">
                <el-form-item label="方向（多选，留空默认双向）">
                  <el-select v-model="batchForm.directions" multiple collapse-tags style="width: 100%">
                    <el-option v-for="item in DIRECTIONS" :key="item" :label="item" :value="item" />
                  </el-select>
                </el-form-item>
                <el-form-item label="生成预览">
                  <div class="batch-preview">
                    识别路段 <b>{{ batchRoads.length }}</b> 个 × 方向
                    <b>{{ batchForm.directions.length || 1 }}</b> 个，预计生成
                    <b>{{ batchCount }}</b> 份草稿
                  </div>
                </el-form-item>
              </el-col>
            </el-row>
            <div class="form-actions">
              <el-button
                type="primary"
                :loading="submitting"
                :disabled="!canBatch || authStore.readOnly"
                @click="submitBatch"
                >批量生成</el-button
              >
            </div>
            <el-alert
              v-if="batchResult.length"
              class="result-alert"
              type="success"
              :closable="false"
              show-icon
              :title="`已批量生成 ${batchResult.length} 份预案草稿，请前往预案库查看并提交审核。`"
            >
              <el-button size="small" type="primary" plain @click="router.push('/plan/library')"
                >去预案库审核</el-button
              >
            </el-alert>
          </el-form>
        </template>
      </div>
    </template>
  </section>
</template>

<style scoped>
.plan-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.header-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.page-card {
  padding: 16px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow);
}
.mode-switch {
  margin-bottom: 16px;
}
.no-auth-alert {
  margin-bottom: 12px;
}
.wizard-steps {
  margin-bottom: 20px;
}
.wizard-body {
  min-height: 300px;
}
.table-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 16px 0 8px;
  font-weight: 600;
}
.table-head:first-child {
  margin-top: 0;
}
.wizard-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--line-2);
}
.footer-right {
  display: flex;
  gap: 8px;
  margin-left: auto;
}
.panel-form {
  margin-top: 16px;
}
.form-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 4px;
}
.batch-preview {
  padding: 8px 12px;
  border: 1px dashed var(--line);
  border-radius: var(--r);
  background: var(--hover);
  color: var(--ink-3);
  font-size: 13px;
}
.batch-preview b {
  color: var(--primary);
  font-size: 15px;
}
.result-alert {
  margin-top: 12px;
}
.preview-table {
  margin-top: 8px;
}
.muted {
  color: var(--ink-4);
  font-size: 12px;
}
</style>
