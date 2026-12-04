import { describe, expect, it } from 'vitest'
import { DIRECTORY_IMPORT_HEADER, parseDutyContacts } from './dutyContactCsv'

describe('directory CSV', () => {
  it('reads quoted notes and the formula-protected international phone exported by the server', () => {
    expect(
      parseDutyContacts(
        `\uFEFF${DIRECTORY_IMPORT_HEADER}\r\n张三,"'+861234567890","值班,外协","事项""甲""\r\n第二行"`,
      ),
    ).toEqual([
      {
        displayName: '张三',
        phone: '+861234567890',
        category: '值班,外协',
        remark: '事项"甲"\n第二行',
      },
    ])
  })
  it('rejects incomplete rows and unclosed fields before sending a request', () => {
    expect(() => parseDutyContacts(`${DIRECTORY_IMPORT_HEADER}\n张三,,值班,备注`)).toThrow(
      '第 2 行',
    )
    expect(() => parseDutyContacts(`${DIRECTORY_IMPORT_HEADER}\n"张三`)).toThrow('未闭合')
  })
  it('caps the size at the API batch limit', () => {
    const rows = Array(101).fill('张三,1234567,值班,').join('\n')
    expect(() => parseDutyContacts(`${DIRECTORY_IMPORT_HEADER}\n${rows}`)).toThrow('100')
  })
  it('supports optional 5th birthday column exported by server', () => {
    expect(
      parseDutyContacts(`\uFEFF${DIRECTORY_IMPORT_HEADER},生日\r\n李四,13800138000,应急,备注,1990-05-01`),
    ).toEqual([
      {
        displayName: '李四',
        phone: '13800138000',
        category: '应急',
        remark: '备注',
        birthday: '1990-05-01',
      },
    ])
  })
})
