<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Delete, Plus } from '@element-plus/icons-vue'
import {
  addEvalStrategy,
  deleteEvalStrategy,
  disableEvalStrategy,
  editEvalStrategy,
  enableEvalStrategy,
  getEvalObjects,
  getEvalStrategyDiff,
  listEvalStrategies,
} from '@/api/evaluation'
import { useAuthStore } from '@/stores/auth'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import EvaluationWorkspace from './EvaluationWorkspace.vue'
import {
  SCENARIO_OPTIONS,
  STRATEGY_STATUS_LABELS,
  amountText,
  statusTone,
} from '@/utils/evaluation'
import type {
  EvalObject,
  EvalStrategy,
  EvalStrategyDiff,
  EvalStrategyRequest,
} from '@/types/evaluation'

const authStore = useAuthStore()
const canEdit = computed(() => !authStore.readOnly && authStore.hasPermission('eval:strategy:edit'))

const loading = ref(false)
const saving = ref(false)
const filterScenario = ref('')
const strategies = ref<EvalStrategy[]>([])
const selectedId = ref<number>()
const diff = ref<EvalStrategyDiff | null>(null)
const plans = ref<EvalObject[]>([])

const form = reactive({
  name: '',
  scenarioCategory: '',
  description: '',
  linkedPlanId: undefined as number | undefined,
  arrive: undefined as number | undefined,
  recover: undefined as number | undefined,
  range: undefined as number | undefined,
  cost: undefined as number | undefined,
})

const selected = computed(() => strategies.value.find((item) => item.strategyId === selectedId.value))
// 草稿与停用状态均可编辑；启用中需先停用
const formEditable = computed(() => canEdit.value && (!selected.value || selected.value.status !== 'ACTIVE'))

onMounted(async () => {
  await Promise.all([load(), loadPlans()])
})

watch(
  () => authStore.scopeVersion,
  () => {
    // 切换机构先清空表单与差异分析，列表返回为空时保持新建态，杜绝残留旧机构策略
    newStrategy()
    void Promise.all([load(), loadPlans()])
  },
)

async function loadPlans() {
  try {
    plans.value = await getEvalObjects('PLAN')
  } catch {
    plans.value = []
  }
}

async function load() {
  loading.value = true
  try {
    strategies.value = await listEvalStrategies({
      scenarioCategory: filterScenario.value || undefined,
    })
    if (!strategies.value.length) {
      newStrategy()
      return
    }
    if (!selectedId.value) {
      selectStrategy(strategies.value[0])
      return
    }
    const current = strategies.value.find((item) => item.strategyId === selectedId.value)
    selectStrategy(current ?? strategies.value[0])
  } catch {
    strategies.value = []
    newStrategy()
  } finally {
    loading.value = false
  }
}

function metricValue(strategy: EvalStrategy, code: string) {
  const item = strategy.preMetricList?.find((row) => row.code === code)
  const value = item?.expected
  return value === null || value === undefined || value === '' ? undefined : Number(value)
}

function selectStrategy(strategy: EvalStrategy) {
  selectedId.value = strategy.strategyId
  form.name = strategy.name
  form.scenarioCategory = strategy.scenarioCategory ?? ''
  form.description = strategy.description ?? ''
  form.linkedPlanId = strategy.linkedPlanId ?? undefined
  form.arrive = metricValue(strategy, 'ARRIVE')
  form.recover = metricValue(strategy, 'RECOVER')
  form.range = metricValue(strategy, 'RANGE')
  form.cost = metricValue(strategy, 'COST')
  diff.value = null
  void loadDiff()
}

async function loadDiff() {
  if (!selectedId.value) {
    diff.value = null
    return
  }
  try {
    diff.value = await getEvalStrategyDiff(selectedId.value)
  } catch {
    diff.value = null
  }
}

function newStrategy() {
  selectedId.value = undefined
  form.name = ''
  form.scenarioCategory = ''
  form.description = ''
  form.linkedPlanId = undefined
  form.arrive = undefined
  form.recover = undefined
  form.range = undefined
  form.cost = undefined
  diff.value = null
}

