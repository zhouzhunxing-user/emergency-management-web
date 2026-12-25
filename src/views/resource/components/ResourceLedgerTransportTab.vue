<script setup lang="ts">
import { ArrowDown } from '@element-plus/icons-vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import type {
  ResourceWarehouse,
  TransportCompany,
  TransportDriver,
  TransportVehicle,
} from '@/types/resource'
import { auditLabel, vehicleStatusLabel } from '@/composables/useResourceLedgerDisplay'
import { warehouseLabel } from '@/composables/useResourceLedgerWarehouse'

const props = defineProps<{
  companies: TransportCompany[]
  vehicles: TransportVehicle[]
  drivers: TransportDriver[]
  allCompanies: TransportCompany[]
  allWarehouses: ResourceWarehouse[]
  canTransportEdit: boolean
  canTransportAudit: boolean
}>()

const transportTab = defineModel<'company' | 'vehicle' | 'driver'>('transportTab', { required: true })
const keyword = defineModel<string>('keyword', { required: true })
const auditStatus = defineModel<string>('auditStatus', { required: true })

const emit = defineEmits<{
  query: []
  editCompany: [row: TransportCompany]
  removeCompany: [row: TransportCompany]
  editVehicle: [row: TransportVehicle]
  removeVehicle: [row: TransportVehicle]
  editDriver: [row: TransportDriver]
  removeDriver: [row: TransportDriver]
  audit: [type: string, id: number, approved: boolean]
}>()

function companyName(id: number | null | undefined) {
  return (
    props.allCompanies.find((item) => item.companyId === id)?.companyName ||
    props.companies.find((item) => item.companyId === id)?.companyName ||
    '—'
  )
}
</script>

