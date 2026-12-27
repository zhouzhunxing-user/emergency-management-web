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
  field: 'remark' | 'naReason' | 'overrideReason' | 'targetText' | 'actualText' | 'diffText',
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
                <template v-if="props.editable">
                  <el-input
                    :model-value="row.score?.targetText || ''"
                    size="small"
                    placeholder="预判 / 目标"
                    class="target-edit"
                    @update:model-value="(val: string) => setText(row, 'targetText', val)"
                  >
                    <template #prepend>目标</template>
                  </el-input>
                  <el-input
                    :model-value="row.score?.actualText || ''"
                    size="small"
                    placeholder="实际 / 调查结论"
                    class="target-edit"
                    @update:model-value="(val: string) => setText(row, 'actualText', val)"
                  >
                    <template #prepend>实际</template>
                  </el-input>
                  <el-input
                    :model-value="row.score?.diffText || ''"
                    size="small"
                    placeholder="差异结论（留空自动判定）"
                    class="target-edit"
                    @update:model-value="(val: string) => setText(row, 'diffText', val)"
                  >
                    <template #prepend>差异</template>
                  </el-input>
                </template>
                <template v-else>
                  <span class="target-chip"><em>目标</em>{{ row.score?.targetText || '—' }}</span>
                  <span class="target-chip"><em>实际</em>{{ row.score?.actualText || '—' }}</span>
                  <span class="target-chip target-chip--diff"
                    ><em>差异</em>{{ row.score?.diffText || '—' }}</span
                  >
                </template>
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
                        <el-button link type="primary" size="small" @click="toManual(row)">改人工</el-button>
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
                        <el-button link type="primary" size="small" @click="toAuto(row)">恢复自动</el-button>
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
  gap: 0;
  overflow: hidden;
  border: 1px solid var(--line-2);
  border-radius: 8px;
  background: #fff;
}

.score-card {
  background: #fff;
}

.score-card + .score-card {
  border-top: 1px solid var(--line-2);
}

.score-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 5px 12px;
  border-bottom: 1px solid var(--line-2);
  background: var(--thead);
}

.score-card__title {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--ink);
  font-size: 12.5px;
}

.score-card__bar {
  width: 3px;
  height: 12px;
  border-radius: 2px;
  background: var(--primary);
}

.weight-pill {
  padding: 0 6px;
  border-radius: 4px;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 11px;
  font-weight: 500;
  line-height: 18px;
}

.score-card__metric {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  padding: 1px 8px;
  border-radius: 5px;
  font-size: 11.5px;
}

.score-card__metric strong {
  font-family: var(--num-font);
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}

.score-list {
  display: flex;
  flex-direction: column;
}

.score-row {
  padding: 6px 12px;
  border-bottom: 1px solid var(--line-3);
  transition: background-color 0.14s ease;
}

.score-row:last-child {
  border-bottom: none;
}

.score-row:hover {
  background: var(--hover);
}

.score-row.is-na {
  background: var(--surface-subtle);
}

.score-row__main {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.score-row__info {
  flex: 1 1 280px;
  min-width: 0;
}

.score-row__head {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.row-index {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 17px;
  height: 17px;
  border-radius: 50%;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 10.5px;
  font-weight: 600;
}

.row-name {
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 600;
}

.row-weight {
  padding: 0 5px;
  border-radius: 4px;
  background: var(--neutral-bg);
  color: var(--ink-3);
  font-size: 11px;
}

.row-desc {
  margin-top: 1px;
  padding-left: 23px;
  color: var(--ink-3);
  font-size: 11.5px;
  line-height: 1.4;
}

.target-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 4px;
  padding-left: 23px;
}

.target-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0 6px;
  border: 1px solid var(--line-2);
  border-radius: 4px;
  background: var(--thead);
  color: var(--ink-2);
  font-size: 11px;
}

.target-chip em {
  color: var(--ink-3);
  font-style: normal;
}

.target-chip--diff {
  border-color: var(--primary-line);
  background: var(--primary-soft);
  color: var(--primary);
}

.evidence-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0 7px;
  border: 1px solid var(--primary-line);
  border-radius: 999px;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 11px;
  cursor: pointer;
}

.evidence-pill em {
  color: var(--warning);
  font-style: normal;
  font-weight: 600;
}

.score-row__controls {
  display: flex;
  flex: none;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.manual-control {
  display: flex;
  align-items: center;
  gap: 5px;
}

.quick-scores {
  display: inline-flex;
  gap: 3px;
}

.quick-chip {
  height: 22px;
  padding: 0 6px;
  border: 1px solid var(--line-2);
  border-radius: 4px;
  background: #fff;
  color: var(--ink-2);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  transition: all 0.12s ease;
}

.quick-chip:hover {
  border-color: var(--primary-line);
  background: var(--primary-soft);
  color: var(--primary);
}

.quick-chip.is-active {
  border-color: var(--primary);
  background: var(--primary);
  color: #fff;
  font-weight: 600;
}

.score-input {
  width: 78px;
}

.formula-control {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}

.auto-pill {
  padding: 1px 7px;
  border: 1px solid #bbf7d0;
  border-radius: 4px;
  background: var(--success-bg);
  color: #15803d;
  font-size: 11.5px;
  font-weight: 500;
}

.auto-hint {
  max-width: 190px;
  overflow: hidden;
  color: var(--ink-3);
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.readonly-pill {
  padding: 1px 7px;
  border-radius: 4px;
  background: var(--neutral-bg);
  color: var(--ink-3);
  font-size: 11.5px;
}

.na-tag {
  padding: 1px 7px;
  border-radius: 4px;
  background: var(--warning-bg);
  color: var(--warning);
  font-size: 11.5px;
}

.score-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 42px;
  height: 22px;
  padding: 0 6px;
  border-radius: 5px;
  font-family: var(--num-font);
  font-size: 11.5px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.is-excellent {
  background: var(--success-bg);
  color: var(--success);
}

.is-good {
  background: var(--primary-soft);
  color: var(--primary);
}

.is-normal {
  background: var(--warning-bg);
  color: var(--warning);
}

.is-low {
  background: var(--danger-bg);
  color: var(--danger);
}

.is-empty {
  background: var(--neutral-bg);
  color: var(--ink-4);
}

.row-tools {
  display: inline-flex;
  gap: 3px;
}

.tool-btn {
  height: 22px;
  padding: 0 6px;
  border: 1px solid var(--line-2);
  border-radius: 4px;
  background: #fff;
  color: var(--ink-3);
  font-size: 11px;
  cursor: pointer;
  transition: all 0.12s ease;
}

.tool-btn:hover {
  border-color: var(--line);
  color: var(--ink-2);
}

.tool-btn.is-active {
  border-color: var(--primary-line);
  background: var(--primary-soft);
  color: var(--primary);
}

.tool-btn.is-warn {
  border-color: #fde68a;
  background: var(--warning-bg);
  color: var(--warning);
}

.score-row__extra {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 5px;
  padding-left: 23px;
}

.extra-input {
  flex: 1 1 220px;
  max-width: 360px;
}

.extra-text {
  color: var(--ink-3);
  font-size: 11.5px;
}
</style>
