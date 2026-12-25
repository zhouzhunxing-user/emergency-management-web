<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Search } from '@element-plus/icons-vue'
import {
  deleteResourceTemplate,
  listResourceTemplates,
  saveResourceTemplate,
} from '@/api/resource'
import { useAuthStore } from '@/stores/auth'
import type { ResourceTemplate } from '@/types/resource'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'

const authStore = useAuthStore()
const readOnly = computed(() => authStore.readOnly)
const canEdit = computed(() => !readOnly.value && authStore.hasPermission('resource:template:edit'))
const loading = ref(false)
const submitting = ref(false)
const type = ref('')
const templates = ref<ResourceTemplate[]>([])
const dialog = ref(false)
const form = reactive<Partial<ResourceTemplate>>({})

const typeOptions = [
  { value: 'NOTICE', label: '通知模板' },
  { value: 'IMPORT', label: '导入模板' },
  { value: 'REPORT', label: '报告模板' },
]

/** 通知模板可用变量 */
const NOTICE_VARIABLES =
  '{orgName}、{count}、{operator}、{materialName}、{quantity}、{unit}、{toLocation}、{warehouseName}、{diffCount}、{checkNo}、{nearest}'
/** 报告模板可用变量（由报告生成服务实际替换） */
const REPORT_VARIABLES =
  '{orgName}、{period}、{score}、{grade}、{planName}、{version}、{eventTitle}、{cost}、{loss}、{nodeCount}、{keyCount}'

/** 弹窗是否为只读查看（全局模板不允许直接改，需本机构覆盖） */
const viewOnly = ref(false)

/** 页面顶部变量说明跟随工具栏筛选类型联动（弹窗内仍按表单类型提示） */
const variableHint = computed(() =>
  type.value === 'REPORT'
    ? `报告模板支持变量：${REPORT_VARIABLES}`
    : `通知模板支持变量：${NOTICE_VARIABLES}；全局模板只读，本机构可覆盖。`,
)

onMounted(load)

function resetFilters() {
  type.value = ''
  void load()
}

async function load() {
  loading.value = true
  try {
    templates.value = await listResourceTemplates(type.value)
  } catch {
    templates.value = []
  } finally {
    loading.value = false
  }
}

function open(row?: ResourceTemplate) {
  viewOnly.value = false
  Object.assign(form, {
    templateId: row?.templateId,
    templateType: row?.templateType || 'NOTICE',
    templateCode: row?.templateCode || '',
    templateName: row?.templateName || '',
    titleTemplate: row?.titleTemplate || '',
    contentTemplate: row?.contentTemplate || '',
    headers: row?.headers || '',
    description: row?.description || '',
    enabled: row?.enabled ?? 1,
  })
  dialog.value = true
}

/** 只读查看全局模板 */
function view(row: ResourceTemplate) {
  open(row)
  viewOnly.value = true
}

/** 以全局模板为底稿，新建一份本机构覆盖模板 */
function override(row: ResourceTemplate) {
  viewOnly.value = false
  Object.assign(form, {
    templateId: undefined,
    templateType: row.templateType,
    templateCode: row.templateCode,
    templateName: row.templateName,
    titleTemplate: row.titleTemplate || '',
    contentTemplate: row.contentTemplate || '',
    headers: row.headers || '',
    description: row.description ? `${row.description}（本机构覆盖）` : '本机构覆盖',
    enabled: 1,
  })
  dialog.value = true
}

