<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowDown, Plus, Search } from '@element-plus/icons-vue'
import {
  addEvalSystem,
  copyEvalSystem,
  deleteEvalSystem,
  disableEvalSystem,
  editEvalSystem,
  getEvalSystem,
  listEvalSystems,
  publishEvalSystem,
} from '@/api/evaluation'
import { useAuthStore } from '@/stores/auth'
import AppPagination from '@/components/common/AppPagination.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import type { EvalGradeOption, EvalIndicator, EvalIndicatorSystem } from '@/types/evaluation'

const authStore = useAuthStore()
const loading = ref(false)
const submitting = ref(false)
const systems = ref<EvalIndicatorSystem[]>([])
const evalType = ref('')
const status = ref('')
const keyword = ref('')
const page = ref(1)
const pageSize = ref(20)

const readOnly = computed(() => authStore.readOnly)
const canEdit = computed(
  () => !readOnly.value && authStore.hasPermission('eval:indicator:edit'),
)

const EVAL_TYPES: Record<string, string> = {
  SYSTEM: '应急体系评估',
  CAPABILITY: '应急能力评估',
  PLAN: '预案评估',
  EFFECT: '处置效果评估',
}
const STATUS_MAP: Record<string, string> = {
  DRAFT: '草稿',
  PUBLISHED: '已发布',
  DISABLED: '已停用',
}
const CYCLE_MAP: Record<string, string> = {
  YEAR: '年度',
  HALF_YEAR: '半年',
  QUARTER: '季度',
}
const SCORE_TYPES = [
  { value: 'MANUAL', label: '人工打分' },
  { value: 'GRADE', label: '按档位判定' },
  { value: 'CHECKLIST', label: '对照检查' },
  { value: 'FORMULA', label: '自动取数' },
]
const CALC_CODES = [
  { value: 'DUTY_ATTEND_RATE', label: '值守出勤率' },
  { value: 'RECORD_ONTIME_RATE', label: '值班记录及时率' },
  { value: 'STAFF_CERT_RATE', label: '救援人员持证率' },
  { value: 'STAFF_SUFFICIENCY', label: '救援人员在岗充足率' },
  { value: 'MATERIAL_WARN_RATE', label: '物资低库存预警率' },
  { value: 'DRILL_COMPLETION_RATE', label: '预案演练完成率' },
  { value: 'CAMERA_ONLINE_RATE', label: '视频巡查点位在线率' },
  { value: 'EQUIPMENT_INTACT_RATE', label: '装备完好率' },
  { value: 'TEAM_ARRIVE_SPEED', label: '队伍到场速度' },
  { value: 'TEAM_COMMAND_TIME', label: '指挥指令响应时长' },
  { value: 'DISPATCH_RESPONSE_TIME', label: '调度响应时长' },
  { value: 'SCHEME_GENERATE_TIME', label: '处置方案生成时长' },
  { value: 'PLAN_RES_GAP_RATE', label: '方案物资缺口率' },
  { value: 'PLAN_DISPOSE_EFFICIENCY', label: '预案处置效率' },
  { value: 'COMPLAINT_SATISFACTION', label: '投诉回访满意度' },
  { value: 'ARRIVE_PUNCTUALITY', label: '到场准点率' },
]
const CALC_CODE_LABELS: Record<string, string> = Object.fromEntries(
  CALC_CODES.map((item) => [item.value, item.label]),
)

/** 自动取数编码中文名：未收录的历史编码原样展示，避免空白 */
function calcCodeLabel(code?: string | null) {
  if (!code) return '—'
  return CALC_CODE_LABELS[code] || code
}

const pagedSystems = computed(() =>
  systems.value.slice((page.value - 1) * pageSize.value, page.value * pageSize.value),
)

onMounted(() => {
  void load()
})

async function load() {
  loading.value = true
  page.value = 1
  try {
    systems.value = await listEvalSystems({
      evalType: evalType.value,
      status: status.value,
      keyword: keyword.value.trim(),
    })
  } catch {
    systems.value = []
  } finally {
    loading.value = false
  }
}

