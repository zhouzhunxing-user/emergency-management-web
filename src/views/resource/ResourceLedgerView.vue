<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Download, Plus, Refresh, Upload } from '@element-plus/icons-vue'
import { auditResource, listWarehouses } from '@/api/resource'
import { useAuthStore } from '@/stores/auth'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import type { ResourceWarehouse } from '@/types/resource'
import { useDictOptions } from '@/composables/useDictOptions'
import { useResourceLedgerOrg } from '@/composables/useResourceLedgerOrg'
import { useResourceLedgerStaff } from '@/composables/useResourceLedgerStaff'
import { useResourceLedgerExpert } from '@/composables/useResourceLedgerExpert'
import { useResourceLedgerTransport } from '@/composables/useResourceLedgerTransport'
import ResourceLedgerOrgTab from './components/ResourceLedgerOrgTab.vue'
import ResourceLedgerStaffTab from './components/ResourceLedgerStaffTab.vue'
import ResourceLedgerExpertTab from './components/ResourceLedgerExpertTab.vue'
import ResourceLedgerTransportTab from './components/ResourceLedgerTransportTab.vue'
import ResourceLedgerOrgDialog from './components/ResourceLedgerOrgDialog.vue'
import ResourceLedgerLinkDialog from './components/ResourceLedgerLinkDialog.vue'
import ResourceLedgerTeamDialog from './components/ResourceLedgerTeamDialog.vue'
import ResourceLedgerStaffDialog from './components/ResourceLedgerStaffDialog.vue'
import ResourceLedgerCertDrawer from './components/ResourceLedgerCertDrawer.vue'
import ResourceLedgerTaskDialog from './components/ResourceLedgerTaskDialog.vue'
import ResourceLedgerExpertDialog from './components/ResourceLedgerExpertDialog.vue'
import ResourceLedgerCompanyDialog from './components/ResourceLedgerCompanyDialog.vue'
import ResourceLedgerVehicleDialog from './components/ResourceLedgerVehicleDialog.vue'
import ResourceLedgerDriverDialog from './components/ResourceLedgerDriverDialog.vue'

const route = useRoute()
const authStore = useAuthStore()
const tab = ref<'org' | 'staff' | 'expert' | 'transport'>('org')
const staffTab = ref<'team' | 'person' | 'task'>('person')
const transportTab = ref<'company' | 'vehicle' | 'driver'>('company')
const loading = ref(false)

/** 全量仓库列表：挂载仓库下拉与列表回填使用，不受列表搜索与分页过滤影响 */
const allWarehouses = ref<ResourceWarehouse[]>([])

const currentOrgId = computed(() => authStore.userInfo?.currentOrgId)

const can = (permission: string) => authStore.hasPermission(permission)
const readOnly = computed(() => authStore.readOnly)
const canWrite = (permission: string) => !readOnly.value && can(permission)
const canOrgCreate = computed(() => canWrite('resource:org:create'))
const canOrgEdit = computed(() => canWrite('resource:org:edit'))
const canOrgDelete = computed(() => canWrite('resource:org:delete'))
const canOrgAudit = computed(() => canWrite('resource:org:audit'))
const canOrgImport = computed(() => canWrite('resource:org:import'))
const canOrgExport = computed(() => can('resource:org:export'))
const canOrgLink = computed(() => canWrite('resource:org:link'))
const canTeamCreate = computed(() => canWrite('resource:team:create'))
const canTeamEdit = computed(() => canWrite('resource:team:edit'))
const canTeamAudit = computed(() => canWrite('resource:team:audit'))
const canStaffCreate = computed(() => canWrite('resource:staff:create'))
const canStaffEdit = computed(() => canWrite('resource:staff:edit'))
const canStaffAudit = computed(() => canWrite('resource:staff:audit'))
const canStaffCert = computed(() => canWrite('resource:staff:cert'))
const canStaffTask = computed(() => canWrite('resource:staff:task'))
const canStaffExport = computed(() => can('resource:staff:export'))
const canExpertCreate = computed(() => canWrite('resource:expert:create'))
const canExpertEdit = computed(() => canWrite('resource:expert:edit'))
const canExpertDelete = computed(() => canWrite('resource:expert:delete'))
const canExpertAudit = computed(() => canWrite('resource:expert:audit'))
const canExpertExport = computed(() => can('resource:expert:export'))
const canTransportCreate = computed(() => canWrite('resource:transport:create'))
const canTransportEdit = computed(() => canWrite('resource:transport:edit'))
const canTransportAudit = computed(() => canWrite('resource:transport:audit'))
const canTransportExport = computed(() => can('resource:transport:export'))

