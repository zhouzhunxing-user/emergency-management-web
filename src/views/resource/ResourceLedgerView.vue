<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox, type UploadRequestOptions } from 'element-plus'
import { ArrowDown, Download, Plus, Refresh, Search, Upload } from '@element-plus/icons-vue'
import {
  acceptRescueTask,
  auditResource,
  cancelRescueTask,
  completeRescueTask,
  createRescueTask,
  deleteCompany,
  deleteDriver,
  deleteExpert,
  deleteOrgLink,
  deleteRescueStaff,
  deleteRescueTeam,
  deleteResourceOrg,
  deleteStaffCert,
  deleteVehicle,
  downloadResourceOrgTemplate,
  downloadStaffTemplate,
  downloadVehicleTemplate,
  exportExpertDirectory,
  exportResourceOrgs,
  exportStaffCsv,
  exportVehicleCsv,
  importResourceOrgs,
  importStaffCsv,
  importVehicleCsv,
  listCompanies,
  listDrivers,
  listExperts,
  exportDrivers,
  listOrgLinks,
  listResourceOrgs,
  listRescueStaff,
  listRescueTasks,
  listRescueTeams,
  listStaffCerts,
  listVehicles,
  listWarehouses,
  matchRescueStaff,
  saveCompany,
  saveDriver,
  saveExpert,
  saveOrgLink,
  saveRescueStaff,
  saveRescueTeam,
  saveResourceOrg,
  saveStaffCert,
  saveVehicle,
} from '@/api/resource'
import { useAuthStore } from '@/stores/auth'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import type {
  EmergencyExpert,
  EmergencyOrg,
  EmergencyOrgLink,
  RescueStaff,
  RescueTask,
  RescueTeam,
  ResourceWarehouse,
  StaffCert,
  TransportCompany,
  TransportDriver,
  TransportVehicle,
} from '@/types/resource'
import { downloadBlob } from '@/utils/download'
import { useDictOptions } from '@/composables/useDictOptions'
import { joinMultiValue, splitMultiValue } from '@/utils/multiValue'

const route = useRoute()
const authStore = useAuthStore()
const tab = ref<'org' | 'staff' | 'expert' | 'transport'>('org')
const staffTab = ref<'team' | 'person' | 'task'>('person')
const transportTab = ref<'company' | 'vehicle' | 'driver'>('company')
const loading = ref(false)
const submitting = ref(false)

/** 全量仓库列表：挂载仓库下拉与列表回填使用，不受列表搜索与分页过滤影响 */
const allWarehouses = ref<ResourceWarehouse[]>([])

const currentOrgId = computed(() => authStore.userInfo?.currentOrgId)

/**
 * 挂载仓库下拉选项：仅本机构启用仓库，未标坐标附轻量提示；
 * 编辑已绑定停用仓库的记录时单独追加该仓库并禁用，仅用于回显原值。
 *
 * @param currentWarehouseId 当前记录已绑定的仓库ID
 */
function mountWarehouseOptions(currentWarehouseId?: number | null) {
  const options = allWarehouses.value
    .filter((item) => item.orgId === currentOrgId.value && item.status === 1)
    .map((item) => ({
      value: item.warehouseId,
      label: item.longitude != null && item.latitude != null
        ? item.warehouseName
        : `${item.warehouseName} · 未标坐标`,
      disabled: false,
    }))
  if (currentWarehouseId) {
    const bound = allWarehouses.value.find((item) => item.warehouseId === currentWarehouseId)
    if (bound && bound.status !== 1) {
      options.push({ value: bound.warehouseId, label: `${bound.warehouseName}（已停用）`, disabled: true })
    }
  }
  return options
}

/** 挂载仓库列文案：优先用后端回填名称，回退全量仓库查找 */
function warehouseLabel(row: { warehouseId?: number | null; warehouseName?: string | null }) {
  if (row.warehouseName) return row.warehouseName
  if (!row.warehouseId) return '—'
  return allWarehouses.value.find((item) => item.warehouseId === row.warehouseId)?.warehouseName || '—'
}

/** 提交前归一挂载仓库：清空统一传 null，交由后端显式置空 */
function normalizeWarehouseId(value?: number | null) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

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

// ------------------------------------------------------------------ 机构
const orgKeyword = ref('')
const orgType = ref('')
const orgAudit = ref('')
const orgs = ref<EmergencyOrg[]>([])
const allOrgs = ref<EmergencyOrg[]>([])
const orgPage = ref(1)
const orgPageSize = ref(20)
const pagedOrgs = computed(() =>
  orgs.value.slice((orgPage.value - 1) * orgPageSize.value, orgPage.value * orgPageSize.value),
)
const orgDialog = ref(false)
const orgForm = reactive<Partial<EmergencyOrg>>({})
const orgTypes = ['指挥机构', '救援机构', '医疗救援', '消防支队', '养护单位', '其他']
const orgLinks = ref<EmergencyOrgLink[]>([])
const linkDialog = ref(false)
const linkForm = reactive<Partial<EmergencyOrgLink>>({})

// ------------------------------------------------------------------ 队伍人员
const teams = ref<RescueTeam[]>([])
// 全量队伍：不受队伍页签搜索/审核状态过滤影响，专供人员表单所属队伍下拉与名称回显
const allTeams = ref<RescueTeam[]>([])
const teamKeyword = ref('')
const teamAudit = ref('')
const teamDialog = ref(false)
const teamForm = reactive<Partial<RescueTeam>>({})
const teamTypes = ['综合救援', '专业救援', '养护抢险', '医疗救援', '其他']
const staff = ref<RescueStaff[]>([])
// 全量人员：不受人员页签搜索与审核状态过滤影响，专供队长等表单下拉
const allStaff = ref<RescueStaff[]>([])
const staffKeyword = ref('')
const staffCert = ref('')
const staffAudit = ref('')
const staffDialog = ref(false)
const staffForm = reactive<Partial<RescueStaff>>({})
const staffStatuses = [
  { value: 'ON_DUTY', label: '在岗' },
  { value: 'STANDBY', label: '备勤' },
  { value: 'LEAVE', label: '休假' },
  { value: 'TRAINING', label: '培训' },
]
const certDrawer = ref(false)
const certStaff = ref<RescueStaff>()
const certs = ref<StaffCert[]>([])
const certDialog = ref(false)
const certForm = reactive<Partial<StaffCert>>({})
const tasks = ref<RescueTask[]>([])
const taskDialog = ref(false)
const taskForm = reactive<Partial<RescueTask>>({})
const matchRows = ref<Array<Record<string, unknown>>>([])
const matching = ref(false)
// 记录当前编辑对象原为已审核且操作人具备审核权，保存后后端自动复核保持生效
const editingApproved = ref(false)

function markApprovedEdit(row: { auditStatus?: string | null } | undefined, canAudit: boolean) {
  editingApproved.value = Boolean(row && row.auditStatus === 'APPROVED' && canAudit)
}
// 业务枚举统一走数据字典（离线自动兜底默认选项）
const { dictOptions, loadDictOptions } = useDictOptions([
  'emg_event_type',
  'emg_rescue_post',
  'emg_team_tech_level',
  'emg_driver_license_type',
  'emg_driver_skill_type',
  'emg_transport_vehicle_type',
])

const orgEventValues = computed({
  get: () => splitMultiValue(orgForm.eventTypes),
  set: (val: string[]) => {
    orgForm.eventTypes = joinMultiValue(val)
  },
})
const teamEventValues = computed({
  get: () => splitMultiValue(teamForm.eventTypes),
  set: (val: string[]) => {
    teamForm.eventTypes = joinMultiValue(val)
  },
})
const teamExpertValues = computed({
  get: () => splitMultiValue(teamForm.expertNames),
  set: (val: string[]) => {
    teamForm.expertNames = joinMultiValue(val)
  },
})
const driverSkillValues = computed({
  get: () => splitMultiValue(driverForm.skillType),
  set: (val: string[]) => {
    driverForm.skillType = joinMultiValue(val)
  },
})

function mergeSelected(values: string[], extra: string[]): string[] {
  const result = [...values]
  for (const value of extra) {
    if (value && !result.includes(value)) result.push(value)
  }
  return result
}

const orgEventOptions = computed(() =>
  mergeSelected(
    dictOptions.emg_event_type.map((item) => item.value),
    splitMultiValue(orgForm.eventTypes),
  ),
)
const teamEventOptions = computed(() =>
  mergeSelected(
    dictOptions.emg_event_type.map((item) => item.value),
    splitMultiValue(teamForm.eventTypes),
  ),
)
const teamExpertOptions = computed(() =>
  mergeSelected(
    allExperts.value.map((item) => item.expertName).filter(Boolean),
    splitMultiValue(teamForm.expertNames),
  ),
)
const driverSkillOptions = computed(() =>
  mergeSelected(
    dictOptions.emg_driver_skill_type.map((item) => item.value),
    splitMultiValue(driverForm.skillType),
  ),
)

/** 队长下拉：优先本机构应急人员，同名去重（基于全量人员，不受列表搜索影响） */
const leaderOptions = computed(() => {
  const currentOrg = authStore.userInfo?.currentOrgId
  const scoped = currentOrg
    ? allStaff.value.filter((item) => item.orgId === currentOrg)
    : allStaff.value
  const source = scoped.length ? scoped : allStaff.value
  const seen = new Set<string>()
  const result: RescueStaff[] = []
  for (const item of source) {
    if (!item.staffName || seen.has(item.staffName)) continue
    seen.add(item.staffName)
    result.push(item)
  }
  return result
})

function onTeamLeaderChange(name: string) {
  const matched = leaderOptions.value.find((item) => item.staffName === name)
  if (matched?.phone) teamForm.phone = matched.phone
}

/** 车辆驾驶员下拉：已选企业时严格仅展示该企业驾驶员（空则提示可手动录入），未选企业展示全部 */
const vehicleDriverOptions = computed(() => {
  const companyId = vehicleForm.companyId
  if (companyId != null) {
    return allDrivers.value.filter((item) => item.companyId === companyId)
  }
  return allDrivers.value
})

/** 切换企业：当前已选驾驶员不属于新企业时清空，避免跨企业错挂驾驶员 */
function onVehicleCompanyChange(companyId?: number) {
  if (companyId == null || !vehicleForm.driver) return
  const belongs = allDrivers.value.some(
    (item) => item.companyId === companyId && item.driverName === vehicleForm.driver,
  )
  if (!belongs) vehicleForm.driver = ''
}

// ------------------------------------------------------------------ 专家
const experts = ref<EmergencyExpert[]>([])
// 全量专家：不受专家页签搜索/审核状态/分页影响，专供队伍专家下拉
const allExperts = ref<EmergencyExpert[]>([])
const expertKeyword = ref('')
const expertField = ref('')
const expertAudit = ref('')
const expertPage = ref(1)
const expertPageSize = ref(20)
const expertTotal = ref(0)
const expertDialog = ref(false)
const expertForm = reactive<Partial<EmergencyExpert>>({})

