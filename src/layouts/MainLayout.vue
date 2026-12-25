<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowDown, Bell, Expand, Fold, Management, Search, Stamp } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import MenuTree from '@/components/layout/MenuTree.vue'
import RouteTabs from '@/components/layout/RouteTabs.vue'
import CommandPalette from '@/components/layout/CommandPalette.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import { useRouteTabs } from '@/composables/useRouteTabs'
import { approvalTodoCount, refreshApprovalTodoCount } from '@/composables/useApprovalBadge'
import { useMenuTitle } from '@/composables/useMenuTitle'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import {
  getUnreadNoticeCount,
  listNotices,
  markAllNoticesRead,
  markNoticeRead,
} from '@/api/notice'
import { formatDateTime } from '@/utils/format'
import { formatUnreadBadge } from '@/utils/share'
import type { DutyNoticeItem } from '@/types/notice'

const route = useRoute()
const router = useRouter()
const appStore = useAppStore()
const authStore = useAuthStore()
const { resetTabs } = useRouteTabs()
const commandRef = ref<InstanceType<typeof CommandPalette>>()
const isMobile = ref(window.innerWidth <= 900)
// 1280 及以下默认折叠侧栏，把横向空间让给数据区
const isNarrow = ref(window.innerWidth <= 1280)
const switching = ref(false)
const isDev = import.meta.env.DEV
if (isMobile.value || isNarrow.value) {
  appStore.collapsed = true
}

const menus = computed(() => authStore.userInfo?.menus || [])
const currentOrg = computed(() => authStore.currentOrg)
const ROLE_LABELS: Record<string, string> = {
  SYS_ADMIN: '系统管理员',
  BUSINESS_ADMIN: '管理员',
  DUTY_LEADER: '值班长',
  DUTY_OPERATOR: '值班员',
}
const roleText = computed(() => {
  // 后端已返回真实角色名称时直接展示，避免自定义角色只显示编码
  const names = authStore.userInfo?.roleNames || []
  if (names.length) {
    return names.join('、')
  }
  return (authStore.userInfo?.roles || []).map((role) => ROLE_LABELS[role] || role).join('、')
})
const isSystemRoute = computed(() => route.path.startsWith('/system'))
const isConfigRoute = computed(() => route.path.startsWith('/config'))
const isScheduleRoute = computed(() => route.path.startsWith('/duty/schedule'))
const isAttendanceRoute = computed(() => route.path.startsWith('/duty/attendance'))
const isCommunicationRoute = computed(() => route.path.startsWith('/duty/communications'))
const isPatrolRoute = computed(() => route.path.startsWith('/duty/patrols'))
const isPlainRoute = computed(
  () =>
    isSystemRoute.value ||
    isConfigRoute.value ||
    isScheduleRoute.value ||
    isAttendanceRoute.value ||
    isCommunicationRoute.value ||
    isPatrolRoute.value,
)
const pageKey = computed(() => `${route.fullPath}-${authStore.scopeVersion}`)
const { breadcrumbItems, dynamicMenuTitle } = useMenuTitle()
watch(
  () => dynamicMenuTitle.value || String(route.meta.title || ''),
  (currentTitle) => {
    document.title = currentTitle ? `${currentTitle} - 应急管理平台` : '应急管理平台'
  },
  { immediate: true },
)

function handleResize() {
  const width = window.innerWidth
  const wasNarrow = isNarrow.value
  isMobile.value = width <= 900
  isNarrow.value = width <= 1280
  // 仅从宽屏跨到窄屏时自动折叠一次，用户手动展开后不再强制收起
  if (isNarrow.value && !wasNarrow) {
    appStore.collapsed = true
  }
}

function handleMenuSelect() {
  if (isMobile.value) {
    appStore.collapsed = true
  }
}

async function changeOrg(orgId: number) {
  if (!orgId || orgId === authStore.userInfo?.currentOrgId || switching.value) {
    return
  }
  switching.value = true
  try {
    await authStore.switchCurrentOrg(orgId)
    ElMessage.success(`已切换至${authStore.currentOrg?.orgName || '当前单位'}`)
  } catch {
    return
  } finally {
    switching.value = false
  }
}

