<script setup lang="ts">
import { Search } from '@element-plus/icons-vue'

withDefaults(
  defineProps<{
    compact?: boolean
    /** 开启内置标准化「查询 / 重置」按钮组（若外部传入 #actions 插槽则以插槽为准） */
    showActions?: boolean
    loading?: boolean
    searchText?: string
    resetText?: string
    showReset?: boolean
  }>(),
  {
    compact: false,
    showActions: false,
    loading: false,
    searchText: '查询',
    resetText: '重置',
    showReset: true,
  },
)

const emit = defineEmits<{
  search: []
  reset: []
}>()
</script>

<template>
  <div class="app-filter-bar" :class="{ 'is-compact': compact }">
    <slot />
    <div v-if="$slots.actions || showActions" class="app-filter-bar__actions">
      <slot name="actions">
        <el-button type="primary" :icon="Search" :loading="loading" @click="emit('search')">
          {{ searchText }}
        </el-button>
        <el-button v-if="showReset" @click="emit('reset')">{{ resetText }}</el-button>
      </slot>
    </div>
  </div>
</template>

<style scoped>
.app-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.app-filter-bar :deep(.el-input) {
  width: 150px;
}

.app-filter-bar :deep(.el-input.app-filter-keyword) {
  width: 220px;
}

.app-filter-bar :deep(.el-select) {
  width: 150px;
}

.app-filter-bar :deep(.el-date-editor--daterange) {
  width: 250px;
}

.app-filter-bar :deep(.el-date-editor--date) {
  width: 150px;
}

.app-filter-bar__actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.app-filter-bar.is-compact {
  gap: 6px;
}
</style>
