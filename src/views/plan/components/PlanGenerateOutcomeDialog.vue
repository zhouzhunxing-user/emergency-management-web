<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { saveEventOutcome } from '@/api/event'
import type { EventOutcome } from '@/types/event'
import type { PlanEvent } from '@/types/plan'
import { nowText } from '@/composables/usePlanGenerateHelpers'

const visible = defineModel<boolean>({ required: true })
const props = defineProps<{
  event?: PlanEvent
  outcome?: EventOutcome
}>()
const emit = defineEmits<{
  saved: [eventId: number]
}>()

const outcomeSaving = ref(false)
const outcomeForm = reactive<EventOutcome>({ eventId: 0 })

watch(visible, (open) => {
  if (open) initForm()
})

function initForm() {
  const event = props.event
  if (!event) return
  const base = props.outcome
  Object.assign(outcomeForm, {
    outcomeId: base?.outcomeId,
    eventId: event.eventId,
    // 首次登记才默认带出上报/发生时间；编辑已有结果严格保留原值，避免误触发重新确认
    reportedAt: base ? base.reportedAt || undefined : event.reportedAt || event.occurredAt,
    arrivedAt: base?.arrivedAt,
    recoveredAt: base?.recoveredAt,
    closedAt: base ? base.closedAt : nowText(),
    targetArriveMinutes: base?.targetArriveMinutes,
    deathCount: base?.deathCount ?? 0,
    injuryCount: base?.injuryCount ?? 0,
    vehicleCount: base?.vehicleCount ?? 0,
    directLoss: base?.directLoss,
    indirectLoss: base?.indirectLoss,
    tollLoss: base?.tollLoss,
    affectedLanes: base?.affectedLanes,
    congestionKm: base?.congestionKm,
    causeJudged: base?.causeJudged,
    causeInvestigated: base?.causeInvestigated,
    trendForecast: base?.trendForecast,
    trendActual: base?.trendActual,
    secondaryForecast: base?.secondaryForecast,
    secondaryActual: base?.secondaryActual,
    monitoredBefore: base?.monitoredBefore ?? 0,
    monitoredDuring: base?.monitoredDuring,
    satisfaction: base?.satisfaction,
    disposalSummary: base?.disposalSummary,
    remark: '',
  })
}

async function submitOutcome() {
  if (!outcomeForm.closedAt) {
    ElMessage.warning('请填写处置结束时间')
    return
  }
  outcomeSaving.value = true
  try {
    await saveEventOutcome({ ...outcomeForm })
    ElMessage.success('处置结果已保存')
    visible.value = false
    emit('saved', outcomeForm.eventId)
  } catch {
    /* request 层提示 */
  } finally {
    outcomeSaving.value = false
  }
}
</script>

