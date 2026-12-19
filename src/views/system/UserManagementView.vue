<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  ArrowDown,
  Edit,
  Plus,
  Refresh,
  Search,
  UserFilled,
  View,
} from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import AppPagination from '@/components/common/AppPagination.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import {
  addUser,
  assignUserRoles,
  changeUserStatus,
  deleteUser,
  editUser,
  getDeptOptions,
  getOrgTree,
  getRoles,
  getUserOptions,
  getUsers,
  resetUserPassword,
} from '@/api/system'
import SystemPageHeader from '@/components/system/SystemPageHeader.vue'
import { useAuthStore } from '@/stores/auth'
import type { DeptOption, Org, Role, UserOption, UserSaveData, UserVO } from '@/types/system'
import { flattenTree, formatSystemDateTime, statusLabel, statusTagType } from '@/utils/system'

interface UserFormData {
  username: string
  externalEmployeeNo: string
  nickName: string
  password: string
  orgId: number | undefined
  deptId: number | null
  roleIds: number[]
  phone: string
  status: number
}

const route = useRoute()
const authStore = useAuthStore()
const systemReadOnly = computed(
  () => !authStore.isPlatformAdmin && (authStore.readOnly || authStore.isViewingChildOrg),
)
const users = ref<UserVO[]>([])
const orgs = ref<Org[]>([])
const roles = ref<Role[]>([])
const userOptions = ref<UserOption[]>([])
const formDeptOptions = ref<DeptOption[]>([])
const filterDeptOptions = ref<DeptOption[]>([])
const loading = ref(false)
const referenceLoading = ref(false)
const loadError = ref(false)
const referenceError = ref(false)
const departmentLoading = ref(false)
const departmentError = ref(false)
const formVisible = ref(false)
const roleVisible = ref(false)
const passwordVisible = ref(false)
const detailVisible = ref(false)
const editingUser = ref<UserVO>()
const roleUser = ref<UserVO>()
const passwordUser = ref<UserVO>()
const detailUser = ref<UserVO>()
const selectedRoleIds = ref<number[]>([])
const newPassword = ref('')
const submitting = ref(false)
const assigning = ref(false)
const resetting = ref(false)
const operatingId = ref<number>()
const formRef = ref<FormInstance>()
const passwordRef = ref<FormInstance>()
let departmentRequestVersion = 0

function resetQuery() {
  Object.assign(query, {
    username: '',
    nickName: '',
    orgId: undefined,
    deptId: null,
    roleId: undefined,
    status: undefined,
  })
  void loadUsers()
}

const query = reactive({
  username: '',
  nickName: '',
  orgId: undefined as number | undefined,
  deptId: null as number | null,
  roleId: undefined as number | undefined,
  status: undefined as number | undefined,
})

const formData = reactive<UserFormData>(createDefaultForm())
const passwordRules: FormRules<{ password: string }> = {
  password: [
    { required: true, message: '请输入新密码', trigger: 'blur' },
    { min: 8, max: 64, message: '密码长度应为 8～64 个字符', trigger: 'blur' },
  ],
}
const rules: FormRules<UserFormData> = {
  username: [
    { required: true, message: '请输入用户名', trigger: 'blur' },
    { min: 2, max: 50, message: '用户名长度应为 2～50 个字符', trigger: 'blur' },
    {
      pattern: /^[a-zA-Z][a-zA-Z0-9_]*$/,
      message: '用户名需以字母开头，仅包含字母、数字或下划线',
      trigger: 'blur',
    },
  ],
  nickName: [
    { required: true, message: '请输入姓名', trigger: 'blur' },
    { max: 50, message: '姓名不能超过 50 个字符', trigger: 'blur' },
  ],
  password: [
    {
      validator: (_rule, value: string, callback) => {
        if (!editingUser.value && !value) {
          callback(new Error('新增用户时请输入密码'))
        } else if (value && (value.length < 8 || value.length > 64)) {
          callback(new Error('密码长度应为 8～64 个字符'))
        } else {
          callback()
        }
      },
      trigger: 'blur',
    },
  ],
  orgId: [{ required: true, type: 'number', min: 1, message: '请选择机构', trigger: 'change' }],
  roleIds: [
    { required: true, type: 'array', min: 1, message: '请至少选择一个角色', trigger: 'change' },
  ],
  phone: [
    {
      pattern: /^1[3-9]\d{9}$/,
      message: '请输入正确的手机号',
      trigger: 'blur',
    },
  ],
}

