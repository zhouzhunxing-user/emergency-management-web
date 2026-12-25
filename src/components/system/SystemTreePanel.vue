<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import { Collection, Document, Folder, Search, Tickets } from '@element-plus/icons-vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import type { SystemTreeNode } from '@/utils/system'

interface TreeStoreNode {
  expanded: boolean
  data: SystemTreeNode
}

interface TreeStore {
  nodesMap?: Record<string, TreeStoreNode>
}

interface TreeInstance {
  filter?: (value: string) => void
  setCurrentKey?: (key?: string | number | null) => void
  store?: TreeStore
}

const props = withDefaults(
  defineProps<{
    nodes: SystemTreeNode[]
    currentId?: number
    loading?: boolean
    title?: string
    emptyText?: string
    searchable?: boolean
    searchPlaceholder?: string
    defaultExpandAll?: boolean
    showRootAction?: boolean
    rootActionLabel?: string
  }>(),
  {
    currentId: undefined,
    loading: false,
    title: '组织结构',
    emptyText: '暂无数据',
    searchable: false,
    searchPlaceholder: '搜索名称',
    defaultExpandAll: true,
    showRootAction: false,
    rootActionLabel: '全部',
  },
)

const emit = defineEmits<{
  (e: 'select', id: number, node: SystemTreeNode): void
  (e: 'clear'): void
}>()

const treeRef = ref<TreeInstance>()
const keyword = ref('')
const allExpanded = ref(props.defaultExpandAll)

onMounted(async () => {
  await nextTick()
  if (!props.defaultExpandAll) {
    expandTopLevel()
  }
  if (keyword.value) {
    treeRef.value?.filter?.(keyword.value)
  }
})

watch(keyword, (value) => {
  treeRef.value?.filter?.(value)
})

watch(
  () => props.nodes,
  async () => {
    await nextTick()
    if (!props.defaultExpandAll) {
      expandTopLevel()
    }
    if (keyword.value) {
      treeRef.value?.filter?.(keyword.value)
    }
  },
)

function handleCurrentChange(node: SystemTreeNode | undefined) {
  if (node) {
    emit('select', node.id, node)
  }
}

function handleRootClick() {
  treeRef.value?.setCurrentKey?.(undefined)
  emit('clear')
}

function nodeLevelClass(level?: number) {
  if (!level || level <= 1) return 'is-level-1'
  if (level === 2) return 'is-level-2'
  return 'is-level-3'
}

function nodeIcon(type?: SystemTreeNode['nodeType']) {
  if (type === 'D') return Folder
  if (type === 'M') return Document
  if (type === 'F') return Tickets
  return null
}

function filterNode(value: string, data: SystemTreeNode) {
  const target = value.trim().toLowerCase()
  if (!target) return true
  return data.label.toLowerCase().includes(target)
}

function treeNodesMap(): TreeStoreNode[] {
  const nodesMap = treeRef.value?.store?.nodesMap
  return nodesMap ? Object.values(nodesMap) : []
}

function expandTopLevel() {
  const rootIds = new Set(props.nodes.map((node) => node.id))
  const nodes = treeNodesMap()
  if (nodes.length) {
    nodes.forEach((node) => {
      node.expanded = rootIds.has(node.data.id)
    })
  }
  allExpanded.value = isAllExpanded()
}

function setAllExpanded(value: boolean) {
  treeNodesMap().forEach((node) => {
    node.expanded = value
  })
  allExpanded.value = value
}

function expandAll() {
  setAllExpanded(true)
}

function collapseAll() {
  setAllExpanded(false)
}

function isAllExpanded() {
  const parents = treeNodesMap().filter((node) => (node.data.children?.length ?? 0) > 0)
  return parents.length > 0 && parents.every((node) => node.expanded)
}

function toggleExpandAll() {
  if (isAllExpanded()) {
    collapseAll()
    return false
  }
  expandAll()
  return true
}

