import axios, { AxiosError, type AxiosResponse } from 'axios'
import { ElMessage } from 'element-plus'
import type { ApiResult } from '@/types/api'

interface HttpClient {
  get<T>(url: string): Promise<T>
  post<T>(url: string, data?: unknown): Promise<T>
  put<T>(url: string, data?: unknown): Promise<T>
  delete<T>(url: string): Promise<T>
  upload<T>(url: string, data: FormData): Promise<T>
  download(url: string): Promise<Blob>
  downloadPost(url: string, data?: unknown): Promise<Blob>
}

const http = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || '/api',
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
})

http.interceptors.request.use((config) => {
  const token = localStorage.getItem('emergency-token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

export class BusinessError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BusinessError'
  }
}

async function execute<T>(promise: Promise<AxiosResponse<ApiResult<T>>>): Promise<T> {
  try {
    const result = (await promise).data
    if (result.status !== '200') {
      const message = result.msg || '请求失败'
      ElMessage.error(message)
      throw new BusinessError(message)
    }
    return result.data
  } catch (error) {
    if (error instanceof BusinessError) {
      throw error
    }
    const requestError = error as AxiosError<ApiResult<unknown>>
    if (requestError.response?.status === 401) {
      localStorage.removeItem('emergency-token')
      if (window.location.pathname !== '/login') {
        window.location.assign('/login?expired=1')
      }
    }
    const message = requestError.response?.data?.msg || getNetworkErrorMessage(requestError)
    ElMessage.error(message)
    throw new BusinessError(message)
  }
}

function getNetworkErrorMessage(error: AxiosError): string {
  if (error.code === 'ECONNABORTED') {
    return '请求超时，请稍后重试'
  }
  if (!error.response) {
    return '无法连接后端服务，请确认服务已启动'
  }
  return `请求失败（${error.response.status}）`
}

const request: HttpClient = {
  get<T>(url: string) {
    return execute<T>(http.get(url))
  },
  post<T>(url: string, data?: unknown) {
    return execute<T>(http.post(url, data))
  },
  put<T>(url: string, data?: unknown) {
    return execute<T>(http.put(url, data))
  },
  delete<T>(url: string) {
    return execute<T>(http.delete(url))
  },
  upload<T>(url: string, data: FormData) {
    return execute<T>(
      http.post(url, data, {
        headers: { 'Content-Type': 'multipart/form-data' },
      }),
    )
  },
  async download(url: string) {
    try {
      const response = await http.get<Blob>(url, { responseType: 'blob' })
      return response.data
    } catch (error) {
      const requestError = error as AxiosError
      ElMessage.error(getNetworkErrorMessage(requestError))
      throw new BusinessError('文件下载失败')
    }
  },
  async downloadPost(url: string, data?: unknown) {
    try {
      const response = await http.post<Blob>(url, data, { responseType: 'blob' })
      return response.data
    } catch (error) {
      const requestError = error as AxiosError
      ElMessage.error(getNetworkErrorMessage(requestError))
      throw new BusinessError('文件下载失败')
    }
  },
}

export default request
