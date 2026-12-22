<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { InfoFilled, Plus } from '@element-plus/icons-vue'
import {
  deleteCategory,
  deleteShareRule,
  deleteWarehouse,
  getResourceSetting,
  listCategories,
  listShareRules,
  listWarehouses,
  saveResourceSetting,
} from '@/api/resource'
import { useAuthStore } from '@/stores/auth'
import ResourceCategoryDialog from '@/views/resource/ResourceCategoryDialog.vue'
import ResourceShareRuleDialog from '@/views/resource/ResourceShareRuleDialog.vue'
import ResourceWarehouseDialog from '@/views/resource/ResourceWarehouseDialog.vue'
import { formatWarehouseCoord } from '@/utils/resource'
import type {
  ResourceCategory,
  ResourceSetting,
  ResourceShareRule,
  ResourceWarehouse,
} from '@/types/resource'

const authStore = useAuthStore()
const readOnly = computed(() => authStore.readOnly)
const loading = ref(false)
const submitting = ref(false)
const canSetting = computed(() => !readOnly.value && authStore.hasPermission('resource:setting:edit'))
const canCategory = computed(() => !readOnly.value && authStore.hasPermission('resource:category:edit'))
const canWarehouse = computed(() => !readOnly.value && authStore.hasPermission('resource:warehouse:edit'))
const canRule = computed(() => !readOnly.value && authStore.hasPermission('resource:share:rule'))

function hasAny(perms: string[]) {
  return perms.some((perm) => authStore.hasPermission(perm))
}

// 每块按对应读取权限判断是否请求，避免无权接口 403 连坐导致整页空白
const canViewSetting = computed(() => authStore.hasPermission('resource:setting:edit'))
const canViewCategory = computed(() =>
  hasAny(['resource:material:list', 'resource:category:edit', 'resource:setting:edit']),
)
const canViewWarehouse = computed(() =>
  hasAny(['resource:material:list', 'resource:warehouse:edit', 'resource:setting:edit']),
)
const canViewRule = computed(() =>
  hasAny([
    'resource:share:view',
    'resource:share:export',
    'resource:share:rule',
    'resource:knowledge:list',
    'resource:setting:edit',
  ]),
)

const setting = reactive<ResourceSetting>({ certWarnDays: 60, checkCycle: 'NONE' })
const categories = ref<ResourceCategory[]>([])
const warehouses = ref<ResourceWarehouse[]>([])
const rules = ref<ResourceShareRule[]>([])

const categoryDialog = ref(false)
const editingCategory = ref<ResourceCategory | null>(null)
const warehouseDialog = ref(false)
const editingWarehouse = ref<ResourceWarehouse | null>(null)
const ruleDialog = ref(false)
const editingRule = ref<ResourceShareRule | null>(null)

onMounted(load)

async function load() {
  loading.value = true
  // 各块独立请求、独立兜底：任一接口无权或失败不影响其余块展示
  const tasks: Array<Promise<unknown>> = [
    canViewSetting.value
      ? getResourceSetting().then((data) => Object.assign(setting, data))
      : Promise.resolve(),
    canViewCategory.value
      ? listCategories({ includeDisabled: true }).then((rows) => {
          categories.value = rows
        })
      : Promise.resolve(),
    canViewWarehouse.value
      ? listWarehouses().then((rows) => {
          warehouses.value = rows
        })
      : Promise.resolve(),
    canViewRule.value
      ? listShareRules().then((rows) => {
          rules.value = rows
        })
      : Promise.resolve(),
  ]
  try {
    await Promise.allSettled(tasks)
  } finally {
    loading.value = false
  }
}

