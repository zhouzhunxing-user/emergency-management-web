<script setup lang="ts">
import { computed } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import { cancelStockMove, deleteStockMove } from '@/api/resource'
import { formatDateTime } from '@/utils/format'
import type { ResourceStockMove } from '@/types/resource'
import { moveStatusLabel, statusTag } from '@/composables/useResourceMaterialsDisplay'
import { useResourceMaterialsPermissions } from '@/composables/useResourceMaterialsPermissions'
import { useResourceMaterialsRowLock } from '@/composables/useResourceMaterialsRowLock'

/** 出入库页签：筛选栏 + 出入库单表格（行操作交由父页面处理） */
const props = defineProps<{
  moves: ResourceStockMove[]
  moveType: string
  moveStatus: string
  moveKeyword: string
  highlightMoveId?: number
  materialName: (id: number | null | undefined) => string
  refreshMoves: () => Promise<void>
}>()

const emit = defineEmits<{
  'update:moveType': [value: string]
  'update:moveStatus': [value: string]
  'update:moveKeyword': [value: string]
  search: []
  stockIn: []
  stockOut: []
  attachments: [row: ResourceStockMove]
  audit: [row: ResourceStockMove]
}>()

const {
  readOnly,
  canStockIn,
  canStockOut,
  canStockApprove,
  currentUserId,
} = useResourceMaterialsPermissions()
const { isBusy, withRowLock } = useResourceMaterialsRowLock()

const moveTypeModel = computed({
  get: () => props.moveType,
  set: (value: string) => emit('update:moveType', value),
})
const moveStatusModel = computed({
  get: () => props.moveStatus,
  set: (value: string) => emit('update:moveStatus', value),
})
const moveKeywordModel = computed({
  get: () => props.moveKeyword,
  set: (value: string) => emit('update:moveKeyword', value),
})

/** 审批中心按 moveId 跳转时高亮目标行 */
function moveRowClassName({ row }: { row: ResourceStockMove }) {
  return props.highlightMoveId != null && row.moveId === props.highlightMoveId ? 'row-highlight' : ''
}

function canCancelMove(row: ResourceStockMove) {
  if (readOnly.value || row.status !== 'PENDING') return false
  if (canStockApprove.value) return true
  return (
    (canStockIn.value || canStockOut.value) &&
    row.applicantId != null &&
    row.applicantId === currentUserId.value
  )
}

function canDeleteMove(row: ResourceStockMove) {
  if (readOnly.value || !['REJECTED', 'CANCELLED'].includes(row.status)) return false
  if (canStockApprove.value) return true
  return (
    (canStockIn.value || canStockOut.value) &&
    row.applicantId != null &&
    row.applicantId === currentUserId.value
  )
}

async function handleCancelMove(row: ResourceStockMove) {
  const result = await ElMessageBox.prompt(
    `确认撤回出入库单「${row.moveNo}」？撤回后不扣减/不增加库存。`,
    '撤回出入库单',
    {
      inputPlaceholder: '撤回原因（可选）',
      confirmButtonText: '确认撤回',
      cancelButtonText: '取消',
      type: 'warning',
    },
  ).catch(() => undefined)
  if (!result) return
  const key = `move:cancel:${row.moveId}`
  if (isBusy(key)) return
  await withRowLock(key, async () => {
    try {
      await cancelStockMove(row.moveId, result.value?.trim() || undefined)
      ElMessage.success('出入库单已撤回')
      await props.refreshMoves()
    } catch {
      /* request 层提示 */
    }
  })
}

async function handleDeleteMove(row: ResourceStockMove) {
  const confirmed = await ElMessageBox.confirm(
    `确认删除废单「${row.moveNo}」？删除后不再在列表中显示。`,
    '删除出入库单',
    { type: 'warning' },
  ).catch(() => false)
  if (!confirmed) return
  const key = `move:delete:${row.moveId}`
  if (isBusy(key)) return
  await withRowLock(key, async () => {
    try {
      await deleteStockMove(row.moveId)
      ElMessage.success('已删除')
      await props.refreshMoves()
    } catch {
      /* request 层提示 */
    }
  })
}
</script>