async function changeScope(includeChildren: boolean) {
  if (
    includeChildren === authStore.includeChildren ||
    !authStore.hasChildren ||
    !authStore.userInfo ||
    switching.value
  ) {
    return
  }
  switching.value = true
  try {
    await authStore.switchCurrentOrg(authStore.userInfo.currentOrgId, includeChildren)
  } catch {
    return
  } finally {
    switching.value = false
  }
}

/* ------------------------------------------------------------ 全局消息铃铛 */
const noticeVisible = ref(false)
const noticeLoading = ref(false)
const unreadCount = ref(0)
const notices = ref<DutyNoticeItem[]>([])
const noticeFilter = ref<'all' | 'unread'>('all')
let noticeTimer: number | undefined

const unreadBadge = computed(() => formatUnreadBadge(unreadCount.value))
const canAccessApproval = computed(
  () =>
    authStore.hasPermission('emg:approval:center:list') ||
    authStore.hasPermission('emg:approval:center:handle'),
)
const approvalBadge = computed(() => formatUnreadBadge(approvalTodoCount.value))
const isApprovalRoute = computed(() => route.path === '/approval')

function openApprovalCenter() {
  if (route.path !== '/approval') {
    void router.push('/approval')
  }
}

async function refreshUnread() {
  try {
    unreadCount.value = await getUnreadNoticeCount()
  } catch {
    // 静默失败：铃铛角标不影响主流程
  }
}

async function loadNotices() {
  noticeLoading.value = true
  try {
    notices.value = await listNotices(noticeFilter.value === 'unread', 50)
  } catch {
    notices.value = []
  } finally {
    noticeLoading.value = false
  }
}

async function openNoticeCenter() {
  noticeVisible.value = true
  await Promise.all([loadNotices(), refreshUnread()])
}

/** 页签切换：Element Plus 的 change 回调参数是 string|number|boolean，这里收敛类型 */
function onNoticeFilterChange(value: string | number | boolean) {
  void switchNoticeFilter(value === 'unread' ? 'unread' : 'all')
}

async function switchNoticeFilter(value: 'all' | 'unread') {
  noticeFilter.value = value
  await loadNotices()
}

async function readAllNotices() {
  try {
    await markAllNoticesRead()
    unreadCount.value = 0
    await loadNotices()
  } catch {
    /* 请求层统一提示 */
  }
}

/** 点击单条通知：标记已读、递减角标并精准跳转目标业务页 */
async function openNotice(item: DutyNoticeItem) {
  if (!item.read) {
    try {
      await markNoticeRead(item.noticeId)
      item.read = true
      unreadCount.value = Math.max(0, unreadCount.value - 1)
    } catch {
      /* 标记失败不阻断跳转 */
    }
  }
  noticeVisible.value = false
  if (item.bizPath) void router.push(item.bizPath)
}

function startNoticePolling() {
  stopNoticePolling()
  // 每 60 秒轻量刷新一次未读数与待审红点，避免频繁请求
  noticeTimer = window.setInterval(() => {
    if (!document.hidden) {
      void refreshUnread()
      if (canAccessApproval.value) {
        void refreshApprovalTodoCount()
      }
    }
  }, 60000)
}

function stopNoticePolling() {
  if (noticeTimer) window.clearInterval(noticeTimer)
  noticeTimer = undefined
}

function noticeTone(level: string): 'danger' | 'warning' | 'info' {
  return level === 'DANGER' ? 'danger' : level === 'WARN' ? 'warning' : 'info'
}

async function handleLogout() {
  resetTabs()
  await authStore.logoutCurrentUser()
  window.location.assign('/login')
}

onMounted(() => {
  window.addEventListener('resize', handleResize)
  // 业务操作投递站内信后主动触发铃铛角标即时刷新，不必等待轮询
  window.addEventListener('emg-notice-refresh', refreshUnread)
  void refreshUnread()
  if (canAccessApproval.value) {
    void refreshApprovalTodoCount()
  }
  startNoticePolling()
})

onBeforeUnmount(() => {
  window.removeEventListener('resize', handleResize)
  window.removeEventListener('emg-notice-refresh', refreshUnread)
  stopNoticePolling()
})

