<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useMenuTitle } from '@/composables/useMenuTitle'

const props = withDefaults(
  defineProps<{
    /** 无菜单命中时的兜底标题 */
    title?: string
    description?: string
    eyebrow?: string
    /** 强制使用传入 title，不跟随动态菜单名 */
    forceTitle?: boolean
  }>(),
  {
    title: '',
    description: '',
    eyebrow: '',
    forceTitle: false,
  },
)

const route = useRoute()
const { dynamicMenuTitle } = useMenuTitle()
const resolvedTitle = computed(() =>
  props.forceTitle && props.title
    ? props.title
    : dynamicMenuTitle.value || props.title || String(route.meta.title || ''),
)
</script>

<template>
  <header class="app-page-header">
    <div class="app-page-header__left">
      <div v-if="eyebrow" class="app-page-header__eyebrow">{{ eyebrow }}</div>
      <h1 class="app-page-header__title">{{ resolvedTitle }}</h1>
      <p v-if="description" class="app-page-header__desc">{{ description }}</p>
      <div v-if="$slots.meta" class="app-page-header__meta">
        <slot name="meta" />
      </div>
      <div v-if="$slots.tabs" class="app-page-header__tabs">
        <slot name="tabs" />
      </div>
    </div>
    <div v-if="$slots.actions" class="app-page-header__actions">
      <slot name="actions" />
    </div>
  </header>
</template>

<style scoped>
/* 单行紧凑页头：标题 16px/600 + 同行 meta / tabs，右侧操作同行右对齐 */
.app-page-header {
  display: flex;
  flex: 0 0 auto;
  min-height: 36px;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.app-page-header__left {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 10px;
}

.app-page-header__eyebrow {
  color: var(--text-muted);
  font-size: 12px;
  line-height: 20px;
  white-space: nowrap;
}

.app-page-header__title {
  margin: 0;
  color: var(--ink);
  font-size: 17px;
  font-weight: 600;
  letter-spacing: 0.2px;
  line-height: 24px;
  white-space: nowrap;
}

.app-page-header__desc {
  min-width: 0;
  margin: 0;
  overflow: hidden;
  color: var(--ink-4);
  font-size: 12.5px;
  line-height: 20px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.app-page-header__meta {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 8px;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 20px;
  white-space: nowrap;
}

.app-page-header__tabs {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
}

/* 页签以轻量分段胶囊紧贴标题右侧，不另起整行 */
.app-page-header__tabs :deep(.el-radio-group) {
  display: inline-flex;
  height: 28px;
  gap: 2px;
  padding: 2px;
  border-radius: 14px;
  background: var(--bg-subtle);
}

.app-page-header__tabs :deep(.el-radio-button__inner) {
  height: 24px;
  padding: 0 12px;
  border: 0;
  border-radius: 12px !important;
  background: transparent;
  box-shadow: none;
  color: var(--text-secondary);
  font-size: 12.5px;
  line-height: 24px;
}

.app-page-header__tabs :deep(.el-radio-button__inner:hover) {
  color: var(--primary);
}

.app-page-header__tabs :deep(.el-radio-button.is-active .el-radio-button__inner) {
  background: var(--panel);
  box-shadow: 0 1px 2px rgb(15 23 42 / 10%);
  color: var(--primary);
  font-weight: 600;
}

.app-page-header__tabs :deep(.el-tabs__header) {
  margin: 0;
}

.app-page-header__tabs :deep(.el-tabs__nav-wrap::after) {
  display: none;
}

.app-page-header__actions {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

@media (max-width: 760px) {
  .app-page-header {
    flex-wrap: wrap;
    align-items: flex-start;
  }

  .app-page-header__left {
    flex-wrap: wrap;
  }

  .app-page-header__desc {
    display: none;
  }
}
</style>