const orgOptions = computed(() =>
  flattenTree(orgs.value, 'children').map(({ node, depth }) => ({
    orgId: node.orgId,
    orgName: `${'　'.repeat(depth)}${node.orgName}`,
  })),
)
const filteredUsers = computed(() => {
  const username = query.username.trim().toLowerCase()
  const nickName = query.nickName.trim().toLowerCase()
  return users.value.filter((user) => {
    if (username && !user.username.toLowerCase().includes(username)) return false
    if (nickName && !user.nickName.toLowerCase().includes(nickName)) return false
    if (query.orgId !== undefined && user.orgId !== query.orgId) return false
    if (query.deptId !== null && user.deptId !== query.deptId) return false
    if (query.roleId !== undefined && !user.roleIds.includes(query.roleId)) return false
    if (query.status !== undefined && user.status !== query.status) return false
    return true
  })
})
const userPage = ref(1)
const userPageSize = ref(20)
const pagedUsers = computed(() =>
  filteredUsers.value.slice(
    (userPage.value - 1) * userPageSize.value,
    userPage.value * userPageSize.value,
  ),
)
watch(filteredUsers, () => {
  userPage.value = 1
})
const formRoleOptions = computed(() =>
  formData.orgId === undefined ? [] : roles.value.filter((role) => role.orgId === formData.orgId),
)
const assignRoleOptions = computed(() =>
  roleUser.value ? roles.value.filter((role) => role.orgId === roleUser.value?.orgId) : [],
)
const isEdit = computed(() => Boolean(editingUser.value))
const isCurrentUser = (user: UserVO) => user.userId === authStore.userInfo?.user.userId
const isSystemAdmin = computed(() => authStore.userInfo?.roles.includes('SYS_ADMIN') ?? false)
const manageDisabledReason = (user: UserVO) => {
  if (isCurrentUser(user)) return '当前登录账号仅可查看，不能修改自身角色或状态'
  if (!isSystemAdmin.value && user.orgId !== authStore.userInfo?.currentOrgId) {
    return '上级机构只能查看下级用户'
  }
  return ''
}
const canManage = (user: UserVO) => !manageDisabledReason(user)

watch(
  () => query.orgId,
  async (orgId: number | undefined) => {
    query.deptId = null
    filterDeptOptions.value = []
    if (!orgId) return
    departmentLoading.value = true
    departmentError.value = false
    try {
      filterDeptOptions.value = await getDeptOptions(orgId)
    } catch {
      departmentError.value = true
    } finally {
      departmentLoading.value = false
    }
  },
)

onMounted(() => {
  const roleId = Number(route.query.roleId)
  if (Number.isInteger(roleId) && roleId > 0) {
    query.roleId = roleId
  }
  void loadUsers()
  void loadReferences()
})

function createDefaultForm(): UserFormData {
  return {
    username: '',
    externalEmployeeNo: '',
    nickName: '',
    password: '',
    orgId: undefined,
    deptId: null,
    roleIds: [],
    phone: '',
    status: 1,
  }
}

async function loadUsers() {
  loading.value = true
  loadError.value = false
  try {
    users.value = await getUsers()
  } catch {
    users.value = []
    loadError.value = true
  } finally {
    loading.value = false
  }
}

async function loadReferences() {
  referenceLoading.value = true
  referenceError.value = false
  try {
    const [orgData, roleData, optionData] = await Promise.all([
      getOrgTree(),
      getRoles(),
      getUserOptions(),
    ])
    orgs.value = orgData
    roles.value = roleData
    userOptions.value = optionData
  } catch {
    referenceError.value = true
  } finally {
    referenceLoading.value = false
  }
}

