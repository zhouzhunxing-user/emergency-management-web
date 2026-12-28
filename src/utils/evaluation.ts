export const EVAL_TYPE_LABELS: Record<string, string> = {
  SYSTEM: '应急体系评估',
  CAPABILITY: '应急能力评估',
  PLAN: '预案评估',
  EFFECT: '处置效果评估',
  LOSS: '灾害损失评估',
}

export const EVAL_STATUS_LABELS: Record<string, string> = {
  DRAFT: '草稿',
  CONFIRMED: '已确认',
  REPORTED: '已出报告',
  ARCHIVED: '已归档',
  CANCELLED: '已取消',
}

/** 评估状态筛选候选（统一 4 态，不含已下线的已取消状态） */
export const EVAL_STATUS_OPTIONS = [
  { label: '草稿', value: 'DRAFT' },
  { label: '已确认', value: 'CONFIRMED' },
  { label: '已出报告', value: 'REPORTED' },
  { label: '已归档', value: 'ARCHIVED' },
] as const

export const EVAL_DELETE_DRAFT_CONFIRM =
  '删除后将清除当前草稿及未确认数据，可随时重新发起评估，确定删除吗？'

export const EVAL_REVOKE_CONFIRM =
  '撤回后任务将退回「草稿」状态，可重新修改或删除草稿，确认撤回？'

/** 仅本机构非只读且处于草稿态，具备评分/编辑或确认权限任一即可删除草稿 */
export function canDeleteEvalDraft(
  status: string | undefined,
  readOnly: boolean,
  hasWriteOrConfirm: boolean,
) {
  return !readOnly && hasWriteOrConfirm && status === 'DRAFT'
}

/** 已确认 / 已出报告且具备确认权限时可撤回确认 */
export function canRevokeEvalTask(status: string | undefined, canConfirm: boolean) {
  return canConfirm && (status === 'CONFIRMED' || status === 'REPORTED')
}

/** 草稿且具备确认权限时可确认结果 */
export function canConfirmEvalTask(status: string | undefined, canConfirm: boolean) {
  return canConfirm && status === 'DRAFT'
}

export const REPLAY_STATUS_LABELS: Record<string, string> = {
  NOT_REQUIRED: '无需再现',
  NONE: '未再现',
  REPLAYED: '已再现',
}

export const VERIFY_STATUS_LABELS: Record<string, string> = {
  NONE: '未建账',
  PENDING: '待核定',
  CONFIRMED: '已核定',
}

export const COST_CATEGORY_LABELS: Record<string, string> = {
  MATERIAL: '物资',
  EQUIPMENT: '装备',
  LABOR: '人员',
  VEHICLE: '车辆',
  OTHER: '其他',
}

export const LOSS_CATEGORY_LABELS: Record<string, string> = {
  CASUALTY: '人员伤亡',
  ROAD_PROPERTY: '路产损失',
  VEHICLE: '车辆损失',
  TOLL: '通行费损失',
  ENVIRONMENT: '环境影响',
  SOCIAL: '社会影响',
}

export const DEGREE_LABELS: Record<string, string> = {
  LIGHT: '轻微',
  GENERAL: '一般',
  LARGER: '较大',
  MAJOR: '重大',
}

export const REWARD_STATUS_LABELS: Record<string, string> = {
  PENDING: '待确认',
  CONFIRMED: '已确认',
  ADJUSTED: '已调整',
  REVOKED: '已撤销',
}

export const REWARD_KIND_LABELS: Record<string, string> = {
  REWARD: '奖励建议',
  DUTY: '责任认定建议',
}

export const REWARD_TARGET_LABELS: Record<string, string> = {
  UNIT: '单位',
  PERSON: '个人',
}

export const STRATEGY_STATUS_LABELS: Record<string, string> = {
  DRAFT: '草稿',
  ACTIVE: '已启用',
  DISABLED: '已停用',
}

/** 施工图规定 12 类交通场景，策略效果评估与场景配置统一口径 */
export const SCENARIO_OPTIONS = [
  '交通事故',
  '车辆故障',
  '恶劣天气',
  '车流量大',
  '障碍物',
  '公路养护',
  '改扩建施工',
  '重大活动',
  '保障任务',
  '临时养护施工',
  '临时保障任务',
  '其他临时原因',
]

export const SCORE_TYPE_LABELS: Record<string, string> = {
  MANUAL: '人工打分',
  GRADE: '按档位判定',
  CHECKLIST: '对照检查',
  FORMULA: '自动取数',
}

/**
 * 统一评估期间写法：纯 4 位年份补「年度」，其余（半年/季度）原样返回。
 * 与后端 normalizePeriod 口径一致，避免前端传 "2026" 而库里是 "2026年度" 导致筛不到。
 */
export function periodText(value?: string | null) {
  if (!value) return undefined
  const text = String(value).trim()
  if (!text) return undefined
  return /^\d{4}$/.test(text) ? `${text}年度` : text
}

export function scoreText(value?: number | null) {
  return value === null || value === undefined ? '—' : Number(value).toFixed(1)
}

export function amountText(value?: number | null, digits = 2) {
  return value === null || value === undefined ? '—' : Number(value).toFixed(digits)
}

export function parseGradeOptions(text?: string | null): Array<{ name: string; score?: number }> {
  if (!text) return []
  try {
    const rows = JSON.parse(text)
    return Array.isArray(rows) ? rows : []
  } catch {
    return []
  }
}

export function statusTone(status: string) {
  if (['CONFIRMED', 'ARCHIVED', 'ACTIVE'].includes(status)) return 'success'
  if (['REPORTED', 'ADJUSTED'].includes(status)) return 'primary'
  if (status === 'PENDING') return 'warning'
  // 草稿 / 未开始 / 停用 / 已取消 / 已撤回属于中性状态，统一用灰色
  if (['DRAFT', 'NONE', 'DISABLED', 'CANCELLED', 'REVOKED'].includes(status)) return 'info'
  return 'info'
}
