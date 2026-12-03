import { describe, expect, it } from 'vitest'
import { EXTRA_FIELD_LABELS, formatDateTime, getSourceLabel, getStatusTagType, getTypeLabel } from '@/config/duty'

describe('duty display helpers', () => {
  it('labels shift logs and assurance tasks and their structured fields', () => {
    expect(getTypeLabel('SHIFT_LOG')).toBe('值班日志')
    expect(getTypeLabel('ASSURANCE_TASK')).toBe('保障任务（历史）')
    expect(EXTRA_FIELD_LABELS.taskDeadline).toBe('要求完成时间')
    expect(EXTRA_FIELD_LABELS.taskAcceptanceCriteria).toBe('验收标准')
  })

  it('maps known source codes to Chinese labels', () => {
    expect(getSourceLabel('SYSTEM')).toBe('系统推送')
    expect(getSourceLabel('VOICE')).toBe('语音来电')
    expect(getSourceLabel('UNKNOWN')).toBe('UNKNOWN')
    expect(getSourceLabel(null)).toBe('-')
  })

  it('formats backend datetime values for the table', () => {
    expect(formatDateTime('2026-11-29T10:30:00')).toBe('2026-11-29 10:30:00')
    expect(formatDateTime('2026-11-29 10:30:00')).toBe('2026-11-29 10:30:00')
    expect(formatDateTime(null)).toBe('-')
  })

  it('keeps unknown statuses visually neutral', () => {
    expect(getStatusTagType('PENDING')).toBe('danger')
    expect(getStatusTagType('PROCESSING')).toBe('warning')
    expect(getStatusTagType('COMPLETED')).toBe('success')
    expect(getStatusTagType('ARCHIVED')).toBe('info')
  })
})
