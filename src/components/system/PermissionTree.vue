<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import type { MenuNode } from '@/types/system'

type PermissionNode = Omit<MenuNode, 'children'> & {
  disabled: boolean
  children: PermissionNode[]
}

const props = withDefaults(
  defineProps<{
    menus: MenuNode[]
    checkableIds: number[]
    loading?: boolean
  }>(),
  { loading: false },
)

const emit = defineEmits<{
  (e: 'update', ids: number[]): void
}>()

const treeRef = ref<InstanceType<(typeof import('element-plus'))['ElTree']>>()
const localCheckedIds = ref<number[]>([])

watch(
  () => props.checkableIds,
  (ids) => {
    localCheckedIds.value = [...ids]
  },
  { immediate: true, deep: true },
)

function markDisabled(nodes: MenuNode[]): PermissionNode[] {
  return nodes.map((node) => ({
    ...node,
    disabled: node.status !== 1,
    children: markDisabled(node.children || []),
  }))
}

const treeData = computed(() => markDisabled(props.menus))
const allIds = computed(() => collectEnabledIds(treeData.value))
const allChecked = computed(
  () =>
    localCheckedIds.value.length > 0 &&
    allIds.value.length > 0 &&
    allIds.value.every((id) => localCheckedIds.value.includes(id)),
)

function collectEnabledIds(nodes: PermissionNode[]): number[] {
  return nodes.flatMap((node) => [
    ...(node.status === 1 ? [node.menuId] : []),
    ...collectEnabledIds(node.children || []),
  ])
}

function handleCheck(keys: number[]) {
  localCheckedIds.value = [...keys].sort((a, b) => a - b)
  emit('update', localCheckedIds.value)
}

function checkAll() {
  localCheckedIds.value = [...allIds.value]
  emit('update', localCheckedIds.value)
}

function clearAll() {
  localCheckedIds.value = []
  emit('update', [])
}

function expandAll() {
  const nodes = treeRef.value?.store?.nodesMap
  if (!nodes) {
    return
  }
  Object.values(nodes).forEach((node) => {
    node.expanded = true
  })
}

function collapseAll() {
  const nodes = treeRef.value?.store?.nodesMap
  if (!nodes) {
    return
  }
  Object.values(nodes).forEach((node) => {
    node.expanded = false
  })
}

function typeLabel(type: MenuNode['menuType']) {
  if (type === 'D') return '目录'
  if (type === 'M') return '页面'
  return '按钮'
}
</script>

<template>
  <div v-loading="loading" class="permission-tree">
    <div class="permission-toolbar">
      <div class="toolbar-actions">
        <el-button size="small" @click="expandAll">全部展开</el-button>
        <el-button size="small" @click="collapseAll">全部折叠</el-button>
        <el-button size="small" type="primary" :disabled="allChecked" @click="checkAll">
          全选
        </el-button>
        <el-button size="small" :disabled="localCheckedIds.length === 0" @click="clearAll">
          清空
        </el-button>
      </div>
      <span class="selected-count">已选 {{ localCheckedIds.length }} 项</span>
    </div>
    <el-alert
      class="permission-tip"
      type="info"
      :closable="false"
      show-icon
      title="勾选目录、页面或按钮后，级联关联权限会一并保存；停用菜单不可勾选。"
    />
    <el-tree
      v-if="treeData.length"
      ref="treeRef"
      :data="treeData"
      node-key="menuId"
      show-checkbox
      :props="{ label: 'menuName', children: 'children', disabled: 'disabled' }"
      :default-checked-keys="localCheckedIds"
      :default-expand-all="true"
      @check="handleCheck"
    >
      <template #default="{ data }">
        <div class="permission-node">
          <span class="node-name">{{ data.menuName }}</span>
          <el-tag size="small" effect="plain">{{ typeLabel(data.menuType) }}</el-tag>
          <el-tag v-if="data.perms" class="perm-code" size="small" type="info" effect="plain">
            {{ data.perms }}
          </el-tag>
          <el-tag v-if="data.status !== 1" size="small" type="warning" effect="plain">
            停用
          </el-tag>
        </div>
      </template>
    </el-tree>
    <AppEmptyState v-else description="暂无菜单权限" />
  </div>
</template>

<style scoped>
.permission-tree {
  min-height: 320px;
}

.permission-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 12px;
}

.toolbar-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.selected-count {
  color: var(--text-secondary);
  font-size: 13px;
}

.permission-tip {
  margin-bottom: 14px;
}

.permission-node {
  display: flex;
  min-width: 0;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 3px 0;
}

.node-name {
  color: var(--ink);
}

.perm-code {
  font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
}

.permission-tree :deep(.el-tree-node__content) {
  height: auto;
  min-height: 34px;
}
</style>