function reset() {
  evalType.value = ''
  status.value = ''
  keyword.value = ''
  void load()
}

function typeLabel(value: string | undefined) {
  return EVAL_TYPES[value || ''] || value || '—'
}

function statusLabel(value: string | undefined) {
  return STATUS_MAP[value || ''] || value || '—'
}

function cycleLabel(value: string | null | undefined) {
  return value ? CYCLE_MAP[value] || value : '—'
}

function isLocal(row: EvalIndicatorSystem) {
  return row.orgId !== 0
}

// ------------------------------------------------------------------ 编辑抽屉
const drawerVisible = ref(false)
const drawerMode = ref<'create' | 'edit' | 'view'>('create')
const draft = ref<EvalIndicatorSystem>(emptySystem())
const selectedNode = ref<EvalIndicator>()
const optionRows = ref<EvalGradeOption[]>([])

function emptySystem(): EvalIndicatorSystem {
  return {
    evalType: 'SYSTEM',
    systemName: '',
    cycleType: 'YEAR',
    status: 'DRAFT',
    description: '',
    dimensions: [
      {
        level: 1,
        indicatorName: '评估维度',
        weight: 100,
        scoreType: 'MANUAL',
        children: [
          {
            level: 2,
            indicatorName: '评估指标',
            weight: 100,
            scoreType: 'MANUAL',
            evidenceRequired: 0,
          },
        ],
      },
    ],
  }
}

function assignLocalId(nodes: EvalIndicator[] | undefined) {
  let seq = 0
  const walk = (list: EvalIndicator[]) => {
    list.forEach((node) => {
      seq += 1
      node.localId = `n${Date.now()}-${seq}`
      if (node.children?.length) walk(node.children)
    })
  }
  if (nodes) walk(nodes)
}

async function openCreate() {
  draft.value = emptySystem()
  assignLocalId(draft.value.dimensions)
  drawerMode.value = 'create'
  selectedNode.value = draft.value.dimensions?.[0]
  syncOptionRows()
  drawerVisible.value = true
}

async function openRow(row: EvalIndicatorSystem, mode: 'edit' | 'view') {
  try {
    const data = await getEvalSystem(row.systemId!)
    data.dimensions = data.dimensions || []
    assignLocalId(data.dimensions)
    draft.value = data
    drawerMode.value = mode
    selectedNode.value = data.dimensions[0]
    syncOptionRows()
    drawerVisible.value = true
  } catch {
    /* request 层提示 */
  }
}

function onNodeClick(data: EvalIndicator) {
  selectedNode.value = data
  syncOptionRows()
}

function parentOf(node: EvalIndicator) {
  for (const dimension of draft.value.dimensions || []) {
    if (dimension === node) return undefined
    if (dimension.children?.includes(node)) return dimension
  }
  return undefined
}

function addDimension() {
  const dimension: EvalIndicator = {
    level: 1,
    indicatorName: '新评估维度',
    weight: 10,
    scoreType: 'MANUAL',
    children: [],
  }
  draft.value.dimensions = draft.value.dimensions || []
  assignLocalId([dimension])
  draft.value.dimensions.push(dimension)
  selectedNode.value = dimension
  syncOptionRows()
}

function addIndicator() {
  if (!selectedNode.value) {
    ElMessage.warning('请先选择维度或指标')
    return
  }
  const dimension =
    selectedNode.value.level === 1 ? selectedNode.value : parentOf(selectedNode.value)
  if (!dimension) return
  const indicator: EvalIndicator = {
    level: 2,
    indicatorName: '新评估指标',
    weight: 10,
    scoreType: 'MANUAL',
    evidenceRequired: 0,
  }
  assignLocalId([indicator])
  dimension.children = dimension.children || []
  dimension.children.push(indicator)
  selectedNode.value = indicator
  syncOptionRows()
}

