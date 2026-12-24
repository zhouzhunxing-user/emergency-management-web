<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import EvalEvidenceDialog from './EvalEvidenceDialog.vue'
import { parseGradeOptions, scoreText } from '@/utils/evaluation'
import type { EvalIndicatorNode, EvalScore } from '@/types/evaluation'

const props = withDefaults(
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

const QUICK_SCORES = [95, 85, 75, 60]

/** 当每个维度仅含 1 个子指标（如处置效果 5 项）时，自动合并为单张紧凑总卡，避免松垮的 5 张单行卡片。 */
const mergedSingleCard = computed(
  () =>
    props.dimensions.length > 1 &&
    props.dimensions.every((dim) => (dim.children?.length ?? 0) === 1),
)

interface DisplayGroup {
  key: string | number
  title: string
  weight: number | null
  score: number | null
  items: EvalIndicatorNode[]
}

const displayGroups = computed<DisplayGroup[]>(() => {
  if (mergedSingleCard.value) {
    const items = props.dimensions.flatMap((dim) => dim.children ?? [])
    return [
      {
        key: 'merged',
        title: `评估指标（${items.length} 项）`,
        weight: items.reduce((sum, item) => sum + Number(item.weight || 0), 0),
        score: groupScore(items),
        items,
      },
    ]
  }
  return props.dimensions.map((dim) => ({
    key: dim.indicatorId,
    title: dim.indicatorName,
    weight: Number(dim.weight ?? 0),
    score: dimensionScore(dim),
    items: dim.children ?? [],
  }))
})

/** 展开备注输入行的指标 ID 集合 */
const remarkOpen = reactive<Record<number, boolean>>({})

function toggleRemark(id: number) {
  remarkOpen[id] = !remarkOpen[id]
}

function hasExtraRow(row: EvalIndicatorNode) {
  const s = row.score
  if (props.editable) {
    return (
      Boolean(remarkOpen[row.indicatorId]) ||
      s?.notApplicable === 1 ||
      (row.scoreType === 'FORMULA' && s?.manualFlag === 1)
    )
  }
  return Boolean(s?.remark || s?.naReason || (s?.manualFlag === 1 && s?.overrideReason))
}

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

function applyGrade(indicator: EvalIndicatorNode, label: string | number | boolean | undefined) {
  const text = String(label ?? '')
  const score = ensureScore(indicator)
  score.gradeLabel = text
  const option = parseGradeOptions(indicator.gradeOptions).find((item) => item.name === text)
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

function groupScore(items: EvalIndicatorNode[]) {
  const applicable = items.filter(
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

function dimensionScore(dimension: EvalIndicatorNode) {
  return groupScore(dimension.children ?? [])
}

function scoreToneClass(val?: number | null) {
  if (val === null || val === undefined) return 'is-empty'
  const num = Number(val)
  if (num >= 90) return 'is-excellent'
  if (num >= 80) return 'is-good'
  if (num >= 70) return 'is-normal'
  return 'is-low'
}

function openEvidence(indicator: EvalIndicatorNode) {
  evidenceScoreId.value = ensureScore(indicator).scoreId
  evidenceName.value = indicator.indicatorName
  evidenceVisible.value = true
}
</script>

<template>
  <div class="score-cards">
    <section v-for="group in displayGroups" :key="group.key" class="score-card">
      <header class="score-card__head">
        <div class="score-card__title">
          <span class="score-card__bar" />
          <strong>{{ group.title }}</strong>
          <span v-if="group.weight && group.weight > 0" class="weight-pill"
            >权重 {{ group.weight }}</span
          >
        </div>
        <div class="score-card__metric" :class="scoreToneClass(group.score)">
          <span>{{ mergedSingleCard ? '综合得分' : '维度分' }}</span>
          <strong>{{ scoreText(group.score) }}</strong>
        </div>
      </header>

      <div class="score-list">
        <div
          v-for="(row, idx) in group.items"
          :key="row.indicatorId"
          class="score-row"
          :class="{ 'is-na': row.score?.notApplicable === 1 }"
        >
          <div class="score-row__main">
            <div class="score-row__info">
              <div class="score-row__head">
                <span class="row-index">{{ idx + 1 }}</span>
                <span class="row-name">{{ row.indicatorName }}</span>
                <span v-if="Number(row.weight || 0) > 0" class="row-weight"
                  >权 {{ row.weight }}</span
                >
                <button
                  v-if="row.evidenceRequired || row.score?.evidenceCount"
                  type="button"
                  class="evidence-pill"
                  @click="openEvidence(row)"
                >
                  佐证 {{ evidenceCountOf(row) }}
                  <em v-if="row.evidenceRequired">必填</em>
                </button>
              </div>
              <div v-if="row.standardDesc" class="row-desc">{{ row.standardDesc }}</div>
              <div v-if="showTarget" class="target-strip">
                <span class="target-chip"><em>目标</em>{{ row.score?.targetText || '—' }}</span>
                <span class="target-chip"><em>实际</em>{{ row.score?.actualText || '—' }}</span>
                <span class="target-chip target-chip--diff"
                  ><em>差异</em>{{ row.score?.diffText || '—' }}</span
                >
              </div>
            </div>

            <div class="score-row__controls">
              <template v-if="row.score?.notApplicable === 1">
                <span class="na-tag">不适用</span>
              </template>
              <template v-else>
                <!-- 人工评分：快捷芯片 + 紧凑数字框 -->
                <template v-if="row.scoreType === 'MANUAL'">
                  <div v-if="editable" class="manual-control">
                    <div class="quick-scores">
                      <button
                        v-for="preset in QUICK_SCORES"
                        :key="preset"
                        type="button"
                        class="quick-chip"
                        :class="{ 'is-active': Number(row.score?.score) === preset }"
                        @click="setScore(row, preset)"
                      >
                        {{ preset }}
                      </button>
                    </div>
                    <el-input-number
                      :model-value="row.score?.score ?? undefined"
                      :min="0"
                      :max="100"
                      :precision="1"
                      size="small"
                      controls-position="right"
                      class="score-input"
                      @update:model-value="(value: number | undefined) => setScore(row, value)"
                    />
                  </div>
                  <span v-else class="readonly-pill">人工评分</span>
                </template>

                <!-- 档位评分：分段胶囊直选 -->
                <template v-else-if="row.scoreType === 'GRADE'">
                  <el-radio-group
                    v-if="editable"
                    :model-value="row.score?.gradeLabel ?? ''"
                    size="small"
                    @update:model-value="
                      (value: string | number | boolean | undefined) => applyGrade(row, value)
                    "
                  >
                    <el-radio-button
                      v-for="option in parseGradeOptions(row.gradeOptions)"
                      :key="option.name"
                      :value="option.name"
                    >
                      {{ option.name }}
                    </el-radio-button>
                  </el-radio-group>
                  <span v-else class="readonly-pill">{{ row.score?.gradeLabel || '未评' }}</span>
                </template>

                <!-- 清单评分：分段胶囊直选 -->
                <template v-else-if="row.scoreType === 'CHECKLIST'">
                  <el-radio-group
                    v-if="editable"
                    :model-value="row.score?.gradeLabel ?? ''"
                    size="small"
                    @update:model-value="
                      (value: string | number | boolean | undefined) => applyChecklist(row, value)
                    "
                  >
                    <el-radio-button
                      v-for="option in checklistOptions(row)"
                      :key="option.name"
                      :value="option.name"
                    >
                      {{ option.name }}
                    </el-radio-button>
                  </el-radio-group>
                  <span v-else class="readonly-pill">{{ row.score?.gradeLabel || '未评' }}</span>
                </template>

                <!-- 自动取数评分 -->
                <template v-else-if="row.scoreType === 'FORMULA'">
                  <div class="formula-control">
                    <template v-if="editable">
                      <template v-if="row.score?.manualFlag !== 1">
                        <span
                          class="auto-pill"
                          :title="row.score?.autoValueText || '系统自动测算'"
                        >
                          自动 {{ scoreText(row.score?.autoScore) }}
                        </span>
                        <span v-if="row.score?.autoValueText" class="auto-hint">
                          {{ row.score.autoValueText }}
                        </span>
                        <button type="button" class="text-btn" @click="toManual(row)">改人工</button>
                      </template>
                      <template v-else>
                        <el-input-number
                          :model-value="row.score?.score ?? undefined"
                          :min="0"
                          :max="100"
                          :precision="1"
                          size="small"
                          controls-position="right"
                          class="score-input"
                          @update:model-value="(value: number | undefined) => setScore(row, value)"
                        />
                        <button type="button" class="text-btn" @click="toAuto(row)">恢复自动</button>
                      </template>
                    </template>
                    <template v-else>
                      <span class="auto-pill">
                        {{
                          row.score?.manualFlag === 1
                            ? `人工调整（原 ${scoreText(row.score?.autoScore)}）`
                            : `自动 ${scoreText(row.score?.autoScore)}`
                        }}
                      </span>
                      <span v-if="row.score?.autoValueText" class="auto-hint">
                        {{ row.score.autoValueText }}
                      </span>
                    </template>
                  </div>
                </template>
              </template>

              <!-- 彩色得分胶囊 -->
              <span class="score-badge" :class="scoreToneClass(row.score?.score)">
                {{ scoreText(row.score?.score) }}
              </span>

              <!-- 轻量展开工具（不占固定空列） -->
              <div v-if="editable" class="row-tools">
                <button
                  type="button"
                  class="tool-btn"
                  :class="{ 'is-active': Boolean(remarkOpen[row.indicatorId] || row.score?.remark) }"
                  @click="toggleRemark(row.indicatorId)"
                >
                  说明
                </button>
                <button
                  type="button"
                  class="tool-btn"
                  :class="{ 'is-warn': row.score?.notApplicable === 1 }"
                  @click="toggleNa(row, row.score?.notApplicable !== 1)"
                >
                  不适用
                </button>
              </div>
            </div>
          </div>

          <!-- 按需展开的补充信息行 -->
          <div v-if="hasExtraRow(row)" class="score-row__extra">
            <template v-if="editable">
              <el-input
                v-if="row.score?.notApplicable === 1"
                :model-value="row.score?.naReason ?? ''"
                size="small"
                placeholder="填写不适用理由（必填）"
                class="extra-input"
                @update:model-value="(value: string) => setText(row, 'naReason', value)"
              />
              <el-input
                v-if="row.scoreType === 'FORMULA' && row.score?.manualFlag === 1"
                :model-value="row.score?.overrideReason ?? ''"
                size="small"
                placeholder="填写改为人工评分的理由"
                class="extra-input"
                @update:model-value="(value: string) => setText(row, 'overrideReason', value)"
              />
              <el-input
                v-if="remarkOpen[row.indicatorId] || row.score?.remark"
                :model-value="row.score?.remark ?? ''"
                size="small"
                placeholder="补充评分说明（选填）"
                class="extra-input"
                @update:model-value="(value: string) => setText(row, 'remark', value)"
              />
            </template>
            <template v-else>
              <span v-if="row.score?.naReason" class="extra-text">
                不适用理由：{{ row.score.naReason }}
              </span>
              <span
                v-if="row.score?.manualFlag === 1 && row.score?.overrideReason"
                class="extra-text"
              >
                调整理由：{{ row.score.overrideReason }}
              </span>
              <span v-if="row.score?.remark" class="extra-text">说明：{{ row.score.remark }}</span>
            </template>
          </div>
        </div>
      </div>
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
.score-cards {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.score-card {
  overflow: hidden;
  border: 1px solid #e2e8f0;
  border-top: 2px solid #93c5fd;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 2px 6px rgb(15 23 42 / 3%);
}

.score-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 7px 14px;
  border-bottom: 1px solid #e8eef6;
  background: linear-gradient(135deg, #f5f9ff 0%, #fff 70%);
}

.score-card__title {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--ink, #0f172a);
  font-size: 13px;
}

.score-card__bar {
  width: 3px;
  height: 13px;
  border-radius: 2px;
  background: #2563eb;
}

.weight-pill {
  padding: 1px 7px;
  border-radius: 999px;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 11px;
  font-weight: 500;
}

.score-card__metric {
  display: inline-flex;
  align-items: baseline;
  gap: 6px;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 12px;
}

.score-card__metric strong {
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}

.score-list {
  display: flex;
  flex-direction: column;
}

.score-row {
  padding: 8px 14px;
  border-bottom: 1px dashed #edf2f7;
  transition: background-color 0.15s ease;
}

.score-row:last-child {
  border-bottom: none;
}

.score-row:hover {
  background: #fafcff;
}

.score-row.is-na {
  background: #fafafa;
}

.score-row__main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.score-row__info {
  flex: 1 1 280px;
  min-width: 0;
}

.score-row__head {
  display: flex;
  align-items: center;
  gap: 7px;
  flex-wrap: wrap;
}

.row-index {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #dbeafe;
  color: #1d4ed8;
  font-size: 11px;
  font-weight: 600;
}

.row-name {
  color: var(--ink, #0f172a);
  font-size: 13px;
  font-weight: 600;
}

.row-weight {
  padding: 0 5px;
  border-radius: 4px;
  background: #f1f5f9;
  color: #64748b;
  font-size: 11px;
}

.row-desc {
  margin-top: 2px;
  padding-left: 25px;
  color: #64748b;
  font-size: 12px;
  line-height: 1.45;
}

.target-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 5px;
  padding-left: 25px;
}

.target-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 7px;
  border: 1px solid #e2e8f0;
  border-radius: 4px;
  background: #f8fafc;
  color: #334155;
  font-size: 11px;
}

.target-chip em {
  color: #64748b;
  font-style: normal;
}

.target-chip--diff {
  border-color: #bfdbfe;
  background: #eff6ff;
  color: #1e40af;
}

.evidence-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 1px 7px;
  border: 1px solid #bfdbfe;
  border-radius: 999px;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 11px;
  cursor: pointer;
}

.evidence-pill em {
  color: #d97706;
  font-style: normal;
  font-weight: 600;
}

.score-row__controls {
  display: flex;
  flex: none;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.manual-control {
  display: flex;
  align-items: center;
  gap: 6px;
}

.quick-scores {
  display: inline-flex;
  gap: 4px;
}

.quick-chip {
  height: 24px;
  padding: 0 7px;
  border: 1px solid #dbe4f0;
  border-radius: 6px;
  background: #f8fafc;
  color: #475569;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: all 0.12s ease;
}

.quick-chip:hover {
  border-color: #93c5fd;
  background: #eff6ff;
  color: #1d4ed8;
}

.quick-chip.is-active {
  border-color: #2563eb;
  background: #2563eb;
  color: #fff;
  font-weight: 600;
}

.score-input {
  width: 84px;
}

.formula-control {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.auto-pill {
  padding: 2px 8px;
  border: 1px solid #99f6e4;
  border-radius: 6px;
  background: #f0fdfa;
  color: #0f766e;
  font-size: 12px;
  font-weight: 500;
}

.auto-hint {
  max-width: 190px;
  overflow: hidden;
  color: #64748b;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.readonly-pill {
  padding: 2px 8px;
  border-radius: 6px;
  background: #f1f5f9;
  color: #475569;
  font-size: 12px;
}

.na-tag {
  padding: 2px 8px;
  border-radius: 6px;
  background: #fef3c7;
  color: #b45309;
  font-size: 12px;
}

.text-btn {
  padding: 0 2px;
  border: none;
  background: transparent;
  color: #2563eb;
  font-size: 12px;
  cursor: pointer;
}

.text-btn:hover {
  text-decoration: underline;
}

.score-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 46px;
  height: 24px;
  padding: 0 8px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.is-excellent {
  background: #dcfce7;
  color: #15803d;
}

.is-good {
  background: #dbeafe;
  color: #1d4ed8;
}

.is-normal {
  background: #fef3c7;
  color: #b45309;
}

.is-low {
  background: #fee2e2;
  color: #b91c1c;
}

.is-empty {
  background: #f1f5f9;
  color: #94a3b8;
}

.row-tools {
  display: inline-flex;
  gap: 4px;
}

.tool-btn {
  height: 24px;
  padding: 0 7px;
  border: 1px solid #e2e8f0;
  border-radius: 6px;
  background: #fff;
  color: #64748b;
  font-size: 11px;
  cursor: pointer;
  transition: all 0.12s ease;
}

.tool-btn:hover {
  border-color: #cbd5e1;
  color: #334155;
}

.tool-btn.is-active {
  border-color: #93c5fd;
  background: #eff6ff;
  color: #1d4ed8;
}

.tool-btn.is-warn {
  border-color: #fcd34d;
  background: #fffbeb;
  color: #b45309;
}

.score-row__extra {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 6px;
  padding-left: 25px;
}

.extra-input {
  flex: 1 1 220px;
  max-width: 360px;
}

.extra-text {
  color: #64748b;
  font-size: 12px;
}
</style>
