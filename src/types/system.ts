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
  /** 当前查看机构是否覆盖了该菜单 */
  customized?: boolean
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

/** 机构只读脱敏选项：普通业务角色渲染机构下拉使用 */
export interface OrgOption {
  orgId: number
  orgName: string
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
  /** 机构ID：0 平台公共默认项，>0 机构覆盖/自定义项 */
  orgId?: number
  /** 数据来源：SYSTEM 平台默认 / OVERRIDE 已本级覆盖 / CUSTOM 本级新增 */
  sourceType?: 'SYSTEM' | 'OVERRIDE' | 'CUSTOM'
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