function payload(): EvalStrategyRequest {
  return {
    name: form.name,
    scenarioCategory: form.scenarioCategory || null,
    description: form.description || null,
    linkedPlanId: form.linkedPlanId ?? null,
    preMetrics: [
      { code: 'ARRIVE', expected: form.arrive ?? null },
      { code: 'RECOVER', expected: form.recover ?? null },
      { code: 'RANGE', expected: form.range ?? null },
      { code: 'COST', expected: form.cost ?? null },
    ],
  }
}

async function save() {
  if (!form.name.trim()) {
    ElMessage.warning('请填写策略名称')
    return
  }
  saving.value = true
  try {
    if (selectedId.value) {
      await editEvalStrategy(selectedId.value, payload())
      ElMessage.success('策略已保存')
    } else {
      const id = await addEvalStrategy(payload())
      selectedId.value = id
      ElMessage.success('策略已新建')
    }
    await load()
  } catch {
    /* request 层提示 */
  } finally {
    saving.value = false
  }
}

async function enable() {
  if (!selectedId.value) return
  try {
    await enableEvalStrategy(selectedId.value)
    ElMessage.success('策略已启用')
    await load()
  } catch {
    /* request 层提示 */
  }
}

async function disable() {
  if (!selectedId.value) return
  try {
    await disableEvalStrategy(selectedId.value)
    ElMessage.success('策略已停用')
    await load()
  } catch {
    /* request 层提示 */
  }
}

async function remove() {
  if (!selectedId.value) return
  const confirmed = await ElMessageBox.confirm(`确认删除策略「${form.name}」？`, '删除策略', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteEvalStrategy(selectedId.value)
    ElMessage.success('策略已删除')
    newStrategy()
    await load()
  } catch {
    /* request 层提示 */
  }
}

</script>

