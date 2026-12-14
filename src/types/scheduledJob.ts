export type ScheduledJobScope = 'ORG' | 'GLOBAL'

export type ScheduledJobTrigger = 'INTERVAL' | 'DAILY'

export type ScheduledJobRunStatus = 'SUCCESS' | 'FAILED'

export type ScheduledJobTriggerSource = 'AUTO' | 'MANUAL'

export interface ScheduledJob {
  jobCode: string
  jobName: string
  description: string | null
  module: string
  scopeType: ScheduledJobScope
  enabled: number
  triggerType: ScheduledJobTrigger
  intervalMinutes: number
  dailyTime: string | null
  sortOrder: number
  customized: boolean
  nextRunAt: string | null
  lastRunAt: string | null
  lastTriggerSource: ScheduledJobTriggerSource | null
  lastStatus: ScheduledJobRunStatus | null
  lastAffectedCount: number | null
  lastDurationMs: number | null
  lastMessage: string | null
}

export interface ScheduledJobRun {
  runId: number
  orgId: number
  orgName: string
  jobCode: string
  triggerSource: ScheduledJobTriggerSource
  status: ScheduledJobRunStatus
  affectedCount: number
  durationMs: number
  message: string | null
  startedAt: string
  finishedAt: string
  operatorId: number | null
  operatorName: string | null
}

export interface ScheduledJobSaveData {
  jobCode: string
  triggerType: ScheduledJobTrigger
  intervalMinutes?: number | null
  dailyTime?: string | null
  enabled: number
}

export interface ScheduledJobQuery {
  module?: string
  enabled?: number
  keyword?: string
}

export interface ScheduledJobRunQuery {
  jobCode?: string
  status?: ScheduledJobRunStatus
  pageNum: number
  pageSize: number
}

export interface ScheduledJobPageResult<T> {
  records: T[]
  total: number
}