async function removeNode() {
  const node = selectedNode.value
  if (!node) return
  const confirmed = await ElMessageBox.confirm(
    `确认删除「${node.indicatorName}」？删除后其下级指标一并移除。`,
    '删除指标',
    { type: 'warning', confirmButtonClass: 'el-button--danger' },
  ).catch(() => false)
  if (!confirmed) return
  const parent = parentOf(node)
  if (parent?.children) {
    parent.children = parent.children.filter((item) => item !== node)
  } else {
    draft.value.dimensions = (draft.value.dimensions || []).filter((item) => item !== node)
  }
  selectedNode.value = undefined
  optionRows.value = []
}

function syncOptionRows() {
  optionRows.value = parseOptions(selectedNode.value?.gradeOptions)
}

watch(
  optionRows,
  (rows) => {
    if (!selectedNode.value) return
    selectedNode.value.gradeOptions = rows.length ? JSON.stringify(rows) : null
  },
  { deep: true },
)

function parseOptions(text: string | null | undefined): EvalGradeOption[] {
  if (!text) return []
  try {
    const rows = JSON.parse(text)
    return Array.isArray(rows)
      ? rows.map((item) => ({ name: String(item.name ?? ''), score: Number(item.score ?? 0) }))
      : []
  } catch {
    return []
  }
}

function onScoreTypeChange(value: string) {
  if (!selectedNode.value) return
  if (value === 'GRADE') {
    optionRows.value = [
      { name: '一致', score: 100 },
      { name: '基本一致', score: 80 },
      { name: '部分偏差', score: 60 },
      { name: '不一致', score: 30 },
    ]
  } else if (value === 'CHECKLIST') {
    optionRows.value = [
      { name: '是', score: 100 },
      { name: '部分', score: 60 },
      { name: '否', score: 0 },
    ]
  } else {
    optionRows.value = []
    selectedNode.value.gradeOptions = null
  }
}

function addOption() {
  optionRows.value.push({ name: '', score: 0 })
}

function removeOption(index: number) {
  optionRows.value.splice(index, 1)
}

function cleanNode(node: EvalIndicator): EvalIndicator {
  return {
    level: node.level,
    indicatorName: node.indicatorName?.trim(),
    weight: Number(node.weight ?? 0),
    scoreType: node.scoreType || 'MANUAL',
    calcCode: node.scoreType === 'FORMULA' ? node.calcCode || null : null,
    gradeOptions:
      node.scoreType === 'GRADE' || node.scoreType === 'CHECKLIST'
        ? node.gradeOptions || null
        : null,
    standardDesc: node.standardDesc || null,
    evidenceRequired: node.evidenceRequired ?? 0,
    children: node.level === 1 ? (node.children || []).map(cleanNode) : undefined,
  }
}

