import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { MenuNode } from '@/types/system'

const state: { menus: MenuNode[] } = { menus: [] }

vi.mock('@/stores/auth', () => ({
  useAuthStore: () => ({
    token: 'test-token',
    userInfo: { menus: state.menus },
    hasPermission: () => false,
  }),
}))

vi.mock('@/utils/view', () => ({
  resolveView: () => ({ render: () => null }),
}))

function menu(menuId: number, menuName: string, route: string, perms?: string): MenuNode {
  return { menuId, menuName, route, perms, menuType: 'M', children: [] } as unknown as MenuNode
}

describe('排班路由兜底', () => {
  beforeEach(() => {
    vi.resetModules()
    state.menus = []
  })

  it('普通值班员没有排班菜单时仍可进入我的值班', async () => {
    state.menus = [menu(1, '应急值守', '/duty')]
    const { default: router, registerDynamicRoutes } = await import('@/router')

    registerDynamicRoutes()

    const resolved = router.resolve('/duty/schedule')
    expect(resolved.name).toBe('DutyScheduleFallback')
    // 兜底路由不挂菜单权限，避免被 beforeEach 判成 403
    expect(resolved.meta.permission).toBeUndefined()
    expect(router.resolve('/duty/schedule?tab=my&month=2026-12').name).toBe('DutyScheduleFallback')
  })

  it('有排班菜单时使用菜单路由且保留权限校验', async () => {
    state.menus = [menu(1, '应急值守', '/duty'), menu(17, '值班安排', '/duty/schedule', 'emg:duty:schedule:list')]
    const { default: router, registerDynamicRoutes } = await import('@/router')

    registerDynamicRoutes()

    const resolved = router.resolve('/duty/schedule')
    expect(resolved.name).toBe('Menu_17')
    expect(resolved.meta.permission).toBe('emg:duty:schedule:list')
  })
})
