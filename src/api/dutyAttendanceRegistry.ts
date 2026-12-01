import request from '@/utils/request'

export const jobTypes = { OFFICE: '坐班', FIELD: '外勤', DUTY: '值守', PATROL: '巡查' } as const
export const personTypes = { FORMAL: '正式', TEMPORARY: '临时', CONTRACTOR: '外协' } as const
export const deviceTypes = { FACE: '人脸识别', FINGERPRINT: '指纹' } as const
export const locationTypes = {
  OFFICE: '办公区',
  DUTY_POINT: '值守点',
  WORK_ZONE: '作业区',
} as const
export type JobType = keyof typeof jobTypes
export type PersonType = keyof typeof personTypes
export type DeviceType = keyof typeof deviceTypes
export type LocationType = keyof typeof locationTypes

type Option = { id: number; label: string }
type Page<T> = { records: T[]; total: number }
type Query = { page: number; size: number; keyword?: string; type?: string }
type OrgFields = { orgId: number; orgName: string; deptName: string | null }
export type PersonForm = {
  personnelNo: string
  personName: string
  personType: Exclude<PersonType, 'FORMAL'>
  deptId?: number
  jobType?: JobType
  enabled: boolean
}
export type Personnel = OrgFields & {
  personId: number
  personnelNo: string | null
  personName: string
  personType: PersonType
  deptId: number | null
  jobType: JobType | null
  enabled: boolean
}
export type DeviceForm = {
  deviceNo: string
  deviceType?: DeviceType
  locationType?: LocationType
  location: string
  deptId?: number
  jobType?: JobType
  enabledOn: string
  ownerId?: number
  enabled: boolean
}
export type AttendanceDevice = OrgFields &
  Required<DeviceForm> & {
    deviceId: number
    ownerName: string | null
    connectionStatus: 'UNKNOWN'
    dataSource: 'MANUAL' | 'DEMO' | 'EXTERNAL'
  }

const base = '/emgDutyAttendance/registry'
const withQuery = (path: string, query: Partial<Query>) => {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) if (value) params.set(key, String(value))
  return `${base}/${path}?${params}`
}
export const getPersonnel = (query: Query) =>
  request.get<Page<Personnel>>(withQuery('people', query))
export const getDevices = (query: Query) =>
  request.get<Page<AttendanceDevice>>(withQuery('devices', query))
export const getRegistryOptions = () =>
  request.get<{ departments: Option[]; owners: Option[] }>(`${base}/options`)
export const assignJob = (userId: number, jobType: JobType) =>
  request.put<void>(`${base}/people/${userId}/assignment`, { jobType })
export const savePersonnel = (form: PersonForm, id?: number) =>
  id
    ? request.put<number>(`${base}/people/${id}`, form)
    : request.post<number>(`${base}/people`, form)
export const saveDevice = (form: DeviceForm, id?: number) =>
  id
    ? request.put<number>(`${base}/devices/${id}`, form)
    : request.post<number>(`${base}/devices`, form)
export const getDeviceTemplate = () => request.get<string>(`${base}/devices/template`)
export const getDeviceExport = (query: Pick<Query, 'keyword' | 'type'>) =>
  request.get<string>(withQuery('devices/export', query))
export function importDevices(file: File) {
  const data = new FormData()
  data.append('file', file)
  return request.upload<number>(`${base}/devices/import`, data)
}
