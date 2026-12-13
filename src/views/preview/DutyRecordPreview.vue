<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox, type UploadFile } from 'element-plus'
import {
  DataAnalysis,
  Download,
  Edit,
  Plus,
  Printer,
  Refresh,
  Search,
  Star,
} from '@element-plus/icons-vue'
import PreviewNav from './PreviewNav.vue'
import { loadSyncedRecords } from './dutyPreviewSync'
import { useCompactViewport } from './useCompactViewport'

type RecordType = 'PHONE' | 'VISITOR' | 'POWER' | 'ROAD' | 'EQUIPMENT' | 'ZERO' | 'WEATHER'
type SourceType = 'MANUAL' | 'VOICE' | 'CUSTOMER' | 'PATROL' | 'SYSTEM'
type RecordStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'ARCHIVED'
type PreviewRole = 'OPERATOR' | 'LEADER' | 'ADMIN'
type TabKey = 'all' | 'mine' | 'todo' | 'focus'

interface PreviewUser {
  id: number
  name: string
}

interface TimelineItem {
  time: string
  action: string
  operator: string
  remark?: string
}

interface PreviewAttachment {
  name: string
  size: number
}

interface PreviewRecord {
  id: number
  code: string
  title: string
  type: RecordType
  content: string
  source: SourceType
  sourceNo: string
  sourceSummary: string
  occurredAt: string
  shiftId: number
  shiftName: string
  shiftDate: string
  location: string
  involvedUnit: string
  contactName: string
  contactPhone: string
  ownerId: number
  ownerName: string
  assigneeId: number | null
  assigneeName: string
  status: RecordStatus
  focus: boolean
  extraFields: Record<string, string>
  attachments: PreviewAttachment[]
  relatedCodes: string[]
  timeline: TimelineItem[]
  updatedAt: string
}

interface FieldDefinition {
  key: string
  label: string
  placeholder: string
}

const typeLabels: Record<RecordType, string> = {
  PHONE: '业务电话',
  VISITOR: '来访人员',
  POWER: '电力记录',
  ROAD: '路段养护',
  EQUIPMENT: '机电维护',
  ZERO: '基层零报告',
  WEATHER: '天气预警',
}
const sourceLabels: Record<SourceType, string> = {
  MANUAL: '手工登记',
  VOICE: '语音来电',
  CUSTOMER: '客服工单',
  PATROL: '巡查发现',
  SYSTEM: '系统推送',
}
const statusLabels: Record<RecordStatus, string> = {
  PENDING: '待处理',
  PROCESSING: '处理中',
  COMPLETED: '已办结',
  ARCHIVED: '已归档',
}
const fieldSchema: Record<RecordType, FieldDefinition[]> = {
  PHONE: [
    { key: 'callerName', label: '来电方', placeholder: '来电单位或人员' },
    { key: 'callerPhone', label: '联系电话', placeholder: '来电号码' },
    { key: 'callSummary', label: '通话摘要', placeholder: '通话主要内容' },
  ],
  VISITOR: [
    { key: 'visitorName', label: '来访人', placeholder: '来访人员姓名' },
    { key: 'visitorUnit', label: '来访单位', placeholder: '所属单位' },
    { key: 'visitPurpose', label: '来访事由', placeholder: '来访目的' },
    { key: 'reception', label: '接待情况', placeholder: '接待和答复情况' },
  ],
  POWER: [
    { key: 'outageStart', label: '停电时间', placeholder: '如 2026-11-29 10:00' },
    { key: 'restoredAt', label: '恢复时间', placeholder: '如 2026-11-29 11:20' },
    { key: 'outageReason', label: '停电原因', placeholder: '故障或检修原因' },
    { key: 'affectedArea', label: '影响范围', placeholder: '影响路段或区域' },
  ],
  ROAD: [
    { key: 'roadSection', label: '施工路段', placeholder: '具体路段和方向' },
    { key: 'workStart', label: '施工时间', placeholder: '开始时间' },
    { key: 'expectedFinish', label: '预计完工', placeholder: '预计完成时间' },
    { key: 'constructionUnit', label: '施工单位', placeholder: '施工责任单位' },
  ],
  EQUIPMENT: [
    { key: 'equipmentName', label: '设备名称', placeholder: '故障或维护设备' },
    { key: 'maintainAt', label: '维护时间', placeholder: '维护发生时间' },
    { key: 'maintenanceContent', label: '维护内容', placeholder: '处理和维护内容' },
    { key: 'maintainer', label: '维护人员', placeholder: '现场维护人员' },
  ],
  ZERO: [
    { key: 'reportUnit', label: '报告单位', placeholder: '基层单位名称' },
    { key: 'reportTime', label: '报告时间', placeholder: '零报告时间' },
    { key: 'reportStatus', label: '报告状况', placeholder: '是否正常、有无异常' },
  ],
  WEATHER: [
    { key: 'warningType', label: '预警类型', placeholder: '如暴雨、大雾、道路结冰' },
    { key: 'warningLevel', label: '预警等级', placeholder: '蓝/黄/橙/红' },
    { key: 'warningContent', label: '预警内容', placeholder: '预警主要信息' },
    { key: 'affectedArea', label: '影响区域', placeholder: '影响路段和范围' },
  ],
}
const users: PreviewUser[] = [
  { id: 1, name: '系统管理员' },
  { id: 2, name: '马晓东' },
  { id: 3, name: '王敏' },
  { id: 4, name: '张磊' },
  { id: 5, name: '吴倩' },
  { id: 6, name: '李静' },
]
const shiftOptions = [
  { id: 1, name: '白班', time: '08:00 - 20:00' },
  { id: 2, name: '夜班', time: '20:00 - 08:00' },
  { id: 3, name: '备勤', time: '00:00 - 23:59' },
]

const previewRole = ref<PreviewRole>('OPERATOR')
const activeTab = ref<TabKey>('all')
const query = reactive({
  keyword: '',
  type: '' as RecordType | '',
  source: '' as SourceType | '',
  status: '' as RecordStatus | '',
  shiftId: undefined as number | undefined,
})
const route = useRoute()
const compact = useCompactViewport()
const records = ref<PreviewRecord[]>([...loadSyncedRecords(), ...createMockRecords()])
const registerVisible = ref(false)
const registerMode = ref<'create' | 'edit'>('create')
const editingRecord = ref<PreviewRecord>()
const detailVisible = ref(false)
const detailRecord = ref<PreviewRecord>()
const processVisible = ref(false)
const processRecord = ref<PreviewRecord>()
const processResult = ref('')
const processFollowUp = ref('')
const assignVisible = ref(false)
const assignRecord = ref<PreviewRecord>()
const assignUserId = ref<number>()
const sourceVisible = ref(false)
const sourceRecord = ref<PreviewRecord>()
const statsVisible = ref(false)
const form = reactive({
  type: 'PHONE' as RecordType,
  title: '',
  occurredAt: '2026-11-29 10:00',
  location: '',
  involvedUnit: '',
  contactName: '',
  contactPhone: '',
  content: '',
  extraFields: {} as Record<string, string>,
  attachments: [] as PreviewAttachment[],
})