const orgTypes = ['指挥机构', '救援机构', '医疗救援', '消防支队', '养护单位', '其他']
const teamTypes = ['综合救援', '专业救援', '养护抢险', '医疗救援', '其他']

// ------------------------------------------------------------------ 业务域状态
const {
  orgKeyword,
  orgType,
  orgAudit,
  orgs,
  allOrgs,
  orgPage,
  orgPageSize,
  pagedOrgs,
  orgDialog,
  editingOrg,
  orgLinks,
  linkDialog,
  editingLink,
  reset: resetOrgState,
  resetOrgs,
  loadOrgs,
  loadAllOrgs,
  loadOrgLinks,
  openOrgCreate,
  openOrgEdit,
  removeOrg,
  exportOrgs,
  downloadTemplate,
  importOrgs,
  openLink,
  removeLink,
} = useResourceLedgerOrg(() => canOrgImport.value)

const {
  teams,
  allTeams,
  teamKeyword,
  teamAudit,
  teamDialog,
  editingTeam,
  staff,
  allStaff,
  staffKeyword,
  staffCert,
  staffAudit,
  staffDialog,
  editingStaff,
  certDrawer,
  certStaff,
  tasks,
  taskDialog,
  reset: resetStaffState,
  loadTeams,
  loadAllTeams,
  loadStaff,
  loadAllStaff,
  importStaffRows,
  downloadStaffTemplateFile,
  exportStaffFile,
  loadTasks,
  openTeam,
  openStaff,
  removeTeam,
  removeStaff,
  openCerts,
  openTask,
  acceptTask,
  completeTask,
  cancelTask,
} = useResourceLedgerStaff()

const {
  experts,
  allExperts,
  expertKeyword,
  expertField,
  expertAudit,
  expertPage,
  expertPageSize,
  expertTotal,
  expertDialog,
  editingExpert,
  reset: resetExpertState,
  loadExperts,
  loadAllExperts,
  openExpert,
  removeExpert,
  exportExperts,
} = useResourceLedgerExpert()

const {
  companies,
  vehicles,
  drivers,
  allDrivers,
  transportKeyword,
  transportAudit,
  allCompanies,
  companyDialog,
  editingCompany,
  vehicleDialog,
  editingVehicle,
  driverDialog,
  editingDriver,
  reset: resetTransportState,
  loadTransport,
  loadAllDrivers,
  importVehicleRows,
  downloadVehicleTemplateFile,
  exportVehicleFile,
  exportDriverFile,
  openCompany,
  openVehicle,
  openDriver,
  removeCompany,
  removeVehicle,
  removeDriver,
} = useResourceLedgerTransport()

// 业务枚举统一走数据字典（离线自动兜底默认选项）
const { dictOptions, loadDictOptions } = useDictOptions([
  'emg_event_type',
  'emg_rescue_post',
  'emg_team_tech_level',
  'emg_driver_license_type',
  'emg_driver_skill_type',
  'emg_transport_vehicle_type',
])

/** 全量仓库：机构、队伍、车辆、专家挂载下拉与列表回填共用 */
async function loadAllWarehouses() {
  try {
    allWarehouses.value = await listWarehouses()
  } catch {
    allWarehouses.value = []
  }
}