async function saveDraft() {
  if (!draft.value.systemName?.trim()) {
    ElMessage.warning('请填写指标体系名称')
    return
  }
  const dimensions = draft.value.dimensions || []
  if (!dimensions.length) {
    ElMessage.warning('至少需要一个评估维度')
    return
  }
  for (const dimension of dimensions) {
    if (!dimension.indicatorName?.trim() || !dimension.children?.length) {
      ElMessage.warning('每个维度需要名称和至少一个指标')
      return
    }
  }
  submitting.value = true
  try {
    const payload: EvalIndicatorSystem = {
      evalType: draft.value.evalType,
      systemName: draft.value.systemName.trim(),
      cycleType: draft.value.cycleType || null,
      gradeConfig: draft.value.gradeConfig || null,
      description: draft.value.description || null,
      dimensions: dimensions.map(cleanNode),
    }
    if (drawerMode.value === 'create') {
      await addEvalSystem(payload)
    } else {
      await editEvalSystem(draft.value.systemId!, payload)
    }
    ElMessage.success('指标体系已保存为草稿')
    drawerVisible.value = false
    await load()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

// ------------------------------------------------------------------ 行操作
async function publish(row: EvalIndicatorSystem) {
  const confirmed = await ElMessageBox.confirm(
    `确认发布「${row.systemName}」？发布后不能修改，需要调整时请复制新版本。`,
    '发布指标体系',
  ).catch(() => false)
  if (!confirmed) return
  try {
    await publishEvalSystem(row.systemId!)
    ElMessage.success('已发布')
    await load()
  } catch {
    /* request 层提示 */
  }
}

async function disable(row: EvalIndicatorSystem) {
  const confirmed = await ElMessageBox.confirm(
    `确认停用「${row.systemName}」？停用后不能用于新的评估任务。`,
    '停用指标体系',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  try {
    await disableEvalSystem(row.systemId!)
    ElMessage.success('已停用')
    await load()
  } catch {
    /* request 层提示 */
  }
}

async function copy(row: EvalIndicatorSystem) {
  try {
    await copyEvalSystem(row.systemId!)
    ElMessage.success('已复制为本机构的草稿')
    await load()
  } catch {
    /* request 层提示 */
  }
}

async function remove(row: EvalIndicatorSystem) {
  const confirmed = await ElMessageBox.confirm(
    `确认删除「${row.systemName}」？删除后无法恢复。`,
    '删除指标体系',
    { type: 'warning', confirmButtonClass: 'el-button--danger' },
  ).catch(() => false)
  if (!confirmed) return
  try {
    await deleteEvalSystem(row.systemId!)
    ElMessage.success('已删除')
    await load()
  } catch {
    /* request 层提示 */
  }
}
watch(
  () => authStore.scopeVersion,
  () => void load(),
)

defineExpose({ load })
</script>

<template>
  <div class="indicator-panel">
    <div class="filter-bar">
      <el-select v-model="evalType" placeholder="全部评估类型" clearable style="width: 150px">
        <el-option v-for="(label, value) in EVAL_TYPES" :key="value" :label="label" :value="value" />
      </el-select>
      <el-select v-model="status" placeholder="全部状态" clearable style="width: 130px">
        <el-option label="草稿" value="DRAFT" />
        <el-option label="已发布" value="PUBLISHED" />
        <el-option label="已停用" value="DISABLED" />
      </el-select>
      <el-input
        v-model="keyword"
        placeholder="体系名称 / 说明"
        clearable
        style="width: 220px"
        @keyup.enter="load"
      />
      <el-button type="primary" plain :icon="Search" @click="load">查询</el-button>
      <el-button @click="reset">重置</el-button>
      <div class="filter-right">
        <el-button v-if="canEdit" type="primary" :icon="Plus" @click="openCreate"
          >新增指标体系</el-button
        >
      </div>
    </div>

    <el-table v-loading="loading" :data="pagedSystems" size="small" row-key="systemId" empty-text="暂无指标体系">
      <el-table-column label="评估类型" width="130">
        <template #default="{ row }">{{ typeLabel(row.evalType) }}</template>
      </el-table-column>
      <el-table-column prop="systemName" label="指标体系" min-width="240" show-overflow-tooltip />
      <el-table-column label="版本" width="70" align="center">
        <template #default="{ row }">V{{ row.versionNo }}</template>
      </el-table-column>
      <el-table-column label="周期" width="80" align="center">
        <template #default="{ row }">{{ cycleLabel(row.cycleType) }}</template>
      </el-table-column>
      <el-table-column label="状态" width="90" align="center">
        <template #default="{ row }">
          <AppStatusTag :status="statusLabel(row.status)" />
        </template>
      </el-table-column>
      <el-table-column label="来源" width="80" align="center">
        <template #default="{ row }">{{ isLocal(row) ? '本单位' : '全局' }}</template>
      </el-table-column>
      <el-table-column label="操作" width="190" fixed="right">
        <template #default="{ row }">
          <el-button link type="primary" @click="openRow(row, 'view')">查看</el-button>
          <el-button
            v-if="canEdit && isLocal(row) && row.status === 'DRAFT'"
            link
            type="primary"
            @click="openRow(row, 'edit')"
            >编辑</el-button
          >
          <el-dropdown v-if="canEdit" trigger="click">
            <el-button link type="primary">更多<el-icon><ArrowDown /></el-icon></el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item
                  v-if="isLocal(row) && row.status === 'DRAFT'"
                  @click="publish(row)"
                  >发布</el-dropdown-item
                >
                <el-dropdown-item
                  v-if="isLocal(row) && row.status === 'PUBLISHED'"
                  @click="disable(row)"
                  >停用</el-dropdown-item
                >
                <el-dropdown-item @click="copy(row)">复制为本单位版本</el-dropdown-item>
                <el-dropdown-item
                  v-if="isLocal(row) && row.status === 'DRAFT'"
                  divided
                  @click="remove(row)"
                  >删除</el-dropdown-item
                >
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </template>
      </el-table-column>
    </el-table>

    <AppPagination v-model:page="page" v-model:page-size="pageSize" :total="systems.length" />

    <!-- 编辑抽屉 -->
    <el-drawer
      v-model="drawerVisible"
      :title="
        drawerMode === 'create'
          ? '新增指标体系'
          : drawerMode === 'edit'
            ? '编辑指标体系'
            : '查看指标体系'
      "
      size="var(--drawer-lg)"
      :close-on-click-modal="false"
    >
      <div class="drawer-head">
        <el-form label-position="top" class="head-form">
          <el-row :gutter="16">
            <el-col :span="8">
              <el-form-item label="评估类型" required>
                <el-select v-model="draft.evalType" :disabled="drawerMode !== 'create'" style="width: 100%">
                  <el-option
                    v-for="(label, value) in EVAL_TYPES"
                    :key="value"
                    :label="label"
                    :value="value"
                  />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col :span="10">
              <el-form-item label="体系名称" required>
                <el-input v-model="draft.systemName" maxlength="100" :disabled="drawerMode === 'view'" />
              </el-form-item>
            </el-col>
            <el-col :span="6">
              <el-form-item label="适用周期">
                <el-select
                  v-model="draft.cycleType"
                  clearable
                  style="width: 100%"
                  :disabled="drawerMode === 'view'"
                >
                  <el-option label="年度" value="YEAR" />
                  <el-option label="半年" value="HALF_YEAR" />
                  <el-option label="季度" value="QUARTER" />
                </el-select>
              </el-form-item>
            </el-col>
            <el-col :span="24">
              <el-form-item label="说明">
                <el-input
                  v-model="draft.description"
                  type="textarea"
                  :rows="2"
                  maxlength="500"
                  :disabled="drawerMode === 'view'"
                />
              </el-form-item>
            </el-col>
          </el-row>
        </el-form>
      </div>

      <div class="drawer-body">
        <aside class="tree-pane">
          <div class="tree-head">
            <span>维度与指标</span>
            <div v-if="drawerMode !== 'view'" class="tree-actions">
              <el-button link type="primary" @click="addDimension">加维度</el-button>
              <el-button link type="primary" @click="addIndicator">加指标</el-button>
              <el-button link type="danger" @click="removeNode">删除</el-button>
            </div>
          </div>
          <el-tree
            :data="draft.dimensions"
            node-key="localId"
            :props="{ label: 'indicatorName', children: 'children' }"
            default-expand-all
            highlight-current
            :expand-on-click-node="false"
            @node-click="onNodeClick"
          />
        </aside>

        <section class="form-pane">
          <template v-if="selectedNode">
            <el-form label-position="top">
              <el-row :gutter="16">
                <el-col :span="14">
                  <el-form-item :label="selectedNode.level === 1 ? '维度名称' : '指标名称'" required>
                    <el-input
                      v-model="selectedNode.indicatorName"
                      maxlength="100"
                      :disabled="drawerMode === 'view'"
                    />
                  </el-form-item>
                </el-col>
                <el-col :span="10">
                  <el-form-item label="权重">
                    <el-input-number
                      v-model="selectedNode.weight"
                      :min="0"
                      :precision="2"
                      style="width: 100%"
                      :disabled="drawerMode === 'view'"
                    />
                  </el-form-item>
                </el-col>
              </el-row>
              <template v-if="selectedNode.level === 2">
                <el-row :gutter="16">
                  <el-col :span="12">
                    <el-form-item label="评分方式">
                      <el-select
                        v-model="selectedNode.scoreType"
                        style="width: 100%"
                        :disabled="drawerMode === 'view'"
                        @change="onScoreTypeChange"
                      >
                        <el-option
                          v-for="item in SCORE_TYPES"
                          :key="item.value"
                          :label="item.label"
                          :value="item.value"
                        />
                      </el-select>
                    </el-form-item>
                  </el-col>
                  <el-col :span="12">
                    <el-form-item label="自动取数编码">
                      <el-select
                        v-model="selectedNode.calcCode"
                        clearable
                        filterable
                        placeholder="评分方式为自动取数时必选"
                        style="width: 100%"
                        :disabled="drawerMode === 'view' || selectedNode.scoreType !== 'FORMULA'"
                      >
                        <el-option
                          v-for="item in CALC_CODES"
                          :key="item.value"
                          :label="calcCodeLabel(item.value)"
                          :value="item.value"
                        >
                          <span>{{ item.label }}</span>
                          <small class="calc-code-hint">{{ item.value }}</small>
                        </el-option>
                      </el-select>
                    </el-form-item>
                  </el-col>
                </el-row>
                <el-form-item
                  v-if="selectedNode.scoreType === 'GRADE' || selectedNode.scoreType === 'CHECKLIST'"
                  label="档位设置"
                  required
                >
                  <div class="option-list">
                    <div v-for="(option, index) in optionRows" :key="index" class="option-row">
                      <el-input
                        v-model="option.name"
                        placeholder="档位名称"
                        :disabled="drawerMode === 'view'"
                      />
                      <el-input-number
                        v-model="option.score"
                        :min="0"
                        :max="100"
                        :precision="1"
                        :disabled="drawerMode === 'view'"
                      />
                      <el-button
                        v-if="drawerMode !== 'view'"
                        link
                        type="danger"
                        @click="removeOption(index)"
                        >删除</el-button
                      >
                    </div>
                    <el-button
                      v-if="drawerMode !== 'view'"
                      link
                      type="primary"
                      @click="addOption"
                      >添加档位</el-button
                    >
                  </div>
                </el-form-item>
                <el-form-item label="是否必须上传佐证材料">
                  <el-switch
                    v-model="selectedNode.evidenceRequired"
                    :active-value="1"
                    :inactive-value="0"
                    :disabled="drawerMode === 'view'"
                  />
                </el-form-item>
              </template>
              <el-form-item label="评分标准">
                <el-input
                  v-model="selectedNode.standardDesc"
                  type="textarea"
                  :rows="3"
                  maxlength="500"
                  :disabled="drawerMode === 'view'"
                />
              </el-form-item>
            </el-form>
          </template>
          <el-empty v-else description="请选择左侧维度或指标" :image-size="80" />
        </section>
      </div>

      <template #footer>
        <el-button @click="drawerVisible = false">关闭</el-button>
        <el-button
          v-if="drawerMode !== 'view'"
          type="primary"
          :loading="submitting"
          @click="saveDraft"
          >保存草稿</el-button
        >
      </template>
    </el-drawer>
  </div>
</template>

<style scoped>
.calc-code-hint {
  margin-left: 8px;
  color: var(--text-muted);
  font-size: 12px;
}

.filter-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.filter-right {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-left: auto;
}
.drawer-head {
  padding-bottom: 8px;
  border-bottom: 1px solid var(--border-light);
}
.head-form :deep(.el-form-item) {
  margin-bottom: 12px;
}
.drawer-body {
  display: flex;
  gap: 16px;
  min-height: 420px;
}
.tree-pane {
  width: 300px;
  flex-shrink: 0;
  padding: 12px;
  border: 1px solid var(--border-light);
  border-radius: 8px;
  background: var(--bg-subtle);
}
.tree-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--text-secondary);
}
.tree-actions {
  display: flex;
  gap: 4px;
}
.form-pane {
  flex: 1;
  min-width: 0;
  padding: 12px 4px;
}
.option-list {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.option-row {
  display: grid;
  grid-template-columns: 1fr 160px 48px;
  gap: 8px;
  align-items: center;
}
</style>
