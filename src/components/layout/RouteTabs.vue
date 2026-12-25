<script setup lang="ts">
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowDown, Close } from '@element-plus/icons-vue'
import { useRouteTabs, type RouteTab } from '@/composables/useRouteTabs'

const route = useRoute()
const router = useRouter()
const { tabs, addRoute, removeTab, closeOthers, closeLeft, closeRight, closeAll } = useRouteTabs()

watch(
  () => route.fullPath,
  () => addRoute(route),
  { immediate: true },
)

const currentTab = computed<RouteTab>(
  () => tabs.find((tab) => tab.path === route.path) || tabs[tabs.length - 1],
)

function isActive(path: string) {
  return path === route.path
}

function indexOf(tab: RouteTab) {
  return tabs.findIndex((item) => item.path === tab.path)
}

function hasClosableLeft(tab: RouteTab) {
  return tabs.slice(0, indexOf(tab)).some((item) => !item.affix)
}

function hasClosableRight(tab: RouteTab) {
  return tabs.slice(indexOf(tab) + 1).some((item) => !item.affix)
}

function hasClosableOthers(tab: RouteTab) {
  return tabs.some((item) => item.path !== tab.path && !item.affix)
}

const hasAnyClosable = computed(() => tabs.some((item) => !item.affix))

function go(tab: RouteTab) {
  if (tab.path !== route.path) void router.push(tab.fullPath)
}

function close(tab: RouteTab) {
  if (tab.affix) return
  const index = indexOf(tab)
  const wasActive = tab.path === route.path
  removeTab(tab.path)
  if (wasActive) {
    const next = tabs[index] || tabs[index - 1] || tabs[0]
    void router.push(next ? next.fullPath : '/dashboard')
  }
}

function handleCommand(command: string, tab: RouteTab) {
  if (!tab) return
  if (command === 'close') {
    if (tab.affix) return
    removeTab(tab.path)
  } else if (command === 'others') {
    closeOthers(tab.path)
  } else if (command === 'left') {
    closeLeft(tab.path)
  } else if (command === 'right') {
    closeRight(tab.path)
  } else if (command === 'all') {
    closeAll()
  }
  if (!tabs.some((item) => item.path === route.path)) {
    const fallback = tabs.find((item) => item.path === '/dashboard') || tabs[0]
    void router.push(fallback ? fallback.fullPath : '/dashboard')
  }
}
</script>

<template>
  <div v-if="tabs.length" class="route-tabs" aria-label="已打开页面">
    <div class="route-tabs__scroll">
      <el-dropdown
        v-for="tab in tabs"
        :key="tab.path"
        trigger="contextmenu"
        placement="bottom-start"
        @command="(command: string) => handleCommand(command, tab)"
      >
        <button
          type="button"
          class="route-tab"
          :class="{ 'is-active': isActive(tab.path) }"
          :title="tab.title"
          @click="go(tab)"
          @auxclick.middle.prevent="close(tab)"
        >
          <span class="route-tab__dot" />
          <span class="route-tab__label">{{ tab.title }}</span>
          <el-icon
            v-if="!tab.affix"
            class="route-tab__close"
            role="button"
            aria-label="关闭标签"
            @click.stop="close(tab)"
          >
            <Close />
          </el-icon>
        </button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="close" :disabled="tab.affix">关闭当前</el-dropdown-item>
            <el-dropdown-item command="others" :disabled="!hasClosableOthers(tab)">
              关闭其他
            </el-dropdown-item>
            <el-dropdown-item command="left" :disabled="!hasClosableLeft(tab)">
              关闭左侧
            </el-dropdown-item>
            <el-dropdown-item command="right" :disabled="!hasClosableRight(tab)">
              关闭右侧
            </el-dropdown-item>
            <el-dropdown-item command="all" divided :disabled="!hasAnyClosable">
              全部关闭
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>
    <div class="route-tabs__tools">
      <el-dropdown
        trigger="click"
        placement="bottom-end"
        @command="(command: string) => handleCommand(command, currentTab)"
      >
        <button type="button" class="route-tabs__more" title="标签操作" aria-label="标签操作">
          <el-icon aria-hidden="true"><ArrowDown /></el-icon>
        </button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="close" :disabled="currentTab?.affix">关闭当前</el-dropdown-item>
            <el-dropdown-item command="others" :disabled="!currentTab || !hasClosableOthers(currentTab)">
              关闭其他
            </el-dropdown-item>
            <el-dropdown-item command="left" :disabled="!currentTab || !hasClosableLeft(currentTab)">
              关闭左侧
            </el-dropdown-item>
            <el-dropdown-item command="right" :disabled="!currentTab || !hasClosableRight(currentTab)">
              关闭右侧
            </el-dropdown-item>
            <el-dropdown-item command="all" divided :disabled="!hasAnyClosable">
              全部关闭
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>
  </div>
</template>

<style scoped>
.route-tabs {
  position: fixed;
  z-index: 95;
  top: var(--top-h);
  right: 0;
  left: var(--sidebar-width);
  display: flex;
  height: var(--tabs-h);
  align-items: center;
  gap: 6px;
  padding: 0 8px 0 10px;
  border-bottom: 1px solid var(--line-2);
  background: var(--surface-muted);
  transition: left 0.2s ease;
}

.route-tabs__scroll {
  display: flex;
  min-width: 0;
  height: 100%;
  flex: 1;
  align-items: center;
  gap: 4px;
  padding: 4px 0;
  overflow-x: auto;
  scrollbar-width: none;
}

.route-tabs__scroll::-webkit-scrollbar {
  display: none;
}

.route-tabs__scroll :deep(.el-dropdown) {
  flex: none;
}

.route-tab {
  display: inline-flex;
  max-width: 148px;
  height: 26px;
  flex: none;
  align-items: center;
  gap: 6px;
  padding: 0 9px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: var(--ink-3);
  font-size: 12.5px;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    color 0.15s ease;
}

.route-tab:hover {
  background: var(--primary-soft);
  color: var(--ink);
}

.route-tab.is-active {
  border-color: var(--primary-line);
  background: var(--primary-soft);
  color: var(--primary);
  font-weight: 600;
}

.route-tab__dot {
  width: 5px;
  height: 5px;
  flex: none;
  border-radius: 50%;
  background: var(--ink-5);
  transition: background-color 0.15s ease;
}

.route-tab.is-active .route-tab__dot {
  background: var(--primary);
  box-shadow: 0 0 0 2px rgb(22 104 227 / 15%);
}

.route-tab__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.route-tab__close {
  margin-right: -3px;
  padding: 2px;
  border-radius: 50%;
  color: var(--ink-4);
  font-size: 10px;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.route-tab__close:hover {
  background: rgb(var(--primary-rgb) / 14%);
  color: var(--primary);
}

.route-tabs__tools {
  display: flex;
  flex: none;
  align-items: center;
  padding-left: 6px;
  border-left: 1px solid var(--line-2);
}

.route-tabs__more {
  display: grid;
  width: 26px;
  height: 26px;
  place-items: center;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--ink-3);
  font-size: 12px;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.route-tabs__more:hover {
  background: var(--primary-soft);
  color: var(--primary);
}

@media (max-width: 900px) {
  .route-tabs {
    display: none;
  }
}
</style>
