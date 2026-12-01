export interface ApiResult<T> {
  status: string
  msg: string
  data: T
  time?: string
}

export interface PageData<T> {
  records: T[]
  total: number
  current: number
  size: number
}
