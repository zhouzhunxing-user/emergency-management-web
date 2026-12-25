<script setup lang="ts">
import { ArrowDown, Plus } from '@element-plus/icons-vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import type { EmergencyOrg, EmergencyOrgLink, ResourceWarehouse } from '@/types/resource'
import { auditLabel } from '@/composables/useResourceLedgerDisplay'
import { warehouseLabel } from '@/composables/useResourceLedgerWarehouse'

defineProps<{
  orgs: EmergencyOrg[]
  pagedOrgs: EmergencyOrg[]
  loading: boolean
  orgTypes: string[]
  orgLinks: EmergencyOrgLink[]
  allWarehouses: ResourceWarehouse[]
  canOrgEdit: boolean
  canOrgAudit: boolean
  canOrgDelete: boolean
  canOrgLink: boolean
}>()

const keyword = defineModel<string>('keyword', { required: true })
const orgType = defineModel<string>('orgType', { required: true })
const auditStatus = defineModel<string>('auditStatus', { required: true })
const page = defineModel<number>('page', { required: true })
const pageSize = defineModel<number>('pageSize', { required: true })

const emit = defineEmits<{
  query: []
  reset: []
  edit: [row: EmergencyOrg]
  audit: [type: string, id: number, approved: boolean]
  remove: [row: EmergencyOrg]
  createLink: []
  editLink: [row: EmergencyOrgLink]
  removeLink: [row: EmergencyOrgLink]
}>()
</script>

<template>
  <div class="tab-pane">
    <AppFilterBar class="tab-filter" actions-end show-actions @search="emit('query')" @reset="emit('reset')">
      <el-input
        v-model="keyword"
        class="app-filter-keyword"
        placeholder="机构名称 / 负责人 / 职能"
        clearable
        @keyup.enter="emit('query')"
      />
      <el-select v-model="orgType" placeholder="机构类型" clearable style="width: 150px">
        <el-option v-for="item in orgTypes" :key="item" :label="item" :value="item" />
      </el-select>
      <el-select v-model="auditStatus" placeholder="审核状态" clearable style="width: 150px">
        <el-option label="待审核" value="PENDING" />
        <el-option label="已审核" value="APPROVED" />
        <el-option label="已驳回" value="REJECTED" />
      </el-select>
    </AppFilterBar>
    <el-table v-loading="loading" :data="pagedOrgs" size="small" row-key="emergencyOrgId">
      <template #empty>
        <AppEmptyState compact description="暂无机构" />
      </template>
      <el-table-column prop="orgName" label="机构名称" min-width="170" show-overflow-tooltip />
      <el-table-column prop="orgType" label="类型" width="90" />
      <el-table-column prop="leader" label="负责人" width="110" show-overflow-tooltip>
        <template #default="{ row }">{{ row.leader || '—' }} {{ row.leaderTitle || '' }}</template>
      </el-table-column>
      <el-table-column prop="phone" label="联系电话" width="120" />
      <el-table-column label="挂载仓库" min-width="140" show-overflow-tooltip>
        <template #default="{ row }">{{ warehouseLabel(allWarehouses, row) }}</template>
      </el-table-column>
      <el-table-column prop="duties" label="职能与覆盖" min-width="160" show-overflow-tooltip>
        <template #default="{ row }">
          {{ row.duties || '—' }}<span class="muted">｜{{ row.coverage || '—' }}</span>
        </template>
      </el-table-column>
      <el-table-column label="审核" width="90" align="center" fixed="right">
        <template #default="{ row }">
          <el-tooltip
            :disabled="!(row.auditStatus === 'REJECTED' && row.auditRemark)"
            :content="`退回原因：${row.auditRemark || ''}`"
            placement="top"
          >
            <AppStatusTag :status="auditLabel(row.auditStatus)" />
          </el-tooltip>
          <div v-if="row.auditStatus === 'REJECTED' && row.auditRemark" class="muted remark-line">
            {{ row.auditRemark }}
          </div>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="150" fixed="right" align="center">
        <template #default="{ row }">
          <el-button v-if="canOrgEdit" link type="primary" @click="emit('edit', row)">编辑</el-button>
          <el-button
            v-if="canOrgAudit && row.auditStatus === 'PENDING'"
            link
            type="success"
            @click="emit('audit', 'org', row.emergencyOrgId, true)"
            >通过</el-button
          >
          <el-dropdown
            v-if="(canOrgAudit && row.auditStatus === 'PENDING') || canOrgDelete"
            trigger="click"
          >
            <el-button link type="primary">更多<el-icon aria-hidden="true"><ArrowDown /></el-icon></el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item
                  v-if="canOrgAudit && row.auditStatus === 'PENDING'"
                  @click="emit('audit', 'org', row.emergencyOrgId, false)"
                  >退回</el-dropdown-item
                >
                <el-dropdown-item
                  v-if="canOrgDelete"
                  :divided="canOrgAudit && row.auditStatus === 'PENDING'"
                  @click="emit('remove', row)"
                  >删除</el-dropdown-item
                >
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </template>
      </el-table-column>
    </el-table>
    <AppPagination v-model:page="page" v-model:page-size="pageSize" :total="orgs.length" />

    <div class="section-head">
      <span>机构协同关系</span>
      <el-button v-if="canOrgLink" size="small" :icon="Plus" @click="emit('createLink')">新增协同</el-button>
    </div>
    <el-table :data="orgLinks" size="small" row-key="linkId">
      <template #empty>
        <AppEmptyState compact description="暂无协同关系" />
      </template>
      <el-table-column prop="linkName" label="协同名称" min-width="180" />
      <el-table-column label="协同双方" min-width="260">
        <template #default="{ row }">{{ row.fromName }} → {{ row.toName }}</template>
      </el-table-column>
      <el-table-column prop="triggerCondition" label="触发条件" min-width="180" />
      <el-table-column prop="actionDesc" label="协同动作" min-width="240" show-overflow-tooltip />
      <el-table-column label="操作" width="150" fixed="right" align="center">
        <template #default="{ row }">
          <el-button v-if="canOrgLink" link type="primary" @click="emit('editLink', row)">编辑</el-button>
          <el-button v-if="canOrgLink" link type="danger" @click="emit('removeLink', row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>
  </div>
</template>

<style scoped>
.tab-filter {
  margin-bottom: 12px;
}
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 20px 0 8px;
  font-weight: 600;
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
