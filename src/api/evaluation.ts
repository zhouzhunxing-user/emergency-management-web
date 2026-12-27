import request from '@/utils/request'
import type {
  EvalCostItem,
  EvalEffectSummary,
  EvalImprovement,
  EvalIndicatorSystem,
  EvalLossDetail,
  EvalLossItem,
  EvalLossLog,
  EvalLossStandard,
  EvalObject,
  EvalOutcome,
  EvalOverview,
  EvalPage,
  EvalReplayDetail,
  EvalReplayNode,
  EvalReplayNodeRequest,
  EvalReport,
  EvalReward,
  EvalRewardDraft,
  EvalRewardLog,
  EvalScoreRequest,
  EvalSetting,
  EvalStrategy,
  EvalStrategyDiff,
  EvalStrategyRequest,
  EvalTask,
  EvalTaskDetail,
  EvalTaskPageRequest,
} from '@/types/evaluation'

// ------------------------------------------------------------------ 指标体系

export function listEvalSystems(params: {
  evalType?: string
  status?: string
  keyword?: string
} = {}) {
  const query = new URLSearchParams()
  if (params.evalType) query.set('evalType', params.evalType)
  if (params.status) query.set('status', params.status)
  if (params.keyword) query.set('keyword', params.keyword)
  const text = query.toString()
  return request.get<EvalIndicatorSystem[]>(`/emgEvalIndicator/systems${text ? `?${text}` : ''}`)
}

export function getEvalSystem(id: number) {
  return request.get<EvalIndicatorSystem>(`/emgEvalIndicator/systems/${id}`)
}

export function addEvalSystem(data: EvalIndicatorSystem) {
  return request.post<number>('/emgEvalIndicator/systems', data)
}

export function editEvalSystem(id: number, data: EvalIndicatorSystem) {
  return request.put<number>(`/emgEvalIndicator/systems/${id}`, data)
}

export function publishEvalSystem(id: number) {
  return request.post<void>(`/emgEvalIndicator/systems/${id}/publish`)
}

export function disableEvalSystem(id: number) {
  return request.post<void>(`/emgEvalIndicator/systems/${id}/disable`)
}

export function copyEvalSystem(id: number) {
  return request.post<number>(`/emgEvalIndicator/systems/${id}/copy`)
}

export function deleteEvalSystem(id: number) {
  return request.delete<void>(`/emgEvalIndicator/systems/${id}`)
}

// ------------------------------------------------------------------ 评估设置

export function getEvalSetting() {
  return request.get<EvalSetting>('/emgEvalSetting')
}

export function saveEvalSetting(data: EvalSetting) {
  return request.put<number>('/emgEvalSetting', data)
}

// ------------------------------------------------------------------ 过程再现

export function getEvalReplay(taskId: number) {
  return request.get<EvalReplayDetail>(`/emgEvalReplay/${taskId}`)
}

export function extractEvalReplay(taskId: number) {
  return request.post<EvalReplayNode[]>(`/emgEvalReplay/${taskId}/extract`)
}

export function confirmEvalReplayExtract(taskId: number) {
  return request.post<EvalReplayDetail>(`/emgEvalReplay/${taskId}/extract/confirm`)
}

export function addEvalReplayNode(data: EvalReplayNodeRequest) {
  return request.post<number>('/emgEvalReplay/nodes', data)
}

export function editEvalReplayNode(nodeId: number, data: EvalReplayNodeRequest) {
  return request.put<void>(`/emgEvalReplay/nodes/${nodeId}`, data)
}

export function deleteEvalReplayNode(nodeId: number) {
  return request.delete<void>(`/emgEvalReplay/nodes/${nodeId}`)
}

export function confirmEvalReplay(taskId: number) {
  return request.post<EvalReplayDetail>(`/emgEvalReplay/${taskId}/confirm`)
}

export function reopenEvalReplay(taskId: number) {
  return request.post<EvalReplayDetail>(`/emgEvalReplay/${taskId}/reopen`)
}

// ------------------------------------------------------------------ 评估任务

export function pageEvalTasks(data: EvalTaskPageRequest) {
  return request.post<EvalPage<EvalTask>>('/emgEvalTask/page', data)
}

export function getEvalOverview(period?: string) {
  return request.get<EvalOverview>(
    `/emgEvalTask/overview${period ? `?period=${encodeURIComponent(period)}` : ''}`,
  )
}

/**
 * 评估对象候选。
 *
 * @param evalType 评估类型
 * @param keyword 关键词
 * @param excludeEvaluated 是否在服务端排除本机构已评估事件（仅事件类评估有效）
 */
export function getEvalObjects(evalType: string, keyword?: string, excludeEvaluated?: boolean) {
  const query = new URLSearchParams({ evalType })
  if (keyword) query.set('keyword', keyword)
  if (excludeEvaluated) query.set('excludeEvaluated', 'true')
  return request.get<EvalObject[]>(`/emgEvalTask/objects?${query.toString()}`)
}

