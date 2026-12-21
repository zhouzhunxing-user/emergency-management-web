export type StatusTone = 'primary' | 'success' | 'info' | 'warning' | 'danger'

const SUCCESS_WORDS = [
  '正常',
  '已审核',
  '在岗',
  '已完成',
  '启用',
  '已发布',
  '已归档',
  '已签字',
  '已通过',
  '已确认',
  '已送达',
  '已接收',
  '已闭环',
  '已恢复',
  '已生效',
  '现行',
  '在线',
  '成功',
]

const DANGER_WORDS = ['缺勤', '异常', '驳回', '超期', '逾期', '告警', '作废', '失败', '过期', '退回', '严重']

const WARNING_WORDS = [
  '预警',
  '待审核',
  '待审批',
  '待发布',
  '待复审',
  '待签字',
  '待确认',
  '待接收',
  '待处理',
  '待办',
  '待开展',
  '待生成',
  '待派发',
  '待填报',
  '待整改',
  '待分配',
  '临期',
  '即将到期',
  '迟到',
  '早退',
  '草稿待确认',
]

const PRIMARY_WORDS = ['进行中', '办理中', '同步中', '处理中', '处置中', '已推送', '已分发', '已提交', '审核中']

/**
 * 全局状态语义色：
 * - 绿 success：完成、发布、通过、正常
 * - 红 danger：失败、逾期、异常、驳回、退回
 * - 橙 warning：待处理、待审核、待确认、预警、临期
 * - 蓝 primary：进行中、处理中、已推送
 * - 灰 info（默认）：草稿、已取消、已废止、已撤回、停用等中性状态
 */
export function resolveStatusTone(status: string, label = ''): StatusTone {
  const text = `${status}${label}`
  if (DANGER_WORDS.some((word) => text.includes(word))) return 'danger'
  if (WARNING_WORDS.some((word) => text.includes(word))) return 'warning'
  if (SUCCESS_WORDS.some((word) => text.includes(word))) return 'success'
  if (PRIMARY_WORDS.some((word) => text.includes(word))) return 'primary'
  return 'info'
}
