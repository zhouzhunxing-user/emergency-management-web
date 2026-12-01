export const AUDIT_MODULE_OPTIONS = [
  { value: '工作台', label: '工作台' },
  { value: '信息记录', label: '信息记录' },
  { value: '值班安排', label: '值班安排' },
  { value: '交接班', label: '交接班' },
  { value: '通信受理', label: '通信受理' },
  { value: '日常巡查', label: '日常巡查' },
  { value: '考勤管理', label: '考勤管理' },
  { value: '业务配置', label: '业务配置' },
  { value: '系统管理', label: '系统管理' },
  { value: '认证', label: '登录认证' },
]

export const AUDIT_ACTION_OPTIONS = [
  '访问',
  '下载附件',
  '登记',
  '新增',
  '修改',
  '删除',
  '处理',
  '转派',
  '指派',
  '归档',
  '发布',
  '撤回',
  '生成',
  '复制',
  '调整',
  '关注',
  '提交',
  '签字确认',
  '发起',
  '上报',
  '添加事项',
  '上传附件',
  '处理异常',
  '启停',
  '分配菜单',
  '分配角色',
  '重置密码',
  '导出',
  '推送',
  '设置组长',
  '登录',
  '退出',
  '切换单位',
].map((item) => ({ value: item, label: item }))

export function getResultLabel(result: number | null | undefined) {
  return result === 0 ? '失败' : '成功'
}

export function getResultTagType(result: number | null | undefined) {
  return result === 0 ? 'danger' : 'success'
}
