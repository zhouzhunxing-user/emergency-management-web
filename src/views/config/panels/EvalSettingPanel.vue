<script setup lang="ts">
import { computed, onMounted, reactive, ref , watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Check } from '@element-plus/icons-vue'
import {
  getEvalSetting,
  listEvalLossStandards,
  saveEvalLossStandard,
  saveEvalSetting,
} from '@/api/evaluation'
import { useAuthStore } from '@/stores/auth'
import type { EvalLossStandard, EvalSetting } from '@/types/evaluation'

const authStore = useAuthStore()
const loading = ref(false)
const submitting = ref(false)
const readOnly = computed(() => authStore.readOnly)
const canEdit = computed(() => !readOnly.value && authStore.hasPermission('eval:setting:edit'))

const LEVELS = ['Ⅰ级', 'Ⅱ级', 'Ⅲ级', 'Ⅳ级']

const form = reactive<EvalSetting>({
  cycleType: 'YEAR',
  effectRequiredLevels: 'Ⅰ级,Ⅱ级,Ⅲ级',
  lossRequiredLevels: 'Ⅰ级,Ⅱ级,Ⅲ级',
  evalDeadlineDays: 30,
  arriveTargetMinutes: null,
  staffStandardCount: 0,
  laborPrice: 0,
  vehiclePrice: 0,
  equipmentPrice: 0,
  planLowScoreLine: 70,
})

const effectLevels = ref<string[]>([])
const lossLevels = ref<string[]>([])
const arriveTargets = reactive<Record<string, number>>({
  'Ⅰ级': 20,
  'Ⅱ级': 30,
  'Ⅲ级': 45,
  'Ⅳ级': 60,
})

onMounted(() => {
  void load()
  void loadStandards()
})

const standards = ref<EvalLossStandard[]>([])
const standardsLoading = ref(false)
const standardDialogVisible = ref(false)
const standardSaving = ref(false)
const standardForm = reactive<EvalLossStandard>({
  standardId: undefined,
  category: 'CASUALTY',
  itemName: '',
  unit: '',
  unitAmount: 0,
  basisDesc: '',
  status: 1,
})
const LOSS_CAT_LABELS: Record<string, string> = {
  CASUALTY: '人员伤亡',
  ROAD_PROPERTY: '路产损失',
  VEHICLE: '车辆损失',
  TOLL: '通行费损失',
  ENVIRONMENT: '环境影响',
  SOCIAL: '社会影响',
}

async function loadStandards() {
  standardsLoading.value = true
  try {
    standards.value = await listEvalLossStandards()
  } catch {
    standards.value = []
  } finally {
    standardsLoading.value = false
  }
}

function openStandardEdit(row: EvalLossStandard) {
  Object.assign(standardForm, {
    standardId: row.standardId,
    category: row.category,
    itemName: row.itemName,
    unit: row.unit || '',
    unitAmount: row.unitAmount ?? 0,
    basisDesc: row.basisDesc || '',
    status: row.status ?? 1,
  })
  standardDialogVisible.value = true
}

async function submitStandard() {
  if (!standardForm.itemName?.trim()) {
    ElMessage.warning('项目名称不能为空')
    return
  }
  standardSaving.value = true
  try {
    await saveEvalLossStandard({ ...standardForm })
    ElMessage.success('参考标准已更新')
    standardDialogVisible.value = false
    await loadStandards()
  } catch {
    /* request 层提示 */
  } finally {
    standardSaving.value = false
  }
}

async function load() {
  loading.value = true
  try {
    const data = await getEvalSetting()
    Object.assign(form, data)
    effectLevels.value = splitLevels(data.effectRequiredLevels)
    lossLevels.value = splitLevels(data.lossRequiredLevels)
    applyArriveTarget(data.arriveTargetMinutes)
  } catch {
    /* request 层提示 */
  } finally {
    loading.value = false
  }
}

function splitLevels(text: string | null | undefined) {
  if (!text) return []
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
}

function applyArriveTarget(text: string | null | undefined) {
  if (!text) return
  try {
    const parsed = JSON.parse(text)
    LEVELS.forEach((level) => {
      if (parsed[level] != null) {
        arriveTargets[level] = Number(parsed[level])
      }
    })
  } catch {
    /* 保留默认值 */
  }
}

