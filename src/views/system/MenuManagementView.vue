<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { ArrowDown, Edit, Plus, RefreshLeft } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import {
  addMenu,
  deleteMenu,
  editMenu,
  getMenu,
  getMenuOptions,
  getMenuTree,
  resetMenuOverride,
} from '@/api/system'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import AppTableToolbar from '@/components/common/AppTableToolbar.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import SystemPageHeader from '@/components/system/SystemPageHeader.vue'
import SystemTreePanel from '@/components/system/SystemTreePanel.vue'
import { useAuthStore } from '@/stores/auth'
import type { MenuNode, MenuOptions, MenuSaveData } from '@/types/system'
import {
  findTree,
  flattenTree,
  statusLabel,
  type SystemTreeNode,
} from '@/utils/system'

interface MenuFormData {
  parentId: number
  menuName: string
  menuType: 'D' | 'M' | 'F'
  route: string
  component: string
  perms: string
  icon: string
  visible: number
  sortOrder: number
  status: number
  isCache: boolean
}

const menus = ref<MenuNode[]>([])
const authStore = useAuthStore()
const CORE_MENU_IDS = new Set([1, 60, 63, 64])
const isTenantReadOnly = computed(() => Boolean(authStore.isTenantReadOnly))
const isPlatformMode = computed(() => Boolean(authStore.isPlatformAdmin) && !isTenantReadOnly.value)
const isOrgAdminMode = computed(() => !authStore.isPlatformAdmin && !isTenantReadOnly.value)
const isCoreMenu = computed(
  () => Boolean(editingMenu.value && CORE_MENU_IDS.has(editingMenu.value.menuId)),
)
const isCoreStatusLocked = computed(() => isOrgAdminMode.value && isCoreMenu.value)
const canDeleteMenu = computed(
  () => typeof authStore.hasPermission === 'function' && authStore.hasPermission('sys:menu:delete'),
)
const menuOptions = ref<MenuOptions>({ components: [], icons: [] })
const selectedId = ref<number>()
const loading = ref(false)
const formLoading = ref(false)
const loadError = ref(false)
const optionsError = ref(false)
const formVisible = ref(false)
const editingMenu = ref<MenuNode>()
const parentMenu = ref<MenuNode>()
const submitting = ref(false)
const operatingId = ref<number>()
const formRef = ref<FormInstance>()
const treePanelRef = ref<SystemTreePanelExpose>()
const allExpanded = ref(false)
const formData = reactive<MenuFormData>(createDefaultForm())

interface SystemTreePanelExpose {
  expandAll: () => void
  collapseAll: () => void
  toggleExpandAll: () => boolean
  expandTopLevel: () => void
  isAllExpanded: () => boolean
}

const rules: FormRules<MenuFormData> = {
  menuName: [
    { required: true, message: '请输入菜单名称', trigger: 'blur' },
    { max: 50, message: '菜单名称不能超过 50 个字符', trigger: 'blur' },
  ],
  route: [
    {
      validator: (_rule, value: string, callback) => {
        if (formData.menuType === 'M' && !value.trim()) callback(new Error('页面菜单必须填写路由'))
        else if (value && !value.startsWith('/')) callback(new Error('路由需以 / 开头'))
        else callback()
      },
      trigger: 'blur',
    },
  ],
  component: [
    {
      validator: (_rule, value: string, callback) => {
        if (formData.menuType === 'M' && !value) callback(new Error('页面菜单必须选择组件'))
        else callback()
      },
      trigger: 'change',
    },
  ],
  perms: [
    {
      validator: (_rule, value: string, callback) => {
        if ((formData.menuType === 'M' || formData.menuType === 'F') && !value.trim()) {
          callback(new Error('页面或按钮菜单必须填写权限标识'))
        } else {
          callback()
        }
      },
      trigger: 'blur',
    },
  ],
  sortOrder: [
    { required: true, type: 'number', min: 0, message: '排序不能小于 0', trigger: 'change' },
  ],
}
const treeNodes = computed<SystemTreeNode[]>(() =>
  menus.value
    .map((menu) => mapTreeNode(menu))
    .filter((node): node is SystemTreeNode => Boolean(node)),
)
const selectedMenu = computed(() =>
  selectedId.value === undefined ? undefined : findTree(menus.value, selectedId.value, 'menuId'),
)
const displayedMenus = computed(() => {
  if (!selectedMenu.value) return menus.value
  return selectedMenu.value.children || []
})
const panelTitle = computed(() => {
  if (!selectedMenu.value) return '全部菜单'
  return selectedMenu.value.menuType === 'M'
    ? `${selectedMenu.value.menuName} - 按钮权限`
    : `${selectedMenu.value.menuName} - 下级菜单`
})
const canCreateChild = computed(() => selectedMenu.value?.menuType === 'M')
const parentOptions = computed(() =>
  flattenTree(menus.value, 'children')
    .filter(({ node }) => node.menuType !== 'F')
    .map(({ node, depth }) => ({
      menuId: node.menuId,
      menuName: `${'　'.repeat(depth)}${node.menuName}`,
    })),
)
const isEdit = computed(() => Boolean(editingMenu.value))
const typeOptions = [
  { value: 'D', label: '目录' },
  { value: 'M', label: '页面' },
  { value: 'F', label: '按钮' },
] as const
const typeLabel = (type: MenuNode['menuType']) =>
  typeOptions.find((item) => item.value === type)?.label || type
