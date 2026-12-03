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