const currentUser = computed(() => {
  if (previewRole.value === 'ADMIN') return users[0]
  if (previewRole.value === 'LEADER') return users[1]
  return users[2]
})
const currentShift = computed(() => shiftOptions[0])
const roleLabel = computed(
  () => ({ OPERATOR: '值班员', LEADER: '值班长', ADMIN: '管理员' })[previewRole.value],
)
const canCreate = computed(() => previewRole.value === 'OPERATOR')
const currentFields = computed(() => fieldSchema[form.type])
const manualTypeOptions = computed(() =>
  Object.entries(typeLabels).filter(
    ([value]) => registerMode.value === 'edit' || value !== 'PHONE',
  ),
)
const summary = computed(() => ({
  today: records.value.filter((record) => record.occurredAt.startsWith('2026-11-29')).length,
  pending: records.value.filter((record) => record.status === 'PENDING').length,
  mine: records.value.filter(
    (record) =>
      record.ownerId === currentUser.value.id || record.assigneeId === currentUser.value.id,
  ).length,
  unclosed: records.value.filter(
    (record) => record.status === 'PENDING' || record.status === 'PROCESSING',
  ).length,
  focus: records.value.filter((record) => record.focus).length,
}))
const typeStats = computed(() =>
  Object.entries(typeLabels).map(([key, label]) => ({
    label,
    count: records.value.filter((record) => record.type === key).length,
  })),
)
const sourceStats = computed(() =>
  Object.entries(sourceLabels).map(([key, label]) => ({
    label,
    count: records.value.filter((record) => record.source === key).length,
  })),
)
const statusStats = computed(() =>
  Object.entries(statusLabels).map(([key, label]) => ({
    label,
    count: records.value.filter((record) => record.status === key).length,
  })),
)
const shiftStats = computed(() =>
  shiftOptions.map((shift) => ({
    label: shift.name,
    count: records.value.filter((record) => record.shiftId === shift.id).length,
  })),
)
const visibleRecords = computed(() => {
  let list = records.value
  if (activeTab.value === 'mine') {
    list = list.filter(
      (record) =>
        record.ownerId === currentUser.value.id || record.assigneeId === currentUser.value.id,
    )
  } else if (activeTab.value === 'todo') {
    list = list.filter(
      (record) =>
        record.assigneeId === currentUser.value.id &&
        (record.status === 'PENDING' || record.status === 'PROCESSING'),
    )
  } else if (activeTab.value === 'focus') {
    list = list.filter((record) => record.focus)
  }
  const keyword = query.keyword.trim().toLowerCase()
  return list.filter((record) => {
    if (keyword) {
      const text =
        `${record.code} ${record.title} ${record.content} ${record.ownerName}`.toLowerCase()
      if (!text.includes(keyword)) return false
    }
    if (query.type && record.type !== query.type) return false
    if (query.source && record.source !== query.source) return false
    if (query.status && record.status !== query.status) return false
    if (query.shiftId && record.shiftId !== query.shiftId) return false
    return true
  })
})

function createMockRecords(): PreviewRecord[] {
  return [
    createRecord(1, 'PHONE', '省界路段团雾预警电话', 'VOICE', 'PENDING', 3, 3, true),
    createRecord(2, 'POWER', '京石高速K128供电中断', 'SYSTEM', 'PROCESSING', 3, 4, true),
    createRecord(3, 'VISITOR', '高速集团安全部来访', 'MANUAL', 'COMPLETED', 3, 3, false),
    createRecord(4, 'ROAD', '石安高速K302养护施工', 'MANUAL', 'PENDING', 4, 4, false),
    createRecord(5, 'PHONE', '客服转办服务区投诉', 'CUSTOMER', 'PROCESSING', 2, 3, true),
    createRecord(6, 'WEATHER', '大风蓝色预警接收确认', 'SYSTEM', 'COMPLETED', 3, 3, false),
    createRecord(7, 'EQUIPMENT', '监控中心大屏异常维护', 'PATROL', 'COMPLETED', 4, 4, false),
    createRecord(8, 'ZERO', '京石公司基层零报告', 'MANUAL', 'ARCHIVED', 3, 3, false),
    createRecord(9, 'PHONE', '96122转接道路咨询', 'VOICE', 'PENDING', 3, 5, false),
  ]
}

function createRecord(
  id: number,
  type: RecordType,
  title: string,
  source: SourceType,
  status: RecordStatus,
  ownerId: number,
  assigneeId: number | null,
  focus: boolean,
): PreviewRecord {
  const extraFields: Record<string, string> = {}
  fieldSchema[type].forEach((field, index) => {
    extraFields[field.key] = `${title}的${field.label}${index + 1}`
  })
  const shift = shiftOptions[(id - 1) % shiftOptions.length]
  const occurredHour = shift.id === 2 ? 22 : shift.id === 3 ? 14 : 9
  const occurredAt = `2026-11-29 ${String(occurredHour).padStart(2, '0')}:20`
  return {
    id,
    code: `XX-20261129-${String(id).padStart(3, '0')}`,
    title,
    type,
    content: `${title}，值班期间已核实并登记，需按流程跟进处理。`,
    source,
    sourceNo: source === 'MANUAL' ? '' : `${source}-20261129-${String(id).padStart(3, '0')}`,
    sourceSummary:
      source === 'VOICE'
        ? '通话录音 02:18，转写摘要已生成'
        : source === 'CUSTOMER'
          ? '客服工单已转办，投诉人等待反馈'
          : source === 'PATROL'
            ? '巡查发现现场异常，已上传照片'
            : source === 'SYSTEM'
              ? '系统推送原始记录已接收'
              : '值班员手工登记',
    occurredAt,
    shiftId: shift.id,
    shiftName: shift.name,
    shiftDate: '2026-11-29',
    location: id % 2 === 0 ? '京石高速 K128' : '省路网中心值班室',
    involvedUnit: id % 2 === 0 ? '京石公司' : '省路网中心',
    contactName: users.find((user) => user.id === ownerId)?.name || '',
    contactPhone: '138****' + String(1000 + id),
    ownerId,
    ownerName: users.find((user) => user.id === ownerId)?.name || '',
    assigneeId,
    assigneeName: users.find((user) => user.id === assigneeId)?.name || '未指派',
    status,
    focus,
    extraFields,
    attachments:
      id === 2
        ? [{ name: '供电故障现场照片.jpg', size: 248000 }]
        : id === 5
          ? [{ name: '客服工单转办单.pdf', size: 156000 }]
          : id === 7
            ? [{ name: '大屏异常抓拍.png', size: 512000 }]
            : [],
    relatedCodes: id === 1 ? ['XX-20261129-009'] : id === 9 ? ['XX-20261129-001'] : [],
    timeline: [
      {
        time: occurredAt,
        action: '登记事项',
        operator: users.find((user) => user.id === ownerId)?.name || '',
        remark: `来源：${sourceLabels[source]} · 所属班次：${shift.name}`,
      },
      ...(status !== 'PENDING'
        ? [
            {
              time: `2026-11-29 ${String(9 + id).padStart(2, '0')}:10`,
              action: '开始处理',
              operator: users.find((user) => user.id === (assigneeId || ownerId))?.name || '',
            },
          ]
        : []),
      ...(status === 'COMPLETED' || status === 'ARCHIVED'
        ? [
            {
              time: `2026-11-29 ${String(10 + id).padStart(2, '0')}:30`,
              action: '办结事项',
              operator: users.find((user) => user.id === (assigneeId || ownerId))?.name || '',
              remark: '处理完成，已反馈相关单位',
            },
          ]
        : []),
    ],
    updatedAt: `2026-11-29 ${String(11 + id).padStart(2, '0')}:00`,
  }
}

