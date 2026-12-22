import request from '@/utils/request'

export interface DutyDocument {
  documentId: number
  documentNo: string
  documentType: 'INCOMING' | 'OUTGOING'
  category: string
  title: string
  counterpartyUnit?: string | null
  counterpartyOrgId?: number | null
  sourceDocumentId?: number | null
  sourceOrgId?: number | null
  docDate?: string | null
  content?: string
  confidentiality: 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL'
  retentionUntil?: string | null
  status: string
  version: number
  createBy: number
  createByName?: string | null
  createTime: string
  updateTime?: string | null
  approvedAt?: string | null
  archivedAt?: string | null
  recipientCount?: number
  receivedCount?: number
  orgDispatchCount?: number
  orgAckCount?: number
  orgDispatches?: {
    dispatchId: number
    toOrgId: number
    toOrgName: string
    targetDocumentId: number
    status: 'SENT' | 'ACKNOWLEDGED' | string
    ackByName?: string | null
    ackAt?: string | null
    ackRemark?: string | null
  }[]
  crossOrgReceipt?: {
    dispatchId: number
    fromOrgId: number
    fromOrgName?: string | null
    status: 'SENT' | 'ACKNOWLEDGED' | string
    ackByName?: string | null
    ackAt?: string | null
    ackRemark?: string | null
  } | null
  recipients?: {
    recipientId?: number
    userId: number
    userName: string
    receivedAt: string | null
    receiptRemark: string | null
  }[]
  attachments?: {
    attachmentId: number
    fileName: string
    fileSize: number
    contentType: string | null
    createTime: string
  }[]
  versions?: {
    versionId: number
    version: number
    status: string
    title: string
    changeName: string | null
    createTime: string
  }[]
  timeline?: {
    action: string
    actorName: string
    remark: string | null
    fromStatus: string | null
    toStatus: string
    createTime: string
  }[]
}

export interface DutyDocumentSavePayload {
  documentNo: string
  documentType: 'INCOMING' | 'OUTGOING'
  category: string
  title: string
  counterpartyUnit?: string | null
  counterpartyOrgId?: number | null
  docDate?: string | null
  content: string
  confidentiality: 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL'
  retentionUntil?: string | null
  submitImmediately?: boolean
}

export interface DutyDocumentPage {
  records: DutyDocument[]
  total: number
  page: number
  size: number
}

export const pageDocuments = (params: {
  keyword?: string
  type?: string
  status?: string
  ack?: boolean
  page: number
  size: number
}) => {
  const query: Record<string, string> = {
    page: String(params.page),
    size: String(params.size),
    ack: String(params.ack === true),
  }
  if (params.keyword) query.keyword = params.keyword
  if (params.type) query.type = params.type
  if (params.status) query.status = params.status
  return request.get<DutyDocumentPage>(`/emgDutyDocument/page?${new URLSearchParams(query)}`)
}

export const listDocuments = (keyword = '', type = '', status = '', ack = false) =>
  request.get<DutyDocument[]>(
    `/emgDutyDocument/list?${new URLSearchParams({ keyword, type, status, ack: String(ack) })}`,
  )

export const getDocument = (id: number) => request.get<DutyDocument>(`/emgDutyDocument/${id}`)

export const getDocumentCandidates = () =>
  request.get<{ userId: number; nickName: string }[]>('/emgDutyDocument/candidates')

/** 系统内启用机构候选（排除当前机构） */
export const getDocumentOrgOptions = () =>
  request.get<{ orgId: number; orgName: string }[]>('/emgDutyDocument/org-options')

export const createDocument = (data: DutyDocumentSavePayload) =>
  request.post<DutyDocument>('/emgDutyDocument', data)

export const updateDocument = (id: number, version: number, data: DutyDocumentSavePayload) =>
  request.put<DutyDocument>(`/emgDutyDocument/${id}?version=${version}`, data)

export const cancelDocument = (id: number, version: number) =>
  request.post<DutyDocument>(`/emgDutyDocument/${id}/cancel`, { version })

export const submitDocument = (id: number, version: number) =>
  request.post<DutyDocument>(`/emgDutyDocument/${id}/submit`, { version })

export const approveDocument = (id: number, version: number, approved: boolean, opinion: string) =>
  request.post<DutyDocument>(`/emgDutyDocument/${id}/approval`, { version, approved, opinion })

export const distributeDocument = (
  id: number,
  version: number,
  userIds: number[] = [],
  targetOrgIds: number[] = [],
) =>
  request.post<DutyDocument>(`/emgDutyDocument/${id}/distribution`, {
    version,
    userIds,
    targetOrgIds,
  })

export const acknowledgeDocument = (id: number, remark: string) =>
  request.post<DutyDocument>(`/emgDutyDocument/${id}/acknowledge`, { remark })

/** 接收机构确认跨机构来文签收 */
export const acknowledgeOrgDocument = (id: number, remark: string) =>
  request.post<DutyDocument>(`/emgDutyDocument/${id}/acknowledge-org`, { remark })

export const archiveDocument = (id: number, version: number) =>
  request.post<DutyDocument>(`/emgDutyDocument/${id}/archive`, { version })

export const uploadDocumentAttachment = (id: number, file: File) => {
  const form = new FormData()
  form.append('file', file)
  return request.upload<DutyDocument>(`/emgDutyDocument/${id}/attachment`, form)
}

export const downloadDocumentAttachment = (id: number) =>
  request.download(`/emgDutyDocument/attachment/${id}/download`)

export const deleteDocument = (id: number, version: number) =>
  request.delete<void>(`/emgDutyDocument/${id}?version=${version}`)