const typeTagType = (type: MenuNode['menuType']): 'primary' | 'success' | 'info' => {
  if (type === 'D') return 'primary'
  if (type === 'M') return 'success'
  return 'info'
}

onMounted(() => {
  void loadMenus()
  void loadMenuOptions()
})

watch(
  () => authStore.scopeVersion,
  () => void loadMenus(),
)

function isCoreLocked(menu: MenuNode): boolean {
  return isOrgAdminMode.value && CORE_MENU_IDS.has(menu.menuId) && menu.status === 1
}

function createDefaultForm(): MenuFormData {
  return {
    parentId: 0,
    menuName: '',
    menuType: 'D',
    route: '',
    component: '',
    perms: '',
    icon: '',
    visible: 1,
    sortOrder: 0,
    status: 1,
    isCache: false,
  }
}

function mapTreeNode(menu: MenuNode): SystemTreeNode | null {
  if (menu.menuType === 'F') return null
  const childMenus = (menu.children || []).filter((child) => child.menuType !== 'F')
  if (menu.menuType === 'D') {
    return {
      id: menu.menuId,
      label: menu.menuName,
      status: menu.status,
      nodeType: 'D',
      badge: (menu.children || []).filter((child) => child.menuType === 'M').length,
      raw: menu,
      children: childMenus
        .map((child) => mapTreeNode(child))
        .filter((node): node is SystemTreeNode => Boolean(node)),
    }
  }
  return {
    id: menu.menuId,
    label: menu.menuName,
    status: menu.status,
    nodeType: 'M',
    badge: (menu.children || []).filter((child) => child.menuType === 'F').length,
    raw: menu,
    children: [],
  }
}

async function loadMenus() {
  loading.value = true
  loadError.value = false
  try {
    menus.value = await getMenuTree()
    if (selectedId.value !== undefined && !selectedMenu.value) selectedId.value = undefined
    await nextTick()
    treePanelRef.value?.expandTopLevel()
    allExpanded.value = Boolean(treePanelRef.value?.isAllExpanded())
  } catch {
    menus.value = []
    selectedId.value = undefined
    loadError.value = true
  } finally {
    loading.value = false
  }
}

async function loadMenuOptions() {
  optionsError.value = false
  try {
    menuOptions.value = await getMenuOptions()
  } catch {
    optionsError.value = true
  }
}

function openCreate(type: MenuNode['menuType'], parent?: MenuNode) {
  editingMenu.value = undefined
  parentMenu.value = parent
  Object.assign(formData, createDefaultForm(), { menuType: type, parentId: parent?.menuId || 0 })
  formVisible.value = true
  void nextTick(() => formRef.value?.clearValidate())
}

function handlePrimaryCreate() {
  if (selectedMenu.value?.menuType === 'M') {
    openCreate('F', selectedMenu.value)
    return
  }
  openCreate('M', selectedMenu.value?.menuType === 'D' ? selectedMenu.value : undefined)
}

function toggleExpandAll() {
  if (!treePanelRef.value) return
  allExpanded.value = treePanelRef.value.toggleExpandAll()
}

