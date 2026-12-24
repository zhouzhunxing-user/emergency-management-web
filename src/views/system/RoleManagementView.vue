<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ArrowDown, Edit, Plus, Refresh, Search, SwitchButton, User } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import AppPagination from '@/components/common/AppPagination.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import {
  addRole,
  assignRoleMenus,
  deleteRole,
  editRole,
  getMenuTree,
  getOrgTree,
  getRoleMenuIds,
  getRoles,
} from '@/api/system'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import PermissionTree from '@/components/system/PermissionTree.vue'
import SystemPageHeader from '@/components/system/SystemPageHeader.vue'
import { useAuthStore } from '@/stores/auth'
import type { MenuNode, Org, Role, RoleSaveData } from '@/types/system'
import { flattenTree, formatSystemDateTime } from '@/utils/system'

interface RoleFormData {
  orgId: number | undefined
  roleCode: string
  roleName: string
  dataScope: number
  status: number
  remark: string
}

const authStore = useAuthStore()
const systemReadOnly = computed(() => authStore.isSystemReadOnly)
const router = useRouter()
const roles = ref<Role[]>([])
const orgs = ref<Org[]>([])
const menus = ref<MenuNode[]>([])
const loading = ref(false)
const permissionLoading = ref(false)
const loadError = ref(false)
const formVisible = ref(false)
const permissionVisible = ref(false)
const editingRole = ref<Role>()
const permissionRole = ref<Role>()
const checkedMenuIds = ref<number[]>([])
const submitting = ref(false)
const savingPermissions = ref(false)
const operatingId = ref<number>()
const formRef = ref<FormInstance>()
const formData = reactive<RoleFormData>(createDefaultForm())
function resetQuery() {
  Object.assign(query, { orgId: undefined, roleCode: '', roleName: '', status: undefined })
  void loadRoles()
}

const query = reactive({
  orgId: undefined as number | undefined,
  roleCode: '',
  roleName: '',
  status: undefined as number | undefined,
})

const rules: FormRules<RoleFormData> = {
  orgId: [{ required: true, type: 'number', min: 1, message: '请选择所属机构', trigger: 'change' }],
  roleCode: [
    {
      pattern: /^$|^[a-zA-Z][a-zA-Z0-9_]*$/,
      message: '角色编码需以字母开头，仅包含字母、数字或下划线',
      trigger: 'blur',
    },
    { max: 50, message: '角色编码不能超过 50 个字符', trigger: 'blur' },
  ],
  roleName: [
    { required: true, message: '请输入角色名称', trigger: 'blur' },
    { max: 50, message: '角色名称不能超过 50 个字符', trigger: 'blur' },
  ],
  dataScope: [
    {
      required: true,
      type: 'number',
      min: 1,
      max: 4,
      message: '请选择数据范围',
      trigger: 'change',
    },
  ],
  remark: [{ max: 500, message: '备注不能超过 500 个字符', trigger: 'blur' }],
}
const dataScopeOptions = [
  { value: 1, label: '全部机构' },
  { value: 2, label: '当前机构' },
  { value: 3, label: '当前机构及下级' },
  { value: 4, label: '仅本人及被指派事项' },
]
const orgOptions = computed(() =>
  flattenTree(orgs.value, 'children').map(({ node, depth }) => ({
    orgId: node.orgId,
    orgName: `${'　'.repeat(depth)}${node.orgName}`,
  })),
)
const filteredRoles = computed(() => {
  const code = query.roleCode.trim().toLowerCase()
  const name = query.roleName.trim().toLowerCase()
  return roles.value.filter((role) => {
    if (query.orgId !== undefined && role.orgId !== query.orgId) return false
    if (code && !role.roleCode.toLowerCase().includes(code)) return false
    if (name && !role.roleName.toLowerCase().includes(name)) return false
    if (query.status !== undefined && role.status !== query.status) return false
    return true
  })
})
const rolePage = ref(1)
const rolePageSize = ref(20)
const pagedRoles = computed(() =>
  filteredRoles.value.slice(
    (rolePage.value - 1) * rolePageSize.value,
    rolePage.value * rolePageSize.value,
  ),
)
watch(filteredRoles, () => {
  rolePage.value = 1
})
const isEdit = computed(() => Boolean(editingRole.value))

onMounted(() => {
  void loadRoles()
  void loadOrgs()
})

