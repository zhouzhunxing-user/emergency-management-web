<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { InfoFilled, Location, Plus } from '@element-plus/icons-vue'
import {
  deleteCategory,
  deleteShareRule,
  deleteWarehouse,
  getResourceSetting,
  listCategories,
  listShareRules,
  listWarehouses,
  saveCategory,
  saveResourceSetting,
  saveShareRule,
  saveWarehouse,
} from '@/api/resource'
import { useAuthStore } from '@/stores/auth'
import WarehouseCoordPicker from '@/views/resource/WarehouseCoordPicker.vue'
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
const categoryForm = reactive<Partial<ResourceCategory>>({})
const warehouseDialog = ref(false)
const warehouseForm = reactive<Partial<ResourceWarehouse>>({})
const coordPickerVisible = ref(false)
const ruleDialog = ref(false)
const ruleForm = reactive<Partial<ResourceShareRule>>({})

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
  Object.assign(categoryForm, {
    categoryId: row?.categoryId,
    categoryName: row?.categoryName || '',
    description: row?.description || '',
    unitHint: row?.unitHint || '',
    techSupport: row?.techSupport ?? 0,
    sortOrder: row?.sortOrder ?? 0,
  })
  categoryDialog.value = true
}

async function submitCategory() {
  if (!categoryForm.categoryName?.trim()) {
    ElMessage.warning('请填写分类名称')
    return
  }
  submitting.value = true
  try {
    await saveCategory(categoryForm)
    ElMessage.success('分类已保存')
    categoryDialog.value = false
    await load()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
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
  Object.assign(warehouseForm, {
    warehouseId: row?.warehouseId,
    warehouseName: row?.warehouseName || '',
    warehouseType: row?.warehouseType || '综合仓库',
    address: row?.address || '',
    manager: row?.manager || '',
    phone: row?.phone || '',
    longitude: row?.longitude ?? null,
    latitude: row?.latitude ?? null,
    status: row?.status ?? 1,
  })
  warehouseDialog.value = true
}

/** 地图选点回传：确认坐标写入表单，清空则同步置空 */
function onWarehouseCoordConfirm(coords: { lng: number | null; lat: number | null }) {
  warehouseForm.longitude = coords.lng
  warehouseForm.latitude = coords.lat
}

function clearWarehouseCoord() {
  warehouseForm.longitude = null
  warehouseForm.latitude = null
}

function normalizeCoord(value?: number | null) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function coordText(row: ResourceWarehouse) {
  if (row.longitude === null || row.latitude === null) return ''
  return `${Number(row.longitude).toFixed(6)}, ${Number(row.latitude).toFixed(6)}`
}

async function submitWarehouse() {
  if (!warehouseForm.warehouseName?.trim()) {
    ElMessage.warning('请填写仓库名称')
    return
  }
  const longitude = normalizeCoord(warehouseForm.longitude)
  const latitude = normalizeCoord(warehouseForm.latitude)
  if ((longitude === null) !== (latitude === null)) {
    ElMessage.warning('经纬度须成对填写')
    return
  }
  if (
    longitude !== null &&
    latitude !== null &&
    (longitude < -180 || longitude > 180 || latitude < -90 || latitude > 90)
  ) {
    ElMessage.warning('经度须在 -180~180、纬度须在 -90~90 之间')
    return
  }
  submitting.value = true
  try {
    await saveWarehouse({ ...warehouseForm, longitude, latitude })
    ElMessage.success('仓库已保存')
    warehouseDialog.value = false
    await load()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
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
  Object.assign(ruleForm, {
    ruleId: row?.ruleId,
    ruleName: row?.ruleName || '',
    target: row?.target || '',
    categories: row?.categories || '',
    shareMode: row?.shareMode || 'MANUAL',
    enabled: row?.enabled ?? 1,
    note: row?.note || '',
  })
  ruleDialog.value = true
}

async function submitRule() {
  if (!ruleForm.ruleName?.trim()) {
    ElMessage.warning('请填写规则名称')
    return
  }
  submitting.value = true
  try {
    await saveShareRule(ruleForm)
    ElMessage.success('共享规则已保存')
    ruleDialog.value = false
    await load()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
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
  return { MANUAL: '人工导出', AUTO: '自动推送', AGREEMENT: '协议推送' }[mode] || mode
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
            <span v-if="coordText(row)" class="coord-text">{{ coordText(row) }}</span>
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

    <el-dialog v-model="categoryDialog" :title="categoryForm.categoryId ? '编辑分类' : '新增分类'" width="480px">
      <el-form label-position="top">
        <el-form-item label="分类名称" required><el-input v-model="categoryForm.categoryName" /></el-form-item>
        <el-form-item label="说明"><el-input v-model="categoryForm.description" type="textarea" :rows="2" /></el-form-item>
        <el-form-item label="常用单位"><el-input v-model="categoryForm.unitHint" /></el-form-item>
        <el-form-item label="技术保障资源">
          <el-switch v-model="categoryForm.techSupport" :active-value="1" :inactive-value="0" />
          <span class="muted">开启后该分类物资计入资源总览的技术保障统计</span>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="categoryDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitCategory">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="warehouseDialog" :title="warehouseForm.warehouseId ? '编辑仓库' : '新增仓库'" width="560px">
      <el-form label-position="top">
        <el-form-item label="仓库名称" required><el-input v-model="warehouseForm.warehouseName" /></el-form-item>
        <el-row :gutter="12">
          <el-col :span="12"
            ><el-form-item label="仓库类型"><el-input v-model="warehouseForm.warehouseType" /></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="负责人"><el-input v-model="warehouseForm.manager" /></el-form-item
          ></el-col>
          <el-col :span="24"
            ><el-form-item label="地址"><el-input v-model="warehouseForm.address" /></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="联系电话"><el-input v-model="warehouseForm.phone" /></el-form-item
          ></el-col>
        </el-row>
        <el-form-item label="坐标（仓库为唯一地图锚点，经纬度须成对填写）">
          <el-row :gutter="12" class="coord-row">
            <el-col :span="11">
              <el-input-number
                v-model="warehouseForm.longitude"
                :min="-180"
                :max="180"
                :precision="6"
                :step="0.001"
                :controls="false"
                placeholder="经度 如 114.514860"
                class="coord-input"
              />
            </el-col>
            <el-col :span="11">
              <el-input-number
                v-model="warehouseForm.latitude"
                :min="-90"
                :max="90"
                :precision="6"
                :step="0.001"
                :controls="false"
                placeholder="纬度 如 38.042307"
                class="coord-input"
              />
            </el-col>
            <el-col :span="2">
              <el-button link type="primary" @click="clearWarehouseCoord">清空</el-button>
            </el-col>
          </el-row>
          <div class="coord-actions">
            <el-button size="small" :icon="Location" @click="coordPickerVisible = true">地图选点</el-button>
            <span class="muted">未标注坐标的仓库不上图，仅计入未上图统计</span>
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="warehouseDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitWarehouse">保存</el-button>
      </template>
    </el-dialog>

    <WarehouseCoordPicker
      v-model="coordPickerVisible"
      :lng="warehouseForm.longitude ?? null"
      :lat="warehouseForm.latitude ?? null"
      :warehouse-name="warehouseForm.warehouseName"
      @confirm="onWarehouseCoordConfirm"
    />

    <el-dialog v-model="ruleDialog" :title="ruleForm.ruleId ? '编辑共享规则' : '新增共享规则'" width="520px">
      <el-form label-position="top">
        <el-form-item label="规则名称" required><el-input v-model="ruleForm.ruleName" /></el-form-item>
        <el-form-item label="共享对象"><el-input v-model="ruleForm.target" /></el-form-item>
        <el-form-item label="共享分类"><el-input v-model="ruleForm.categories" /></el-form-item>
        <el-form-item label="共享方式">
          <el-select v-model="ruleForm.shareMode" style="width: 100%">
            <el-option label="人工导出" value="MANUAL" />
            <el-option label="自动推送" value="AUTO" />
            <el-option label="协议推送" value="AGREEMENT" />
          </el-select>
        </el-form-item>
        <el-form-item label="启用"
          ><el-switch v-model="ruleForm.enabled" :active-value="1" :inactive-value="0"
        /></el-form-item>
        <el-form-item label="说明"><el-input v-model="ruleForm.note" type="textarea" :rows="2" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="ruleDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitRule">保存</el-button>
      </template>
    </el-dialog>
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

.coord-row {
  width: 100%;
}

.coord-input {
  width: 100%;
}

.coord-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 8px;
}

@media (max-width: 768px) {
  .resource-rule-form {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
