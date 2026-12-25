<script setup lang="ts">
import { computed } from 'vue'
import { ArrowDown } from '@element-plus/icons-vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import type { ResourceCategory, ResourceMaterial, ResourceWarehouse } from '@/types/resource'
import { useResourceMaterialsPermissions } from '@/composables/useResourceMaterialsPermissions'

/** 物资台账页签：筛选栏 + 物资表格 + 分页（状态与查询由父页面统一管理） */
const props = defineProps<{
  materials: ResourceMaterial[]
  pagedMaterials: ResourceMaterial[]
  loading: boolean
  categories: ResourceCategory[]
  warehouses: ResourceWarehouse[]
  keyword: string
  category?: number
  warehouse?: number
  expireState: string
  warnOnly: boolean
  page: number
  pageSize: number
}>()

const emit = defineEmits<{
  'update:keyword': [value: string]
  'update:category': [value: number | undefined]
  'update:warehouse': [value: number | undefined]
  'update:expireState': [value: string]
  'update:warnOnly': [value: boolean]
  'update:page': [value: number]
  'update:pageSize': [value: number]
  search: []
  reset: []
  edit: [row: ResourceMaterial]
  stockIn: [row: ResourceMaterial]
  stockOut: [row: ResourceMaterial]
  transfer: [row: ResourceMaterial]
  remove: [row: ResourceMaterial]
  attachments: [row: ResourceMaterial]
}>()

const {
  canMaterialEdit,
  canMaterialDelete,
  canStockIn,
  canStockOut,
  canTransferCreate,
} = useResourceMaterialsPermissions()

const keywordModel = computed({
  get: () => props.keyword,
  set: (value: string) => emit('update:keyword', value),
})
const categoryModel = computed<number | undefined>({
  get: () => props.category,
  set: (value) => emit('update:category', value),
})
const warehouseModel = computed<number | undefined>({
  get: () => props.warehouse,
  set: (value) => emit('update:warehouse', value),
})
const expireStateModel = computed({
  get: () => props.expireState,
  set: (value: string) => emit('update:expireState', value),
})
const warnOnlyModel = computed({
  get: () => props.warnOnly,
  set: (value: boolean) => emit('update:warnOnly', value),
})
const pageModel = computed({
  get: () => props.page,
  set: (value: number) => emit('update:page', value),
})
const pageSizeModel = computed({
  get: () => props.pageSize,
  set: (value: number) => emit('update:pageSize', value),
})

function categoryName(id: number | null | undefined) {
  return props.categories.find((item) => item.categoryId === id)?.categoryName || '—'
}
function warehouseName(id: number | null | undefined) {
  return props.warehouses.find((item) => item.warehouseId === id)?.warehouseName || '—'
}
</script>