function createDefaultForm(): RoleFormData {
  return {
    orgId: authStore.userInfo?.currentOrgId,
    roleCode: '',
    roleName: '',
    dataScope: 2,
    status: 1,
    remark: '',
  }
}

async function loadOrgs() {
  try {
    orgs.value = await getOrgTree()
  } catch {
    orgs.value = []
  }
}

async function loadRoles() {
  loading.value = true
  loadError.value = false
  try {
    roles.value = await getRoles()
  } catch {
    roles.value = []
    loadError.value = true
  } finally {
    loading.value = false
  }
}

function openCreate() {
  editingRole.value = undefined
  Object.assign(formData, createDefaultForm())
  formVisible.value = true
  void nextTick(() => formRef.value?.clearValidate())
}

function openEdit(role: Role) {
  editingRole.value = role
  Object.assign(formData, {
    orgId: role.orgId,
    roleCode: role.roleCode,
    roleName: role.roleName,
    dataScope: role.dataScope,
    status: role.status,
    remark: role.remark || '',
  })
  formVisible.value = true
  void nextTick(() => formRef.value?.clearValidate())
}

async function handleSubmit() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid || formData.orgId === undefined) return
  const payload: RoleSaveData = {
    orgId: formData.orgId,
    roleCode: formData.roleCode.trim(),
    roleName: formData.roleName.trim(),
    dataScope: formData.dataScope,
    status: formData.status,
    remark: formData.remark.trim() || null,
  }
  if (isEdit.value && editingRole.value) payload.roleId = editingRole.value.roleId
  submitting.value = true
  try {
    if (isEdit.value) await editRole(payload)
    else await addRole(payload)
    ElMessage.success(isEdit.value ? '编辑角色成功' : '新增角色成功')
    formVisible.value = false
    await loadRoles()
  } catch {
    return
  } finally {
    submitting.value = false
  }
}

async function openPermissions(role: Role) {
  permissionRole.value = role
  checkedMenuIds.value = []
  menus.value = []
  permissionVisible.value = true
  permissionLoading.value = true
  try {
    const [menuTree, ids] = await Promise.all([getMenuTree(), getRoleMenuIds(role.roleId)])
    menus.value = menuTree
    checkedMenuIds.value = ids
  } catch {
    return
  } finally {
    permissionLoading.value = false
  }
}

async function savePermissions() {
  if (!permissionRole.value) return
  savingPermissions.value = true
  try {
    await assignRoleMenus(permissionRole.value.roleId, checkedMenuIds.value)
    ElMessage.success('权限分配成功')
    permissionVisible.value = false
    await loadRoles()
  } catch {
    return
  } finally {
    savingPermissions.value = false
  }
}

