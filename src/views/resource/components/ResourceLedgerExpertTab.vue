<script setup lang="ts">
import { ArrowDown } from '@element-plus/icons-vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import type { EmergencyExpert, ResourceWarehouse } from '@/types/resource'
import { auditLabel } from '@/composables/useResourceLedgerDisplay'
import { warehouseLabel } from '@/composables/useResourceLedgerWarehouse'

defineProps<{
  experts: EmergencyExpert[]
  total: number
  allWarehouses: ResourceWarehouse[]
  canExpertEdit: boolean
  canExpertAudit: boolean
  canExpertDelete: boolean
}>()

const keyword = defineModel<string>('keyword', { required: true })
const field = defineModel<string>('field', { required: true })
const auditStatus = defineModel<string>('auditStatus', { required: true })
const page = defineModel<number>('page', { required: true })
const pageSize = defineModel<number>('pageSize', { required: true })

const emit = defineEmits<{
  query: []
  pageChange: []
  edit: [row: EmergencyExpert]
  audit: [type: string, id: number, approved: boolean]
  remove: [row: EmergencyExpert]
}>()
</script>

<template>
  <div class="tab-pane">
    <AppFilterBar class="tab-filter" actions-end show-actions :show-reset="false" @search="emit('query')">
      <el-input
        v-model="keyword"
        class="app-filter-keyword"
        placeholder="姓名 / 单位 / 领域 / 特长"
        clearable
        @keyup.enter="emit('query')"
      />
      <el-input v-model="field" placeholder="专业领域" clearable />
      <el-select v-model="auditStatus" placeholder="审核状态" clearable style="width: 150px">
        <el-option label="待审核" value="PENDING" />
        <el-option label="已审核" value="APPROVED" />
        <el-option label="已驳回" value="REJECTED" />
      </el-select>
    </AppFilterBar>
    <el-table :data="experts" size="small" row-key="expertId">
      <template #empty>
        <AppEmptyState compact description="暂无专家" />
      </template>
      <el-table-column prop="expertName" label="姓名" width="90" />
      <el-table-column prop="unit" label="所属单位" min-width="130" show-overflow-tooltip />
      <el-table-column label="挂载仓库" min-width="130" show-overflow-tooltip>
        <template #default="{ row }">{{ warehouseLabel(allWarehouses, row) }}</template>
      </el-table-column>
      <el-table-column prop="field" label="专业领域" width="120" show-overflow-tooltip />
      <el-table-column prop="specialties" label="专业特长" min-width="150" show-overflow-tooltip />
      <el-table-column prop="phone" label="联系方式" width="120" />
      <el-table-column label="审核" width="90" align="center">
        <template #default="{ row }">
          <el-tooltip
            :disabled="!(row.auditStatus === 'REJECTED' && row.auditRemark)"
            :content="`退回原因：${row.auditRemark || ''}`"
            placement="top"
          >
            <AppStatusTag :status="row.auditStatus" :label="auditLabel(row.auditStatus)" />
          </el-tooltip>
          <div v-if="row.auditStatus === 'REJECTED' && row.auditRemark" class="muted remark-line">
            {{ row.auditRemark }}
          </div>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="140" fixed="right" align="center">
        <template #default="{ row }">
          <el-button v-if="canExpertEdit" link type="primary" @click="emit('edit', row)">编辑</el-button>
          <el-button
            v-if="canExpertAudit && row.auditStatus === 'PENDING'"
            link
            type="success"
            @click="emit('audit', 'expert', row.expertId, true)"
            >通过</el-button
          >
          <el-dropdown
            v-if="(canExpertAudit && row.auditStatus === 'PENDING') || canExpertDelete"
            trigger="click"
          >
            <el-button link type="primary">更多<el-icon aria-hidden="true"><ArrowDown /></el-icon></el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item
                  v-if="canExpertAudit && row.auditStatus === 'PENDING'"
                  @click="emit('audit', 'expert', row.expertId, false)"
                  >退回</el-dropdown-item
                >
                <el-dropdown-item v-if="canExpertDelete" divided @click="emit('remove', row)"
                  >删除</el-dropdown-item
                >
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </template>
      </el-table-column>
    </el-table>
    <AppPagination
      v-model:page="page"
      v-model:page-size="pageSize"
      :total="total"
      @change="emit('pageChange')"
    />
  </div>
</template>

<style scoped>
.tab-filter {
  margin-bottom: 12px;
}
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.remark-line {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 88px;
  margin-top: 2px;
}
</style>
