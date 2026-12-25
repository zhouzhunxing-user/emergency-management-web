<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { FolderOpened } from '@element-plus/icons-vue'

const route = useRoute()
const title = computed(() => route.meta.title || '模块')
</script>

<template>
  <section class="page-panel placeholder-page">
    <el-empty :image-size="150">
      <template #image>
        <el-icon :size="72" class="placeholder-icon" aria-hidden="true"><FolderOpened /></el-icon>
      </template>
      <template #description>
        <h2>{{ title }}模块建设中</h2>
        <p>已预留功能入口，当前版本暂未开放。</p>
      </template>
    </el-empty>
  </section>
</template>

<style scoped>
.placeholder-page {
  display: grid;
  min-height: calc(100vh - 108px);
  place-items: center;
}

.placeholder-icon {
  color: var(--ink-4);
}

h2 {
  margin: 0 0 10px;
  color: var(--ink);
  font-size: 20px;
}

p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 14px;
}
</style>