export function addEvalTask(data: { evalType: string; objectId?: number; period?: string }) {
  return request.post<number>('/emgEvalTask', data)
}

export function getEvalTaskDetail(id: number) {
  return request.get<EvalTaskDetail>(`/emgEvalTask/${id}`)
}

export function calculateEvalTask(id: number) {
  return request.post<EvalTaskDetail>(`/emgEvalTask/${id}/calculate`)
}

export function saveEvalScores(id: number, data: EvalScoreRequest) {
  return request.put<EvalTaskDetail>(`/emgEvalTask/${id}/scores`, data)
}

export function confirmEvalTask(id: number) {
  return request.post<void>(`/emgEvalTask/${id}/confirm`)
}

export function revokeEvalTask(id: number) {
  return request.post<void>(`/emgEvalTask/${id}/revoke`)
}

export function cancelEvalTask(id: number, reason: string) {
  return request.post<void>(`/emgEvalTask/${id}/cancel`, { reason })
}

export function deleteEvalTask(id: number) {
  return request.delete<void>(`/emgEvalTask/${id}`)
}

export function downloadEvalTask(id: number) {
  return request.download(`/emgEvalTask/${id}/export`)
}

export function getPreviousEvalTask(id: number) {
  return request.get<{ task?: EvalTask; scores?: unknown[] }>(`/emgEvalTask/${id}/previous`)
}

export function getEvalPlanScore(planId: number) {
  return request.get<number | null>(`/emgEvalTask/plan-score?planId=${planId}`)
}

export function listEvalPlanEvents(planId: number) {
  return request.get<
    Array<{
      eventId: number
      title: string
      level: string | null
      occurredAt: string | null
      closedAt: string | null
      status: string
    }>
  >(`/emgEvalTask/plan-events?planId=${planId}`)
}

export function transferEvalImprovements(
  taskId: number,
  data: { suggestions: string[]; ownerId: number; dueAt: string },
) {
  return request.post<EvalImprovement[]>(`/emgEvalTask/${taskId}/improvements`, data)
}

export function listEvalImprovements(taskId: number) {
  return request.get<EvalImprovement[]>(`/emgEvalTask/${taskId}/improvements`)
}

export function generateEvalReport(taskId: number) {
  return request.post<number>(`/emgEvalTask/${taskId}/report`)
}

export function generateReplayReport(taskId: number) {
  return request.post<number>(`/emgEvalReplay/${taskId}/report`)
}

export function getEvalReport(reportId: number) {
  return request.get<EvalReport>(`/emgReport/${reportId}`)
}

/** 草稿报告按最新评估结果重同步（不锁死评估任务）。 */
export function resyncEvalReport(reportId: number) {
  return request.post<void>(`/emgReport/${reportId}/resync`)
}

/** 删除草稿报告，并解除评估任务/过程再现绑定。 */
export function deleteEvalReportDraft(reportId: number) {
  return request.delete<void>(`/emgReport/${reportId}`)
}

// ------------------------------------------------------------------ 灾害损失

export function getEvalLossDetail(taskId: number) {
  return request.get<EvalLossDetail>(`/emgEvalLoss/${taskId}`)
}

/** 同事件处置效果摘要：总分/等级/薄弱维度，供奖励与责任页展示与辅助建议 */
export function getEvalEffectSummary(taskId: number) {
  return request.get<EvalEffectSummary>(`/emgEvalLoss/${taskId}/effect-summary`)
}

/** 依据处置效果评估生成奖惩建议草案（不落库，需人工确认后保存） */
export function suggestEvalRewards(taskId: number) {
  return request.post<EvalRewardDraft[]>(`/emgEvalLoss/${taskId}/rewards/suggest`, {})
}

export function prefillEvalCost(taskId: number) {
  return request.post<EvalCostItem[]>(`/emgEvalLoss/${taskId}/cost/prefill`)
}

export function saveEvalCost(
  taskId: number,
  data: { items: EvalCostItem[]; reason?: string | null },
) {
  return request.put<EvalCostItem[]>(`/emgEvalLoss/${taskId}/cost`, data)
}

export function confirmEvalCost(taskId: number) {
  return request.post<void>(`/emgEvalLoss/${taskId}/cost/confirm`)
}

export function revokeEvalCost(taskId: number, note: string) {
  return request.post<void>(`/emgEvalLoss/${taskId}/cost/revoke`, { note })
}

export function saveEvalLoss(
  taskId: number,
  data: { items: EvalLossItem[]; reason?: string | null },
) {
  return request.put<EvalLossItem[]>(`/emgEvalLoss/${taskId}/loss`, data)
}

