<script setup lang="ts">
defineProps<{
  title: string
  description?: string
}>()
</script>

<template>
  <!-- 与 AppPageHeader 对齐的紧凑单行页头，兼容现有系统页默认插槽调用 -->
  <header class="system-page-header">
    <div class="header-copy">
      <h1>{{ title }}</h1>
      <p v-if="description">{{ description }}</p>
    </div>
    <div class="header-actions"><slot /></div>
  </header>
</template>

<style scoped>
.system-page-header {
  display: flex;
  flex: 0 0 auto;
  min-height: 36px;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.header-copy {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
}

h1 {
  margin: 0;
  color: var(--ink);
  font-size: 16px;
  font-weight: 600;
  line-height: 24px;
  white-space: nowrap;
}

p {
  min-width: 0;
  margin: 0;
  overflow: hidden;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 20px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.header-actions {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

@media (max-width: 700px) {
  .system-page-header {
    flex-wrap: wrap;
    align-items: flex-start;
  }

  .header-copy {
    flex-wrap: wrap;
  }

  p {
    display: none;
  }
}
</style>
