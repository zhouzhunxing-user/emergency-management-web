<script setup lang="ts">
import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { CircleCheck } from '@element-plus/icons-vue'
import { updateDutyScheduleCell } from '@/api/dutySchedule'
import type { DutySchedule, DutyScheduleMeta } from '@/types/dutySchedule'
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

const { groupShiftLabel, groupInOtherShift } = useScheduleBoard(
  () => props.schedule,
  () => props.meta,
)

const assignGroupId = ref<number>()

watch(visible, (value) => {
  if (!value || !props.day || !props.shift) return
  assignGroupId.value = props.day.cells[props.shift.shiftId]?.[0]
})

function groupInOtherActiveShift(groupId: number) {
  return props.day && props.shift
    ? groupInOtherShift(props.day, groupId, props.shift.shiftId)
    : false
}

function groupActiveShiftLabel(groupId: number) {
  return props.day ? groupShiftLabel(props.day, groupId) : ''
}

async function saveAssign() {
  if (!props.schedule || !props.day || !props.shift || !assignGroupId.value) {
    ElMessage.warning('请选择一个班组')
    return
  }
  try {
    const updated = await updateDutyScheduleCell({
      scheduleId: props.schedule.scheduleId,
      dutyDate: props.day.date,
      shiftId: props.shift.shiftId,
      groupId: assignGroupId.value,
    })
    emit('saved', updated)
    visible.value = false
    ElMessage.success('班组调整已保存')
  } catch {
    return
  }
}
</script>

<template>
  <el-drawer
    v-model="visible"
    :title="`调整班组 - ${day?.date || ''} ${shift?.label || ''}`"
    size="var(--drawer-sm)"
    :close-on-click-modal="false"
  >
    <div v-if="day" class="assign-panel">
      <div class="assign-summary">
        <div>
          <span>当前班次</span>
          <strong>{{ shift?.label }}</strong>
          <small>{{ shift?.time }}</small>
        </div>
        <div>
          <span>需要班组</span>
          <strong>1 个</strong>
          <small>每个班组包含组长和组员</small>
        </div>
      </div>
      <div class="group-option-list">
        <button
          v-for="group in meta.groups"
          :key="group.groupId"
          type="button"
          class="group-option"
          :class="{
            'is-selected': assignGroupId === group.groupId,
            'has-other-shift': groupInOtherActiveShift(group.groupId),
          }"
          @click="assignGroupId = group.groupId"
        >
          <span class="group-color" />
          <span class="group-option-copy">
            <strong>{{ group.groupName }}</strong>
            <small>
              组长 {{ group.leaderName || '未设置' }} ·
              {{ group.memberNames.join('、') || '暂无组员' }}
            </small>
            <em v-if="groupInOtherActiveShift(group.groupId)">
              当天已排 {{ groupActiveShiftLabel(group.groupId) }}，选择后交换班次
            </em>
          </span>
          <el-icon v-if="assignGroupId === group.groupId" aria-hidden="true"><CircleCheck /></el-icon>
        </button>
      </div>
    </div>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" @click="saveAssign">保存调整</el-button>
    </template>
  </el-drawer>
</template>

<style scoped>
.assign-panel {
  padding: 2px;
}

.assign-summary {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
  margin-bottom: 16px;
}

.assign-summary > div {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px;
  border-radius: 7px;
  background: var(--hover);
}

.assign-summary span,
.assign-summary small {
  color: var(--ink-4);
  font-size: 11px;
}

.assign-summary strong {
  color: var(--ink-2);
  font-size: 15px;
}

.group-option-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.group-option {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 10px;
  padding: 10px;
  border: 1px solid var(--line);
  border-radius: 7px;
  background: #fff;
  text-align: left;
  cursor: pointer;
}

.group-option:hover {
  border-color: var(--primary-line);
}

.group-option.is-selected {
  border-color: var(--primary);
  background: var(--primary-soft);
}

.group-option.has-other-shift {
  background: var(--warning-bg);
}

.group-color {
  display: block;
  width: 6px;
  height: 22px;
  flex: 0 0 auto;
  border-radius: 4px;
  background: var(--brand);
}

.group-option-copy {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 2px;
}

.group-option-copy strong {
  color: var(--ink-2);
  font-size: 13px;
}

.group-option-copy small {
  overflow: hidden;
  color: var(--ink-4);
  font-size: 10px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.group-option-copy em {
  color: var(--danger);
  font-size: 10px;
  font-style: normal;
}

.group-option :deep(.el-icon) {
  color: var(--brand);
}
</style>
