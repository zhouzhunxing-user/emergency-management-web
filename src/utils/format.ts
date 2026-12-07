/**
 * 时间/日期展示统一格式化。
 *
 * 后端部分接口返回 ISO 风格 `2026-12-06T14:46:00`，直接渲染会露出裸 `T`，
 * 全站禁止再手写 `.slice(0, 16)`，统一走这里。
 */

/** 时间精度：分钟（16 位）/ 秒（19 位）/ 仅日期（10 位） */
export type DateTimeMode = 'minute' | 'second' | 'date'

const EMPTY_TEXT = '—'

/**
 * 格式化日期时间：自动把 ISO 的 `T` 换成空格，按精度截取，空值返回 `—`。
 *
 * @param val  原始值（字符串 / 数字时间戳 / Date）
 * @param mode 精度，默认到分钟
 * @returns 可直接渲染的文本
 */
export function formatDateTime(val?: string | number | Date | null, mode: DateTimeMode = 'minute') {
  if (val === null || val === undefined || val === '') {
    return EMPTY_TEXT
  }
  let text = val instanceof Date ? toLocalText(val) : String(val).trim()
  if (!text) {
    return EMPTY_TEXT
  }
  text = text.replace('T', ' ')
  // 去掉毫秒与时区尾巴（2026-12-06 14:46:00.000 / +08:00 / Z）
  text = text.replace(/\.\d+/, '').replace(/([+-]\d{2}:?\d{2}|Z)$/, '')
  const length = mode === 'date' ? 10 : mode === 'second' ? 19 : 16
  return text.length > length ? text.slice(0, length) : text
}

/**
 * 格式化日期（仅保留 yyyy-MM-dd）。
 *
 * @param val 原始值
 * @returns 日期文本，空值返回 `—`
 */
export function formatDate(val?: string | number | Date | null) {
  return formatDateTime(val, 'date')
}

/**
 * 表格列通用 formatter：把任意单元格值转成标准分钟级时间。
 *
 * @param _row        行数据
 * @param _column     列配置
 * @param cellValue   单元格值
 * @returns 格式化文本
 */
export function tableDateTimeFormatter(
  _row: unknown,
  _column: unknown,
  cellValue?: string | number | Date | null,
) {
  return formatDateTime(cellValue)
}

/** Date 转本地 `yyyy-MM-dd HH:mm:ss`，避免 toISOString 的 UTC 偏移。 */
function toLocalText(date: Date) {
  const pad = (value: number) => String(value).padStart(2, '0')
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  )
}
