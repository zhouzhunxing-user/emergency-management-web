import type { PageData } from '@/types/api'

export type DutyAssuranceStatus =
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'PENDING_ACCEPT'
  | 'RETURNED'
  | 'COMPLETED'
  | 'CANCELLED'

export type DutyAssurancePriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT'

export interface DutyAssuranceTask {
  taskId: number
  orgId: number
  taskNo: string
  category: string
  title: string
  description: string | null
  priority: DutyAssurancePriority
  ownerId: number | null
  ownerName: string | null
  startAt: string | null
  dueAt: string
  status: DutyAssuranceStatus
  progress: number
  progressNote: string | null
  completedAt: string | null
  acceptRemark: string | null
  acceptedBy: number | null
  acceptedAt: string | null
  createBy: number | null
  createTime: string
  updateTime: string
}

export interface DutyAssuranceLog {
  logId: number
  action: string
  actorName: string | null
  remark: string | null
  fromStatus: string | null
  toStatus: string | null
  createTime: string
}

export interface DutyAssuranceAttachment {
  attachmentId: number
  fileName: string
  fileSize: number
  contentType: string | null
  createTime: string
}

export interface DutyAssuranceDetail {
  task: DutyAssuranceTask
  logs: DutyAssuranceLog[]
  attachments: DutyAssuranceAttachment[]
}

export interface DutyAssuranceCreateRequest {
  category: string
  title: string
  description?: string
  priority: DutyAssurancePriority
  ownerId: number
  startAt?: string
  dueAt: string
}

export interface DutyAssuranceUpdateRequest {
  category: string
  title: string
  description?: string
  priority: DutyAssurancePriority
  startAt?: string
  dueAt: string
}

export type DutyAssurancePage = PageData<DutyAssuranceTask>