// 切机构/切含下级后未读数与待审角标按新身份重新计算
watch(
  () => authStore.scopeVersion,
  () => {
    noticeVisible.value = false
    notices.value = []
    void refreshUnread()
    if (canAccessApproval.value) {
      void refreshApprovalTodoCount()
    }
  },
)
</script>

<template>
  <div
    class="app-shell"
    :class="{ 'is-collapsed': appStore.collapsed }"
    :style="{ '--sidebar-width': `${isMobile ? 264 : appStore.sidebarWidth}px` }"
  >
    <header class="topbar">
      <div class="brand">
        <span class="brand-mark">
          <el-icon :size="17"><Management /></el-icon>
        </span>
        <span v-if="isMobile || !appStore.collapsed" class="brand-text">
          <b>应急管理平台</b>
          <span>应急值守 · 智能调度</span>
        </span>
      </div>

      <button
        class="menu-toggle"
        type="button"
        :aria-label="appStore.collapsed ? '展开菜单' : '收起菜单'"
        @click="appStore.toggleSidebar"
      >
        <el-icon :size="18">
          <Expand v-if="appStore.collapsed" />
          <Fold v-else />
        </el-icon>
      </button>

      <el-breadcrumb separator="/" class="crumb">
        <el-breadcrumb-item v-for="(item, index) in breadcrumbItems" :key="index">
          {{ item }}
        </el-breadcrumb-item>
      </el-breadcrumb>

      <div class="top-right">
        <span class="scope-label">单位</span>
        <el-select
          :model-value="authStore.userInfo?.currentOrgId"
          class="org-select"
          size="small"
          :loading="switching"
          @change="changeOrg"
        >
          <el-option
            v-for="org in authStore.userInfo?.orgOptions || []"
            :key="org.orgId"
            :label="org.orgName"
            :value="org.orgId"
          />
        </el-select>

        <el-tooltip
          v-if="authStore.hasChildren && (!isPlainRoute || authStore.includeChildren)"
          content="数据范围：本级仅查看当前单位，含下级同时汇总下属机构"
          placement="bottom"
          :show-after="300"
        >
          <span class="scope-switch">
            <el-radio-group
              :model-value="authStore.includeChildren"
              size="small"
              :disabled="switching"
              @change="changeScope"
            >
              <el-radio-button :value="false">本级</el-radio-button>
              <el-radio-button :value="true">含下级</el-radio-button>
            </el-radio-group>
          </span>
        </el-tooltip>
        <el-tag v-if="authStore.readOnly" type="info" effect="plain" size="small">只读</el-tag>
        <el-tag v-if="isDev" class="env-tag" type="warning" effect="plain" size="small"
          >开发环境</el-tag
        >

        <button
          class="notice-button"
          type="button"
          title="搜索菜单 (Ctrl+K)"
          aria-label="搜索菜单"
          @click="commandRef?.open()"
        >
          <el-icon :size="16"><Search /></el-icon>
        </button>

        <el-badge
          v-if="canAccessApproval"
          :value="approvalBadge"
          :hidden="approvalTodoCount === 0 || authStore.readOnly"
          :max="99"
          class="notice-badge approval-badge"
        >
          <button
            class="notice-button"
            :class="{ 'is-active': isApprovalRoute }"
            type="button"
            title="审批中心"
            aria-label="审批中心"
            @click="openApprovalCenter"
          >
            <el-icon :size="17"><Stamp /></el-icon>
          </button>
        </el-badge>

        <el-badge
          :value="unreadBadge"
          :is-dot="true"
          :hidden="unreadCount === 0"
          class="notice-badge"
        >
          <button
            class="notice-button"
            type="button"
            :title="unreadCount ? `消息中心（${unreadCount} 条未读）` : '消息中心'"
            :aria-label="unreadCount ? `消息中心，${unreadCount} 条未读` : '消息中心'"
            @click="openNoticeCenter"
          >
            <el-icon :size="17"><Bell /></el-icon>
          </button>
        </el-badge>

        <el-dropdown trigger="click">
          <button
            class="user-button"
            type="button"
            :title="isDev ? '当前为开发环境' : undefined"
            :aria-label="`用户菜单，${authStore.userInfo?.user.nickName || '当前用户'}`"
          >
            <span class="avatar">{{ authStore.userInfo?.user.nickName.slice(0, 1) }}</span>
            <span class="user-name">{{ authStore.userInfo?.user.nickName }}</span>
            <el-icon><ArrowDown /></el-icon>
          </button>
          <template #dropdown>
            <el-dropdown-menu>
              <el-dropdown-item disabled>{{ roleText }}</el-dropdown-item>
              <el-dropdown-item divided @click="handleLogout">退出登录</el-dropdown-item>
            </el-dropdown-menu>
          </template>
        </el-dropdown>
      </div>
    </header>

    <RouteTabs />

    <aside
      class="sidebar"
      :class="{ 'is-mobile': isMobile, 'is-collapsed': appStore.collapsed }"
    >
      <el-menu
        :default-active="route.path"
        :collapse="!isMobile && appStore.collapsed"
        router
        class="side-menu"
        @select="handleMenuSelect"
      >
        <MenuTree :items="menus" />
      </el-menu>

      <div v-if="!appStore.collapsed" class="sidebar-footer">
        <b>{{ currentOrg?.orgName || '当前单位' }}</b>
        <span>{{ roleText }}</span>
      </div>
    </aside>

    <div
      v-if="isMobile && !appStore.collapsed"
      class="sidebar-mask"
      @click="appStore.toggleSidebar"
    />

    <main class="page-content">
      <RouterView :key="pageKey" />
    </main>

    <CommandPalette ref="commandRef" />

    <el-drawer
      v-model="noticeVisible"
      title="消息中心"
      size="var(--drawer-sm)"
      append-to-body
    >
      <template #header>
        <div class="notice-head">
          <span>消息中心</span>
          <el-tag v-if="unreadCount" type="danger" size="small" effect="light"
            >{{ unreadCount }} 条未读</el-tag
          >
        </div>
      </template>
      <div class="notice-toolbar">
        <el-radio-group
          :model-value="noticeFilter"
          size="small"
          @change="onNoticeFilterChange"
        >
          <el-radio-button value="all">全部</el-radio-button>
          <el-radio-button value="unread">未读</el-radio-button>
        </el-radio-group>
        <el-button link type="primary" size="small" :disabled="!unreadCount" @click="readAllNotices"
          >全部已读</el-button
        >
      </div>
      <div v-loading="noticeLoading" class="notice-list">
        <button
          v-for="item in notices"
          :key="item.noticeId"
          type="button"
          class="notice-item"
          :class="{ 'is-unread': !item.read }"
          @click="openNotice(item)"
        >
          <div class="notice-item__head">
            <el-tag :type="noticeTone(item.level)" size="small" effect="light">
              {{ item.level === 'DANGER' ? '紧急' : item.level === 'WARN' ? '提醒' : '通知' }}
            </el-tag>
            <span class="notice-item__title">{{ item.title }}</span>
          </div>
          <p class="notice-item__content">{{ item.content }}</p>
          <span class="notice-item__time">{{ formatDateTime(item.createTime) }}</span>
        </button>
        <AppEmptyState
          v-if="!noticeLoading && !notices.length"
          :description="noticeFilter === 'unread' ? '暂无未读消息' : '暂无消息'"
        />
      </div>
    </el-drawer>
  </div>
