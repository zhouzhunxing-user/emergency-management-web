<script setup lang="ts">
import { computed } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowDown } from '@element-plus/icons-vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import {
  approveTransfer,
  cancelTransfer,
  outboundTransfer,
  rejectTransferOutbound,
  returnTransfer,
  signTransfer,
} from '@/api/resource'
import type { ResourceTransfer } from '@/types/resource'
import {
  priorityLabel,
  statusTag,
  transferScopeLabel,
  transferScopeTag,
  transferStatusLabel,
} from '@/composables/useResourceMaterialsDisplay'
import { useResourceMaterialsPermissions } from '@/composables/useResourceMaterialsPermissions'
import { useResourceMaterialsRowLock } from '@/composables/useResourceMaterialsRowLock'

/** 调拨页签：筛选栏 + 调拨单表格 + 行级审批/出库/签收/归还操作 */
const props = defineProps<{
  transfers: ResourceTransfer[]
  transferStatus: string
  transferScope: string
  transferKeyword: string
  refreshTransfers: () => Promise<void>
  refreshStock: () => Promise<void>
}>()

const emit = defineEmits<{
  'update:transferStatus': [value: string]
  'update:transferScope': [value: string]
  'update:transferKeyword': [value: string]
  search: []
  progress: [row: ResourceTransfer]
  sign: [row: ResourceTransfer]
}>()

const {
  currentOrgId,
  currentUserId,
  canTransferCreate,
  canTransferApprove,
  canTransferOutbound,
  canTransferSign,
  canTransferReturn,
} = useResourceMaterialsPermissions()
const { isBusy, withRowLock } = useResourceMaterialsRowLock()

const transferStatusModel = computed({
  get: () => props.transferStatus,
  set: (value: string) => emit('update:transferStatus', value),
})
const transferScopeModel = computed({
  get: () => props.transferScope,
  set: (value: string) => emit('update:transferScope', value),
})
const transferKeywordModel = computed({
  get: () => props.transferKeyword,
  set: (value: string) => emit('update:transferKeyword', value),
})

function isFromOrg(row: ResourceTransfer) {
  return row.fromOrgId === currentOrgId.value
}
function isToOrg(row: ResourceTransfer) {
  return row.toOrgId === currentOrgId.value
}
function canCancelTransfer(row: ResourceTransfer) {
  if (row.status === 'PENDING') {
    const fromOperator =
      (canTransferCreate.value || canTransferApprove.value || canTransferOutbound.value) &&
      isFromOrg(row)
    const inboundApplicant =
      canTransferCreate.value &&
      isToOrg(row) &&
      row.applicantId != null &&
      row.applicantId === currentUserId.value
    return fromOperator || inboundApplicant
  }
  return (
    row.status === 'APPROVED' &&
    (canTransferCreate.value || canTransferApprove.value || canTransferOutbound.value) &&
    isFromOrg(row)
  )
}

/** 是否为入库去向：新单按 targetType，未带去向的老跨机构单兼容按入库处理 */
function isWarehouseTarget(row: ResourceTransfer) {
  return row.targetType === 'WAREHOUSE' || (row.targetType == null && row.fromOrgId !== row.toOrgId)
}

/** 行操作超出外露上限的其余动作是否可用（决定是否显示「更多」） */
function hasMoreActions(row: ResourceTransfer) {
  return (
    (canTransferApprove.value && row.status === 'PENDING' && isFromOrg(row)) ||
    (canTransferOutbound.value && row.status === 'APPROVED' && isFromOrg(row)) ||
    canCancelTransfer(row) ||
    (canTransferSign.value && row.status === 'OUTBOUND' && isToOrg(row)) ||
    (row.status === 'OUTBOUND' &&
      ((canTransferSign.value && isToOrg(row)) || (canTransferOutbound.value && isFromOrg(row)))) ||
    (canTransferReturn.value && row.status === 'SIGNED' && isToOrg(row) && row.returnable === 1)
  )
}

async function approveTransferRow(row: ResourceTransfer, approved: boolean) {
  let reason = ''
  if (!approved) {
    const result = await ElMessageBox.prompt('请填写驳回原因', '驳回调拨申请', {
      inputValidator: (value) => (value?.trim() ? true : '请填写原因'),
    }).catch(() => undefined)
    if (!result) return
    reason = result.value.trim()
  }
  const key = `transfer:${row.transferId}`
  if (isBusy(key)) return
  await withRowLock(key, async () => {
    try {
      await approveTransfer(row.transferId, { approved, remark: reason })
      ElMessage.success(approved ? '调拨已审批通过' : '已驳回')
      await props.refreshTransfers()
    } catch {
      /* request 层提示 */
    }
  })
}