<template>
  <EvaluationWorkspace aside-title="策略列表" :loading="loading" width="280px">
    <template #aside-actions>
      <el-button
        v-if="canEdit"
        :icon="Plus"
        size="small"
        type="primary"
        @click="newStrategy"
      >
        新建
      </el-button>
    </template>
    <template #list>
      <div class="strategy-filter">
        <el-select
          v-model="filterScenario"
          clearable
          size="small"
          placeholder="按适用场景筛选"
          style="width: 100%"
          @change="load"
        >
          <el-option
            v-for="item in SCENARIO_OPTIONS"
            :key="item"
            :label="item"
            :value="item"
          />
        </el-select>
      </div>
      <div
        v-for="item in strategies"
        :key="item.strategyId"
        class="strategy-item"
        :class="{ 'is-active': item.strategyId === selectedId }"
        @click="selectStrategy(item)"
      >
        <div class="strategy-item__title">
          <span>{{ item.name }}</span>
          <AppStatusTag
            :status="STRATEGY_STATUS_LABELS[item.status] || item.status"
            :type="statusTone(item.status)"
          />
        </div>
        <div class="strategy-item__meta">
          {{ item.scenarioCategory || '未设置场景' }}
          <span v-if="item.linkedPlanName">· {{ item.linkedPlanName }}</span>
        </div>
      </div>
      <AppEmptyState v-if="!loading && !strategies.length" description="暂无策略" />
    </template>

    <div class="strategy-main">
      <div class="strategy-toolbar">
        <span class="section-title">{{ selectedId ? '策略详情' : '新建策略' }}</span>
        <div class="strategy-actions">
          <el-button v-if="formEditable" type="primary" :loading="saving" @click="save">保存</el-button>
          <el-button
            v-if="canEdit && selected && selected.status !== 'ACTIVE'"
            @click="enable"
          >
            启用
          </el-button>
          <el-button
            v-if="canEdit && selected && selected.status === 'ACTIVE'"
            @click="disable"
          >
            停用
          </el-button>
          <el-button
            v-if="canEdit && selected && selected.status !== 'ACTIVE'"
            :icon="Delete"
            type="danger"
            plain
            @click="remove"
          >
            删除
          </el-button>
        </div>
      </div>

      <el-form label-position="top" class="strategy-form">
        <div class="form-grid">
          <el-form-item label="策略名称" required>
            <el-input v-model="form.name" maxlength="100" :disabled="!formEditable" />
          </el-form-item>
          <el-form-item label="适用场景">
            <el-select v-model="form.scenarioCategory" clearable style="width: 100%" :disabled="!formEditable">
              <el-option
                v-for="item in SCENARIO_OPTIONS"
                :key="item"
                :label="item"
                :value="item"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="关联预案">
            <el-select
              v-model="form.linkedPlanId"
              clearable
              filterable
              style="width: 100%"
              :disabled="!formEditable"
            >
              <el-option
                v-for="plan in plans"
                :key="plan.objectId"
                :label="plan.name"
                :value="plan.objectId"
              />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item label="策略说明">
          <el-input
            v-model="form.description"
            type="textarea"
            :rows="2"
            maxlength="1000"
            show-word-limit
            :disabled="!formEditable"
          />
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="预计到场时长（分钟）">
            <el-input-number v-model="form.arrive" :min="0" :precision="1" style="width: 100%" :disabled="!formEditable" />
          </el-form-item>
          <el-form-item label="预计恢复通行时长（分钟）">
            <el-input-number v-model="form.recover" :min="0" :precision="1" style="width: 100%" :disabled="!formEditable" />
          </el-form-item>
          <el-form-item label="预计影响范围（公里）">
            <el-input-number v-model="form.range" :min="0" :precision="1" style="width: 100%" :disabled="!formEditable" />
          </el-form-item>
          <el-form-item label="预计处置成本（万元）">
            <el-input-number v-model="form.cost" :min="0" :precision="2" style="width: 100%" :disabled="!formEditable" />
          </el-form-item>
        </div>
      </el-form>

      <div class="diff-section">
        <div class="diff-head">
          <div class="section-title">效果差异分析</div>
          <div v-if="selected?.activatedAt || diff?.matchMode" class="diff-meta">
            <span v-if="selected?.activatedAt">生效时间：{{ selected.activatedAt }}</span>
            <span v-if="diff?.matchMode">
              匹配方式：{{ diff.matchMode === 'SCENARIO' ? '按适用场景' : '按关联预案' }}
            </span>
          </div>
        </div>
        <el-alert
          v-if="diff?.message"
          type="info"
          :closable="false"
          show-icon
          :title="diff.message"
          class="diff-alert"
        />
        <el-table v-if="diff && !diff.message" :data="diff.rows" size="small">
          <el-table-column prop="name" label="指标" min-width="140" />
          <el-table-column label="预评估的预期值" width="150" align="right">
            <template #default="{ row }">{{ amountText(row.expected, row.code === 'COST' ? 2 : 1) }}</template>
          </el-table-column>
          <el-table-column label="实际平均值" width="150" align="right">
            <template #default="{ row }">{{ amountText(row.actual, row.code === 'COST' ? 2 : 1) }}</template>
          </el-table-column>
          <el-table-column label="差异" width="130" align="right">
            <template #default="{ row }">
              <span :class="{ 'diff-up': (row.diff ?? 0) > 0, 'diff-down': (row.diff ?? 0) < 0 }">
                {{ row.diff === null ? '—' : `${row.diff > 0 ? '+' : ''}${amountText(row.diff, row.code === 'COST' ? 2 : 1)}` }}
              </span>
            </template>
          </el-table-column>
          <el-table-column prop="unit" label="单位" width="80" align="center" />
          <el-table-column prop="sampleCount" label="样本数" width="90" align="center" />
        </el-table>
      </div>
    </div>
  </EvaluationWorkspace>
</template>

<style scoped>
.strategy-item {
  padding: 10px 12px;
  border-radius: var(--r-sm);
  cursor: pointer;
}

.strategy-item:hover {
  background: var(--bg-hover);
}

.strategy-item.is-active {
  background: var(--primary-soft);
}

.strategy-item__title {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--text-primary);
  font-size: 13px;
  font-weight: 500;
}

.strategy-item__meta {
  margin-top: 4px;
  color: var(--text-muted);
  font-size: 12px;
}

.strategy-main {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.strategy-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.strategy-actions {
  display: flex;
  gap: 8px;
}

.section-title {
  color: var(--text-primary);
  font-size: 15px;
  font-weight: 600;
}

.strategy-form {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}

.diff-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.diff-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.diff-meta {
  display: flex;
  gap: 12px;
  color: var(--text-muted);
  font-size: 12px;
}

.strategy-filter {
  padding: 0 0 8px;
}

.diff-alert {
  margin-top: 4px;
}

.diff-up {
  color: var(--danger);
}

.diff-down {
  color: var(--success);
}

@media (max-width: 900px) {
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
