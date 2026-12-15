export interface MenuNode {
  menuId: number
  parentId: number
  menuName: string
  menuType: 'D' | 'M' | 'F'
  route: string | null
  component: string | null
  perms: string | null
  icon: string | null
  visible: number
  sortOrder: number
  status: number
  isCache: number
  children: MenuNode[]
}

export interface Org {
  orgId: number
  parentId: number
  orgName: string
  orgLevel: number
  orgPath: string
  sortOrder: number
  status: number
  createTime: string
  updateTime: string
  children: Org[]
}

export interface Dept {
  deptId: number
  orgId: number
  parentId: number
  deptName: string
  leaderId: number | null
  leaderName: string | null
  sortOrder: number
  status: number
  userCount: number
  createTime: string
  updateTime: string
  children: Dept[]
}

export interface DeptOption {
  deptId: number
  deptName: string
  parentId: number
}

export interface UserVO {
  userId: number
  username: string
  externalEmployeeNo: string | null
  nickName: string
  orgId: number
  orgName: string
  deptId: number | null
  deptName: string | null
  phone: string | null
  status: number
  roleIds: number[]
  roleNames: string[]
  createTime: string
  updateTime: string
}

export interface UserOption {
  userId: number
  nickName: string
  orgId: number
  deptId: number | null
  phone?: string | null
}

export interface Role {
  roleId: number
  orgId: number
  orgName: string | null
  roleCode: string
  roleName: string
  dataScope: number
  status: number
  remark: string | null
  userCount: number
  menuCount: number
  createTime: string
  updateTime: string
}

export interface DictType {
  dictTypeId: number
  dictType: string
  dictName: string
  status: number
}

export interface DictData {
  dictDataId: number
  dictType: string
  dictLabel: string
  dictValue: string
  sortOrder: number
  status: number
}

export interface MenuOptions {
  components: string[]
  icons: string[]
}

export interface OrgSaveData {
  orgId?: number
  parentId: number
  orgName: string
  orgLevel: number
  orgPath?: string
  sortOrder: number
  status: number
}

export interface DeptSaveData {
  deptId?: number
  orgId: number
  parentId: number
  deptName: string
  leaderId: number | null
  sortOrder: number
  status: number
}

export interface UserSaveData {
  userId?: number
  username: string
  externalEmployeeNo: string | null
  nickName: string
  password?: string
  orgId: number
  deptId: number | null
  roleIds: number[]
  phone: string | null
  status: number
}

export interface RoleSaveData {
  roleId?: number
  orgId: number
  roleCode: string
  roleName: string
  dataScope: number
  status: number
  remark: string | null
}

export interface MenuSaveData {
  menuId?: number
  parentId: number
  menuName: string
  menuType: 'D' | 'M' | 'F'
  route: string | null
  component: string | null
  perms: string | null
  icon: string | null
  visible: number
  sortOrder: number
  status: number
  isCache: number
}

export interface DictTypeSaveData {
  dictTypeId?: number
  dictType: string
  dictName: string
  status: number
}

export interface DictDataSaveData {
  dictDataId?: number
  dictType: string
  dictLabel: string
  dictValue: string
  sortOrder: number
  status: number
}

export interface OrgOption {
  orgId: number
  orgName: string
  parentId: number
  orgLevel: number
  hasChildren: boolean
}

export interface UserInfo {
  user: {
    userId: number
    username: string
    nickName: string
    orgId: number
    phone: string | null
  }
  currentOrgId: number
  orgOptions: OrgOption[]
  includeChildren: boolean
  readOnly: boolean
  roles: string[]
  /** 后端返回的真实角色名称，优先用于顶部展示 */
  roleNames?: string[]
  menus: MenuNode[]
  permissions: string[]
}

export interface LoginResponse {
  token: string
  userId: number
  username: string
  nickName: string
}

export interface SwitchOrgResponse {
  token: string
}
