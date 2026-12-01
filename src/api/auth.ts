import request from '@/utils/request'
import type { LoginResponse, SwitchOrgResponse, UserInfo } from '@/types/system'

export function login(data: { username: string; password: string }) {
  return request.post<LoginResponse>('/sys/auth/login', data)
}

export function getUserInfo() {
  return request.get<UserInfo>('/sys/auth/userinfo')
}

export function switchOrg(orgId: number, includeChildren?: boolean) {
  return request.post<SwitchOrgResponse>('/sys/auth/switch-org', { orgId, includeChildren })
}

export function logout() {
  return request.post<void>('/sys/auth/logout')
}
