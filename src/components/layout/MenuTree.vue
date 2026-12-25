<script setup lang="ts">
import { resolveMenuIcon } from '@/config/icons'
import { approvalTodoCount } from '@/composables/useApprovalBadge'
import type { MenuNode } from '@/types/system'

defineProps<{ items: MenuNode[] }>()

function showApprovalBadge(item: MenuNode) {
  return item.route === '/approval' && approvalTodoCount.value > 0
}
</script>

<template>
  <template v-for="item in items" :key="item.menuId">
    <el-sub-menu v-if="item.children?.length" :index="item.route || `dir-${item.menuId}`">
      <template #title>
        <el-icon aria-hidden="true"><component :is="resolveMenuIcon(item.icon, item.route)" /></el-icon>
        <span>{{ item.menuName }}</span>
      </template>
      <MenuTree :items="item.children" />
    </el-sub-menu>
    <el-menu-item v-else-if="item.menuType === 'D'" :index="`dir-${item.menuId}`" disabled>
      <el-icon aria-hidden="true"><component :is="resolveMenuIcon(item.icon, item.route)" /></el-icon>
      <template #title>
        <span class="empty-dir-title">
          {{ item.menuName }}
          <em>建设中</em>
        </span>
      </template>
    </el-menu-item>
    <el-menu-item v-else :index="item.route || undefined">
      <el-icon aria-hidden="true"><component :is="resolveMenuIcon(item.icon, item.route)" /></el-icon>
      <template #title>
        <span class="menu-item-title">
          <span>{{ item.menuName }}</span>
          <span v-if="showApprovalBadge(item)" class="menu-badge">
            {{ approvalTodoCount > 99 ? '99+' : approvalTodoCount }}
          </span>
        </span>
      </template>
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
  color: var(--ink-muted);
  font-size: 10px;
  font-style: normal;
  letter-spacing: 0.04em;
}

.menu-item-title {
  display: inline-flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.menu-badge {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 9px;
  background: var(--danger);
  color: var(--panel);
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
}
</style>
