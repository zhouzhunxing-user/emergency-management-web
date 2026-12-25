<script setup lang="ts">
import { ArrowDown } from '@element-plus/icons-vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import type { EmergencyOrg, RescueStaff, RescueTask, RescueTeam, ResourceWarehouse } from '@/types/resource'
import {
  ageOf,
  auditLabel,
  certLabel,
  certTag,
  dutyHintTag,
  staffStatusLabel,
  taskStatusLabel,
} from '@/composables/useResourceLedgerDisplay'
import { warehouseLabel } from '@/composables/useResourceLedgerWarehouse'

const props = defineProps<{
  teams: RescueTeam[]
  allTeams: RescueTeam[]
  allOrgs: EmergencyOrg[]
  staff: RescueStaff[]
  tasks: RescueTask[]
  allWarehouses: ResourceWarehouse[]
  canTeamEdit: boolean
  canTeamAudit: boolean
  canStaffEdit: boolean
  canStaffAudit: boolean
  canStaffTask: boolean
}>()

const staffTab = defineModel<'team' | 'person' | 'task'>('staffTab', { required: true })
const teamKeyword = defineModel<string>('teamKeyword', { required: true })
const teamAudit = defineModel<string>('teamAudit', { required: true })
const staffKeyword = defineModel<string>('staffKeyword', { required: true })
const staffCert = defineModel<string>('staffCert', { required: true })
const staffAudit = defineModel<string>('staffAudit', { required: true })

const emit = defineEmits<{
  queryTeams: []
  queryStaff: []
  editTeam: [row: RescueTeam]
  editStaff: [row: RescueStaff]
  removeTeam: [row: RescueTeam]
  removeStaff: [row: RescueStaff]
  audit: [type: string, id: number, approved: boolean]
  openCerts: [row: RescueStaff]
  acceptTask: [row: RescueTask]
  completeTask: [row: RescueTask]
  cancelTask: [row: RescueTask]
}>()

function emergencyOrgName(id?: number | null) {
  if (id === null || id === undefined) return '—'
  return props.allOrgs.find((item) => item.emergencyOrgId === id)?.orgName || '—'
}

function teamName(id: number | null | undefined) {
  return props.allTeams.find((item) => item.teamId === id)?.teamName || '—'
}
</script>

