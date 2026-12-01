import request from '@/utils/request'
export interface DutyDocument {
  documentId:number; documentNo:string; documentType:'INCOMING'|'OUTGOING'; category:string; title:string; content?:string
  confidentiality:'PUBLIC'|'INTERNAL'|'CONFIDENTIAL'; status:string; version:number; createBy:number; createTime:string
  recipientCount?:number; receivedCount?:number; recipients?:{userId:number;userName:string;receivedAt:string|null;receiptRemark:string|null}[]
  timeline?:{action:string;actorName:string;remark:string|null;fromStatus:string|null;toStatus:string;createTime:string}[]
}
export const listDocuments=(keyword='',type='',status='',ack=false)=>request.get<DutyDocument[]>(`/emgDutyDocument/list?${new URLSearchParams({keyword,type,status,ack:String(ack)})}`)
export const getDocument=(id:number)=>request.get<DutyDocument>(`/emgDutyDocument/${id}`)
export const getDocumentCandidates=()=>request.get<{userId:number;nickName:string}[]>('/emgDutyDocument/candidates')
export const createDocument=(data:Omit<DutyDocument,'documentId'|'status'|'version'|'createBy'|'createTime'>)=>request.post<DutyDocument>('/emgDutyDocument',data)
export const submitDocument=(id:number,version:number)=>request.post<DutyDocument>(`/emgDutyDocument/${id}/submit`,{version})
export const approveDocument=(id:number,version:number,approved:boolean,opinion:string)=>request.post<DutyDocument>(`/emgDutyDocument/${id}/approval`,{version,approved,opinion})
export const distributeDocument=(id:number,version:number,userIds:number[])=>request.post<DutyDocument>(`/emgDutyDocument/${id}/distribution`,{version,userIds})
export const acknowledgeDocument=(id:number,remark:string)=>request.post<DutyDocument>(`/emgDutyDocument/${id}/acknowledge`,{remark})
export const archiveDocument=(id:number,version:number)=>request.post<DutyDocument>(`/emgDutyDocument/${id}/archive`,{version})