// ------------------------------------------------------------------ 运力
const companies = ref<TransportCompany[]>([])
const vehicles = ref<TransportVehicle[]>([])
const drivers = ref<TransportDriver[]>([])
// 全量驾驶员：不受运力关键词与审核状态过滤影响，专供车辆驾驶员下拉
const allDrivers = ref<TransportDriver[]>([])
const transportKeyword = ref('')
const transportAudit = ref('')
// 全量企业：不受运输关键词过滤影响，专供车辆/驾驶员回显与编辑下拉
const allCompanies = ref<TransportCompany[]>([])
const companyDialog = ref(false)
const companyForm = reactive<Partial<TransportCompany>>({})
const vehicleDialog = ref(false)
const vehicleForm = reactive<Partial<TransportVehicle>>({})
const driverDialog = ref(false)
const driverForm = reactive<Partial<TransportDriver>>({})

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
    orgs.value = []
    allOrgs.value = []
    teams.value = []
    allTeams.value = []
    staff.value = []
    allStaff.value = []
    experts.value = []
    allExperts.value = []
    companies.value = []
    allCompanies.value = []
    vehicles.value = []
    drivers.value = []
    allDrivers.value = []
    tasks.value = []
    orgLinks.value = []
    allWarehouses.value = []
    certs.value = []
    certStaff.value = undefined
    matchRows.value = []
    orgDialog.value = false
    linkDialog.value = false
    teamDialog.value = false
    staffDialog.value = false
    certDrawer.value = false
    certDialog.value = false
    taskDialog.value = false
    expertDialog.value = false
    companyDialog.value = false
    vehicleDialog.value = false
    driverDialog.value = false
    editingApproved.value = false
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

// ------------------------------------------------------------------ 数据加载

function resetOrgs() {
  orgKeyword.value = ''
  orgType.value = ''
  orgAudit.value = ''
  void loadOrgs()
}

async function loadOrgs() {
  orgPage.value = 1
  try {
    orgs.value = await listResourceOrgs({
      keyword: orgKeyword.value.trim(),
      orgType: orgType.value,
      auditStatus: orgAudit.value,
    })
  } catch {
    orgs.value = []
  }
}

async function loadAllOrgs() {
  try {
    allOrgs.value = await listResourceOrgs({})
  } catch {
    allOrgs.value = []
  }
}

async function loadOrgLinks() {
  try {
    orgLinks.value = await listOrgLinks()
  } catch {
    orgLinks.value = []
  }
}

/** 全量仓库：机构、队伍、车辆、专家挂载下拉与列表回填共用 */
async function loadAllWarehouses() {
  try {
    allWarehouses.value = await listWarehouses()
  } catch {
    allWarehouses.value = []
  }
}

async function loadTeams() {
  try {
    teams.value = await listRescueTeams({
      keyword: teamKeyword.value.trim(),
      auditStatus: teamAudit.value,
    })
  } catch {
    teams.value = []
  }
}

async function loadAllTeams() {
  try {
    allTeams.value = await listRescueTeams({})
  } catch {
    allTeams.value = []
  }
}

async function loadStaff() {
  try {
    staff.value = await listRescueStaff({
      keyword: staffKeyword.value.trim(),
      certState: staffCert.value,
      auditStatus: staffAudit.value,
    })
  } catch {
    staff.value = []
  }
}

async function loadAllStaff() {
  try {
    allStaff.value = await listRescueStaff({})
  } catch {
    allStaff.value = []
  }
}

async function importStaffRows(options: UploadRequestOptions) {
  try {
    const count = await importStaffCsv(options.file)
    ElMessage.success(`已导入 ${count} 名人员，待审核`)
    await Promise.all([loadStaff(), loadAllStaff()])
  } catch {
    /* request 层提示 */
  }
}

async function downloadStaffTemplateFile() {
  try {
    saveBlob(await downloadStaffTemplate(), '人员导入模板.csv')
  } catch {
    /* request 层提示 */
  }
}

async function exportStaffFile() {
  try {
    saveBlob(await exportStaffCsv(), '应急人员.csv')
  } catch {
    /* request 层提示 */
  }
}

async function importVehicleRows(options: UploadRequestOptions) {
  try {
    const count = await importVehicleCsv(options.file)
    ElMessage.success(`已导入 ${count} 辆车，待审核`)
    await loadTransport()
  } catch {
    /* request 层提示 */
  }
}

async function downloadVehicleTemplateFile() {
  try {
    saveBlob(await downloadVehicleTemplate(), '车辆导入模板.csv')
  } catch {
    /* request 层提示 */
  }
}

async function exportVehicleFile() {
  try {
    saveBlob(await exportVehicleCsv(), '应急运输车辆.csv')
  } catch {
    /* request 层提示 */
  }
}

async function exportDriverFile() {
  try {
    saveBlob(await exportDrivers(), '应急运输驾驶员.csv')
  } catch {
    /* request 层提示 */
  }
}

async function loadTasks() {
  try {
    tasks.value = await listRescueTasks()
  } catch {
    tasks.value = []
  }
}

async function loadExperts(reset = true) {
  if (reset) expertPage.value = 1
  try {
    const page = await listExperts({
      keyword: expertKeyword.value.trim(),
      field: expertField.value.trim(),
      auditStatus: expertAudit.value,
      page: expertPage.value,
      pageSize: expertPageSize.value,
    })
    experts.value = page.records
    expertTotal.value = page.total
  } catch {
    experts.value = []
    expertTotal.value = 0
  }
}

/** 全量专家（大页拉取），失败静默降级为当前已选值兜底 */
async function loadAllExperts() {
  try {
    const page = await listExperts({ page: 1, pageSize: 500 })
    allExperts.value = page.records
  } catch {
    allExperts.value = []
  }
}

async function loadTransport() {
  const keyword = transportKeyword.value.trim()
  try {
    const [companyRows, vehicleRows, driverRows, allRows] = await Promise.all([
      listCompanies({ keyword, auditStatus: transportAudit.value }),
      listVehicles({ keyword, auditStatus: transportAudit.value }),
      listDrivers({ keyword, auditStatus: transportAudit.value }),
      listCompanies({}),
    ])
    companies.value = companyRows
    vehicles.value = vehicleRows
    drivers.value = driverRows
    allCompanies.value = allRows
  } catch {
    companies.value = []
    vehicles.value = []
    drivers.value = []
    allCompanies.value = []
  }
}

async function loadAllDrivers() {
  try {
    allDrivers.value = await listDrivers({})
  } catch {
    allDrivers.value = []
  }
}

// ------------------------------------------------------------------ 通用

function resetOrgForm() {
  Object.assign(orgForm, {
    emergencyOrgId: undefined,
    orgName: '',
    orgType: '救援机构',
    creditCode: '',
    address: '',
    warehouseId: null,
    phone: '',
    leader: '',
    leaderTitle: '',
    duties: '',
    coverage: '',
    eventTypes: '',
    staffCount: 0,
    auditRemark: undefined,
  })
}

function openOrgCreate() {
  resetOrgForm()
  markApprovedEdit(undefined, false)
  orgDialog.value = true
}

function openOrgEdit(row: EmergencyOrg) {
  resetOrgForm()
  // 白名单回填：不再透传已废弃的历史经纬度列
  Object.assign(orgForm, {
    emergencyOrgId: row.emergencyOrgId,
    orgName: row.orgName || '',
    orgType: row.orgType || '',
    creditCode: row.creditCode || '',
    address: row.address || '',
    warehouseId: row.warehouseId ?? null,
    phone: row.phone || '',
    leader: row.leader || '',
    leaderTitle: row.leaderTitle || '',
    duties: row.duties || '',
    coverage: row.coverage || '',
    eventTypes: row.eventTypes || '',
    staffCount: row.staffCount ?? 0,
  })
  markApprovedEdit(row, canOrgAudit.value)
  orgDialog.value = true
}

