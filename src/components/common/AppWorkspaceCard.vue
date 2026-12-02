<script setup lang="ts">
withDefaults(
  defineProps<{
    padded?: boolean
    flushTabs?: boolean
  }>(),
  {
    padded: true,
    flushTabs: true,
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
    <div class="app-workspace-card__body" :class="{ 'is-padded': padded }">
      <slot />
    </div>
    <div v-if="$slots.footer" class="app-workspace-card__footer">
      <slot name="footer" />
    </div>
  </section>
</template>

<style scoped>
.app-workspace-card {
  display: flex;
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
  padding: 0 20px;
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
  padding: 12px 20px 0;
}

.app-workspace-card__body {
  min-height: 0;
  flex: 1;
}

.app-workspace-card__body.is-padded {
  padding: 16px 20px;
}

.app-workspace-card__footer {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 20px;
  border-top: 1px solid var(--border-divider);
}
</style>