<template>
  <div class="tab-pane">
    <AppFilterBar class="tab-filter" actions-end show-actions :show-reset="false" @search="emit('query')">
      <el-input
        v-model="keyword"
        class="app-filter-keyword"
        placeholder="企业 / 车牌 / 驾驶员"
        clearable
        @keyup.enter="emit('query')"
      />
      <el-select v-model="auditStatus" placeholder="审核状态" clearable style="width: 150px">
        <el-option label="待审核" value="PENDING" />
        <el-option label="已审核" value="APPROVED" />
        <el-option label="已驳回" value="REJECTED" />
      </el-select>
    </AppFilterBar>
    <el-tabs v-model="transportTab">
      <el-tab-pane label="运输企业" name="company">
        <el-table :data="companies" size="small" row-key="companyId">
          <template #empty>
            <AppEmptyState compact description="暂无企业" />
          </template>
          <el-table-column prop="companyName" label="企业名称" min-width="170" show-overflow-tooltip />
          <el-table-column prop="companyType" label="企业类型" width="120" show-overflow-tooltip />
          <el-table-column prop="routes" label="固定班线" min-width="130" show-overflow-tooltip />
          <el-table-column prop="contact" label="联系人" width="90" />
          <el-table-column prop="phone" label="联系电话" width="120" />
          <el-table-column prop="vehicleCount" label="车辆" width="64" align="center" />
          <el-table-column prop="driverCount" label="驾驶员" width="70" align="center" />
          <el-table-column label="审核" width="90" align="center">
            <template #default="{ row }">
              <el-tooltip
                :disabled="!(row.auditStatus === 'REJECTED' && row.auditNote)"
                :content="`退回原因：${row.auditNote || ''}`"
                placement="top"
              >
                <AppStatusTag :status="row.auditStatus" :label="auditLabel(row.auditStatus)" />
              </el-tooltip>
              <div v-if="row.auditStatus === 'REJECTED' && row.auditNote" class="muted remark-line">
                {{ row.auditNote }}
              </div>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="140" fixed="right" align="center">
            <template #default="{ row }">
              <el-button v-if="canTransportEdit" link type="primary" @click="emit('editCompany', row)"
                >编辑</el-button
              >
              <el-button
                v-if="canTransportAudit && row.auditStatus === 'PENDING'"
                link
                type="success"
                @click="emit('audit', 'company', row.companyId, true)"
                >通过</el-button
              >
              <el-dropdown
                v-if="(canTransportAudit && row.auditStatus === 'PENDING') || canTransportEdit"
                trigger="click"
              >
                <el-button link type="primary">更多<el-icon aria-hidden="true"><ArrowDown /></el-icon></el-button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item
                      v-if="canTransportAudit && row.auditStatus === 'PENDING'"
                      @click="emit('audit', 'company', row.companyId, false)"
                      >退回</el-dropdown-item
                    >
                    <el-dropdown-item v-if="canTransportEdit" divided @click="emit('removeCompany', row)"
                      >删除</el-dropdown-item
                    >
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
      <el-tab-pane label="车辆" name="vehicle">
        <el-table :data="vehicles" size="small" row-key="vehicleId">
          <template #empty>
            <AppEmptyState compact description="暂无车辆" />
          </template>
          <el-table-column prop="plate" label="车牌" width="100" />
          <el-table-column prop="vehicleType" label="类型" min-width="100" show-overflow-tooltip />
          <el-table-column prop="capacity" label="载重/能力" width="90" />
          <el-table-column label="所属企业" min-width="120" show-overflow-tooltip>
            <template #default="{ row }">{{ companyName(row.companyId) }}</template>
          </el-table-column>
          <el-table-column label="挂载仓库" min-width="110" show-overflow-tooltip>
            <template #default="{ row }">{{ warehouseLabel(allWarehouses, row) }}</template>
          </el-table-column>
          <el-table-column prop="driver" label="驾驶员" width="80" />
          <el-table-column label="状态" width="80" align="center">
            <template #default="{ row }">{{ vehicleStatusLabel(row.vehicleStatus) }}</template>
          </el-table-column>
          <el-table-column prop="location" label="当前位置" min-width="100" show-overflow-tooltip />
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
              <el-button v-if="canTransportEdit" link type="primary" @click="emit('editVehicle', row)"
                >编辑</el-button
              >
              <el-button
                v-if="canTransportAudit && row.auditStatus === 'PENDING'"
                link
                type="success"
                @click="emit('audit', 'vehicle', row.vehicleId, true)"
                >通过</el-button
              >
              <el-dropdown
                v-if="(canTransportAudit && row.auditStatus === 'PENDING') || canTransportEdit"
                trigger="click"
              >
                <el-button link type="primary">更多<el-icon aria-hidden="true"><ArrowDown /></el-icon></el-button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item
                      v-if="canTransportAudit && row.auditStatus === 'PENDING'"
                      @click="emit('audit', 'vehicle', row.vehicleId, false)"
                      >退回</el-dropdown-item
                    >
                    <el-dropdown-item v-if="canTransportEdit" divided @click="emit('removeVehicle', row)"
                      >删除</el-dropdown-item
                    >
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
      <el-tab-pane label="驾驶员" name="driver">
        <el-table :data="drivers" size="small" row-key="driverId">
          <template #empty>
            <AppEmptyState compact description="暂无驾驶员" />
          </template>
          <el-table-column prop="driverName" label="姓名" width="90" />
          <el-table-column label="所属企业" min-width="150" show-overflow-tooltip>
            <template #default="{ row }">{{ companyName(row.companyId) }}</template>
          </el-table-column>
          <el-table-column prop="phone" label="联系电话" width="120" />
          <el-table-column prop="licenseType" label="准驾" width="64" align="center" />
          <el-table-column prop="skillType" label="技能分类" width="110" show-overflow-tooltip />
          <el-table-column prop="licenseExpire" label="驾驶证有效期" width="120" />
          <el-table-column prop="trips" label="出勤" width="60" align="center" />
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
              <el-button v-if="canTransportEdit" link type="primary" @click="emit('editDriver', row)"
                >编辑</el-button
              >
              <el-button
                v-if="canTransportAudit && row.auditStatus === 'PENDING'"
                link
                type="success"
                @click="emit('audit', 'driver', row.driverId, true)"
                >通过</el-button
              >
              <el-dropdown
                v-if="(canTransportAudit && row.auditStatus === 'PENDING') || canTransportEdit"
                trigger="click"
              >
                <el-button link type="primary">更多<el-icon aria-hidden="true"><ArrowDown /></el-icon></el-button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item
                      v-if="canTransportAudit && row.auditStatus === 'PENDING'"
                      @click="emit('audit', 'driver', row.driverId, false)"
                      >退回</el-dropdown-item
                    >
                    <el-dropdown-item v-if="canTransportEdit" divided @click="emit('removeDriver', row)"
                      >删除</el-dropdown-item
                    >
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
    </el-tabs>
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
