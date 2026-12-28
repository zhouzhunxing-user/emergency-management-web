<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Refresh, Search } from '@element-plus/icons-vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppKpiStrip from '@/components/common/AppKpiStrip.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppSkeleton from '@/components/common/AppSkeleton.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import { getEvalOverview } from '@/api/evaluation'
import { useAuthStore } from '@/stores/auth'
import { EVAL_TYPE_LABELS, scoreText } from '@/utils/evaluation'
import { buildEvalPeriodOptions } from '@/utils/evalPeriod'
import type { EvalOverview } from '@/types/evaluation'

const router = useRouter()
const authStore = useAuthStore()
const readOnly = computed(() => authStore.readOnly)

const periodOptions = buildEvalPeriodOptions()
const filter = reactive({ period: '' })
const loading = ref(false)
const overview = ref<EvalOverview | null>(null)
/** 首次加载且尚无总览数据时展示骨架屏；筛选查询保留旧数据，仅按钮走 loading */
const showSkeleton = computed(() => loading.value && !overview.value)

/** 灾害损失卡片数据：直接消费后端聚合的已核定任务数与损失总额（万元） */
const lossSummary = computed<{ confirmed: number; total: number | null }>(() => {
  if (!canOpenType('LOSS')) {
    return { confirmed: 0, total: null }
  }
  return {
    confirmed: overview.value?.lossConfirmed ?? 0,
    total: overview.value?.lossTotalAmount ?? null,
  }
})

const typeOrder = ['SYSTEM', 'CAPABILITY', 'PLAN', 'EFFECT', 'LOSS']

const kpiItems = computed(() => {
  const improvement = overview.value?.improvementSummary
  return [
    { label: '已闭环事件', value: overview.value?.closedEvents ?? 0 },
    { label: '应评估事件', value: overview.value?.shouldEvaluate ?? 0 },
    {
      label: '处置效果覆盖率',
      value:
        overview.value?.coverageRate === null || overview.value?.coverageRate === undefined
          ? '—'
          : `${overview.value.coverageRate}%`,
      tone: 'primary' as const,
    },
    {
      label: '平均评估得分',
      value:
        overview.value?.avgScore === null || overview.value?.avgScore === undefined
          ? '—'
          : Number(overview.value.avgScore).toFixed(1),
      tone: 'success' as const,
    },
    {
      label: '改进整改闭环率',
      value:
        improvement?.closureRate === null || improvement?.closureRate === undefined
          ? '—'
          : `${improvement.closureRate}%`,
      tone: 'success' as const,
      hint: improvement
        ? `已完成 ${improvement.completed} / ${improvement.total}，逾期 ${improvement.overdue}`
        : '暂无转办整改任务',
    },
    { label: '逾期任务', value: overview.value?.overdue ?? 0, tone: 'danger' as const },
  ]
})

/** 各评估子页对应的菜单权限，未授权时不允许跳转，避免点开即 403。 */
const TARGET_PERMISSIONS: Record<string, string> = {
  SYSTEM: 'emg:evaluation:system:list',
  CAPABILITY: 'emg:evaluation:capability:list',
  PLAN: 'emg:evaluation:plan:list',
  EFFECT: 'emg:evaluation:effect:list',
  LOSS: 'emg:evaluation:loss:list',
}

function canOpenType(evalType: string) {
  const permission = TARGET_PERMISSIONS[evalType]
  return !permission || authStore.hasPermission(permission)
}

function taskPathForType(evalType: string) {
  return (
    {
      SYSTEM: '/evaluation/system',
      CAPABILITY: '/evaluation/capability',
      PLAN: '/evaluation/plan',
      EFFECT: '/evaluation/effect',
      LOSS: '/evaluation/loss',
    }[evalType] || '/evaluation/overview'
  )
}

onMounted(() => void load())

watch(
  () => authStore.scopeVersion,
  () => void load(),
)

async function load() {
  loading.value = true
  try {
    overview.value = await getEvalOverview(filter.period || undefined)
  } catch {
    overview.value = null
  } finally {
    loading.value = false
  }
}

function reset() {
  filter.period = ''
  void load()
}
</script>

