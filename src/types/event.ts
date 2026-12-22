/** 事件处置结果 */
export interface EventOutcome {
  outcomeId?: number
  eventId: number
  reportedAt?: string
  arrivedAt?: string
  recoveredAt?: string
  closedAt?: string
  targetArriveMinutes?: number
  deathCount?: number
  injuryCount?: number
  vehicleCount?: number
  directLoss?: number
  indirectLoss?: number
  tollLoss?: number
  affectedLanes?: string
  congestionKm?: number
  causeJudged?: string
  causeInvestigated?: string
  trendForecast?: string
  trendActual?: string
  secondaryForecast?: string
  secondaryActual?: string
  monitoredBefore?: number
  monitoredDuring?: string
  satisfaction?: number
  disposalSummary?: string
  dataSource?: string
  confirmed?: number
  confirmedAt?: string
  remark?: string
}

/** 值班记录关联事件入参 */
export interface DutyRecordLinkEventPayload {
  eventId?: number
  title?: string
  category?: string
  level?: string
  impactDegree?: string
  road?: string
  direction?: string
  region?: string
  /** 关联标准区域ID */
  regionId?: number
  /** 事发经度 */
  longitude?: number
  /** 事发纬度 */
  latitude?: number
  occurredAt?: string
  location?: string
  description?: string
}
