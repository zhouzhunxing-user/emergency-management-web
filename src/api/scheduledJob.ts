import request from '@/utils/request'
import type {
  ScheduledJob,
  ScheduledJobPageResult,
  ScheduledJobQuery,
  ScheduledJobRun,
  ScheduledJobRunQuery,
  ScheduledJobSaveData,
} from '@/types/scheduledJob'

export function getScheduledJobs(query: ScheduledJobQuery = {}) {
  const params = new URLSearchParams()
  if (query.module) {
    params.append('module', query.module)
  }
  if (query.enabled !== undefined && query.enabled !== null) {
    params.append('enabled', String(query.enabled))
  }
  if (query.keyword) {
    params.append('keyword', query.keyword)
  }
  const suffix = params.toString()
  return request.get<ScheduledJob[]>(`/sysScheduledJob/list${suffix ? `?${suffix}` : ''}`)
}

export function saveScheduledJob(data: ScheduledJobSaveData) {
  return request.post<void>('/sysScheduledJob/save', data)
}

export function resetScheduledJob(jobCode: string) {
  return request.post<void>(`/sysScheduledJob/reset/${encodeURIComponent(jobCode)}`)
}

export function runScheduledJob(jobCode: string) {
  return request.post<ScheduledJobRun>(`/sysScheduledJob/run/${encodeURIComponent(jobCode)}`)
}

export function getScheduledJobRuns(query: ScheduledJobRunQuery) {
  const params = new URLSearchParams()
  if (query.jobCode) {
    params.append('jobCode', query.jobCode)
  }
  if (query.status) {
    params.append('status', query.status)
  }
  params.append('pageNum', String(query.pageNum))
  params.append('pageSize', String(query.pageSize))
  return request.get<ScheduledJobPageResult<ScheduledJobRun>>(
    `/sysScheduledJob/runs?${params.toString()}`,
  )
}
