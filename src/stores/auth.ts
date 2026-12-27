import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { getUserInfo, login, logout, switchOrg } from '@/api/auth'
import { clearDictOptionsCache } from '@/composables/useDictOptions'
import type { OrgOption, UserInfo } from '@/types/system'

const TOKEN_KEY = 'emergency-token'

export const useAuthStore = defineStore('auth', () => {
  const token = ref(localStorage.getItem(TOKEN_KEY) || '')
  const userInfo = ref<UserInfo>()
  const loading = ref(false)
  const scopeVersion = ref(0)

  const currentOrg = computed<OrgOption | undefined>(() =>
    userInfo.value?.orgOptions.find((item) => item.orgId === userInfo.value?.currentOrgId),
  )
  const user = computed(() => userInfo.value?.user)
  const readOnly = computed(() => userInfo.value?.readOnly ?? false)
  const includeChildren = computed(() => userInfo.value?.includeChildren ?? false)
  const hasChildren = computed(() => currentOrg.value?.hasChildren ?? false)
  const permissions = computed(() => userInfo.value?.permissions ?? [])
  const isPlatformAdmin = computed(() => (userInfo.value?.roles ?? []).includes('SYS_ADMIN'))
  const isViewingChildOrg = computed(() =>
    Boolean(userInfo.value && userInfo.value.currentOrgId !== userInfo.value.user.orgId),
  )
  const isTenantReadOnly = computed(() => readOnly.value || isViewingChildOrg.value)
  const isSystemReadOnly = computed(() => !isPlatformAdmin.value && isTenantReadOnly.value)

  function hasPermission(permission: string): boolean {
    return permissions.value.includes(permission)
  }

  async function fetchUserInfo() {
    if (!token.value) {
      throw new Error('未登录')
    }
    const data = await getUserInfo()
    userInfo.value = data
    return data
  }

  async function loginByPassword(username: string, password: string) {
    const data = await login({ username, password })
    setToken(data.token)
    try {
      await fetchUserInfo()
    } catch (error) {
      clearSession()
      throw error
    }
  }

  async function switchCurrentOrg(orgId: number, includeChildren?: boolean) {
    const data = await switchOrg(orgId, includeChildren)
    setToken(data.token)
    await fetchUserInfo()
    const { refreshDynamicRoutes } = await import('@/router')
    refreshDynamicRoutes()
    clearDictOptionsCache()
    scopeVersion.value += 1
  }

  async function logoutCurrentUser() {
    if (token.value) {
      await logout().catch(() => undefined)
    }
    clearSession()
  }

  function setToken(value: string) {
    token.value = value
    localStorage.setItem(TOKEN_KEY, value)
  }

  function clearSession() {
    token.value = ''
    userInfo.value = undefined
    localStorage.removeItem(TOKEN_KEY)
    clearDictOptionsCache()
    void import('@/router').then((m) => m.resetDynamicRoutes()).catch(() => undefined)
  }

  return {
    token,
    userInfo,
    user,
    loading,
    scopeVersion,
    currentOrg,
    readOnly,
    includeChildren,
    hasChildren,
    permissions,
    isPlatformAdmin,
    isViewingChildOrg,
    isTenantReadOnly,
    isSystemReadOnly,
    hasPermission,
    fetchUserInfo,
    loginByPassword,
    switchCurrentOrg,
    logoutCurrentUser,
    clearSession,
  }
})
