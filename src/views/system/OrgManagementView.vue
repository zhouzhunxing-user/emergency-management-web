<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref } from 'vue'
import { Edit, Plus, Refresh, SwitchButton } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import { addOrg, deleteOrg, editOrg, getOrgTree } from '@/api/system'
import SystemPageHeader from '@/components/system/SystemPageHeader.vue'
import SystemTreePanel from '@/components/system/SystemTreePanel.vue'
import type { Org, OrgSaveData } from '@/types/system'
import {
  findTree,
  flattenTree,
  formatSystemDateTime,
  orgLevelLabel,
  statusLabel,
  statusTagType,
  type SystemTreeNode,
} from '@/utils/system'

interface OrgFormData {
  parentId: number
  orgName: string
  orgLevel: number
  sortOrder: number
  status: number
}

const orgs = ref<Org[]>([])
const currentId = ref<number>()
const loading = ref(false)
const loadError = ref(false)
const formVisible = ref(false)
const editingOrg = ref<Org>()
const parentOrg = ref<Org>()
const submitting = ref(false)
const operatingId = ref<number>()
const formRef = ref<FormInstance>()
const formData = reactive<OrgFormData>(createDefaultForm())

const rules: FormRules<OrgFormData> = {
  orgName: [
    { required: true, message: '请输入机构名称', trigger: 'blur' },
    { max: 100, message: '机构名称不能超过 100 个字符', trigger: 'blur' },
  ],
  orgLevel: [
    { required: true, type: 'number', min: 1, message: '机构层级必须大于 0', trigger: 'change' },
  ],
  sortOrder: [
    { required: true, type: 'number', min: 0, message: '排序不能小于 0', trigger: 'change' },
  ],
}
const treeNodes = computed<SystemTreeNode[]>(() =>
  orgs.value.map((org) => ({
    id: org.orgId,
    label: org.orgName,
    status: org.status,
    raw: org,
    children: mapChildren(org.children),
  })),
)
const currentOrg = computed(() =>
  currentId.value === undefined ? undefined : findTree(orgs.value, currentId.value, 'orgId'),
)
const parentOptions = computed(() =>
  flattenTree(orgs.value, 'children').map(({ node, depth }) => ({
    orgId: node.orgId,
    orgName: `${'　'.repeat(depth)}${node.orgName}`,
  })),
)
const isEdit = computed(() => Boolean(editingOrg.value))

onMounted(loadOrgs)

function createDefaultForm(): OrgFormData {
  return { parentId: 0, orgName: '', orgLevel: 1, sortOrder: 0, status: 1 }
}

function mapChildren(children: Org[]): SystemTreeNode[] {
  return children.map((org) => ({
    id: org.orgId,
    label: org.orgName,
    status: org.status,
    raw: org,
    children: mapChildren(org.children || []),
  }))
}

async function loadOrgs() {
  loading.value = true
  loadError.value = false
  try {
    orgs.value = await getOrgTree()
    if (currentId.value !== undefined && !currentOrg.value) {
      currentId.value = undefined
    }
    currentId.value ??= orgs.value[0]?.orgId
  } catch {
    orgs.value = []
    currentId.value = undefined
    loadError.value = true
  } finally {
    loading.value = false
  }
}

function openCreate(parent?: Org) {
  editingOrg.value = undefined
  parentOrg.value = parent
  Object.assign(formData, createDefaultForm())
  formData.parentId = parent?.orgId || 0
  formData.orgLevel = parent ? parent.orgLevel + 1 : 1
  formVisible.value = true
  void nextTick(() => formRef.value?.clearValidate())
}

function openEdit(org: Org) {
  editingOrg.value = org
  parentOrg.value = org.parentId ? findTree(orgs.value, org.parentId, 'orgId') : undefined
  Object.assign(formData, {
    parentId: org.parentId,
    orgName: org.orgName,
    orgLevel: org.orgLevel,
    sortOrder: org.sortOrder,
    status: org.status,
  })
  formVisible.value = true
  void nextTick(() => formRef.value?.clearValidate())
}