export function confirmEvalLoss(taskId: number) {
  return request.post<void>(`/emgEvalLoss/${taskId}/loss/confirm`)
}

export function revokeEvalLoss(taskId: number, note: string) {
  return request.post<void>(`/emgEvalLoss/${taskId}/loss/revoke`, { note })
}

export function listEvalLossStandards(category?: string) {
  return request.get<EvalLossStandard[]>(
    `/emgEvalLoss/standards${category ? `?category=${encodeURIComponent(category)}` : ''}`,
  )
}

export function saveEvalLossStandard(data: EvalLossStandard) {
  return request.put<number>('/emgEvalLoss/standards', data)
}

export function addEvalReward(
  taskId: number,
  data: Partial<EvalReward> & { kind: string; targetType: string; targetName: string; deed: string },
) {
  return request.post<number>(`/emgEvalLoss/${taskId}/rewards`, data)
}

export function editEvalReward(id: number, data: Partial<EvalReward>) {
  return request.put<void>(`/emgEvalLoss/rewards/${id}`, data)
}

export function deleteEvalReward(id: number) {
  return request.delete<void>(`/emgEvalLoss/rewards/${id}`)
}

export function confirmEvalReward(id: number) {
  return request.post<void>(`/emgEvalLoss/rewards/${id}/confirm`)
}

export function adjustEvalReward(
  id: number,
  data: { measure: string; basis: string; note?: string | null },
) {
  return request.post<void>(`/emgEvalLoss/rewards/${id}/adjust`, data)
}

export function revokeEvalReward(id: number, note: string) {
  return request.post<void>(`/emgEvalLoss/rewards/${id}/revoke`, { note })
}

/** 成本/损失核定操作日志：SAVE/CONFIRM/REVOKE 全留痕。 */
export function getEvalLossLogs(taskId: number, bizType?: 'COST' | 'LOSS') {
  const query = bizType ? `?bizType=${bizType}` : ''
  return request.get<EvalLossLog[]>(`/emgEvalLoss/${taskId}/logs${query}`)
}

export function listEvalRewardLogs(id: number) {
  return request.get<EvalRewardLog[]>(`/emgEvalLoss/rewards/${id}/logs`)
}

export function listEvalOutcome(eventId: number) {
  return request.get<EvalOutcome | null>(`/emgEventOutcome/by-event/${eventId}`)
}

// ------------------------------------------------------------------ 评估策略

export function listEvalStrategies(params: {
  status?: string
  keyword?: string
  scenarioCategory?: string
} = {}) {
  const query = new URLSearchParams()
  if (params.status) query.set('status', params.status)
  if (params.keyword) query.set('keyword', params.keyword)
  if (params.scenarioCategory) query.set('scenarioCategory', params.scenarioCategory)
  const text = query.toString()
  return request.get<EvalStrategy[]>(`/emgEvalStrategy/list${text ? `?${text}` : ''}`)
}

export function listEvalRewardArchive(params: {
  kind?: string
  targetType?: string
  status?: string
  keyword?: string
} = {}) {
  const query = new URLSearchParams()
  if (params.kind) query.set('kind', params.kind)
  if (params.targetType) query.set('targetType', params.targetType)
  if (params.status) query.set('status', params.status)
  if (params.keyword) query.set('keyword', params.keyword)
  const text = query.toString()
  return request.get<Array<Record<string, unknown>>>(
    `/emgEvalLoss/rewards/archive${text ? `?${text}` : ''}`,
  )
}

export function exportEvalRewardArchive(params: {
  kind?: string
  targetType?: string
  status?: string
  keyword?: string
} = {}) {
  const query = new URLSearchParams()
  if (params.kind) query.set('kind', params.kind)
  if (params.targetType) query.set('targetType', params.targetType)
  if (params.status) query.set('status', params.status)
  if (params.keyword) query.set('keyword', params.keyword)
  const text = query.toString()
  return request.download(`/emgEvalLoss/rewards/archive/export${text ? `?${text}` : ''}`)
}

export function getEvalStrategyDiff(id: number) {
  return request.get<EvalStrategyDiff>(`/emgEvalStrategy/${id}/diff`)
}

export function addEvalStrategy(data: EvalStrategyRequest) {
  return request.post<number>('/emgEvalStrategy', data)
}

export function editEvalStrategy(id: number, data: EvalStrategyRequest) {
  return request.put<void>(`/emgEvalStrategy/${id}`, data)
}

export function enableEvalStrategy(id: number) {
  return request.post<void>(`/emgEvalStrategy/${id}/enable`)
}

export function disableEvalStrategy(id: number) {
  return request.post<void>(`/emgEvalStrategy/${id}/disable`)
}

export function deleteEvalStrategy(id: number) {
  return request.delete<void>(`/emgEvalStrategy/${id}`)
}
