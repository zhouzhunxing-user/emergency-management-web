<script setup lang="ts">
import { resolveIcon } from '@/config/icons'
import type { MenuNode } from '@/types/system'

defineProps<{ items: MenuNode[] }>()
</script>

<template>
  <template v-for="item in items" :key="item.menuId">
    <el-sub-menu v-if="item.children?.length" :index="item.route || `dir-${item.menuId}`">
      <template #title>
        <el-icon><component :is="resolveIcon(item.icon)" /></el-icon>
        <span>{{ item.menuName }}</span>
      </template>
      <MenuTree :items="item.children" />
    </el-sub-menu>
    <el-menu-item v-else-if="item.menuType === 'D'" :index="`dir-${item.menuId}`" disabled>
      <el-icon><component :is="resolveIcon(item.icon)" /></el-icon>
      <template #title>
        <span class="empty-dir-title">
          {{ item.menuName }}
          <em>建设中</em>
        </span>
      </template>
    </el-menu-item>
    <el-menu-item v-else :index="item.route || undefined">
      <el-icon><component :is="resolveIcon(item.icon)" /></el-icon>
      <template #title>{{ item.menuName }}</template>
    </el-menu-item>
  </template>
</template>

<style scoped>
.empty-dir-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.empty-dir-title em {
  padding: 1px 6px;
  border-radius: 9px;
  background: rgb(255 255 255 / 8%);
  color: #7895a6;
  font-size: 10px;
  font-style: normal;
  letter-spacing: 0.04em;
}
</style>
