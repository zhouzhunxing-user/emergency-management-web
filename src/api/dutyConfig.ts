import request from '@/utils/request'
import type {
  DutyAttendanceRule,
  DutyAttendanceRuleSaveData,
  DutyShift,
  DutyShiftSaveData,
  DutySpecialDate,
  DutySpecialDateSaveData,
} from '@/types/dutyConfig'

export function getDutyShifts() {
  return request.get<DutyShift[]>('/emgDutyConfig/shifts')
}

export function addDutyShift(data: DutyShiftSaveData) {
  return request.post<void>('/emgDutyConfig/shifts', data)
}

export function editDutyShift(data: DutyShiftSaveData) {
  return request.put<void>('/emgDutyConfig/shifts', data)
}

export function deleteDutyShift(id: number) {
  return request.delete<void>(`/emgDutyConfig/shifts/${id}`)
}

export function exportDutyShifts() {
  return request.download('/emgDutyConfig/shifts/export')
}

export function downloadDutyShiftTemplate() {
  return request.download('/emgDutyConfig/shifts/template')
}

export function importDutyShifts(file: File) {
  const form = new FormData()
  form.append('file', file)
  return request.upload<number>('/emgDutyConfig/shifts/import', form)
}

export function getDutyAttendanceRule() {
  return request.get<DutyAttendanceRule>('/emgDutyConfig/attendance-rule')
}

export function saveDutyAttendanceRule(data: DutyAttendanceRuleSaveData) {
  return request.put<void>('/emgDutyConfig/attendance-rule', data)
}

export function getDutySpecialDates() {
  return request.get<DutySpecialDate[]>('/emgDutyConfig/special-dates')
}

export function addDutySpecialDate(data: DutySpecialDateSaveData) {
  return request.post<void>('/emgDutyConfig/special-dates', data)
}

export function editDutySpecialDate(data: DutySpecialDateSaveData) {
  return request.put<void>('/emgDutyConfig/special-dates', data)
}

export function deleteDutySpecialDate(id: number) {
  return request.delete<void>(`/emgDutyConfig/special-dates/${id}`)
}