function statusType(status: RecordStatus) {
  if (status === 'COMPLETED') return 'success'
  if (status === 'PROCESSING') return 'warning'
  if (status === 'ARCHIVED') return 'info'
  return 'danger'
}

function typeLabel(value: string) {
  return typeLabels[value as RecordType] || value
}

function sourceLabel(value: string) {
  return sourceLabels[value as SourceType] || value
}

function statusLabel(value: string) {
  return statusLabels[value as RecordStatus] || value
}

function statusStep(record: PreviewRecord) {
  return ['PENDING', 'PROCESSING', 'COMPLETED', 'ARCHIVED'].indexOf(record.status)
}

function canEdit(record: PreviewRecord) {
  return (
    previewRole.value === 'OPERATOR' &&
    record.ownerId === currentUser.value.id &&
    record.status === 'PENDING'
  )
}

function canProcess(record: PreviewRecord) {
  return (
    previewRole.value === 'OPERATOR' &&
    (record.ownerId === currentUser.value.id || record.assigneeId === currentUser.value.id) &&
    (record.status === 'PENDING' || record.status === 'PROCESSING')
  )
}

function canAssign(record: PreviewRecord) {
  return (
    record.status !== 'COMPLETED' &&
    record.status !== 'ARCHIVED' &&
    (previewRole.value === 'LEADER' ||
      (previewRole.value === 'OPERATOR' &&
        (record.ownerId === currentUser.value.id || record.assigneeId === currentUser.value.id)))
  )
}

function canFocus(record: PreviewRecord) {
  return previewRole.value === 'LEADER' && record.status !== 'ARCHIVED'
}

function canArchive(record: PreviewRecord) {
  return previewRole.value === 'LEADER' && record.status === 'COMPLETED'
}

