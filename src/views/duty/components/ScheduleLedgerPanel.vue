<script setup lang="ts">
import { Download, Refresh } from '@element-plus/icons-vue'
import type { DutyGroup, DutyScheduleLedger } from '@/types/dutySchedule'
import { formatDateTime } from '@/utils/format'
import { exportLedgerCsv } from '@/composables/useScheduleExport'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'

const props = defineProps<{
  ledger: DutyScheduleLedger | null
  loading: boolean
  groups: DutyGroup[]
  users: Array<{ userId: number; nickName: string }>
}>()

const emit = defineEmits<{
  change: []
  'open-month': [month: string]
  'open-logs': [scheduleId: number]
}>()

function exportLedger() {
  exportLedgerCsv(props.ledger)
}

const year = defineModel<string>('year', { required: true })
const status = defineModel<string>('status', { required: true })
const groupId = defineModel<number | undefined>('groupId')
const userId = defineModel<number | undefined>('userId')
</script>

<template>
  <AppWorkspaceCard v-loading="loading" class="ledger-card">
    <template #toolbar>
      <AppFilterBar actions-end>
        <el-date-picker
          v-model="year"
          class="year-filter"
          type="year"
          value-format="YYYY"
          format="YYYY年"
          :clearable="false"
          aria-label="排班年份"
          @change="emit('change')"
        />
        <el-select
          v-model="status"
          clearable
          placeholder="全部状态"
          aria-label="排班状态"
          @change="emit('change')"
        >
          <el-option label="已发布" value="PUBLISHED" />
          <el-option label="编制中" value="DRAFT" />
        </el-select>
        <el-select
          v-model="groupId"
          clearable
          placeholder="全部班组"
          aria-label="班组"
          @change="emit('change')"
        >
          <el-option v-for="group in groups" :key="group.groupId" :label="group.groupName" :value="group.groupId" />
        </el-select>
        <el-select
          v-model="userId"
          clearable
          filterable
          placeholder="全部人员"
          aria-label="人员"
          @change="emit('change')"
        >
          <el-option v-for="user in users" :key="user.userId" :label="user.nickName" :value="user.userId" />
        </el-select>
        <template #actions>
          <el-button
            v-permission="'emg:duty:schedule:export'"
            :icon="Download"
            @click="exportLedger"
            >导出年度台账</el-button
          >
          <el-button
            :icon="Refresh"
            circle
            title="刷新"
            aria-label="刷新"
            :loading="loading"
            @click="emit('change')"
          />
        </template>
      </AppFilterBar>
    </template>
    <div class="ledger-body">
      <div class="ledger-summary">
        <div><span>排班月份</span><strong>{{ ledger?.summary.totalMonths || 0 }}</strong></div>
        <div><span>已发布</span><strong>{{ ledger?.summary.publishedMonths || 0 }}</strong></div>
        <div><span>编制中</span><strong>{{ ledger?.summary.draftMonths || 0 }}</strong></div>
        <div><span>调班次数</span><strong>{{ ledger?.summary.totalChanges || 0 }}</strong></div>
        <div><span>岗位总数</span><strong>{{ ledger?.summary.totalDutySlots || 0 }}</strong></div>
      </div>
      <el-table :data="ledger?.months || []" class="ledger-table">
        <el-table-column prop="scheduleMonth" label="月份" width="90" />
        <el-table-column label="状态" width="80" align="center">
          <template #default="{ row }">
            <AppStatusTag
              :status="row.status === 'PUBLISHED' ? '已发布' : '编制中'"
              :type="row.status === 'PUBLISHED' ? 'success' : 'info'"
            />
          </template>
        </el-table-column>
        <el-table-column label="版本" width="56">
          <template #default="{ row }">v{{ row.version }}</template>
        </el-table-column>
        <el-table-column label="班次" min-width="110">
          <template #default="{ row }">{{ row.shiftNames.join('、') || '—' }}</template>
        </el-table-column>
        <el-table-column label="覆盖率" width="72">
          <template #default="{ row }">{{ row.coveragePercent }}%</template>
        </el-table-column>
        <el-table-column prop="publishByName" label="发布人" width="80" />
        <el-table-column label="发布时间" width="150">
          <template #default="{ row }">{{ formatDateTime(row.publishTime) }}</template>
        </el-table-column>
        <el-table-column prop="changeCount" label="调班" width="56" />
        <el-table-column label="考勤正常率" width="96">
          <template #default="{ row }">{{ row.attendanceNormalRate == null ? '—' : `${row.attendanceNormalRate}%` }}</template>
        </el-table-column>
        <el-table-column prop="handoverConfirmedCount" label="已确认交接" width="90" />
        <el-table-column label="操作" width="150" fixed="right" align="center">
          <template #default="{ row }">
            <el-button link type="primary" @click="emit('open-month', row.scheduleMonth)">查看月度</el-button>
            <el-button link type="primary" @click="emit('open-logs', row.scheduleId)">变更记录</el-button>
          </template>
        </el-table-column>
        <template #empty>
          <AppEmptyState compact description="暂无排班台账" />
        </template>
      </el-table>
      <div class="ledger-section-title">班组年度班次均衡</div>
      <el-table :data="ledger?.groupStats || []" class="ledger-table">
        <el-table-column prop="groupName" label="班组" min-width="140" />
        <el-table-column prop="leaderName" label="组长" width="100" />
        <el-table-column prop="totalDays" label="总值班天数" width="110" />
        <el-table-column label="白班 / 中班 / 夜班" min-width="220">
          <template #default="{ row }">
            <el-tag v-for="(count, name) in row.shiftCounts" :key="name" class="shift-count-tag" effect="plain">
              {{ name }} {{ count }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="specialDateDays" label="特殊日期值班" width="120" />
        <el-table-column prop="restDays" label="轮休天数" width="100" />
        <template #empty>
          <AppEmptyState compact description="暂无班组统计" />
        </template>
      </el-table>
    </div>
  </AppWorkspaceCard>
</template>

<style scoped>
.ledger-card {
  flex: 1;
  min-height: 0;
}

.ledger-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 12px 16px;
}

.year-filter {
  width: 150px;
}

.ledger-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 22px;
  margin-bottom: 14px;
  padding: 12px 14px;
  border-radius: var(--r-card);
  background: var(--bg);
}

.ledger-summary div {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.ledger-summary span {
  color: var(--text-secondary);
  font-size: 12px;
}

.ledger-summary strong {
  font-size: 18px;
}

.ledger-table {
  margin-bottom: 14px;
}

.ledger-section-title {
  margin: 16px 0 10px;
  font-weight: 600;
}

.shift-count-tag {
  margin: 2px 6px 2px 0;
}
</style>
