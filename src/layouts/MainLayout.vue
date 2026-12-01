<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ArrowDown, Expand, Fold, Management } from '@element-plus/icons-vue'
import { ElMessage } from 'element-plus'
import MenuTree from '@/components/layout/MenuTree.vue'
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
const roleText = computed(() => authStore.userInfo?.roles.join('、') || '')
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
const breadcrumb = computed(() => {
  const items: string[] = []
  if (route.meta.module && route.meta.module !== route.meta.title) {
    items.push(String(route.meta.module))
  }
  items.push(String(route.meta.title || '页面'))
  return items
})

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
  <div class="app-shell" :style="{ '--sidebar-width': `${appStore.sidebarWidth}px` }">
    <aside
      class="sidebar"
      :class="{ 'is-mobile': isMobile, 'is-collapsed': appStore.collapsed }"
      :style="{ width: isMobile ? '264px' : `${appStore.sidebarWidth}px` }"
    >
      <div class="brand">
        <el-icon :size="26" class="brand-icon"><Management /></el-icon>
        <span v-if="!appStore.collapsed" class="brand-name">应急管理平台</span>
      </div>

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

    <section class="main-area">
      <header class="topbar">
        <div class="topbar-left">
          <el-button
            text
            class="menu-toggle"
            :aria-label="appStore.collapsed ? '展开菜单' : '收起菜单'"
            @click="appStore.toggleSidebar"
          >
            <el-icon :size="20">
              <Expand v-if="appStore.collapsed" />
              <Fold v-else />
            </el-icon>
          </el-button>
          <el-breadcrumb separator="/">
            <el-breadcrumb-item v-for="(item, index) in breadcrumb" :key="index">
              {{ item }}
            </el-breadcrumb-item>
          </el-breadcrumb>
        </div>

        <div class="topbar-right">
          <span class="scope-label">单位</span>
          <el-select
            :model-value="authStore.userInfo?.currentOrgId"
            class="org-select"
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
          <el-tag
            v-else-if="authStore.readOnly && !isPlainRoute"
            type="info"
            effect="plain"
            size="small"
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

      <main class="page-content">
        <RouterView :key="pageKey" />
      </main>
    </section>
  </div>
</template>

<style scoped>
.app-shell {
  display: flex;
  height: 100vh;
  overflow: hidden;
}

.sidebar {
  position: fixed;
  inset: 0 auto 0 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: linear-gradient(180deg, #12364c 0%, #0d293b 54%, #0a2232 100%);
  color: #dbe8ef;
  transition:
    width 0.2s ease,
    transform 0.2s ease;
}

.sidebar.is-mobile {
  z-index: 40;
}

.sidebar.is-mobile.is-collapsed {
  transform: translateX(-100%);
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 70px;
  padding: 0 20px;
  border-bottom: 1px solid rgb(255 255 255 / 8%);
  white-space: nowrap;
}

.brand-icon {
  flex: 0 0 auto;
  color: #6ed0e2;
}

.brand-name {
  font-size: 18px;
  font-weight: 600;
  letter-spacing: 1px;
}

.side-menu {
  flex: 1;
  padding: 12px 10px;
  overflow-y: auto;
  border-right: 0;
  background: transparent;
}

.side-menu :deep(.el-menu-item),
.side-menu :deep(.el-sub-menu__title) {
  height: 46px;
  margin: 4px 0;
  border-radius: 8px;
  color: #b9cbd6;
  font-size: 14px;
}

.side-menu :deep(.el-menu-item:hover),
.side-menu :deep(.el-sub-menu__title:hover) {
  color: #fff;
  background: rgb(255 255 255 / 7%);
}

.side-menu :deep(.el-menu-item.is-active),
.side-menu :deep(.el-sub-menu.is-active > .el-sub-menu__title) {
  color: #fff;
  background: #176b87;
}

.side-menu :deep(.el-menu-item.is-disabled) {
  opacity: 1;
  background: transparent;
  color: #8ea6b6;
  cursor: default;
}

.side-menu :deep(.el-sub-menu .el-menu) {
  margin: 4px 0 8px;
  padding: 5px;
  border-radius: 9px;
  background: rgb(3 18 28 / 38%);
}

.side-menu :deep(.el-sub-menu .el-menu-item) {
  height: 40px;
  margin: 2px 0;
  padding-left: 44px !important;
  border-radius: 6px;
  color: #a9bfcc;
  font-size: 13px;
}

.side-menu :deep(.el-sub-menu .el-menu-item:hover) {
  color: #fff;
  background: rgb(255 255 255 / 8%);
}

.side-menu :deep(.el-sub-menu .el-menu-item.is-active) {
  color: #fff;
  background: #176b87;
  font-weight: 600;
}

.side-menu :deep(.el-sub-menu__title .el-icon),
.side-menu :deep(.el-menu-item .el-icon) {
  color: #89a9ba;
}

.side-menu :deep(.el-menu-item.is-active .el-icon),
.side-menu :deep(.el-sub-menu.is-active > .el-sub-menu__title .el-icon) {
  color: #8ee1ee;
}

.side-menu :deep(.el-sub-menu__icon-arrow) {
  color: #7895a6;
}

.sidebar-footer {
  display: flex;
  flex-direction: column;
  gap: 5px;
  padding: 18px 20px 22px;
  color: #7f9cad;
  font-size: 12px;
  white-space: nowrap;
}

.sidebar-footer b {
  color: #b9cbd6;
  font-weight: 500;
}

.sidebar-mask {
  position: fixed;
  inset: 0;
  z-index: 35;
  background: rgb(15 23 42 / 45%);
}

.main-area {
  display: flex;
  width: calc(100% - var(--sidebar-width));
  height: 100vh;
  min-width: 0;
  flex-direction: column;
  margin-left: var(--sidebar-width);
  overflow: hidden;
  transition:
    width 0.2s ease,
    margin-left 0.2s ease;
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  min-height: 64px;
  padding: 0 24px;
  border-bottom: 1px solid var(--border-color);
  background: rgb(255 255 255 / 94%);
  backdrop-filter: blur(8px);
}

.topbar-left,
.topbar-right {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 10px;
}

.menu-toggle {
  padding: 8px;
  color: #475569;
}

.scope-label {
  color: var(--text-secondary);
  font-size: 13px;
}

.org-select {
  width: 170px;
}

.user-button {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0;
  border: 0;
  background: transparent;
  color: #334155;
  cursor: pointer;
}

.avatar {
  display: grid;
  width: 34px;
  height: 34px;
  place-items: center;
  border-radius: 50%;
  background: #e4f1f5;
  color: #176b87;
  font-weight: 600;
}

.user-name {
  max-width: 100px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.page-content {
  flex: 1;
  min-height: 0;
  padding: 14px 20px 18px;
  overflow: auto;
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
  .main-area {
    width: 100%;
    margin-left: 0;
  }

  .topbar {
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 12px;
  }

  .topbar-right {
    margin-left: auto;
  }
}

@media (max-width: 600px) {
  .org-select {
    width: 120px;
  }

  .page-content {
    padding: 12px;
  }
}
</style>
