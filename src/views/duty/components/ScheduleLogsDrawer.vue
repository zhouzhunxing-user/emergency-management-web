<script setup lang="ts">
import { ref, watch } from 'vue'
import { getDutyScheduleLogs } from '@/api/dutySchedule'
import type { DutyScheduleLog } from '@/types/dutySchedule'
import { formatDateTime } from '@/utils/format'
import { isDefaultLogReason, logActionLabel, logActionTagType } from '@/composables/useScheduleBoard'
import AppEmptyState from '@/components/common/AppEmptyState.vue'

const props = defineProps<{
  scheduleId: number | undefined
}>()

const visible = defineModel<boolean>({ required: true })

const logsLoading = ref(false)
const logs = ref<DutyScheduleLog[]>([])

async function loadLogs(scheduleId: number) {
  logsLoading.value = true
  try {
    logs.value = await getDutyScheduleLogs(scheduleId)
  } catch {
    logs.value = []
  } finally {
    logsLoading.value = false
  }
}

watch(
  [visible, () => props.scheduleId],
  ([value, scheduleId]) => {
    if (!value || !scheduleId) return
    void loadLogs(scheduleId)
  },
)
</script>

<template>
  <el-drawer v-model="visible" title="排班变更记录" size="var(--drawer-md)">
    <div v-loading="logsLoading">
      <AppEmptyState v-if="!logs.length" description="暂无变更记录" />
      <el-timeline v-else class="log-timeline">
        <el-timeline-item v-for="log in logs" :key="log.logId">
          <div class="log-item">
            <div class="log-head">
              <span class="log-main">
                <el-tag size="small" effect="plain" :type="logActionTagType(log.action)">
                  {{ logActionLabel(log.action) }}
                </el-tag>
                <span class="log-version">v{{ log.version }}</span>
                <span class="log-operator">{{ log.operatorName || '系统' }}</span>
              </span>
              <span class="log-time">{{ formatDateTime(log.occurredAt) }}</span>
            </div>
            <template v-if="log.action === 'ADJUST'">
              <p class="log-detail">
                {{ log.dutyDate }} {{ log.shiftName }}：{{ log.beforeGroupName || '空' }} → {{ log.afterGroupName || '空' }}
                <span v-if="log.swappedShiftName">（与 {{ log.swappedShiftName }} 互换）</span>
              </p>
              <p v-if="log.reason" class="log-reason">{{ log.reason }}</p>
            </template>
            <p v-else-if="log.reason && !isDefaultLogReason(log)" class="log-reason">{{ log.reason }}</p>
          </div>
        </el-timeline-item>
      </el-timeline>
    </div>
  </el-drawer>
</template>

<style scoped>
.log-timeline :deep(.el-timeline-item) {
  padding-bottom: 10px;
}

.log-timeline :deep(.el-timeline-item:last-child) {
  padding-bottom: 0;
}

.log-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.log-main {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.log-version,
.log-operator,
.log-time,
.log-reason {
  color: var(--text-secondary);
  font-size: 12px;
}

.log-item p {
  margin: 3px 0 0;
}

.log-detail {
  margin: 3px 0 0;
  font-size: 12px;
}
</style>
