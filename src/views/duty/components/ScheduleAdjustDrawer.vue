<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { adjustDutySchedule } from '@/api/dutySchedule'
import type { DutySchedule, DutyScheduleAdjustData, DutyScheduleMeta } from '@/types/dutySchedule'
import {
  useScheduleBoard,
  type ScheduleDay,
  type ShiftDefinition,
} from '@/composables/useScheduleBoard'

const props = defineProps<{
  schedule: DutySchedule | null
  day: ScheduleDay | undefined
  shift: ShiftDefinition | undefined
  meta: DutyScheduleMeta
}>()

const emit = defineEmits<{
  saved: [schedule: DutySchedule]
}>()

const visible = defineModel<boolean>({ required: true })

const { cellGroupName, scheduleCell, groupShiftLabel, groupInOtherShift } = useScheduleBoard(
  () => props.schedule,
  () => props.meta,
)

const adjustSubmitting = ref(false)
const adjustForm = reactive<DutyScheduleAdjustData>({
  dutyDate: '',
  shiftId: 0,
  groupId: 0,
  reason: '',
})

watch(visible, (value) => {
  if (!value || !props.day || !props.shift) return
  const cell = scheduleCell(props.day, props.shift.shiftId)
  adjustForm.dutyDate = props.day.date
  adjustForm.shiftId = props.shift.shiftId
  adjustForm.groupId = cell?.groupId ?? 0
  adjustForm.reason = ''
})

// F-06：调班目标班组当天已排其他班次时，提示确认后会自动互换班次
const adjustSwapHint = computed(() => {
  const day = props.day
  const shift = props.shift
  const groupId = adjustForm.groupId
  if (!day || !shift || !groupId) return ''
  if (!groupInOtherShift(day, groupId, shift.shiftId)) return ''
  return `该班组当日已排 ${groupShiftLabel(day, groupId)}，确认调班后将自动互换班次`
})

async function saveAdjust() {
  if (!props.schedule || !props.day || !props.shift) return
  if (adjustForm.groupId === scheduleCell(props.day, props.shift.shiftId)?.groupId) {
    ElMessage.warning('请选择不同的班组')
    return
  }
  if (adjustForm.reason.trim().length < 2) {
    ElMessage.warning('请填写至少 2 个字的调班原因')
    return
  }
  adjustSubmitting.value = true
  try {
    const updated = await adjustDutySchedule(props.schedule.scheduleId, {
      dutyDate: adjustForm.dutyDate,
      shiftId: adjustForm.shiftId,
      groupId: adjustForm.groupId,
      reason: adjustForm.reason.trim(),
    })
    emit('saved', updated)
    visible.value = false
    ElMessage.success('临时调班已生效，排班保持已发布状态')
  } catch {
    return
  } finally {
    adjustSubmitting.value = false
  }
}
</script>

<template>
  <el-drawer
    v-model="visible"
    :title="`临时调班 - ${day?.date || ''} ${shift?.label || ''}`"
    size="var(--drawer-sm)"
    :close-on-click-modal="false"
  >
    <div class="adjust-panel">
      <el-alert
        type="warning"
        :closable="false"
        show-icon
        title="已发布排班可直接调班，不会撤回整月排班，也不会中断考勤与交接班。"
      />
      <el-form label-position="top" class="adjust-form">
        <el-form-item label="当前班组">
          <strong>{{ day && shift ? cellGroupName(day, shift.shiftId, scheduleCell(day, shift.shiftId)?.groupId || 0) : '—' }}</strong>
        </el-form-item>
        <el-form-item label="调整后班组" required>
          <el-select v-model="adjustForm.groupId" placeholder="新班组" style="width: 100%">
            <el-option
              v-for="group in meta.groups"
              :key="group.groupId"
              :label="`${group.groupName}（组长 ${group.leaderName || '未设置'}）`"
              :value="group.groupId"
            />
          </el-select>
          <div v-if="adjustSwapHint" class="adjust-swap-hint">{{ adjustSwapHint }}</div>
        </el-form-item>
        <el-form-item label="调班原因" required>
          <el-input v-model="adjustForm.reason" type="textarea" :rows="3" maxlength="200" show-word-limit placeholder="请填写调班原因，至少 2 个字" />
        </el-form-item>
      </el-form>
    </div>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="adjustSubmitting" @click="saveAdjust">确认调班</el-button>
    </template>
  </el-drawer>
</template>

<style scoped>
.adjust-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.adjust-form {
  margin-top: 4px;
}

.adjust-swap-hint {
  margin-top: 6px;
  padding: 6px 10px;
  border-radius: 6px;
  background: var(--warning-bg);
  color: var(--warning-ink);
  font-size: 12px;
  line-height: 1.5;
}
</style>