async function submitOrg() {
  if (!orgForm.orgName?.trim() || !orgForm.orgType) {
    ElMessage.warning('请填写机构名称并选择类型')
    return
  }
  submitting.value = true
  try {
    await saveResourceOrg({ ...orgForm, warehouseId: normalizeWarehouseId(orgForm.warehouseId) })
    ElMessage.success(
      orgForm.emergencyOrgId
        ? editingApproved.value
          ? '已更新并自动复核生效'
          : '机构已更新，需重新审核'
        : canOrgAudit.value
          ? '机构已新建并自动审核生效'
          : '机构已提交审核',
    )
    orgDialog.value = false
    await Promise.all([loadOrgs(), loadAllOrgs()])
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function removeOrg(row: EmergencyOrg) {
  const confirmed = await ElMessageBox.confirm(`确认删除「${row.orgName}」？`, '删除机构', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteResourceOrg(row.emergencyOrgId)
    ElMessage.success('已删除')
    await Promise.all([loadOrgs(), loadAllOrgs()])
  } catch {
    /* request 层提示 */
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

async function exportOrgs() {
  try {
    const blob = await exportResourceOrgs()
    saveBlob(blob, '应急机构.csv')
  } catch {
    /* request 层提示 */
  }
}

async function downloadTemplate() {
  try {
    const blob = await downloadResourceOrgTemplate()
    saveBlob(blob, '应急机构导入模板.csv')
  } catch {
    /* request 层提示 */
  }
}

async function importOrgs(options: UploadRequestOptions) {
  if (!canOrgImport.value) return
  try {
    const count = await importResourceOrgs(options.file)
    ElMessage.success(`已导入 ${count} 个机构，待审核`)
    await Promise.all([loadOrgs(), loadAllOrgs()])
  } catch {
    /* request 层提示 */
  }
}

function saveBlob(blob: globalThis.Blob, fileName: string) {
  downloadBlob(blob, fileName)
}

// ------------------------------------------------------------------ 协同

function openLink(row?: EmergencyOrgLink) {
  Object.assign(linkForm, {
    linkId: row?.linkId,
    fromOrgId: row?.fromOrgId,
    toOrgId: row?.toOrgId,
    linkName: row?.linkName || '',
    triggerCondition: row?.triggerCondition || '',
    actionDesc: row?.actionDesc || '',
    enabled: row?.enabled ?? 1,
  })
  linkDialog.value = true
}

async function submitLink() {
  if (!linkForm.fromOrgId || !linkForm.toOrgId || !linkForm.linkName?.trim()) {
    ElMessage.warning('请选择协同双方并填写协同名称')
    return
  }
  submitting.value = true
  try {
    await saveOrgLink(linkForm)
    ElMessage.success('协同关系已保存')
    linkDialog.value = false
    await loadOrgLinks()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function removeLink(row: EmergencyOrgLink) {
  const confirmed = await ElMessageBox.confirm(`确认删除「${row.linkName}」？`, '删除协同', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteOrgLink(row.linkId)
    ElMessage.success('已删除')
    await loadOrgLinks()
  } catch {
    /* request 层提示 */
  }
}

// ------------------------------------------------------------------ 队伍

function emergencyOrgName(id?: number | null) {
  if (id === null || id === undefined) return '—'
  return allOrgs.value.find((item) => item.emergencyOrgId === id)?.orgName || '—'
}

function openTeam(row?: RescueTeam) {
  Object.assign(teamForm, {
    teamId: row?.teamId,
    teamName: row?.teamName || '',
    teamType: row?.teamType || '综合救援',
    emergencyOrgId: row?.emergencyOrgId ?? null,
    peopleCount: row?.peopleCount ?? 0,
    leader: row?.leader || '',
    phone: row?.phone || '',
    location: row?.location || '',
    warehouseId: row?.warehouseId ?? null,
    eventTypes: row?.eventTypes || '',
    equipment: row?.equipment || '',
    expertNames: row?.expertNames || '',
    techLevel: row?.techLevel || '',
    teamStatus: row?.teamStatus || 'ON_DUTY',
  })
  markApprovedEdit(row, canTeamAudit.value)
  teamDialog.value = true
}

async function submitTeam() {
  if (!teamForm.teamName?.trim() || !teamForm.teamType) {
    ElMessage.warning('请填写队伍名称并选择类型')
    return
  }
  submitting.value = true
  try {
    await saveRescueTeam({ ...teamForm, warehouseId: normalizeWarehouseId(teamForm.warehouseId) })
    ElMessage.success(
      teamForm.teamId
        ? editingApproved.value
          ? '已更新并自动复核生效'
          : '队伍已更新，需重新审核'
        : canTeamAudit.value
          ? '队伍已新建并自动审核生效'
          : '队伍已提交审核',
    )
    teamDialog.value = false
    await Promise.all([loadTeams(), loadAllTeams()])
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function removeTeam(row: RescueTeam) {
  const confirmed = await ElMessageBox.confirm(`确认删除「${row.teamName}」？`, '删除队伍', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteRescueTeam(row.teamId)
    ElMessage.success('已删除')
    await Promise.all([loadTeams(), loadAllTeams()])
  } catch {
    /* request 层提示 */
  }
}

// ------------------------------------------------------------------ 人员

function openStaff(row?: RescueStaff) {
  Object.assign(staffForm, {
    staffId: row?.staffId,
    teamId: row?.teamId,
    staffName: row?.staffName || '',
    idCard: row?.idCard || '',
    gender: row?.gender || '男',
    birthMonth: row?.birthMonth || '',
    phone: row?.phone || '',
    post: row?.post || '抢险队员',
    staffStatus: row?.staffStatus || 'ON_DUTY',
    leaveEndDate: row?.leaveEndDate || '',
    taskBusy: row?.taskBusy ?? 0,
  })
  markApprovedEdit(row, canStaffAudit.value)
  staffDialog.value = true
}

async function submitStaff() {
  if (!staffForm.staffName?.trim()) {
    ElMessage.warning('请填写人员姓名')
    return
  }
  submitting.value = true
  try {
    await saveRescueStaff(staffForm)
    ElMessage.success(
      staffForm.staffId
        ? editingApproved.value
          ? '已更新并自动复核生效'
          : '人员已更新，需重新审核'
        : canStaffAudit.value
          ? '人员已新建并自动审核生效'
          : '人员已提交审核',
    )
    staffDialog.value = false
    await Promise.all([loadStaff(), loadAllStaff()])
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function removeStaff(row: RescueStaff) {
  const confirmed = await ElMessageBox.confirm(`确认删除人员「${row.staffName}」？`, '删除人员', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteRescueStaff(row.staffId)
    ElMessage.success('已删除')
    await Promise.all([loadStaff(), loadAllStaff()])
  } catch {
    /* request 层提示 */
  }
}

async function openCerts(row: RescueStaff) {
  certStaff.value = row
  certDrawer.value = true
  await loadCerts(row.staffId)
}

async function loadCerts(staffId: number) {
  try {
    certs.value = await listStaffCerts(staffId)
  } catch {
    certs.value = []
  }
}

function openCertForm(row?: StaffCert) {
  Object.assign(certForm, {
    certId: row?.certId,
    staffId: certStaff.value?.staffId,
    certName: row?.certName || '',
    certNo: row?.certNo || '',
    issuedDate: row?.issuedDate || '',
    expireDate: row?.expireDate || '',
    issuer: row?.issuer || '',
  })
  certDialog.value = true
}

async function submitCert() {
  if (!certForm.certName?.trim()) {
    ElMessage.warning('请填写资质名称')
    return
  }
  submitting.value = true
  try {
    await saveStaffCert({
      ...certForm,
      certNo: certForm.certNo?.trim() || null,
      issuedDate: certForm.issuedDate || null,
      expireDate: certForm.expireDate || null,
      issuer: certForm.issuer?.trim() || null,
    })
    ElMessage.success('资质已保存')
    certDialog.value = false
    if (certStaff.value) await loadCerts(certStaff.value.staffId)
    await loadStaff()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function removeCert(row: StaffCert) {
  const confirmed = await ElMessageBox.confirm(`确认删除资质「${row.certName}」？`, '删除资质', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteStaffCert(row.certId)
    ElMessage.success('已删除')
    if (certStaff.value) await loadCerts(certStaff.value.staffId)
    await loadStaff()
  } catch {
    /* request 层提示 */
  }
}

// ------------------------------------------------------------------ 人员任务

function openTask() {
  Object.assign(taskForm, { eventType: '交通事故', title: '', staffId: undefined })
  matchRows.value = []
  taskDialog.value = true
}

async function doMatch() {
  if (!taskForm.eventType) {
    ElMessage.warning('请选择事件类型')
    return
  }
  matching.value = true
  try {
    matchRows.value = await matchRescueStaff(taskForm.eventType)
    if (!matchRows.value.length) ElMessage.warning('没有匹配到持证且状态合适的人员')
  } catch {
    matchRows.value = []
  } finally {
    matching.value = false
  }
}

function selectMatchRow(row?: Record<string, unknown>) {
  taskForm.staffId = row?.staffId as number | undefined
}

async function submitTask() {
  if (!taskForm.staffId || !taskForm.title?.trim()) {
    ElMessage.warning('请选择人员并填写任务标题')
    return
  }
  submitting.value = true
  try {
    await createRescueTask(taskForm)
    ElMessage.success('任务已派发')
    taskDialog.value = false
    await Promise.all([loadTasks(), loadStaff(), loadAllStaff()])
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function acceptTask(row: RescueTask) {
  try {
    await acceptRescueTask(row.taskId)
    ElMessage.success('已接受任务')
    await Promise.all([loadTasks(), loadStaff(), loadAllStaff()])
  } catch {
    /* request 层提示 */
  }
}

async function completeTask(row: RescueTask) {
  try {
    await completeRescueTask(row.taskId)
    ElMessage.success('任务已完成')
    await Promise.all([loadTasks(), loadStaff(), loadAllStaff()])
  } catch {
    /* request 层提示 */
  }
}

async function cancelTask(row: RescueTask) {
  const confirmed = await ElMessageBox.confirm(`确认取消任务「${row.title}」？取消后将释放人员占用。`, '取消任务', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await cancelRescueTask(row.taskId)
    ElMessage.success('任务已取消，人员已释放')
    await Promise.all([loadTasks(), loadStaff(), loadAllStaff()])
  } catch {
    /* request 层提示 */
  }
}

// ------------------------------------------------------------------ 专家

function openExpert(row?: EmergencyExpert) {
  Object.assign(expertForm, {
    expertId: row?.expertId,
    expertName: row?.expertName || '',
    unit: row?.unit || '',
    birthMonth: row?.birthMonth || '',
    gender: row?.gender || '男',
    title: row?.title || '',
    post: row?.post || '',
    phone: row?.phone || '',
    address: row?.address || '',
    field: row?.field || '',
    specialties: row?.specialties || '',
    warehouseId: row?.warehouseId ?? null,
  })
  markApprovedEdit(row, canExpertAudit.value)
  expertDialog.value = true
}

async function submitExpert() {
  if (!expertForm.expertName?.trim()) {
    ElMessage.warning('请填写专家姓名')
    return
  }
  submitting.value = true
  try {
    await saveExpert({ ...expertForm, warehouseId: normalizeWarehouseId(expertForm.warehouseId) })
    ElMessage.success(
      expertForm.expertId
        ? editingApproved.value
          ? '已更新并自动复核生效'
          : '专家已更新，需重新审核'
        : canExpertAudit.value
          ? '专家已新建并自动审核生效'
          : '专家已提交审核',
    )
    expertDialog.value = false
    await Promise.all([loadExperts(), loadAllExperts()])
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function removeExpert(row: EmergencyExpert) {
  const confirmed = await ElMessageBox.confirm(`确认删除专家「${row.expertName}」？`, '删除专家', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteExpert(row.expertId)
    ElMessage.success('已删除')
    await Promise.all([loadExperts(), loadAllExperts()])
  } catch {
    /* request 层提示 */
  }
}

async function exportExperts() {
  try {
    const blob = await exportExpertDirectory()
    saveBlob(blob, '应急专家通讯录.csv')
  } catch {
    /* request 层提示 */
  }
}

// ------------------------------------------------------------------ 运力

function openCompany(row?: TransportCompany) {
  Object.assign(companyForm, {
    companyId: row?.companyId,
    companyName: row?.companyName || '',
    creditCode: row?.creditCode || '',
    companyType: row?.companyType || '客货运输',
    routes: row?.routes || '',
    contact: row?.contact || '',
    phone: row?.phone || '',
    address: row?.address || '',
    vehicleCount: row?.vehicleCount ?? 0,
    driverCount: row?.driverCount ?? 0,
  })
  markApprovedEdit(row, canTransportAudit.value)
  companyDialog.value = true
}

async function submitCompany() {
  if (!companyForm.companyName?.trim()) {
    ElMessage.warning('请填写企业名称')
    return
  }
  submitting.value = true
  try {
    await saveCompany(companyForm)
    ElMessage.success(
      companyForm.companyId
        ? editingApproved.value
          ? '已更新并自动复核生效'
          : '企业已更新，需重新审核'
        : canTransportAudit.value
          ? '企业已新建并自动审核生效'
          : '企业已提交审核',
    )
    companyDialog.value = false
    await loadTransport()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function removeCompany(row: TransportCompany) {
  const confirmed = await ElMessageBox.confirm(`确认删除企业「${row.companyName}」？`, '删除企业', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteCompany(row.companyId)
    ElMessage.success('已删除')
    await loadTransport()
  } catch {
    /* request 层提示 */
  }
}

function openVehicle(row?: TransportVehicle) {
  Object.assign(vehicleForm, {
    vehicleId: row?.vehicleId,
    plate: row?.plate || '',
    vehicleType: row?.vehicleType || '',
    capacity: row?.capacity || '',
    companyId: row?.companyId,
    driver: row?.driver || '',
    vehicleStatus: row?.vehicleStatus || 'AVAILABLE',
    location: row?.location || '',
    warehouseId: row?.warehouseId ?? null,
    mileage: row?.mileage ?? 0,
    insuranceExpire: row?.insuranceExpire || '',
    inspectionExpire: row?.inspectionExpire || '',
  })
  markApprovedEdit(row, canTransportAudit.value)
  vehicleDialog.value = true
}

async function submitVehicle() {
  if (!vehicleForm.plate?.trim() || !vehicleForm.vehicleType?.trim()) {
    ElMessage.warning('请填写车牌号和车辆类型')
    return
  }
  submitting.value = true
  try {
    await saveVehicle({ ...vehicleForm, warehouseId: normalizeWarehouseId(vehicleForm.warehouseId) })
    ElMessage.success(
      vehicleForm.vehicleId
        ? editingApproved.value
          ? '已更新并自动复核生效'
          : '车辆已更新，需重新审核'
        : canTransportAudit.value
          ? '车辆已新建并自动审核生效'
          : '车辆已提交审核',
    )
    vehicleDialog.value = false
    await loadTransport()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function removeVehicle(row: TransportVehicle) {
  const confirmed = await ElMessageBox.confirm(`确认删除车辆「${row.plate}」？`, '删除车辆', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteVehicle(row.vehicleId)
    ElMessage.success('已删除')
    await loadTransport()
  } catch {
    /* request 层提示 */
  }
}

function openDriver(row?: TransportDriver) {
  Object.assign(driverForm, {
    driverId: row?.driverId,
    driverName: row?.driverName || '',
    companyId: row?.companyId,
    phone: row?.phone || '',
    licenseType: row?.licenseType || 'A2',
    skillType: row?.skillType || '',
    licenseNo: row?.licenseNo || '',
    licenseExpire: row?.licenseExpire || '',
    driverStatus: row?.driverStatus || 'ON_DUTY',
    trips: row?.trips ?? 0,
  })
  markApprovedEdit(row, canTransportAudit.value)
  driverDialog.value = true
}

async function submitDriver() {
  if (!driverForm.driverName?.trim()) {
    ElMessage.warning('请填写驾驶员姓名')
    return
  }
  submitting.value = true
  try {
    await saveDriver(driverForm)
    ElMessage.success(
      driverForm.driverId
        ? editingApproved.value
          ? '已更新并自动复核生效'
          : '驾驶员已更新，需重新审核'
        : canTransportAudit.value
          ? '驾驶员已新建并自动审核生效'
          : '驾驶员已提交审核',
    )
    driverDialog.value = false
    await Promise.all([loadTransport(), loadAllDrivers()])
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function removeDriver(row: TransportDriver) {
  const confirmed = await ElMessageBox.confirm(`确认删除驾驶员「${row.driverName}」？`, '删除驾驶员', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteDriver(row.driverId)
    ElMessage.success('已删除')
    await Promise.all([loadTransport(), loadAllDrivers()])
  } catch {
    /* request 层提示 */
  }
}

// ------------------------------------------------------------------ 展示

const AUDIT_LABELS: Record<string, string> = { PENDING: '待审核', APPROVED: '已审核', REJECTED: '已驳回' }
const CERT_LABELS: Record<string, string> = {
  VALID: '有效',
  EXPIRING: '即将到期',
  EXPIRED: '已过期',
  NONE: '无资质',
}
const STAFF_STATUS_LABELS: Record<string, string> = {
  ON_DUTY: '在岗',
  STANDBY: '备勤',
  LEAVE: '休假',
  TRAINING: '培训',
}
const TASK_STATUS_LABELS: Record<string, string> = {
  PENDING: '待接受',
  ACCEPTED: '已接受',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
}
const VEHICLE_STATUS_LABELS: Record<string, string> = {
  AVAILABLE: '可用',
  IN_USE: '在用',
  REPAIR: '维修',
  DISABLED: '停用',
}

function auditLabel(status: string) {
  return AUDIT_LABELS[status] || status
}

function auditTag(status: string) {
  return status === 'APPROVED' ? 'success' : status === 'REJECTED' ? 'danger' : 'warning'
}

function certLabel(state?: string) {
  return CERT_LABELS[state || 'NONE'] || '无资质'
}

function certTag(state?: string) {
  return state === 'VALID' ? 'success' : state === 'EXPIRING' ? 'warning' : state === 'EXPIRED' ? 'danger' : 'info'
}

function staffStatusLabel(status: string) {
  return STAFF_STATUS_LABELS[status] || status
}

/** 今日值守状态标签语气：请假 danger / 值班 primary / 轮休 info / 可用 success */
function dutyHintTag(hint: string): 'danger' | 'primary' | 'info' | 'success' {
  if (hint === '值守请假中') return 'danger'
  if (hint === '今日值班') return 'primary'
  if (hint === '今日轮休') return 'info'
  return 'success'
}

function ageOf(birthMonth?: string | null) {
  if (!birthMonth) return '—'
  const parts = birthMonth.split('-')
  if (parts.length < 1) return '—'
  const year = Number(parts[0])
  const month = parts.length > 1 ? Number(parts[1]) : 1
  if (!year || Number.isNaN(year)) return '—'
  const now = new Date()
  let age = now.getFullYear() - year
  if (now.getMonth() + 1 < month) age--
  return age > 0 ? `${age} 岁` : '—'
}

function companyName(id: number | null | undefined) {
  return (
    allCompanies.value.find((item) => item.companyId === id)?.companyName ||
    companies.value.find((item) => item.companyId === id)?.companyName ||
    '—'
  )
}

function teamName(id: number | null | undefined) {
  return allTeams.value.find((item) => item.teamId === id)?.teamName || '—'
}

function taskStatusLabel(status: string) {
  return TASK_STATUS_LABELS[status] || status
}

function vehicleStatusLabel(status: string) {
  return VEHICLE_STATUS_LABELS[status] || status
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
        <el-button :icon="Refresh" :loading="loading" circle title="刷新" @click="reload" />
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
          <el-button v-if="canExpertExport" :icon="Download" @click="exportExperts">通讯录</el-button>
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

    <div class="page-card">
      <!-- ------------------------------------------------------------------ 机构 -->
      <div v-show="tab === 'org'" class="tab-pane">
          <div class="toolbar">
            <el-input
              v-model="orgKeyword"
              placeholder="机构名称 / 负责人 / 职能"
              clearable
              style="width: 220px"
              @keyup.enter="loadOrgs"
            />
            <el-select v-model="orgType" placeholder="机构类型" clearable style="width: 140px">
              <el-option v-for="item in orgTypes" :key="item" :label="item" :value="item" />
            </el-select>
            <el-select v-model="orgAudit" placeholder="审核状态" clearable style="width: 130px">
              <el-option label="待审核" value="PENDING" />
              <el-option label="已审核" value="APPROVED" />
              <el-option label="已驳回" value="REJECTED" />
            </el-select>
            <el-button type="primary" :icon="Search" @click="loadOrgs">查询</el-button>
            <el-button @click="resetOrgs">重置</el-button>
          </div>
          <el-table v-loading="loading" :data="pagedOrgs" size="small" row-key="emergencyOrgId" empty-text="暂无机构">
            <el-table-column prop="orgName" label="机构名称" min-width="220" show-overflow-tooltip />
            <el-table-column prop="orgType" label="类型" width="100" />
            <el-table-column prop="leader" label="负责人" width="120">
              <template #default="{ row }">{{ row.leader || '—' }} {{ row.leaderTitle || '' }}</template>
            </el-table-column>
            <el-table-column prop="phone" label="联系电话" width="140" />
            <el-table-column label="挂载仓库" min-width="180" show-overflow-tooltip>
              <template #default="{ row }">{{ warehouseLabel(row) }}</template>
            </el-table-column>
            <el-table-column prop="duties" label="职能与覆盖" min-width="240" show-overflow-tooltip>
              <template #default="{ row }">
                {{ row.duties || '—' }}<span class="muted">｜{{ row.coverage || '—' }}</span>
              </template>
            </el-table-column>
            <el-table-column label="审核" width="100" align="center" fixed="right">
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
            <el-table-column label="操作" width="200" fixed="right" align="right">
              <template #default="{ row }">
                <el-button v-if="canOrgEdit" link type="primary" @click="openOrgEdit(row)">编辑</el-button>
                <el-button
                  v-if="canOrgAudit && row.auditStatus === 'PENDING'"
                  link
                  type="success"
                  @click="auditRow('org', row.emergencyOrgId, true)"
                  >通过</el-button
                >
                <el-dropdown
                  v-if="(canOrgAudit && row.auditStatus === 'PENDING') || canOrgDelete"
                  trigger="click"
                >
                  <el-button link type="primary">更多<el-icon><ArrowDown /></el-icon></el-button>
                  <template #dropdown>
                    <el-dropdown-menu>
                      <el-dropdown-item
                        v-if="canOrgAudit && row.auditStatus === 'PENDING'"
                        @click="auditRow('org', row.emergencyOrgId, false)"
                        >退回</el-dropdown-item
                      >
                      <el-dropdown-item v-if="canOrgDelete" divided @click="removeOrg(row)"
                        >删除</el-dropdown-item
                      >
                    </el-dropdown-menu>
                  </template>
                </el-dropdown>
              </template>
            </el-table-column>
          </el-table>
          <AppPagination
            v-model:page="orgPage"
            v-model:page-size="orgPageSize"
            :total="orgs.length"
          />

          <div class="section-head">
            <span>机构协同关系</span>
            <el-button v-if="canOrgLink" size="small" :icon="Plus" @click="openLink()">新增协同</el-button>
          </div>
          <el-table :data="orgLinks" size="small" row-key="linkId" empty-text="暂无协同关系">
            <el-table-column prop="linkName" label="协同名称" min-width="180" />
            <el-table-column label="协同双方" min-width="260">
              <template #default="{ row }">{{ row.fromName }} → {{ row.toName }}</template>
            </el-table-column>
            <el-table-column prop="triggerCondition" label="触发条件" min-width="180" />
            <el-table-column prop="actionDesc" label="协同动作" min-width="240" show-overflow-tooltip />
            <el-table-column label="操作" width="150" fixed="right" align="right">
              <template #default="{ row }">
                <el-button v-if="canOrgLink" link type="primary" @click="openLink(row)">编辑</el-button>
                <el-button v-if="canOrgLink" link type="danger" @click="removeLink(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
      </div>

        <!-- ------------------------------------------------------------------ 队伍人员 -->
        <div v-show="tab === 'staff'" class="tab-pane">
          <el-tabs v-model="staffTab">
            <el-tab-pane label="救援队伍" name="team">
              <div class="toolbar">
                <el-input
                  v-model="teamKeyword"
                  placeholder="队伍名称 / 驻地"
                  clearable
                  style="width: 200px"
                  @keyup.enter="loadTeams"
                />
                <el-select v-model="teamAudit" placeholder="审核状态" clearable style="width: 130px">
                  <el-option label="待审核" value="PENDING" />
                  <el-option label="已审核" value="APPROVED" />
                  <el-option label="已驳回" value="REJECTED" />
                </el-select>
                <el-button type="primary" :icon="Search" @click="loadTeams">查询</el-button>
              </div>
              <el-table :data="teams" size="small" row-key="teamId" empty-text="暂无队伍">
                <el-table-column prop="teamName" label="队伍名称" min-width="220" />
                <el-table-column prop="teamType" label="类型" width="110" />
                <el-table-column label="所属应急机构" min-width="180" show-overflow-tooltip>
                  <template #default="{ row }">{{
                    row.emergencyOrgName || emergencyOrgName(row.emergencyOrgId)
                  }}</template>
                </el-table-column>
                <el-table-column label="挂载仓库" min-width="180" show-overflow-tooltip>
                  <template #default="{ row }">{{ warehouseLabel(row) }}</template>
                </el-table-column>
                <el-table-column prop="leader" label="队长 / 电话" width="160">
                  <template #default="{ row }">{{ row.leader || '—' }} / {{ row.phone || '—' }}</template>
                </el-table-column>
                <el-table-column prop="location" label="驻地" min-width="170" show-overflow-tooltip />
                <el-table-column prop="peopleCount" label="规模" width="70" align="center" />
                <el-table-column prop="eventTypes" label="处置事件" min-width="180" show-overflow-tooltip />
                <el-table-column label="审核" width="100" align="center">
                  <template #default="{ row }">
                    <el-tooltip
                      :disabled="!(row.auditStatus === 'REJECTED' && row.auditRemark)"
                      :content="`退回原因：${row.auditRemark || ''}`"
                      placement="top"
                    >
                      <el-tag :type="auditTag(row.auditStatus)" size="small">{{ auditLabel(row.auditStatus) }}</el-tag>
                    </el-tooltip>
                    <div v-if="row.auditStatus === 'REJECTED' && row.auditRemark" class="muted remark-line">
                      {{ row.auditRemark }}
                    </div>
                  </template>
                </el-table-column>
                <el-table-column label="操作" width="210" fixed="right" align="right">
                  <template #default="{ row }">
                    <el-button v-if="canTeamEdit" link type="primary" @click="openTeam(row)">编辑</el-button>
                    <el-button
                      v-if="canTeamAudit && row.auditStatus === 'PENDING'"
                      link
                      type="success"
                      @click="auditRow('team', row.teamId, true)"
                      >通过</el-button
                    >
                    <el-button
                      v-if="canTeamAudit && row.auditStatus === 'PENDING'"
                      link
                      type="warning"
                      @click="auditRow('team', row.teamId, false)"
                      >退回</el-button
                    >
                    <el-button v-if="canTeamEdit" link type="danger" @click="removeTeam(row)">删除</el-button>
                  </template>
                </el-table-column>
              </el-table>
            </el-tab-pane>

            <el-tab-pane label="应急人员" name="person">
              <div class="toolbar">
                <el-input
                  v-model="staffKeyword"
                  placeholder="姓名 / 岗位 / 电话"
                  clearable
                  style="width: 200px"
                  @keyup.enter="loadStaff"
                />
                <el-select v-model="staffCert" placeholder="资质状态" clearable style="width: 160px">
                  <el-option label="预警（已过期/即将到期）" value="WARN" />
                  <el-option label="有效" value="VALID" />
                  <el-option label="即将到期" value="EXPIRING" />
                  <el-option label="已过期" value="EXPIRED" />
                  <el-option label="无资质" value="NONE" />
                </el-select>
                <el-select v-model="staffAudit" placeholder="审核状态" clearable style="width: 130px">
                  <el-option label="待审核" value="PENDING" />
                  <el-option label="已审核" value="APPROVED" />
                  <el-option label="已驳回" value="REJECTED" />
                </el-select>
                <el-button type="primary" :icon="Search" @click="loadStaff">查询</el-button>
              </div>
              <el-table :data="staff" size="small" row-key="staffId" empty-text="暂无人员">
                <el-table-column prop="staffName" label="姓名" width="110" />
                <el-table-column label="所属队伍" min-width="200">
                  <template #default="{ row }">{{ row.teamName || teamName(row.teamId) }}</template>
                </el-table-column>
                <el-table-column prop="post" label="岗位" width="120" />
                <el-table-column label="年龄" width="70" align="center">
                  <template #default="{ row }">{{ ageOf(row.birthMonth) }}</template>
                </el-table-column>
                <el-table-column prop="phone" label="联系方式" width="130" />
                <el-table-column label="资质" width="100" align="center">
                  <template #default="{ row }">
                    <el-tag :type="certTag(row.certState)" size="small">{{ certLabel(row.certState) }}</el-tag>
                  </template>
                </el-table-column>
                <el-table-column label="状态" width="90" align="center">
                  <template #default="{ row }">{{ staffStatusLabel(row.staffStatus) }}</template>
                </el-table-column>
                <el-table-column label="今日值守" width="110" align="center">
                  <template #default="{ row }">
                    <el-tag
                      v-if="row.dutyAvailabilityHint"
                      size="small"
                      effect="light"
                      :type="dutyHintTag(row.dutyAvailabilityHint)"
                      >{{ row.dutyAvailabilityHint }}</el-tag
                    >
                    <span v-else class="muted">—</span>
                  </template>
                </el-table-column>
                <el-table-column label="任务占用" width="90" align="center">
                  <template #default="{ row }">
                    <el-tag :type="row.taskBusy ? 'warning' : 'info'" size="small">{{
                      row.taskBusy ? '占用' : '空闲'
                    }}</el-tag>
                  </template>
                </el-table-column>
                <el-table-column label="离岗截止" width="110" align="center">
                  <template #default="{ row }">{{ row.leaveEndDate || '—' }}</template>
                </el-table-column>
                <el-table-column label="审核" width="100" align="center">
                  <template #default="{ row }">
                    <el-tooltip
                      :disabled="!(row.auditStatus === 'REJECTED' && row.auditRemark)"
                      :content="`退回原因：${row.auditRemark || ''}`"
                      placement="top"
                    >
                      <el-tag :type="auditTag(row.auditStatus)" size="small">{{ auditLabel(row.auditStatus) }}</el-tag>
                    </el-tooltip>
                    <div v-if="row.auditStatus === 'REJECTED' && row.auditRemark" class="muted remark-line">
                      {{ row.auditRemark }}
                    </div>
                  </template>
                </el-table-column>
                <el-table-column label="操作" width="200" fixed="right" align="right">
                  <template #default="{ row }">
                    <el-button v-if="canStaffEdit" link type="primary" @click="openStaff(row)">编辑</el-button>
                    <el-button link type="primary" @click="openCerts(row)">资质</el-button>
                    <el-button
                      v-if="canStaffAudit && row.auditStatus === 'PENDING'"
                      link
                      type="success"
                      @click="auditRow('staff', row.staffId, true)"
                      >通过</el-button
                    >
                    <el-dropdown
                      v-if="(canStaffAudit && row.auditStatus === 'PENDING') || canStaffEdit"
                      trigger="click"
                    >
                      <el-button link type="primary">更多<el-icon><ArrowDown /></el-icon></el-button>
                      <template #dropdown>
                        <el-dropdown-menu>
                          <el-dropdown-item
                            v-if="canStaffAudit && row.auditStatus === 'PENDING'"
                            @click="auditRow('staff', row.staffId, false)"
                            >退回</el-dropdown-item
                          >
                          <el-dropdown-item v-if="canStaffEdit" divided @click="removeStaff(row)"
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
              <el-table :data="tasks" size="small" row-key="taskId" empty-text="暂无任务">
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
                <el-table-column label="操作" width="160" fixed="right" align="right">
                  <template #default="{ row }">
                    <el-button
                      v-if="canStaffTask && row.taskStatus === 'PENDING'"
                      link
                      type="primary"
                      @click="acceptTask(row)"
                      >接受</el-button
                    >
                    <el-button
                      v-if="canStaffTask && !row.eventId && row.taskStatus === 'ACCEPTED'"
                      link
                      type="success"
                      @click="completeTask(row)"
                      >完成</el-button
                    >
                    <el-button
                      v-if="canStaffTask && !row.eventId && ['PENDING', 'ACCEPTED'].includes(row.taskStatus)"
                      link
                      type="danger"
                      @click="cancelTask(row)"
                      >取消</el-button
                    >
                    <span v-if="row.eventId" class="muted">随事件闭环释放</span>
                  </template>
                </el-table-column>
              </el-table>
            </el-tab-pane>
          </el-tabs>
        </div>

        <!-- ------------------------------------------------------------------ 专家 -->
        <div v-show="tab === 'expert'" class="tab-pane">
          <div class="toolbar">
            <el-input
              v-model="expertKeyword"
              placeholder="姓名 / 单位 / 领域 / 特长"
              clearable
              style="width: 220px"
              @keyup.enter="loadExperts"
            />
            <el-input v-model="expertField" placeholder="专业领域" clearable style="width: 160px" />
            <el-select v-model="expertAudit" placeholder="审核状态" clearable style="width: 130px">
              <el-option label="待审核" value="PENDING" />
              <el-option label="已审核" value="APPROVED" />
              <el-option label="已驳回" value="REJECTED" />
            </el-select>
            <el-button type="primary" :icon="Search" @click="loadExperts()">查询</el-button>
          </div>
          <el-table :data="experts" size="small" row-key="expertId" empty-text="暂无专家">
            <el-table-column prop="expertName" label="姓名" width="100" />
            <el-table-column prop="unit" label="所属单位" min-width="170" />
            <el-table-column label="挂载仓库" min-width="180" show-overflow-tooltip>
              <template #default="{ row }">{{ warehouseLabel(row) }}</template>
            </el-table-column>
            <el-table-column prop="field" label="专业领域" width="150" />
            <el-table-column prop="specialties" label="专业特长" min-width="200" show-overflow-tooltip />
            <el-table-column prop="phone" label="联系方式" width="130" />
            <el-table-column label="审核" width="100" align="center">
              <template #default="{ row }">
                <el-tooltip
                  :disabled="!(row.auditStatus === 'REJECTED' && row.auditRemark)"
                  :content="`退回原因：${row.auditRemark || ''}`"
                  placement="top"
                >
                  <el-tag :type="auditTag(row.auditStatus)" size="small">{{ auditLabel(row.auditStatus) }}</el-tag>
                </el-tooltip>
                <div v-if="row.auditStatus === 'REJECTED' && row.auditRemark" class="muted remark-line">
                  {{ row.auditRemark }}
                </div>
              </template>
            </el-table-column>
            <el-table-column label="操作" width="210" fixed="right" align="right">
              <template #default="{ row }">
                <el-button v-if="canExpertEdit" link type="primary" @click="openExpert(row)">编辑</el-button>
                <el-button
                  v-if="canExpertAudit && row.auditStatus === 'PENDING'"
                  link
                  type="success"
                  @click="auditRow('expert', row.expertId, true)"
                  >通过</el-button
                >
                <el-button
                  v-if="canExpertAudit && row.auditStatus === 'PENDING'"
                  link
                  type="warning"
                  @click="auditRow('expert', row.expertId, false)"
                  >退回</el-button
                >
                <el-button v-if="canExpertDelete" link type="danger" @click="removeExpert(row)">删除</el-button>
              </template>
            </el-table-column>
          </el-table>
          <AppPagination
            v-model:page="expertPage"
            v-model:page-size="expertPageSize"
            :total="expertTotal"
            @change="loadExperts(false)"
          />
        </div>

        <!-- ------------------------------------------------------------------ 运力 -->
        <div v-show="tab === 'transport'" class="tab-pane">
          <div class="toolbar">
            <el-input
              v-model="transportKeyword"
              placeholder="企业 / 车牌 / 驾驶员"
              clearable
              style="width: 220px"
              @keyup.enter="loadTransport"
            />
            <el-select v-model="transportAudit" placeholder="审核状态" clearable style="width: 130px">
              <el-option label="待审核" value="PENDING" />
              <el-option label="已审核" value="APPROVED" />
              <el-option label="已驳回" value="REJECTED" />
            </el-select>
            <el-button type="primary" :icon="Search" @click="loadTransport">查询</el-button>
          </div>
          <el-tabs v-model="transportTab">
            <el-tab-pane label="运输企业" name="company">
              <el-table :data="companies" size="small" row-key="companyId" empty-text="暂无企业">
                <el-table-column prop="companyName" label="企业名称" min-width="230" />
                <el-table-column prop="companyType" label="企业类型" width="130" />
                <el-table-column prop="routes" label="固定班线" min-width="160" show-overflow-tooltip />
                <el-table-column prop="contact" label="联系人" width="110" />
                <el-table-column prop="phone" label="联系电话" width="140" />
                <el-table-column prop="vehicleCount" label="车辆" width="70" align="center" />
                <el-table-column prop="driverCount" label="驾驶员" width="80" align="center" />
                <el-table-column label="审核" width="100" align="center">
                  <template #default="{ row }">
                    <el-tooltip
                      :disabled="!(row.auditStatus === 'REJECTED' && row.auditNote)"
                      :content="`退回原因：${row.auditNote || ''}`"
                      placement="top"
                    >
                      <el-tag :type="auditTag(row.auditStatus)" size="small">{{ auditLabel(row.auditStatus) }}</el-tag>
                    </el-tooltip>
                    <div v-if="row.auditStatus === 'REJECTED' && row.auditNote" class="muted remark-line">
                      {{ row.auditNote }}
                    </div>
                  </template>
                </el-table-column>
                <el-table-column label="操作" width="210" fixed="right" align="right">
                  <template #default="{ row }">
                    <el-button v-if="canTransportEdit" link type="primary" @click="openCompany(row)"
                      >编辑</el-button
                    >
                    <el-button
                      v-if="canTransportAudit && row.auditStatus === 'PENDING'"
                      link
                      type="success"
                      @click="auditRow('company', row.companyId, true)"
                      >通过</el-button
                    >
                    <el-button
                      v-if="canTransportAudit && row.auditStatus === 'PENDING'"
                      link
                      type="warning"
                      @click="auditRow('company', row.companyId, false)"
                      >退回</el-button
                    >
                    <el-button v-if="canTransportEdit" link type="danger" @click="removeCompany(row)"
                      >删除</el-button
                    >
                  </template>
                </el-table-column>
              </el-table>
            </el-tab-pane>
            <el-tab-pane label="车辆" name="vehicle">
              <el-table :data="vehicles" size="small" row-key="vehicleId" empty-text="暂无车辆">
                <el-table-column prop="plate" label="车牌" width="120" />
                <el-table-column prop="vehicleType" label="类型" min-width="140" />
                <el-table-column prop="capacity" label="载重/能力" width="120" />
                <el-table-column label="所属企业" min-width="200">
                  <template #default="{ row }">{{ companyName(row.companyId) }}</template>
                </el-table-column>
                <el-table-column label="挂载仓库" min-width="180" show-overflow-tooltip>
                  <template #default="{ row }">{{ warehouseLabel(row) }}</template>
                </el-table-column>
                <el-table-column prop="driver" label="驾驶员" width="100" />
                <el-table-column label="状态" width="90" align="center">
                  <template #default="{ row }">{{ vehicleStatusLabel(row.vehicleStatus) }}</template>
                </el-table-column>
                <el-table-column prop="location" label="当前位置" min-width="160" show-overflow-tooltip />
                <el-table-column label="审核" width="100" align="center">
                  <template #default="{ row }">
                    <el-tooltip
                      :disabled="!(row.auditStatus === 'REJECTED' && row.auditRemark)"
                      :content="`退回原因：${row.auditRemark || ''}`"
                      placement="top"
                    >
                      <el-tag :type="auditTag(row.auditStatus)" size="small">{{ auditLabel(row.auditStatus) }}</el-tag>
                    </el-tooltip>
                    <div v-if="row.auditStatus === 'REJECTED' && row.auditRemark" class="muted remark-line">
                      {{ row.auditRemark }}
                    </div>
                  </template>
                </el-table-column>
                <el-table-column label="操作" width="210" fixed="right" align="right">
                  <template #default="{ row }">
                    <el-button v-if="canTransportEdit" link type="primary" @click="openVehicle(row)"
                      >编辑</el-button
                    >
                    <el-button
                      v-if="canTransportAudit && row.auditStatus === 'PENDING'"
                      link
                      type="success"
                      @click="auditRow('vehicle', row.vehicleId, true)"
                      >通过</el-button
                    >
                    <el-button
                      v-if="canTransportAudit && row.auditStatus === 'PENDING'"
                      link
                      type="warning"
                      @click="auditRow('vehicle', row.vehicleId, false)"
                      >退回</el-button
                    >
                    <el-button v-if="canTransportEdit" link type="danger" @click="removeVehicle(row)"
                      >删除</el-button
                    >
                  </template>
                </el-table-column>
              </el-table>
            </el-tab-pane>
            <el-tab-pane label="驾驶员" name="driver">
              <el-table :data="drivers" size="small" row-key="driverId" empty-text="暂无驾驶员">
                <el-table-column prop="driverName" label="姓名" width="110" />
                <el-table-column label="所属企业" min-width="220">
                  <template #default="{ row }">{{ companyName(row.companyId) }}</template>
                </el-table-column>
                <el-table-column prop="phone" label="联系电话" width="140" />
                <el-table-column prop="licenseType" label="准驾" width="80" align="center" />
                <el-table-column prop="skillType" label="技能分类" width="120" />
                <el-table-column prop="licenseExpire" label="驾驶证有效期" width="130" />
                <el-table-column prop="trips" label="出勤" width="70" align="center" />
                <el-table-column label="审核" width="100" align="center">
                  <template #default="{ row }">
                    <el-tooltip
                      :disabled="!(row.auditStatus === 'REJECTED' && row.auditRemark)"
                      :content="`退回原因：${row.auditRemark || ''}`"
                      placement="top"
                    >
                      <el-tag :type="auditTag(row.auditStatus)" size="small">{{ auditLabel(row.auditStatus) }}</el-tag>
                    </el-tooltip>
                    <div v-if="row.auditStatus === 'REJECTED' && row.auditRemark" class="muted remark-line">
                      {{ row.auditRemark }}
                    </div>
                  </template>
                </el-table-column>
                <el-table-column label="操作" width="210" fixed="right" align="right">
                  <template #default="{ row }">
                    <el-button v-if="canTransportEdit" link type="primary" @click="openDriver(row)"
                      >编辑</el-button
                    >
                    <el-button
                      v-if="canTransportAudit && row.auditStatus === 'PENDING'"
                      link
                      type="success"
                      @click="auditRow('driver', row.driverId, true)"
                      >通过</el-button
                    >
                    <el-button
                      v-if="canTransportAudit && row.auditStatus === 'PENDING'"
                      link
                      type="warning"
                      @click="auditRow('driver', row.driverId, false)"
                      >退回</el-button
                    >
                    <el-button v-if="canTransportEdit" link type="danger" @click="removeDriver(row)"
                      >删除</el-button
                    >
                  </template>
                </el-table-column>
              </el-table>
            </el-tab-pane>
          </el-tabs>
        </div>
    </div>

    <!-- 机构表单 -->
    <el-dialog v-model="orgDialog" :title="orgForm.emergencyOrgId ? '编辑应急机构' : '新增应急机构'" width="640px" align-center>
      <el-form label-position="top">
        <el-row :gutter="12">
          <el-col :span="12"
            ><el-form-item label="机构名称" required
              ><el-input v-model="orgForm.orgName" placeholder="如省医疗急救中心"
            /></el-form-item>
          </el-col>
          <el-col :span="12"
            ><el-form-item label="机构类型" required>
              <el-select v-model="orgForm.orgType" style="width: 100%">
                <el-option v-for="item in orgTypes" :key="item" :label="item" :value="item" /> </el-select></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="统一社会信用代码"
              ><el-input v-model="orgForm.creditCode" /></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="联系电话"><el-input v-model="orgForm.phone" /></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="负责人"><el-input v-model="orgForm.leader" /></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="负责人职务"><el-input v-model="orgForm.leaderTitle" /></el-form-item
          ></el-col>
          <el-col :span="24"
            ><el-form-item label="详细地址"><el-input v-model="orgForm.address" /></el-form-item
          ></el-col>
          <el-col :span="24"
            ><el-form-item label="挂载仓库（可选）">
              <el-select
                v-model="orgForm.warehouseId"
                clearable
                filterable
                placeholder="选择后将在资源总览地图对应仓库点位展示"
                style="width: 100%"
              >
                <el-option
                  v-for="item in mountWarehouseOptions(orgForm.warehouseId)"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                  :disabled="item.disabled"
                />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="核心职能"><el-input v-model="orgForm.duties" /></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="覆盖范围"><el-input v-model="orgForm.coverage" /></el-form-item
          ></el-col>
          <el-col :span="16"
            ><el-form-item label="事件类型">
              <el-select
                v-model="orgEventValues"
                multiple
                filterable
                clearable
                allow-create
                default-first-option
                placeholder="请选择事件类型"
                style="width: 100%"
              >
                <el-option v-for="item in orgEventOptions" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="8"
            ><el-form-item label="人员规模"
              ><el-input-number v-model="orgForm.staffCount" :min="0" style="width: 100%"
            /></el-form-item>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button @click="orgDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitOrg">保存</el-button>
      </template>
    </el-dialog>

    <!-- 协同表单 -->
    <el-dialog v-model="linkDialog" :title="linkForm.linkId ? '编辑协同关系' : '新增协同关系'" width="560px">
      <el-form label-position="top">
        <el-form-item label="协同名称" required><el-input v-model="linkForm.linkName" /></el-form-item>
        <el-row :gutter="12">
          <el-col :span="12"
            ><el-form-item label="机构 A" required>
              <el-select v-model="linkForm.fromOrgId" filterable style="width: 100%">
                <el-option v-for="item in allOrgs" :key="item.emergencyOrgId" :label="item.orgName" :value="item.emergencyOrgId" />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="机构 B" required>
              <el-select v-model="linkForm.toOrgId" filterable style="width: 100%">
                <el-option v-for="item in allOrgs" :key="item.emergencyOrgId" :label="item.orgName" :value="item.emergencyOrgId" />
              </el-select></el-form-item
          ></el-col>
        </el-row>
        <el-form-item label="触发条件"><el-input v-model="linkForm.triggerCondition" /></el-form-item>
        <el-form-item label="协同动作"><el-input v-model="linkForm.actionDesc" type="textarea" :rows="2" /></el-form-item>
        <el-form-item label="启用"
          ><el-switch v-model="linkForm.enabled" :active-value="1" :inactive-value="0"
        /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="linkDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitLink">保存</el-button>
      </template>
    </el-dialog>

    <!-- 队伍表单 -->
    <el-dialog v-model="teamDialog" :title="teamForm.teamId ? '编辑队伍' : '新增队伍'" width="600px" align-center>
      <el-form label-position="top">
        <el-row :gutter="12">
          <el-col :span="16"
            ><el-form-item label="队伍名称" required><el-input v-model="teamForm.teamName" /></el-form-item
          ></el-col>
          <el-col :span="8"
            ><el-form-item label="队伍类型" required>
              <el-select v-model="teamForm.teamType" style="width: 100%">
                <el-option v-for="item in teamTypes" :key="item" :label="item" :value="item" />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="24"
            ><el-form-item label="所属应急机构（可选）">
              <el-select
                v-model="teamForm.emergencyOrgId"
                clearable
                filterable
                placeholder="请选择所属应急机构"
                style="width: 100%"
              >
                <el-option
                  v-for="item in allOrgs"
                  :key="item.emergencyOrgId"
                  :label="item.orgName"
                  :value="item.emergencyOrgId"
                />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="8"
            ><el-form-item label="队长">
              <el-select
                v-model="teamForm.leader"
                filterable
                clearable
                allow-create
                default-first-option
                placeholder="请选择本机构应急人员"
                style="width: 100%"
                @change="onTeamLeaderChange"
              >
                <el-option
                  v-for="item in leaderOptions"
                  :key="item.staffName"
                  :label="item.phone ? `${item.staffName}（${item.phone}）` : item.staffName"
                  :value="item.staffName"
                />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="8"
            ><el-form-item label="联系电话"><el-input v-model="teamForm.phone" /></el-form-item
          ></el-col>
          <el-col :span="8"
            ><el-form-item label="队伍规模"
              ><el-input-number v-model="teamForm.peopleCount" :min="0" style="width: 100%"
            /></el-form-item>
          </el-col>
          <el-col :span="24"
            ><el-form-item label="驻地"><el-input v-model="teamForm.location" /></el-form-item
          ></el-col>
          <el-col :span="24"
            ><el-form-item label="挂载仓库（可选）">
              <el-select
                v-model="teamForm.warehouseId"
                clearable
                filterable
                placeholder="选择后将在资源总览地图对应仓库点位展示"
                style="width: 100%"
              >
                <el-option
                  v-for="item in mountWarehouseOptions(teamForm.warehouseId)"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                  :disabled="item.disabled"
                />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="24"
            ><el-form-item label="处置事件类型">
              <el-select
                v-model="teamEventValues"
                multiple
                filterable
                clearable
                allow-create
                default-first-option
                placeholder="请选择处置事件类型"
                style="width: 100%"
              >
                <el-option v-for="item in teamEventOptions" :key="item" :label="item" :value="item" />
              </el-select>
            </el-form-item>
          </el-col>
          <el-col :span="24"
            ><el-form-item label="主要装备"><el-input v-model="teamForm.equipment" /></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="专家名单">
              <el-select
                v-model="teamExpertValues"
                multiple
                filterable
                clearable
                allow-create
                default-first-option
                placeholder="从专家库选择或临时录入"
                style="width: 100%"
              >
                <el-option v-for="item in teamExpertOptions" :key="item" :label="item" :value="item" />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="技术水平">
              <el-select v-model="teamForm.techLevel" clearable placeholder="请选择技术水平" style="width: 100%">
                <el-option
                  v-for="item in dictOptions.emg_team_tech_level"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select></el-form-item
          ></el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button @click="teamDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitTeam">保存</el-button>
      </template>
    </el-dialog>

    <!-- 人员表单 -->
    <el-dialog v-model="staffDialog" :title="staffForm.staffId ? '编辑人员' : '新增人员'" width="600px" align-center>
      <el-form label-position="top">
        <el-row :gutter="12">
          <el-col :span="10"
            ><el-form-item label="姓名" required><el-input v-model="staffForm.staffName" /></el-form-item
          ></el-col>
          <el-col :span="7"
            ><el-form-item label="性别">
              <el-select v-model="staffForm.gender" style="width: 100%">
                <el-option label="男" value="男" /><el-option label="女" value="女" />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="7"
            ><el-form-item label="出生年月">
              <el-date-picker
                v-model="staffForm.birthMonth"
                type="month"
                value-format="YYYY-MM"
                placeholder="选择年月"
                style="width: 100%"
              /></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="所属队伍">
              <el-select v-model="staffForm.teamId" clearable style="width: 100%">
                <el-option v-for="item in allTeams" :key="item.teamId" :label="item.teamName" :value="item.teamId" />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="岗位">
              <el-select
                v-model="staffForm.post"
                filterable
                clearable
                allow-create
                default-first-option
                placeholder="请选择岗位"
                style="width: 100%"
              >
                <el-option
                  v-for="item in dictOptions.emg_rescue_post"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="联系电话"><el-input v-model="staffForm.phone" /></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="身份证号"><el-input v-model="staffForm.idCard" /></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="人员状态">
              <el-select v-model="staffForm.staffStatus" style="width: 100%">
                <el-option v-for="item in staffStatuses" :key="item.value" :label="item.label" :value="item.value" />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="离岗截止日期">
              <el-date-picker
                v-model="staffForm.leaveEndDate"
                type="date"
                value-format="YYYY-MM-DD"
                placeholder="当天及之前不参与匹配"
                style="width: 100%"
              /></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="任务占用">
              <el-tag :type="staffForm.taskBusy ? 'warning' : 'info'" size="small">{{
                staffForm.taskBusy ? '占用中' : '空闲'
              }}</el-tag>
              <span class="switch-hint">由任务派发与事件处置自动维护，不可手工调整</span></el-form-item
            ></el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button @click="staffDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitStaff">保存</el-button>
      </template>
    </el-dialog>

    <!-- 资质抽屉 -->
    <el-drawer v-model="certDrawer" :title="`${certStaff?.staffName || ''} · 资质证书`" size="var(--drawer-sm)">
      <div class="toolbar">
        <span class="muted">有效期不足 {{ certs[0]?.warnDays ?? 60 }} 天会标记为即将到期</span>
        <el-button v-if="canStaffCert" type="primary" size="small" :icon="Plus" @click="openCertForm()"
          >新增资质</el-button
        >
      </div>
      <el-table :data="certs" size="small" empty-text="暂无资质">
        <el-table-column prop="certName" label="资质" min-width="160" />
        <el-table-column prop="certNo" label="证书编号" width="130" />
        <el-table-column prop="expireDate" label="有效期至" width="110" />
        <el-table-column label="状态" width="100" align="center">
          <template #default="{ row }">
            <el-tag :type="certTag(row.state)" size="small">{{ certLabel(row.state) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="120" fixed="right" align="right">
          <template #default="{ row }">
            <el-button v-if="canStaffCert" link type="primary" @click="openCertForm(row)">编辑</el-button>
            <el-button v-if="canStaffCert" link type="danger" @click="removeCert(row)">删除</el-button>
          </template>
        </el-table-column>
      </el-table>
    </el-drawer>

    <el-dialog v-model="certDialog" :title="certForm.certId ? '编辑资质' : '新增资质'" width="480px">
      <el-form label-position="top">
        <el-form-item label="资质名称" required><el-input v-model="certForm.certName" /></el-form-item>
        <el-form-item label="证书编号"><el-input v-model="certForm.certNo" /></el-form-item>
        <el-row :gutter="12">
          <el-col :span="12"
            ><el-form-item label="发证日期"
              ><el-date-picker v-model="certForm.issuedDate" type="date" value-format="YYYY-MM-DD" style="width: 100%"
            /></el-form-item>
          </el-col>
          <el-col :span="12"
            ><el-form-item label="有效期至"
              ><el-date-picker v-model="certForm.expireDate" type="date" value-format="YYYY-MM-DD" style="width: 100%"
            /></el-form-item>
          </el-col>
        </el-row>
        <el-form-item label="发证机构"><el-input v-model="certForm.issuer" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="certDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitCert">保存</el-button>
      </template>
    </el-dialog>

    <!-- 任务派发 -->
    <el-dialog v-model="taskDialog" title="派发人员任务" width="640px">
      <el-form label-position="top">
        <el-row :gutter="12">
          <el-col :span="12"
            ><el-form-item label="事件类型" required>
              <el-select v-model="taskForm.eventType" style="width: 100%">
                <el-option
                  v-for="item in dictOptions.emg_event_type"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="任务标题" required><el-input v-model="taskForm.title" /></el-form-item
          ></el-col>
        </el-row>
        <el-form-item label="指定人员（可直接选择或下方按资质匹配）" required>
          <el-select v-model="taskForm.staffId" filterable clearable placeholder="请选择派发人员" style="width: 100%">
            <el-option
              v-for="item in allStaff"
              :key="item.staffId"
              :label="`${item.staffName}${item.teamName ? ` · ${item.teamName}` : ''}${item.post ? `（${item.post}）` : ''}`"
              :value="item.staffId"
            />
          </el-select>
        </el-form-item>
        <el-button :loading="matching" @click="doMatch">按事件类型匹配持证人员</el-button>
        <el-table
          v-if="matchRows.length"
          :data="matchRows"
          size="small"
          class="match-table"
          highlight-current-row
          @current-change="selectMatchRow"
        >
          <el-table-column width="46">
            <template #default="{ row }">
              <el-radio v-model="taskForm.staffId" :value="row.staffId"><span /></el-radio>
            </template>
          </el-table-column>
          <el-table-column prop="staffName" label="人员" width="100" />
          <el-table-column prop="teamName" label="队伍" min-width="180" />
          <el-table-column prop="post" label="岗位" width="110" />
          <el-table-column label="匹配资质" min-width="160">
            <template #default="{ row }">{{ (row.matchedCerts || []).join('、') || '—' }}</template>
          </el-table-column>
        </el-table>
      </el-form>
      <template #footer>
        <el-button @click="taskDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitTask">派发</el-button>
      </template>
    </el-dialog>

    <!-- 专家表单 -->
    <el-dialog v-model="expertDialog" :title="expertForm.expertId ? '编辑专家' : '新增专家'" width="600px">
      <el-form label-position="top">
        <el-row :gutter="12">
          <el-col :span="8"
            ><el-form-item label="姓名" required><el-input v-model="expertForm.expertName" /></el-form-item
          ></el-col>
          <el-col :span="8"
            ><el-form-item label="所属单位"><el-input v-model="expertForm.unit" /></el-form-item
          ></el-col>
          <el-col :span="8"
            ><el-form-item label="职称"><el-input v-model="expertForm.title" /></el-form-item
          ></el-col>
          <el-col :span="8"
            ><el-form-item label="职务"><el-input v-model="expertForm.post" /></el-form-item
          ></el-col>
          <el-col :span="8"
            ><el-form-item label="性别">
              <el-select v-model="expertForm.gender" style="width: 100%">
                <el-option label="男" value="男" /><el-option label="女" value="女" />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="8"
            ><el-form-item label="出生年月">
              <el-date-picker
                v-model="expertForm.birthMonth"
                type="month"
                value-format="YYYY-MM"
                placeholder="选择年月"
                style="width: 100%"
              /></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="联系电话"><el-input v-model="expertForm.phone" /></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="专业领域"><el-input v-model="expertForm.field" /></el-form-item
          ></el-col>
          <el-col :span="24"
            ><el-form-item label="专业特长"><el-input v-model="expertForm.specialties" /></el-form-item
          ></el-col>
          <el-col :span="24"
            ><el-form-item label="家庭住址"><el-input v-model="expertForm.address" /></el-form-item
          ></el-col>
          <el-col :span="24"
            ><el-form-item label="挂载仓库（可选）">
              <el-select
                v-model="expertForm.warehouseId"
                clearable
                filterable
                placeholder="选择后将在资源总览地图对应仓库点位展示"
                style="width: 100%"
              >
                <el-option
                  v-for="item in mountWarehouseOptions(expertForm.warehouseId)"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                  :disabled="item.disabled"
                />
              </el-select></el-form-item
          ></el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button @click="expertDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitExpert">保存</el-button>
      </template>
    </el-dialog>

    <!-- 运力表单 -->
    <el-dialog v-model="companyDialog" :title="companyForm.companyId ? '编辑企业' : '新增企业'" width="560px">
      <el-form label-position="top">
        <el-form-item label="企业名称" required><el-input v-model="companyForm.companyName" /></el-form-item>
        <el-row :gutter="12">
          <el-col :span="12"
            ><el-form-item label="统一社会信用代码"><el-input v-model="companyForm.creditCode" /></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="企业类型">
              <el-select v-model="companyForm.companyType" style="width: 100%">
                <el-option label="客货运输" value="客货运输" />
                <el-option label="固定班线旅游客车" value="固定班线旅游客车" />
              </el-select></el-form-item
            ></el-col>
          <el-col :span="24"
            ><el-form-item label="固定班线"
              ><el-input v-model="companyForm.routes" placeholder="如 石家庄—保定 每日 2 班"
            /></el-form-item>
          </el-col>
          <el-col :span="12"
            ><el-form-item label="联系人"><el-input v-model="companyForm.contact" /></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="联系电话"><el-input v-model="companyForm.phone" /></el-form-item
          ></el-col>
          <el-col :span="6"
            ><el-form-item label="车辆数"
              ><el-input-number v-model="companyForm.vehicleCount" :min="0" style="width: 100%"
            /></el-form-item>
          </el-col>
          <el-col :span="6"
            ><el-form-item label="驾驶员数"
              ><el-input-number v-model="companyForm.driverCount" :min="0" style="width: 100%"
            /></el-form-item>
          </el-col>
          <el-col :span="24"
            ><el-form-item label="地址"><el-input v-model="companyForm.address" /></el-form-item
          ></el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button @click="companyDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitCompany">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="vehicleDialog" :title="vehicleForm.vehicleId ? '编辑车辆' : '新增车辆'" width="580px" align-center>
      <el-form label-position="top">
        <el-row :gutter="12">
          <el-col :span="10"
            ><el-form-item label="车牌号" required><el-input v-model="vehicleForm.plate" /></el-form-item
          ></el-col>
          <el-col :span="14"
            ><el-form-item label="车辆类型" required>
              <el-select
                v-model="vehicleForm.vehicleType"
                filterable
                clearable
                allow-create
                default-first-option
                placeholder="请选择车辆类型"
                style="width: 100%"
              >
                <el-option
                  v-for="item in dictOptions.emg_transport_vehicle_type"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="载重/能力"><el-input v-model="vehicleForm.capacity" /></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="所属企业">
              <el-select
                v-model="vehicleForm.companyId"
                clearable
                style="width: 100%"
                @change="onVehicleCompanyChange"
              >
                <el-option v-for="item in allCompanies" :key="item.companyId" :label="item.companyName" :value="item.companyId" />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="驾驶员">
              <el-select
                v-model="vehicleForm.driver"
                filterable
                clearable
                allow-create
                default-first-option
                placeholder="请选择或录入驾驶员"
                :no-data-text="vehicleForm.companyId != null ? '该企业暂无驾驶员，可手动录入' : '暂无驾驶员'"
                style="width: 100%"
              >
                <el-option
                  v-for="item in vehicleDriverOptions"
                  :key="item.driverId"
                  :label="item.driverName"
                  :value="item.driverName"
                />
              </el-select>
              <div
                v-if="vehicleForm.companyId != null && !vehicleDriverOptions.length"
                class="muted"
              >
                该企业暂无驾驶员，可手动录入
              </div>
            </el-form-item>
          </el-col>
          <el-col :span="12"
            ><el-form-item label="车辆状态">
              <el-select v-model="vehicleForm.vehicleStatus" style="width: 100%">
                <el-option label="可用" value="AVAILABLE" /><el-option label="在用" value="IN_USE" />
                <el-option label="维修" value="REPAIR" /><el-option label="停用" value="DISABLED" />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="24"
            ><el-form-item label="当前位置"><el-input v-model="vehicleForm.location" /></el-form-item
          ></el-col>
          <el-col :span="24"
            ><el-form-item label="挂载仓库（可选）">
              <el-select
                v-model="vehicleForm.warehouseId"
                clearable
                filterable
                placeholder="选择后将在资源总览地图对应仓库点位展示"
                style="width: 100%"
              >
                <el-option
                  v-for="item in mountWarehouseOptions(vehicleForm.warehouseId)"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                  :disabled="item.disabled"
                />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="保险到期"
              ><el-date-picker v-model="vehicleForm.insuranceExpire" type="date" value-format="YYYY-MM-DD" style="width: 100%"
            /></el-form-item>
          </el-col>
          <el-col :span="12"
            ><el-form-item label="年检到期"
              ><el-date-picker v-model="vehicleForm.inspectionExpire" type="date" value-format="YYYY-MM-DD" style="width: 100%"
            /></el-form-item>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button @click="vehicleDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitVehicle">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="driverDialog" :title="driverForm.driverId ? '编辑驾驶员' : '新增驾驶员'" width="520px">
      <el-form label-position="top">
        <el-row :gutter="12">
          <el-col :span="12"
            ><el-form-item label="姓名" required><el-input v-model="driverForm.driverName" /></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="所属企业">
              <el-select v-model="driverForm.companyId" clearable style="width: 100%">
                <el-option v-for="item in allCompanies" :key="item.companyId" :label="item.companyName" :value="item.companyId" />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="联系电话"><el-input v-model="driverForm.phone" /></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="准驾车型">
              <el-select v-model="driverForm.licenseType" clearable placeholder="请选择准驾车型" style="width: 100%">
                <el-option
                  v-for="item in dictOptions.emg_driver_license_type"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="技能分类">
              <el-select
                v-model="driverSkillValues"
                multiple
                filterable
                clearable
                allow-create
                default-first-option
                placeholder="请选择技能分类"
                style="width: 100%"
              >
                <el-option v-for="item in driverSkillOptions" :key="item" :label="item" :value="item" />
              </el-select></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="驾驶证号"><el-input v-model="driverForm.licenseNo" /></el-form-item
          ></el-col>
          <el-col :span="12"
            ><el-form-item label="驾驶证有效期"
              ><el-date-picker v-model="driverForm.licenseExpire" type="date" value-format="YYYY-MM-DD" style="width: 100%"
            /></el-form-item>
          </el-col>
        </el-row>
      </el-form>
      <template #footer>
        <el-button @click="driverDialog = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitDriver">保存</el-button>
      </template>
    </el-dialog>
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
.toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.toolbar-right {
  display: flex;
  gap: 8px;
  margin-left: auto;
  flex-wrap: wrap;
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
.match-table {
  margin-top: 12px;
}
.remark-line {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 88px;
  margin-top: 2px;
}

/* 锁高工作区：外层零滚动，页签内容区内部滚动 */
.resource-page {
  gap: var(--space-3);
}

.page-card {
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  overflow: hidden;
  padding: 0;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
  box-shadow: var(--shadow);
}

.tab-pane {
  min-height: 0;
  flex: 1;
  overflow: auto;
  padding: 10px 16px;
}
</style>
