import request from '@/utils/request'
import type { CommonAttachment } from '@/types/resource'

/**
 * 通用附件 API（评估证据、过程再现、报告原件、处置结果、知识文献共用）。
 * <p>
 * 统一入口，业务页面不要再各自拼 `/emgAttachment` 路径。
 */

export function listCommonAttachments(bizType: string, bizId: number) {
  return request.get<CommonAttachment[]>(
    `/emgAttachment?bizType=${encodeURIComponent(bizType)}&bizId=${bizId}`,
  )
}

export function uploadCommonAttachment(
  bizType: string,
  bizId: number,
  file: File,
  category?: string,
) {
  const form = new FormData()
  form.append('file', file)
  if (category) form.append('category', category)
  return request.upload<number>(
    `/emgAttachment?bizType=${encodeURIComponent(bizType)}&bizId=${bizId}`,
    form,
  )
}

export function downloadCommonAttachment(id: number) {
  return request.download(`/emgAttachment/${id}/download`)
}

export function deleteCommonAttachment(id: number) {
  return request.delete<void>(`/emgAttachment/${id}`)
}

/**
 * 资源业务单据附件（物资图片、出入库单、盘点单、调拨单）。
 */
export function listResourceAttachments(bizType: string, bizId: number) {
  return request.get<CommonAttachment[]>(
    `/emgResourceAttachment?bizType=${encodeURIComponent(bizType)}&bizId=${bizId}`,
  )
}

export function uploadResourceAttachment(bizType: string, bizId: number, file: File) {
  const form = new FormData()
  form.append('file', file)
  return request.upload<number>(
    `/emgResourceAttachment?bizType=${encodeURIComponent(bizType)}&bizId=${bizId}`,
    form,
  )
}

export function downloadResourceAttachment(id: number) {
  return request.download(`/emgResourceAttachment/${id}/download`)
}

export function deleteResourceAttachment(id: number) {
  return request.delete<void>(`/emgResourceAttachment/${id}`)
}

/**
 * 预案业务单据附件（预案正文、演练、案例、参考文件）。
 */
export function listPlanAttachments(bizType: string, bizId: number) {
  return request.get<CommonAttachment[]>(
    `/emgPlanAttachment?bizType=${encodeURIComponent(bizType)}&bizId=${bizId}`,
  )
}

export function uploadPlanAttachment(bizType: string, bizId: number, file: File) {
  const form = new FormData()
  form.append('file', file)
  return request.upload<number>(
    `/emgPlanAttachment?bizType=${encodeURIComponent(bizType)}&bizId=${bizId}`,
    form,
  )
}

export function downloadPlanAttachment(id: number) {
  return request.download(`/emgPlanAttachment/${id}/download`)
}

export function deletePlanAttachment(id: number) {
  return request.delete<void>(`/emgPlanAttachment/${id}`)
}
