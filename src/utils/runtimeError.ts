import type { App } from 'vue'
import type { Router } from 'vue-router'
import { ElMessage } from 'element-plus'
import { BusinessError } from '@/utils/request'

const CHUNK_RELOAD_STORAGE_KEY = 'emergency-chunk-reload-at'
const CHUNK_RELOAD_COOLDOWN_MS = 15_000
const ERROR_TOAST_COOLDOWN_MS = 3_000

const CHUNK_ERROR_PATTERNS = [
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
  /error loading dynamically imported module/i,
  /Unable to preload CSS/i,
  /Loading chunk [\d\w-]+ failed/i,
]

let lastErrorToastAt = 0

function extractErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message || ''
  if (typeof error === 'string') return error
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message?: unknown }).message || '')
  }
  return ''
}

/** 判断是否为前端发版后旧页面加载新懒加载分包失败导致的资源断链 */
export function isDynamicImportError(error: unknown): boolean {
  const message = extractErrorMessage(error)
  return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(message))
}

/**
 * 动态分包加载失败兜底：冷却期内最多自动刷新一次，避免服务端不可达时死循环刷新。
 * 返回 true 表示已接管处理。
 */
export function handleChunkLoadError(
  error: unknown,
  options?: {
    now?: number
    storage?: Pick<Storage, 'getItem' | 'setItem'>
    reload?: () => void
  },
): boolean {
  if (!isDynamicImportError(error)) return false

  const now = options?.now ?? Date.now()
  const storage = options?.storage ?? window.sessionStorage
  const reload = options?.reload ?? (() => window.location.reload())

  try {
    const lastReloadAt = Number(storage.getItem(CHUNK_RELOAD_STORAGE_KEY) || 0)
    if (!Number.isFinite(lastReloadAt) || now - lastReloadAt > CHUNK_RELOAD_COOLDOWN_MS) {
      storage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now))
      reload()
      return true
    }
  } catch {
    // 隐私模式或存储受限时降级为显式提示，不强行循环刷新
  }

  ElMessage.error('页面资源已更新，请刷新浏览器后重试')
  return true
}

function notifyUnexpectedError(message: string) {
  const now = Date.now()
  if (now - lastErrorToastAt < ERROR_TOAST_COOLDOWN_MS) return
  lastErrorToastAt = now
  ElMessage.error(message)
}

/** 注册应用级异常兜底与路由/Vite 分包预加载恢复，避免线上静默白屏 */
export function installGlobalErrorHandlers(app: App, router: Router) {
  app.config.errorHandler = (err, _instance, info) => {
    if (handleChunkLoadError(err)) return
    // BusinessError 已在 request 层弹出明确业务提示，此处不重复打扰
    if (err instanceof BusinessError) return
    if (import.meta.env.DEV) {
      console.error('[VueError]', info, err)
    }
    notifyUnexpectedError('页面运行异常，请刷新后重试')
  }

  router.onError((err) => {
    if (handleChunkLoadError(err)) return
    if (import.meta.env.DEV) {
      console.error('[RouterError]', err)
    }
    notifyUnexpectedError('页面加载失败，请刷新后重试')
  })

  window.addEventListener('vite:preloadError', (event) => {
    const preloadEvent = event as Event & { payload?: unknown }
    preloadEvent.preventDefault()
    handleChunkLoadError(preloadEvent.payload ?? new Error('Failed to fetch dynamically imported module'))
  })
}