function openCreate() {
  editingUser.value = undefined
  Object.assign(formData, createDefaultForm())
  formData.orgId = authStore.userInfo?.currentOrgId
  formVisible.value = true
  if (formData.orgId) {
    void loadFormDepartments(formData.orgId)
  }
  nextTickClearValidation()
}

function openEdit(user: UserVO) {
  editingUser.value = user
  Object.assign(formData, {
    username: user.username,
    externalEmployeeNo: user.externalEmployeeNo || '',
    nickName: user.nickName,
    password: '',
    orgId: user.orgId,
    deptId: user.deptId,
    roleIds: [...user.roleIds],
    phone: user.phone || '',
    status: user.status,
  })
  formVisible.value = true
  void loadFormDepartments(user.orgId, user.deptId)
  nextTickClearValidation()
}

function nextTickClearValidation() {
  void nextTick(() => formRef.value?.clearValidate())
}

async function loadFormDepartments(orgId: number, preserveDeptId?: number | null) {
  const version = ++departmentRequestVersion
  departmentLoading.value = true
  departmentError.value = false
  formDeptOptions.value = []
  try {
    const options = await getDeptOptions(orgId)
    if (version === departmentRequestVersion) {
      formDeptOptions.value = options
      formData.deptId =
        preserveDeptId != null && options.some((item) => item.deptId === preserveDeptId)
          ? preserveDeptId
          : null
    }
  } catch {
    if (version === departmentRequestVersion) {
      departmentError.value = true
    }
  } finally {
    if (version === departmentRequestVersion) {
      departmentLoading.value = false
    }
  }
}

async function handleFormOrgChange(orgId: number) {
  const preserveDeptId =
    isEdit.value && orgId === editingUser.value?.orgId ? editingUser.value.deptId : null
  const allowedRoleIds = new Set(
    roles.value.filter((role) => role.orgId === orgId).map((role) => role.roleId),
  )
  formData.roleIds = formData.roleIds.filter((roleId) => allowedRoleIds.has(roleId))
  await loadFormDepartments(orgId, preserveDeptId)
}

async function handleSubmit() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid || formData.orgId === undefined) return
  const payload: UserSaveData = {
    username: formData.username.trim(),
    externalEmployeeNo: formData.externalEmployeeNo.trim() || null,
    nickName: formData.nickName.trim(),
    orgId: formData.orgId,
    deptId: formData.deptId,
    roleIds: [...formData.roleIds],
    phone: formData.phone.trim() || null,
    status: formData.status,
  }
  if (formData.password) payload.password = formData.password
  submitting.value = true
  try {
    if (editingUser.value) {
      await editUser({ ...payload, userId: editingUser.value.userId })
    } else {
      await addUser(payload)
    }
    ElMessage.success(isEdit.value ? '编辑用户成功' : '新增用户成功')
    formVisible.value = false
    await loadUsers()
  } catch {
    return
  } finally {
    submitting.value = false
  }
}

function openDetail(user: UserVO) {
  detailUser.value = user
  detailVisible.value = true
}

function openAssignRoles(user: UserVO) {
  roleUser.value = user
  selectedRoleIds.value = [...user.roleIds]
  roleVisible.value = true
}

async function saveRoles() {
  if (!roleUser.value) return
  assigning.value = true
  try {
    await assignUserRoles(roleUser.value.userId, selectedRoleIds.value)
    ElMessage.success('角色分配成功')
    roleVisible.value = false
    await loadUsers()
  } catch {
    return
  } finally {
    assigning.value = false
  }
}

function openResetPassword(user: UserVO) {
  passwordUser.value = user
  newPassword.value = ''
  passwordVisible.value = true
  void nextTick(() => passwordRef.value?.clearValidate())
}

async function handleResetPassword() {
  const valid = await passwordRef.value?.validate().catch(() => false)
  if (!valid || !passwordUser.value) return
  resetting.value = true
  try {
    await resetUserPassword(passwordUser.value.userId, newPassword.value)
    ElMessage.success('密码重置成功')
    passwordVisible.value = false
  } catch {
    return
  } finally {
    resetting.value = false
  }
}

