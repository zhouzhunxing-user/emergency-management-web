<script setup lang="ts">
withDefaults(
  defineProps<{
    title: string
    description?: string
    eyebrow?: string
  }>(),
  {
    description: '',
    eyebrow: '',
  },
)
</script>

<template>
  <header class="app-page-header">
    <div class="app-page-header__main">
      <div v-if="eyebrow" class="app-page-header__eyebrow">{{ eyebrow }}</div>
      <h1>{{ title }}</h1>
      <p v-if="description">{{ description }}</p>
    </div>
    <div v-if="$slots.actions" class="app-page-header__actions">
      <slot name="actions" />
    </div>
  </header>
</template>

<style scoped>
.app-page-header {
  display: flex;
  flex: 0 0 auto;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
}

.app-page-header__main {
  min-width: 0;
}

.app-page-header__eyebrow {
  margin-bottom: 2px;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 18px;
}

.app-page-header h1 {
  margin: 0;
  color: var(--text-primary);
  font-size: 18px;
  font-weight: 600;
  line-height: 26px;
}

.app-page-header p {
  margin: 4px 0 0;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 18px;
}

.app-page-header__actions {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

@media (max-width: 760px) {
  .app-page-header {
    flex-direction: column;
    gap: 10px;
  }
}
</style>
