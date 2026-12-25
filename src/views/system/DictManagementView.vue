<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { Edit, Plus, Refresh, RefreshLeft, Search, SwitchButton } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox, type FormInstance, type FormRules } from 'element-plus'
import {
  addDictData,
  addDictType,
  deleteDictData,
  deleteDictType,
  editDictData,
  editDictType,
  getDictData,
  getDictTypes,
  resetDictDataOverride,
} from '@/api/system'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import SystemPageHeader from '@/components/system/SystemPageHeader.vue'
import SystemTreePanel from '@/components/system/SystemTreePanel.vue'
import { useAuthStore } from '@/stores/auth'
import type { DictData, DictDataSaveData, DictType, DictTypeSaveData } from '@/types/system'
import { statusLabel, type SystemTreeNode } from '@/utils/system'
import { clearDictOptionsCache } from '@/composables/useDictOptions'

interface DictTypeFormData {
  dictType: string
  dictName: string
  status: number
}

interface DictDataFormData {
  dictType: string
  dictLabel: string
  dictValue: string
  sortOrder: number
  status: number
}

const authStore = useAuthStore()
const isTenantReadOnly = computed(() => Boolean(authStore.isTenantReadOnly))
const isPlatformMode = computed(() => Boolean(authStore.isPlatformAdmin) && !isTenantReadOnly.value)
const isOrgAdminMode = computed(() => !authStore.isPlatformAdmin && !isTenantReadOnly.value)
const dictTypes = ref<DictType[]>([])
const dictData = ref<DictData[]>([])
const selectedType = ref<string>()
const typesLoading = ref(false)
const dataLoading = ref(false)
const typesError = ref(false)
const dataError = ref(false)
const typeFormVisible = ref(false)
const dataFormVisible = ref(false)
const editingType = ref<DictType>()
const editingData = ref<DictData>()
const typeSubmitting = ref(false)
const dataSubmitting = ref(false)
const operatingTypeId = ref<number>()
const operatingDataId = ref<number>()
const typeFormRef = ref<FormInstance>()
const dataFormRef = ref<FormInstance>()
const typeForm = reactive<DictTypeFormData>(createDefaultTypeForm())
const dataForm = reactive<DictDataFormData>(createDefaultDataForm())
function resetDataQuery() {
  Object.assign(query, { dictLabel: '', dictValue: '' })
  void loadData()
}

const query = reactive({ dictLabel: '', dictValue: '' })

const typeRules: FormRules<DictTypeFormData> = {
  dictType: [
    { required: true, message: '请输入字典类型编码', trigger: 'blur' },
    {
      pattern: /^[a-zA-Z][a-zA-Z0-9_]*$/,
      message: '类型编码需以字母开头，仅包含字母、数字或下划线',
      trigger: 'blur',
    },
    { max: 100, message: '类型编码不能超过 100 个字符', trigger: 'blur' },
  ],
  dictName: [
    { required: true, message: '请输入字典名称', trigger: 'blur' },
    { max: 100, message: '字典名称不能超过 100 个字符', trigger: 'blur' },
  ],
}
const dataRules: FormRules<DictDataFormData> = {
  dictType: [{ required: true, message: '请选择字典类型', trigger: 'change' }],
  dictLabel: [
    { required: true, message: '请输入数据标签', trigger: 'blur' },
    { max: 100, message: '数据标签不能超过 100 个字符', trigger: 'blur' },
  ],
  dictValue: [
    { required: true, message: '请输入数据键值', trigger: 'blur' },
    { max: 100, message: '数据键值不能超过 100 个字符', trigger: 'blur' },
  ],
  sortOrder: [
    { required: true, type: 'number', min: 0, message: '排序不能小于 0', trigger: 'change' },
  ],
}
const treeNodes = computed<SystemTreeNode[]>(() =>
  dictTypes.value.map((type) => ({
    id: type.dictTypeId,
    label: `${type.dictName}（${type.dictType}）`,
    status: type.status,
    raw: type,
  })),
)
const currentType = computed(() =>
  dictTypes.value.find((item) => item.dictType === selectedType.value),
)
const filteredData = computed(() => {
  const label = query.dictLabel.trim().toLowerCase()
  const value = query.dictValue.trim().toLowerCase()
  return dictData.value.filter((item) => {
    if (!selectedType.value || item.dictType !== selectedType.value) return false
    if (label && !item.dictLabel.toLowerCase().includes(label)) return false
    if (value && !item.dictValue.toLowerCase().includes(value)) return false
    return true
  })
})
const typeEdit = computed(() => Boolean(editingType.value))
const dataEdit = computed(() => Boolean(editingData.value))
const dataDrawerTitle = computed(() =>
  dataEdit.value ? '编辑字典数据' : isOrgAdminMode.value ? '新增本级字典项' : '新增字典数据',
)
const dataValueLocked = computed(
  () =>
    dataEdit.value &&
    isOrgAdminMode.value &&
    (editingData.value?.sourceType === 'SYSTEM' || editingData.value?.sourceType === 'OVERRIDE'),
)
const sourceLabel = (sourceType?: DictData['sourceType']) => {
  if (sourceType === 'SYSTEM') return '平台默认'
  if (sourceType === 'OVERRIDE') return '本级覆盖'
  if (sourceType === 'CUSTOM') return '本级新增'
  return '-'
}
const sourceTagType = (sourceType?: DictData['sourceType']): 'info' | 'primary' | 'success' => {
  if (sourceType === 'OVERRIDE') return 'primary'
  if (sourceType === 'CUSTOM') return 'success'
  return 'info'
}