defineExpose({
  expandAll,
  collapseAll,
  toggleExpandAll,
  expandTopLevel,
  isAllExpanded,
})
</script>

<template>
  <section class="tree-panel">
    <div class="tree-panel-header">
      <h2>{{ title }}</h2>
      <div class="tree-panel-extra">
        <slot name="extra" />
      </div>
    </div>
    <div v-if="searchable" class="tree-search">
      <el-input v-model="keyword" :placeholder="searchPlaceholder" clearable size="small">
        <template #prefix>
          <el-icon aria-hidden="true"><Search /></el-icon>
        </template>
      </el-input>
    </div>
    <div v-loading="loading" class="tree-body">
      <template v-if="nodes.length">
        <button
          v-if="showRootAction"
          type="button"
          class="tree-root-row"
          :class="{ 'is-active': currentId === undefined }"
          @click="handleRootClick"
        >
          <span class="tree-node-main">
            <el-icon class="tree-type-icon" aria-hidden="true"><Collection /></el-icon>
            <span class="tree-label">{{ rootActionLabel }}</span>
          </span>
        </button>
        <el-tree
          ref="treeRef"
          :data="nodes"
          node-key="id"
          :indent="16"
          :props="{ label: 'label', children: 'children' }"
          :current-node-key="currentId"
          :default-expand-all="defaultExpandAll"
          :filter-node-method="filterNode"
          highlight-current
          @current-change="handleCurrentChange"
        >
          <template #default="{ node, data }">
            <div
              class="tree-node"
              :class="[
                nodeLevelClass(node?.level),
                data.nodeType ? `is-type-${data.nodeType.toLowerCase()}` : '',
                { 'is-off': data.status === 0 },
              ]"
            >
              <span class="tree-node-main">
                <el-icon v-if="data.nodeType" class="tree-type-icon" aria-hidden="true">
                  <component :is="nodeIcon(data.nodeType)" />
                </el-icon>
                <span class="tree-label">{{ data.label }}</span>
              </span>
              <span class="tree-node-meta">
                <span v-if="data.status === 0" class="tree-off-badge">已停用</span>
                <span
                  v-if="data.badge !== undefined && data.badge !== null && data.badge !== ''"
                  class="tree-count-badge"
                  >{{ data.badge }}</span
                >
              </span>
            </div>
          </template>
        </el-tree>
      </template>
      <AppEmptyState v-else :description="emptyText" />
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
  background: var(--panel);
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

.tree-panel-extra {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 4px;
}

h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}

.tree-search {
  flex: 0 0 auto;
  padding: 10px 10px 2px;
}

.tree-search :deep(.el-input__wrapper) {
  border-radius: 6px;
}

.tree-body {
  min-height: 0;
  flex: 1;
  overflow: auto;
  padding: 8px 6px 12px;
}

.tree-root-row {
  position: relative;
  display: flex;
  width: 100%;
  height: 36px;
  align-items: center;
  margin: 0 0 6px;
  padding: 0 8px 0 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--ink);
  font: inherit;
  font-size: 13.5px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease, color 0.15s ease;
}

.tree-root-row + :deep(.el-tree) {
  padding-top: 6px;
  border-top: 1px solid var(--line-3);
}

.tree-root-row:hover {
  background: var(--hover);
}

.tree-root-row.is-active {
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 600;
}

.tree-root-row.is-active .tree-type-icon {
  color: var(--primary);
}

.tree-root-row.is-active::before {
  position: absolute;
  top: 7px;
  bottom: 7px;
  left: 0;
  width: 3px;
  border-radius: 2px;
  background: var(--primary);
  content: '';
}

.tree-node {
  display: flex;
  min-width: 0;
  flex: 1;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-right: 8px;
}

.tree-node-main {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 6px;
}

.tree-type-icon {
  flex: 0 0 auto;
  color: var(--ink-4);
  font-size: 14px;
  transition: color 0.15s ease;
}

