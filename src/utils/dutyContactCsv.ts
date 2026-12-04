import type { ContactInput } from '@/api/dutyDirectory'

export const DIRECTORY_IMPORT_HEADER = '姓名,联系电话,分组,备注'

/** Parse UTF-8 CSV with quoted commas, escaped quotation marks and multiline remarks. */
export function parseDutyContacts(input: string): ContactInput[] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  let closed = false
  const text = input
    .replace(/^\uFEFF/, '')
    .replaceAll('\r\n', '\n')
    .replaceAll('\r', '\n')
  function endCell() {
    row.push(cell.trim())
    cell = ''
    closed = false
  }
  function endRow() {
    endCell()
    if (row.some(Boolean)) rows.push(row)
    if (rows.length > 101) throw new Error('一次最多导入 100 条联系人')
    row = []
  }
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') {
        quoted = false
        closed = true
      } else cell += ch
    } else if (ch === ',') endCell()
    else if (ch === '\n') endRow()
    else if (ch === '"' && !closed && cell === '') quoted = true
    else if (ch === '"' || closed) throw new Error(`第 ${rows.length + 1} 行引号格式不正确`)
    else cell += ch
  }
  if (quoted) throw new Error('CSV 有未闭合的引号')
  if (row.length || cell || closed) endRow()
  const header = rows[0]?.join(',')
  const hasBirthday = header === `${DIRECTORY_IMPORT_HEADER},生日` && rows[0]?.length === 5
  if (!hasBirthday && (header !== DIRECTORY_IMPORT_HEADER || rows[0]?.length !== 4)) {
    throw new Error('请使用模板表头：姓名、联系电话、分组、备注（可选第5列：生日）')
  }
  if (rows.length < 2) throw new Error('文件没有可导入的联系人')
  const expectedCols = hasBirthday ? 5 : 4
  return rows.slice(1).map(([displayName, inputPhone, category, remark, birthday, ...extra], index) => {
    const phone = inputPhone?.replace(/^'(?=\+\d+$)/, '')
    const rowCols = hasBirthday ? (birthday !== undefined ? 5 : 4) : 4
    if (
      extra.length ||
      rowCols !== expectedCols ||
      remark === undefined ||
      category === undefined ||
      !displayName ||
      !phone
    ) {
      throw new Error(`第 ${index + 2} 行需有${expectedCols}列，姓名和联系电话不能为空`)
    }
    const result: ContactInput = { displayName, phone, category, remark }
    if (hasBirthday && birthday) result.birthday = birthday
    return result
  })
}