onMounted(() => {
  void loadTypes()
  void loadData()
})

watch(
  () => authStore.scopeVersion,
  () => {
    clearDictOptionsCache()
    void loadTypes()
    void loadData()
  },
)

function createDefaultTypeForm(): DictTypeFormData {
  return { dictType: '', dictName: '', status: 1 }
}

function createDefaultDataForm(dictType = ''): DictDataFormData {
  return { dictType, dictLabel: '', dictValue: '', sortOrder: 0, status: 1 }
}

async function loadTypes() {
  typesLoading.value = true
  typesError.value = false
  try {
    dictTypes.value = await getDictTypes()
    if (
      selectedType.value &&
      !dictTypes.value.some((item) => item.dictType === selectedType.value)
    ) {
      selectedType.value = undefined
    }
    selectedType.value ??= dictTypes.value[0]?.dictType
  } catch {
    dictTypes.value = []
    selectedType.value = undefined
    typesError.value = true
  } finally {
    typesLoading.value = false
  }
}

async function loadData() {
  dataLoading.value = true
  dataError.value = false
  try {
    dictData.value = await getDictData()
  } catch {
    dictData.value = []
    dataError.value = true
  } finally {
    dataLoading.value = false
  }
}

async function refreshAll() {
  await Promise.all([loadTypes(), loadData()])
}

function selectType(type: DictType) {
  selectedType.value = type.dictType
  query.dictLabel = ''
  query.dictValue = ''
}

function openCreateType() {
  editingType.value = undefined
  Object.assign(typeForm, createDefaultTypeForm())
  typeFormVisible.value = true
  void nextTick(() => typeFormRef.value?.clearValidate())
}

function openEditType(type: DictType) {
  editingType.value = type
  Object.assign(typeForm, { dictType: type.dictType, dictName: type.dictName, status: type.status })
  typeFormVisible.value = true
  void nextTick(() => typeFormRef.value?.clearValidate())
}

async function submitType() {
  const valid = await typeFormRef.value?.validate().catch(() => false)
  if (!valid) return
  const payload: DictTypeSaveData = {
    dictType: typeForm.dictType.trim(),
    dictName: typeForm.dictName.trim(),
    status: typeForm.status,
  }
  if (typeEdit.value && editingType.value) payload.dictTypeId = editingType.value.dictTypeId
  typeSubmitting.value = true
  try {
    if (typeEdit.value) await editDictType(payload)
    else await addDictType(payload)
    clearDictOptionsCache()
    ElMessage.success(typeEdit.value ? '编辑字典类型成功' : '新增字典类型成功')
    typeFormVisible.value = false
    await loadTypes()
  } catch {
    return
  } finally {
    typeSubmitting.value = false
  }
}