async function toggleStatus(user: UserVO) {
  const nextStatus = user.status === 1 ? 0 : 1
  const action = nextStatus === 1 ? '启用' : '停用'
  try {
    await ElMessageBox.confirm(
      `确定${action}用户“${user.nickName}”吗？${nextStatus === 0 ? '停用后该用户将无法登录。' : ''}`,
      `${action}确认`,
      { type: 'warning', confirmButtonText: `确定${action}`, cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  operatingId.value = user.userId
  try {
    await changeUserStatus(user.userId, nextStatus)
    ElMessage.success(`${action}成功`)
    await loadUsers()
  } catch {
    return
  } finally {
    operatingId.value = undefined
  }
}

async function handleDelete(user: UserVO) {
  try {
    await ElMessageBox.confirm(
      `确定删除用户“${user.nickName}（${user.username}）”吗？删除后不可恢复。`,
      '删除确认',
      { type: 'warning', confirmButtonText: '确定删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  operatingId.value = user.userId
  try {
    await deleteUser(user.userId)
    ElMessage.success('删除成功')
    await loadUsers()
  } catch {
    return
  } finally {
    operatingId.value = undefined
  }
}

function roleNames(ids: number[]) {
  return ids
    .map((id) => roles.value.find((role) => role.roleId === id)?.roleName)
    .filter(Boolean)
    .join('、')
}
</script>

<template>
  <section class="system-page user-page app-page--fixed">
    <SystemPageHeader title="用户管理">
      <template #default>
        <el-button :icon="Refresh" :loading="loading" circle title="刷新" @click="loadUsers" />
        <el-button
          v-if="!systemReadOnly"
          v-permission="'sys:user:create'"
          type="primary"
          :icon="Plus"
          @click="openCreate"
        >
          新增用户
        </el-button>
      </template>
    </SystemPageHeader>
    <ReadOnlyAlert v-if="systemReadOnly" />

    <div class="app-page__body">
      <AppWorkspaceCard :padded="false">
        <template #toolbar>
          <el-form :model="query" class="filter-bar" @submit.prevent="loadUsers">
          <el-form-item>
            <el-input v-model="query.username" clearable placeholder="请输入账号" />
          </el-form-item>
          <el-form-item>
            <el-input v-model="query.nickName" clearable placeholder="请输入姓名" />
          </el-form-item>
          <el-form-item>
            <el-select
              v-model="query.orgId"
              clearable
              filterable
              placeholder="全部机构"
              :loading="referenceLoading"
            >
              <el-option
                v-for="item in orgOptions"
                :key="item.orgId"
                :label="item.orgName"
                :value="item.orgId"
              />
            </el-select>
          </el-form-item>
          <el-form-item>
            <el-select
              v-model="query.deptId"
              clearable
              filterable
              :disabled="query.orgId === undefined"
              :loading="departmentLoading"
              placeholder="先选择机构"
            >
              <el-option
                v-for="item in filterDeptOptions"
                :key="item.deptId"
                :label="item.deptName"
                :value="item.deptId"
              />
            </el-select>
          </el-form-item>
          <el-form-item>
            <el-select
              v-model="query.roleId"
              clearable
              filterable
              placeholder="全部角色"
              :loading="referenceLoading"
            >
              <el-option
                v-for="item in roles"
                :key="item.roleId"
                :label="item.roleName"
                :value="item.roleId"
              />
            </el-select>
          </el-form-item>
          <el-form-item>
            <el-select v-model="query.status" clearable placeholder="全部状态">
              <el-option label="启用" :value="1" />
              <el-option label="停用" :value="0" />
            </el-select>
          </el-form-item>
          <el-button type="primary" :icon="Search" @click="loadUsers">查询</el-button>
          <el-button @click="resetQuery">重置</el-button>
          </el-form>
        </template>

    <div v-if="referenceError" class="inline-error">
      <el-alert
        type="error"
        :closable="false"
        show-icon
        title="机构、角色或人员选项加载失败，筛选和表单可能不完整。"
      />
      <el-button size="small" @click="loadReferences">重新加载</el-button>
    </div>
    <div v-if="departmentError" class="inline-error">
      <el-alert type="error" :closable="false" show-icon title="部门选项加载失败，请重试。" />
    </div>

      <div class="table-panel">
      <div v-if="loadError" class="table-error">
        <el-alert
          type="error"
          :closable="false"
          show-icon
          title="用户列表加载失败，请检查后端服务后重试。"
        />
        <el-button size="small" @click="loadUsers">重新加载</el-button>
      </div>
      <el-alert
        v-else
        type="info"
        :closable="false"
        show-icon
        class="current-user-tip"
        title="当前登录账号仅可查看；其余账号按所属机构和数据权限操作。"
      />
      <div class="table-wrap">
      <el-table
        v-loading="loading"
        :data="pagedUsers"
        row-key="userId"
        height="100%"
        empty-text="暂无符合条件的用户"
      >
        <el-table-column prop="username" label="账号" min-width="130" show-overflow-tooltip />
        <el-table-column
          prop="externalEmployeeNo"
          label="外部工号"
          min-width="120"
          show-overflow-tooltip
        >
          <template #default="{ row }">{{ row.externalEmployeeNo || '-' }}</template>
        </el-table-column>
        <el-table-column prop="nickName" label="姓名" min-width="110" show-overflow-tooltip>
          <template #default="{ row }">
            {{ row.nickName }}
            <el-tag v-if="isCurrentUser(row)" type="warning" effect="plain" size="small"
              >当前用户</el-tag
            >
          </template>
        </el-table-column>
        <el-table-column prop="orgName" label="机构" min-width="150" show-overflow-tooltip />
        <el-table-column label="部门" min-width="130" show-overflow-tooltip>
          <template #default="{ row }">{{ row.deptName || '-' }}</template>
        </el-table-column>
        <el-table-column label="角色" min-width="150" show-overflow-tooltip>
          <template #default="{ row }">{{
            row.roleNames?.length ? row.roleNames.join('、') : roleNames(row.roleIds) || '-'
          }}</template>
        </el-table-column>
        <el-table-column prop="phone" label="手机号" width="130">
          <template #default="{ row }">{{ row.phone || '-' }}</template>
        </el-table-column>
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <AppStatusTag :status="row.status === 1 ? '启用' : '停用'" />
          </template>
        </el-table-column>
        <el-table-column label="创建时间" width="175">
          <template #default="{ row }">{{ formatSystemDateTime(row.createTime) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="190" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" :icon="View" @click="openDetail(row)">详情</el-button>
            <el-tooltip
              :disabled="canManage(row)"
              :content="manageDisabledReason(row)"
              placement="top"
            >
              <span>
                <el-button
                  v-if="!systemReadOnly"
                  v-permission="'sys:user:edit'"
                  link
                  type="primary"
                  :icon="Edit"
                  :disabled="!canManage(row)"
                  @click="openEdit(row)"
                  >编辑</el-button
                >
              </span>
            </el-tooltip>
            <el-tooltip
              :disabled="canManage(row)"
              :content="manageDisabledReason(row)"
              placement="top"
            >
              <span>
                <el-button
                  v-if="!systemReadOnly"
                  v-permission="'sys:user:assign-role'"
                  link
                  type="primary"
                  :icon="UserFilled"
                  :disabled="!canManage(row)"
                  @click="openAssignRoles(row)"
                  >分配角色</el-button
                >
              </span>
            </el-tooltip>
            <el-dropdown v-if="!systemReadOnly" trigger="click">
              <el-button link type="primary">更多<el-icon><ArrowDown /></el-icon></el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item
                    v-permission="'sys:user:edit'"
                    :disabled="!canManage(row)"
                    @click="openResetPassword(row)"
                    >重置密码</el-dropdown-item
                  >
                  <el-dropdown-item
                    v-permission="'sys:user:edit'"
                    :disabled="!canManage(row)"
                    @click="toggleStatus(row)"
                    >{{ row.status === 1 ? '停用' : '启用' }}</el-dropdown-item
                  >
                  <el-dropdown-item
                    v-permission="'sys:user:delete'"
                    :disabled="!canManage(row)"
                    divided
                    @click="handleDelete(row)"
                    >删除</el-dropdown-item
                  >
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </template>
        </el-table-column>
      </el-table>
      </div>
      </div>
        <template #footer>
          <span class="table-footer">共 {{ filteredUsers.length }} 位用户</span>
          <AppPagination
            v-model:page="userPage"
            v-model:page-size="userPageSize"
            :total="filteredUsers.length"
          />
        </template>
      </AppWorkspaceCard>
    </div>

    <el-drawer
      v-model="formVisible"
      :title="isEdit ? '编辑用户' : '新增用户'"
      size="var(--drawer-sm)"
      :close-on-click-modal="false"
      :close-on-press-escape="!submitting"
      :before-close="(done: () => void) => !submitting && done()"
    >
      <div class="drawer-body">
        <el-alert
          v-if="departmentError"
          class="form-alert"
          type="error"
          :closable="false"
          show-icon
          title="部门加载失败，请关闭后重试编辑。"
        />
        <el-form
          ref="formRef"
          :model="formData"
          :rules="rules"
          label-width="100px"
          label-position="top"
          :disabled="departmentLoading"
        >
          <el-form-item label="用户名" prop="username">
            <el-input
              v-model="formData.username"
              :disabled="isEdit"
              maxlength="50"
              placeholder="字母开头，字母/数字/下划线"
            />
          </el-form-item>
          <el-form-item label="外部工号">
            <el-input
              v-model="formData.externalEmployeeNo"
              maxlength="100"
              placeholder="用于匹配外部考勤数据"
            />
          </el-form-item>
          <el-form-item label="姓名" prop="nickName">
            <el-input v-model="formData.nickName" maxlength="50" placeholder="请输入用户姓名" />
          </el-form-item>
          <el-form-item :label="isEdit ? '新密码（可选）' : '密码'" prop="password">
            <el-input
              v-model="formData.password"
              type="password"
              show-password
              maxlength="64"
              :placeholder="isEdit ? '留空则不修改密码' : '8～64 个字符'"
            />
          </el-form-item>
          <el-form-item label="所属机构" prop="orgId">
            <el-select
              v-model="formData.orgId"
              filterable
              placeholder="请选择机构"
              @change="handleFormOrgChange"
            >
              <el-option
                v-for="item in orgOptions"
                :key="item.orgId"
                :label="item.orgName"
                :value="item.orgId"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="所属部门">
            <el-select
              v-model="formData.deptId"
              clearable
              filterable
              :disabled="formData.orgId === undefined"
              placeholder="可不选择部门"
            >
              <el-option
                v-for="item in formDeptOptions"
                :key="item.deptId"
                :label="item.deptName"
                :value="item.deptId"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="角色" prop="roleIds">
            <el-select
              v-model="formData.roleIds"
              multiple
              filterable
              placeholder="请选择一个或多个角色"
            >
              <el-option
                v-for="item in formRoleOptions"
                :key="item.roleId"
                :label="item.roleName"
                :value="item.roleId"
                :disabled="item.status !== 1"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="手机号" prop="phone">
            <el-input v-model="formData.phone" maxlength="11" placeholder="可选" />
          </el-form-item>
          <el-form-item label="状态">
            <el-radio-group v-model="formData.status">
              <el-radio-button :value="1">启用</el-radio-button>
              <el-radio-button :value="0">停用</el-radio-button>
            </el-radio-group>
          </el-form-item>
        </el-form>
      </div>
      <template #footer>
        <el-button :disabled="submitting" @click="formVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="handleSubmit">保存</el-button>
      </template>
    </el-drawer>

    <el-drawer v-model="roleVisible" title="分配角色" size="var(--drawer-sm)" :close-on-click-modal="false">
      <div v-loading="referenceLoading" class="drawer-body">
        <p class="drawer-tip">
          正在为 <strong>{{ roleUser?.nickName }}（{{ roleUser?.username }}）</strong> 分配角色。
        </p>
        <el-select
          v-model="selectedRoleIds"
          multiple
          filterable
          class="full-width"
          placeholder="请选择角色"
        >
          <el-option
            v-for="item in assignRoleOptions"
            :key="item.roleId"
            :label="item.roleName"
            :value="item.roleId"
            :disabled="item.status !== 1"
          />
        </el-select>
      </div>
      <template #footer>
        <el-button :disabled="assigning" @click="roleVisible = false">取消</el-button>
        <el-button type="primary" :loading="assigning" @click="saveRoles">保存</el-button>
      </template>
    </el-drawer>

    <el-drawer
      v-model="passwordVisible"
      title="重置密码"
      size="var(--drawer-sm)"
      :close-on-click-modal="false"
    >
      <div class="drawer-body">
        <p class="drawer-tip">
          为用户
          <strong>{{ passwordUser?.nickName }}（{{ passwordUser?.username }}）</strong> 设置新密码。
        </p>
        <el-form
          ref="passwordRef"
          :model="{ password: newPassword }"
          :rules="passwordRules"
          label-position="top"
        >
          <el-form-item label="新密码" prop="password">
            <el-input
              v-model="newPassword"
              type="password"
              show-password
              maxlength="64"
              placeholder="8～64 个字符"
            />
          </el-form-item>
        </el-form>
      </div>
      <template #footer>
        <el-button :disabled="resetting" @click="passwordVisible = false">取消</el-button>
        <el-button type="primary" :loading="resetting" @click="handleResetPassword">保存</el-button>
      </template>
    </el-drawer>

    <el-drawer v-model="detailVisible" title="用户详情" size="var(--drawer-sm)">
      <div v-if="detailUser" class="drawer-body">
        <el-descriptions :column="1" border>
          <el-descriptions-item label="账号">{{ detailUser.username }}</el-descriptions-item>
          <el-descriptions-item label="外部工号">{{
            detailUser.externalEmployeeNo || '-'
          }}</el-descriptions-item>
          <el-descriptions-item label="姓名">{{ detailUser.nickName }}</el-descriptions-item>
          <el-descriptions-item label="机构">{{ detailUser.orgName }}</el-descriptions-item>
          <el-descriptions-item label="部门">{{ detailUser.deptName || '-' }}</el-descriptions-item>
          <el-descriptions-item label="角色">{{
            detailUser.roleNames?.join('、') || roleNames(detailUser.roleIds) || '-'
          }}</el-descriptions-item>
          <el-descriptions-item label="手机号">{{ detailUser.phone || '-' }}</el-descriptions-item>
          <el-descriptions-item label="状态"
            ><el-tag :type="statusTagType(detailUser.status)" effect="plain">{{
              statusLabel(detailUser.status)
            }}</el-tag></el-descriptions-item
          >
          <el-descriptions-item label="创建时间">{{
            formatSystemDateTime(detailUser.createTime)
          }}</el-descriptions-item>
          <el-descriptions-item label="更新时间">{{
            formatSystemDateTime(detailUser.updateTime)
          }}</el-descriptions-item>
        </el-descriptions>
      </div>
      <template #footer><el-button @click="detailVisible = false">关闭</el-button></template>
    </el-drawer>
  </section>
</template>

<style scoped>
.system-page {
  gap: var(--space-3);
}
/* 单行筛选工具条：控件统一 32px，不换行 */
.filter-bar {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.filter-bar :deep(.el-form-item) {
  margin: 0;
}
.filter-bar .el-input {
  width: 130px;
}
.filter-bar .el-select {
  width: 140px;
}
.table-wrap {
  min-height: 0;
  flex: 1;
  padding: 0 16px;
}
.table-footer {
  color: var(--text-secondary);
  font-size: 12px;
}
.inline-error,
.table-error {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin: 8px 16px 0;
}
.inline-error .el-alert,
.table-error .el-alert {
  flex: 1;
}
.table-panel {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
}
.current-user-tip {
  margin: 8px 16px 0;
}
.drawer-body {
  min-height: 280px;
}
.form-alert {
  margin-bottom: 16px;
}
.drawer-tip {
  margin: 0 0 18px;
  color: var(--text-secondary);
  font-size: 14px;
  line-height: 1.7;
}
.full-width {
  width: 100%;
}
@media (max-width: 700px) {
  .inline-error,
  .table-error {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
