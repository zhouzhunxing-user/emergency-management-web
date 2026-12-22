export const TYPE_OPTIONS = [
  { label: '业务电话', value: 'PHONE' },
  { label: '来访人员', value: 'VISITOR' },
  { label: '电力记录', value: 'POWER' },
  { label: '路段养护', value: 'ROAD' },
  { label: '机电维护', value: 'EQUIPMENT' },
  { label: '基层零报告', value: 'ZERO' },
  { label: '天气预警', value: 'WEATHER' },
  { label: '值班日志', value: 'SHIFT_LOG' },
] as const

/** 已停用或历史/跨模块兼容的记录类型，仅用于列表和工作台中文展示 */
const LEGACY_TYPE_LABELS: Record<string, string> = {
  ASSURANCE_TASK: '保障任务（历史）',
  VISIT: '来访人员',
  PATROL: '巡查发现',
  DOCUMENT: '收发文',
}

/** 历史数据兼容来源标签，不重复暴露到表单下拉项 */
const LEGACY_SOURCE_LABELS: Record<string, string> = {
  PHONE: '电话来电',
}

/** 历史数据兼容状态标签 */
const LEGACY_STATUS_LABELS: Record<string, string> = {
  CLOSED: '已闭环',
}

export const SOURCE_OPTIONS = [
  { label: '手工登记', value: 'MANUAL' },
  { label: '语音来电', value: 'VOICE' },
  { label: '客服工单', value: 'CUSTOMER' },
  { label: '巡查发现', value: 'PATROL' },
  { label: '系统推送', value: 'SYSTEM' },
  // 交接班自动汇总的跨业务事项来源
  { label: '保障任务', value: 'ASSURANCE' },
  { label: '转接咨诉', value: 'TRANSFER' },
  { label: '收发文', value: 'DOCUMENT' },
  { label: '待登记来电', value: 'CALL' },
  { label: '投诉工单', value: 'COMPLAINT' },
] as const

export const STATUS_OPTIONS = [
  { label: '待处理', value: 'PENDING' },
  { label: '处理中', value: 'PROCESSING' },
  { label: '待复核', value: 'PENDING_REVIEW' },
  { label: '已办结', value: 'COMPLETED' },
  { label: '已归档', value: 'ARCHIVED' },
] as const

export function getTypeLabel(value: string | null): string {
  return (
    TYPE_OPTIONS.find((item) => item.value === value)?.label ||
    LEGACY_TYPE_LABELS[value || ''] ||
    value ||
    '-'
  )
}

export function getSourceLabel(value: string | null): string {
  return (
    SOURCE_OPTIONS.find((item) => item.value === value)?.label ||
    LEGACY_SOURCE_LABELS[value || ''] ||
    value ||
    '-'
  )
}

export function getStatusLabel(value: string | null): string {
  return (
    STATUS_OPTIONS.find((item) => item.value === value)?.label ||
    LEGACY_STATUS_LABELS[value || ''] ||
    value ||
    '-'
  )
}

export function formatDateTime(value: string | null | undefined): string {
  return value ? value.slice(0, 19).replace('T', ' ') : '-'
}

export function getStatusTagType(
  value: string | null,
): 'danger' | 'warning' | 'success' | 'info' {
  if (value === 'PENDING') {
    return 'danger'
  }
  if (value === 'PROCESSING' || value === 'PENDING_REVIEW') {
    return 'warning'
  }
  if (value === 'COMPLETED') {
    return 'success'
  }
  return 'info'
}

export const EXTRA_FIELD_LABELS: Record<string, string> = {
  taskCategory: '任务类别',
  taskPriority: '优先级',
  taskDeadline: '要求完成时间',
  taskAcceptanceCriteria: '验收标准',
}

export interface RecordTypeField {
  key: string
  label: string
  placeholder: string
  widget?: 'text' | 'datetime' | 'dict' | 'org'
  dictType?: string
}

export const RECORD_TYPE_FIELDS: Record<string, RecordTypeField[]> = {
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
    { key: 'outageStart', label: '停电时间', placeholder: '如 2026-11-30 10:00', widget: 'datetime' },
    { key: 'restoredAt', label: '恢复时间', placeholder: '如 2026-11-30 11:20', widget: 'datetime' },
    { key: 'outageReason', label: '停电原因', placeholder: '故障或检修原因' },
    { key: 'affectedArea', label: '影响范围', placeholder: '影响路段或区域' },
  ],
  ROAD: [
    { key: 'roadSection', label: '施工路段', placeholder: '具体路段和方向' },
    { key: 'workStart', label: '施工时间', placeholder: '开始时间', widget: 'datetime' },
    { key: 'expectedFinish', label: '预计完工', placeholder: '预计完成时间', widget: 'datetime' },
    { key: 'constructionUnit', label: '施工单位', placeholder: '施工责任单位' },
  ],
  EQUIPMENT: [
    { key: 'equipmentName', label: '设备名称', placeholder: '故障或维护设备' },
    { key: 'maintainAt', label: '维护时间', placeholder: '维护发生时间', widget: 'datetime' },
    { key: 'maintenanceContent', label: '维护内容', placeholder: '处理和维护内容' },
    { key: 'maintainer', label: '维护人员', placeholder: '现场维护人员' },
  ],
  ZERO: [
    { key: 'reportUnit', label: '报告单位', placeholder: '基层单位名称', widget: 'org' },
    { key: 'reportTime', label: '报告时间', placeholder: '零报告时间', widget: 'datetime' },
    { key: 'reportStatus', label: '报告状况', placeholder: '是否正常、有无异常' },
  ],
  WEATHER: [
    {
      key: 'warningType',
      label: '预警类型',
      placeholder: '如暴雨、大雾、道路结冰',
      widget: 'dict',
      dictType: 'emg_weather_warning_type',
    },
    {
      key: 'warningLevel',
      label: '预警等级',
      placeholder: '蓝/黄/橙/红',
      widget: 'dict',
      dictType: 'emg_weather_warning_level',
    },
    { key: 'warningContent', label: '预警内容', placeholder: '预警主要信息' },
    { key: 'affectedArea', label: '影响区域', placeholder: '影响路段和范围' },
  ],
}
