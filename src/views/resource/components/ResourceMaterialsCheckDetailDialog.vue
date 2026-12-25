<script setup lang="ts">
import { ref } from 'vue'
import { exportCheckDiff, getStockCheckDetail } from '@/api/resource'
import AppApprovalPanel from '@/components/common/AppApprovalPanel.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import type { ResourceStockCheck, ResourceStockCheckItem } from '@/types/resource'
import { downloadBlob } from '@/utils/download'
import { checkStatusLabel } from '@/composables/useResourceMaterialsDisplay'
import { useResourceMaterialsPermissions } from '@/composables/useResourceMaterialsPermissions'

/** 盘点明细弹窗：明细查看、差异导出与审批进度面板 */
defineProps<{
  modelValue: boolean
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  changed: [checkId: number]
}>()

const { readOnly, canMaterialExport } = useResourceMaterialsPermissions()
const checkDetail = ref<{ check: ResourceStockCheck; items: ResourceStockCheckItem[] }>()

async function open(row: ResourceStockCheck) {
  try {
    checkDetail.value = await getStockCheckDetail(row.checkId)
    emit('update:modelValue', true)
  } catch {
    /* request 层提示 */
  }
}

function onCheckApprovalChanged() {
  const checkId = checkDetail.value?.check.checkId
  if (checkId) emit('changed', checkId)
}

async function exportReportCsv() {
  const checkId = checkDetail.value?.check.checkId
  if (!checkId) return
  try {
    downloadBlob(await exportCheckDiff(checkId), '盘点差异.csv')
  } catch {
    /* request 层提示 */
  }
}

defineExpose({ open })
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    title="盘点明细"
    width="640px"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <template v-if="checkDetail">
      <el-descriptions :column="2" border size="small">
        <el-descriptions-item label="盘点单">{{ checkDetail.check.checkNo }}</el-descriptions-item>
        <el-descriptions-item label="仓库">{{ checkDetail.check.warehouseName }}</el-descriptions-item>
        <el-descriptions-item label="盘点人">{{ checkDetail.check.checker }}</el-descriptions-item>
        <el-descriptions-item label="方法 / 负责人">
          {{ checkDetail.check.checkMethod === 'SAMPLE' ? '抽盘' : '全盘' }} /
          {{ checkDetail.check.assignee || '—' }}
        </el-descriptions-item>
        <el-descriptions-item label="状态">{{ checkStatusLabel(checkDetail.check.status) }}</el-descriptions-item>
      </el-descriptions>
      <el-table :data="checkDetail.items" size="small" class="check-table">
        <template #empty>
          <AppEmptyState compact description="暂无盘点明细" />
        </template>
        <el-table-column prop="materialName" label="物资" min-width="160" />
        <el-table-column prop="bookQty" label="账面" width="90" align="right" />
        <el-table-column prop="realQty" label="实盘" width="90" align="right" />
        <el-table-column prop="diffQty" label="差异" width="90" align="right" />
        <el-table-column prop="unit" label="单位" width="70" />
      </el-table>
      <div class="approval-block">
        <AppApprovalPanel
          biz-type="STOCK_CHECK"
          :biz-id="checkDetail.check.checkId"
          :show-actions="!readOnly"
          @changed="onCheckApprovalChanged"
        />
      </div>
    </template>
    <template #footer>
      <el-button @click="emit('update:modelValue', false)">关闭</el-button>
      <el-button v-if="canMaterialExport && checkDetail" type="primary" plain @click="exportReportCsv">导出差异</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.check-table {
  margin-top: 12px;
}
.approval-block {
  margin-top: 12px;
}
</style>