async function handleParentChange(parentId: number) {
  if (isEdit.value) return
  parentOrg.value = parentId ? findTree(orgs.value, parentId, 'orgId') : undefined
  formData.orgLevel = parentOrg.value ? parentOrg.value.orgLevel + 1 : 1
}

async function handleSubmit() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return
  const payload: OrgSaveData = {
    ...formData,
    orgName: formData.orgName.trim(),
  }
  if (isEdit.value && editingOrg.value) payload.orgId = editingOrg.value.orgId
  submitting.value = true
  try {
    if (isEdit.value) await editOrg(payload)
    else await addOrg(payload)
    ElMessage.success(isEdit.value ? '编辑机构成功' : '新增机构成功')
    formVisible.value = false
    await loadOrgs()
  } catch {
    return
  } finally {
    submitting.value = false
  }
}

async function toggleStatus(org: Org) {
  const nextStatus = org.status === 1 ? 0 : 1
  const action = nextStatus === 1 ? '启用' : '停用'
  try {
    await ElMessageBox.confirm(`确定${action}机构“${org.orgName}”吗？`, `${action}确认`, {
      type: 'warning',
      confirmButtonText: `确定${action}`,
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  operatingId.value = org.orgId
  try {
    await editOrg({
      orgId: org.orgId,
      parentId: org.parentId,
      orgName: org.orgName,
      orgLevel: org.orgLevel,
      sortOrder: org.sortOrder,
      status: nextStatus,
    })
    ElMessage.success(`${action}成功`)
    await loadOrgs()
  } catch {
    return
  } finally {
    operatingId.value = undefined
  }
}

async function handleDelete(org: Org) {
  try {
    await ElMessageBox.confirm(
      `确定删除机构“${org.orgName}”吗？存在下级机构、部门或用户时可能无法删除。`,
      '删除确认',
      { type: 'warning', confirmButtonText: '确定删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  operatingId.value = org.orgId
  try {
    await deleteOrg(org.orgId)
    ElMessage.success('删除成功')
    if (currentId.value === org.orgId) currentId.value = undefined
    await loadOrgs()
  } catch {
    return
  } finally {
    operatingId.value = undefined
  }
}
</script>

<template>
  <section class="system-page">
    <SystemPageHeader
      title="机构管理"
      description="维护省厅、集团、分公司三级组织，以及各机构的启停状态。"
    >
      <template #default>
        <el-button :icon="Refresh" :loading="loading" @click="loadOrgs">刷新</el-button>
        <el-button v-permission="'sys:org:create'" type="primary" :icon="Plus" @click="openCreate()"
          >新增顶级机构</el-button
        >
      </template>
    </SystemPageHeader>

    <div v-if="loadError" class="page-error">
      <el-alert
        type="error"
        :closable="false"
        show-icon
        title="机构树加载失败，请检查后端服务后重试。"
      />
      <el-button @click="loadOrgs">重新加载</el-button>
    </div>

    <div class="org-layout">
      <SystemTreePanel
        :nodes="treeNodes"
        :current-id="currentId"
        :loading="loading"
        title="机构树"
        empty-text="暂无机构"
        @select="(id) => (currentId = id)"
      />

      <div v-loading="loading" class="org-content">
        <template v-if="currentOrg">
          <section class="page-panel detail-panel">
            <div class="org-hero">
              <div class="org-identity">
                <span class="org-kicker">机构概览</span>
                <div class="org-title-row">
                  <h2>{{ currentOrg.orgName }}</h2>
                  <el-tag :type="statusTagType(currentOrg.status)" effect="light" round>
                    {{ statusLabel(currentOrg.status) }}
                  </el-tag>
                </div>
                <p class="org-meta">
                  {{ orgLevelLabel(currentOrg.orgLevel) }} · 下设
                  {{ currentOrg.children.length }} 个机构
                </p>
              </div>
              <div class="panel-actions">
                <el-button
                  v-permission="'sys:org:create'"
                  type="primary"
                  :icon="Plus"
                  @click="openCreate(currentOrg)"
                  >新增下级</el-button
                >
                <el-button v-permission="'sys:org:edit'" :icon="Edit" @click="openEdit(currentOrg)"
                  >编辑</el-button
                >
                <el-button
                  v-permission="'sys:org:edit'"
                  :icon="SwitchButton"
                  :type="currentOrg.status === 1 ? 'warning' : 'success'"
                  :loading="operatingId === currentOrg.orgId"
                  @click="toggleStatus(currentOrg)"
                  >{{ currentOrg.status === 1 ? '停用' : '启用' }}</el-button
                >
                <el-button
                  v-permission="'sys:org:delete'"
                  type="danger"
                  plain
                  :loading="operatingId === currentOrg.orgId"
                  @click="handleDelete(currentOrg)"
                  >删除</el-button
                >
              </div>
            </div>
            <div class="org-facts">
              <div class="fact-item">
                <span>机构层级</span>
                <strong>{{ orgLevelLabel(currentOrg.orgLevel) }}</strong>
                <small>第 {{ currentOrg.orgLevel }} 级</small>
              </div>
              <div class="fact-item">
                <span>下级机构</span>
                <strong>{{ currentOrg.children.length }}</strong>
                <small>个直接下属机构</small>
              </div>
              <div class="fact-item">
                <span>同级排序</span>
                <strong>{{ currentOrg.sortOrder }}</strong>
                <small>数字越小越靠前</small>
              </div>
              <div class="fact-item">
                <span>最近更新</span>
                <strong>{{ formatSystemDateTime(currentOrg.updateTime) }}</strong>
                <small>创建于 {{ formatSystemDateTime(currentOrg.createTime) }}</small>
              </div>
            </div>
          </section>

          <section class="page-panel table-panel">
            <div class="panel-heading">
              <div>
                <h2>下级机构</h2>
                <span class="panel-caption">共 {{ currentOrg.children.length }} 个</span>
              </div>
            </div>
            <el-table :data="currentOrg.children" row-key="orgId" empty-text="暂无下级机构">
              <el-table-column
                prop="orgName"
                label="机构名称"
                min-width="180"
                show-overflow-tooltip
              />
              <el-table-column label="层级" width="130">{{
                orgLevelLabel(currentOrg.orgLevel + 1)
              }}</el-table-column>
              <el-table-column prop="sortOrder" label="排序" width="100" />
              <el-table-column label="状态" width="100">
                <template #default="{ row }"
                  ><el-tag :type="statusTagType(row.status)" effect="light">{{
                    statusLabel(row.status)
                  }}</el-tag></template
                >
              </el-table-column>
              <el-table-column label="创建时间" width="175"
                ><template #default="{ row }">{{
                  formatSystemDateTime(row.createTime)
                }}</template></el-table-column
              >
              <el-table-column label="操作" width="190" fixed="right">
                <template #default="{ row }">
                  <el-button
                    v-permission="'sys:org:edit'"
                    link
                    type="primary"
                    :icon="Edit"
                    @click="openEdit(row)"
                    >编辑</el-button
                  >
                  <el-button
                    v-permission="'sys:org:edit'"
                    link
                    :type="row.status === 1 ? 'warning' : 'success'"
                    :loading="operatingId === row.orgId"
                    @click="toggleStatus(row)"
                    >{{ row.status === 1 ? '停用' : '启用' }}</el-button
                  >
                  <el-button
                    v-permission="'sys:org:delete'"
                    link
                    type="danger"
                    :loading="operatingId === row.orgId"
                    @click="handleDelete(row)"
                    >删除</el-button
                  >
                </template>
              </el-table-column>
            </el-table>
          </section>
        </template>
        <el-empty v-else-if="!loading" description="请选择机构查看明细" :image-size="100" />
      </div>
    </div>

    <el-drawer
      v-model="formVisible"
      :title="isEdit ? '编辑机构' : parentOrg ? '新增下级机构' : '新增顶级机构'"
      size="560px"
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
        <el-form-item label="上级机构">
          <el-select
            v-model="formData.parentId"
            :disabled="isEdit"
            clearable
            filterable
            placeholder="顶级机构无上级"
            @change="handleParentChange"
          >
            <el-option
              v-for="item in parentOptions"
              :key="item.orgId"
              :label="item.orgName"
              :value="item.orgId"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="机构名称" prop="orgName">
          <el-input v-model="formData.orgName" maxlength="100" placeholder="请输入机构名称" />
        </el-form-item>
        <el-form-item label="机构层级" prop="orgLevel">
          <el-input-number
            v-model="formData.orgLevel"
            :min="1"
            :precision="0"
            :disabled="isEdit"
            controls-position="right"
          />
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
          v-permission="isEdit ? 'sys:org:edit' : 'sys:org:create'"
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
  max-width: 1800px;
  margin: 0 auto;
}
.page-error {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 16px;
}
.org-layout {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  align-items: stretch;
  gap: 16px;
}
.org-content {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 16px;
}
.page-panel {
  border: 1px solid var(--border-color);
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 8px 24px rgb(15 23 42 / 4%);
}
.detail-panel {
  padding: 24px;
}
.table-panel {
  padding: 0 20px;
}
.org-hero {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 24px;
  padding-bottom: 22px;
  border-bottom: 1px solid #eef2f6;
}
.org-identity {
  min-width: 0;
}
.org-kicker {
  display: inline-block;
  margin-bottom: 8px;
  color: #176b87;
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.12em;
}
.org-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}
.org-title-row h2 {
  margin: 0;
  color: #1e293b;
  font-size: 23px;
  font-weight: 650;
  letter-spacing: -0.02em;
}
.org-meta {
  margin: 8px 0 0;
  color: #7b8798;
  font-size: 13px;
}
.org-facts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-top: 20px;
}
.fact-item {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 6px;
  padding: 14px 16px;
  border: 1px solid #edf1f5;
  border-radius: 8px;
  background: linear-gradient(180deg, #fbfcfd 0%, #f7f9fb 100%);
}
.fact-item span {
  color: #8a96a6;
  font-size: 12px;
}
.fact-item strong {
  overflow: hidden;
  color: #26364a;
  font-size: 15px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.fact-item small {
  overflow: hidden;
  color: #9aa6b5;
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.panel-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 14px;
  margin-bottom: 16px;
  padding-top: 18px;
}
.panel-heading > div:first-child {
  display: flex;
  align-items: baseline;
  gap: 10px;
}
.panel-heading h2 {
  margin: 0;
  color: #26364a;
  font-size: 16px;
  font-weight: 600;
}
.panel-caption {
  color: var(--text-secondary);
  font-size: 13px;
}
.panel-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}
.table-panel :deep(.el-table) {
  --el-table-border-color: #eef2f6;
  --el-table-row-hover-bg-color: #f7fbfc;
}
.drawer-form {
  padding: 4px 2px;
}
@media (max-width: 1180px) {
  .org-facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 1000px) {
  .org-layout {
    grid-template-columns: 240px minmax(0, 1fr);
  }
}
@media (max-width: 760px) {
  .org-layout {
    grid-template-columns: 1fr;
  }
  .tree-panel {
    min-height: 260px;
  }
  .org-hero {
    flex-direction: column;
  }
  .panel-actions {
    justify-content: flex-start;
  }
  .org-facts {
    grid-template-columns: 1fr;
  }
  .panel-heading {
    align-items: flex-start;
    flex-direction: column;
  }
}
</style>