async function doOutbound(row: ResourceTransfer) {
  const confirmed = await ElMessageBox.confirm(`确认出库「${row.materialName}」？库存将扣减。`, '调拨出库', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  const key = `transfer:${row.transferId}`
  if (isBusy(key)) return
  await withRowLock(key, async () => {
    try {
      await outboundTransfer(row.transferId)
      ElMessage.success('已出库，等待调入方签收')
      await props.refreshStock()
    } catch {
      /* request 层提示 */
    }
  })
}

async function doCancelTransfer(row: ResourceTransfer) {
  const result = await ElMessageBox.prompt('请填写取消原因（可选）', '取消调拨申请', {
    confirmButtonText: '确认取消',
    inputPlaceholder: '如 需求变更 / 改由其他仓库供应',
  }).catch(() => undefined)
  if (!result) return
  const key = `transfer:${row.transferId}`
  if (isBusy(key)) return
  await withRowLock(key, async () => {
    try {
      await cancelTransfer(row.transferId, result.value?.trim() || undefined)
      ElMessage.success('调拨单已取消')
      await props.refreshTransfers()
    } catch {
      /* request 层提示 */
    }
  })
}

async function doRejectOutbound(row: ResourceTransfer) {
  const result = await ElMessageBox.prompt('请填写拒收或退回原因（调出方库存将自动回滚）', '拒收/退回出库', {
    inputValidator: (value) => (value?.trim() ? true : '请填写拒收/退回原因'),
    confirmButtonText: '确认退回并回滚库存',
  }).catch(() => undefined)
  if (!result) return
  const key = `transfer:${row.transferId}`
  if (isBusy(key)) return
  await withRowLock(key, async () => {
    try {
      await rejectTransferOutbound(row.transferId, result.value.trim())
      ElMessage.success('已退回出库，调出方库存已回滚')
      await props.refreshStock()
    } catch {
      /* request 层提示 */
    }
  })
}

async function doSign(row: ResourceTransfer) {
  if (!isWarehouseTarget(row)) {
    const confirmed = await ElMessageBox.confirm(
      `确认「${row.materialName} ${row.quantity}${row.unit || ''}」已送达「${row.toLocation}」并完成现场签收？（现场直供，不入仓库台账）`,
      '现场签收',
      { type: 'warning' },
    ).catch(() => false)
    if (!confirmed) return
    const key = `transfer:${row.transferId}`
    if (isBusy(key)) return
    await withRowLock(key, async () => {
      try {
        await signTransfer(row.transferId)
        ElMessage.success('已现场签收')
        await props.refreshStock()
      } catch {
        /* request 层提示 */
      }
    })
    return
  }
  emit('sign', row)
}

async function doReturn(row: ResourceTransfer) {
  const message = isWarehouseTarget(row)
    ? '确认归还？调入方库存将扣回，调出方库存恢复。'
    : '确认归还？本次为现场直供未入库，归还后将直接恢复调出方库存。'
  const confirmed = await ElMessageBox.confirm(message, '调拨归还', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  const key = `transfer:${row.transferId}`
  if (isBusy(key)) return
  await withRowLock(key, async () => {
    try {
      await returnTransfer(row.transferId)
      ElMessage.success('已归还')
      await props.refreshStock()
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
    <el-select v-model="transferStatusModel" placeholder="状态" clearable style="width: 150px">
      <el-option label="待审批" value="PENDING" />
      <el-option label="已审批" value="APPROVED" />
      <el-option label="已出库" value="OUTBOUND" />
      <el-option label="已签收" value="SIGNED" />
      <el-option label="已归还" value="RETURNED" />
      <el-option label="已驳回" value="REJECTED" />
      <el-option label="已取消" value="CANCELLED" />
    </el-select>
    <el-select
      v-model="transferScopeModel"
      placeholder="调拨类型"
      clearable
      style="width: 150px"
      @change="emit('search')"
    >
      <el-option label="本机构内" value="INTERNAL" />
      <el-option label="跨机构调出" value="CROSS_OUT" />
      <el-option label="跨机构调入" value="CROSS_IN" />
    </el-select>
    <el-input
      v-model="transferKeywordModel"
      class="app-filter-keyword"
      placeholder="调拨单 / 物资 / 位置"
      clearable
      @keyup.enter="emit('search')"
    />
  </AppFilterBar>
  <div class="pane-table">
    <el-table :data="transfers" size="small" row-key="transferId" height="100%">
      <template #empty>
        <AppEmptyState compact description="暂无调拨单" />
      </template>
      <el-table-column prop="transferNo" label="调拨单" width="120" show-overflow-tooltip />
      <el-table-column label="类型" width="96" align="center">
        <template #default="{ row }">
          <el-tag :type="transferScopeTag(row.transferScope)" size="small">{{
            transferScopeLabel(row.transferScope)
          }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="物资 / 数量" min-width="120">
        <template #default="{ row }"
          >{{ row.materialName }} {{ row.quantity }}{{ row.unit }}</template
        >
      </el-table-column>
      <el-table-column label="调出 → 调入" min-width="180">
        <template #default="{ row }">
          <div>{{ row.fromOrgName }} → {{ row.toOrgName }}</div>
          <div class="muted transfer-location">
            <span>{{ row.fromLocation || row.fromWarehouseName || '未标来源' }} →</span>
            <el-tag
              size="small"
              :type="row.targetType === 'WAREHOUSE' ? 'success' : 'info'"
              class="transfer-target-tag"
              >{{ row.targetType === 'WAREHOUSE' ? '仓库' : '地点' }}</el-tag
            >
            <span>{{ row.toLocation }}</span>
          </div>
        </template>
      </el-table-column>
      <el-table-column label="关联事件" width="110" show-overflow-tooltip>
        <template #default="{ row }">{{ row.eventNo || '—' }}</template>
      </el-table-column>
      <el-table-column label="优先级" width="64" align="center">
        <template #default="{ row }">{{ priorityLabel(row.priority) }}</template>
      </el-table-column>
      <el-table-column prop="applicant" label="申请人" width="76" />
      <el-table-column label="状态" width="86" align="center">
        <template #default="{ row }">
          <AppStatusTag
            :status="row.status"
            :label="transferStatusLabel(row.status)"
            :type="statusTag(row.status)"
          />
        </template>
      </el-table-column>
      <el-table-column label="操作" width="140" fixed="right" align="center">
        <template #default="{ row }">
          <el-button link type="primary" @click="emit('progress', row)">进度</el-button>
          <el-button
            v-if="canTransferApprove && row.status === 'PENDING' && isFromOrg(row)"
            link
            type="success"
            @click="approveTransferRow(row, true)"
            >通过</el-button
          >
          <el-dropdown v-if="hasMoreActions(row)" trigger="click">
            <el-button link type="primary"
              >更多<el-icon aria-hidden="true"><ArrowDown /></el-icon></el-button
            >
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item
                  v-if="canTransferApprove && row.status === 'PENDING' && isFromOrg(row)"
                  @click="approveTransferRow(row, false)"
                  >驳回</el-dropdown-item
                >
                <el-dropdown-item
                  v-if="canTransferOutbound && row.status === 'APPROVED' && isFromOrg(row)"
                  @click="doOutbound(row)"
                  >出库</el-dropdown-item
                >
                <el-dropdown-item v-if="canCancelTransfer(row)" @click="doCancelTransfer(row)"
                  >取消</el-dropdown-item
                >
                <el-dropdown-item
                  v-if="canTransferSign && row.status === 'OUTBOUND' && isToOrg(row)"
                  @click="doSign(row)"
                  >签收</el-dropdown-item
                >
                <el-dropdown-item
                  v-if="
                    row.status === 'OUTBOUND' &&
                    ((canTransferSign && isToOrg(row)) || (canTransferOutbound && isFromOrg(row)))
                  "
                  @click="doRejectOutbound(row)"
                  >拒收退回</el-dropdown-item
                >
                <el-dropdown-item
                  v-if="
                    canTransferReturn &&
                    row.status === 'SIGNED' &&
                    isToOrg(row) &&
                    row.returnable === 1
                  "
                  @click="doReturn(row)"
                  >归还</el-dropdown-item
                >
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <span v-if="row.status === 'REJECTED' || row.status === 'CANCELLED'" class="muted">{{
            row.rejectReason || (row.status === 'CANCELLED' ? '已取消' : '已驳回')
          }}</span>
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
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
.transfer-location {
  display: flex;
  align-items: center;
  gap: 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.transfer-target-tag {
  flex: none;
}
</style>
