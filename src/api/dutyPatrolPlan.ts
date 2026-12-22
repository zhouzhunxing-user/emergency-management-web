import request from '@/utils/request'

export type PatrolPlanForm = {
  planName: string
  /** 点位名称由所选视频点位带出，仅用于历史计划只读回显 */
  pointName: string
  /** 本级视频点位（摄像点位），必选 */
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
