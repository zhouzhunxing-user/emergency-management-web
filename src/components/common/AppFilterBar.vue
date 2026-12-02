<script setup lang="ts">
withDefaults(
  defineProps<{
    compact?: boolean
  }>(),
  {
    compact: false,
  },
)
</script>

<template>
  <div class="app-filter-bar" :class="{ 'is-compact': compact }">
    <slot />
    <div v-if="$slots.actions" class="app-filter-bar__actions">
      <slot name="actions" />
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
