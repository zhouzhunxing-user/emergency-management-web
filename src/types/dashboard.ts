export interface WorkbenchStaff {
  name: string
  role: string
}

export interface WorkbenchShift {
  name: string
  groupName: string
  leaderName: string | null
  start: string
  end: string
  elapsedText: string
  remainText: string
  progress: number
  staff: WorkbenchStaff[]
}

export interface WorkbenchMetric {
  label: string
  value: number
  unit: string
  tone: 'normal' | 'warn' | 'danger' | string
}

export interface WorkbenchTodo {
  key: string
  title: string
  sub: string
  count: number
  path: string
}

export interface WorkbenchRecord {
  recordId: number
  recordNo: string
  title: string
  type: string | null
  typeLabel: string | null
  source: string | null
  sourceLabel: string | null
  status: string | null
  statusLabel: string | null
  ownerName: string | null
  assigneeName: string | null
  happenAt: string | null
  focus: boolean
  overdue: boolean
}

export interface WorkbenchNotice {
  noticeId?: number | null
  tone: 'info' | 'warn' | 'danger' | string
  title: string
  sub: string
  path: string
  read?: boolean | null
  time?: string | null
}

export interface WorkbenchMonthPlan {
  status: string
  statusLabel: string
  days: number
  shifts: number
  groups: number
  text: string
}

export interface Workbench {
  orgName: string
  date: string
  weekday: string
  roleLabel: string
  shift: WorkbenchShift | null
  shiftHint: string | null
  metrics: WorkbenchMetric[]
  todos: WorkbenchTodo[]
  myItems: WorkbenchRecord[]
  unclosedItems: WorkbenchRecord[]
  notices: WorkbenchNotice[]
  unreadTotal?: number
  monthPlan: WorkbenchMonthPlan | null
}
