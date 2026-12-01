export type PreviewRecordType = 'PHONE' | 'VISITOR' | 'POWER' | 'ROAD' | 'EQUIPMENT' | 'ZERO' | 'WEATHER'
export type PreviewSourceType = 'MANUAL' | 'VOICE' | 'CUSTOMER' | 'PATROL' | 'SYSTEM'
export type PreviewRecordStatus = 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'ARCHIVED'

export interface PreviewRecord {
  id: number
  code: string
  title: string
  type: PreviewRecordType
  content: string
  source: PreviewSourceType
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
  status: PreviewRecordStatus
  focus: boolean
  extraFields: Record<string, string>
  attachments: { name: string; size: number }[]
  relatedCodes: string[]
  timeline: { time: string; action: string; operator: string; remark?: string }[]
  updatedAt: string
}

export const previewTypeLabels: Record<PreviewRecordType, string> = {
  PHONE: '业务电话',
  VISITOR: '来访人员',
  POWER: '电力记录',
  ROAD: '路段养护',
  EQUIPMENT: '机电维护',
  ZERO: '基层零报告',
  WEATHER: '天气预警',
}

export const previewSourceLabels: Record<PreviewSourceType, string> = {
  MANUAL: '手工登记',
  VOICE: '语音来电',
  CUSTOMER: '客服工单',
  PATROL: '巡查发现',
  SYSTEM: '系统推送',
}

export const previewStatusLabels: Record<PreviewRecordStatus, string> = {
  PENDING: '待处理',
  PROCESSING: '处理中',
  COMPLETED: '已办结',
  ARCHIVED: '已归档',
}

export const previewUsers = [
  { id: 1, name: '系统管理员' },
  { id: 2, name: '马晓东' },
  { id: 3, name: '王敏' },
  { id: 4, name: '张磊' },
  { id: 5, name: '吴倩' },
  { id: 6, name: '李静' },
]

const SYNC_KEY = 'emg-preview-synced-records'

export function loadSyncedRecords(): PreviewRecord[] {
  try {
    const raw = globalThis.localStorage.getItem(SYNC_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as PreviewRecord[]) : []
  } catch {
    return []
  }
}

export function appendSyncedRecord(record: PreviewRecord) {
  const list = loadSyncedRecords().filter((item) => item.id !== record.id)
  list.unshift(record)
  globalThis.localStorage.setItem(SYNC_KEY, JSON.stringify(list))
}

export function previewUserName(id: number | null | undefined) {
  return previewUsers.find((user) => user.id === id)?.name || '未指派'
}

interface SyncedRecordInput {
  type: PreviewRecordType
  title: string
  content: string
  source: Exclude<PreviewSourceType, 'MANUAL' | 'SYSTEM'>
  sourceNo: string
  sourceSummary: string
  occurredAt: string
  location?: string
  involvedUnit?: string
  contactName?: string
  contactPhone?: string
  assigneeId: number | null
  extraFields?: Record<string, string>
  focus?: boolean
}

export function createSyncedRecord(input: SyncedRecordInput): PreviewRecord {
  const list = loadSyncedRecords()
  const id = list.reduce((max, record) => Math.max(max, record.id), 999) + 1
  const code = `XX-20261129-${String(id - 990).padStart(3, '0')}`
  const ownerId = 3
  const ownerName = previewUserName(ownerId)
  return {
    id,
    code,
    title: input.title,
    type: input.type,
    content: input.content,
    source: input.source,
    sourceNo: input.sourceNo,
    sourceSummary: input.sourceSummary,
    occurredAt: input.occurredAt,
    shiftId: 1,
    shiftName: '白班',
    shiftDate: '2026-11-29',
    location: input.location || '',
    involvedUnit: input.involvedUnit || '',
    contactName: input.contactName || '',
    contactPhone: input.contactPhone || '',
    ownerId,
    ownerName,
    assigneeId: input.assigneeId,
    assigneeName: previewUserName(input.assigneeId),
    status: 'PENDING',
    focus: input.focus || false,
    extraFields: input.extraFields || {},
    attachments: [],
    relatedCodes: [],
    timeline: [
      {
        time: input.occurredAt,
        action: '登记事项',
        operator: ownerName,
        remark: `来源：${previewSourceLabels[input.source]} · 所属班次：白班 · 已同步至信息记录`,
      },
    ],
    updatedAt: input.occurredAt,
  }
}
