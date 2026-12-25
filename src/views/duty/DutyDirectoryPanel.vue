<script setup lang="ts">
/* global HTMLInputElement, Event, Blob */
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Download, PhoneFilled, Plus, Refresh, Search, Upload } from '@element-plus/icons-vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import {
  directory,
  type ContactInput,
  type EmployeeContact,
  type PersonalContact,
} from '@/api/dutyDirectory'
import { useAuthStore } from '@/stores/auth'
import { getDeptOptions } from '@/api/system'
import type { DeptOption } from '@/types/system'
import { DIRECTORY_IMPORT_HEADER, parseDutyContacts } from '@/utils/dutyContactCsv'
import type { VoiceParticipant } from '@/api/dutyVoice'
import { bulkCallReady, clampPersonName } from './components/voiceUi'
import { downloadBlob } from '@/utils/download'

const emit = defineEmits<{
  call: [payload: { name: string; phone: string }]
  bulk: [payload: { kind: 'conference' | 'group'; participants: VoiceParticipant[] }]
}>()

const auth = useAuthStore()
const personal = ref(false)
const canEdit = computed(() => !auth.readOnly && auth.hasPermission('emg:duty:directory:edit'))
const canExport = computed(() => !auth.readOnly && auth.hasPermission('emg:duty:directory:export'))
const canCall = computed(() => !auth.readOnly && auth.hasPermission('emg:duty:comm:call'))
const canMonitor = computed(() => !auth.readOnly && auth.hasPermission('emg:duty:comm:monitor'))
const selected = ref<EmployeeContact[]>([])
const selectedParticipants = computed<VoiceParticipant[]>(() =>
  selected.value
    .filter((item) => !!item.phone)
    .map((item) => ({
      name: clampPersonName(item.displayName),
      phone: item.phone as string,
      dept: item.department || item.orgName,
    })),
)
const bulkReady = computed(() =>
  bulkCallReady(selectedParticipants.value.length, canMonitor.value, auth.readOnly),
)
const employees = ref<EmployeeContact[]>([])
const contacts = ref<PersonalContact[]>([])
const categories = ref<string[]>([])
const deptOptions = ref<DeptOption[]>([])
const filter = reactive({ keyword: '', department: '', category: '' })
let applied = { ...filter }
const page = ref(1)
const total = ref(0)
const size = ref(20)
const loading = ref(false)
const loadFailed = ref(false)
let sequence = 0
let categorySequence = 0
let context = 0

const editor = ref(false)
const current = ref<PersonalContact>()
const busy = ref(false)
const form = reactive<ContactInput>({ displayName: '', phone: '', category: '', remark: '', birthday: '' })
const upload = ref<HTMLInputElement>()
const importOpen = ref(false)
const importRows = ref<ContactInput[]>([])
const downloading = ref(false)
const upcomingBirthdays = ref<{ name: string; birthday: string; days: number }[]>([])
async function loadBirthdays() {
  if (!personal.value || auth.readOnly) {
    upcomingBirthdays.value = []
    return
  }
  const stamp = context
  try {
    const rows = await directory.birthdays(30)
    if (stamp !== context) return
    upcomingBirthdays.value = rows.map((item) => ({
      name: item.displayName,
      birthday: item.birthday,
      days: item.days,
    }))
  } catch {
    if (stamp === context) upcomingBirthdays.value = []
  }
}

watch(
  () => auth.scopeVersion,
  () => {
    if (auth.readOnly && personal.value) personal.value = false
    resetDirectory()
  },
  { immediate: true },
)
watch(personal, resetDirectory)
onBeforeUnmount(() => {
  context++
  sequence++
  categorySequence++
})

function resetDirectory() {
  context++
  ++categorySequence
  editor.value = false
  importOpen.value = false
  importRows.value = []
  employees.value = []
  contacts.value = []
  categories.value = []
  deptOptions.value = []
  selected.value = []
  total.value = 0
  Object.assign(filter, { keyword: '', department: '', category: '' })
  search()
  void loadDeptOptions()
  if (personal.value && !auth.readOnly) {
    void loadCategories()
    void loadBirthdays()
  } else {
    upcomingBirthdays.value = []
  }
}

/** 行内「语音呼叫」：交给父级切回语音台并走融合通信外呼 */
function callPerson(name: string, phone?: string | null) {
  if (!canCall.value || !phone) return
  // 后端 targetName 限制 50 字，超长姓名先截断再提交
  emit('call', { name: clampPersonName(name), phone })
}

