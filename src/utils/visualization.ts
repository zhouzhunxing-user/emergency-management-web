import { THEME_COLORS } from '@/config/theme'
import { downloadBlob } from './download'
import type {
  EventStatQuery,
  Report,
  StatFilter,
  StatGroupBy,
  StatRange,
} from '@/types/visualization'

export const RANGE_OPTIONS: Array<{ label: string; value: StatRange }> = [
  { label: '近十二个月', value: 'LAST_12_MONTHS' },
  { label: '本年度', value: 'THIS_YEAR' },
  { label: '指定年度', value: 'YEAR' },
  { label: '本季度', value: 'THIS_QUARTER' },
  { label: '近六个月', value: 'LAST_6_MONTHS' },
  { label: '自定义区间', value: 'CUSTOM' },
  { label: '全部', value: 'ALL' },
]

export const GROUP_BY_OPTIONS: Array<{
  label: string
  value: StatGroupBy
  chart: 'pie' | 'line' | 'bar' | 'stack'
  granularity?: string
}> = [
  { label: '按事件类型', value: 'TYPE', chart: 'pie' },
  { label: '按时间：日', value: 'TIME', chart: 'line', granularity: 'DAY' },
  { label: '按时间：周', value: 'TIME', chart: 'line', granularity: 'WEEK' },
  { label: '按时间：月', value: 'TIME', chart: 'line', granularity: 'MONTH' },
  { label: '按时间：季', value: 'TIME', chart: 'line', granularity: 'QUARTER' },
  { label: '按时间：年', value: 'TIME', chart: 'line', granularity: 'YEAR' },
  { label: '按地域', value: 'REGION', chart: 'bar' },
  { label: '按事件等级', value: 'LEVEL', chart: 'bar' },
  { label: '按时段（0~23 时）', value: 'HOUR', chart: 'bar' },
  { label: '时间与类型', value: 'TIME_TYPE', chart: 'stack', granularity: 'MONTH' },
  { label: '地域与等级', value: 'REGION_LEVEL', chart: 'stack' },
  { label: '类型与损失', value: 'TYPE_LOSS', chart: 'stack' },
]

export const REPORT_TYPE_LABELS: Record<string, string> = {
  EVAL_SYSTEM: '应急体系评估报告',
  EVAL_CAPABILITY: '应急能力评估报告',
  EVAL_TEAM: '应急队伍评估报告',
  EVAL_RESOURCE: '应急资源评估报告',
  EVAL_EQUIPMENT: '应急装备评估报告',
  EVAL_TECH: '应急技术评估报告',
  EVAL_PLAN: '预案评估报告',
  EVAL_EFFECT: '处置效果评估报告',
  EVAL_LOSS: '灾害损失评估报告',
  EVAL_REPLAY: '事件流程再现报告',
  STAT_MONTH: '月度应急事件处置统计报表',
  STAT_YEAR: '年度应急事件统计报表',
  STAT_REGION: '路段事件处置效率分析报表',
  STAT_CUSTOM: '自定义统计报表',
  EXTERNAL: '外部报告',
}

export const REPORT_STATUS_LABELS: Record<string, string> = {
  DRAFT: '草稿',
  PENDING: '待审批',
  CONFIRMED: '已确认',
  ARCHIVED: '已归档',
}

export const REPORT_STATUS_TONES: Record<string, 'primary' | 'success' | 'info' | 'warning'> = {
  DRAFT: 'info',
  PENDING: 'warning',
  CONFIRMED: 'success',
  ARCHIVED: 'primary',
}

export const EVENT_STATUS_LABELS: Record<string, string> = {
  DRAFT: '草稿',
  PENDING: '待确认',
  GENERATED: '已生成方案',
  PUSHED: '已推送',
  HANDLING: '处置中',
  CLOSED: '已闭环',
}

export function pad(value: number): string {
  return String(value).padStart(2, '0')
}

export function formatDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function startOfDay(date: Date): string {
  return `${formatDate(date)} 00:00:00`
}

