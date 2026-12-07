<script setup lang="ts">
withDefaults(
  defineProps<{
    padded?: boolean
    flushTabs?: boolean
    /** 非表格详情内容开启内部滚动；表格场景由 el-table height="100%" 自行滚动 */
    scrollable?: boolean
  }>(),
  {
    padded: true,
    flushTabs: true,
    scrollable: false,
  },
)
</script>

<template>
  <section class="app-workspace-card">
    <div v-if="$slots.tabs" class="app-workspace-card__tabs" :class="{ 'is-flush': flushTabs }">
      <slot name="tabs" />
    </div>
    <div v-if="$slots.toolbar" class="app-workspace-card__toolbar">
      <slot name="toolbar" />
    </div>
    <div
      class="app-workspace-card__body"
      :class="{ 'is-padded': padded, 'is-scrollable': scrollable }"
    >
      <slot />
    </div>
    <div v-if="$slots.footer" class="app-workspace-card__footer">
      <slot name="footer" />
    </div>
  </section>
</template>

<style scoped>
/* 标准锁高 Flex 容器：撑满父级剩余高度，只有内部数据区滚动 */
.app-workspace-card {
  display: flex;
  height: 100%;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--border-light);
  border-radius: var(--r-card);
  background: var(--bg-card);
  box-shadow: var(--shadow-card);
}

.app-workspace-card__tabs {
  flex: 0 0 auto;
  padding: 0 16px;
  border-bottom: 1px solid var(--border-light);
}

.app-workspace-card__tabs.is-flush :deep(.el-tabs__header) {
  margin: 0;
}

.app-workspace-card__tabs :deep(.el-tabs__nav-wrap::after) {
  display: none;
}

.app-workspace-card__toolbar {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 10px 16px;
  border-bottom: 1px solid var(--border-divider);
}

.app-workspace-card__body {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  overflow: hidden;
}

.app-workspace-card__body.is-padded {
  padding: 12px 16px;
}

.app-workspace-card__body.is-scrollable {
  overflow: auto;
}

.app-workspace-card__footer {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 16px;
  border-top: 1px solid var(--border-divider);
}
</style>
