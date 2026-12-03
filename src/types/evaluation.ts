export type EvalType = 'SYSTEM' | 'CAPABILITY' | 'PLAN' | 'EFFECT' | 'LOSS'

export type EvalScoreType = 'MANUAL' | 'GRADE' | 'CHECKLIST' | 'FORMULA'

export interface EvalGradeOption {
  name: string
  score?: number
  min?: number
}

export interface EvalIndicator {
  indicatorId?: number
  systemId?: number
  parentId?: number
  level: 1 | 2
  indicatorName: string
  weight: number
  scoreType: EvalScoreType
  calcCode?: string | null
  gradeOptions?: string | null
  standardDesc?: string | null
  evidenceRequired?: number
  sortOrder?: number
  children?: EvalIndicator[]
  localId?: string
}

export interface EvalIndicatorSystem {
  systemId?: number
  evalType: EvalType
  orgId?: number
  systemName: string
  versionNo?: number
  cycleType?: string | null
  gradeConfig?: string | null
  status?: string
  description?: string | null
  dimensions?: EvalIndicator[]
  createTime?: string
  updateTime?: string
}

export interface EvalSetting {
  settingId?: number
  orgId?: number
  cycleType: 'YEAR' | 'HALF_YEAR' | 'QUARTER'
  effectRequiredLevels: string
  lossRequiredLevels: string
  evalDeadlineDays: number
  arriveTargetMinutes?: string | null
  staffStandardCount: number
  laborPrice: number
  vehiclePrice: number
  equipmentPrice: number
  planLowScoreLine: number
}

export interface EvalTask {
  taskId?: number
  taskNo?: string
  evalType: EvalType
  orgId?: number
  objectType?: string
  objectId?: number
  objectName?: string
  period?: string | null
  eventId?: number | null
  planId?: number | null
  title: string
  status: string
  replayStatus?: string
  indicatorSystemId?: number | null
  totalScore?: number | null
  grade?: string | null
  harmLevel?: string | null
  conclusion?: string | null
  problems?: string | null
  suggestions?: string | null
  deadline?: string | null
  costStatus?: string | null
  lossStatus?: string | null
  evaluatorName?: string | null
  evaluatedAt?: string | null
  confirmedAt?: string | null
  cancelReason?: string | null
  reportId?: number | null
  orgName?: string | null
  overdue?: boolean | null
  createTime?: string
}

export type EvalReplayStage = 'REPORT' | 'TRANSFER' | 'DISPOSE' | 'COMMAND' | 'OTHER'

export type EvalReplayMediaType = 'TEXT' | 'AUDIO' | 'VIDEO' | 'IMAGE' | 'CHART'

export interface EvalReplayNode {
  nodeId?: number
  replayId?: number
  stage: EvalReplayStage
  nodeTime: string
  title: string
  detail?: string | null
  actor?: string | null
  durationMinutes?: number | null
  mediaType?: EvalReplayMediaType | null
  attachmentIds?: string | null
  isKey: number
  sourceType: 'AUTO' | 'MANUAL'
  sourceLogId?: number | null
  sortOrder?: number
}

export interface EvalReplayNodeRequest {
  taskId?: number
  stage?: EvalReplayStage
  nodeTime?: string
  title?: string
  detail?: string | null
  actor?: string | null
  mediaType?: EvalReplayMediaType
  attachmentIds?: string | null
  isKey?: number
}

export interface EvalReplay {
  replayId?: number
  eventId?: number
  taskId?: number
  orgId?: number
  status: 'EXTRACTED' | 'CONFIRMED'
  extractedAt?: string | null
  extractedBy?: number | null
  confirmedAt?: string | null
  reportId?: number | null
}

export interface EvalReplayEvent {
  eventId?: number
  eventNo?: string
  title?: string
  level?: string
  category?: string
  occurredAt?: string | null
  closedAt?: string | null
  status?: string
}

export interface EvalReplayDetail {
  task: EvalTask
  event: EvalReplayEvent | null
  replay: EvalReplay | null
  nodes: EvalReplayNode[]
  editable: boolean
}
