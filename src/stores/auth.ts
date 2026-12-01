import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { getUserInfo, login, logout, switchOrg } from '@/api/auth'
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
  const readOnly = computed(() => userInfo.value?.readOnly ?? false)
  const includeChildren = computed(() => userInfo.value?.includeChildren ?? false)
  const hasChildren = computed(() => currentOrg.value?.hasChildren ?? false)
  const permissions = computed(() => userInfo.value?.permissions ?? [])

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
  }

  return {
    token,
    userInfo,
    loading,
    scopeVersion,
    currentOrg,
    readOnly,
    includeChildren,
    hasChildren,
    permissions,
    hasPermission,
    fetchUserInfo,
    loginByPassword,
    switchCurrentOrg,
    logoutCurrentUser,
    clearSession,
  }
})
