import { describe, expect, it } from 'vitest'
import { renderPrintDocument } from './printDocument'

describe('renderPrintDocument', () => {
  it('keeps titles, remarks, and table data as literal text', () => {
    const doc = document.implementation.createHTMLDocument()
    const title = '<svg onload=alert(1)>'
    const remark = '值班记事\n<script>alert(1)</script>'
    renderPrintDocument(doc, title, [{ heading: '交接事项', text: remark, columns: ['备注'], rows: [[remark]] }])
    expect(doc.title).toBe(title)
    expect(doc.querySelector('p')?.textContent).toBe(remark)
    expect(doc.querySelector('td')?.textContent).toBe(remark)
    expect(doc.querySelector('th')?.scope).toBe('col')
    expect(doc.querySelector('script, svg')).toBeNull()
  })
})
