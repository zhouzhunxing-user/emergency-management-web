<script setup lang="ts">
withDefaults(
  defineProps<{
    asideTitle?: string
    loading?: boolean
    width?: string
    flat?: boolean
  }>(),
  {
    asideTitle: '评估对象',
    loading: false,
    width: '300px',
    flat: false,
  },
)
</script>

<template>
  <section class="eval-workspace" :class="{ 'is-flat': flat }">
    <aside class="eval-workspace__aside" :style="{ width }">
      <div class="eval-workspace__aside-head">
        <span class="eval-workspace__aside-title">{{ asideTitle }}</span>
        <slot name="aside-actions" />
      </div>
      <div v-loading="loading" class="eval-workspace__list">
        <slot name="list" />
      </div>
      <div class="eval-workspace__footer">
        <slot name="footer" />
      </div>
    </aside>
    <div class="eval-workspace__main">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.eval-workspace {
  display: flex;
  height: 100%;
  min-height: 0;
  flex: 1;
  overflow: hidden;
  border: 1px solid var(--border-light);
  border-radius: var(--r-card);
  background: var(--bg-card);
  box-shadow: var(--shadow-card);
}

.eval-workspace.is-flat {
  min-height: 0;
  border: none;
  border-radius: 0;
  box-shadow: none;
}

.eval-workspace__aside {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  border-right: 1px solid var(--border-divider);
  background: var(--bg-card);
}

.eval-workspace__aside-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--border-divider);
}

.eval-workspace__aside-title {
  color: var(--text-primary);
  font-size: 14px;
  font-weight: 600;
}

.eval-workspace__list {
  min-height: 0;
  flex: 1;
  overflow: auto;
  padding: 8px;
}

.eval-workspace__main {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  gap: 10px;
  overflow: auto;
  padding: 12px 16px;
}

.eval-workspace__footer {
  flex: 0 0 auto;
  border-top: 1px solid var(--border-divider);
}

.eval-workspace__footer:empty {
  display: none;
}

@media (max-width: 1080px) {
  .eval-workspace {
    flex-direction: column;
  }

  .eval-workspace__aside {
    width: 100% !important;
    max-height: 260px;
    border-right: none;
    border-bottom: 1px solid var(--border-divider);
  }
}
</style>