async function openEdit(menu: MenuNode) {
  editingMenu.value = menu
  parentMenu.value = menu.parentId ? findTree(menus.value, menu.parentId, 'menuId') : undefined
  Object.assign(formData, toFormData(menu))
  formVisible.value = true
  formLoading.value = true
  try {
    const detail = await getMenu(menu.menuId)
    if (editingMenu.value?.menuId === menu.menuId && formVisible.value) {
      Object.assign(formData, toFormData(detail))
    }
  } catch {
    return
  } finally {
    formLoading.value = false
  }
}

function toFormData(menu: MenuNode): MenuFormData {
  return {
    parentId: menu.parentId,
    menuName: menu.menuName,
    menuType: menu.menuType,
    route: menu.route || '',
    component: menu.component || '',
    perms: menu.perms || '',
    icon: menu.icon || '',
    visible: menu.visible,
    sortOrder: menu.sortOrder,
    status: menu.status,
    isCache: Boolean(menu.isCache),
  }
}

function handleTypeChange(type: MenuNode['menuType']) {
  if (type === 'D' || type === 'F') {
    formData.route = ''
    formData.component = ''
  }
  if (type === 'D') {
    formData.perms = ''
    formData.icon = ''
  }
  if (type !== 'M') formData.isCache = false
  void nextTick(() => formRef.value?.clearValidate(['route', 'component', 'perms']))
}

async function refreshSessionMenus() {
  // 菜单增删改后立即刷新当前会话菜单与动态路由，让侧栏、面包屑、页头与页面直达无需整页刷新即可同步
  try {
    await authStore.fetchUserInfo()
    const { refreshDynamicRoutes } = await import('@/router')
    refreshDynamicRoutes()
  } catch {
    /* 会话刷新失败不阻断保存提示 */
  }
}

async function handleSubmit() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return
  const payload: MenuSaveData = {
    parentId: formData.parentId,
    menuName: formData.menuName.trim(),
    menuType: formData.menuType,
    route:
      formData.menuType === 'F' || formData.menuType === 'D' ? null : formData.route.trim() || null,
    component: formData.menuType === 'M' ? formData.component || null : null,
    perms: formData.perms.trim() || null,
    icon: formData.icon || null,
    visible: formData.visible,
    sortOrder: formData.sortOrder,
    status: formData.status,
    isCache: formData.menuType === 'M' && formData.isCache ? 1 : 0,
  }
  if (isEdit.value && editingMenu.value) payload.menuId = editingMenu.value.menuId
  submitting.value = true
  try {
    if (isEdit.value) await editMenu(payload)
    else await addMenu(payload)
    ElMessage.success(isEdit.value ? '编辑菜单成功' : '新增菜单成功')
    formVisible.value = false
    await loadMenus()
    await refreshSessionMenus()
  } catch {
    return
  } finally {
    submitting.value = false
  }
}