function formatFileSize(size: number) {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

function statsPercent(count: number, total: number) {
  if (!total) return 0
  return Math.round((count / total) * 100)
}

function handleAttachmentChange(file: UploadFile) {
  if (file.name) {
    form.attachments.push({ name: file.name, size: file.size || 0 })
  }
}

function removeAttachment(index: number) {
  form.attachments.splice(index, 1)
}

function archiveRecord(record: PreviewRecord) {
  record.status = 'ARCHIVED'
  record.updatedAt = '2026-11-29 12:00'
  record.timeline.push({
    time: '2026-11-29 12:00',
    action: '归档事项',
    operator: currentUser.value.name,
  })
  ElMessage.success('事项已归档，后续只读')
}

function openRelated(code: string) {
  const target = records.value.find((record) => record.code === code)
  if (!target) {
    ElMessage.info('关联记录在主台账中未找到')
    return
  }
  detailRecord.value = target
}

function exportRecords() {
  const list = visibleRecords.value
  if (!list.length) {
    ElMessage.warning('当前筛选范围没有可导出事项')
    return
  }
  const header = [
    '事项编号',
    '所属班次',
    '发生时间',
    '事项标题',
    '类型',
    '来源',
    '记录人',
    '责任人',
    '状态',
    '是否重点关注',
  ]
  const rows = list.map((record) => [
    record.code,
    record.shiftName,
    record.occurredAt,
    record.title,
    typeLabels[record.type],
    sourceLabels[record.source],
    record.ownerName,
    record.assigneeName,
    statusLabels[record.status],
    record.focus ? '是' : '否',
  ])
  const csv = [header, ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
    .join('\n')
  const blob = new globalThis.Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' })
  const url = globalThis.URL.createObjectURL(blob)
  const link = globalThis.document.createElement('a')
  link.href = url
  link.download = `值班事项台账-20261129.csv`
  link.click()
  globalThis.URL.revokeObjectURL(url)
}

function printRecord(record: PreviewRecord) {
  const printWindow = globalThis.open('', '_blank', 'width=820,height=900')
  if (!printWindow) {
    ElMessage.warning('浏览器阻止了打印窗口，请允许弹窗后重试')
    return
  }
  const extraRows = fieldSchema[record.type]
    .map(
      (field) =>
        `<tr><td>${field.label}</td><td>${record.extraFields[field.key] || '-'}</td></tr>`,
    )
    .join('')
  printWindow.document.write(`
    <html><head><title>${record.code}</title>
    <style>
      body{font-family:"Microsoft YaHei",sans-serif;padding:32px;color:#1f2a32}
      h1{font-size:22px;margin:0 0 6px}
      .meta{color:#697782;font-size:12px;margin-bottom:20px}
      table{width:100%;border-collapse:collapse;margin-top:12px}
      td,th{border:1px solid #d9e0e5;padding:8px 10px;font-size:13px;text-align:left}
      th{background:#f5f8f7;width:130px}
      h2{font-size:15px;margin:24px 0 8px}
      p{font-size:13px;line-height:1.7;white-space:pre-wrap}
    </style></head><body>
    <h1>${record.title}</h1>
    <div class="meta">${record.code} · ${record.shiftDate} ${record.shiftName} · ${statusLabels[record.status]}</div>
    <table>
      <tr><th>发生时间</th><td>${record.occurredAt}</td><th>记录人</th><td>${record.ownerName}</td></tr>
      <tr><th>责任人</th><td>${record.assigneeName}</td><th>来源</th><td>${sourceLabels[record.source]}</td></tr>
      <tr><th>地点</th><td>${record.location || '-'}</td><th>涉及单位</th><td>${record.involvedUnit || '-'}</td></tr>
      ${extraRows}
    </table>
    <h2>事项内容</h2><p>${record.content}</p>
    <h2>处理时间线</h2>
    <p>${record.timeline.map((item) => `${item.time} · ${item.action} · ${item.operator}${item.remark ? ' · ' + item.remark : ''}`).join('<br/>')}</p>
    </body></html>
  `)
  printWindow.document.close()
  printWindow.focus()
  printWindow.print()
}

function openCreate() {
  registerMode.value = 'create'
  editingRecord.value = undefined
  Object.assign(form, {
    type: 'VISITOR',
    title: '',
    occurredAt: '2026-11-29 10:00',
    location: '',
    involvedUnit: '',
    contactName: '',
    contactPhone: '',
    content: '',
    extraFields: {},
    attachments: [],
  })
  registerVisible.value = true
}

function openEdit(record: PreviewRecord) {
  registerMode.value = 'edit'
  editingRecord.value = record
  Object.assign(form, {
    type: record.type,
    title: record.title,
    occurredAt: record.occurredAt,
    location: record.location,
    involvedUnit: record.involvedUnit,
    contactName: record.contactName,
    contactPhone: record.contactPhone,
    content: record.content,
    extraFields: { ...record.extraFields },
    attachments: [...record.attachments],
  })
  registerVisible.value = true
}

function changeType(type: RecordType) {
  form.type = type
  form.extraFields = {}
}

function submitRegister() {
  if (!form.title.trim() || !form.content.trim()) {
    ElMessage.warning('请填写事项标题和内容')
    return
  }
  if (registerMode.value === 'create') {
    const id = Math.max(...records.value.map((record) => record.id)) + 1
    const record = createRecord(
      id,
      form.type,
      form.title.trim(),
      'MANUAL',
      'PENDING',
      currentUser.value.id,
      null,
      false,
    )
    Object.assign(record, {
      content: form.content.trim(),
      occurredAt: form.occurredAt,
      shiftId: currentShift.value.id,
      shiftName: currentShift.value.name,
      shiftDate: '2026-11-29',
      location: form.location,
      involvedUnit: form.involvedUnit,
      contactName: form.contactName,
      contactPhone: form.contactPhone,
      extraFields: { ...form.extraFields },
      attachments: [...form.attachments],
    })
    record.timeline[0].time = form.occurredAt
    record.timeline[0].remark = `来源：手工登记 · 所属班次：${currentShift.value.name}`
    records.value.unshift(record)
    ElMessage.success('事项登记成功，已进入待处理')
  } else if (editingRecord.value) {
    Object.assign(editingRecord.value, {
      type: form.type,
      title: form.title.trim(),
      occurredAt: form.occurredAt,
      location: form.location,
      involvedUnit: form.involvedUnit,
      contactName: form.contactName,
      contactPhone: form.contactPhone,
      content: form.content.trim(),
      extraFields: { ...form.extraFields },
      attachments: [...form.attachments],
      updatedAt: '2026-11-29 11:30',
    })
    editingRecord.value.timeline.push({
      time: '2026-11-29 11:30',
      action: '编辑事项',
      operator: currentUser.value.name,
    })
    ElMessage.success('事项已更新')
  }
  registerVisible.value = false
  detailVisible.value = false
}

function openDetail(record: PreviewRecord) {
  detailRecord.value = record
  detailVisible.value = true
}

async function removeRecord(record: PreviewRecord) {
  try {
    await ElMessageBox.confirm(`确定删除事项“${record.title}”吗？`, '删除确认', {
      type: 'warning',
      confirmButtonText: '确定删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  records.value = records.value.filter((item) => item.id !== record.id)
  detailVisible.value = false
  ElMessage.success('事项已删除')
}

function openProcess(record: PreviewRecord) {
  processRecord.value = record
  processResult.value = ''
  processFollowUp.value = ''
  processVisible.value = true
}

function saveProcess(complete: boolean) {
  if (!processRecord.value) return
  if (!processResult.value.trim()) {
    ElMessage.warning('请填写处理结果')
    return
  }
  processRecord.value.status = complete ? 'COMPLETED' : 'PROCESSING'
  processRecord.value.updatedAt = '2026-11-29 11:40'
  processRecord.value.timeline.push({
    time: '2026-11-29 11:40',
    action: complete ? '办结事项' : '更新处理进度',
    operator: currentUser.value.name,
    remark: processResult.value.trim(),
  })
  if (complete) {
    processRecord.value.content = `${processRecord.value.content}\n处理结果：${processResult.value.trim()}`
  }
  processVisible.value = false
  ElMessage.success(complete ? '事项已办结' : '处理进度已更新')
}

function openAssign(record: PreviewRecord) {
  assignRecord.value = record
  assignUserId.value = record.assigneeId || undefined
  assignVisible.value = true
}

function saveAssign() {
  if (!assignRecord.value || !assignUserId.value) {
    ElMessage.warning('请选择责任人')
    return
  }
  const user = users.find((item) => item.id === assignUserId.value)
  assignRecord.value.assigneeId = assignUserId.value
  assignRecord.value.assigneeName = user?.name || ''
  assignRecord.value.updatedAt = '2026-11-29 11:45'
  assignRecord.value.timeline.push({
    time: '2026-11-29 11:45',
    action: '转派事项',
    operator: currentUser.value.name,
    remark: `转派给 ${user?.name || ''}`,
  })
  assignVisible.value = false
  ElMessage.success('事项已转派')
}

function toggleFocus(record: PreviewRecord) {
  record.focus = !record.focus
  record.timeline.push({
    time: '2026-11-29 11:50',
    action: record.focus ? '标记重点关注' : '取消重点关注',
    operator: currentUser.value.name,
  })
  ElMessage.success(record.focus ? '已标记重点关注' : '已取消重点关注')
}

function openSource(record: PreviewRecord) {
  sourceRecord.value = record
  sourceVisible.value = true
}

function resetFilters() {
  Object.assign(query, { keyword: '', type: '', source: '', status: '', shiftId: undefined })
}

onMounted(() => {
  const recordId = Number(route.query.recordId)
  if (!recordId) return
  const record = records.value.find((item) => item.id === recordId)
  if (record) openDetail(record)
})
</script>

<template>
  <section class="record-preview-page">
    <div class="page-header">
      <div class="page-title">
        <h2>信息记录</h2>
        <el-tag type="warning" effect="plain" size="small">交互预览</el-tag>
      </div>
      <div class="header-actions">
        <PreviewNav />
        <span class="role-label">预览视角</span>
        <el-select v-model="previewRole" class="role-select">
          <el-option label="值班员 · 王敏" value="OPERATOR" />
          <el-option label="值班长 · 马晓东" value="LEADER" />
          <el-option label="管理员 · 只读" value="ADMIN" />
        </el-select>
        <el-button :icon="Refresh" circle title="刷新" @click="resetFilters" />
        <el-button :icon="DataAnalysis" @click="statsVisible = true">统计</el-button>
        <el-button :icon="Download" @click="exportRecords">导出</el-button>
        <el-button v-if="canCreate" type="primary" :icon="Plus" @click="openCreate"
          >登记事项</el-button
        >
      </div>
    </div>

    <el-alert class="boundary-alert" type="info" :closable="false" show-icon>
      <template #title>
        这里是统一台账：电话到
        <router-link class="boundary-link" to="/preview/duty-communications">通信受理</router-link>
        登记，巡查异常到
        <router-link class="boundary-link" to="/preview/duty-patrols">日常巡查</router-link>
        上报，保存后自动同步到这里；台账只做查看、处理、转派和归档。
      </template>
    </el-alert>

    <div class="summary-strip">
      <div class="summary-item">
        <span>今日新增</span><strong>{{ summary.today }}</strong>
      </div>
      <div class="summary-item">
        <span>待处理</span><strong class="warning">{{ summary.pending }}</strong>
      </div>
      <div class="summary-item">
        <span>我的事项</span><strong>{{ summary.mine }}</strong>
      </div>
      <div class="summary-item">
        <span>未闭环</span><strong class="danger">{{ summary.unclosed }}</strong>
      </div>
      <div class="summary-item">
        <span>重点关注</span><strong class="focus">{{ summary.focus }}</strong>
      </div>
      <div class="summary-note">未闭环事项将自动进入交接班汇总；已办结只留档。</div>
    </div>

    <div class="white-card">
      <div class="card-toolbar">
        <el-tabs v-model="activeTab" class="record-tabs">
          <el-tab-pane label="全部事项" name="all" />
          <el-tab-pane label="我的记录" name="mine" />
          <el-tab-pane label="待我处理" name="todo" />
          <el-tab-pane label="重点关注" name="focus" />
        </el-tabs>
        <div class="filter-group">
          <el-input
            v-model="query.keyword"
            :prefix-icon="Search"
            placeholder="搜索编号 / 标题 / 记录人"
            clearable
            class="keyword-input"
          />
          <el-select v-model="query.type" clearable placeholder="全部类型" class="filter-select">
            <el-option
              v-for="(label, value) in typeLabels"
              :key="value"
              :label="label"
              :value="value"
            />
          </el-select>
          <el-select v-model="query.source" clearable placeholder="全部来源" class="filter-select">
            <el-option
              v-for="(label, value) in sourceLabels"
              :key="value"
              :label="label"
              :value="value"
            />
          </el-select>
          <el-select v-model="query.status" clearable placeholder="全部状态" class="filter-select">
            <el-option
              v-for="(label, value) in statusLabels"
              :key="value"
              :label="label"
              :value="value"
            />
          </el-select>
          <el-select v-model="query.shiftId" clearable placeholder="全部班次" class="filter-select">
            <el-option
              v-for="shift in shiftOptions"
              :key="shift.id"
              :label="shift.name"
              :value="shift.id"
            />
          </el-select>
        </div>
      </div>

      <div class="card-body">
        <el-table :data="visibleRecords" row-key="id" stripe size="small" height="100%">
          <el-table-column prop="code" label="事项编号" width="130" />
          <el-table-column v-if="!compact" prop="occurredAt" label="发生时间" width="140" />
          <el-table-column v-if="!compact" label="所属班次" width="90" align="center">
            <template #default="{ row }">{{ row.shiftName }}</template>
          </el-table-column>
          <el-table-column label="事项" min-width="220">
            <template #default="{ row }">
              <div class="record-title-cell">
                <strong>
                  <el-icon v-if="row.focus" class="focus-icon"><Star /></el-icon>
                  {{ row.title }}
                </strong>
                <span>{{ typeLabel(row.type) }} · {{ sourceLabel(row.source) }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column v-if="!compact" label="记录 / 责任人" width="140" align="center">
            <template #default="{ row }">{{ row.ownerName }} / {{ row.assigneeName }}</template>
          </el-table-column>
          <el-table-column label="状态" width="90" align="center">
            <template #default="{ row }">
              <el-tag :type="statusType(row.status)" effect="light">{{
                statusLabel(row.status)
              }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="220" fixed="right" align="center">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click.stop="openDetail(row)"
                >查看</el-button
              >
              <el-button
                v-if="canProcess(row)"
                link
                type="primary"
                size="small"
                @click.stop="openProcess(row)"
                >处理</el-button
              >
              <el-button
                v-if="canAssign(row)"
                link
                type="warning"
                size="small"
                @click.stop="openAssign(row)"
                >转派</el-button
              >
              <el-button
                v-if="canEdit(row)"
                link
                type="primary"
                size="small"
                :icon="Edit"
                @click.stop="openEdit(row)"
                >编辑</el-button
              >
              <el-button
                v-if="canEdit(row)"
                link
                type="danger"
                size="small"
                @click.stop="removeRecord(row)"
                >删除</el-button
              >
            </template>
          </el-table-column>
        </el-table>
      </div>
      <div class="card-footer">
        <span>共 {{ visibleRecords.length }} 条事项</span>
        <span>{{ roleLabel }}视角 · 原始来源可在详情中回看</span>
      </div>
    </div>

    <el-drawer
      v-model="registerVisible"
      :title="registerMode === 'create' ? '登记值班事项' : '编辑值班事项'"
      size="var(--drawer-md)"
      :close-on-click-modal="false"
    >
      <el-form :model="form" label-position="top" class="drawer-form">
        <el-alert
          type="info"
          :closable="false"
          show-icon
          :title="`所属班次：${currentShift.name}（${currentShift.time}）· 由系统按当前时间和排班自动识别`"
          class="shift-alert"
        />
        <div class="form-grid">
          <el-form-item label="事项类型">
            <el-select v-model="form.type" class="full-width" @change="changeType">
              <el-option
                v-for="([value, label]) in manualTypeOptions"
                :key="value"
                :label="label"
                :value="value"
              />
            </el-select>
          </el-form-item>
          <el-form-item label="发生时间">
            <el-input v-model="form.occurredAt" placeholder="如 2026-11-29 10:20" />
          </el-form-item>
        </div>
        <el-form-item label="事项标题">
          <el-input v-model="form.title" maxlength="200" placeholder="一句话说明事项" />
        </el-form-item>
        <div class="form-grid">
          <el-form-item label="地点">
            <el-input v-model="form.location" placeholder="发生地点或路段" />
          </el-form-item>
          <el-form-item label="涉及单位">
            <el-input v-model="form.involvedUnit" placeholder="相关单位" />
          </el-form-item>
        </div>
        <div class="form-grid">
          <el-form-item label="联系人">
            <el-input v-model="form.contactName" placeholder="联系人姓名" />
          </el-form-item>
          <el-form-item label="联系电话">
            <el-input v-model="form.contactPhone" placeholder="联系电话" />
          </el-form-item>
        </div>
        <div class="type-fields">
          <el-form-item v-for="field in currentFields" :key="field.key" :label="field.label">
            <el-input v-model="form.extraFields[field.key]" :placeholder="field.placeholder" />
          </el-form-item>
        </div>
        <el-form-item label="事项内容">
          <el-input
            v-model="form.content"
            type="textarea"
            :rows="4"
            maxlength="2000"
            show-word-limit
          />
        </el-form-item>
        <el-form-item label="附件">
          <el-upload
            :auto-upload="false"
            :show-file-list="false"
            multiple
            :on-change="handleAttachmentChange"
          >
            <el-button>选择附件</el-button>
          </el-upload>
          <div v-if="form.attachments.length" class="attachment-list">
            <div
              v-for="(attachment, index) in form.attachments"
              :key="`${attachment.name}-${index}`"
              class="attachment-item"
            >
              <span>{{ attachment.name }}</span>
              <small>{{ formatFileSize(attachment.size) }}</small>
              <el-button link type="danger" size="small" @click="removeAttachment(index)"
                >移除</el-button
              >
            </div>
          </div>
        </el-form-item>
        <el-alert
          type="info"
          :closable="false"
          show-icon
          title="电话记录请到通信受理登记，巡查异常请到日常巡查上报；本页只补录来访、电力、养护、零报告和天气等手工事项。"
        />
      </el-form>
      <template #footer>
        <el-button @click="registerVisible = false">取消</el-button>
        <el-button type="primary" @click="submitRegister">保存事项</el-button>
      </template>
    </el-drawer>

    <el-drawer v-model="detailVisible" title="事项详情" size="var(--drawer-md)">
      <div v-if="detailRecord" class="detail-panel">
        <div class="detail-head">
          <div>
            <span class="detail-code">{{ detailRecord.code }}</span>
            <h3>{{ detailRecord.title }}</h3>
            <div class="detail-tags">
              <el-tag type="info" effect="plain">{{ typeLabels[detailRecord.type] }}</el-tag>
              <el-tag :type="statusType(detailRecord.status)" effect="light">{{
                statusLabels[detailRecord.status]
              }}</el-tag>
              <el-tag v-if="detailRecord.focus" type="warning" effect="plain">重点关注</el-tag>
            </div>
          </div>
          <div class="detail-actions">
            <el-button
              v-if="canProcess(detailRecord)"
              type="primary"
              size="small"
              @click="openProcess(detailRecord)"
              >处理</el-button
            >
            <el-button v-if="canAssign(detailRecord)" size="small" @click="openAssign(detailRecord)"
              >转派</el-button
            >
            <el-button
              v-if="canFocus(detailRecord)"
              size="small"
              @click="toggleFocus(detailRecord)"
              >{{ detailRecord.focus ? '取消重点' : '重点关注' }}</el-button
            >
          </div>
        </div>

        <el-steps :active="statusStep(detailRecord)" simple class="status-steps">
          <el-step title="待处理" />
          <el-step title="处理中" />
          <el-step title="已办结" />
          <el-step title="已归档" />
        </el-steps>

        <el-descriptions :column="2" border>
          <el-descriptions-item label="发生时间">{{
            detailRecord.occurredAt
          }}</el-descriptions-item>
          <el-descriptions-item label="所属班次"
            >{{ detailRecord.shiftDate }} · {{ detailRecord.shiftName }}</el-descriptions-item
          >
          <el-descriptions-item label="记录人">{{ detailRecord.ownerName }}</el-descriptions-item>
          <el-descriptions-item label="责任人">{{
            detailRecord.assigneeName
          }}</el-descriptions-item>
          <el-descriptions-item label="涉及单位">{{
            detailRecord.involvedUnit || '-'
          }}</el-descriptions-item>
          <el-descriptions-item label="地点">{{
            detailRecord.location || '-'
          }}</el-descriptions-item>
          <el-descriptions-item label="联系人"
            >{{ detailRecord.contactName || '-' }}
            {{ detailRecord.contactPhone }}</el-descriptions-item
          >
        </el-descriptions>

        <section class="detail-section">
          <h4>事项信息</h4>
          <p>{{ detailRecord.content }}</p>
          <div class="extra-grid">
            <div
              v-for="field in fieldSchema[detailRecord.type]"
              :key="field.key"
              class="extra-item"
            >
              <span>{{ field.label }}</span>
              <strong>{{ detailRecord.extraFields[field.key] || '-' }}</strong>
            </div>
          </div>
        </section>

        <section v-if="detailRecord.attachments.length" class="detail-section">
          <h4>附件</h4>
          <div class="attachment-list">
            <div
              v-for="(attachment, index) in detailRecord.attachments"
              :key="`${attachment.name}-${index}`"
              class="attachment-item"
            >
              <span>{{ attachment.name }}</span>
              <small>{{ formatFileSize(attachment.size) }}</small>
              <el-button link type="primary" size="small">查看</el-button>
            </div>
          </div>
        </section>

        <section class="detail-section source-section">
          <div class="section-title">
            <h4>来源回看</h4>
            <el-button
              v-if="detailRecord.source !== 'MANUAL'"
              link
              type="primary"
              @click="openSource(detailRecord)"
              >查看原始来源</el-button
            >
          </div>
          <div class="source-card">
            <strong>{{ sourceLabels[detailRecord.source] }}</strong>
            <span>{{ detailRecord.sourceNo || '值班员手工登记' }}</span>
            <small>{{ detailRecord.sourceSummary }}</small>
          </div>
        </section>

        <section v-if="detailRecord.relatedCodes.length" class="detail-section">
          <h4>关联记录</h4>
          <div class="related-list">
            <el-button
              v-for="code in detailRecord.relatedCodes"
              :key="code"
              link
              type="primary"
              @click="openRelated(code)"
              >{{ code }}</el-button
            >
          </div>
        </section>

        <section class="detail-section handover-section">
          <h4>交接关联</h4>
          <p>
            {{
              detailRecord.status === 'COMPLETED' || detailRecord.status === 'ARCHIVED'
                ? '该事项已办结，只进入历史档案，不进入交接班未闭环汇总。'
                : '该事项未闭环，交接班将自动汇总，接班值班长签字后可指派给下一班值班员。'
            }}
          </p>
        </section>

        <section class="detail-section">
          <h4>处理时间线</h4>
          <el-timeline>
            <el-timeline-item
              v-for="(item, index) in detailRecord.timeline"
              :key="index"
              :timestamp="item.time"
              placement="top"
            >
              <strong>{{ item.action }}</strong>
              <span class="timeline-operator">{{ item.operator }}</span>
              <p v-if="item.remark">{{ item.remark }}</p>
            </el-timeline-item>
          </el-timeline>
        </section>
      </div>
      <template #footer>
        <el-button @click="detailVisible = false">关闭</el-button>
        <template v-if="detailRecord">
          <el-button :icon="Printer" @click="printRecord(detailRecord)">打印</el-button>
          <el-button v-if="canEdit(detailRecord)" @click="openEdit(detailRecord)">编辑</el-button>
          <el-button
            v-if="canArchive(detailRecord)"
            type="success"
            @click="archiveRecord(detailRecord)"
            >归档</el-button
          >
          <el-button
            v-if="canProcess(detailRecord)"
            type="primary"
            @click="openProcess(detailRecord)"
            >处理事项</el-button
          >
        </template>
      </template>
    </el-drawer>

    <el-dialog v-model="processVisible" title="处理事项" width="520px">
      <div v-if="processRecord" class="process-dialog">
        <div class="process-title">{{ processRecord.title }}</div>
        <el-form label-position="top">
          <el-form-item label="处理结果">
            <el-input
              v-model="processResult"
              type="textarea"
              :rows="4"
              placeholder="填写处理过程、答复或当前进展"
            />
          </el-form-item>
          <el-form-item label="后续要求">
            <el-input v-model="processFollowUp" type="textarea" :rows="2" placeholder="可选" />
          </el-form-item>
        </el-form>
      </div>
      <template #footer>
        <el-button @click="processVisible = false">取消</el-button>
        <el-button @click="saveProcess(false)">保存处理中</el-button>
        <el-button type="primary" @click="saveProcess(true)">办结事项</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="assignVisible" title="转派事项" width="440px">
      <div v-if="assignRecord" class="assign-dialog">
        <p>{{ assignRecord.title }}</p>
        <el-select v-model="assignUserId" placeholder="选择责任人" class="full-width">
          <el-option
            v-for="user in users.slice(2)"
            :key="user.id"
            :label="user.name"
            :value="user.id"
          />
        </el-select>
      </div>
      <template #footer>
        <el-button @click="assignVisible = false">取消</el-button>
        <el-button type="primary" @click="saveAssign">确认转派</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="sourceVisible" title="查看原始来源" width="520px">
      <div v-if="sourceRecord" class="source-dialog">
        <el-descriptions :column="1" border>
          <el-descriptions-item label="来源类型">{{
            sourceLabels[sourceRecord.source]
          }}</el-descriptions-item>
          <el-descriptions-item label="来源编号">{{
            sourceRecord.sourceNo || '-'
          }}</el-descriptions-item>
          <el-descriptions-item label="来源摘要">{{
            sourceRecord.sourceSummary
          }}</el-descriptions-item>
          <el-descriptions-item label="关联记录">{{ sourceRecord.code }}</el-descriptions-item>
        </el-descriptions>
      </div>
      <template #footer>
        <el-button @click="sourceVisible = false">关闭</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="statsVisible" title="事项统计" width="640px">
      <div class="stats-dialog">
        <p class="stats-caption">统计范围：当前单位当前班次体系下，按页签和筛选条件实时汇总。</p>
        <div class="stats-grid">
          <section class="stats-card">
            <h5>按类型</h5>
            <div v-for="item in typeStats" :key="item.label" class="stats-row">
              <span>{{ item.label }}</span>
              <el-progress
                :percentage="statsPercent(item.count, records.length)"
                :show-text="false"
                :stroke-width="8"
              />
              <b>{{ item.count }}</b>
            </div>
          </section>
          <section class="stats-card">
            <h5>按状态</h5>
            <div v-for="item in statusStats" :key="item.label" class="stats-row">
              <span>{{ item.label }}</span>
              <el-progress
                :percentage="statsPercent(item.count, records.length)"
                :show-text="false"
                :stroke-width="8"
              />
              <b>{{ item.count }}</b>
            </div>
          </section>
          <section class="stats-card">
            <h5>按来源</h5>
            <div v-for="item in sourceStats" :key="item.label" class="stats-row">
              <span>{{ item.label }}</span>
              <el-progress
                :percentage="statsPercent(item.count, records.length)"
                :show-text="false"
                :stroke-width="8"
              />
              <b>{{ item.count }}</b>
            </div>
          </section>
          <section class="stats-card">
            <h5>按班次</h5>
            <div v-for="item in shiftStats" :key="item.label" class="stats-row">
              <span>{{ item.label }}</span>
              <el-progress
                :percentage="statsPercent(item.count, records.length)"
                :show-text="false"
                :stroke-width="8"
              />
              <b>{{ item.count }}</b>
            </div>
          </section>
        </div>
      </div>
      <template #footer>
        <el-button @click="exportRecords">导出统计明细</el-button>
        <el-button type="primary" @click="statsVisible = false">关闭</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.record-preview-page {
  display: flex;
  height: 100%;
  min-height: 0;
  flex-direction: column;
  gap: 10px;
}

.page-header {
  display: flex;
  flex: 0 0 auto;
  min-height: 36px;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.page-title {
  display: flex;
  align-items: center;
  gap: 10px;
}

.page-title h2 {
  margin: 0;
  color: var(--ink);
  font-size: 18px;
  font-weight: 600;
  line-height: 28px;
}

.header-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.role-label {
  color: var(--text-secondary);
  font-size: 12px;
}

.role-select {
  width: 150px;
}

.boundary-alert {
  flex: 0 0 auto;
  border-radius: var(--r-card);
}

.boundary-link {
  color: var(--brand);
  font-weight: 600;
  text-decoration: none;
}

.boundary-link:hover {
  text-decoration: underline;
}

.summary-strip {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 24px;
  padding: 12px 18px;
  border: 1px solid var(--border-color);
  border-radius: var(--r-card);
  background: #fff;
  box-shadow: 0 1px 2px rgb(31 42 50 / 3.5%);
}

.summary-item {
  display: flex;
  min-width: 80px;
  flex-direction: column;
  gap: 3px;
}

.summary-item span {
  color: var(--ink-3);
  font-size: 12px;
}

.summary-item strong {
  color: var(--ink);
  font-size: 20px;
  font-weight: 650;
  line-height: 1;
}

.summary-item strong.warning {
  color: #b27a18;
}

.summary-item strong.danger {
  color: var(--danger);
}

.summary-item strong.focus {
  color: var(--warning);
}

.summary-note {
  margin-left: auto;
  color: var(--ink-4);
  font-size: 11px;
}

.white-card {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
  border: 1px solid var(--border-color);
  border-radius: var(--r-card);
  background: #fff;
  box-shadow: 0 1px 2px rgb(31 42 50 / 3.5%);
}

.card-toolbar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 0 16px;
  border-bottom: 1px solid var(--border-color);
  background: var(--panel);
}

.record-tabs {
  min-width: 420px;
}

.record-tabs :deep(.el-tabs__header) {
  margin: 0;
}

.record-tabs :deep(.el-tabs__nav-wrap::after) {
  display: none;
}

.record-tabs :deep(.el-tabs__item) {
  height: 56px;
  padding: 0 16px;
  color: var(--text-secondary);
  font-size: 13px;
}

.record-tabs :deep(.el-tabs__item.is-active) {
  color: var(--brand);
  font-weight: 600;
}

.record-tabs :deep(.el-tabs__active-bar) {
  height: 2px;
  background-color: var(--brand);
}

.filter-group {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.keyword-input {
  width: 210px;
}

.filter-select {
  width: 128px;
}

.card-body {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}

.card-body :deep(.el-table) {
  --el-table-border-color: var(--line-2);
  --el-table-header-bg-color: var(--hover);
  --el-table-row-hover-bg-color: #f2f8f6;
  height: 100%;
}

.card-body :deep(.el-table th.el-table__cell) {
  height: 42px;
  color: var(--ink-3);
  font-size: 12px;
  font-weight: 600;
}

.card-body :deep(.el-table td.el-table__cell) {
  height: 50px;
}

.card-body :deep(.el-table .cell) {
  padding: 0 12px;
  font-size: 13px;
}

.card-footer {
  display: flex;
  flex: 0 0 auto;
  min-height: 48px;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  border-top: 1px solid var(--border-color);
  color: var(--text-secondary);
  font-size: 12px;
}

.record-title-cell {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.record-title-cell strong {
  display: flex;
  align-items: center;
  gap: 4px;
  color: var(--ink-2);
  font-size: 13px;
}

.record-title-cell span {
  color: var(--ink-4);
  font-size: 11px;
}

.focus-icon {
  color: #d69e2e;
}

.muted {
  color: var(--ink-4);
}

.form-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 16px;
}

.shift-alert {
  margin-bottom: 16px;
}

.type-fields {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 16px;
  padding: 12px;
  border: 1px dashed var(--line);
  border-radius: var(--r-card);
  background: var(--panel);
}

.full-width {
  width: 100%;
}

.detail-panel {
  padding-bottom: 10px;
}

.detail-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.detail-code {
  color: var(--ink-4);
  font-size: 11px;
}

.detail-head h3 {
  margin: 4px 0 8px;
  color: var(--ink);
  font-size: 20px;
}

.detail-tags {
  display: flex;
  gap: 6px;
}

.detail-actions {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  gap: 8px;
}

.status-steps {
  margin-bottom: 18px;
}

.detail-section {
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--line-2);
}

.detail-section h4 {
  margin: 0 0 10px;
  color: var(--ink-2);
  font-size: 14px;
}

.detail-section p {
  margin: 0;
  color: var(--ink-3);
  font-size: 13px;
  line-height: 1.7;
  white-space: pre-wrap;
}

.extra-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-top: 12px;
}

.extra-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 9px 10px;
  border-radius: 6px;
  background: var(--hover);
}

.extra-item span {
  color: var(--ink-4);
  font-size: 11px;
}

.extra-item strong {
  color: var(--ink-2);
  font-size: 12px;
  font-weight: 500;
}

.section-title {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.source-card {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 12px;
  border-left: 3px solid var(--brand);
  border-radius: 6px;
  background: #f7fbfa;
}

.source-card strong {
  color: var(--ink-2);
  font-size: 13px;
}

.source-card span {
  color: var(--brand);
  font-size: 11px;
}

.source-card small {
  color: var(--ink-4);
  font-size: 11px;
}

.handover-section {
  padding: 12px;
  border: 1px solid var(--line-2);
  border-radius: 7px;
  background: var(--panel);
}

.timeline-operator {
  margin-left: 8px;
  color: var(--ink-4);
  font-size: 11px;
}

.process-dialog,
.assign-dialog {
  padding: 2px;
}

.process-title {
  margin-bottom: 16px;
  padding: 10px;
  border-radius: 6px;
  background: var(--hover);
  color: var(--ink-2);
  font-weight: 600;
}

.assign-dialog p {
  margin: 0 0 14px;
  color: var(--ink-3);
  font-size: 13px;
}

.attachment-list {
  display: flex;
  width: 100%;
  flex-direction: column;
  gap: 6px;
  margin-top: 8px;
}

.attachment-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 7px 10px;
  border: 1px solid var(--line-2);
  border-radius: 6px;
  background: var(--panel);
  color: var(--ink-2);
  font-size: 13px;
}

.attachment-item span {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.attachment-item small {
  color: var(--ink-4);
  font-size: 12px;
}

.related-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 16px;
}

.stats-caption {
  margin: 0 0 14px;
  color: var(--ink-4);
  font-size: 12px;
}

.stats-dialog {
  max-height: 60vh;
  padding-right: 4px;
  overflow-y: auto;
}

.stats-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

.stats-card {
  padding: 12px 14px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
}

.stats-card h5 {
  margin: 0 0 10px;
  color: var(--ink-2);
  font-size: 13px;
}

.stats-row {
  display: grid;
  grid-template-columns: 82px minmax(0, 1fr) 34px;
  align-items: center;
  gap: 10px;
  padding: 3px 0;
  color: var(--ink-3);
  font-size: 12px;
}

.stats-row b {
  color: var(--brand);
  font-size: 13px;
  text-align: right;
}

@media (max-width: 1180px) {
  .card-toolbar {
    align-items: flex-start;
    flex-direction: column;
    padding: 0 12px 10px;
  }

  .filter-group {
    width: 100%;
    justify-content: flex-start;
  }
}

@media (max-width: 900px) {
  .record-preview-page {
    height: auto;
    min-height: 100%;
  }

  .page-header {
    align-items: flex-start;
    flex-direction: column;
  }

  .summary-strip {
    flex-wrap: wrap;
  }

  .summary-note {
    width: 100%;
    margin-left: 0;
  }

  .record-tabs {
    min-width: 0;
    width: 100%;
  }

  .keyword-input {
    width: 100%;
  }

  .form-grid,
  .type-fields,
  .extra-grid {
    grid-template-columns: 1fr;
  }

  .stats-grid {
    grid-template-columns: 1fr;
  }
}
</style>