<template>
  <AppFilterBar class="tab-filter" actions-end>
    <el-select v-model="moveTypeModel" placeholder="类型" clearable style="width: 150px">
      <el-option label="入库" value="IN" />
      <el-option label="出库" value="OUT" />
      <el-option label="盘点调账" value="CHECK" />
    </el-select>
    <el-select v-model="moveStatusModel" placeholder="状态" clearable style="width: 150px">
      <el-option label="待审批" value="PENDING" />
      <el-option label="已验收" value="ACCEPTED" />
      <el-option label="已驳回" value="REJECTED" />
      <el-option label="已撤回" value="CANCELLED" />
    </el-select>
    <el-input
      v-model="moveKeywordModel"
      class="app-filter-keyword"
      placeholder="单号 / 物资"
      clearable
      @keyup.enter="emit('search')"
    />
    <template #actions>
      <el-button type="primary" :icon="Search" @click="emit('search')">查询</el-button>
      <el-button v-if="canStockIn" type="success" plain @click="emit('stockIn')"
        >物资入库</el-button
      >
      <el-button v-if="canStockOut" type="warning" plain @click="emit('stockOut')"
        >物资出库</el-button
      >
    </template>
  </AppFilterBar>
  <div class="pane-table">
    <el-table
      :data="moves"
      size="small"
      row-key="moveId"
      height="100%"
      :row-class-name="moveRowClassName"
    >
      <template #empty>
        <AppEmptyState compact description="暂无出入库单" />
      </template>
      <el-table-column prop="moveNo" label="单号" width="110" show-overflow-tooltip />
      <el-table-column label="类型" width="64" align="center">
        <template #default="{ row }">
          <el-tag
            :type="row.moveType === 'IN' ? 'success' : row.moveType === 'OUT' ? 'warning' : 'info'"
            size="small"
            >{{ row.moveType === 'IN' ? '入库' : row.moveType === 'OUT' ? '出库' : '盘点' }}</el-tag
          >
        </template>
      </el-table-column>
      <el-table-column label="物资" min-width="120">
        <template #default="{ row }"
          >{{ row.materialName || materialName(row.materialId) }} {{ row.quantity
          }}{{ row.unit || '' }}</template
        >
      </el-table-column>
      <el-table-column prop="warehouseName" label="仓库" min-width="110" show-overflow-tooltip />
      <el-table-column label="关联事件" width="110" show-overflow-tooltip>
        <template #default="{ row }">{{ row.eventNo || '—' }}</template>
      </el-table-column>
      <el-table-column prop="operator" label="经办人" width="76" />
      <el-table-column label="时间" width="130">
        <template #default="{ row }">{{ formatDateTime(row.moveTime) }}</template>
      </el-table-column>
      <el-table-column prop="note" label="备注" min-width="100" show-overflow-tooltip>
        <template #default="{ row }">{{ row.note || '—' }}</template>
      </el-table-column>
      <el-table-column label="状态" width="84" align="center">
        <template #default="{ row }">
          <AppStatusTag
            :status="row.status"
            :label="moveStatusLabel(row.status)"
            :type="statusTag(row.status)"
          />
        </template>
      </el-table-column>
      <el-table-column label="操作" width="136" fixed="right" align="center">
        <template #default="{ row }">
          <el-button link type="primary" @click="emit('attachments', row)">附件</el-button>
          <el-button
            v-if="canStockApprove && row.status === 'PENDING'"
            link
            type="success"
            @click="emit('audit', row)"
            >审核</el-button
          >
          <el-button
            v-if="canCancelMove(row)"
            link
            type="warning"
            @click="handleCancelMove(row)"
            >撤回</el-button
          >
          <el-button
            v-if="canDeleteMove(row)"
            link
            type="danger"
            @click="handleDeleteMove(row)"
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