/** 企业通讯录多选后一键开会/群呼，少于 2 人按钮保持禁用 */
function bulkCall(kind: 'conference' | 'group') {
  if (!bulkReady.value) return
  emit('bulk', { kind, participants: selectedParticipants.value })
}

function onSelectionChange(rows: EmployeeContact[]) {
  selected.value = rows
}

/** 无号码人员不能勾选参会 */
function selectableRow(row: EmployeeContact) {
  return !!row.phone
}

function search() {
  applied = {
    keyword: filter.keyword.trim(),
    department: (filter.department || '').trim(),
    category: (filter.category || '').trim(),
  }
  page.value = 1
  void load()
}

async function loadDeptOptions() {
  const orgId = auth.userInfo?.currentOrgId ?? auth.userInfo?.user?.orgId
  if (!orgId) {
    deptOptions.value = []
    return
  }
  try {
    const rows = await getDeptOptions(orgId)
    deptOptions.value = Array.isArray(rows) ? rows : []
  } catch {
    deptOptions.value = []
  }
}

async function load() {
  const requestId = ++sequence
  const isPersonal = personal.value
  if (isPersonal && auth.readOnly) return
  loading.value = true
  loadFailed.value = false
  selected.value = []
  const paging = { keyword: applied.keyword, page: page.value, size: size.value }
  try {
    if (isPersonal) {
      const result = await directory.personal({ ...paging, category: applied.category })
      if (requestId !== sequence) return
      contacts.value = result.records
      total.value = result.total
    } else {
      const result = await directory.employees({ ...paging, department: applied.department })
      if (requestId !== sequence) return
      employees.value = result.records
      total.value = result.total
    }
  } catch {
    if (requestId !== sequence) return
    employees.value = []
    contacts.value = []
    total.value = 0
    loadFailed.value = true
  } finally {
    if (requestId === sequence) loading.value = false
  }
}

async function loadCategories() {
  const requestId = ++categorySequence
  try {
    const values = await directory.categories()
    if (requestId === categorySequence) categories.value = values
  } catch {
    /* 查询错误由请求层提示，不影响手工填写分组。 */
  }
}

function openEditor(row?: PersonalContact, employee?: EmployeeContact) {
  if (!canEdit.value || busy.value) return
  current.value = row
  Object.assign(form, {
    displayName: row?.displayName ?? employee?.displayName ?? '',
    phone: row?.phone ?? employee?.phone ?? '',
    category: row?.category ?? '',
    remark: row?.remark ?? '',
    birthday: row?.birthday ?? '',
  })
  editor.value = true
  if (!personal.value) void loadCategories()
}

async function save() {
  if (!canEdit.value || busy.value) return
  const input = {
    displayName: form.displayName.trim(),
    phone: form.phone.trim(),
    category: form.category.trim(),
    remark: form.remark.trim(),
    birthday: form.birthday || null,
  }
  if (!input.displayName || !input.phone) {
    ElMessage.warning('请填写姓名和联系电话')
    return
  }
  const stamp = context
  const row = current.value
  busy.value = true
  try {
    if (row) await directory.update(row, input)
    else await directory.create(input)
    if (stamp !== context) return
    editor.value = false
    ElMessage.success(row ? '联系人已更新' : '已保存到个人通讯录')
    if (personal.value) refreshPersonal(true)
  } catch {
    /* 保留用户输入，重复或并发错误由请求层显示。 */
  } finally {
    busy.value = false
  }
}