</template>

<style scoped>
.app-shell {
  height: 100vh;
  overflow: hidden;
  background: var(--bg);
}

.topbar {
  position: fixed;
  inset: 0 0 auto;
  z-index: 100;
  display: flex;
  height: var(--top-h);
  align-items: stretch;
  background: linear-gradient(90deg, #1357c6 0%, #1668e3 52%, #1f76f2 100%);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 12%),
    0 2px 10px rgb(10 44 108 / 16%);
  color: #fff;
}

.brand {
  display: flex;
  width: var(--sidebar-width);
  flex: none;
  align-items: center;
  gap: 9px;
  padding: 0 14px;
  overflow: hidden;
  background: linear-gradient(90deg, #1252bd 0%, #1357c6 100%);
  border-right: 1px solid rgb(255 255 255 / 16%);
  transition: width 0.2s ease;
}

.is-collapsed .brand {
  width: 64px;
  justify-content: center;
  padding: 0;
}

.brand-mark {
  display: grid;
  width: 28px;
  height: 28px;
  flex: none;
  place-items: center;
  border-radius: 8px;
  background: #ffffff;
  box-shadow: 0 3px 10px rgb(10 44 108 / 22%);
  color: #1668e3;
}

.brand-text {
  white-space: nowrap;
}

.brand-text b {
  display: block;
  font-size: 14.5px;
  font-weight: 600;
  letter-spacing: 0.6px;
  line-height: 1.2;
}

.brand-text span {
  display: block;
  margin-top: 2px;
  color: rgb(255 255 255 / 58%);
  font-family: var(--num-font);
  font-size: 9px;
  letter-spacing: 1.8px;
}

.menu-toggle {
  display: grid;
  width: 38px;
  flex: none;
  place-items: center;
  border: 0;
  background: transparent;
  color: rgb(255 255 255 / 86%);
  cursor: pointer;
  transition: background 0.15s;
}

.menu-toggle:hover {
  background: rgb(255 255 255 / 14%);
  color: #fff;
}

.crumb {
  display: flex;
  align-items: center;
  padding-left: 12px;
}

.crumb :deep(.el-breadcrumb__inner),
.crumb :deep(.el-breadcrumb__separator) {
  color: rgb(255 255 255 / 72%);
  font-size: 13px;
  font-weight: 400;
}

.crumb :deep(.el-breadcrumb__item:last-child .el-breadcrumb__inner) {
  color: #fff;
  font-size: 13.5px;
  font-weight: 500;
}

.top-right {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-left: auto;
  padding-right: 16px;
}

.scope-switch {
  display: inline-flex;
  align-items: center;
}

.scope-label {
  color: rgb(255 255 255 / 68%);
  font-size: 11px;
  font-weight: 500;
  letter-spacing: 0.6px;
}

.org-select {
  width: 160px;
}

.org-select :deep(.el-select__wrapper) {
  min-height: 30px;
  border-radius: 8px;
  background: rgb(255 255 255 / 14%);
  box-shadow: 0 0 0 1px rgb(255 255 255 / 20%) inset;
  transition: background-color 0.15s ease;
}

.org-select :deep(.el-select__wrapper:hover) {
  background: rgb(255 255 255 / 20%);
}

.org-select :deep(.el-select__placeholder),
.org-select :deep(.el-select__selected-item) {
  color: #fff;
}

.top-right :deep(.el-radio-group) {
  padding: 2px;
  border-radius: 8px;
  background: rgb(255 255 255 / 14%);
}

.top-right :deep(.el-radio-button__inner) {
  height: 26px;
  padding: 0 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  box-shadow: none !important;
  color: rgb(255 255 255 / 82%);
  font-size: 12px;
  line-height: 26px;
}

.top-right :deep(.el-radio-button__original-radio:checked + .el-radio-button__inner) {
  border-color: transparent;
  background: #fff;
  box-shadow: 0 1px 3px rgb(9 61 128 / 28%) !important;
  color: var(--brand-deep);
  font-weight: 600;
}

.top-right :deep(.el-tag) {
  height: 20px;
  padding: 0 8px;
  border: 1px solid rgb(255 255 255 / 26%);
  border-radius: 999px;
  background: rgb(255 255 255 / 12%);
  color: #fff;
  font-size: 11px;
}

.notice-badge {
  display: inline-flex;
}

.notice-badge :deep(.el-badge__content) {
  height: 16px;
  min-width: 16px;
  padding: 0 4px;
  border: 1.5px solid var(--brand);
  font-size: 10.5px;
  line-height: 13px;
}

/* 通知未读角标保持红色，审批待办改主色底，两类角标一眼可区分 */
.notice-badge:not(.approval-badge) :deep(.el-badge__content) {
  background: var(--danger);
  color: var(--panel);
}

/* 未读通知只显示小圆点（数量放 tooltip / aria-label），减少顶栏红点噪音 */
.notice-badge:not(.approval-badge) :deep(.el-badge__content.is-dot) {
  width: 8px;
  height: 8px;
  min-width: 8px;
  padding: 0;
  border: 1.5px solid var(--brand);
  right: 5px;
  top: 5px;
}

.approval-badge :deep(.el-badge__content) {
  border-color: var(--primary-line);
  background: var(--primary);
  color: var(--panel);
}

.notice-button {
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
  border: 1px solid rgb(255 255 255 / 18%);
  border-radius: 50%;
  background: rgb(255 255 255 / 12%);
  color: #fff;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease;
}

.notice-button:hover,
.notice-button.is-active {
  border-color: rgb(255 255 255 / 46%);
  background: rgb(255 255 255 / 24%);
}

.notice-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  font-weight: 600;
}

.notice-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.notice-list {
  display: flex;
  min-height: 160px;
  flex-direction: column;
  gap: 8px;
}

.notice-item {
  display: flex;
  width: 100%;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  text-align: left;
  cursor: pointer;
  transition:
    border-color 0.15s,
    background 0.15s;
}

.notice-item:hover {
  border-color: var(--brand);
  background: var(--brand-soft, #eef6ff);
}

.notice-item.is-unread {
  border-left: 3px solid var(--brand);
}

.notice-item__head {
  display: flex;
  align-items: center;
  gap: 6px;
}

.notice-item__title {
  overflow: hidden;
  color: var(--ink-1);
  font-size: 13px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.notice-item__content {
  margin: 0;
  color: var(--ink-3);
  font-size: 12px;
  line-height: 1.6;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}

.notice-item__time {
  color: var(--ink-4);
  font-family: var(--num-font);
  font-size: 11px;
}

.user-button {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 0 0 12px;
  border: 0;
  border-left: 1px solid rgb(255 255 255 / 18%);
  background: transparent;
  color: #fff;
  cursor: pointer;
}

.avatar {
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
  border: 1px solid rgb(255 255 255 / 38%);
  border-radius: 50%;
  background: linear-gradient(150deg, rgb(255 255 255 / 32%), rgb(255 255 255 / 14%));
  color: #fff;
  font-size: 12.5px;
  font-weight: 600;
}

.user-name {
  max-width: 100px;
  overflow: hidden;
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.sidebar {
  position: fixed;
  top: var(--top-h);
  bottom: 0;
  left: 0;
  z-index: 90;
  display: flex;
  width: var(--sidebar-width);
  flex-direction: column;
  overflow: hidden;
  background: linear-gradient(180deg, #1a6ce8 0%, #1459c9 100%);
  box-shadow: inset -1px 0 0 rgb(255 255 255 / 10%);
  color: #fff;
  transition:
    width 0.2s ease,
    transform 0.2s ease;
}

.sidebar.is-mobile {
  z-index: 110;
}

.sidebar.is-mobile.is-collapsed {
  transform: translateX(-100%);
}

.side-menu {
  flex: 1;
  padding: 8px;
  overflow-y: auto;
  border-right: 0;
  background: transparent;
}

.side-menu::-webkit-scrollbar {
  width: 4px;
}

.side-menu::-webkit-scrollbar-thumb {
  background: rgb(255 255 255 / 22%);
}

.side-menu :deep(.el-menu-item),
.side-menu :deep(.el-sub-menu__title) {
  position: relative;
  height: 36px;
  margin: 2px 0;
  border-radius: 7px;
  color: rgb(255 255 255 / 90%);
  font-size: 13px;
  transition:
    background-color 0.15s ease,
    color 0.15s ease,
    box-shadow 0.15s ease;
}

.side-menu :deep(.el-menu-item:hover),
.side-menu :deep(.el-sub-menu__title:hover) {
  background: rgb(255 255 255 / 14%);
  color: #fff;
}

.side-menu :deep(.el-sub-menu.is-active > .el-sub-menu__title) {
  background: rgb(255 255 255 / 12%);
  color: #fff;
  font-weight: 600;
}

.side-menu :deep(.el-sub-menu .el-menu) {
  margin: 2px 0 6px;
  padding: 4px 6px;
  border-radius: 8px;
  background: rgb(10 44 108 / 14%);
}

.side-menu :deep(.el-sub-menu .el-menu-item) {
  height: 33px;
  margin: 1px 0;
  padding-left: 34px !important;
  border-radius: 7px;
  color: rgb(255 255 255 / 88%);
  font-size: 12.5px;
}

.side-menu :deep(.el-sub-menu .el-menu-item:hover) {
  background: rgb(255 255 255 / 14%);
  color: #fff;
}

.side-menu :deep(.el-menu-item .el-icon),
.side-menu :deep(.el-sub-menu__title .el-icon) {
  color: rgb(255 255 255 / 90%);
}

/* 当前选中态置于 hover 规则之后，确保悬停已选中项时仍保持纯白胶囊 + 主蓝字清晰对比 */
.side-menu :deep(.el-menu-item.is-active),
.side-menu :deep(.el-menu-item.is-active:hover),
.side-menu :deep(.el-sub-menu .el-menu-item.is-active),
.side-menu :deep(.el-sub-menu .el-menu-item.is-active:hover) {
  background: #ffffff;
  color: #1668e3;
  font-weight: 600;
  box-shadow: 0 3px 10px rgb(10 44 108 / 18%);
}

.side-menu :deep(.el-menu-item.is-active .el-icon),
.side-menu :deep(.el-menu-item.is-active:hover .el-icon),
.side-menu :deep(.el-sub-menu .el-menu-item.is-active .el-icon),
.side-menu :deep(.el-sub-menu .el-menu-item.is-active:hover .el-icon) {
  color: #1668e3;
}

.side-menu :deep(.el-menu-item.is-active)::before {
  position: absolute;
  top: 8px;
  bottom: 8px;
  left: 0;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: #93c5fd;
  content: '';
}

.side-menu :deep(.el-menu-item.is-disabled) {
  background: transparent;
  color: rgb(255 255 255 / 46%);
  cursor: default;
}

.side-menu :deep(.el-sub-menu__icon-arrow) {
  color: rgb(255 255 255 / 72%);
}

.sidebar-footer {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 11px 14px 12px;
  border-top: 1px solid rgb(255 255 255 / 16%);
  background: rgb(10 44 108 / 14%);
  color: rgb(255 255 255 / 82%);
  font-size: 11px;
  white-space: nowrap;
}

.sidebar-footer b {
  color: #fff;
  font-size: 12.5px;
  font-weight: 500;
}

.sidebar-mask {
  position: fixed;
  inset: 0;
  z-index: 105;
  background: rgb(15 23 42 / 45%);
}

.page-content {
  height: calc(100vh - var(--top-h) - var(--tabs-h));
  margin-top: calc(var(--top-h) + var(--tabs-h));
  margin-left: var(--sidebar-width);
  padding: 12px 16px;
  overflow-x: hidden;
  overflow-y: auto;
  transition: margin-left 0.2s ease;
}

/* 锁高工作区页面：关闭外层滚动条，完全交由内部数据区独立滚动 */
.page-content:has(> .app-page--fixed) {
  overflow: hidden;
}

@media (max-width: 1100px) {
  .scope-label,
  .user-name {
    display: none;
  }

  .org-select {
    width: 140px;
  }
}

/* 1366 及以下把「开发环境」标签收进用户菜单提示，顶栏只留业务要素 */
@media (max-width: 1366px) {
  .env-tag {
    display: none;
  }
}

@media (max-width: 900px) {
  .app-shell {
    height: auto;
    overflow: visible;
  }

  .page-content {
    height: auto;
    min-height: calc(100vh - var(--top-h));
    margin-top: var(--top-h);
    margin-left: 0;
    overflow-x: auto;
    overflow-y: visible;
  }

  /* 锁高页面在窄屏同样允许横向兜底滚动，避免内容撑破视口 */
  .page-content:has(> .app-page--fixed) {
    overflow-x: auto;
    overflow-y: visible;
  }

  .topbar {
    gap: 4px;
  }

  /* 窄屏收敛非核心元素：隐藏文字标签、面包屑与范围切换，给核心操作留出宽度 */
  .scope-label,
  .user-name,
  .crumb,
  .scope-switch,
  .env-tag {
    display: none;
  }

  .top-right {
    gap: 6px;
    padding-right: 8px;
  }

  .org-select {
    width: 110px;
  }

  .brand {
    width: auto;
    padding: 0 12px;
    border-right: 0;
    background: transparent;
  }

  .brand-text {
    display: none;
  }
}

@media (max-width: 600px) {
  .org-select {
    width: 110px;
  }

  .page-content {
    padding: 12px;
  }
}
</style>
