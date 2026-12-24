<script setup lang="ts">
import { ref } from 'vue'
import EvalEvidenceDialog from './EvalEvidenceDialog.vue'
import { parseGradeOptions, scoreText } from '@/utils/evaluation'
import type { EvalIndicatorNode, EvalScore } from '@/types/evaluation'

withDefaults(
  defineProps<{
    dimensions: EvalIndicatorNode[]
    editable: boolean
    showTarget?: boolean
  }>(),
  {
    showTarget: false,
  },
)

const emit = defineEmits<{ change: []; 'evidence-changed': [scoreId?: number] }>()

/** 佐证材料计数（由父级 detail 回填，上传/删除后本地同步刷新）。 */
const evidenceCounts = ref<Record<number, number>>({})

function evidenceCountOf(row: EvalIndicatorNode) {
  const scoreId = row.score?.scoreId
  if (scoreId && evidenceCounts.value[scoreId] !== undefined) {
    return evidenceCounts.value[scoreId]
  }
  return row.score?.evidenceCount ?? 0
}

const evidenceVisible = ref(false)
const evidenceScoreId = ref<number>()
const evidenceName = ref('')

/** 佐证材料弹窗回传真实附件总数：上传与删除都以弹窗侧 count 为准，杜绝删除反而 +1。 */
function onEvidenceChanged(count: number) {
  const scoreId = evidenceScoreId.value
  if (scoreId) {
    evidenceCounts.value[scoreId] = count
    emit('evidence-changed', scoreId)
    return
  }
  emit('evidence-changed')
}

function ensureScore(indicator: EvalIndicatorNode): EvalScore {
  if (!indicator.score) {
    indicator.score = {
      indicatorId: indicator.indicatorId,
      manualFlag: 0,
      notApplicable: 0,
    }
  }
  return indicator.score
}

function setScore(indicator: EvalIndicatorNode, value: number | undefined | null) {
  ensureScore(indicator).score = typeof value === 'number' ? value : null
  emit('change')
}

function setText(
  indicator: EvalIndicatorNode,
  field: 'remark' | 'naReason' | 'overrideReason',
  value: string,
) {
  ensureScore(indicator)[field] = value
  emit('change')
}

function applyGrade(indicator: EvalIndicatorNode, label: string) {
  const score = ensureScore(indicator)
  score.gradeLabel = label
  const option = parseGradeOptions(indicator.gradeOptions).find((item) => item.name === label)
  score.score = option?.score ?? null
  emit('change')
}

/** 清单类档位：优先读指标 gradeOptions，空则兜底 是/部分/否。 */
function checklistOptions(indicator: EvalIndicatorNode) {
  const options = parseGradeOptions(indicator.gradeOptions)
  if (options.length) return options
  return [
    { name: '是', score: 100 },
    { name: '部分', score: 60 },
    { name: '否', score: 0 },
  ]
}

function applyChecklist(indicator: EvalIndicatorNode, label: string | number | boolean | undefined) {
  const score = ensureScore(indicator)
  const text = String(label ?? '')
  score.gradeLabel = text
  const hit = checklistOptions(indicator).find((item) => item.name === text)
  score.score = hit?.score ?? null
  emit('change')
}

function toManual(indicator: EvalIndicatorNode) {
  const score = ensureScore(indicator)
  score.manualFlag = 1
  if (score.score === null || score.score === undefined) {
    score.score = score.autoScore ?? null
  }
  emit('change')
}

function toAuto(indicator: EvalIndicatorNode) {
  const score = ensureScore(indicator)
  score.manualFlag = 0
  score.overrideReason = null
  score.score = score.autoScore ?? null
  emit('change')
}

function toggleNa(indicator: EvalIndicatorNode, value: boolean) {
  const score = ensureScore(indicator)
  score.notApplicable = value ? 1 : 0
  if (value) {
    score.score = null
    score.gradeLabel = null
    score.manualFlag = 0
  } else if (indicator.scoreType === 'FORMULA' && score.autoScore != null) {
    score.score = score.autoScore
  }
  emit('change')
}

