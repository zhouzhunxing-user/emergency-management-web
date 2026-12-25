<script setup lang="ts">
import { Refresh, Search } from '@element-plus/icons-vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
/* global File, Event, HTMLInputElement */
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  assignJob,
  deviceTypes,
  getDeviceExport,
  getDevices,
  getDeviceTemplate,
  getPersonnel,
  getRegistryOptions,
  importDevices,
  jobTypes,
  locationTypes,
  personTypes,
  saveDevice,
  savePersonnel,
} from '@/api/dutyAttendanceRegistry'
import type {
  AttendanceDevice,
  DeviceForm,
  JobType,
  PersonForm,
  Personnel,
} from '@/api/dutyAttendanceRegistry'
import { useAuthStore } from '@/stores/auth'
import { downloadBlob } from '@/utils/download'

const auth = useAuthStore()
const canEdit = computed(
  () => !auth.readOnly && auth.hasPermission('emg:duty:attendance:registry:edit'),
)
const canExport = computed(() => auth.hasPermission('emg:duty:attendance:registry:export'))
const visible = ref(false)
const section = ref<'people' | 'devices'>('people')
const isPeople = computed(() => section.value === 'people')
const loading = ref(false)
const failed = ref(false)
const people = ref<Personnel[]>([])
const devices = ref<AttendanceDevice[]>([])
const total = ref(0)
const page = ref(1)
const size = ref(20)
const searchText = ref('')
const keyword = ref('')
const type = ref('')
const editor = ref<'person' | 'device' | 'assignment' | 'import'>()
const editId = ref<number>()
const assignment = ref<JobType>()
const assignmentName = ref('')
const personForm = ref<PersonForm>(emptyPerson())
const deviceForm = ref<DeviceForm>(emptyDevice())
const options = ref<Awaited<ReturnType<typeof getRegistryOptions>>>()
const optionsLoading = ref(false)
const file = ref<File>()
const saving = ref(false)
const exporting = ref(false)
const formVisible = computed({
  get: () => !!editor.value,
  set: (value) => {
    if (!value) editor.value = undefined
  },
})
const title = computed(() => {
  if (editor.value === 'assignment') return '设置考勤岗位'
  if (editor.value === 'import') return '批量导入设备'
  if (editor.value === 'person') return editId.value ? '编辑临时 / 外协人员' : '登记临时 / 外协人员'
  return editId.value ? '编辑设备档案' : '登记设备'
})
const canSave = computed(() => {
  if (!canEdit.value || saving.value || optionsLoading.value) return false
  if (editor.value === 'assignment') return !!assignment.value
  if (!options.value) return false
  if (editor.value === 'import') return !!file.value
  if (editor.value === 'person') {
    const p = personForm.value
    return !!(p.personName.trim() && p.deptId && p.jobType)
  }
  const d = deviceForm.value
  return !!(
    d.deviceType &&
    d.locationType &&
    d.location.trim() &&
    d.deptId &&
    d.jobType
  )
})

