<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus, Refresh, Search } from '@element-plus/icons-vue'
import {
  deleteResourceTemplate,
  listResourceTemplates,
  saveResourceTemplate,
} from '@/api/resource'
import { useAuthStore } from '@/stores/auth'
import type { ResourceTemplate } from '@/types/resource'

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
  { value: 'PLAN', label: '预案模板' },
  { value: 'REPORT', label: '报告模板' },
]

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
    <div class="toolbar">
      <el-select v-model="type" placeholder="全部类型" clearable style="width: 180px" @change="load">
        <el-option v-for="item in typeOptions" :key="item.value" :label="item.label" :value="item.value" />
      </el-select>
      <el-button type="primary" plain :icon="Search" @click="load">查询</el-button>
      <el-button @click="resetFilters">重置</el-button>
      <el-button :icon="Refresh" circle title="刷新" @click="load" />
      <div class="toolbar-right">
        <el-button v-if="canEdit" type="primary" :icon="Plus" @click="open()">新增模板</el-button>
      </div>
    </div>
    <p class="muted">
      通知模板支持变量：{orgName}、{count}、{operator}、{materialName}、{quantity}、{unit}、{toLocation}、{warehouseName}、{diffCount}、{checkNo}、{nearest}；全局模板只读，本机构可覆盖。
    </p>
    <el-table :data="templates" size="small" row-key="templateId" empty-text="暂无模板">
      <el-table-column label="类型" width="130">
        <template #default="{ row }">{{ typeLabel(row.templateType) }}</template>
      </el-table-column>
      <el-table-column prop="templateCode" label="编码" min-width="210" />
      <el-table-column prop="templateName" label="名称" min-width="160" />
      <el-table-column prop="description" label="说明" min-width="200" show-overflow-tooltip />
      <el-table-column label="来源" width="90" align="center">
        <template #default="{ row }">{{ row.orgId === 0 ? '全局' : '本机构' }}</template>
      </el-table-column>
      <el-table-column label="启用" width="70" align="center">
        <template #default="{ row }">{{ row.enabled ? '是' : '否' }}</template>
      </el-table-column>
      <el-table-column label="操作" width="130" fixed="right">
        <template #default="{ row }">
          <el-button v-if="canEdit && row.orgId !== 0" link type="primary" @click="open(row)">编辑</el-button>
          <el-button v-if="canEdit && row.orgId !== 0" link type="danger" @click="remove(row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="dialog" :title="form.templateId ? '编辑模板' : '新增模板'" width="680px">
      <el-form label-position="top">
        <el-row :gutter="12">
          <el-col :span="8">
            <el-form-item label="类型" required>
              <el-select v-model="form.templateType" style="width: 100%">
                <el-option v-for="item in typeOptions" :key="item.value" :label="item.label" :value="item.value" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="8">
            <el-form-item label="编码" required><el-input v-model="form.templateCode" /></el-form-item>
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
            placeholder="报告模板支持 {orgName}、{count}、{nearest}、{warnDays} 等变量"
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
        <el-button @click="dialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submit">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.template-panel {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.toolbar-right {
  margin-left: auto;
}
.muted {
  margin: 0;
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.6;
}
</style>