<template>
  <AppFilterBar
    class="tab-filter"
    actions-end
    show-actions
    @search="emit('search')"
    @reset="emit('reset')"
  >
    <el-input
      v-model="keywordModel"
      class="app-filter-keyword"
      placeholder="物资名称 / 规格 / 负责人"
      clearable
      @keyup.enter="emit('search')"
    />
    <el-select v-model="categoryModel" placeholder="分类" clearable style="width: 150px">
      <el-option
        v-for="item in categories"
        :key="item.categoryId"
        :label="item.categoryName"
        :value="item.categoryId"
      />
    </el-select>
    <el-select v-model="warehouseModel" placeholder="仓库" clearable style="width: 150px">
      <el-option
        v-for="item in warehouses"
        :key="item.warehouseId"
        :label="item.warehouseName"
        :value="item.warehouseId"
      />
    </el-select>
    <el-select v-model="expireStateModel" placeholder="效期状态" clearable style="width: 150px">
      <el-option label="全部" value="" />
      <el-option label="临期" value="EXPIRING" />
      <el-option label="已过期" value="EXPIRED" />
    </el-select>
    <el-checkbox v-model="warnOnlyModel">只看预警</el-checkbox>
  </AppFilterBar>
  <div class="pane-table">
    <el-table v-loading="loading" :data="pagedMaterials" size="small" row-key="materialId" height="100%">
      <template #empty>
        <AppEmptyState compact description="暂无物资" />
      </template>
      <el-table-column prop="materialName" label="物资" min-width="140">
        <template #default="{ row }">
          <div>{{ row.materialName }}</div>
          <span class="muted">{{ row.spec || '—' }}</span>
        </template>
      </el-table-column>
      <el-table-column label="分类" width="96">
        <template #default="{ row }">{{ row.categoryName || categoryName(row.categoryId) }}</template>
      </el-table-column>
      <el-table-column label="存放位置" min-width="140">
        <template #default="{ row }">
          {{ row.warehouseName || warehouseName(row.warehouseId) }}
          <span class="muted">｜{{ row.location || '—' }}</span>
        </template>
      </el-table-column>
      <el-table-column label="效期" width="140">
        <template #default="{ row }">
          <template v-if="row.expireDate">
            <span>{{ row.expireDate }}</span>
            <AppStatusTag
              v-if="row.expireState === 'EXPIRED'"
              status="EXPIRED"
              label="已过期"
              type="danger"
              class="expire-tag"
            />
            <AppStatusTag
              v-else-if="row.expireState === 'EXPIRING'"
              status="EXPIRING"
              :label="`临期·剩${row.expireDaysLeft ?? 0}天`"
              type="warning"
              class="expire-tag"
            />
          </template>
        </template>
      </el-table-column>
      <el-table-column label="库存 / 阈值" width="120">
        <template #default="{ row }">
          {{ row.quantity }} / {{ row.warnThreshold }} {{ row.unit }}
          <div v-if="(row.selfReserveQty ?? 0) > 0" class="muted stock-sub">
            自留 {{ row.selfReserveQty }} / 可调拨 {{ row.transferableQty ?? 0 }}
          </div>
        </template>
      </el-table-column>
      <el-table-column label="参考单价" width="90" align="right">
        <template #default="{ row }">
          {{ row.refPrice == null ? '—' : `${row.refPrice} 元` }}
        </template>
      </el-table-column>
      <el-table-column label="状态" width="76" align="center">
        <template #default="{ row }">
          <AppStatusTag :status="row.status === 0 ? '停用' : row.warn ? '预警' : '正常'" />
        </template>
      </el-table-column>
      <el-table-column prop="ownerName" label="负责人" width="90" />
      <el-table-column label="操作" width="140" fixed="right" align="center">
        <template #default="{ row }">
          <el-button v-if="canMaterialEdit" link type="primary" @click="emit('edit', row)"
            >编辑</el-button
          >
          <el-button
            v-if="canStockIn && row.status !== 0"
            link
            type="success"
            @click="emit('stockIn', row)"
            >入库</el-button
          >
          <el-dropdown trigger="click">
            <el-button link type="primary"
              >更多<el-icon aria-hidden="true"><ArrowDown /></el-icon></el-button
            >
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item
                  v-if="canStockOut && row.status !== 0"
                  @click="emit('stockOut', row)"
                  >出库</el-dropdown-item
                >
                <el-dropdown-item
                  @click="emit('attachments', row)"
                  >附件</el-dropdown-item
                >
                <el-dropdown-item
                  v-if="canTransferCreate && row.status !== 0"
                  @click="emit('transfer', row)"
                  >调拨</el-dropdown-item
                >
                <el-dropdown-item v-if="canMaterialDelete" divided @click="emit('remove', row)"
                  >删除</el-dropdown-item
                >
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </template>
      </el-table-column>
    </el-table>
  </div>
  <AppPagination
    v-model:page="pageModel"
    v-model:page-size="pageSizeModel"
    :total="materials.length"
  />
</template>

<style scoped>
.tab-filter {
  flex: 0 0 auto;
  margin-bottom: 10px;
}
.pane-table {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
}
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.expire-tag {
  margin-left: 6px;
}
.stock-sub {
  line-height: 1.4;
}
</style>
