<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { Edit, Plus, Refresh, SwitchButton } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import {
  addDept,
  deleteDept,
  editDept,
  getDeptOptions,
  getDeptTree,
  getOrgTree,
  getUserOptions,
  getUsers,
} from '@/api/system'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import SystemPageHeader from '@/components/system/SystemPageHeader.vue'
import SystemTreePanel from '@/components/system/SystemTreePanel.vue'
import { useAuthStore } from '@/stores/auth'
import type { Dept, DeptOption, DeptSaveData, Org, UserOption, UserVO } from '@/types/system'
import {
  findTree,
  flattenTree,
  formatSystemDateTime,
  statusLabel,
  statusTagType,
  type SystemTreeNode,
} from '@/utils/system'

interface DeptFormData {
  orgId: number | undefined
  parentId: number
  deptName: string
  leaderId: number | null
  sortOrder: number
  status: number
}

const authStore = useAuthStore()
const systemReadOnly = computed(
  () => !authStore.isPlatformAdmin && (authStore.readOnly || authStore.isViewingChildOrg),
)
const orgs = ref<Org[]>([])
const departments = ref<Dept[]>([])
const departmentOptions = ref<DeptOption[]>([])
const users = ref<UserVO[]>([])
const userOptions = ref<UserOption[]>([])
const selectedOrgId = ref<number>()
const selectedDeptId = ref<number>()
const loading = ref(false)
const usersLoading = ref(false)
const referenceLoading = ref(false)
const loadError = ref(false)
const userLoadError = ref(false)
const formVisible = ref(false)
const editingDept = ref<Dept>()
const parentDept = ref<Dept>()
const submitting = ref(false)
const operatingId = ref<number>()
const formRef = ref<FormInstance>()
const formData = reactive<DeptFormData>(createDefaultForm())

const rules: FormRules<DeptFormData> = {
  orgId: [{ required: true, type: 'number', min: 1, message: '请选择机构', trigger: 'change' }],
  deptName: [
    { required: true, message: '请输入部门名称', trigger: 'blur' },
    { max: 100, message: '部门名称不能超过 100 个字符', trigger: 'blur' },
  ],
  sortOrder: [
    { required: true, type: 'number', min: 0, message: '排序不能小于 0', trigger: 'change' },
  ],
}
const orgOptions = computed(() =>
  flattenTree(orgs.value, 'children').map(({ node, depth }) => ({
    orgId: node.orgId,
    orgName: `${'　'.repeat(depth)}${node.orgName}`,
  })),
)
const treeNodes = computed<SystemTreeNode[]>(() =>
  departments.value.map((dept) => ({
    id: dept.deptId,
    label: dept.deptName,
    status: dept.status,
    raw: dept,
    children: mapChildren(dept.children || []),
  })),
)
const selectedDept = computed(() =>
  selectedDeptId.value === undefined
    ? undefined
    : findTree(departments.value, selectedDeptId.value, 'deptId'),
)
const departmentUsers = computed(() =>
  selectedDeptId.value === undefined
    ? []
    : users.value.filter((user) => user.deptId === selectedDeptId.value),
)
const leaderOptions = computed(() =>
  userOptions.value.filter((user) => user.orgId === formData.orgId),
)
const parentOptions = computed(() => {
  const excluded = new Set<number>()
  if (editingDept.value) {
    const collect = (dept: Dept) => {
      excluded.add(dept.deptId)
      ;(dept.children || []).forEach(collect)
    }
    collect(editingDept.value)
  }
  return flattenTree(departments.value, 'children')
    .filter(({ node }) => !excluded.has(node.deptId))
    .map(({ node, depth }) => ({
      deptId: node.deptId,
      deptName: `${'　'.repeat(depth)}${node.deptName}`,
    }))
})
const isEdit = computed(() => Boolean(editingDept.value))

watch(selectedOrgId, (orgId) => {
  selectedDeptId.value = undefined
  if (orgId) void loadDepartments(orgId)
  else departments.value = []
})

onMounted(() => {
  void loadReferences()
  void loadUsers()
})

function createDefaultForm(): DeptFormData {
  return {
    orgId: selectedOrgId.value,
    parentId: 0,
    deptName: '',
    leaderId: null,
    sortOrder: 0,
    status: 1,
  }
}

function mapChildren(children: Dept[]): SystemTreeNode[] {
  return children.map((dept) => ({
    id: dept.deptId,
    label: dept.deptName,
    status: dept.status,
    raw: dept,
    children: mapChildren(dept.children || []),
  }))
}

