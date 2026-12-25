<script setup lang="ts">
import { ref, watch } from 'vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import { pageStatEvents } from '@/api/visualization'
import {
  EVENT_STATUS_LABELS,
  formatMoney,
  levelTone,
  queryText,
} from '@/utils/visualization'
import type { EventStatQuery, EventStatRow } from '@/types/visualization'

const props = withDefaults(
  defineProps<{
    modelValue: boolean
    query: EventStatQuery
    title?: string
  }>(),
  { title: '事件明细' },
)

const emit = defineEmits<{ 'update:modelValue': [value: boolean] }>()

const loading = ref(false)
const rows = ref<EventStatRow[]>([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)
const detail = ref<EventStatRow | null>(null)

watch(
  () => props.modelValue,
  (visible) => {
    if (visible) {
      page.value = 1
      void load()
    }
  },
)

async function load() {
  loading.value = true
  try {
    const result = await pageStatEvents(props.query, page.value, pageSize.value)
    rows.value = result.records
    total.value = result.total
  } catch {
    rows.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

function changePage(value: number) {
  page.value = value
  void load()
}

function changeSize(value: number) {
  pageSize.value = value
  page.value = 1
  void load()
}
</script>

<template>
  <el-drawer
    :model-value="modelValue"
    :title="title"
    size="var(--drawer-lg)"
    destroy-on-close
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="event-drawer">
      <el-alert type="info" :closable="false" class="event-drawer__query">
        <template #title>当前筛选：{{ queryText(query) }}</template>
      </el-alert>
      <el-table
        v-loading="loading"
        :data="rows"
        size="small"
        @row-click="(row: EventStatRow) => (detail = row)"
      >
        <template #empty>
          <AppEmptyState compact description="当前筛选条件下没有事件" />
        </template>
        <el-table-column prop="eventNo" label="事件编号" width="150" />
        <el-table-column prop="title" label="事件标题" min-width="220" show-overflow-tooltip />
        <el-table-column prop="orgName" label="所属机构" width="130" show-overflow-tooltip />
        <el-table-column prop="category" label="类别" width="110" />
        <el-table-column label="级别" width="80">
          <template #default="{ row }">
            <AppStatusTag
              v-if="row.level"
              :status="row.level"
              :type="levelTone(row.level)"
            />
            <span v-else class="muted">待确认</span>
          </template>
        </el-table-column>
        <el-table-column prop="region" label="区域" width="110" />
        <el-table-column prop="occurredAt" label="发生时间" width="160" />
        <el-table-column label="直接损失" width="110" align="right">
          <template #default="{ row }">{{ formatMoney(row.directLoss) }}</template>
        </el-table-column>
        <el-table-column label="来源" width="90">
          <template #default="{ row }">
            <el-tag v-if="row.isHistory === 1" size="small" type="warning">历史导入</el-tag>
            <span v-else class="muted">系统</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="80" fixed="right" align="center">
          <template #default="{ row }">
            <el-button link type="primary" @click.stop="detail = row">查看</el-button>
          </template>
        </el-table-column>
      </el-table>
      <AppPagination
        :page="page"
        :page-size="pageSize"
        :total="total"
        @update:page="changePage"
        @update:page-size="changeSize"
      >
        共 {{ total }} 条事件
      </AppPagination>
    </div>

    <el-dialog
      :model-value="Boolean(detail)"
      title="事件详情"
      width="640px"
      @update:model-value="detail = null"
    >
      <el-descriptions v-if="detail" :column="2" border size="small">
        <el-descriptions-item label="事件编号">{{ detail.eventNo }}</el-descriptions-item>
        <el-descriptions-item label="所属机构">{{ detail.orgName }}</el-descriptions-item>
        <el-descriptions-item label="事件标题" :span="2">{{ detail.title }}</el-descriptions-item>
        <el-descriptions-item label="事件类别">{{ detail.category }}</el-descriptions-item>
        <el-descriptions-item label="事件级别">{{ detail.level || '待确认' }}</el-descriptions-item>
        <el-descriptions-item label="区域">{{ detail.region || '—' }}</el-descriptions-item>
        <el-descriptions-item label="路段">{{ detail.road || '—' }}</el-descriptions-item>
        <el-descriptions-item label="发生时间">{{ detail.occurredAt || '—' }}</el-descriptions-item>
        <el-descriptions-item label="上报时间">{{ detail.reportedAt || '—' }}</el-descriptions-item>
        <el-descriptions-item label="到场时间">{{ detail.arrivedAt || '—' }}</el-descriptions-item>
        <el-descriptions-item label="恢复通行">{{ detail.recoveredAt || '—' }}</el-descriptions-item>
        <el-descriptions-item label="结束时间">{{ detail.closedAt || '—' }}</el-descriptions-item>
        <el-descriptions-item label="事件状态">
          {{ EVENT_STATUS_LABELS[detail.status] || detail.status }}
        </el-descriptions-item>
        <el-descriptions-item label="处置结果">
          {{ detail.outcomeStatus === 'CONFIRMED' ? '已登记' : '未登记' }}
        </el-descriptions-item>
        <el-descriptions-item label="直接经济损失">{{ formatMoney(detail.directLoss) }}</el-descriptions-item>
        <el-descriptions-item label="数据来源">
          {{ detail.isHistory === 1 ? '历史导入' : '系统登记' }}
        </el-descriptions-item>
      </el-descriptions>
      <template #footer>
        <el-button @click="detail = null">关闭</el-button>
      </template>
    </el-dialog>
  </el-drawer>
</template>

<style scoped>
.event-drawer {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.event-drawer__query {
  flex: 0 0 auto;
}

.muted {
  color: var(--text-muted);
}
</style>