<template>
  <el-dialog
    v-model="visible"
    title="处置结果登记"
    width="760px"
    class="outcome-dialog"
    :close-on-click-modal="false"
  >
    <el-form label-position="top">
      <el-row :gutter="16">
        <el-col :span="6">
          <el-form-item label="上报时间">
            <el-date-picker
              v-model="outcomeForm.reportedAt"
              type="datetime"
              value-format="YYYY-MM-DD HH:mm:ss"
              placeholder="上报时间"
              style="width: 100%"
            />
          </el-form-item>
        </el-col>
        <el-col :span="6">
          <el-form-item label="救援力量到场">
            <el-date-picker
              v-model="outcomeForm.arrivedAt"
              type="datetime"
              value-format="YYYY-MM-DD HH:mm:ss"
              placeholder="到场时间"
              style="width: 100%"
            />
          </el-form-item>
        </el-col>
        <el-col :span="6">
          <el-form-item label="恢复通行">
            <el-date-picker
              v-model="outcomeForm.recoveredAt"
              type="datetime"
              value-format="YYYY-MM-DD HH:mm:ss"
              placeholder="恢复时间"
              style="width: 100%"
            />
          </el-form-item>
        </el-col>
        <el-col :span="6">
          <el-form-item label="处置结束" required>
            <el-date-picker
              v-model="outcomeForm.closedAt"
              type="datetime"
              value-format="YYYY-MM-DD HH:mm:ss"
              placeholder="结束时间"
              style="width: 100%"
            />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="死亡人数">
            <el-input-number v-model="outcomeForm.deathCount" :min="0" style="width: 100%" />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="受伤人数">
            <el-input-number v-model="outcomeForm.injuryCount" :min="0" style="width: 100%" />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="涉及车辆数">
            <el-input-number v-model="outcomeForm.vehicleCount" :min="0" style="width: 100%" />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="直接损失（万元）">
            <el-input-number
              v-model="outcomeForm.directLoss"
              :min="0"
              :precision="2"
              style="width: 100%"
            />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="间接损失（万元）">
            <el-input-number
              v-model="outcomeForm.indirectLoss"
              :min="0"
              :precision="2"
              style="width: 100%"
            />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="通行费损失（万元）">
            <el-input-number
              v-model="outcomeForm.tollLoss"
              :min="0"
              :precision="2"
              style="width: 100%"
            />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="受影响车道">
            <el-input v-model="outcomeForm.affectedLanes" placeholder="如 北京方向 2 条" />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="拥堵长度（公里）">
            <el-input-number
              v-model="outcomeForm.congestionKm"
              :min="0"
              :precision="1"
              style="width: 100%"
            />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="公众满意度">
            <el-input-number
              v-model="outcomeForm.satisfaction"
              :min="0"
              :max="100"
              style="width: 100%"
            />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="事前监测预警">
            <el-switch
              v-model="outcomeForm.monitoredBefore"
              :active-value="1"
              :inactive-value="0"
            />
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="事中现场数据">
            <el-select v-model="outcomeForm.monitoredDuring" placeholder="选择事中监测情况" style="width: 100%">
              <el-option label="充分" value="FULL" />
              <el-option label="部分" value="PART" />
              <el-option label="无" value="NONE" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="8">
          <el-form-item label="到场时限目标（分钟）">
            <el-input-number
              v-model="outcomeForm.targetArriveMinutes"
              :min="0"
              style="width: 100%"
            />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="处置时初判原因">
            <el-input v-model="outcomeForm.causeJudged" type="textarea" :rows="2" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="调查报告认定原因">
            <el-input v-model="outcomeForm.causeInvestigated" type="textarea" :rows="2" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="预测事态趋势">
            <el-input v-model="outcomeForm.trendForecast" type="textarea" :rows="2" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="实际事态趋势">
            <el-input v-model="outcomeForm.trendActual" type="textarea" :rows="2" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="预测次生灾害">
            <el-input v-model="outcomeForm.secondaryForecast" type="textarea" :rows="2" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="实际次生灾害">
            <el-input v-model="outcomeForm.secondaryActual" type="textarea" :rows="2" />
          </el-form-item>
        </el-col>
        <el-col :span="24">
          <el-form-item label="处置过程摘要">
            <el-input
              v-model="outcomeForm.disposalSummary"
              type="textarea"
              :rows="3"
              maxlength="2000"
              show-word-limit
            />
          </el-form-item>
        </el-col>
        <el-col v-if="outcome?.confirmed === 1 || event?.status === 'CLOSED'" :span="24">
          <el-form-item
            label="修改说明（结果已确认或事件已闭环后修改关键时间、伤亡损失或预判指标必填）"
          >
            <el-input v-model="outcomeForm.remark" type="textarea" :rows="2" />
          </el-form-item>
        </el-col>
      </el-row>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="outcomeSaving" @click="submitOutcome">保存</el-button>
    </template>
  </el-dialog>
</template>

<style>
.outcome-dialog .el-dialog__body {
  max-height: 62vh;
  overflow-y: auto;
}
</style>