<template>
  <div class="tab-pane">
    <el-tabs v-model="staffTab">
      <el-tab-pane label="救援队伍" name="team">
        <AppFilterBar
          class="tab-filter"
          actions-end
          show-actions
          :show-reset="false"
          @search="emit('queryTeams')"
        >
          <el-input
            v-model="teamKeyword"
            class="app-filter-keyword"
            placeholder="队伍名称 / 驻地"
            clearable
            @keyup.enter="emit('queryTeams')"
          />
          <el-select v-model="teamAudit" placeholder="审核状态" clearable style="width: 150px">
            <el-option label="待审核" value="PENDING" />
            <el-option label="已审核" value="APPROVED" />
            <el-option label="已驳回" value="REJECTED" />
          </el-select>
        </AppFilterBar>
        <el-table :data="teams" size="small" row-key="teamId">
          <template #empty>
            <AppEmptyState compact description="暂无队伍" />
          </template>
          <el-table-column prop="teamName" label="队伍名称" min-width="136" show-overflow-tooltip />
          <el-table-column prop="teamType" label="类型" width="76" />
          <el-table-column label="所属应急机构" min-width="120" show-overflow-tooltip>
            <template #default="{ row }">{{
              row.emergencyOrgName || emergencyOrgName(row.emergencyOrgId)
            }}</template>
          </el-table-column>
          <el-table-column label="挂载仓库" min-width="110" show-overflow-tooltip>
            <template #default="{ row }">{{ warehouseLabel(allWarehouses, row) }}</template>
          </el-table-column>
          <el-table-column prop="leader" label="队长 / 电话" width="110" show-overflow-tooltip>
            <template #default="{ row }">{{ row.leader || '—' }} / {{ row.phone || '—' }}</template>
          </el-table-column>
          <el-table-column prop="location" label="驻地" min-width="100" show-overflow-tooltip />
          <el-table-column prop="peopleCount" label="规模" width="56" align="center" />
          <el-table-column prop="eventTypes" label="处置事件" min-width="110" show-overflow-tooltip />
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
          <el-table-column label="操作" width="130" fixed="right" align="center">
            <template #default="{ row }">
              <el-button v-if="canTeamEdit" link type="primary" @click="emit('editTeam', row)">编辑</el-button>
              <el-button
                v-if="canTeamAudit && row.auditStatus === 'PENDING'"
                link
                type="success"
                @click="emit('audit', 'team', row.teamId, true)"
                >通过</el-button
              >
              <el-dropdown
                v-if="(canTeamAudit && row.auditStatus === 'PENDING') || canTeamEdit"
                trigger="click"
              >
                <el-button link type="primary">更多<el-icon aria-hidden="true"><ArrowDown /></el-icon></el-button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item
                      v-if="canTeamAudit && row.auditStatus === 'PENDING'"
                      @click="emit('audit', 'team', row.teamId, false)"
                      >退回</el-dropdown-item
                    >
                    <el-dropdown-item v-if="canTeamEdit" divided @click="emit('removeTeam', row)"
                      >删除</el-dropdown-item
                    >
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="应急人员" name="person">
        <AppFilterBar
          class="tab-filter"
          actions-end
          show-actions
          :show-reset="false"
          @search="emit('queryStaff')"
        >
          <el-input
            v-model="staffKeyword"
            class="app-filter-keyword"
            placeholder="姓名 / 岗位 / 电话"
            clearable
            @keyup.enter="emit('queryStaff')"
          />
          <el-select v-model="staffCert" placeholder="资质状态" clearable style="width: 150px">
            <el-option label="预警（已过期/即将到期）" value="WARN" />
            <el-option label="有效" value="VALID" />
            <el-option label="即将到期" value="EXPIRING" />
            <el-option label="已过期" value="EXPIRED" />
            <el-option label="无资质" value="NONE" />
          </el-select>
          <el-select v-model="staffAudit" placeholder="审核状态" clearable style="width: 150px">
            <el-option label="待审核" value="PENDING" />
            <el-option label="已审核" value="APPROVED" />
            <el-option label="已驳回" value="REJECTED" />
          </el-select>
        </AppFilterBar>
        <el-table :data="staff" size="small" row-key="staffId">
          <template #empty>
            <AppEmptyState compact description="暂无人员" />
          </template>
          <el-table-column prop="staffName" label="姓名" width="80" />
          <el-table-column label="所属队伍" min-width="98" show-overflow-tooltip>
            <template #default="{ row }">{{ row.teamName || teamName(row.teamId) }}</template>
          </el-table-column>
          <el-table-column prop="post" label="岗位" width="76" show-overflow-tooltip />
          <el-table-column label="年龄" width="56" align="center">
            <template #default="{ row }">{{ ageOf(row.birthMonth) }}</template>
          </el-table-column>
          <el-table-column prop="phone" label="联系方式" width="100" />
          <el-table-column label="资质" width="90" align="center">
            <template #default="{ row }">
              <AppStatusTag
                :status="row.certState || 'NONE'"
                :label="certLabel(row.certState)"
                :type="certTag(row.certState)"
              />
            </template>
          </el-table-column>
          <el-table-column label="状态" width="70" align="center">
            <template #default="{ row }">{{ staffStatusLabel(row.staffStatus) }}</template>
          </el-table-column>
          <el-table-column label="今日值守" width="96" align="center">
            <template #default="{ row }">
              <AppStatusTag
                v-if="row.dutyAvailabilityHint"
                :status="row.dutyAvailabilityHint"
                :type="dutyHintTag(row.dutyAvailabilityHint)"
              />
              <span v-else class="muted">—</span>
            </template>
          </el-table-column>
          <el-table-column label="任务占用" width="76" align="center">
            <template #default="{ row }">
              <AppStatusTag
                :status="row.taskBusy ? '占用' : '空闲'"
                :type="row.taskBusy ? 'warning' : 'info'"
              />
            </template>
          </el-table-column>
          <el-table-column label="离岗截止" width="84" align="center">
            <template #default="{ row }">{{ row.leaveEndDate || '—' }}</template>
          </el-table-column>
          <el-table-column label="审核" width="84" align="center">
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
          <el-table-column label="操作" width="130" fixed="right" align="center">
            <template #default="{ row }">
              <el-button v-if="canStaffEdit" link type="primary" @click="emit('editStaff', row)">编辑</el-button>
              <el-button link type="primary" @click="emit('openCerts', row)">资质</el-button>
              <el-dropdown
                v-if="(canStaffAudit && row.auditStatus === 'PENDING') || canStaffEdit"
                trigger="click"
              >
                <el-button link type="primary">更多<el-icon aria-hidden="true"><ArrowDown /></el-icon></el-button>
                <template #dropdown>
                  <el-dropdown-menu>
                    <el-dropdown-item
                      v-if="canStaffAudit && row.auditStatus === 'PENDING'"
                      @click="emit('audit', 'staff', row.staffId, true)"
                      >通过</el-dropdown-item
                    >
                    <el-dropdown-item
                      v-if="canStaffAudit && row.auditStatus === 'PENDING'"
                      @click="emit('audit', 'staff', row.staffId, false)"
                      >退回</el-dropdown-item
                    >
                    <el-dropdown-item v-if="canStaffEdit" divided @click="emit('removeStaff', row)"
                      >删除</el-dropdown-item
                    >
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="人员任务" name="task">
        <el-table :data="tasks" size="small" row-key="taskId">
          <template #empty>
            <AppEmptyState compact description="暂无任务" />
          </template>
          <el-table-column prop="title" label="任务" min-width="220" />
          <el-table-column prop="eventType" label="事件类型" width="110" />
          <el-table-column label="人员 / 岗位" width="150">
            <template #default="{ row }">{{ row.staffName }} / {{ row.post }}</template>
          </el-table-column>
          <el-table-column prop="teamName" label="队伍" min-width="180" />
          <el-table-column label="状态" width="100" align="center">
            <template #default="{ row }">{{ taskStatusLabel(row.taskStatus) }}</template>
          </el-table-column>
          <el-table-column label="来源" width="110" align="center">
            <template #default="{ row }">
              <el-tag v-if="row.eventId" size="small" type="warning" effect="plain"
                >事件联动</el-tag
              >
              <span v-else class="muted">手工派发</span>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="160" fixed="right" align="center">
            <template #default="{ row }">
              <el-button
                v-if="canStaffTask && row.taskStatus === 'PENDING'"
                link
                type="primary"
                @click="emit('acceptTask', row)"
                >接受</el-button
              >
              <el-button
                v-if="canStaffTask && !row.eventId && row.taskStatus === 'ACCEPTED'"
                link
                type="success"
                @click="emit('completeTask', row)"
                >完成</el-button
              >
              <el-button
                v-if="canStaffTask && !row.eventId && ['PENDING', 'ACCEPTED'].includes(row.taskStatus)"
                link
                type="danger"
                @click="emit('cancelTask', row)"
                >取消</el-button
              >
              <span v-if="row.eventId" class="muted">随事件闭环释放</span>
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