async function toggleStatus(role: Role) {
  const nextStatus = role.status === 1 ? 0 : 1
  const action = nextStatus === 1 ? '启用' : '停用'
  try {
    await ElMessageBox.confirm(`确定${action}角色“${role.roleName}”吗？`, `${action}确认`, {
      type: 'warning',
      confirmButtonText: `确定${action}`,
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  operatingId.value = role.roleId
  try {
    await editRole({
      roleId: role.roleId,
      orgId: role.orgId,
      roleCode: role.roleCode,
      roleName: role.roleName,
      dataScope: role.dataScope,
      status: nextStatus,
      remark: role.remark,
    })
    ElMessage.success(`${action}成功`)
    await loadRoles()
  } catch {
    return
  } finally {
    operatingId.value = undefined
  }
}

async function handleDelete(role: Role) {
  try {
    await ElMessageBox.confirm(
      `确定删除角色“${role.roleName}”吗？${role.userCount ? '该角色仍有用户，删除前请先解除关联。' : ''}`,
      '删除确认',
      { type: 'warning', confirmButtonText: '确定删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  operatingId.value = role.roleId
  try {
    await deleteRole(role.roleId)
    ElMessage.success('删除成功')
    await loadRoles()
  } catch {
    return
  } finally {
    operatingId.value = undefined
  }
}

function viewUsers(role: Role) {
  void router.push(`/system/users?roleId=${role.roleId}`)
}
</script>

<template>
  <section class="system-page app-page--fixed">
    <SystemPageHeader title="角色管理">
      <template #default>
        <el-button :icon="Refresh" :loading="loading" circle title="刷新" @click="loadRoles" />
        <el-button
          v-if="!systemReadOnly"
          v-permission="'sys:role:create'"
          type="primary"
          :icon="Plus"
          @click="openCreate"
          >新增角色</el-button
        >
      </template>
    </SystemPageHeader>
    <ReadOnlyAlert v-if="systemReadOnly" />

    <div class="app-page__body">
      <AppWorkspaceCard :padded="false">
        <template #toolbar>
          <el-form :model="query" class="filter-bar" @submit.prevent="loadRoles">
            <el-select v-model="query.orgId" clearable filterable placeholder="全部机构">
              <el-option
                v-for="item in orgOptions"
                :key="item.orgId"
                :label="item.orgName"
                :value="item.orgId"
              />
            </el-select>
            <el-input v-model="query.roleCode" clearable placeholder="角色编码" />
            <el-input v-model="query.roleName" clearable placeholder="角色名称" />
            <el-select v-model="query.status" clearable placeholder="全部状态">
              <el-option label="启用" :value="1" />
              <el-option label="停用" :value="0" />
            </el-select>
            <el-button type="primary" :icon="Search" @click="loadRoles">查询</el-button>
            <el-button @click="resetQuery">重置</el-button>
          </el-form>
        </template>

      <div class="table-panel">
      <div v-if="loadError" class="table-error">
        <el-alert
          type="error"
          :closable="false"
          show-icon
          title="角色列表加载失败，请检查后端服务后重试。"
        />
        <el-button size="small" @click="loadRoles">重新加载</el-button>
      </div>
      <div class="table-wrap">
      <el-table
        v-loading="loading"
        :data="pagedRoles"
        row-key="roleId"
        height="100%"
        empty-text="暂无符合条件的角色"
      >
        <el-table-column prop="orgName" label="所属机构" min-width="150" show-overflow-tooltip />
        <el-table-column label="角色" min-width="190">
          <template #default="{ row }"
            ><div class="role-name">
              <strong>{{ row.roleName }}</strong><span>{{ row.roleCode }}</span>
            </div></template
          >
        </el-table-column>
        <el-table-column label="数据范围" min-width="180"
          ><template #default="{ row }">{{
            dataScopeOptions.find((item) => item.value === row.dataScope)?.label || '-'
          }}</template></el-table-column
        >
        <el-table-column prop="userCount" label="用户数" width="90" />
        <el-table-column prop="menuCount" label="权限数" width="90" />
        <el-table-column label="状态" width="95"
          ><template #default="{ row }"
            ><AppStatusTag :status="row.status === 1 ? '启用' : '停用'" /></template
          ></el-table-column
        >
        <el-table-column label="创建时间" width="175"
          ><template #default="{ row }">{{
            formatSystemDateTime(row.createTime)
          }}</template></el-table-column
        >
        <el-table-column label="操作" width="210" fixed="right">
          <template #default="{ row }">
            <template v-if="!systemReadOnly">
              <el-button
                v-permission="'sys:role:assign-menu'"
                link
                type="primary"
                @click="openPermissions(row)"
                >分配权限</el-button
              >
              <el-button
                v-permission="'sys:role:edit'"
                link
                type="primary"
                :icon="Edit"
                @click="openEdit(row)"
                >编辑</el-button
              >
              <el-dropdown trigger="click">
                <el-button link type="primary"
                  >更多<el-icon><ArrowDown /></el-icon></el-button
                >
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item :icon="User" @click="viewUsers(row)">查看用户</el-dropdown-item>
                    <el-dropdown-item
                      v-permission="'sys:role:edit'"
                      :icon="SwitchButton"
                      :disabled="operatingId === row.roleId"
                      @click="toggleStatus(row)"
                      >{{ row.status === 1 ? '停用角色' : '启用角色' }}</el-dropdown-item
                    >
                    <el-dropdown-item
                      v-permission="'sys:role:delete'"
                      divided
                      :disabled="operatingId === row.roleId"
                      @click="handleDelete(row)"
                      >删除</el-dropdown-item
                    >
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </template>
            <el-button v-else link type="primary" :icon="User" @click="viewUsers(row)"
              >查看用户</el-button
            >
          </template>
        </el-table-column>
      </el-table>
      </div>
      </div>
        <template #footer>
          <span class="table-footer">共 {{ filteredRoles.length }} 个角色</span>
          <AppPagination
            v-model:page="rolePage"
            v-model:page-size="rolePageSize"
            :total="filteredRoles.length"
          />
        </template>
      </AppWorkspaceCard>
    </div>

    <el-drawer
      v-model="formVisible"
      :title="isEdit ? '编辑角色' : '新增角色'"
      size="var(--drawer-sm)"
      :close-on-click-modal="false"
      :close-on-press-escape="!submitting"
      :before-close="(done: () => void) => !submitting && done()"
    >
      <el-form
        ref="formRef"
        :model="formData"
        :rules="rules"
        label-width="100px"
        label-position="top"
        class="drawer-form"
      >
        <el-form-item label="所属机构" prop="orgId">
          <el-select
            v-model="formData.orgId"
            :disabled="isEdit"
            filterable
            placeholder="请选择所属机构"
          >
            <el-option
              v-for="item in orgOptions"
              :key="item.orgId"
              :label="item.orgName"
              :value="item.orgId"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="角色编码（选填）" prop="roleCode"
          ><el-input
            v-model="formData.roleCode"
            :disabled="isEdit"
            maxlength="50"
            placeholder="留空自动生成"
        /></el-form-item>
        <el-form-item label="角色名称" prop="roleName"
          ><el-input v-model="formData.roleName" maxlength="50" placeholder="请输入角色名称"
        /></el-form-item>
        <el-form-item label="数据范围" prop="dataScope">
          <el-select v-model="formData.dataScope" placeholder="请选择数据范围">
            <el-option
              v-for="item in dataScopeOptions"
              :key="item.value"
              :label="item.label"
              :value="item.value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="状态"
          ><el-radio-group v-model="formData.status"
            ><el-radio-button :value="1">启用</el-radio-button
            ><el-radio-button :value="0">停用</el-radio-button></el-radio-group
          ></el-form-item
        >
        <el-form-item label="备注" prop="remark"
          ><el-input
            v-model="formData.remark"
            type="textarea"
            :rows="4"
            maxlength="500"
            show-word-limit
            placeholder="可选"
        /></el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="submitting" @click="formVisible = false">取消</el-button>
        <el-button
          v-permission="isEdit ? 'sys:role:edit' : 'sys:role:create'"
          type="primary"
          :loading="submitting"
          @click="handleSubmit"
          >保存</el-button
        >
      </template>
    </el-drawer>

    <el-drawer
      v-model="permissionVisible"
      :title="`分配权限 - ${permissionRole?.roleName || ''}`"
      size="var(--drawer-lg)"
      :close-on-click-modal="false"
      :close-on-press-escape="!savingPermissions"
      :before-close="(done: () => void) => !savingPermissions && done()"
    >
      <div class="permission-body">
        <el-alert
          v-if="permissionRole"
          type="info"
          :closable="false"
          show-icon
          :title="`角色编码：${permissionRole.roleCode}。停用菜单仅可授权，不会自动启用。`"
          class="permission-role-tip"
        />
        <PermissionTree
          :menus="menus"
          :checkable-ids="checkedMenuIds"
          :loading="permissionLoading"
          @update="(ids) => (checkedMenuIds = ids)"
        />
      </div>
      <template #footer>
        <el-button :disabled="savingPermissions" @click="permissionVisible = false">取消</el-button>
        <el-button
          v-permission="'sys:role:assign-menu'"
          type="primary"
          :loading="savingPermissions"
          :disabled="permissionLoading"
          @click="savePermissions"
          >保存权限</el-button
        >
      </template>
    </el-drawer>
  </section>
</template>

<style scoped>
.system-page {
  gap: var(--space-3);
}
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
  width: 140px;
}
.filter-bar .el-select {
  width: 150px;
}
.table-wrap {
  min-height: 0;
  flex: 1;
  padding: 0 16px;
}
.table-panel {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
}
.table-error {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin: 8px 16px 0;
}
.role-name {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.role-name strong {
  font-size: 14px;
}
.role-name span {
  color: var(--text-secondary);
  font-size: 12px;
}
.table-footer {
  color: var(--text-secondary);
  font-size: 12px;
}
.drawer-form {
  padding: 4px 2px;
}
.permission-body {
  min-height: 420px;
}
.permission-role-tip {
  margin-bottom: 16px;
}
</style>