async function toggleStatus(menu: MenuNode) {
  const nextStatus = menu.status === 1 ? 0 : 1
  const action = nextStatus === 1 ? '启用' : '停用'
  try {
    await ElMessageBox.confirm(
      `确定${action}菜单“${menu.menuName}”吗？启用仅影响当前菜单，不会级联启用下级菜单。`,
      `${action}确认`,
      { type: 'warning', confirmButtonText: `确定${action}`, cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  operatingId.value = menu.menuId
  try {
    await editMenu({
      menuId: menu.menuId,
      parentId: menu.parentId,
      menuName: menu.menuName,
      menuType: menu.menuType,
      route: menu.route,
      component: menu.component,
      perms: menu.perms,
      icon: menu.icon,
      visible: menu.visible,
      sortOrder: menu.sortOrder,
      status: nextStatus,
      isCache: menu.isCache,
    })
    ElMessage.success(`${action}成功`)
    await loadMenus()
    await refreshSessionMenus()
  } catch {
    return
  } finally {
    operatingId.value = undefined
  }
}

async function handleResetOverride(menu: MenuNode) {
  try {
    await ElMessageBox.confirm(
      `确定将菜单“${menu.menuName}”恢复为本机构默认配置吗？`,
      '恢复默认确认',
      { type: 'warning', confirmButtonText: '确定恢复', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  operatingId.value = menu.menuId
  try {
    await resetMenuOverride(menu.menuId)
    ElMessage.success('已恢复默认配置')
    await loadMenus()
    await refreshSessionMenus()
  } catch {
    return
  } finally {
    operatingId.value = undefined
  }
}

async function handleDelete(menu: MenuNode) {
  try {
    await ElMessageBox.confirm(
      `确定删除菜单“${menu.menuName}”吗？存在下级菜单时可能无法删除。`,
      '删除确认',
      { type: 'warning', confirmButtonText: '确定删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  operatingId.value = menu.menuId
  try {
    await deleteMenu(menu.menuId)
    ElMessage.success('删除成功')
    if (selectedId.value === menu.menuId) selectedId.value = undefined
    await loadMenus()
    await refreshSessionMenus()
  } catch {
    return
  } finally {
    operatingId.value = undefined
  }
}
</script>

<template>
  <section class="system-page app-page--fixed">
    <SystemPageHeader title="菜单管理">
      <template #default>
        <el-button
          v-if="isPlatformMode"
          v-permission="'sys:menu:create'"
          type="primary"
          :icon="Plus"
          @click="openCreate('D')"
          >新增目录</el-button
        >
      </template>
    </SystemPageHeader>

    <div class="app-page__body">
    <el-alert
      v-if="isTenantReadOnly"
      class="readonly-banner"
      type="info"
      :closable="false"
      show-icon
      title="当前为上级监管只读视图，仅可查看该机构生效菜单配置"
    />
    <div v-if="loadError || optionsError" class="page-error">
      <el-alert
        type="error"
        :closable="false"
        show-icon
        :title="
          loadError
            ? '菜单树加载失败，请检查后端服务后重试。'
            : '菜单组件或图标选项加载失败，请重试。'
        "
      />
      <el-button @click="loadError ? loadMenus() : loadMenuOptions()">重新加载</el-button>
    </div>

    <div class="menu-layout">
      <SystemTreePanel
        ref="treePanelRef"
        :nodes="treeNodes"
        :current-id="selectedId"
        :loading="loading"
        title="菜单树"
        empty-text="暂无菜单"
        searchable
        search-placeholder="搜索目录或页面"
        :default-expand-all="false"
        show-root-action
        root-action-label="全部菜单"
        @select="(id) => (selectedId = id)"
        @clear="selectedId = undefined"
      >
        <template #extra>
          <el-button link type="primary" @click="toggleExpandAll">
            {{ allExpanded ? '收起' : '展开' }}
          </el-button>
        </template>
      </SystemTreePanel>

      <AppWorkspaceCard :padded="false">
        <template #toolbar>
          <div class="panel-heading">
            <div>
              <h2>{{ panelTitle }}</h2>
              <span class="panel-caption">共 {{ displayedMenus.length }} 条</span>
            </div>
            <div class="panel-actions">
              <el-button
                v-if="isPlatformMode"
                v-permission="'sys:menu:create'"
                type="primary"
                :icon="Plus"
                @click="handlePrimaryCreate"
                >{{ canCreateChild ? '新增按钮' : '新增页面' }}</el-button
              >
            </div>
          </div>
        </template>
        <div class="table-wrap">
        <AppTableToolbar
          class="menu-table-toolbar"
          :loading="loading"
          @refresh="loadMenus"
        />
        <div class="table-body">
        <el-table
          v-loading="loading"
          :data="displayedMenus"
          row-key="menuId"
          height="100%"
        >
          <el-table-column prop="menuName" label="菜单名称" min-width="138" show-overflow-tooltip>
            <template #default="{ row }">
              <span class="menu-name-cell" :class="`is-type-${row.menuType?.toLowerCase()}`">
                <span class="menu-name-text">{{ row.menuName }}</span>
                <el-tag v-if="row.customized === true" type="warning" effect="light" size="small"
                  >本级自定义</el-tag
                >
              </span>
            </template>
          </el-table-column>
          <el-table-column label="类型" width="72" align="center">
            <template #default="{ row }">
              <el-tag :type="typeTagType(row.menuType)" effect="light">{{
                typeLabel(row.menuType)
              }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="route" label="路由" min-width="108" show-overflow-tooltip>
            <template #default="{ row }">
              <span class="mono-cell">{{ row.route || '-' }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="component" label="组件" min-width="120" show-overflow-tooltip>
            <template #default="{ row }">
              <span class="mono-cell">{{ row.component || '-' }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="perms" label="权限标识" min-width="120" show-overflow-tooltip>
            <template #default="{ row }">
              <span class="mono-cell">{{ row.perms || '-' }}</span>
            </template>
          </el-table-column>
          <el-table-column prop="sortOrder" label="排序" width="52" align="right" />
          <el-table-column label="显示" width="68" align="center"
            ><template #default="{ row }"
              ><AppStatusTag
                :status="row.visible === 1 ? '显示' : '隐藏'"
                :type="row.visible === 1 ? 'success' : 'info'" /></template
            ></el-table-column
          >
          <el-table-column label="状态" width="64" align="center"><template #default="{ row }"
              ><AppStatusTag :status="statusLabel(row.status)" /></template
            ></el-table-column
          >
          <el-table-column label="操作" width="165" fixed="right" align="center">
            <template #default="{ row }">
              <el-button
                v-if="isPlatformMode && row.menuType !== 'F'"
                v-permission="'sys:menu:create'"
                link
                type="primary"
                @click="openCreate(row.menuType === 'D' ? 'M' : 'F', row)"
                >{{ row.menuType === 'D' ? '新增页面' : '新增按钮' }}</el-button
              >
              <el-button
                v-if="!isTenantReadOnly"
                v-permission="'sys:menu:edit'"
                link
                type="primary"
                :icon="Edit"
                @click="openEdit(row)"
                >编辑</el-button
              >
              <el-button
                v-if="!isTenantReadOnly"
                v-permission="'sys:menu:edit'"
                link
                :type="row.status === 1 ? 'warning' : 'success'"
                :loading="operatingId === row.menuId"
                :disabled="isCoreLocked(row)"
                :title="isCoreLocked(row) ? '核心管理菜单不能停用，以免锁定系统管理入口' : undefined"
                @click="toggleStatus(row)"
                >{{ row.status === 1 ? '停用' : '启用' }}</el-button
              >
              <el-button
                v-if="!isTenantReadOnly && row.customized === true"
                v-permission="'sys:menu:edit'"
                link
                type="primary"
                :icon="RefreshLeft"
                :loading="operatingId === row.menuId"
                @click="handleResetOverride(row)"
                >恢复默认</el-button
              >
              <el-dropdown v-if="isPlatformMode && canDeleteMenu" trigger="click">
                <el-button link type="primary"
                  >更多<el-icon aria-hidden="true"><ArrowDown /></el-icon
                ></el-button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item
                      :disabled="operatingId === row.menuId"
                      @click="handleDelete(row)"
                      >删除</el-dropdown-item
                    >
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </template>
          </el-table-column>
          <template #empty>
            <AppEmptyState compact description="暂无菜单" />
          </template>
        </el-table>
        </div>
        </div>
      </AppWorkspaceCard>
    </div>
    </div>

    <el-drawer
      v-model="formVisible"
      :title="
        isEdit
          ? '编辑菜单'
          : parentMenu
            ? `新增${formData.menuType === 'D' ? '目录' : formData.menuType === 'M' ? '页面' : '按钮'}`
            : '新增目录'
      "
      size="var(--drawer-sm)"
      :close-on-click-modal="false"
      :close-on-press-escape="!submitting"
      :before-close="(done: () => void) => !submitting && done()"
    >
      <div v-loading="formLoading" class="drawer-body">
        <el-alert
          v-if="isEdit && !isOrgAdminMode"
          class="form-tip"
          type="info"
          :closable="false"
          show-icon
          title="权限标识创建后只读，创建时必须保证全局唯一；编辑状态不会自动启用其他业务菜单。"
        />
        <el-alert
          v-if="isOrgAdminMode"
          class="form-tip"
          type="info"
          :closable="false"
          show-icon
          title="仅可自定义菜单名称、图标、排序、显隐与启停状态，路由、组件与权限标识由平台统一维护。"
        />
        <el-form
          ref="formRef"
          :model="formData"
          :rules="rules"
          label-position="top"
          :disabled="formLoading"
        >
          <el-form-item label="父菜单">
            <el-select
              v-model="formData.parentId"
              :disabled="isEdit || isOrgAdminMode"
              clearable
              filterable
              placeholder="顶级目录无父菜单"
            >
              <el-option
                v-for="item in parentOptions"
                :key="item.menuId"
                :label="item.menuName"
                :value="item.menuId"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="菜单类型">
            <el-radio-group
              v-model="formData.menuType"
              :disabled="isEdit || isOrgAdminMode"
              @change="handleTypeChange"
            >
              <el-radio-button value="D">目录</el-radio-button>
              <el-radio-button value="M">页面</el-radio-button>
              <el-radio-button value="F">按钮</el-radio-button>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="菜单名称" prop="menuName"
            ><el-input v-model="formData.menuName" maxlength="50" placeholder="请输入菜单名称"
          /></el-form-item>
          <el-form-item label="路由地址" prop="route"
            ><el-input
              v-model="formData.route"
              :disabled="isOrgAdminMode || formData.menuType !== 'M'"
              placeholder="如 /system/users"
          /></el-form-item>
          <el-form-item label="组件路径" prop="component">
            <el-select
              v-model="formData.component"
              :disabled="isOrgAdminMode || formData.menuType !== 'M'"
              filterable
              clearable
              placeholder="请选择页面组件"
            >
              <el-option
                v-for="item in menuOptions.components"
                :key="item"
                :label="item"
                :value="item"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="权限标识" prop="perms"
            ><el-input
              v-model="formData.perms"
              :disabled="isEdit || isOrgAdminMode || formData.menuType === 'D'"
              maxlength="100"
              placeholder="如 sys:user:create，必须唯一"
          /></el-form-item>
          <el-form-item label="图标">
            <el-select
              v-model="formData.icon"
              :disabled="formData.menuType === 'F'"
              filterable
              clearable
              allow-create
              default-first-option
              placeholder="请选择或输入图标"
            >
              <el-option
                v-for="item in menuOptions.icons"
                :key="item"
                :label="item"
                :value="item"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="排序" prop="sortOrder"
            ><el-input-number
              v-model="formData.sortOrder"
              :min="0"
              :precision="0"
              controls-position="right"
          /></el-form-item>
          <el-form-item label="显示状态"
            ><el-radio-group v-model="formData.visible" :disabled="formData.menuType === 'F'"
              ><el-radio-button :value="1">显示</el-radio-button
              ><el-radio-button :value="0">隐藏</el-radio-button></el-radio-group
            ></el-form-item
          >
          <el-form-item label="菜单状态">
            <el-radio-group v-model="formData.status">
              <el-radio-button :value="1">启用</el-radio-button>
              <el-tooltip
                :disabled="!isCoreStatusLocked"
                content="核心管理菜单不能停用，以免锁定系统管理入口"
                placement="top"
              >
                <span class="status-radio-wrap">
                  <el-radio-button :value="0" :disabled="isCoreStatusLocked">停用</el-radio-button>
                </span>
              </el-tooltip>
            </el-radio-group>
          </el-form-item>
          <el-form-item label="页面缓存"
            ><el-switch
              v-model="formData.isCache"
              :disabled="isOrgAdminMode || formData.menuType !== 'M'"
              inline-prompt
              active-text="缓存"
              inactive-text="不缓存"
          /></el-form-item>
        </el-form>
      </div>
      <template #footer>
        <el-button :disabled="submitting" @click="formVisible = false">取消</el-button>
        <el-button
          v-permission="isEdit ? 'sys:menu:edit' : 'sys:menu:create'"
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
.page-error {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.menu-layout {
  display: grid;
  flex: 1;
  grid-template-columns: 230px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  min-height: 0;
  gap: var(--space-3);
}
.panel-heading {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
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
.panel-caption {
  color: var(--text-secondary);
  font-size: 13px;
}
.panel-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.mono-cell {
  color: var(--ink-2);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
}
.table-wrap {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  padding: 0 16px;
}
.menu-table-toolbar {
  flex: 0 0 auto;
  margin-bottom: 12px;
}
.table-body {
  flex: 1;
  min-height: 0;
}
.drawer-body {
  min-height: 340px;
}
.form-tip {
  margin-bottom: 16px;
}
.readonly-banner {
  flex: 0 0 auto;
}
.menu-name-cell {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.menu-name-cell.is-type-d .menu-name-text {
  color: var(--ink);
  font-size: 13.5px;
  font-weight: 600;
}
.menu-name-cell.is-type-m .menu-name-text {
  color: var(--ink-2);
  font-size: 13px;
  font-weight: 500;
}
.menu-name-cell.is-type-f .menu-name-text {
  color: var(--ink-3);
  font-size: 12.5px;
  font-weight: 400;
}
.status-radio-wrap {
  display: inline-flex;
}
@media (max-width: 1100px) {
  .menu-layout {
    grid-template-columns: 250px minmax(0, 1fr);
  }
}
@media (max-width: 800px) {
  .menu-layout {
    grid-template-columns: 1fr;
    grid-template-rows: auto;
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