/** 只按目标 Tab 落筛选，避免总览跳转把审核状态串到其他页签 */
function applyRouteQuery() {
  const queryTab = String(route.query.tab || '')
  if (['org', 'staff', 'expert', 'transport'].includes(queryTab)) {
    tab.value = queryTab as typeof tab.value
  }
  const subTab = String(route.query.subTab || '')
  if (tab.value === 'staff' && ['team', 'person', 'task'].includes(subTab)) {
    staffTab.value = subTab as typeof staffTab.value
  }
  if (tab.value === 'transport' && ['company', 'vehicle', 'driver'].includes(subTab)) {
    transportTab.value = subTab as typeof transportTab.value
  }
  const audit = typeof route.query.auditStatus === 'string' ? route.query.auditStatus : ''
  if (tab.value === 'org') {
    orgAudit.value = audit
  } else if (tab.value === 'expert') {
    expertAudit.value = audit
  } else if (tab.value === 'staff') {
    if (staffTab.value === 'team') teamAudit.value = audit
    else if (staffTab.value === 'person') staffAudit.value = audit
  } else if (tab.value === 'transport') {
    transportAudit.value = audit
  }
  if (tab.value === 'staff' && typeof route.query.certState === 'string') {
    staffCert.value = route.query.certState
  }
}

onMounted(() => {
  applyRouteQuery()
  void reload()
})

watch(
  () => route.query,
  () => {
    applyRouteQuery()
    void reload()
  },
)

watch(
  () => authStore.scopeVersion,
  () => {
    resetOrgState()
    resetStaffState()
    resetExpertState()
    resetTransportState()
    allWarehouses.value = []
    void reload()
  },
)

async function reload() {
  loading.value = true
  try {
    await Promise.all([
      loadOrgs(),
      loadAllOrgs(),
      loadTeams(),
      loadAllTeams(),
      loadStaff(),
      loadAllStaff(),
      loadExperts(),
      loadAllExperts(),
      loadTransport(),
      loadAllDrivers(),
      loadTasks(),
      loadOrgLinks(),
      loadDictOptions(),
      loadAllWarehouses(),
    ])
  } finally {
    loading.value = false
  }
}

async function auditRow(type: string, id: number, approved: boolean) {
  let remark = ''
  if (!approved) {
    const result = await ElMessageBox.prompt('请填写退回原因', '审核退回', {
      inputValidator: (value) => (value?.trim() ? true : '请填写退回原因'),
    }).catch(() => undefined)
    if (!result) return
    remark = result.value.trim()
  }
  try {
    await auditResource({ type, id, approved, remark })
    ElMessage.success(approved ? '审核通过' : '已退回')
    await reload()
  } catch {
    /* request 层提示 */
  }
}

// ------------------------------------------------------------------ 弹窗保存回调
function onOrgSaved() {
  void Promise.all([loadOrgs(), loadAllOrgs()])
}

function onLinkSaved() {
  void loadOrgLinks()
}

function onTeamSaved() {
  void Promise.all([loadTeams(), loadAllTeams()])
}

function onStaffSaved() {
  void Promise.all([loadStaff(), loadAllStaff()])
}

function onCertSaved() {
  void loadStaff()
}

function onTaskSaved() {
  void Promise.all([loadTasks(), loadStaff(), loadAllStaff()])
}

function onExpertSaved() {
  void Promise.all([loadExperts(), loadAllExperts()])
}

function onCompanySaved() {
  void loadTransport()
}

function onVehicleSaved() {
  void loadTransport()
}

function onDriverSaved() {
  void Promise.all([loadTransport(), loadAllDrivers()])
}
</script>

