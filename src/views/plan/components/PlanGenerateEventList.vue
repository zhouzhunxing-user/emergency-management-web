<script setup lang="ts">
import { Refresh, Search } from '@element-plus/icons-vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import { formatDateTime } from '@/utils/format'
import type { PlanEvent } from '@/types/plan'
import { EVENT_STATUS, statusLabel, statusTag } from '@/composables/usePlanGenerateHelpers'

defineProps<{
  events: PlanEvent[]
  loading: boolean
  currentEventId?: number
  eventTypes: string[]
  emptyDescription: string
  showSwitchChildren: boolean
}>()
const status = defineModel<string>('status', { required: true })
const category = defineModel<string>('category', { required: true })
const keyword = defineModel<string>('keyword', { required: true })
const emit = defineEmits<{
  search: []
  reset: []
  select: [event: PlanEvent]
  'switch-children': []
  refresh: []
}>()
</script>

<template>
  <aside class="event-panel">
    <div class="panel-head">
      <span>事件列表（{{ events.length }}）</span>
      <el-button
        :icon="Refresh"
        circle
        text
        size="small"
        title="刷新"
        aria-label="刷新"
        :loading="loading"
        @click="emit('refresh')"
      />
    </div>
    <div class="event-filters">
      <el-select
        v-model="status"
        placeholder="状态"
        clearable
        size="small"
        style="width: 100%"
        @change="emit('search')"
      >
        <el-option v-for="(label, value) in EVENT_STATUS" :key="value" :label="label" :value="value" />
      </el-select>
      <el-select
        v-model="category"
        placeholder="事件类别"
        clearable
        size="small"
        style="width: 100%"
        @change="emit('search')"
      >
        <el-option v-for="item in eventTypes" :key="item" :label="item" :value="item" />
      </el-select>
      <div class="keyword-row">
        <el-input
          v-model="keyword"
          placeholder="标题 / 位置 / 关键字"
          clearable
          size="small"
          @keyup.enter="emit('search')"
        />
        <el-button type="primary" size="small" :icon="Search" @click="emit('search')">查询</el-button>
        <el-button size="small" :icon="Refresh" @click="emit('reset')">重置</el-button>
      </div>
    </div>
    <div v-loading="loading" class="event-list">
      <button
        v-for="item in events"
        :key="item.eventId"
        type="button"
        class="event-item"
        :class="{ active: currentEventId === item.eventId }"
        @click="emit('select', item)"
      >
        <div class="event-title">{{ item.title }}</div>
        <div class="event-meta">
          <AppStatusTag :status="statusLabel(item.status)" :type="statusTag(item.status)" />
          <span>{{ item.category }}</span>
          <span>{{ item.level || '级别待确认' }}</span>
        </div>
        <div class="event-sub">
          {{ item.eventNo }}｜{{ formatDateTime(item.occurredAt || item.createTime) }}
        </div>
      </button>
      <AppEmptyState v-if="!loading && !events.length" :description="emptyDescription">
        <el-button v-if="showSwitchChildren" size="small" type="primary" @click="emit('switch-children')"
          >切换为含下级查看</el-button
        >
      </AppEmptyState>
    </div>
  </aside>
</template>

<style scoped>
.event-panel {
  display: flex;
  width: 320px;
  min-height: 0;
  flex: none;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
}
.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  border-bottom: 1px solid var(--line-2);
  font-weight: 600;
}
.event-filters {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 10px 12px;
  border-bottom: 1px solid var(--line-2);
}
.keyword-row {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

/* 左栏较窄：关键字输入框独占一行，按钮在下一行等宽排布，避免输入框被压到不可用 */
.keyword-row :deep(.el-input) {
  flex: 1 1 100%;
}

.keyword-row :deep(.el-button) {
  flex: 1 1 0;
  margin-left: 0;
}

.event-list {
  min-height: 0;
  flex: 1;
  overflow-y: auto;
  padding: 6px;
}
.event-item {
  display: block;
  width: 100%;
  margin-bottom: 6px;
  padding: 10px 12px;
  border: 1px solid transparent;
  border-radius: var(--r-card);
  background: var(--surface-subtle);
  text-align: left;
  cursor: pointer;
  transition: all 0.15s;
}
.event-item:hover {
  border-color: var(--primary-line);
  background: var(--primary-soft);
}
.event-item.active {
  border-color: var(--primary);
  background: var(--primary-soft);
}
.event-title {
  color: var(--ink);
  font-size: 13.5px;
  font-weight: 600;
  line-height: 1.4;
}
.event-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-top: 6px;
  color: var(--ink-4);
  font-size: 12px;
}
.event-sub {
  margin-top: 4px;
  color: var(--ink-5);
  font-size: 11.5px;
}
@media (max-width: 1200px) {
  .event-panel {
    width: 100%;
    height: 320px;
  }
}
</style>