async function loadReferences() {
  referenceLoading.value = true
  try {
    const [orgData, optionData] = await Promise.all([getOrgTree(), getUserOptions()])
    orgs.value = orgData
    userOptions.value = optionData
    const availableIds = new Set(orgOptions.value.map((item) => item.orgId))
    selectedOrgId.value =
      (authStore.userInfo?.currentOrgId && availableIds.has(authStore.userInfo.currentOrgId)
        ? authStore.userInfo.currentOrgId
        : undefined) || orgOptions.value[0]?.orgId
  } catch {
    loadError.value = true
  } finally {
    referenceLoading.value = false
  }
}

async function loadUsers() {
  usersLoading.value = true
  userLoadError.value = false
  try {
    users.value = await getUsers()
  } catch {
    users.value = []
    userLoadError.value = true
  } finally {
    usersLoading.value = false
  }
}

async function loadDepartments(orgId: number) {
  loading.value = true
  loadError.value = false
  try {
    const [tree, options] = await Promise.all([getDeptTree(orgId), getDeptOptions(orgId)])
    if (selectedOrgId.value === orgId) {
      departments.value = tree
      departmentOptions.value = options
      selectedDeptId.value = tree[0]?.deptId
    }
  } catch {
    if (selectedOrgId.value === orgId) {
      departments.value = []
      departmentOptions.value = []
      selectedDeptId.value = undefined
      loadError.value = true
    }
  } finally {
    if (selectedOrgId.value === orgId) loading.value = false
  }
}

async function refreshAll() {
  if (selectedOrgId.value) {
    await loadDepartments(selectedOrgId.value)
  }
  await loadUsers()
}

function openCreate(parent?: Dept) {
  if (!selectedOrgId.value) return
  editingDept.value = undefined
  parentDept.value = parent
  Object.assign(formData, createDefaultForm(), {
    orgId: selectedOrgId.value,
    parentId: parent?.deptId || 0,
  })
  formVisible.value = true
  void nextTick(() => formRef.value?.clearValidate())
}

function openEdit(dept: Dept) {
  editingDept.value = dept
  parentDept.value = dept.parentId
    ? findTree(departments.value, dept.parentId, 'deptId')
    : undefined
  Object.assign(formData, {
    orgId: dept.orgId,
    parentId: dept.parentId,
    deptName: dept.deptName,
    leaderId: dept.leaderId,
    sortOrder: dept.sortOrder,
    status: dept.status,
  })
  formVisible.value = true
  void nextTick(() => formRef.value?.clearValidate())
}

function handleOrgChange() {
  parentDept.value = undefined
  formData.parentId = 0
  formData.leaderId = null
}

async function handleSubmit() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid || formData.orgId === undefined) return
  const payload: DeptSaveData = {
    orgId: formData.orgId,
    parentId: formData.parentId,
    deptName: formData.deptName.trim(),
    leaderId: formData.leaderId,
    sortOrder: formData.sortOrder,
    status: formData.status,
  }
  if (isEdit.value && editingDept.value) payload.deptId = editingDept.value.deptId
  submitting.value = true
  try {
    if (isEdit.value) await editDept(payload)
    else await addDept(payload)
    ElMessage.success(isEdit.value ? '编辑部门成功' : '新增部门成功')
    formVisible.value = false
    if (payload.orgId === selectedOrgId.value) await loadDepartments(payload.orgId)
    else {
      selectedOrgId.value = payload.orgId
      await Promise.all([loadDepartments(payload.orgId), loadUsers()])
    }
  } catch {
    return
  } finally {
    submitting.value = false
  }
}