<template>
  <section class="resource-page app-page--fixed">
    <AppPageHeader title="资源台账">
      <template #tabs>
        <el-radio-group v-model="tab" aria-label="资源台账视图">
          <el-radio-button value="org">应急机构</el-radio-button>
          <el-radio-button value="staff">队伍人员</el-radio-button>
          <el-radio-button value="expert">专家库</el-radio-button>
          <el-radio-button value="transport">应急运力</el-radio-button>
        </el-radio-group>
      </template>
      <template #actions>
        <el-button :icon="Refresh" :loading="loading" circle title="刷新" aria-label="刷新" @click="reload" />
        <template v-if="tab === 'org'">
          <el-upload
            v-if="canOrgImport"
            :show-file-list="false"
            accept=".csv,text/csv"
            :http-request="importOrgs"
          >
            <el-button :icon="Upload">导入</el-button>
          </el-upload>
          <el-button v-if="canOrgImport" :icon="Download" @click="downloadTemplate">模板</el-button>
          <el-button v-if="canOrgExport" :icon="Download" @click="exportOrgs">导出</el-button>
          <el-button v-if="canOrgCreate" type="primary" :icon="Plus" @click="openOrgCreate"
            >新增机构</el-button
          >
        </template>
        <template v-else-if="tab === 'staff'">
          <el-button v-if="canTeamCreate && staffTab === 'team'" type="primary" :icon="Plus" @click="openTeam()"
            >新增队伍</el-button
          >
          <el-button v-if="canStaffTask && staffTab === 'task'" type="primary" :icon="Plus" @click="openTask"
            >派发任务</el-button
          >
          <template v-if="staffTab === 'person'">
            <el-upload
              v-if="canStaffCreate"
              :show-file-list="false"
              accept=".csv,text/csv"
              :http-request="importStaffRows"
            >
              <el-button :icon="Upload">导入</el-button>
            </el-upload>
            <el-button v-if="canStaffCreate" :icon="Download" @click="downloadStaffTemplateFile"
              >模板</el-button
            >
            <el-button v-if="canStaffExport" :icon="Download" @click="exportStaffFile"
              >导出</el-button
            >
            <el-button v-if="canStaffTask" :icon="Plus" @click="openTask">派发任务</el-button>
            <el-button v-if="canStaffCreate" type="primary" :icon="Plus" @click="openStaff()"
              >新增人员</el-button
            >
          </template>
        </template>
        <template v-else-if="tab === 'expert'">
          <el-dropdown v-if="canExpertExport" trigger="click" @command="exportExperts">
            <el-button :icon="Download">导出通讯录</el-button>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="EXCEL">Excel（.xlsx）</el-dropdown-item>
                <el-dropdown-item command="WORD">Word（.docx）</el-dropdown-item>
                <el-dropdown-item command="PDF">PDF（.pdf）</el-dropdown-item>
                <el-dropdown-item command="CSV">CSV（.csv）</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
          <el-button v-if="canExpertCreate" type="primary" :icon="Plus" @click="openExpert()"
            >新增专家</el-button
          >
        </template>
        <template v-else>
          <template v-if="transportTab === 'company'">
            <el-button v-if="canTransportCreate" type="primary" :icon="Plus" @click="openCompany()"
              >新增企业</el-button
            >
          </template>
          <template v-else-if="transportTab === 'vehicle'">
            <el-upload
              v-if="canTransportCreate"
              :show-file-list="false"
              accept=".csv,text/csv"
              :http-request="importVehicleRows"
            >
              <el-button :icon="Upload">导入</el-button>
            </el-upload>
            <el-button v-if="canTransportCreate" :icon="Download" @click="downloadVehicleTemplateFile"
              >模板</el-button
            >
            <el-button v-if="canTransportExport" :icon="Download" @click="exportVehicleFile"
              >导出</el-button
            >
            <el-button v-if="canTransportCreate" type="primary" :icon="Plus" @click="openVehicle()"
              >新增车辆</el-button
            >
          </template>
          <template v-else>
            <el-button v-if="canTransportExport" :icon="Download" @click="exportDriverFile"
              >导出</el-button
            >
            <el-button v-if="canTransportCreate" type="primary" :icon="Plus" @click="openDriver()"
              >新增驾驶员</el-button
            >
          </template>
        </template>
      </template>
    </AppPageHeader>

    <ReadOnlyAlert v-if="readOnly" />

    <AppWorkspaceCard :padded="false">
      <!-- ------------------------------------------------------------------ 机构 -->
      <ResourceLedgerOrgTab
        v-show="tab === 'org'"
        v-model:keyword="orgKeyword"
        v-model:org-type="orgType"
        v-model:audit-status="orgAudit"
        v-model:page="orgPage"
        v-model:page-size="orgPageSize"
        :orgs="orgs"
        :paged-orgs="pagedOrgs"
        :loading="loading"
        :org-types="orgTypes"
        :org-links="orgLinks"
        :all-warehouses="allWarehouses"
        :can-org-edit="canOrgEdit"
        :can-org-audit="canOrgAudit"
        :can-org-delete="canOrgDelete"
        :can-org-link="canOrgLink"
        @query="loadOrgs"
        @reset="resetOrgs"
        @edit="openOrgEdit"
        @audit="auditRow"
        @remove="removeOrg"
        @create-link="openLink()"
        @edit-link="openLink"
        @remove-link="removeLink"
      />

      <!-- ------------------------------------------------------------------ 队伍人员 -->
      <ResourceLedgerStaffTab
        v-show="tab === 'staff'"
        v-model:staff-tab="staffTab"
        v-model:team-keyword="teamKeyword"
        v-model:team-audit="teamAudit"
        v-model:staff-keyword="staffKeyword"
        v-model:staff-cert="staffCert"
        v-model:staff-audit="staffAudit"
        :teams="teams"
        :all-teams="allTeams"
        :all-orgs="allOrgs"
        :staff="staff"
        :tasks="tasks"
        :all-warehouses="allWarehouses"
        :can-team-edit="canTeamEdit"
        :can-team-audit="canTeamAudit"
        :can-staff-edit="canStaffEdit"
        :can-staff-audit="canStaffAudit"
        :can-staff-task="canStaffTask"
        @query-teams="loadTeams"
        @query-staff="loadStaff"
        @edit-team="openTeam"
        @edit-staff="openStaff"
        @remove-team="removeTeam"
        @remove-staff="removeStaff"
        @audit="auditRow"
        @open-certs="openCerts"
        @accept-task="acceptTask"
        @complete-task="completeTask"
        @cancel-task="cancelTask"
      />

      <!-- ------------------------------------------------------------------ 专家 -->
      <ResourceLedgerExpertTab
        v-show="tab === 'expert'"
        v-model:keyword="expertKeyword"
        v-model:field="expertField"
        v-model:audit-status="expertAudit"
        v-model:page="expertPage"
        v-model:page-size="expertPageSize"
        :experts="experts"
        :total="expertTotal"
        :all-warehouses="allWarehouses"
        :can-expert-edit="canExpertEdit"
        :can-expert-audit="canExpertAudit"
        :can-expert-delete="canExpertDelete"
        @query="loadExperts()"
        @page-change="loadExperts(false)"
        @edit="openExpert"
        @audit="auditRow"
        @remove="removeExpert"
      />

      <!-- ------------------------------------------------------------------ 运力 -->
      <ResourceLedgerTransportTab
        v-show="tab === 'transport'"
        v-model:transport-tab="transportTab"
        v-model:keyword="transportKeyword"
        v-model:audit-status="transportAudit"
        :companies="companies"
        :vehicles="vehicles"
        :drivers="drivers"
        :all-companies="allCompanies"
        :all-warehouses="allWarehouses"
        :can-transport-edit="canTransportEdit"
        :can-transport-audit="canTransportAudit"
        @query="loadTransport"
        @edit-company="openCompany"
        @remove-company="removeCompany"
        @edit-vehicle="openVehicle"
        @remove-vehicle="removeVehicle"
        @edit-driver="openDriver"
        @remove-driver="removeDriver"
        @audit="auditRow"
      />
    </AppWorkspaceCard>

    <!-- 机构表单 -->
    <ResourceLedgerOrgDialog
      v-model="orgDialog"
      :org="editingOrg"
      :org-types="orgTypes"
      :event-type-options="dictOptions.emg_event_type"
      :all-warehouses="allWarehouses"
      :current-org-id="currentOrgId"
      :can-audit="canOrgAudit"
      @saved="onOrgSaved"
    />

    <!-- 协同表单 -->
    <ResourceLedgerLinkDialog
      v-model="linkDialog"
      :link="editingLink"
      :all-orgs="allOrgs"
      @saved="onLinkSaved"
    />

    <!-- 队伍表单 -->
    <ResourceLedgerTeamDialog
      v-model="teamDialog"
      :team="editingTeam"
      :team-types="teamTypes"
      :all-orgs="allOrgs"
      :all-warehouses="allWarehouses"
      :current-org-id="currentOrgId"
      :all-staff="allStaff"
      :all-experts="allExperts"
      :event-type-options="dictOptions.emg_event_type"
      :tech-level-options="dictOptions.emg_team_tech_level"
      :can-audit="canTeamAudit"
      @saved="onTeamSaved"
    />

    <!-- 人员表单 -->
    <ResourceLedgerStaffDialog
      v-model="staffDialog"
      :staff="editingStaff"
      :all-teams="allTeams"
      :post-options="dictOptions.emg_rescue_post"
      :can-audit="canStaffAudit"
      @saved="onStaffSaved"
    />

    <!-- 资质抽屉 -->
    <ResourceLedgerCertDrawer
      v-model="certDrawer"
      :staff="certStaff"
      :can-staff-cert="canStaffCert"
      @saved="onCertSaved"
    />

    <!-- 任务派发 -->
    <ResourceLedgerTaskDialog
      v-model="taskDialog"
      :all-staff="allStaff"
      :event-type-options="dictOptions.emg_event_type"
      @saved="onTaskSaved"
    />

    <!-- 专家表单 -->
    <ResourceLedgerExpertDialog
      v-model="expertDialog"
      :expert="editingExpert"
      :all-warehouses="allWarehouses"
      :current-org-id="currentOrgId"
      :can-audit="canExpertAudit"
      @saved="onExpertSaved"
    />

    <!-- 运力表单 -->
    <ResourceLedgerCompanyDialog
      v-model="companyDialog"
      :company="editingCompany"
      :can-audit="canTransportAudit"
      @saved="onCompanySaved"
    />

    <ResourceLedgerVehicleDialog
      v-model="vehicleDialog"
      :vehicle="editingVehicle"
      :all-companies="allCompanies"
      :all-drivers="allDrivers"
      :all-warehouses="allWarehouses"
      :current-org-id="currentOrgId"
      :vehicle-type-options="dictOptions.emg_transport_vehicle_type"
      :can-audit="canTransportAudit"
      @saved="onVehicleSaved"
    />

    <ResourceLedgerDriverDialog
      v-model="driverDialog"
      :driver="editingDriver"
      :all-companies="allCompanies"
      :license-type-options="dictOptions.emg_driver_license_type"
      :skill-type-options="dictOptions.emg_driver_skill_type"
      :can-audit="canTransportAudit"
      @saved="onDriverSaved"
    />
  </section>
</template>

<style scoped>
.resource-page {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.header-actions {
  display: flex;
  gap: 8px;
}

/* 锁高工作区：外层零滚动，页签内容区内部滚动 */
.resource-page {
  gap: var(--space-3);
}

.tab-pane {
  min-height: 0;
  flex: 1;
  overflow: auto;
  padding: 10px 16px;
}
</style>