async function submit() {
  if (!effectLevels.value.length || !lossLevels.value.length) {
    ElMessage.warning('请选择处置效果与灾害损失评估要求的级别')
    return
  }
  submitting.value = true
  try {
    const payload: EvalSetting = {
      ...form,
      effectRequiredLevels: effectLevels.value.join(','),
      lossRequiredLevels: lossLevels.value.join(','),
      arriveTargetMinutes: JSON.stringify(arriveTargets),
    }
    await saveEvalSetting(payload)
    ElMessage.success('评估参数已保存')
    await load()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}
watch(
  () => authStore.scopeVersion,
  () => void load(),
)

defineExpose({ load })
</script>

<template>
  <div v-loading="loading" class="setting-panel">
    <div class="setting-toolbar">
      <div class="setting-toolbar__text">
        <span class="setting-block__title">评估参数</span>
        <small>评估周期、级别范围、时限与成本单价；成本单价用于处置成本自动测算。</small>
      </div>
      <el-button
        v-if="canEdit"
        type="primary"
        :icon="Check"
        :loading="submitting"
        @click="submit"
        >保存参数</el-button
      >
    </div>

    <section class="setting-block">
      <div class="setting-block__head"><span class="setting-block__title">周期与级别范围</span></div>
      <el-form label-position="top">
        <el-row :gutter="16">
          <el-col :span="8">
            <el-form-item label="体系与能力评估周期">
              <el-select v-model="form.cycleType" style="width: 100%" :disabled="!canEdit">
                <el-option label="年度" value="YEAR" />
                <el-option label="半年" value="HALF_YEAR" />
                <el-option label="季度" value="QUARTER" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="处置效果评估要求级别">
              <el-select v-model="effectLevels" multiple style="width: 100%" :disabled="!canEdit">
                <el-option v-for="level in LEVELS" :key="level" :label="level" :value="level" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="灾害损失评估要求级别">
              <el-select v-model="lossLevels" multiple style="width: 100%" :disabled="!canEdit">
                <el-option v-for="level in LEVELS" :key="level" :label="level" :value="level" />
              </el-select>
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
    </section>

    <section class="setting-block">
      <div class="setting-block__head"><span class="setting-block__title">时限与标准</span></div>
      <el-form label-position="top" class="deadline-form">
        <el-row :gutter="16">
          <el-col :span="8">
            <el-form-item label="事件类评估时限（天）">
              <el-input-number
                v-model="form.evalDeadlineDays"
                :min="1"
                :max="365"
                style="width: 100%"
                :disabled="!canEdit"
              />
              <small class="muted">事件闭环后需在此天数内完成效果与损失评估，超期自动标红提醒</small>
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="应急人员配备标准数（人）">
              <el-input-number
                v-model="form.staffStandardCount"
                :min="0"
                style="width: 100%"
                :disabled="!canEdit"
              />
              <small class="muted">用于能力评估自动计算“救援人员在岗充足率”的基准人数</small>
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="预案评估低分提醒线（分）">
              <el-input-number
                v-model="form.planLowScoreLine"
                :min="0"
                :max="100"
                :precision="1"
                style="width: 100%"
                :disabled="!canEdit"
              />
              <small class="muted">预案评估得分低于该分值时自动推送预案修订提醒</small>
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="各级别到场时限目标（分钟）">
          <div class="target-grid">
            <div v-for="level in LEVELS" :key="level" class="target-item">
              <span>{{ level }}</span>
              <el-input-number
                v-model="arriveTargets[level]"
                :min="1"
                :max="600"
                :disabled="!canEdit"
              />
            </div>
          </div>
        </el-form-item>
      </el-form>
    </section>

    <section class="setting-block">
      <div class="setting-block__head"><span class="setting-block__title">处置成本单价</span></div>
      <el-form label-position="top">
        <el-row :gutter="16">
          <el-col :span="8">
            <el-form-item label="人工单价（元/人次）">
              <el-input-number
                v-model="form.laborPrice"
                :min="0"
                :precision="2"
                style="width: 100%"
                :disabled="!canEdit"
              />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="车辆单价（元/台班）">
              <el-input-number
                v-model="form.vehiclePrice"
                :min="0"
                :precision="2"
                style="width: 100%"
                :disabled="!canEdit"
              />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="装备单价（元/台班）">
              <el-input-number
                v-model="form.equipmentPrice"
                :min="0"
                :precision="2"
                style="width: 100%"
                :disabled="!canEdit"
              />
            </el-form-item>
          </el-col>
        </el-row>
      </el-form>
    </section>

    <section class="config-card" style="margin-top: 12px">
      <div class="config-card__title">灾害损失参考标准</div>
      <el-table v-loading="standardsLoading" :data="standards" size="small" border>
        <el-table-column label="损失类别" width="120">
          <template #default="{ row }">{{ LOSS_CAT_LABELS[row.category] || row.category }}</template>
        </el-table-column>
        <el-table-column prop="itemName" label="标准项目" min-width="140" />
        <el-table-column prop="unit" label="计量单位" width="90" align="center" />
        <el-table-column label="参考单价（万元）" width="140" align="right">
          <template #default="{ row }">{{ row.unitAmount != null ? Number(row.unitAmount).toFixed(2) : '—' }}</template>
        </el-table-column>
        <el-table-column prop="basisDesc" label="核定依据" min-width="200" show-overflow-tooltip />
        <el-table-column v-if="canEdit" label="操作" width="90" align="center">
          <template #default="{ row }">
            <el-button link type="primary" @click="openStandardEdit(row)">编辑</el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <el-dialog v-model="standardDialogVisible" title="编辑灾害损失参考标准" width="460px" align-center>
      <el-form label-position="top">
        <el-form-item label="标准项目">
          <el-input :model-value="standardForm.itemName" disabled />
        </el-form-item>
        <el-row :gutter="12">
          <el-col :span="12">
            <el-form-item label="计量单位">
              <el-input v-model="standardForm.unit" maxlength="20" />
            </el-form-item>
          </el-col>
          <el-col :span="12">
            <el-form-item label="参考单价（万元）">
              <el-input-number
                v-model="standardForm.unitAmount"
                :min="0"
                :precision="2"
                :controls="false"
                style="width: 100%"
              />
            </el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="核定依据">
          <el-input v-model="standardForm.basisDesc" type="textarea" :rows="2" maxlength="200" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="standardDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="standardSaving" @click="submitStandard">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.setting-panel {
  display: flex;
  flex-direction: column;
  padding: 14px 16px;
}

.setting-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}

.setting-toolbar__text {
  display: flex;
  min-width: 0;
  align-items: baseline;
  gap: 8px;
}

.setting-toolbar__text small {
  overflow: hidden;
  color: var(--ink-4);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.setting-panel :deep(.el-form-item) {
  margin-bottom: 0;
}

.setting-panel :deep(.el-row) {
  row-gap: 12px;
}

.target-grid {
  display: flex;
  gap: 16px;
  flex-wrap: wrap;
}

.target-item {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--ink-3);
  font-size: 12.5px;
}

.deadline-form :deep(.el-row + .el-form-item) {
  margin-top: 12px;
}
</style>