const labelWithId = (option: { id: number; label: string }) => option.label
function emptyPerson(): PersonForm {
  return { personnelNo: '', personName: '', personType: 'TEMPORARY', enabled: true }
}
function emptyDevice(): DeviceForm {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
  return { deviceNo: '', location: '', enabledOn: today, enabled: true }
}
let generation = 0
async function load() {
  if (!visible.value) return
  const current = ++generation
  loading.value = true
  failed.value = false
  people.value = []
  devices.value = []
  try {
    const query = { page: page.value, size: size.value, keyword: keyword.value, type: type.value }
    if (isPeople.value) {
      const result = await getPersonnel(query)
      if (current === generation) {
        people.value = result.records
        total.value = result.total
      }
    } else {
      const result = await getDevices(query)
      if (current === generation) {
        devices.value = result.records
        total.value = result.total
      }
    }
  } catch {
    if (current === generation) {
      failed.value = true
      total.value = 0
    }
  } finally {
    if (current === generation) loading.value = false
  }
}
function open() {
  visible.value = true
}
defineExpose({ open })
watch([visible, section, page, size, type, keyword], () => {
  if (visible.value) void load()
  else {
    generation++
    editor.value = undefined
    people.value = []
    devices.value = []
    total.value = 0
  }
})
watch(
  () => auth.scopeVersion,
  () => {
    visible.value = false
    editor.value = undefined
    generation++
  },
)
function switchSection(value: string | number | boolean | undefined) {
  section.value = value === 'devices' ? 'devices' : 'people'
  searchText.value = ''
  keyword.value = ''
  type.value = ''
  page.value = 1
  total.value = 0
}
function search() {
  const value = searchText.value.trim()
  if (page.value === 1 && keyword.value === value) void load()
  else {
    page.value = 1
    keyword.value = value
  }
}
async function loadOptions() {
  const scope = auth.scopeVersion
  options.value = undefined
  optionsLoading.value = true
  try {
    const data = await getRegistryOptions()
    if (scope === auth.scopeVersion) options.value = data
  } catch {
    /* The request layer displays the error. */
  } finally {
    optionsLoading.value = false
  }
}
function editPerson(row?: Personnel) {
  editId.value = row?.personId
  if (row?.personType === 'FORMAL') {
    assignmentName.value = row.personName
    assignment.value = row.jobType ?? undefined
    editor.value = 'assignment'
    return
  }
  personForm.value = row
    ? {
        personnelNo: row.personnelNo ?? '',
        personName: row.personName,
        personType: row.personType,
        deptId: row.deptId ?? undefined,
        jobType: row.jobType ?? undefined,
        enabled: row.enabled,
      }
    : emptyPerson()
  editor.value = 'person'
  void loadOptions()
}
function editDevice(row?: AttendanceDevice) {
  editId.value = row?.deviceId
  deviceForm.value = row
    ? {
        deviceNo: row.deviceNo,
        deviceType: row.deviceType,
        locationType: row.locationType,
        location: row.location,
        deptId: row.deptId,
        jobType: row.jobType,
        enabledOn: row.enabledOn,
        ownerId: row.ownerId,
        enabled: row.enabled,
      }
    : emptyDevice()
  editor.value = 'device'
  void loadOptions()
}
function openImport() {
  editor.value = 'import'
  file.value = undefined
  void loadOptions()
}
function pickFile(event: Event) {
  const input = event.target as HTMLInputElement
  file.value = undefined
  const value = input.files?.[0]
  if (value && (!/\.csv$/i.test(value.name) || value.size > 512 * 1024)) {
    ElMessage.warning('请选择不超过 512KB 的 CSV 文件')
    input.value = ''
  } else file.value = value
}
function download(text: string, filename: string) {
  downloadBlob(new globalThis.Blob([text], { type: 'text/csv;charset=utf-8' }), filename)
}
async function exportCsv(template = false) {
  const scope = auth.scopeVersion
  exporting.value = true
  try {
    const text = template
      ? await getDeviceTemplate()
      : await getDeviceExport({ keyword: keyword.value, type: type.value })
    if (scope === auth.scopeVersion)
      download(text, template ? '设备导入模板.csv' : '打卡设备台账.csv')
  } catch {
    /* The request layer displays the error. */
  } finally {
    exporting.value = false
  }
}
async function save() {
  if (!canSave.value) return
  saving.value = true
  const scope = auth.scopeVersion
  try {
    let message = '已保存'
    if (editor.value === 'assignment' && editId.value && assignment.value)
      await assignJob(editId.value, assignment.value)
    else if (editor.value === 'person') await savePersonnel(personForm.value, editId.value)
    else if (editor.value === 'device') await saveDevice(deviceForm.value, editId.value)
    else if (editor.value === 'import' && file.value)
      message = `已导入 ${await importDevices(file.value)} 台设备`
    else return
    if (scope !== auth.scopeVersion) return
    ElMessage.success(message)
    editor.value = undefined
    if (page.value !== 1) page.value = 1
    else void load()
  } catch {
    /* Keep user input when a request fails. */
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <el-drawer v-model="visible" title="人员与设备台账" size="var(--drawer-lg)" append-to-body>
    <div class="registry-header">
      <el-radio-group
        :model-value="section"
        class="app-pill-tabs"
        aria-label="台账类型"
        @update:model-value="switchSection"
      >
        <el-radio-button value="people">人员</el-radio-button>
        <el-radio-button value="devices">打卡设备</el-radio-button>
      </el-radio-group>
      <span
        >{{ auth.currentOrg?.orgName }}{{ auth.includeChildren ? ' · 含下级（只读）' : '' }}</span
      >
    </div>
    <p v-if="isPeople" class="hint">
      正式人员来自系统组织架构，姓名、工号、部门在系统管理维护；此处仅设置考勤岗位分类。临时和外协人员在此登记，不会创建系统账号。
    </p>
    <p v-else class="hint">
      在此维护本级考勤打卡设备档案与启用状态。
    </p>
    <AppFilterBar actions-end>
      <el-input
        v-model="searchText"
        class="app-filter-keyword"
        :placeholder="isPeople ? '人员姓名 / 编号' : '设备编号 / 安装位置'"
        clearable
        maxlength="100"
        :aria-label="isPeople ? '筛选人员' : '筛选设备'"
        @keyup.enter="search"
        @clear="search"
      />
      <el-select
        v-model="type"
        clearable
        placeholder="全部类型"
        aria-label="筛选类型"
        @change="page = 1"
      >
        <template v-if="isPeople"
          ><el-option
            v-for="(label, value) in personTypes"
            :key="value"
            :label="label"
            :value="value"
        /></template>
        <template v-else
          ><el-option
            v-for="(label, value) in deviceTypes"
            :key="value"
            :label="label"
            :value="value"
        /></template>
      </el-select>
      <template #actions>
        <el-button v-if="!isPeople && canEdit" @click="openImport">批量导入</el-button>
        <el-button v-if="!isPeople && canExport" :loading="exporting" @click="exportCsv()"
          >导出台账</el-button
        >
        <el-button v-if="canEdit" type="primary" @click="isPeople ? editPerson() : editDevice()">{{
          isPeople ? '登记人员' : '登记设备'
        }}</el-button>
        <el-button type="primary" :icon="Search" :loading="loading" @click="search">查询</el-button>
        <el-button :icon="Refresh" circle title="刷新" aria-label="刷新" :loading="loading" @click="load" />
      </template>
    </AppFilterBar>
    <el-alert v-if="failed" title="台账加载失败，可重新查询。" type="error" :closable="false" />
    <el-table
      v-if="isPeople"
      key="people"
      v-loading="loading"
      :data="people"
    >
      <el-table-column prop="personName" label="姓名" min-width="110" />
      <el-table-column label="工号 / 编号" min-width="120"
        ><template #default="{ row }">{{ row.personnelNo || '—' }}</template></el-table-column
      >
      <el-table-column label="来源" width="82"
        ><template #default="{ row }: { row: Personnel }">{{
          personTypes[row.personType]
        }}</template></el-table-column
      >
      <el-table-column prop="orgName" label="机构" min-width="120" />
      <el-table-column label="部门" min-width="120"
        ><template #default="{ row }">{{ row.deptName || '未分配' }}</template></el-table-column
      >
      <el-table-column label="考勤岗位" width="100"
        ><template #default="{ row }: { row: Personnel }">{{
          row.jobType ? jobTypes[row.jobType] : '未分类'
        }}</template></el-table-column
      >
      <el-table-column label="状态" width="85" align="center"><template #default="{ row }"
          ><AppStatusTag
            :status="row.enabled ? '启用' : '停用'"
            :type="row.enabled ? 'success' : 'info'" /></template
        ></el-table-column
      >
      <el-table-column v-if="canEdit" label="操作" width="100" fixed="right" align="center"><template #default="{ row }"
          ><el-button link type="primary" @click="editPerson(row)">{{
            row.personType === 'FORMAL' ? '设置岗位' : '编辑'
          }}</el-button></template
        ></el-table-column
      >
      <template #empty>
        <AppEmptyState compact description="暂无符合条件的人员" />
      </template>
    </el-table>
    <el-table
      v-else
      key="devices"
      v-loading="loading"
      :data="devices"
    >
      <el-table-column prop="deviceNo" label="设备编号" min-width="115" />
      <el-table-column label="数据来源" width="105">
        <template #default="{ row }">
          <span>{{ row.dataSource === 'EXTERNAL' ? '外部同步' : '人工登记' }}</span>
        </template>
      </el-table-column>
      <el-table-column label="类型" width="105"
        ><template #default="{ row }: { row: AttendanceDevice }">{{
          deviceTypes[row.deviceType]
        }}</template></el-table-column
      >
      <el-table-column label="安装位置" min-width="170" show-overflow-tooltip
        ><template #default="{ row }: { row: AttendanceDevice }"
          >{{ locationTypes[row.locationType] }} · {{ row.location }}</template
        ></el-table-column
      >
      <el-table-column label="绑定部门 / 岗位" min-width="150"
        ><template #default="{ row }: { row: AttendanceDevice }"
          >{{ row.orgName }} · {{ row.deptName || '—' }} · {{ jobTypes[row.jobType] }}</template
        ></el-table-column
      >
      <el-table-column prop="enabledOn" label="启用日期" width="110" />
      <el-table-column label="责任人" width="100"
        ><template #default="{ row }">{{ row.ownerName || '—' }}</template></el-table-column
      >
      <el-table-column label="状态" min-width="96" align="center"><template #default="{ row }"
          ><AppStatusTag
            :status="row.enabled ? '启用' : '停用'"
            :type="row.enabled ? 'success' : 'info'" /></template
        ></el-table-column
      >
      <el-table-column v-if="canEdit" label="操作" width="70" fixed="right" align="center"><template #default="{ row }"
          ><el-button link type="primary" @click="editDevice(row)">编辑</el-button></template
        ></el-table-column
      >
      <template #empty>
        <AppEmptyState compact description="暂无符合条件的设备" />
      </template>
    </el-table>
    <AppPagination
      v-model:page="page"
      v-model:page-size="size"
      :total="total"
      class="registry-pagination"
    />
  </el-drawer>

  <el-dialog
    v-model="formVisible"
    :title="title"
    width="min(640px, 94vw)"
    align-center
    append-to-body
    destroy-on-close
    :close-on-click-modal="!saving"
    :close-on-press-escape="!saving"
    :show-close="!saving"
  >
    <el-form v-loading="optionsLoading" label-position="top" @submit.prevent="save">
      <template v-if="editor === 'assignment'">
        <el-form-item label="人员">{{ assignmentName }}</el-form-item>
        <el-form-item label="考勤岗位" required
          ><el-select v-model="assignment"
            ><el-option
              v-for="(label, value) in jobTypes"
              :key="value"
              :label="label"
              :value="value" /></el-select
        ></el-form-item>
        <p class="hint">分类保存在值守业务，不修改系统角色，也不回算原始打卡。</p>
      </template>
      <template v-else-if="editor === 'person'">
        <div class="form-grid">
          <el-form-item label="人员类型" required
            ><el-select v-model="personForm.personType"
              ><el-option label="临时" value="TEMPORARY" /><el-option
                label="外协"
                value="CONTRACTOR" /></el-select
          ></el-form-item>
          <el-form-item label="人员编号"
            ><el-input v-model="personForm.personnelNo" maxlength="100" placeholder="留空自动生成"
          /></el-form-item>
        </div>
        <div class="form-grid">
          <el-form-item label="姓名" required
            ><el-input v-model="personForm.personName" maxlength="64"
          /></el-form-item>
          <el-form-item label="所属部门" required
            ><el-select v-model="personForm.deptId" filterable placeholder="选择本级部门"
              ><el-option
                v-for="option in options?.departments"
                :key="option.id"
                :label="option.label"
                :value="option.id" /></el-select
          ></el-form-item>
        </div>
        <div class="form-grid">
          <el-form-item label="考勤岗位" required
            ><el-select v-model="personForm.jobType"
              ><el-option
                v-for="(label, value) in jobTypes"
                :key="value"
                :label="label"
                :value="value" /></el-select
          ></el-form-item>
          <el-form-item label="管理状态"
            ><el-switch v-model="personForm.enabled" active-text="启用" inactive-text="停用"
          /></el-form-item>
        </div>
      </template>
      <template v-else-if="editor === 'device'">
        <div class="form-grid">
          <el-form-item label="设备编号"
            ><el-input v-model="deviceForm.deviceNo" maxlength="64" placeholder="留空自动生成"
          /></el-form-item>
          <el-form-item label="设备类型" required
            ><el-select v-model="deviceForm.deviceType"
              ><el-option
                v-for="(label, value) in deviceTypes"
                :key="value"
                :label="label"
                :value="value" /></el-select
          ></el-form-item>
        </div>
        <div class="form-grid">
          <el-form-item label="安装区域" required
            ><el-select v-model="deviceForm.locationType"
              ><el-option
                v-for="(label, value) in locationTypes"
                :key="value"
                :label="label"
                :value="value" /></el-select
          ></el-form-item>
          <el-form-item label="详细位置" required
            ><el-input v-model="deviceForm.location" maxlength="200"
          /></el-form-item>
        </div>
        <div class="form-grid">
          <el-form-item label="绑定部门" required
            ><el-select v-model="deviceForm.deptId" filterable placeholder="选择本级部门"
              ><el-option
                v-for="option in options?.departments"
                :key="option.id"
                :label="labelWithId(option)"
                :value="option.id" /></el-select
          ></el-form-item>
          <el-form-item label="绑定岗位" required
            ><el-select v-model="deviceForm.jobType"
              ><el-option
                v-for="(label, value) in jobTypes"
                :key="value"
                :label="label"
                :value="value" /></el-select
          ></el-form-item>
        </div>
        <div class="form-grid">
          <el-form-item label="启用日期"
            ><el-date-picker v-model="deviceForm.enabledOn" type="date" value-format="YYYY-MM-DD" placeholder="默认今日"
          /></el-form-item>
          <el-form-item label="责任人"
            ><el-select v-model="deviceForm.ownerId" clearable filterable placeholder="默认当前操作人"
              ><el-option
                v-for="option in options?.owners"
                :key="option.id"
                :label="labelWithId(option)"
                :value="option.id" /></el-select
          ></el-form-item>
        </div>
        <el-form-item label="管理状态"
          ><el-switch v-model="deviceForm.enabled" active-text="启用" inactive-text="停用"
        /></el-form-item>
      </template>
      <template v-else-if="editor === 'import'">
        <p class="hint">
          请先下载导入模板，按表头填写后上传（每批最多 500 台）。仅新增本级设备，不覆盖已有编号。
        </p>
        <el-button :loading="exporting" @click="exportCsv(true)">下载导入模板</el-button>
        <details class="registry-lookup">
          <summary>查看本级部门和责任人参考编号</summary>
          <div class="registry-lookup-cols">
            <ul>
              <li v-for="option in options?.departments" :key="option.id">
                {{ option.label }}（{{ option.id }}）
              </li>
            </ul>
            <ul>
              <li v-for="option in options?.owners" :key="option.id">
                {{ option.label }}（{{ option.id }}）
              </li>
            </ul>
          </div>
        </details>
        <input
          type="file"
          accept=".csv,text/csv"
          aria-label="选择设备 CSV 文件"
          @change="pickFile"
        />
      </template>
      <el-alert
        v-if="editor !== 'assignment' && !options && !optionsLoading"
        title="基础数据加载失败，请关闭后重试。"
        type="error"
        :closable="false"
      />
    </el-form>
    <template #footer>
      <el-button :disabled="saving" @click="editor = undefined">取消</el-button>
      <el-button type="primary" :disabled="!canSave" :loading="saving" @click="save">{{
        editor === 'import' ? '确认导入' : '保存'
      }}</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}
.registry-header {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  justify-content: space-between;
}
.registry-header span,
.hint {
  color: var(--el-text-color-secondary);
}
.hint {
  line-height: 1.6;
  font-size: 13px;
  margin: 12px 0;
}
.registry-pagination {
  margin-top: 16px;
  justify-content: flex-end;
}
.registry-lookup {
  margin: 12px 0;
}
.registry-lookup summary {
  cursor: pointer;
}
.registry-lookup-cols {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  max-height: 200px;
  overflow: auto;
}
.registry-lookup-cols ul {
  padding-left: 22px;
}
</style>