async function saveSetting() {
  if (!canSetting.value) return
  submitting.value = true
  try {
    await saveResourceSetting({
      certWarnDays: setting.certWarnDays,
      checkCycle: setting.checkCycle,
    })
    ElMessage.success('资源配置已保存')
    await load()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

function openCategory(row?: ResourceCategory) {
  editingCategory.value = row ?? null
  categoryDialog.value = true
}

async function removeCategory(row: ResourceCategory) {
  const confirmed = await ElMessageBox.confirm(`确认删除分类「${row.categoryName}」？`, '删除分类', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteCategory(row.categoryId)
    ElMessage.success('已删除')
    await load()
  } catch {
    /* request 层提示 */
  }
}

function openWarehouse(row?: ResourceWarehouse) {
  editingWarehouse.value = row ?? null
  warehouseDialog.value = true
}

async function removeWarehouse(row: ResourceWarehouse) {
  const confirmed = await ElMessageBox.confirm(`确认删除仓库「${row.warehouseName}」？`, '删除仓库', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteWarehouse(row.warehouseId)
    ElMessage.success('已删除')
    await load()
  } catch {
    /* request 层提示 */
  }
}

function openRule(row?: ResourceShareRule) {
  editingRule.value = row ?? null
  ruleDialog.value = true
}

async function removeRule(row: ResourceShareRule) {
  const confirmed = await ElMessageBox.confirm(`确认删除规则「${row.ruleName}」？`, '删除规则', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteShareRule(row.ruleId)
    ElMessage.success('已删除')
    await load()
  } catch {
    /* request 层提示 */
  }
}

function shareModeLabel(mode: string) {
  return { MANUAL: '人工导出', AUTO: '自动推送', AGREEMENT: '协议推送', PUSH: '一键推送' }[mode] || mode
}

function iotLabel(status: string) {
  return { ONLINE: '已接入', ALARM: '告警', OFFLINE: '离线' }[status] || '未接入'
}

defineExpose({ load })
</script>

<template>
  <div v-loading="loading" class="resource-setting">
    <section v-if="canViewSetting" class="setting-block">
      <div class="setting-block__head">
        <span class="setting-block__title">资源规则</span>
      </div>
      <el-form label-position="top" class="setting-form resource-rule-form">
        <el-form-item label="资质到期提醒（天）">
          <el-input-number v-model="setting.certWarnDays" :min="0" :max="365" :disabled="!canSetting" />
        </el-form-item>
        <el-form-item label="盘点周期">
          <el-select v-model="setting.checkCycle" :disabled="!canSetting">
            <el-option label="不自动生成" value="NONE" />
            <el-option label="每月" value="MONTHLY" />
            <el-option label="每季度" value="QUARTERLY" />
          </el-select>
        </el-form-item>
      </el-form>
      <div class="setting-hint">
        <el-icon :size="14"><InfoFilled /></el-icon>
        <span>
          资质提醒天数会被到期扫描消费；盘点周期在每月/季度首日自动为有物资的仓库生成盘点单并通知，最近生成日期：{{
            setting.lastCheckDate || '—'
          }}。
        </span>
      </div>
      <div class="setting-actions">
        <el-button type="primary" :loading="submitting" :disabled="!canSetting" @click="saveSetting"
          >保存规则</el-button
        >
      </div>
    </section>

    <section v-if="canViewCategory" class="setting-block">
      <div class="setting-block__head">
        <span class="setting-block__title">物资分类</span>
        <el-button v-if="canCategory" size="small" :icon="Plus" @click="openCategory()">新增分类</el-button>
      </div>
      <el-table :data="categories" size="small" row-key="categoryId" empty-text="暂无分类">
        <el-table-column prop="categoryName" label="分类" width="150" />
        <el-table-column prop="description" label="说明" min-width="220" />
        <el-table-column prop="unitHint" label="常用单位" width="120" />
        <el-table-column label="技术保障" width="90" align="center">
          <template #default="{ row }">{{ row.techSupport ? '是' : '否' }}</template>
        </el-table-column>
        <el-table-column label="来源" width="90" align="center">
          <template #default="{ row }">{{ row.orgId === 0 ? '全局' : '本单位' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="130" fixed="right">
          <template #default="{ row }">
            <el-button v-if="canCategory && row.orgId !== 0" link type="primary" @click="openCategory(row)"
              >编辑</el-button
            >
            <el-button v-if="canCategory && row.orgId !== 0" link type="danger" @click="removeCategory(row)"
              >删除</el-button
            >
          </template>
        </el-table-column>
      </el-table>
    </section>

    <section v-if="canViewWarehouse" class="setting-block">
      <div class="setting-block__head">
        <span class="setting-block__title">仓库</span>
        <el-button v-if="canWarehouse" size="small" :icon="Plus" @click="openWarehouse()">新增仓库</el-button>
      </div>
      <el-table :data="warehouses" size="small" row-key="warehouseId" empty-text="暂无仓库">
        <el-table-column prop="warehouseName" label="仓库" min-width="180" />
        <el-table-column prop="warehouseType" label="类型" width="110" />
        <el-table-column prop="address" label="地址" min-width="200" show-overflow-tooltip />
        <el-table-column label="坐标" width="170" align="center">
          <template #default="{ row }">
            <span v-if="formatWarehouseCoord(row.longitude, row.latitude)" class="coord-text">{{
              formatWarehouseCoord(row.longitude, row.latitude)
            }}</span>
            <span v-else class="muted">未标注</span>
          </template>
        </el-table-column>
        <el-table-column prop="manager" label="负责人" width="100" />
        <el-table-column label="物联状态" width="100" align="center">
          <template #default="{ row }">{{ iotLabel(row.iotStatus) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="130" fixed="right">
          <template #default="{ row }">
            <el-button v-if="canWarehouse" link type="primary" @click="openWarehouse(row)">编辑</el-button>
            <el-button v-if="canWarehouse" link type="danger" @click="removeWarehouse(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <section v-if="canViewRule" class="setting-block">
      <div class="setting-block__head">
        <span class="setting-block__title">资源共享规则</span>
        <el-button v-if="canRule" size="small" :icon="Plus" @click="openRule()">新增规则</el-button>
      </div>
      <el-table :data="rules" size="small" row-key="ruleId" empty-text="暂无共享规则">
        <el-table-column prop="ruleName" label="规则" min-width="180" />
        <el-table-column prop="target" label="共享对象" min-width="160" />
        <el-table-column prop="categories" label="分类" width="150" />
        <el-table-column label="方式" width="100">
          <template #default="{ row }">{{ shareModeLabel(row.shareMode) }}</template>
        </el-table-column>
        <el-table-column label="启用" width="70" align="center">
          <template #default="{ row }">{{ row.enabled ? '是' : '否' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="130" fixed="right">
          <template #default="{ row }">
            <el-button v-if="canRule" link type="primary" @click="openRule(row)">编辑</el-button>
            <el-button v-if="canRule" link type="danger" @click="removeRule(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </section>

    <ResourceCategoryDialog
      v-model="categoryDialog"
      :category="editingCategory"
      @saved="load"
    />
    <ResourceWarehouseDialog
      v-model="warehouseDialog"
      :warehouse="editingWarehouse"
      @saved="load"
    />
    <ResourceShareRuleDialog v-model="ruleDialog" :rule="editingRule" @saved="load" />
  </div>
</template>

<style scoped>
.resource-setting {
  display: flex;
  flex-direction: column;
  padding: 14px 16px;
}

.resource-rule-form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
  max-width: 560px;
}

.resource-rule-form :deep(.el-select) {
  width: 100%;
}

.muted {
  color: var(--ink-4);
  font-size: 12px;
}

.coord-text {
  color: var(--ink-3);
  font-family: var(--num-font);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

@media (max-width: 768px) {
  .resource-rule-form {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