async function remove(row: PersonalContact) {
  if (!canEdit.value || busy.value) return
  const stamp = context
  try {
    await ElMessageBox.confirm(
      `删除「${row.displayName}」？不会影响企业通讯录。`,
      '删除个人联系人',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  if (stamp !== context || !canEdit.value || busy.value) return
  busy.value = true
  try {
    await directory.remove(row)
    if (stamp !== context) return
    ElMessage.success('联系人已删除')
    refreshPersonal(true)
  } catch {
    /* 请求层统一提示 */
  } finally {
    busy.value = false
  }
}

function refreshPersonal(adjustPage: boolean) {
  if (adjustPage) page.value = 1
  void load()
  void loadCategories()
  void loadBirthdays()
}

function refreshList() {
  if (personal.value) refreshPersonal(false)
  else void load()
}

async function previewImport(event: Event) {
  const field = event.target as HTMLInputElement
  const file = field.files?.[0]
  field.value = ''
  if (!file || !personal.value || !canEdit.value || busy.value) return
  const stamp = context
  if (file.size > 512 * 1024) {
    ElMessage.warning('请选择不超过 512 KB 的 UTF-8 CSV')
    return
  }
  try {
    const text = new globalThis.TextDecoder('utf-8', { fatal: true }).decode(
      await file.arrayBuffer(),
    )
    if (stamp !== context) return
    importRows.value = parseDutyContacts(text)
    importOpen.value = true
  } catch (error) {
    if (stamp === context)
      ElMessage.warning(
        error instanceof TypeError
          ? '文件不是有效的 UTF-8 CSV'
          : error instanceof Error
            ? error.message
            : '无法读取 CSV',
      )
  }
}

async function confirmImport() {
  if (!canEdit.value || busy.value || !personal.value || !importRows.value.length) return
  const stamp = context
  busy.value = true
  try {
    const count = await directory.import(importRows.value)
    if (stamp !== context) return
    importOpen.value = false
    importRows.value = []
    ElMessage.success(`已导入 ${count} 位联系人`)
    refreshPersonal(true)
  } catch {
    /* 整批失败时保留预览。 */
  } finally {
    busy.value = false
  }
}

function download(blob: Blob, name: string) {
  downloadBlob(blob, name)
}

function downloadTemplate() {
  download(
    new globalThis.Blob([`\uFEFF${DIRECTORY_IMPORT_HEADER}\r\n`], {
      type: 'text/csv;charset=utf-8',
    }),
    '个人通讯录导入模板.csv',
  )
}

async function exportContacts() {
  if (!canExport.value || downloading.value || !personal.value) return
  const stamp = context
  downloading.value = true
  try {
    const blob = await directory.export({ keyword: applied.keyword, category: applied.category })
    if (stamp === context) download(blob, '个人通讯录.csv')
  } catch {
    /* 请求层统一提示 */
  } finally {
    downloading.value = false
  }
}

defineExpose({ refresh: () => (personal.value ? refreshPersonal(false) : load()) })
</script>

<template>
  <section class="directory-panel" aria-label="通讯录">
    <div class="directory-heading">
      <div>
        <el-radio-group v-model="personal" aria-label="通讯录范围">
          <el-radio-button :value="false">企业通讯录</el-radio-button>
          <el-radio-button v-if="!auth.readOnly" :value="true">个人通讯录</el-radio-button>
        </el-radio-group>
        <p v-if="personal">仅当前账号在本级机构可见；保存后不会随企业资料变更。</p>
        <p v-else>
          名单来自机构人员主数据。{{
            auth.readOnly ? '当前在含下级只读范围。' : '更改企业资料请通过人员管理办理。'
          }}
        </p>
      </div>
      <div v-if="personal" class="directory-actions">
        <el-button v-if="canEdit" type="primary" :icon="Plus" :disabled="busy" @click="openEditor()"
          >新增联系人</el-button
        >
        <el-button v-if="canEdit" :icon="Upload" :disabled="busy" @click="upload?.click()"
          >导入 CSV</el-button
        >
        <input ref="upload" type="file" accept=".csv,text/csv" hidden @change="previewImport" />
      </div>
      <div v-else-if="canMonitor" class="directory-actions">
        <el-button
          type="primary"
          plain
          :disabled="!bulkReady"
          @click="bulkCall('conference')"
          >发起多人会议（已选 {{ selectedParticipants.length }} 人）</el-button
        >
        <el-button :disabled="!bulkReady" @click="bulkCall('group')"
          >一键群呼（已选 {{ selectedParticipants.length }} 人）</el-button
        >
      </div>
    </div>

    <el-alert
      v-if="personal && upcomingBirthdays.length"
      type="info"
      :closable="false"
      show-icon
      :title="`近 30 天生日：${upcomingBirthdays
        .map((item) => `${item.name}（${item.days === 0 ? '今天生日' : `${item.days} 天后`}）`)
        .join('、')}`"
    />

    <AppFilterBar
      :loading="loading"
      actions-end
    >
      <el-input
        v-model="filter.keyword"
        class="app-filter-keyword"
        clearable
        maxlength="100"
        :placeholder="personal ? '姓名 / 电话' : '姓名 / 电话 / 外部工号'"
        aria-label="通讯录关键词"
        @clear="search"
        @keyup.enter="search"
      />
      <el-select
        v-if="!personal"
        v-model="filter.department"
        filterable
        clearable
        placeholder="按部门筛选"
        aria-label="部门名称"
        @change="search"
      >
        <el-option
          v-for="dept in deptOptions"
          :key="dept.deptId"
          :label="dept.deptName"
          :value="dept.deptName"
        />
      </el-select>
      <el-select
        v-else
        v-model="filter.category"
        clearable
        placeholder="全部分组"
        aria-label="个人联系人分组"
        @change="search"
      >
        <el-option
          v-for="category in categories"
          :key="category"
          :label="category"
          :value="category"
        />
        <el-option
          v-if="filter.category && !categories.includes(filter.category)"
          :label="filter.category"
          :value="filter.category"
        />
      </el-select>
      <template #actions>
        <el-button
          v-if="personal && canExport"
          :icon="Download"
          :loading="downloading"
          @click="exportContacts"
          >导出查询结果</el-button
        >
        <el-button
          v-if="personal && canEdit"
          link
          type="primary"
          @click="downloadTemplate"
          >下载导入模板</el-button
        >
        <el-button type="primary" :icon="Search" :loading="loading" @click="search">查询</el-button>
        <el-button @click="resetDirectory">重置</el-button>
        <el-button :icon="Refresh" circle title="刷新" aria-label="刷新" :loading="loading" @click="refreshList" />
      </template>
    </AppFilterBar>

    <el-alert
      v-if="loadFailed"
      title="通讯录加载失败，请点击刷新重试。"
      type="error"
      :closable="false"
      show-icon
    />
    <el-table
      v-if="!personal"
      v-loading="loading"
      :data="employees"
      row-key="userId"
      @selection-change="onSelectionChange"
    >
      <el-table-column
        v-if="canMonitor"
        type="selection"
        width="42"
        :selectable="selectableRow"
      />
      <el-table-column prop="displayName" label="姓名" min-width="120" />
      <el-table-column prop="orgName" label="机构" min-width="165" show-overflow-tooltip />
      <el-table-column label="部门" min-width="120" show-overflow-tooltip
        ><template #default="{ row }">{{ row.department || '—' }}</template></el-table-column
      >
      <el-table-column label="外部工号" min-width="135"
        ><template #default="{ row }">{{ row.employeeNo || '—' }}</template></el-table-column
      >
      <el-table-column label="联系电话" min-width="155"
        ><template #default="{ row }"
          ><a
            v-if="row.phone && /^[+\d ()-]+$/.test(row.phone)"
            class="directory-phone"
            :href="`tel:${row.phone}`"
            >{{ row.phone }}</a
          ><span v-else>{{ row.phone || '—' }}</span></template
        ></el-table-column
      >
      <el-table-column v-if="canCall || canEdit" label="操作" width="168" fixed="right" align="center"><template #default="{ row }">
          <el-button
            v-if="canCall && row.phone"
            type="primary"
            link
            :icon="PhoneFilled"
            @click="callPerson(row.displayName, row.phone)"
            >语音呼叫</el-button
          >
          <el-button
            v-if="canEdit && row.phone"
            type="primary"
            link
            :disabled="busy"
            @click="openEditor(undefined, row)"
            >存为个人</el-button
          >
        </template>
      </el-table-column>
      <template #empty>
        <AppEmptyState
          compact
          :description="loadFailed ? '未加载' : '未找到符合条件的人员'"
        />
      </template>
    </el-table>
    <el-table
      v-else
      v-loading="loading"
      :data="contacts"
      row-key="contactId"
    >
      <el-table-column prop="displayName" label="姓名" min-width="120" />
      <el-table-column label="联系电话" min-width="155"
        ><template #default="{ row }"
          ><a class="directory-phone" :href="`tel:${row.phone}`">{{ row.phone }}</a></template
        ></el-table-column
      >
      <el-table-column prop="category" label="分组" min-width="120" show-overflow-tooltip />
      <el-table-column label="生日" width="120"
        ><template #default="{ row }">{{ row.birthday || '—' }}</template></el-table-column
      >
      <el-table-column label="备注" min-width="210" show-overflow-tooltip
        ><template #default="{ row }">{{ row.remark || '—' }}</template></el-table-column
      >
      <el-table-column v-if="canEdit || canCall" label="操作" width="190" fixed="right" align="center"><template #default="{ row }">
          <el-button
            v-if="canCall && row.phone"
            type="primary"
            link
            :icon="PhoneFilled"
            @click="callPerson(row.displayName, row.phone)"
            >语音呼叫</el-button
          >
          <template v-if="canEdit">
            <el-button type="primary" link :disabled="busy" @click="openEditor(row)"
              >编辑</el-button
            ><el-button type="danger" link :disabled="busy" @click="remove(row)"
              >删除</el-button
            >
          </template>
        </template>
      </el-table-column>
      <template #empty>
        <AppEmptyState
          compact
          :description="
            loadFailed ? '未加载' : '没有符合条件的个人联系人，可新增或从企业通讯录保存。'
          "
        />
      </template>
    </el-table>
    <div class="directory-footer">
      <AppPagination
        v-model:page="page"
        v-model:page-size="size"
        :total="total"
        @change="load"
      >
        点击号码交给本机拨号；「语音呼叫」走融合通信网关并在通话记录留痕。
      </AppPagination>
    </div>

    <el-dialog
      v-model="editor"
      :title="current ? '编辑个人联系人' : '保存个人联系人'"
      width="min(540px, 94vw)"
      :close-on-click-modal="false"
      :close-on-press-escape="!busy"
      :show-close="!busy"
      destroy-on-close
    >
      <el-form label-position="top" :disabled="busy" @submit.prevent="save">
        <el-form-item label="姓名" required
          ><el-input v-model="form.displayName" maxlength="80"
        /></el-form-item>
        <el-form-item label="联系电话" required
          ><el-input
            v-model="form.phone"
            maxlength="32"
            type="tel"
            placeholder="支持国内号码与带 + 的国际号码"
        /></el-form-item>
        <el-form-item label="生日"
          ><el-date-picker
            v-model="form.birthday"
            type="date"
            value-format="YYYY-MM-DD"
            placeholder="选填，用于生日提醒"
            style="width: 100%"
        /></el-form-item>
        <el-form-item label="分组"
          ><el-select
            v-model="form.category"
            filterable
            allow-create
            default-first-option
            clearable
            placeholder="选择或输入新分组，留空为未分组"
            class="category-editor"
            ><el-option
              v-for="category in categories"
              :key="category"
              :label="category"
              :value="category" /></el-select
        ></el-form-item>
        <el-form-item label="备注"
          ><el-input
            v-model="form.remark"
            type="textarea"
            :rows="3"
            maxlength="500"
            show-word-limit
        /></el-form-item>
      </el-form>
      <template #footer
        ><el-button :disabled="busy" @click="editor = false">取消</el-button
        ><el-button type="primary" :loading="busy" @click="save">保存</el-button></template
      >
    </el-dialog>

    <el-dialog
      v-model="importOpen"
      title="确认导入个人联系人"
      width="min(860px, 94vw)"
      :close-on-click-modal="false"
      :close-on-press-escape="!busy"
      :show-close="!busy"
      destroy-on-close
    >
      <p>共 {{ importRows.length }} 条。发现重复号码或无效数据时整批不入库，不覆盖已有联系人。</p>
      <el-table :data="importRows" max-height="360">
        <el-table-column type="index" width="50" />
        <el-table-column prop="displayName" label="姓名" min-width="110" />
        <el-table-column prop="phone" label="联系电话" min-width="155" />
        <el-table-column prop="category" label="分组" min-width="100" />
        <el-table-column prop="remark" label="备注" min-width="150" show-overflow-tooltip />
      </el-table>
      <template #footer
        ><el-button :disabled="busy" @click="importOpen = false">取消</el-button
        ><el-button type="primary" :loading="busy" @click="confirmImport"
          >确认导入</el-button
        ></template
      >
    </el-dialog>
  </section>
</template>

<style scoped>
.directory-panel {
  min-width: 0;
  min-height: 0;
  flex: 1;
  padding: 12px 16px;
  overflow: auto;
  display: grid;
  gap: 12px;
  align-content: start;
}
.directory-heading,
.directory-footer,
.directory-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.directory-heading,
.directory-footer {
  justify-content: space-between;
}
.directory-heading p,
.directory-footer span {
  margin: 8px 0 0;
  color: var(--el-text-color-secondary);
  font-size: 13px;
}
.directory-actions .el-button + .el-button {
  margin-left: 0;
}
.directory-phone {
  color: var(--el-color-primary);
  text-underline-offset: 3px;
}
.category-editor {
  width: 100%;
}
@media (max-width: 600px) {
  .directory-panel {
    padding: 12px;
  }
}
</style>
