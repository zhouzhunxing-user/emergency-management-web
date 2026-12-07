<script setup lang="ts">
import type { SystemTreeNode } from '@/utils/system'

withDefaults(
  defineProps<{
    nodes: SystemTreeNode[]
    currentId?: number
    loading?: boolean
    title?: string
    emptyText?: string
  }>(),
  {
    currentId: undefined,
    loading: false,
    title: '组织结构',
    emptyText: '暂无数据',
  },
)

const emit = defineEmits<{
  (e: 'select', id: number, node: SystemTreeNode): void
}>()

function handleCurrentChange(node: SystemTreeNode | undefined) {
  if (node) {
    emit('select', node.id, node)
  }
}
</script>

<template>
  <section class="tree-panel">
    <div class="tree-panel-header">
      <h2>{{ title }}</h2>
      <slot name="extra" />
    </div>
    <div v-loading="loading" class="tree-body">
      <el-tree
        v-if="nodes.length"
        :data="nodes"
        node-key="id"
        :props="{ label: 'label', children: 'children' }"
        :current-node-key="currentId"
        highlight-current
        default-expand-all
        @current-change="handleCurrentChange"
      >
        <template #default="{ data }">
          <div class="tree-node">
            <span class="tree-label">{{ data.label }}</span>
            <span
              v-if="data.status !== undefined"
              class="tree-status"
              :class="{ 'is-off': data.status !== 1 }"
            >
              <i class="status-dot" />
              {{ data.status === 1 ? '启用' : '停用' }}
            </span>
          </div>
        </template>
      </el-tree>
      <el-empty v-else :description="emptyText" :image-size="70" />
    </div>
  </section>
</template>

<style scoped>
.tree-panel {
  display: flex;
  height: 100%;
  min-width: 220px;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--border-color);
  border-radius: var(--r-card);
  background: #fff;
}

.tree-panel-header {
  display: flex;
  height: 44px;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 0 14px;
  border-bottom: 1px solid var(--line-2);
}

h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}

.tree-body {
  min-height: 0;
  flex: 1;
  overflow: auto;
  padding: 12px 8px;
}

.tree-node {
  display: flex;
  min-width: 0;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-right: 8px;
}

.tree-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tree-status {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 5px;
  color: #6d8a75;
  font-size: 11px;
  font-weight: 500;
}

.status-dot {
  display: block;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #35a861;
  box-shadow: 0 0 0 3px rgb(53 168 97 / 10%);
}

.tree-status.is-off {
  color: var(--ink-4);
}

.tree-status.is-off .status-dot {
  background: #c3ccd7;
  box-shadow: none;
}

.tree-panel :deep(.el-tree-node__content) {
  height: 36px;
  margin: 1px 0;
  border-radius: 6px;
}

.tree-panel :deep(.el-tree-node.is-current > .el-tree-node__content) {
  background: #eef7f9;
  color: var(--brand);
  font-weight: 600;
}

.tree-panel :deep(.el-tree-node__expand-icon) {
  flex: 0 0 auto;
}
</style>
