<script setup lang="ts">
import { computed } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import { deleteStockCheck } from '@/api/resource'
import type { ResourceStockCheck } from '@/types/resource'
import { checkStatusLabel, statusTag } from '@/composables/useResourceMaterialsDisplay'
import { useResourceMaterialsPermissions } from '@/composables/useResourceMaterialsPermissions'
import { useResourceMaterialsRowLock } from '@/composables/useResourceMaterialsRowLock'

/** 盘点页签：筛选栏 + 盘点单表格 + 删除废单操作 */
const props = defineProps<{
  checks: ResourceStockCheck[]
  checkStatus: string
  refreshChecks: () => Promise<void>
}>()

const emit = defineEmits<{
  'update:checkStatus': [value: string]
  search: []
  detail: [row: ResourceStockCheck]
  draft: [row: ResourceStockCheck]
  audit: [row: ResourceStockCheck]
}>()

const { canCheckCreate, canCheckApprove } = useResourceMaterialsPermissions()
const { isBusy, withRowLock } = useResourceMaterialsRowLock()

const checkStatusModel = computed({
  get: () => props.checkStatus,
  set: (value: string) => emit('update:checkStatus', value),
})

function canDeleteCheck(row: ResourceStockCheck) {
  return (
    (canCheckCreate.value || canCheckApprove.value) &&
    ['DRAFT', 'REJECTED'].includes(row.status)
  )
}

async function handleDeleteCheck(row: ResourceStockCheck) {
  const confirmed = await ElMessageBox.confirm(
    `确认删除盘点单「${row.checkNo}」？`,
    '删除盘点单',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  const key = `check:delete:${row.checkId}`
  if (isBusy(key)) return
  await withRowLock(key, async () => {
    try {
      await deleteStockCheck(row.checkId)
      ElMessage.success('盘点单已删除')
      await props.refreshChecks()
    } catch {
      /* request 层提示 */
    }
  })
}
</script>

<template>
  <AppFilterBar
    class="tab-filter"
    actions-end
    show-actions
    :show-reset="false"
    @search="emit('search')"
  >
    <el-select
      v-model="checkStatusModel"
      placeholder="状态"
      clearable
      style="width: 150px"
      @change="emit('search')"
    >
      <el-option label="草稿" value="DRAFT" />
      <el-option label="差异待审批" value="DIFF_PENDING" />
      <el-option label="已调整" value="ADJUSTED" />
      <el-option label="已驳回" value="REJECTED" />
    </el-select>
  </AppFilterBar>
  <div class="pane-table">
    <el-table :data="checks" size="small" row-key="checkId" height="100%">
      <template #empty>
        <AppEmptyState compact description="暂无盘点单" />
      </template>
      <el-table-column prop="checkNo" label="盘点单" width="130" />
      <el-table-column prop="warehouseName" label="仓库" min-width="130" show-overflow-tooltip />
      <el-table-column prop="checkDate" label="盘点日期" width="110" />
      <el-table-column label="方法" width="70" align="center">
        <template #default="{ row }">
          {{ row.checkMethod === 'SAMPLE' ? '抽盘' : '全盘' }}
        </template>
      </el-table-column>
      <el-table-column prop="checker" label="盘点人" width="90" />
      <el-table-column label="负责人" width="90">
        <template #default="{ row }">{{ row.assignee || '—' }}</template>
      </el-table-column>
      <el-table-column label="结果" min-width="120">
        <template #default="{ row }"
          >共 {{ row.itemCount }} 项，差异 {{ row.diffCount }} 项</template
        >
      </el-table-column>
      <el-table-column label="状态" width="100" align="center">
        <template #default="{ row }">
          <AppStatusTag
            :status="row.status"
            :label="checkStatusLabel(row.status)"
            :type="statusTag(row.status)"
          />
        </template>
      </el-table-column>
      <el-table-column label="操作" width="200" fixed="right" align="center">
        <template #default="{ row }">
          <el-button link type="primary" @click="emit('detail', row)">详情与差异</el-button>
          <el-button
            v-if="canCheckCreate && (row.status === 'DRAFT' || row.status === 'CHECKING')"
            link
            type="primary"
            @click="emit('draft', row)"
            >填报提交</el-button
          >
          <el-button
            v-if="canCheckApprove && row.status === 'DIFF_PENDING'"
            link
            type="success"
            @click="emit('audit', row)"
            >审核</el-button
          >
          <el-button
            v-if="canDeleteCheck(row)"
            link
            type="danger"
            @click="handleDeleteCheck(row)"
            >删除</el-button
          >
        </template>
      </el-table-column>
    </el-table>
  </div>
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
</style>
