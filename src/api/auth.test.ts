import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
}))

vi.mock('@/utils/request', () => ({ default: request }))

import { getUserInfo, login, logout, switchOrg } from '@/api/auth'

describe('auth API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses the authentication endpoints and sends the data scope', async () => {
    await login({ username: 'operator', password: 'secret' })
    await getUserInfo()
    await switchOrg(4, false)
    await logout()

    expect(request.post).toHaveBeenNthCalledWith(1, '/sys/auth/login', {
      username: 'operator',
      password: 'secret',
    })
    expect(request.get).toHaveBeenCalledWith('/sys/auth/userinfo')
    expect(request.post).toHaveBeenNthCalledWith(2, '/sys/auth/switch-org', {
      orgId: 4,
      includeChildren: false,
    })
    expect(request.post).toHaveBeenNthCalledWith(3, '/sys/auth/logout')
  })
})
