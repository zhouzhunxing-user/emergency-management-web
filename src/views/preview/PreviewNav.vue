<script setup lang="ts">
import { useRoute } from 'vue-router'

const route = useRoute()
const items = [
  { label: '信息记录', path: '/preview/duty-records' },
  { label: '通信受理', path: '/preview/duty-communications' },
  { label: '日常巡查', path: '/preview/duty-patrols' },
]
</script>

<template>
  <nav class="flow-preview-nav" aria-label="值守流程预览">
    <span class="flow-preview-label">流程预览</span>
    <router-link
      v-for="item in items"
      :key="item.path"
      :to="item.path"
      class="flow-preview-item"
      :class="{ 'is-active': route.path === item.path }"
    >
      {{ item.label }}
    </router-link>
  </nav>
</template>

<style scoped>
.flow-preview-nav {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 3px;
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: #f5f8f9;
}

.flow-preview-label {
  padding: 0 8px;
  color: var(--ink-4);
  font-size: 12px;
  white-space: nowrap;
}

.flow-preview-item {
  padding: 6px 12px;
  border-radius: 6px;
  color: var(--ink-3);
  font-size: 13px;
  text-decoration: none;
  transition:
    background 0.15s ease,
    color 0.15s ease;
}

.flow-preview-item:hover {
  color: var(--brand);
  background: #eaf3f5;
}

.flow-preview-item.is-active {
  background: var(--brand);
  color: #fff;
  font-weight: 600;
}
</style>