async function toggleTypeStatus(type: DictType) {
  const nextStatus = type.status === 1 ? 0 : 1
  const action = nextStatus === 1 ? '启用' : '停用'
  try {
    await ElMessageBox.confirm(`确定${action}字典类型“${type.dictName}”吗？`, `${action}确认`, {
      type: 'warning',
      confirmButtonText: `确定${action}`,
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  operatingTypeId.value = type.dictTypeId
  try {
    await editDictType({
      dictTypeId: type.dictTypeId,
      dictType: type.dictType,
      dictName: type.dictName,
      status: nextStatus,
    })
    clearDictOptionsCache()
    ElMessage.success(`${action}成功`)
    await loadTypes()
  } catch {
    return
  } finally {
    operatingTypeId.value = undefined
  }
}

async function deleteType(type: DictType) {
  const count = dictData.value.filter((item) => item.dictType === type.dictType).length
  try {
    await ElMessageBox.confirm(
      `确定删除字典类型“${type.dictName}”吗？${count ? `该类型下有 ${count} 条字典数据，请先删除数据。` : ''}`,
      '删除确认',
      { type: 'warning', confirmButtonText: '确定删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  operatingTypeId.value = type.dictTypeId
  try {
    await deleteDictType(type.dictTypeId)
    clearDictOptionsCache()
    ElMessage.success('删除成功')
    await loadTypes()
  } catch {
    return
  } finally {
    operatingTypeId.value = undefined
  }
}

function openCreateData() {
  if (!selectedType.value) return
  editingData.value = undefined
  Object.assign(dataForm, createDefaultDataForm(selectedType.value))
  dataFormVisible.value = true
  void nextTick(() => dataFormRef.value?.clearValidate())
}

function openEditData(item: DictData) {
  editingData.value = item
  Object.assign(dataForm, {
    dictType: item.dictType,
    dictLabel: item.dictLabel,
    dictValue: item.dictValue,
    sortOrder: item.sortOrder,
    status: item.status,
  })
  dataFormVisible.value = true
  void nextTick(() => dataFormRef.value?.clearValidate())
}

async function submitData() {
  const valid = await dataFormRef.value?.validate().catch(() => false)
  if (!valid) return
  const payload: DictDataSaveData = {
    dictType: dataForm.dictType,
    dictLabel: dataForm.dictLabel.trim(),
    dictValue: dataForm.dictValue.trim(),
    sortOrder: dataForm.sortOrder,
    status: dataForm.status,
  }
  if (dataEdit.value && editingData.value) payload.dictDataId = editingData.value.dictDataId
  dataSubmitting.value = true
  try {
    if (dataEdit.value) await editDictData(payload)
    else await addDictData(payload)
    clearDictOptionsCache()
    ElMessage.success(dataEdit.value ? '编辑字典数据成功' : '新增字典数据成功')
    dataFormVisible.value = false
    await loadData()
  } catch {
    return
  } finally {
    dataSubmitting.value = false
  }
}

async function toggleDataStatus(item: DictData) {
  const nextStatus = item.status === 1 ? 0 : 1
  const action = nextStatus === 1 ? '启用' : '停用'
  try {
    await ElMessageBox.confirm(`确定${action}字典数据“${item.dictLabel}”吗？`, `${action}确认`, {
      type: 'warning',
      confirmButtonText: `确定${action}`,
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  operatingDataId.value = item.dictDataId
  try {
    await editDictData({
      dictDataId: item.dictDataId,
      dictType: item.dictType,
      dictLabel: item.dictLabel,
      dictValue: item.dictValue,
      sortOrder: item.sortOrder,
      status: nextStatus,
    })
    clearDictOptionsCache()
    ElMessage.success(`${action}成功`)
    await loadData()
  } catch {
    return
  } finally {
    operatingDataId.value = undefined
  }
}

async function resetDataOverride(item: DictData) {
  try {
    await ElMessageBox.confirm(`确定将字典项“${item.dictLabel}”恢复为平台默认配置吗？`, '恢复默认确认', {
      type: 'warning',
      confirmButtonText: '确定恢复',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  operatingDataId.value = item.dictDataId
  try {
    await resetDictDataOverride(item.dictDataId)
    clearDictOptionsCache()
    ElMessage.success('已恢复默认配置')
    await loadData()
  } catch {
    return
  } finally {
    operatingDataId.value = undefined
  }
}

async function deleteData(item: DictData) {
  try {
    await ElMessageBox.confirm(`确定删除字典数据“${item.dictLabel}”吗？`, '删除确认', {
      type: 'warning',
      confirmButtonText: '确定删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  operatingDataId.value = item.dictDataId
  try {
    await deleteDictData(item.dictDataId)
    clearDictOptionsCache()
    ElMessage.success('删除成功')
    await loadData()
  } catch {
    return
  } finally {
    operatingDataId.value = undefined
  }
}
</script>

<template>
  <section class="system-page app-page--fixed">
    <SystemPageHeader title="字典管理">
      <template #default>
        <el-button
          v-if="isPlatformMode"
          v-permission="'sys:dict:create'"
          type="primary"
          :icon="Plus"
          @click="openCreateType"
          >新增字典类型</el-button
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
      title="当前为上级监管只读视图，仅可查看该机构生效字典配置"
    />
    <div v-if="typesError || dataError" class="page-error">
      <el-alert
        type="error"
        :closable="false"
        show-icon
        :title="
          typesError
            ? '字典类型加载失败，请检查后端服务后重试。'
            : '字典数据加载失败，请检查后端服务后重试。'
        "
      />
      <el-button @click="typesError ? loadTypes() : loadData()">重新加载</el-button>
    </div>

    <div class="dict-layout">
      <SystemTreePanel
        :nodes="treeNodes"
        :current-id="currentType?.dictTypeId"
        :loading="typesLoading"
        title="字典类型"
        empty-text="暂无字典类型"
        @select="
          (id) => {
            const type = dictTypes.find((item) => item.dictTypeId === id)
            if (type) selectType(type)
          }
        "
      >
        <template #extra>
          <el-button
            v-if="isPlatformMode"
            v-permission="'sys:dict:create'"
            link
            type="primary"
            @click="openCreateType"
            >新增</el-button
          >
        </template>
      </SystemTreePanel>

      <div class="dict-content">
        <section v-if="currentType" class="page-panel detail-panel">
          <div class="panel-heading">
            <div>
              <h2>{{ currentType.dictName }}</h2>
              <span class="panel-caption">{{ currentType.dictType }}</span>
            </div>
            <div class="panel-actions">
              <template v-if="isPlatformMode">
                <el-button
                  v-permission="'sys:dict:edit'"
                  :icon="Edit"
                  @click="openEditType(currentType)"
                  >编辑类型</el-button
                >
                <el-button
                  v-permission="'sys:dict:edit'"
                  :icon="SwitchButton"
                  :type="currentType.status === 1 ? 'warning' : 'success'"
                  :loading="operatingTypeId === currentType.dictTypeId"
                  @click="toggleTypeStatus(currentType)"
                  >{{ currentType.status === 1 ? '停用' : '启用' }}</el-button
                >
                <el-button
                  v-permission="'sys:dict:delete'"
                  type="danger"
                  plain
                  :loading="operatingTypeId === currentType.dictTypeId"
                  @click="deleteType(currentType)"
                  >删除类型</el-button
                >
              </template>
            </div>
          </div>
          <el-descriptions :column="3" border>
            <el-descriptions-item label="字典名称">{{ currentType.dictName }}</el-descriptions-item>
            <el-descriptions-item label="字典类型">{{ currentType.dictType }}</el-descriptions-item>
            <el-descriptions-item label="状态"
              ><AppStatusTag :status="statusLabel(currentType.status)"
            /></el-descriptions-item
            >
          </el-descriptions>
        </section>

        <AppWorkspaceCard :padded="false">
          <template #toolbar>
            <div class="toolbar-title">
              <h2>字典数据</h2>
              <span class="panel-caption">共 {{ filteredData.length }} 条</span>
            </div>
            <AppFilterBar class="dict-filter" actions-end>
              <el-input
                v-model="query.dictLabel"
                clearable
                placeholder="数据标签"
                @keyup.enter="loadData"
              />
              <el-input
                v-model="query.dictValue"
                clearable
                placeholder="数据键值"
                @keyup.enter="loadData"
              />
              <template #actions>
                <el-button
                  v-if="!isTenantReadOnly"
                  v-permission="'sys:dict:create'"
                  type="primary"
                  :icon="Plus"
                  :disabled="!selectedType"
                  @click="openCreateData"
                  >{{ isOrgAdminMode ? '新增本级字典项' : '新增字典数据' }}</el-button
                >
                <el-button type="primary" :icon="Search" :loading="dataLoading" @click="loadData">查询</el-button>
                <el-button @click="resetDataQuery">重置</el-button>
                <el-button
                  :icon="Refresh"
                  circle
                  title="刷新"
                  aria-label="刷新"
                  :loading="typesLoading || dataLoading"
                  @click="refreshAll"
                />
              </template>
            </AppFilterBar>
          </template>
          <div class="table-wrap">
          <el-table
            v-loading="dataLoading"
            :data="filteredData"
            row-key="dictDataId"
            height="100%"
          >
            <el-table-column
              prop="dictLabel"
              label="数据标签"
              min-width="160"
              show-overflow-tooltip
            />
            <el-table-column
              prop="dictValue"
              label="数据键值"
              min-width="160"
              show-overflow-tooltip
            />
            <el-table-column label="来源" width="110">
              <template #default="{ row }">
                <el-tag :type="sourceTagType(row.sourceType)" effect="light">{{
                  sourceLabel(row.sourceType)
                }}</el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="sortOrder" label="排序" width="100" />
            <el-table-column label="状态" width="100" align="center"><template #default="{ row }"
                ><AppStatusTag :status="statusLabel(row.status)" /></template
              ></el-table-column
            >
            <el-table-column label="操作" width="210" fixed="right" align="center">
              <template #default="{ row }">
                <el-button
                  v-if="!isTenantReadOnly"
                  v-permission="'sys:dict:edit'"
                  link
                  type="primary"
                  :icon="Edit"
                  @click="openEditData(row)"
                  >编辑</el-button
                >
                <el-button
                  v-if="!isTenantReadOnly"
                  v-permission="'sys:dict:edit'"
                  link
                  :type="row.status === 1 ? 'warning' : 'success'"
                  :icon="SwitchButton"
                  :loading="operatingDataId === row.dictDataId"
                  @click="toggleDataStatus(row)"
                  >{{ row.status === 1 ? '停用' : '启用' }}</el-button
                >
                <el-button
                  v-if="isOrgAdminMode && row.sourceType === 'OVERRIDE'"
                  v-permission="'sys:dict:edit'"
                  link
                  type="primary"
                  :icon="RefreshLeft"
                  :loading="operatingDataId === row.dictDataId"
                  @click="resetDataOverride(row)"
                  >恢复默认</el-button
                >
                <el-button
                  v-if="
                    isPlatformMode || (isOrgAdminMode && row.sourceType === 'CUSTOM')
                  "
                  v-permission="'sys:dict:delete'"
                  link
                  type="danger"
                  :loading="operatingDataId === row.dictDataId"
                  @click="deleteData(row)"
                  >删除</el-button
                >
              </template>
            </el-table-column>
            <template #empty>
              <AppEmptyState compact description="当前字典类型暂无数据" />
            </template>
          </el-table>
          </div>
        </AppWorkspaceCard>
      </div>
    </div>
    </div>

    <el-drawer
      v-model="typeFormVisible"
      :title="typeEdit ? '编辑字典类型' : '新增字典类型'"
      size="var(--drawer-sm)"
      :close-on-click-modal="false"
      :close-on-press-escape="!typeSubmitting"
      :before-close="(done: () => void) => !typeSubmitting && done()"
    >
      <el-form
        ref="typeFormRef"
        :model="typeForm"
        :rules="typeRules"
        label-position="top"
        class="drawer-form"
      >
        <el-form-item label="字典类型" prop="dictType"
          ><el-input
            v-model="typeForm.dictType"
            :disabled="typeEdit"
            maxlength="100"
            placeholder="如 sys_yes_no"
        /></el-form-item>
        <el-form-item label="字典名称" prop="dictName"
          ><el-input v-model="typeForm.dictName" maxlength="100" placeholder="请输入字典名称"
        /></el-form-item>
        <el-form-item label="状态"
          ><el-radio-group v-model="typeForm.status"
            ><el-radio-button :value="1">启用</el-radio-button
            ><el-radio-button :value="0">停用</el-radio-button></el-radio-group
          ></el-form-item
        >
      </el-form>
      <template #footer>
        <el-button :disabled="typeSubmitting" @click="typeFormVisible = false">取消</el-button>
        <el-button
          v-permission="typeEdit ? 'sys:dict:edit' : 'sys:dict:create'"
          type="primary"
          :loading="typeSubmitting"
          @click="submitType"
          >保存</el-button
        >
      </template>
    </el-drawer>

    <el-drawer
      v-model="dataFormVisible"
      :title="dataDrawerTitle"
      size="var(--drawer-sm)"
      :close-on-click-modal="false"
      :close-on-press-escape="!dataSubmitting"
      :before-close="(done: () => void) => !dataSubmitting && done()"
    >
      <el-form
        ref="dataFormRef"
        :model="dataForm"
        :rules="dataRules"
        label-position="top"
        class="drawer-form"
      >
        <el-form-item label="字典类型" prop="dictType">
          <el-select
            v-model="dataForm.dictType"
            :disabled="dataEdit"
            filterable
            placeholder="请选择字典类型"
          >
            <el-option
              v-for="item in dictTypes"
              :key="item.dictType"
              :label="`${item.dictName}（${item.dictType}）`"
              :value="item.dictType"
              :disabled="item.status !== 1"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="数据标签" prop="dictLabel"
          ><el-input v-model="dataForm.dictLabel" maxlength="100" placeholder="请输入数据标签"
        /></el-form-item>
        <el-form-item label="数据键值" prop="dictValue"
          ><el-input
            v-model="dataForm.dictValue"
            :disabled="dataValueLocked"
            maxlength="100"
            placeholder="请输入数据键值"
        /></el-form-item>
        <el-form-item label="排序" prop="sortOrder"
          ><el-input-number
            v-model="dataForm.sortOrder"
            :min="0"
            :precision="0"
            controls-position="right"
        /></el-form-item>
        <el-form-item label="状态"
          ><el-radio-group v-model="dataForm.status"
            ><el-radio-button :value="1">启用</el-radio-button
            ><el-radio-button :value="0">停用</el-radio-button></el-radio-group
          ></el-form-item
        >
      </el-form>
      <template #footer>
        <el-button :disabled="dataSubmitting" @click="dataFormVisible = false">取消</el-button>
        <el-button
          v-permission="dataEdit ? 'sys:dict:edit' : 'sys:dict:create'"
          type="primary"
          :loading="dataSubmitting"
          @click="submitData"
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
.dict-layout {
  display: grid;
  flex: 1;
  grid-template-columns: 280px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
  min-height: 0;
  gap: var(--space-3);
}
.dict-content {
  display: flex;
  min-width: 0;
  min-height: 0;
  flex-direction: column;
  gap: var(--space-3);
}
.page-panel {
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow);
}
.detail-panel {
  flex: 0 0 auto;
  padding: 16px 18px;
}
.toolbar-title {
  display: flex;
  align-items: baseline;
  gap: 8px;
}
.toolbar-title h2 {
  margin: 0;
  font-size: 14px;
}
.dict-filter {
  flex: 1;
  min-width: 0;
}
.table-wrap {
  flex: 1;
  min-height: 0;
  padding: 0 16px;
}
.panel-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.panel-heading > div:first-child {
  display: flex;
  align-items: center;
  gap: 8px;
}
.panel-heading h2 {
  margin: 0;
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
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
.drawer-form {
  padding: 4px 2px;
}
.readonly-banner {
  flex: 0 0 auto;
}
@media (max-width: 1100px) {
  .dict-layout {
    grid-template-columns: 250px minmax(0, 1fr);
  }
}
@media (max-width: 800px) {
  .dict-layout {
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
