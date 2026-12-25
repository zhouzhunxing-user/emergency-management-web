<script setup lang="ts">
import type { DutyMySchedule } from '@/types/dutySchedule'
import { Refresh } from '@element-plus/icons-vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'

defineProps<{
  my: DutyMySchedule | null
  loading: boolean
}>()

const emit = defineEmits<{
  change: []
}>()

const month = defineModel<string>('month', { required: true })
</script>

<template>
  <AppWorkspaceCard class="my-schedule-card">
    <template #toolbar>
      <AppFilterBar actions-end :loading="loading">
        <el-date-picker
          v-model="month"
          class="month-filter"
          type="month"
          value-format="YYYY-MM"
          format="YYYY年MM月"
          :clearable="false"
          aria-label="值班月份"
          @change="emit('change')"
        />
        <template #actions>
          <el-button :icon="Refresh" circle title="刷新" aria-label="刷新" :loading="loading" @click="emit('change')" />
        </template>
      </AppFilterBar>
    </template>
    <div v-loading="loading" class="my-schedule-body">
      <el-alert
        v-if="my && !my.published"
        type="info"
        :closable="false"
        show-icon
        :title="`${my.scheduleMonth} 排班尚未发布`"
      />
      <template v-else-if="my">
        <div class="my-summary">
          <div><span>本月应值</span><strong>{{ my.totalShifts }} 班</strong></div>
          <div v-for="(count, name) in my.shiftCounts" :key="name">
            <span>{{ name }}</span><strong>{{ count }} 班</strong>
          </div>
          <div><span>剩余待值</span><strong>{{ my.upcomingCount }} 班</strong></div>
        </div>
        <el-table :data="my.items" class="my-table">
          <el-table-column label="日期" width="120">
            <template #default="{ row }">{{ row.dutyDate }} {{ row.weekday }}</template>
          </el-table-column>
          <el-table-column label="特殊日期" width="110">
            <template #default="{ row }">
              <el-tag v-if="row.specialDateName" type="warning" effect="plain">{{ row.specialDateName }}</el-tag>
              <span v-else>—</span>
            </template>
          </el-table-column>
          <el-table-column prop="shiftName" label="班次" width="90" />
          <el-table-column prop="shiftTime" label="时间" width="120" />
          <el-table-column prop="groupName" label="班组" min-width="130" />
          <el-table-column label="角色" width="90">
            <template #default="{ row }">{{ row.leader ? '值班长' : '组员' }}</template>
          </el-table-column>
          <el-table-column label="同班同事" min-width="180">
            <template #default="{ row }">{{ row.teammates.join('、') || '—' }}</template>
          </el-table-column>
          <el-table-column label="请假" width="150">
            <template #default="{ row }">
              <el-tag v-if="row.onLeave" type="warning" effect="plain">请假 {{ row.leavePeriod }}</el-tag>
              <span v-else>—</span>
            </template>
          </el-table-column>
          <template #empty>
            <AppEmptyState compact description="暂无排班明细" />
          </template>
        </el-table>
      </template>
      <AppEmptyState v-else-if="!loading" description="暂无我的值班安排" />
    </div>
  </AppWorkspaceCard>
</template>

<style scoped>
.my-schedule-card {
  flex: 1;
  min-height: 0;
}

.my-schedule-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 12px 16px;
}

.month-filter {
  width: 150px;
}

.my-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 22px;
  margin-bottom: 14px;
  padding: 12px 14px;
  border-radius: var(--r-card);
  background: var(--bg);
}

.my-summary div {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.my-summary span {
  color: var(--text-secondary);
  font-size: 12px;
}

.my-summary strong {
  font-size: 18px;
}

.my-table {
  margin-bottom: 14px;
}
</style>
