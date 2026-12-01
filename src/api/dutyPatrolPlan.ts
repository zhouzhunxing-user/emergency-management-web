import request from '@/utils/request'

export type PatrolPlanForm = {
  planName: string
  pointName: string
  cameraId?: number | null
  checklist: string
  ownerId?: number
  frequency: 'DAILY' | 'WEEKLY'
  weekday?: number
  planAt: string
  startsOn: string
  enabled: boolean
}
export type PatrolPlanRow = {
  plan: PatrolPlanForm & { planId: number }
  ownerName: string | null
  ownerAvailable: boolean
  cameraName: string | null
  cameraAvailable: boolean
}
export type PatrolPlanCamera = { id: number; name: string; pointName: string; videoSource: string }
const base = '/emgDutyConfig/patrol-plans'
export const listPatrolPlans = () => request.get<PatrolPlanRow[]>(base)
export const listPatrolPlanOwners = () =>
  request.get<{ id: number; name: string }[]>(`${base}/owners`)
export const listPatrolPlanCameras = () => request.get<PatrolPlanCamera[]>(`${base}/cameras`)
export const savePatrolPlan = (form: PatrolPlanForm, id?: number) => {
  const data = { ...form, weekday: form.frequency === 'DAILY' ? undefined : form.weekday }
  return id ? request.put<number>(`${base}/${id}`, data) : request.post<number>(base, data)
}