function dimensionScore(dimension: EvalIndicatorNode) {
  const children = dimension.children ?? []
  const applicable = children.filter(
    (item) =>
      item.score &&
      item.score.notApplicable !== 1 &&
      item.score.score !== null &&
      item.score.score !== undefined,
  )
  const weight = applicable.reduce((sum, item) => sum + Number(item.weight || 0), 0)
  if (!applicable.length || !weight) return null
  const total = applicable.reduce(
    (sum, item) => sum + Number(item.score?.score ?? 0) * Number(item.weight || 0),
    0,
  )
  return total / weight
}

function openEvidence(indicator: EvalIndicatorNode) {
  evidenceScoreId.value = ensureScore(indicator).scoreId
  evidenceName.value = indicator.indicatorName
  evidenceVisible.value = true
}
</script>

<template>
  <div class="score-table">
    <section
      v-for="dimension in dimensions"
      :key="dimension.indicatorId"
      class="score-dimension"
    >
      <header class="score-dimension__head">
        <div class="score-dimension__title">
          <strong>{{ dimension.indicatorName }}</strong>
          <span class="muted">权重 {{ dimension.weight }}</span>
        </div>
        <span class="score-dimension__value">
          维度得分 <strong>{{ scoreText(dimensionScore(dimension)) }}</strong>
        </span>
      </header>
      <el-table :data="dimension.children || []" size="small" border>
        <el-table-column label="指标" min-width="200">
          <template #default="{ row }">
            <div class="indicator-name">{{ row.indicatorName }}</div>
            <div v-if="row.standardDesc" class="indicator-desc">{{ row.standardDesc }}</div>
            <el-button
              v-if="row.evidenceRequired || row.score?.evidenceCount"
              link
              type="primary"
              size="small"
              @click="openEvidence(row)"
            >
              佐证材料（{{ evidenceCountOf(row) }}）
              <span v-if="row.evidenceRequired" class="evidence-required">必填</span>
            </el-button>
          </template>
        </el-table-column>
        <el-table-column label="权重" width="64" align="center">
          <template #default="{ row }">{{ row.weight }}</template>
        </el-table-column>
        <el-table-column v-if="showTarget" label="目标 / 实际 / 差异" min-width="210">
          <template #default="{ row }">
            <div class="compare-lines">
              <div><span class="compare-label">目标：</span>{{ row.score?.targetText || '—' }}</div>
              <div><span class="compare-label">实际：</span>{{ row.score?.actualText || '—' }}</div>
              <div><span class="compare-label">差异：</span>{{ row.score?.diffText || '—' }}</div>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="评分" min-width="220">
          <template #default="{ row }">
            <div v-if="row.score?.notApplicable === 1" class="muted">不适用</div>
            <template v-else>
              <!-- 人工评分 -->
              <span v-if="row.scoreType === 'MANUAL' && !editable" class="readonly-score">
                人工评分（{{ scoreText(row.score?.score) }}）
              </span>
              <el-input-number
                v-else-if="row.scoreType === 'MANUAL' && editable"
                :model-value="row.score?.score ?? undefined"
                :min="0"
                :max="100"
                :precision="1"
                size="small"
                controls-position="right"
                @update:model-value="(value: number | undefined) => setScore(row, value)"
              />
              <span v-else-if="row.scoreType === 'GRADE' && !editable" class="readonly-score">
                {{ row.score?.gradeLabel || '未评' }}
              </span>
              <el-select
                v-else-if="row.scoreType === 'GRADE' && editable"
                :model-value="row.score?.gradeLabel ?? ''"
                size="small"
                placeholder="选择档位"
                @update:model-value="(value: string) => applyGrade(row, value)"
              >
                <el-option
                  v-for="option in parseGradeOptions(row.gradeOptions)"
                  :key="option.name"
                  :label="option.name"
                  :value="option.name"
                />
              </el-select>
              <span v-else-if="row.scoreType === 'CHECKLIST' && !editable" class="readonly-score">
                {{ row.score?.gradeLabel || '未评' }}
              </span>
              <el-radio-group
                v-else-if="row.scoreType === 'CHECKLIST' && editable"
                :model-value="row.score?.gradeLabel ?? ''"
                size="small"
                @update:model-value="(value: string | number | boolean | undefined) => applyChecklist(row, value)"
              >
                <el-radio-button v-for="option in checklistOptions(row)" :key="option.name" :value="option.name">
                  {{ option.name }}
                </el-radio-button>
              </el-radio-group>
              <div v-else-if="row.scoreType === 'FORMULA'" class="formula">
                <template v-if="editable">
                  <span>自动 {{ scoreText(row.score?.autoScore) }}</span>
                  <span v-if="row.score?.autoValueText" class="muted">
                    {{ row.score.autoValueText }}
                  </span>
                  <el-button
                    v-if="row.score?.manualFlag !== 1"
                    link
                    type="primary"
                    size="small"
                    @click="toManual(row)"
                  >
                    改为人工
                  </el-button>
                  <template v-else>
                    <el-input-number
                      :model-value="row.score?.score ?? undefined"
                      :min="0"
                      :max="100"
                      :precision="1"
                      size="small"
                      controls-position="right"
                      @update:model-value="(value: number | undefined) => setScore(row, value)"
                    />
                    <el-input
                      :model-value="row.score?.overrideReason ?? ''"
                      size="small"
                      placeholder="填写改为人工的理由"
                      @update:model-value="(value: string) => setText(row, 'overrideReason', value)"
                    />
                    <el-button link size="small" @click="toAuto(row)">恢复自动</el-button>
                  </template>
                </template>
                <span v-else-if="row.score?.manualFlag === 1" class="readonly-score">
                  人工调整（原自动 {{ scoreText(row.score?.autoScore) }}）· 理由：{{ row.score?.overrideReason || '—' }}
                </span>
                <span v-else class="readonly-score">
                  自动 {{ scoreText(row.score?.autoScore) }}
                  <span v-if="row.score?.autoValueText" class="muted">{{ row.score.autoValueText }}</span>
                </span>
              </div>
            </template>
          </template>
        </el-table-column>
        <el-table-column label="得分" width="80" align="center">
          <template #default="{ row }">{{ scoreText(row.score?.score) }}</template>
        </el-table-column>
        <el-table-column label="不适用" width="150">
          <template #default="{ row }">
            <el-checkbox
              :model-value="row.score?.notApplicable === 1"
              :disabled="!editable"
              @update:model-value="(value: string | number | boolean) => toggleNa(row, Boolean(value))"
            >
              不适用
            </el-checkbox>
            <el-input
              v-if="row.score?.notApplicable === 1"
              :model-value="row.score?.naReason ?? ''"
              size="small"
              placeholder="填写不适用理由"
              :disabled="!editable"
              @update:model-value="(value: string) => setText(row, 'naReason', value)"
            />
          </template>
        </el-table-column>
        <el-table-column label="说明" min-width="160">
          <template #default="{ row }">
            <el-input
              :model-value="row.score?.remark ?? ''"
              size="small"
              placeholder="说明"
              :disabled="!editable"
              @update:model-value="(value: string) => setText(row, 'remark', value)"
            />
          </template>
        </el-table-column>
      </el-table>
    </section>
    <EvalEvidenceDialog
      v-model="evidenceVisible"
      :score-id="evidenceScoreId"
      :indicator-name="evidenceName"
      :editable="editable"
      @changed="onEvidenceChanged"
    />
  </div>
</template>

<style scoped>
.score-table {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.score-dimension__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 12px;
  border: 1px solid var(--border-light);
  border-bottom: none;
  border-radius: var(--r-card) var(--r-card) 0 0;
  background: var(--bg-subtle);
}

.score-dimension__title {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--text-primary);
  font-size: 14px;
}

.score-dimension__value {
  color: var(--text-secondary);
  font-size: 12px;
}

.score-dimension__value strong {
  color: var(--primary);
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}

.indicator-name {
  color: var(--text-primary);
  font-size: 13px;
}

.indicator-desc {
  margin-top: 2px;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 18px;
}

.formula {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.readonly-score {
  color: var(--text-regular);
  font-size: 12px;
}

.evidence-required {
  margin-left: 4px;
  color: var(--warning, #d48806);
  font-size: 11px;
}

.muted {
  color: var(--text-muted);
  font-size: 12px;
}

.compare-lines {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 12px;
  line-height: 1.5;
}

.compare-label {
  color: var(--text-muted);
  font-weight: 500;
}
</style>