export function endOfDay(date: Date): string {
  return `${formatDate(date)} 23:59:59`
}

export function todayEnd(): string {
  return endOfDay(new Date())
}

export function defaultStatFilter(): StatFilter {
  return {
    range: 'LAST_12_MONTHS',
    year: new Date().getFullYear(),
    category: '',
    level: '',
    region: '',
  }
}

/**
 * 把时间范围选项换算为查询期间。
 */
export function resolvePeriod(filter: StatFilter): { from: string; to: string } {
  const now = new Date()
  const year = filter.year || now.getFullYear()
  switch (filter.range) {
    case 'LAST_6_MONTHS': {
      const start = new Date(now.getFullYear(), now.getMonth() - 5, 1)
      return { from: startOfDay(start), to: todayEnd() }
    }
    case 'THIS_YEAR':
      return { from: `${now.getFullYear()}-01-01 00:00:00`, to: todayEnd() }
    case 'YEAR':
      return {
        from: `${year}-01-01 00:00:00`,
        to: year === now.getFullYear() ? todayEnd() : `${year}-12-31 23:59:59`,
      }
    case 'THIS_QUARTER': {
      const quarterStart = new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1)
      return { from: startOfDay(quarterStart), to: todayEnd() }
    }
    case 'ALL':
      return { from: '2000-01-01 00:00:00', to: todayEnd() }
    case 'CUSTOM':
      if (filter.customRange && filter.customRange[0] && filter.customRange[1]) {
        return {
          from: `${filter.customRange[0]} 00:00:00`,
          to: `${filter.customRange[1]} 23:59:59`,
        }
      }
      return { from: `${now.getFullYear()}-01-01 00:00:00`, to: todayEnd() }
    default: {
      const start = new Date(now.getFullYear(), now.getMonth() - 11, 1)
      return { from: startOfDay(start), to: todayEnd() }
    }
  }
}

/**
 * 把筛选条件转换成统计查询。
 */
export function toStatQuery(filter: StatFilter, extra: Partial<EventStatQuery> = {}): EventStatQuery {
  const { from, to } = resolvePeriod(filter)
  return {
    from,
    to,
    category: filter.category || undefined,
    level: filter.level || undefined,
    region: filter.region || undefined,
    road: filter.road || undefined,
    includeHistory: true,
    ...extra,
  }
}

/**
 * 时间分组的下钻期间。
 */
export function periodRange(period: string, granularity: string): { from: string; to: string } | null {
  try {
    if (granularity === 'DAY') {
      return { from: `${period} 00:00:00`, to: `${period} 23:59:59` }
    }
    if (granularity === 'MONTH') {
      const [year, month] = period.split('-').map(Number)
      const end = new Date(year, month, 0)
      return { from: `${period}-01 00:00:00`, to: endOfDay(end) }
    }
    if (granularity === 'YEAR') {
      return { from: `${period}-01-01 00:00:00`, to: `${period}-12-31 23:59:59` }
    }
    if (granularity === 'QUARTER') {
      const [yearText, quarterText] = period.split('-Q')
      const year = Number(yearText)
      const quarter = Number(quarterText)
      const startMonth = (quarter - 1) * 3 + 1
      const end = new Date(year, startMonth + 2, 0)
      return {
        from: `${year}-${pad(startMonth)}-01 00:00:00`,
        to: endOfDay(end),
      }
    }
    if (granularity === 'WEEK') {
      const [yearText, weekText] = period.split('-W')
      const year = Number(yearText)
      const week = Number(weekText)
      const jan4 = new Date(year, 0, 4)
      const isoDay = jan4.getDay() || 7
      const monday = new Date(jan4.getTime() - (isoDay - 1) * 86400000 + (week - 1) * 7 * 86400000)
      const sunday = new Date(monday.getTime() + 6 * 86400000)
      return { from: startOfDay(monday), to: endOfDay(sunday) }
    }
  } catch {
    return null
  }
  return null
}

export function formatMinutes(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return `${Number(value).toFixed(1)} 分钟`
}