async function toggleStatus(dept: Dept) {
  const nextStatus = dept.status === 1 ? 0 : 1
  const action = nextStatus === 1 ? '启用' : '停用'
  try {
    await ElMessageBox.confirm(`确定${action}部门“${dept.deptName}”吗？`, `${action}确认`, {
      type: 'warning',
      confirmButtonText: `确定${action}`,
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  operatingId.value = dept.deptId
  try {
    await editDept({
      deptId: dept.deptId,
      orgId: dept.orgId,
      parentId: dept.parentId,
      deptName: dept.deptName,
      leaderId: dept.leaderId,
      sortOrder: dept.sortOrder,
      status: nextStatus,
    })
    ElMessage.success(`${action}成功`)
    await loadDepartments(dept.orgId)
  } catch {
    return
  } finally {
    operatingId.value = undefined
  }
}

async function handleDelete(dept: Dept) {
  try {
    await ElMessageBox.confirm(
      `确定删除部门“${dept.deptName}”吗？存在下级部门或部门人员时可能无法删除。`,
      '删除确认',
      { type: 'warning', confirmButtonText: '确定删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  operatingId.value = dept.deptId
  try {
    await deleteDept(dept.deptId)
    ElMessage.success('删除成功')
    if (selectedDeptId.value === dept.deptId) selectedDeptId.value = undefined
    await Promise.all([loadDepartments(dept.orgId), loadUsers()])
  } catch {
    return
  } finally {
    operatingId.value = undefined
  }
}
</script>

<template>
  <section class="system-page app-page--fixed">
    <SystemPageHeader title="部门管理">
      <template #default>
        <el-button
          :icon="Refresh"
          :loading="loading || usersLoading"
          circle
          title="刷新"
          @click="refreshAll"
        />
        <el-select
          v-model="selectedOrgId"
          filterable
          clearable
          placeholder="请选择机构"
          class="org-filter"
          :loading="referenceLoading"
        >
          <el-option
            v-for="item in orgOptions"
            :key="item.orgId"
            :label="item.orgName"
            :value="item.orgId"
          />
        </el-select>
        <el-button
          v-if="!systemReadOnly"
          v-permission="'sys:dept:create'"
          type="primary"
          :icon="Plus"
          :disabled="!selectedOrgId"
          @click="openCreate()"
          >新增根部门</el-button
        >
      </template>
    </SystemPageHeader>
    <ReadOnlyAlert v-if="systemReadOnly" />

    <div class="app-page__body">
    <div v-if="loadError" class="page-error">
      <el-alert
        type="error"
        :closable="false"
        show-icon
        :title="
          referenceLoading ? '机构或人员选项加载失败。' : '部门树加载失败，请检查后端服务后重试。'
        "
      />
      <el-button @click="selectedOrgId ? loadDepartments(selectedOrgId) : loadReferences()"
        >重新加载</el-button
      >
    </div>

    <div class="dept-layout">
      <SystemTreePanel
        :nodes="treeNodes"
        :current-id="selectedDeptId"
        :loading="loading"
        title="部门树"
        empty-text="当前机构暂无部门"
        @select="(id) => (selectedDeptId = id)"
      >
        <template #extra>
          <el-button
            v-if="!systemReadOnly"
            v-permission="'sys:dept:create'"
            link
            type="primary"
            :disabled="!selectedOrgId"
            @click="openCreate()"
            >新增</el-button
          >
        </template>
      </SystemTreePanel>

      <div v-loading="usersLoading" class="dept-content">
        <section v-if="selectedDept" class="page-panel detail-panel">
          <div class="panel-heading">
            <div>
              <h2>{{ selectedDept.deptName }}</h2>
              <span class="panel-caption">部门明细</span>
            </div>
            <div class="panel-actions">
              <el-button
                v-if="!systemReadOnly"
                v-permission="'sys:dept:create'"
                type="primary"
                :icon="Plus"
                @click="openCreate(selectedDept)"
                >新增下级</el-button
              >
              <el-button
                v-if="!systemReadOnly"
                v-permission="'sys:dept:edit'"
                :icon="Edit"
                @click="openEdit(selectedDept)"
                >编辑</el-button
              >
              <el-button
                v-if="!systemReadOnly"
                v-permission="'sys:dept:edit'"
                :icon="SwitchButton"
                :type="selectedDept.status === 1 ? 'warning' : 'success'"
                :loading="operatingId === selectedDept.deptId"
                @click="toggleStatus(selectedDept)"
                >{{ selectedDept.status === 1 ? '停用' : '启用' }}</el-button
              >
              <el-button
                v-if="!systemReadOnly"
                v-permission="'sys:dept:delete'"
                type="danger"
                plain
                :loading="operatingId === selectedDept.deptId"
                @click="handleDelete(selectedDept)"
                >删除</el-button
              >
            </div>
          </div>
          <el-descriptions :column="3" border>
            <el-descriptions-item label="部门名称">{{
              selectedDept.deptName
            }}</el-descriptions-item>
            <el-descriptions-item label="负责人">{{
              selectedDept.leaderName || '-'
            }}</el-descriptions-item>
            <el-descriptions-item label="人员数量">{{
              selectedDept.userCount
            }}</el-descriptions-item>
            <el-descriptions-item label="排序">{{ selectedDept.sortOrder }}</el-descriptions-item>
            <el-descriptions-item label="状态"
              ><el-tag :type="statusTagType(selectedDept.status)" effect="plain">{{
                statusLabel(selectedDept.status)
              }}</el-tag></el-descriptions-item
            >
            <el-descriptions-item label="更新时间">{{
              formatSystemDateTime(selectedDept.updateTime)
            }}</el-descriptions-item>
          </el-descriptions>
        </section>
        <el-empty v-else-if="!loading" description="请选择部门查看人员" :image-size="90" />

        <AppWorkspaceCard :padded="false">
          <template #toolbar>
            <div class="toolbar-title">
              <h2>部门人员</h2>
              <span class="panel-caption">共 {{ departmentUsers.length }} 人</span>
            </div>
            <el-button
              class="toolbar-refresh"
              :icon="Refresh"
              :loading="usersLoading"
              @click="loadUsers"
              >刷新人员</el-button
            >
          </template>
          <div v-if="userLoadError" class="table-error">
            <el-alert
              type="error"
              :closable="false"
              show-icon
              title="用户列表加载失败，无法显示部门人员。"
            />
            <el-button size="small" @click="loadUsers">重新加载</el-button>
          </div>
          <el-table
            :data="departmentUsers"
            row-key="userId"
            height="100%"
            empty-text="当前部门暂无人员"
          >
            <el-table-column prop="nickName" label="姓名" min-width="120" show-overflow-tooltip />
            <el-table-column prop="username" label="账号" min-width="130" show-overflow-tooltip />
            <el-table-column prop="phone" label="手机号" width="135"
              ><template #default="{ row }">{{ row.phone || '-' }}</template></el-table-column
            >
            <el-table-column label="角色" min-width="150" show-overflow-tooltip
              ><template #default="{ row }">{{
                row.roleNames?.join('、') || '-'
              }}</template></el-table-column
            >
            <el-table-column label="状态" width="95"
              ><template #default="{ row }"
                ><el-tag :type="statusTagType(row.status)" effect="light">{{
                  statusLabel(row.status)
                }}</el-tag></template
              ></el-table-column
            >
          </el-table>
        </AppWorkspaceCard>
      </div>
    </div>
    </div>

    <el-drawer
      v-model="formVisible"
      :title="isEdit ? '编辑部门' : parentDept ? '新增下级部门' : '新增根部门'"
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
            filterable
            placeholder="请选择机构"
            @change="handleOrgChange"
          >
            <el-option
              v-for="item in orgOptions"
              :key="item.orgId"
              :label="item.orgName"
              :value="item.orgId"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="上级部门">
          <el-select
            v-model="formData.parentId"
            :disabled="isEdit"
            clearable
            filterable
            placeholder="根部门无上级"
          >
            <el-option
              v-for="item in parentOptions"
              :key="item.deptId"
              :label="item.deptName"
              :value="item.deptId"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="部门名称" prop="deptName">
          <el-input v-model="formData.deptName" maxlength="100" placeholder="请输入部门名称" />
        </el-form-item>
        <el-form-item label="负责人">
          <el-select
            v-model="formData.leaderId"
            clearable
            filterable
            :disabled="!formData.orgId"
            placeholder="请选择同机构用户"
          >
            <el-option
              v-for="item in leaderOptions"
              :key="item.userId"
              :label="item.nickName"
              :value="item.userId"
              :disabled="
                item.deptId !== null &&
                item.deptId !== formData.parentId &&
                item.deptId !== editingDept?.deptId
              "
            />
          </el-select>
        </el-form-item>
        <el-form-item label="排序" prop="sortOrder">
          <el-input-number
            v-model="formData.sortOrder"
            :min="0"
            :precision="0"
            controls-position="right"
          />
        </el-form-item>
        <el-form-item label="状态">
          <el-radio-group v-model="formData.status">
            <el-radio-button :value="1">启用</el-radio-button>
            <el-radio-button :value="0">停用</el-radio-button>
          </el-radio-group>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="submitting" @click="formVisible = false">取消</el-button>
        <el-button
          v-permission="isEdit ? 'sys:dept:edit' : 'sys:dept:create'"
          type="primary"
          :loading="submitting"
          @click="handleSubmit"
          >保存</el-button
        >
      </template>
    </el-drawer>
  </section>
</template>

<style scoped>
.system-page {
  gap: var(--space-3);
}
.page-panel {
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow);
}
.org-filter {
  width: 220px;
}
.dept-layout {
  display: grid;
  flex: 1;
  grid-template-columns: 280px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  min-height: 0;
  gap: var(--space-3);
}
.dept-content {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  gap: var(--space-3);
}
.detail-panel {
  flex: 0 0 auto;
  padding: 16px 18px;
}
.panel-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 14px;
  margin-bottom: 16px;
}
.panel-heading > div:first-child {
  display: flex;
  align-items: baseline;
  gap: 10px;
}
h2 {
  margin: 0;
  font-size: 17px;
}
.toolbar-title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.toolbar-title h2 {
  margin: 0;
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
}

.toolbar-refresh {
  margin-left: auto;
}

.panel-caption {
  color: var(--text-secondary);
  font-size: 12px;
}
.panel-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.page-error,
.table-error {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}
.page-error .el-alert,
.table-error .el-alert {
  flex: 1;
}
.drawer-form {
  padding: 4px 2px;
}
@media (max-width: 1000px) {
  .dept-layout {
    grid-template-columns: 240px minmax(0, 1fr);
  }
}
@media (max-width: 760px) {
  .dept-layout {
    grid-template-columns: 1fr;
    grid-template-rows: auto;
  }
  .org-filter-panel {
    align-items: stretch;
    flex-direction: column;
  }
  .org-filter {
    width: 100%;
  }
  .tree-panel {
    min-height: 260px;
  }
  .panel-heading {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
