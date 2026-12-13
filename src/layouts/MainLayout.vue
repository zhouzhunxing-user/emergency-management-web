<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ArrowDown, Expand, Fold, Management } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import MenuTree from '@/components/layout/MenuTree.vue'
import { useMenuTitle } from '@/composables/useMenuTitle'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

const route = useRoute()
const appStore = useAppStore()
const authStore = useAuthStore()
const isMobile = ref(window.innerWidth <= 900)
const switching = ref(false)
const isDev = import.meta.env.DEV
if (isMobile.value) {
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
const isPreviewRoute = computed(() => route.path.startsWith('/preview'))
const isScheduleRoute = computed(() => route.path.startsWith('/duty/schedule'))
const isAttendanceRoute = computed(() => route.path.startsWith('/duty/attendance'))
const isCommunicationRoute = computed(() => route.path.startsWith('/duty/communications'))
const isPatrolRoute = computed(() => route.path.startsWith('/duty/patrols'))
const isPlainRoute = computed(
  () =>
    isSystemRoute.value ||
    isConfigRoute.value ||
    isPreviewRoute.value ||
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
  isMobile.value = window.innerWidth <= 900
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

async function handleLogout() {
  await authStore.logoutCurrentUser()
  window.location.assign('/login')
}

onMounted(() => window.addEventListener('resize', handleResize))
onBeforeUnmount(() => window.removeEventListener('resize', handleResize))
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

        <el-radio-group
          v-if="authStore.hasChildren && !isPlainRoute"
          :model-value="authStore.includeChildren"
          size="small"
          :disabled="switching"
          @change="changeScope"
        >
          <el-radio-button :value="false">本级</el-radio-button>
          <el-radio-button :value="true">含下级</el-radio-button>
        </el-radio-group>
        <el-tag v-else-if="authStore.readOnly && !isPlainRoute" type="info" effect="plain" size="small"
          >只读</el-tag
        >
        <el-tag v-if="isDev" type="warning" effect="plain" size="small">开发环境</el-tag>

        <el-dropdown trigger="click">
          <button class="user-button" type="button">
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
  background: var(--brand);
  color: #fff;
}

.brand {
  display: flex;
  width: var(--sidebar-width);
  flex: none;
  align-items: center;
  gap: 8px;
  padding: 0 14px;
  overflow: hidden;
  border-right: 1px solid rgb(255 255 255 / 14%);
  background: rgb(0 0 0 / 4%);
  transition: width 0.2s ease;
}

.is-collapsed .brand {
  width: 64px;
  justify-content: center;
  padding: 0;
}

.brand-mark {
  display: grid;
  width: 30px;
  height: 30px;
  flex: none;
  place-items: center;
  border-radius: 6px;
  background: linear-gradient(150deg, #fff 0%, #eaf3ff 100%);
  box-shadow: 0 4px 12px rgb(3 44 95 / 18%);
  color: var(--brand);
}

.brand-text {
  white-space: nowrap;
}

.brand-text b {
  display: block;
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.3px;
  line-height: 1.2;
}

.brand-text span {
  display: block;
  margin-top: 2px;
  color: rgb(255 255 255 / 62%);
  font-family: var(--num-font);
  font-size: 9px;
  letter-spacing: 1.7px;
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
  gap: 10px;
  margin-left: auto;
  padding-right: 18px;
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
  background: rgb(255 255 255 / 16%);
  box-shadow: none;
}

.org-select :deep(.el-select__placeholder),
.org-select :deep(.el-select__selected-item) {
  color: #fff;
}

.top-right :deep(.el-radio-button__inner) {
  border-color: rgb(255 255 255 / 28%);
  background: transparent;
  color: rgb(255 255 255 / 82%);
}

.top-right :deep(.el-radio-button__original-radio:checked + .el-radio-button__inner) {
  border-color: #fff;
  background: rgb(255 255 255 / 22%);
  color: #fff;
  box-shadow: none;
}

.top-right :deep(.el-tag) {
  border-color: rgb(255 255 255 / 34%);
  background: rgb(255 255 255 / 12%);
  color: #fff;
}

.user-button {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 0 0 14px;
  border: 0;
  border-left: 1px solid rgb(255 255 255 / 16%);
  background: transparent;
  color: #fff;
  cursor: pointer;
}

.avatar {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  border: 1px solid rgb(255 255 255 / 35%);
  border-radius: 50%;
  background: rgb(255 255 255 / 20%);
  color: #fff;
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
  background: linear-gradient(180deg, var(--brand) 0%, var(--brand-deep) 100%);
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
  padding: 10px;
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
  height: 40px;
  margin: 1px 0;
  border-radius: 6px;
  color: rgb(255 255 255 / 88%);
  font-size: 13.5px;
}

.side-menu :deep(.el-menu-item:hover),
.side-menu :deep(.el-sub-menu__title:hover) {
  background: rgb(255 255 255 / 9%);
  color: #fff;
}

.side-menu :deep(.el-menu-item.is-active),
.side-menu :deep(.el-sub-menu.is-active > .el-sub-menu__title) {
  background: rgb(255 255 255 / 16%);
  color: #fff;
  font-weight: 500;
}

.side-menu :deep(.el-sub-menu .el-menu) {
  margin: 2px 0 6px;
  padding: 2px 0 6px;
  border-radius: 6px;
  background: rgb(0 0 0 / 10%);
}

.side-menu :deep(.el-sub-menu .el-menu-item) {
  height: 36px;
  margin: 1px 0;
  padding-left: 40px !important;
  border-radius: 6px;
  color: rgb(255 255 255 / 82%);
  font-size: 13px;
}

.side-menu :deep(.el-sub-menu .el-menu-item:hover) {
  background: rgb(255 255 255 / 8%);
  color: #fff;
}

.side-menu :deep(.el-sub-menu .el-menu-item.is-active) {
  background: rgb(255 255 255 / 16%);
  color: #fff;
  font-weight: 500;
}

.side-menu :deep(.el-menu-item .el-icon),
.side-menu :deep(.el-sub-menu__title .el-icon) {
  color: rgb(255 255 255 / 86%);
}

.side-menu :deep(.el-menu-item.is-disabled) {
  background: transparent;
  color: rgb(255 255 255 / 46%);
  cursor: default;
}

.side-menu :deep(.el-sub-menu__icon-arrow) {
  color: rgb(255 255 255 / 60%);
}

.sidebar-footer {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 16px;
  border-top: 1px solid rgb(255 255 255 / 12%);
  color: rgb(255 255 255 / 62%);
  font-size: 12px;
  white-space: nowrap;
}

.sidebar-footer b {
  color: #fff;
  font-weight: 500;
}

.sidebar-mask {
  position: fixed;
  inset: 0;
  z-index: 105;
  background: rgb(15 23 42 / 45%);
}

.page-content {
  height: calc(100vh - var(--top-h));
  margin-top: var(--top-h);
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

@media (max-width: 900px) {
  .app-shell {
    height: auto;
    overflow: visible;
  }

  .page-content {
    height: auto;
    min-height: calc(100vh - var(--top-h));
    margin-left: 0;
    overflow: visible;
  }

  .topbar {
    gap: 4px;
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
