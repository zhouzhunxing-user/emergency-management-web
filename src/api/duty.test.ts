import { beforeEach, describe, expect, it, vi } from 'vitest'

const request = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  delete: vi.fn(),
}))

vi.mock('@/utils/request', () => ({ default: request }))

import {
  addDutyRecord,
  deleteDutyRecord,
  editDutyRecord,
  getDutyRecord,
  listDutyRecords,
  pageDutyRecords,
} from '@/api/duty'

describe('duty API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('uses the six backend endpoints', async () => {
    const addPayload = { recordTitle: '测试记录', recordType: 'VISITOR' as const }
    const editPayload = { recordId: 2, recordTitle: '修改记录', recordType: 'VISITOR' as const }
    const queryPayload = { keyword: '测试', pageNum: 1, pageSize: 10 }

    await addDutyRecord(addPayload)
    await editDutyRecord(editPayload)
    await getDutyRecord(2)
    await pageDutyRecords(queryPayload)
    await listDutyRecords({ keyword: '测试' })
    await deleteDutyRecord(2)

    expect(request.post).toHaveBeenNthCalledWith(1, '/emgDutyRecord', addPayload)
    expect(request.put).toHaveBeenCalledWith('/emgDutyRecord', editPayload)
    expect(request.get).toHaveBeenCalledWith('/emgDutyRecord/2')
    expect(request.post).toHaveBeenNthCalledWith(2, '/emgDutyRecord/page', queryPayload)
    expect(request.post).toHaveBeenNthCalledWith(3, '/emgDutyRecord/list', { keyword: '测试' })
    expect(request.delete).toHaveBeenCalledWith('/emgDutyRecord/2')
  })
})