export function formatMoney(value: number | null | undefined, unit = '万元'): string {
  if (value === null || value === undefined) return '—'
  return `${Number(value).toFixed(2)} ${unit}`
}

export function formatRate(value: number | null | undefined): string {
  if (value === null || value === undefined) return '—'
  return `${Number(value).toFixed(1)}%`
}

export function changeText(row: { changeRate: number | null; newAdded: boolean | null }): string {
  if (row.newAdded) return '新增'
  if (row.changeRate === null || row.changeRate === undefined) return '—'
  const value = Number(row.changeRate)
  return `${value > 0 ? '+' : ''}${value.toFixed(1)}%`
}

export function changeTone(rate: number | null): 'success' | 'danger' | 'info' {
  if (rate === null || rate === undefined || rate === 0) return 'info'
  return rate > 0 ? 'danger' : 'success'
}

export function riskTone(level: string): 'danger' | 'warning' | 'success' {
  if (level === '高风险') return 'danger'
  if (level === '中风险') return 'warning'
  return 'success'
}

export function levelTone(level: string | null): 'danger' | 'warning' | 'primary' | 'info' {
  if (level === 'Ⅰ级') return 'danger'
  if (level === 'Ⅱ级') return 'warning'
  if (level === 'Ⅲ级') return 'primary'
  return 'info'
}

export function levelColor(level: string | null): string {
  if (level === 'Ⅰ级') return '#dc2626'
  if (level === 'Ⅱ级') return '#d97706'
  if (level === 'Ⅲ级') return THEME_COLORS.primary
  return '#94a3b8'
}

export function reportStatusLabel(status: string): string {
  return REPORT_STATUS_LABELS[status] || status
}

export function reportTypeLabel(type: string): string {
  return REPORT_TYPE_LABELS[type] || type
}

/** 下钻哨兵转真实中文，避免筛选说明直接暴露 __EMPTY__ 这类内部编码 */
export function sentinelText(value?: string): string {
  if (!value) return value || ''
  if (value === '__EMPTY__') return '未填写'
  if (value === '__UNGRADED__') return '未定级'
  if (value === '__OTHER__') return '其他'
  return value
}

export function queryText(query: EventStatQuery): string {
  const parts = [`${query.from || '不限'} 至 ${query.to || '不限'}`]
  if (query.category) parts.push(`类别：${sentinelText(query.category)}`)
  if (query.level) parts.push(`级别：${sentinelText(query.level)}`)
  if (query.region) parts.push(`区域：${sentinelText(query.region)}`)
  if (query.lossBand) parts.push(`损失：${query.lossBand}`)
  if (query.road) parts.push(`路段：${query.road}`)
  if (query.majorOnly) parts.push('仅较大及以上')
  return parts.join('；')
}

export function saveBlob(blob: Blob, filename: string) {
  downloadBlob(blob, filename)
}

export function reportSummary(report: Report): string {
  return report.summary || '暂无摘要'
}

export function parseReportContent(json: string | null): {
  conclusion: string[]
  problems: string[]
  suggestions: string[]
  tables: Array<{ title: string; headers: string[]; rows: string[][] }>
} {
  const empty = { conclusion: [], problems: [], suggestions: [], tables: [] }
  if (!json) return empty
  try {
    const parsed = JSON.parse(json) as {
      conclusion?: string | string[]
      conclusions?: string[]
      problems?: string[]
      suggestions?: string[]
      tables?: Array<{ title: string; headers: string[]; rows: string[][] }>
    }
    let conclusion: string[] = []
    if (Array.isArray(parsed.conclusion)) {
      conclusion = parsed.conclusion
    } else if (typeof parsed.conclusion === 'string') {
      conclusion = parsed.conclusion.split('\n').filter((item) => item.trim())
    } else if (Array.isArray(parsed.conclusions)) {
      conclusion = parsed.conclusions
    }
    return {
      conclusion,
      problems: parsed.problems || [],
      suggestions: parsed.suggestions || [],
      tables: parsed.tables || [],
    }
  } catch {
    return empty
  }
}
