/** 评估期间选项：value 与后端期间口径一致（统一按半年） */
export interface EvalPeriodOption {
  label: string
  value: string
}

/**
 * 当前所在半年期（1-6月为上半年，7-12月为下半年）。
 */
export function defaultEvalPeriod(now: Date = new Date()): string {
  const year = now.getFullYear()
  const half = now.getMonth() + 1 <= 6 ? '上半年' : '下半年'
  return `${year}年${half}`
}

/**
 * 构建统一的半年评估期间候选：仅包含当前及过往半年，不生成未来期间。
 *
 * @param year 基准年份，默认当前年份
 * @returns 评估期间选项（按时间倒序）
 */
export function buildEvalPeriodOptions(year?: number): EvalPeriodOption[] {
  const now = new Date()
  const base = year ?? now.getFullYear()
  const currentHalf = year ? 2 : now.getMonth() + 1 <= 6 ? 1 : 2
  const periods: string[] = []
  if (currentHalf === 2) {
    periods.push(`${base}年下半年`)
  }
  periods.push(`${base}年上半年`)
  periods.push(`${base - 1}年下半年`)
  periods.push(`${base - 1}年上半年`)
  periods.push(`${base - 2}年下半年`)
  periods.push(`${base - 2}年上半年`)
  return periods.map((label) => ({ label, value: label }))
}
