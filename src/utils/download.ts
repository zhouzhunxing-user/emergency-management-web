/**
 * 统一文件下载与 CSV 导出工具。
 * <p>
 * 全平台只保留这一处 `URL.createObjectURL` 样板代码，业务页面不要再各自复制粘贴。
 */

/** UTF-8 BOM：Excel 打开中文 CSV 不乱码的前提 */
export const UTF8_BOM = '\uFEFF'

/** 公式注入高危首字符（含全角变体） */
const FORMULA_PREFIX = '=+-@\t\r＝＋－＠'

/**
 * 触发浏览器下载 Blob。
 *
 * @param blob     文件内容
 * @param fileName 下载文件名
 */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = globalThis.URL.createObjectURL(blob)
  const anchor = globalThis.document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.style.display = 'none'
  globalThis.document.body.appendChild(anchor)
  anchor.click()
  globalThis.document.body.removeChild(anchor)
  globalThis.URL.revokeObjectURL(url)
}

/**
 * 单元格防公式注入转义：以 `= + - @` 等开头的内容前置单引号。
 *
 * @param value 原始值
 * @returns 转义后的文本
 */
export function safeCell(value: unknown): string {
  const text = value === null || value === undefined ? '' : String(value)
  if (!text) return ''
  // 首字符直接命中（含制表符/回车）：这类值在 Excel 里同样可能被解析为公式
  if (FORMULA_PREFIX.includes(text.charAt(0))) return `'${text}`
  // 前导空白后再命中 = + - @ 的，也要拦，避免 "  =1+1" 绕过
  const stripped = text.replace(/^\s+/, '')
  return stripped && '=+-@＝＋－＠'.includes(stripped.charAt(0)) ? `'${text}` : text
}

/**
 * CSV 单元格完整转义：公式注入防护 + 逗号/引号/换行包裹。
 *
 * @param value 原始值
 * @returns 可拼进 CSV 的文本
 */
export function escapeCsvCell(value: unknown): string {
  const text = safeCell(value)
  if (!/[",\r\n]/.test(text)) return text
  return `"${text.replace(/"/g, '""')}"`
}

/**
 * 生成 CSV 文本（不含 BOM）。
 *
 * @param headers 表头
 * @param rows    数据行
 * @returns CSV 文本
 */
export function buildCsvText(headers: string[], rows: unknown[][]): string {
  const lines: string[] = []
  if (headers?.length) lines.push(headers.map(escapeCsvCell).join(','))
  for (const row of rows || []) lines.push((row || []).map(escapeCsvCell).join(','))
  return lines.join('\r\n')
}

/**
 * 导出 CSV 文件：自动带 UTF-8 BOM 与公式注入防转义。
 *
 * @param headers  表头
 * @param rows     数据行
 * @param fileName 文件名，缺省 `export.csv`
 */
export function exportCsvFile(headers: string[], rows: unknown[][], fileName = 'export.csv'): void {
  const content = UTF8_BOM + buildCsvText(headers, rows)
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  downloadBlob(blob, fileName.endsWith('.csv') ? fileName : `${fileName}.csv`)
}

/**
 * 导出纯文本文件。
 *
 * @param content  文本内容
 * @param fileName 文件名
 */
export function exportTextFile(content: string, fileName: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
  downloadBlob(blob, fileName)
}