async function submit() {
  if (!form.templateType || !form.templateCode?.trim() || !form.templateName?.trim()) {
    ElMessage.warning('请填写模板类型、编码和名称')
    return
  }
  submitting.value = true
  try {
    await saveResourceTemplate(form)
    ElMessage.success('模板已保存')
    dialog.value = false
    await load()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function remove(row: ResourceTemplate) {
  const confirmed = await ElMessageBox.confirm(`确认删除模板「${row.templateName}」？`, '删除模板', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteResourceTemplate(row.templateId)
    ElMessage.success('已删除')
    await load()
  } catch {
    /* request 层提示 */
  }
}

function typeLabel(value: string) {
  return typeOptions.find((item) => item.value === value)?.label || value
}

defineExpose({ load })
</script>

<template>
  <div v-loading="loading" class="template-panel">
    <AppFilterBar actions-end>
      <el-select v-model="type" placeholder="全部类型" clearable @change="load">
        <el-option v-for="item in typeOptions" :key="item.value" :label="item.label" :value="item.value" />
      </el-select>
      <template #actions>
        <el-button type="primary" :icon="Search" @click="load">查询</el-button>
        <el-button @click="resetFilters">重置</el-button>
        <el-button v-if="canEdit" type="primary" :icon="Plus" @click="open()">新增模板</el-button>
      </template>
    </AppFilterBar>
    <p class="muted">
      {{ variableHint }}
    </p>
    <div class="template-table">
    <el-table :data="templates" size="small" row-key="templateId" height="100%">
      <el-table-column label="类型" width="110">
        <template #default="{ row }">{{ typeLabel(row.templateType) }}</template>
      </el-table-column>
      <el-table-column prop="templateCode" label="编码" min-width="180" />
      <el-table-column prop="templateName" label="名称" min-width="140" />
      <el-table-column prop="description" label="说明" min-width="170" show-overflow-tooltip />
      <el-table-column label="来源" width="90" align="center">
        <template #default="{ row }">{{ row.orgId === 0 ? '全局' : '本机构' }}</template>
      </el-table-column>
      <el-table-column label="启用" width="70" align="center">
        <template #default="{ row }">{{ row.enabled ? '是' : '否' }}</template>
      </el-table-column>
      <el-table-column label="操作" width="170" fixed="right" align="center">
        <template #default="{ row }">
          <template v-if="row.orgId === 0">
            <el-button link type="primary" @click="view(row)">查看</el-button>
            <el-button v-if="canEdit" link type="primary" @click="override(row)">本机构覆盖</el-button>
          </template>
          <template v-else>
            <el-button v-if="canEdit" link type="primary" @click="open(row)">编辑</el-button>
            <el-button v-if="canEdit" link type="danger" @click="remove(row)">删除</el-button>
          </template>
        </template>
      </el-table-column>
      <template #empty>
        <AppEmptyState compact description="暂无模板" />
      </template>
    </el-table>
    </div>

    <el-dialog
      v-model="dialog"
      :title="viewOnly ? '查看模板' : form.templateId ? '编辑模板' : '新增模板'"
      width="680px"
    >
      <el-form label-position="top" :disabled="viewOnly">
        <el-row :gutter="12">
          <el-col :span="8">
            <el-form-item label="类型" required>
              <el-select v-model="form.templateType" style="width: 100%">
                <el-option v-for="item in typeOptions" :key="item.value" :label="item.label" :value="item.value" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="编码" required>
              <el-input v-model="form.templateCode" :disabled="!!form.templateId" placeholder="模板唯一编码" />
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="名称" required><el-input v-model="form.templateName" /></el-form-item>
          </el-col>
        </el-row>
        <el-form-item v-if="form.templateType === 'NOTICE'" label="标题模板">
          <el-input v-model="form.titleTemplate" />
        </el-form-item>
        <el-form-item
          v-if="form.templateType === 'NOTICE' || form.templateType === 'REPORT'"
          label="内容模板"
        >
          <el-input
            v-model="form.contentTemplate"
            type="textarea"
            :rows="4"
            :placeholder="
              form.templateType === 'REPORT'
                ? `报告模板支持 ${REPORT_VARIABLES} 等变量`
                : '通知模板支持 {orgName}、{count}、{nearest} 等变量'
            "
          />
        </el-form-item>
        <el-form-item v-if="form.templateType === 'IMPORT'" label="表头">
          <el-input v-model="form.headers" type="textarea" :rows="2" placeholder="逗号分隔" />
        </el-form-item>
        <el-form-item label="说明"><el-input v-model="form.description" /></el-form-item>
        <el-form-item label="启用"
          ><el-switch v-model="form.enabled" :active-value="1" :inactive-value="0"
        /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialog = false">{{ viewOnly ? '关闭' : '取消' }}</el-button>
        <el-button v-if="!viewOnly" type="primary" :loading="submitting" @click="submit">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.template-table {
  min-height: 0;
  flex: 1;
}

.template-panel {
  display: flex;
  height: 100%;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  gap: 10px;
  overflow: hidden;
  padding: 10px 14px;
}
.muted {
  margin: 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.6;
}
</style>
