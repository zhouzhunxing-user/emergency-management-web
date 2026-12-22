import request from '@/utils/request'
import type {
  Dept,
  DeptOption,
  DeptSaveData,
  DictData,
  DictDataSaveData,
  DictType,
  DictTypeSaveData,
  MenuNode,
  MenuOptions,
  MenuSaveData,
  Org,
  OrgOption,
  OrgSaveData,
  Role,
  RoleSaveData,
  UserOption,
  UserSaveData,
  UserVO,
} from '@/types/system'

export function getOrgTree() {
  return request.get<Org[]>('/sys/org/tree')
}

/** 机构只读脱敏选项：已登录即可访问，供业务页面机构下拉使用 */
export function getOrgOptions() {
  return request.get<OrgOption[]>('/sys/org/options')
}

export function addOrg(data: OrgSaveData) {
  return request.post<void>('/sys/org', data)
}

export function editOrg(data: OrgSaveData) {
  return request.put<void>('/sys/org', data)
}

export function deleteOrg(id: number) {
  return request.delete<void>(`/sys/org/${id}`)
}

export function getDeptTree(orgId: number) {
  return request.get<Dept[]>(`/sys/dept/tree?orgId=${orgId}`)
}

export function getDeptOptions(orgId: number) {
  return request.get<DeptOption[]>(`/sys/dept/options?orgId=${orgId}`)
}

export function addDept(data: DeptSaveData) {
  return request.post<void>('/sys/dept', data)
}

export function editDept(data: DeptSaveData) {
  return request.put<void>('/sys/dept', data)
}

export function deleteDept(id: number) {
  return request.delete<void>(`/sys/dept/${id}`)
}

export function getUsers() {
  return request.get<UserVO[]>('/sys/user/list')
}

export function getUserOptions() {
  return request.get<UserOption[]>('/sys/user/options')
}

export function addUser(data: UserSaveData) {
  return request.post<void>('/sys/user', data)
}

export function editUser(data: UserSaveData) {
  return request.put<void>('/sys/user', data)
}

export function deleteUser(id: number) {
  return request.delete<void>(`/sys/user/${id}`)
}

export function assignUserRoles(id: number, roleIds: number[]) {
  return request.put<void>(`/sys/user/${id}/roles`, { roleIds })
}

export function resetUserPassword(id: number, password: string) {
  return request.post<void>(`/sys/user/${id}/reset-password`, { password })
}

export function changeUserStatus(id: number, status: number) {
  return request.put<void>(`/sys/user/${id}/status`, { status })
}

export function getRoles() {
  return request.get<Role[]>('/sys/role/list')
}

export function addRole(data: RoleSaveData) {
  return request.post<void>('/sys/role', data)
}

export function editRole(data: RoleSaveData) {
  return request.put<void>('/sys/role', data)
}

export function deleteRole(id: number) {
  return request.delete<void>(`/sys/role/${id}`)
}

export function getRoleMenuIds(id: number) {
  return request.get<number[]>(`/sys/role/${id}/menu-ids`)
}

export function assignRoleMenus(id: number, menuIds: number[]) {
  return request.put<void>(`/sys/role/${id}/menus`, { menuIds })
}

export function getMenuTree() {
  return request.get<MenuNode[]>('/sys/menu/tree')
}

export function getMenu(id: number) {
  return request.get<MenuNode>(`/sys/menu/${id}`)
}

export function addMenu(data: MenuSaveData) {
  return request.post<void>('/sys/menu', data)
}

export function editMenu(data: MenuSaveData) {
  return request.put<void>('/sys/menu', data)
}

export function deleteMenu(id: number) {
  return request.delete<void>(`/sys/menu/${id}`)
}

export function resetMenuOverride(menuId: number) {
  return request.delete<void>(`/sys/menu/override/${menuId}`)
}

export function getMenuOptions() {
  return request.get<MenuOptions>('/sys/menu/options')
}

export function getDictTypes() {
  return request.get<DictType[]>('/sys/dict/type/list')
}

export function addDictType(data: DictTypeSaveData) {
  return request.post<void>('/sys/dict/type', data)
}

export function editDictType(data: DictTypeSaveData) {
  return request.put<void>('/sys/dict/type', data)
}

export function deleteDictType(id: number) {
  return request.delete<void>(`/sys/dict/type/${id}`)
}

export function getDictOptions(dictTypes: string[]) {
  return request.get<Record<string, DictData[]>>(
    `/sys/dict/options?dictTypes=${encodeURIComponent(dictTypes.join(','))}`,
  )
}

export function getDictData() {
  return request.get<DictData[]>('/sys/dict/data/list')
}

export function addDictData(data: DictDataSaveData) {
  return request.post<void>('/sys/dict/data', data)
}

export function editDictData(data: DictDataSaveData) {
  return request.put<void>('/sys/dict/data', data)
}

export function deleteDictData(id: number) {
  return request.delete<void>(`/sys/dict/data/${id}`)
}

export function resetDictDataOverride(id: number) {
  return request.delete<void>(`/sys/dict/data/${id}/reset`)
}
