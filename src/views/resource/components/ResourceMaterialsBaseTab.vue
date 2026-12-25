<script setup lang="ts">
import { ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import { deleteCategory, deleteWarehouse, saveCategory } from '@/api/resource'
import type { ResourceCategory, ResourceWarehouse } from '@/types/resource'
import { formatWarehouseCoord } from '@/utils/resource'
import { iotLabel } from '@/composables/useResourceMaterialsDisplay'
import { useResourceMaterialsPermissions } from '@/composables/useResourceMaterialsPermissions'

/** 仓库与分类页签：仓库列表 + 物资分类列表及启停/删除操作 */
const props = defineProps<{
  warehouses: ResourceWarehouse[]
  categories: ResourceCategory[]
  refreshBase: () => Promise<void>
}>()

const emit = defineEmits<{
  addWarehouse: []
  editWarehouse: [row: ResourceWarehouse]
  addCategory: []
  editCategory: [row: ResourceCategory]
}>()

const { canWarehouseManage, canCategoryManage } = useResourceMaterialsPermissions()
const submitting = ref(false)

async function enableCategory(row: ResourceCategory) {
  submitting.value = true
  try {
    await saveCategory({ ...row, status: 1 })
    ElMessage.success('分类已启用')
    await props.refreshBase()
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
    ElMessage.success('仓库已删除')
    await props.refreshBase()
  } catch {
    /* request 层提示 */
  }
}

async function removeCategory(row: ResourceCategory) {
  const confirmed = await ElMessageBox.confirm(`确认删除分类「${row.categoryName}」？`, '删除分类', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteCategory(row.categoryId)
    ElMessage.success('分类已删除')
    await props.refreshBase()
  } catch {
    /* request 层提示 */
  }
}
</script>

<template>
  <div class="section-head">
    <span>仓库</span>
    <div class="section-actions">
      <el-button
        v-if="canWarehouseManage"
        size="small"
        type="primary"
        plain
        :icon="Plus"
        @click="emit('addWarehouse')"
        >新增仓库</el-button
      >
    </div>
  </div>
  <el-table :data="warehouses" size="small" row-key="warehouseId">
    <template #empty>
      <AppEmptyState compact description="暂无仓库" />
    </template>
    <el-table-column prop="warehouseName" label="仓库" min-width="180" show-overflow-tooltip />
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
    <el-table-column label="物联网" width="90" align="center">
      <template #default="{ row }">
        <AppStatusTag
          :status="row.iotStatus"
          :label="iotLabel(row.iotStatus)"
          :type="row.iotStatus === 'ONLINE' ? 'success' : row.iotStatus === 'ALARM' ? 'warning' : 'info'"
        />
      </template>
    </el-table-column>
    <el-table-column prop="manager" label="负责人" width="100" />
    <el-table-column v-if="canWarehouseManage" label="操作" width="130" fixed="right" align="center">
      <template #default="{ row }">
        <el-button link type="primary" @click="emit('editWarehouse', row)">编辑</el-button>
        <el-button link type="danger" @click="removeWarehouse(row)">删除</el-button>
      </template>
    </el-table-column>
  </el-table>

  <div class="section-head">
    <span>物资分类</span>
    <div class="section-actions">
      <el-button
        v-if="canCategoryManage"
        size="small"
        type="primary"
        plain
        :icon="Plus"
        @click="emit('addCategory')"
        >新增分类</el-button
      >
    </div>
  </div>
  <el-table :data="categories" size="small" row-key="categoryId">
    <template #empty>
      <AppEmptyState compact description="暂无分类" />
    </template>
    <el-table-column prop="categoryName" label="分类" width="160" />
    <el-table-column prop="description" label="说明" min-width="260" />
    <el-table-column prop="unitHint" label="常用单位" width="130" />
    <el-table-column label="来源" width="100" align="center">
      <template #default="{ row }">
        <el-tag :type="row.orgId === 0 ? 'info' : 'success'" size="small">{{
          row.orgId === 0 ? '全局' : '本单位'
        }}</el-tag>
      </template>
    </el-table-column>
    <el-table-column label="状态" width="90" align="center">
      <template #default="{ row }">
        <AppStatusTag :status="row.status === 1 ? '启用' : '停用'" />
      </template>
    </el-table-column>
    <el-table-column v-if="canCategoryManage" label="操作" width="170" fixed="right" align="center">
      <template #default="{ row }">
        <template v-if="row.orgId !== 0">
          <el-button link type="primary" @click="emit('editCategory', row)">编辑</el-button>
          <el-button v-if="row.status !== 1" link type="success" @click="enableCategory(row)"
            >启用</el-button
          >
          <el-button link type="danger" @click="removeCategory(row)">删除</el-button>
        </template>
        <span v-else class="muted">只读</span>
      </template>
    </el-table-column>
  </el-table>
</template>

<style scoped>
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 18px 0 8px;
  font-weight: 600;
}
.section-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.coord-text {
  color: var(--ink-3);
  font-family: var(--num-font);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
</style>
