export interface PrintSection {
  heading: string
  text?: string
  columns?: string[]
  rows?: string[][]
}

export function renderPrintDocument(doc: Document, title: string, sections: PrintSection[]) {
  doc.title = title
  doc.documentElement.lang = 'zh-CN'
  const style = doc.createElement('style')
  style.textContent = `
    @page{size:A4;margin:15mm}body{font:12px/1.55 "Microsoft YaHei",sans-serif;color:#20252a}
    h1{font-size:20px}h2{font-size:14px;margin:16px 0 6px;break-after:avoid}
    table{width:100%;border-collapse:collapse}thead{display:table-header-group}
    th,td{border:1px solid #aab1b8;padding:6px;text-align:left;vertical-align:top}
    th{background:#f2f4f6}tr{break-inside:avoid}p,td{white-space:pre-wrap;overflow-wrap:anywhere}
    `
  doc.head.append(style)
  const heading = doc.createElement('h1')
  heading.textContent = title
  doc.body.replaceChildren(heading)
  for (const section of sections) {
    const label = doc.createElement('h2')
    label.textContent = section.heading
    doc.body.append(label)
    if (section.text !== undefined) {
      const text = doc.createElement('p')
      text.textContent = section.text
      doc.body.append(text)
    }
    if (!section.rows?.length) continue
    const table = doc.createElement('table')
    if (section.columns) {
      const row = table.createTHead().insertRow()
      for (const label of section.columns) {
        const cell = doc.createElement('th')
        cell.scope = 'col'
        cell.textContent = label
        row.append(cell)
      }
    }
    const body = table.createTBody()
    for (const values of section.rows) {
      const row = body.insertRow()
      for (const value of values) row.insertCell().textContent = value
    }
    doc.body.append(table)
  }
}

export function printDocument(title: string, sections: PrintSection[]): boolean {
  const target = globalThis.open('', '_blank', 'width=900,height=880')
  if (!target) return false
  target.opener = null
  renderPrintDocument(target.document, title, sections)
  target.focus()
  target.print()
  return true
}
