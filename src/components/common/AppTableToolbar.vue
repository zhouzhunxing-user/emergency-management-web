<script setup lang="ts">
import { Refresh } from '@element-plus/icons-vue'

withDefaults(
  defineProps<{
    loading?: boolean
    showRefresh?: boolean
  }>(),
  {
    loading: false,
    showRefresh: true,
  },
)

const emit = defineEmits<{
  refresh: []
}>()
</script>

<template>
  <div class="app-table-toolbar">
    <div class="app-table-toolbar__left">
      <slot name="left" />
    </div>
    <div class="app-table-toolbar__right">
      <slot name="right" />
      <el-button
        v-if="showRefresh"
        :icon="Refresh"
        circle
        text
        title="刷新"
        aria-label="刷新"
        :loading="loading"
        @click="emit('refresh')"
      />
    </div>
  </div>
</template>

<style scoped>
.app-table-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 12px;
}

.app-table-toolbar__left,
.app-table-toolbar__right {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.app-table-toolbar__right {
  margin-left: auto;
}
</style>
