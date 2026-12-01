export interface NoticeRule {
  ruleId: number
  sceneCode: string
  sceneName: string
  module: string
  level: 'INFO' | 'WARN' | 'DANGER'
  enabled: boolean
  receiverRoles: string[]
  receiverUserIds: number[]
  channels: string[]
  escalateMinutes: number
  escalateRoles: string[]
  description: string | null
  customized: boolean
}

export interface NoticeRuleSaveData {
  sceneCode: string
  level: string
  enabled: boolean
  receiverRoles: string[]
  receiverUserIds: number[]
  channels: string[]
  escalateMinutes: number
  escalateRoles: string[]
}

export interface DutyNoticeItem {
  noticeId: number
  sceneCode: string
  level: 'INFO' | 'WARN' | 'DANGER'
  title: string
  content: string
  bizType: string | null
  bizId: number | null
  bizPath: string | null
  read: boolean
  createTime: string
}
