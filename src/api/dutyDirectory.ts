import request from '@/utils/request'

export interface EmployeeContact {
  userId: number
  orgId: number
  orgName: string
  department: string | null
  displayName: string
  phone: string | null
  employeeNo: string | null
}
export interface ContactInput {
  displayName: string
  phone: string
  category: string
  remark: string
  birthday?: string | null
}
export interface PersonalContact extends ContactInput {
  contactId: number
  dataSource: string
  version: number
}
export interface UpcomingBirthday {
  contactId: number
  displayName: string
  birthday: string
  days: number
}
interface DirectoryPage<T> {
  records: T[]
  total: number
}
interface DirectoryFilter {
  keyword?: string
  department?: string
  category?: string
  page?: number
  size?: number
}
const root = '/emgDutyDirectory'
function query(filter: DirectoryFilter) {
  const params = new URLSearchParams()
  Object.entries(filter).forEach(([key, value]) => {
    if (value !== undefined && value !== '') params.set(key, String(value))
  })
  return params.toString()
}
export const directory = {
  employees: (filter: DirectoryFilter) =>
    request.get<DirectoryPage<EmployeeContact>>(`${root}/employees?${query(filter)}`),
  personal: (filter: DirectoryFilter) =>
    request.get<DirectoryPage<PersonalContact>>(`${root}/contacts?${query(filter)}`),
  categories: () => request.get<string[]>(`${root}/categories`),
  birthdays: (days = 30) =>
    request.get<UpcomingBirthday[]>(`${root}/contacts/birthdays?days=${days}`),
  create: (form: ContactInput) => request.post<PersonalContact>(`${root}/contacts`, form),
  update: (row: PersonalContact, form: ContactInput) =>
    request.put<PersonalContact>(`${root}/contacts/${row.contactId}?version=${row.version}`, form),
  remove: (row: PersonalContact) =>
    request.delete<void>(`${root}/contacts/${row.contactId}?version=${row.version}`),
  import: (contacts: ContactInput[]) =>
    request.post<number>(`${root}/contacts/import`, { contacts }),
  export: (filter: DirectoryFilter) => request.download(`${root}/contacts/export?${query(filter)}`),
}