.tree-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* 树节点三级排版阶梯：一级加粗深色、二级常规中色、三级轻量浅色 */
.tree-node.is-level-1 .tree-label {
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.01em;
}

.tree-node.is-level-1 .tree-type-icon {
  color: var(--ink-3);
  font-size: 15px;
}

.tree-node.is-level-1.is-type-d .tree-type-icon {
  color: var(--primary);
}

.tree-node.is-level-2 .tree-label {
  color: var(--ink-2);
  font-size: 13px;
  font-weight: 400;
}

.tree-node.is-level-2 .tree-type-icon {
  color: var(--ink-4);
  font-size: 13.5px;
}

.tree-node.is-level-2.is-type-d .tree-label {
  color: var(--ink);
  font-weight: 500;
}

.tree-node.is-level-2.is-type-d .tree-type-icon {
  color: var(--brand-active);
}

.tree-node.is-level-3 .tree-label {
  color: var(--ink-3);
  font-size: 12px;
  font-weight: 400;
}

.tree-node.is-level-3 .tree-type-icon {
  color: var(--ink-5);
  font-size: 12.5px;
}

.tree-node.is-off .tree-label {
  color: var(--ink-4);
  opacity: 0.8;
}

.tree-node.is-off .tree-type-icon {
  color: var(--ink-5);
}

.tree-node-meta {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 6px;
}

.tree-off-badge {
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--neutral-bg);
  color: var(--ink-4);
  font-size: 11px;
  line-height: 16px;
  white-space: nowrap;
}

.tree-count-badge {
  min-width: 18px;
  padding: 0 6px;
  border-radius: 999px;
  background: var(--thead);
  color: var(--ink-4);
  font-size: 11px;
  line-height: 18px;
  text-align: center;
  font-variant-numeric: tabular-nums;
}

.tree-node.is-level-1 .tree-count-badge {
  background: var(--line-3);
  color: var(--ink-3);
  font-weight: 500;
}

.tree-node.is-level-3 .tree-count-badge {
  background: transparent;
  color: var(--ink-4);
  font-size: 10.5px;
}

.tree-panel :deep(.el-tree > .el-tree-node + .el-tree-node) {
  margin-top: 3px;
}

.tree-panel :deep(.el-tree-node__content) {
  position: relative;
  height: 36px;
  margin: 1px 0;
  border-radius: 6px;
  transition: background-color 0.15s ease;
}

.tree-panel :deep(.el-tree-node__children .el-tree-node__content) {
  height: 32px;
}

.tree-panel :deep(.el-tree-node__children .el-tree-node__children .el-tree-node__content) {
  height: 29px;
}

.tree-panel :deep(.el-tree-node__children) {
  position: relative;
}

.tree-panel :deep(.el-tree-node__children::before) {
  position: absolute;
  top: 4px;
  bottom: 6px;
  left: 11px;
  width: 1px;
  background: var(--line-3);
  pointer-events: none;
  content: '';
}

.tree-panel :deep(.el-tree-node__children .el-tree-node__children::before) {
  left: 27px;
}

.tree-panel :deep(.el-tree-node.is-current > .el-tree-node__content) {
  background: var(--primary-soft);
  box-shadow: inset 3px 0 0 var(--primary);
  color: var(--primary);
}

.tree-panel :deep(.el-tree-node.is-current > .el-tree-node__content .tree-label) {
  color: var(--primary);
  font-weight: 600;
}

.tree-panel :deep(.el-tree-node.is-current > .el-tree-node__content .tree-type-icon) {
  color: var(--primary);
}

.tree-panel :deep(.el-tree-node.is-current > .el-tree-node__content .tree-count-badge) {
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 600;
}

.tree-panel :deep(.el-tree-node__expand-icon) {
  flex: 0 0 auto;
  color: var(--ink-4);
}
</style>
