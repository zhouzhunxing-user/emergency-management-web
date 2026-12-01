import request from '@/utils/request'
import type { Workbench } from '@/types/dashboard'
import type { DutyRecord } from '@/types/duty'

export interface DashboardSummary {
  orgName: string
  recordTotal: number
  unclosedTotal: number
  myTotal: number
  todayTotal: number
  recentRecords: DutyRecord[]
}

export function getDashboardSummary() {
  return request.get<DashboardSummary>('/dashboard/summary')
}

export function getWorkbench() {
  return request.get<Workbench>('/dashboard/workbench')
}
