/** 评估期间选项：value 与后端期间口径一致（年度/半年/季度） */
export interface EvalPeriodOption {
  label: string
  value: string
}

/**
 * 构建统一的评估期间候选：年度、上半年、下半年与一至四季度。
 * 年度覆盖当年与下一年，便于提前编制；半年与季度仅覆盖当年。
 *
 * @param year 基准年份，默认当前年份
 * @returns 评估期间选项
 */
export function buildEvalPeriodOptions(year?: number): EvalPeriodOption[] {
  const base = year ?? new Date().getFullYear()
  const quarters = ['第一季度', '第二季度', '第三季度', '第四季度']
  return [
    { label: `${base - 1}年度`, value: `${base - 1}年度` },
    { label: `${base}年度`, value: `${base}年度` },
    { label: `${base + 1}年度`, value: `${base + 1}年度` },
    { label: `${base}年上半年`, value: `${base}年上半年` },
    { label: `${base}年下半年`, value: `${base}年下半年` },
    ...quarters.map((quarter) => ({
      label: `${base}年${quarter}`,
      value: `${base}年${quarter}`,
    })),
  ]
}