<template>
  <section class="eval-page app-page--scroll">
    <AppPageHeader title="评估总览" />

    <ReadOnlyAlert v-if="readOnly" />

    <section class="page-card overview-board">
      <div class="overview-board__filter">
        <AppFilterBar actions-end>
          <el-select v-model="filter.period" placeholder="评估期间">
            <el-option label="全部期间" value="" />
            <el-option
              v-for="item in periodOptions"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
          <template #actions>
            <el-button type="primary" :icon="Search" :loading="loading" @click="load">查询</el-button>
            <el-button @click="reset">重置</el-button>
            <el-button :icon="Refresh" :loading="loading" circle title="刷新" aria-label="刷新" @click="load" />
          </template>
        </AppFilterBar>
      </div>

      <!-- 筛选区常驻，仅指标与卡片区在首次加载时切换为骨架屏 -->
      <template v-if="showSkeleton">
        <div class="overview-board__skeleton">
          <AppSkeleton variant="kpi" :rows="6" />
          <AppSkeleton variant="card" :rows="3" />
        </div>
      </template>

      <template v-else>
        <AppKpiStrip compact :items="kpiItems" class="overview-kpi-strip" />

        <div class="type-cards">
          <div
            v-for="type in typeOrder"
            :key="type"
            class="type-card"
            :class="{ 'is-disabled': !canOpenType(type) }"
            @click="canOpenType(type) && router.push(taskPathForType(type))"
          >
            <div class="type-card__info">
              <div class="type-card__name">{{ EVAL_TYPE_LABELS[type] }}</div>
              <div class="type-card__meta">
                <template v-if="type === 'LOSS'">
                  损失 {{ lossSummary.total == null ? '暂无核定' : `${lossSummary.total.toFixed(2)} 万` }}
                </template>
                <template v-else>已评估 {{ overview?.byType?.[type] ?? 0 }} 条</template>
              </div>
            </div>
            <div
              class="type-card__value"
              :class="{
                'is-muted':
                  type === 'LOSS'
                    ? lossSummary.confirmed === 0
                    : scoreText(overview?.byTypeAvg?.[type]) === '—',
              }"
            >
              <template v-if="type === 'LOSS'">
                {{ lossSummary.confirmed }}<small> 条</small>
              </template>
              <template v-else>{{ scoreText(overview?.byTypeAvg?.[type]) }}</template>
            </div>
          </div>
        </div>
      </template>
    </section>

    <div v-if="!showSkeleton && (overview?.orgRankings?.length || 0) > 1" class="page-card">
      <div class="section-head">
        <span>分机构评估对比排行</span>
        <span class="muted">按评估均分倒序（无分机构排后），含下级视角自然展开</span>
      </div>
      <el-table v-loading="loading" :data="overview?.orgRankings || []" size="small">
        <el-table-column prop="orgName" label="机构" min-width="180" show-overflow-tooltip />
        <el-table-column prop="total" label="任务数" width="90" align="right" />
        <el-table-column prop="completed" label="已完成" width="90" align="right" />
        <el-table-column label="完成率" width="100" align="right">
          <template #default="{ row }">{{
            row.completionRate == null ? '—' : `${row.completionRate}%`
          }}</template>
        </el-table-column>
        <el-table-column label="均分" width="90" align="right">
          <template #default="{ row }">{{ scoreText(row.avgScore) }}</template>
        </el-table-column>
        <el-table-column label="逾期数" width="90" align="right">
          <template #default="{ row }">
            <span :class="{ 'text-danger': row.overdue > 0 }">{{ row.overdue }}</span>
          </template>
        </el-table-column>
        <template #empty>
          <AppEmptyState compact description="暂无分机构评估数据" />
        </template>
      </el-table>
    </div>
  </section>
</template>

<style scoped>
.eval-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.overview-board {
  padding: 0;
  overflow: hidden;
}

.overview-board__filter {
  padding: 8px 14px;
  border-bottom: 1px solid var(--line-3);
}

/* 查询 / 重置作为一组整体右对齐，避免重置按钮单独掉行到左侧 */
.overview-board__filter :deep(.app-filter-bar__actions) {
  margin-left: auto;
}

/* 概览看板内骨架：去掉独立卡片投影，与看板容器融为一体 */
.overview-board__skeleton {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px 14px;
}

.overview-board__skeleton :deep(.sk-kpi),
.overview-board__skeleton :deep(.sk-card) {
  box-shadow: none;
}

.overview-kpi-strip {
  border: 0;
  border-bottom: 1px solid var(--line-3);
  border-radius: 0;
  box-shadow: none;
}

.type-cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 1px;
  background: var(--line-3);
}

.type-card.is-disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

.type-card {
  display: flex;
  min-height: 50px;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 14px;
  background: #fff;
  cursor: pointer;
  transition: background-color 0.14s ease;
}

.type-card:hover {
  background: var(--hover);
}

.type-card__info {
  min-width: 0;
}

.type-card__name {
  color: var(--ink-2);
  font-size: 12.5px;
  font-weight: 500;
  line-height: 18px;
}

.type-card__value {
  flex: none;
  color: var(--ink);
  font-family: var(--num-font);
  font-size: 18px;
  font-weight: 700;
  line-height: 22px;
  font-variant-numeric: tabular-nums;
}

.type-card__value.is-muted {
  color: var(--ink-4);
  font-weight: 600;
}

.type-card__value small {
  font-size: 11.5px;
  font-weight: 500;
}

.text-danger {
  color: var(--danger);
  font-weight: 600;
}

.type-card__meta {
  color: var(--ink-4);
  font-size: 11.5px;
  line-height: 16px;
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
</style>
