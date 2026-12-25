import { inject, provide, ref, type InjectionKey } from 'vue'

export interface ResourceMaterialsRowLock {
  isBusy: (key: string) => boolean
  withRowLock: <T>(key: string, action: () => Promise<T>) => Promise<T | undefined>
  resetRowLocks: () => void
}

const ROW_LOCK_KEY: InjectionKey<ResourceMaterialsRowLock> = Symbol('ResourceMaterialsRowLock')

function createRowLock(): ResourceMaterialsRowLock {
  const busyIds = ref<Set<string>>(new Set())

  function isBusy(key: string) {
    return busyIds.value.has(key)
  }

  async function withRowLock<T>(key: string, action: () => Promise<T>) {
    if (busyIds.value.has(key)) return undefined
    busyIds.value = new Set(busyIds.value).add(key)
    try {
      return await action()
    } finally {
      const next = new Set(busyIds.value)
      next.delete(key)
      busyIds.value = next
    }
  }

  function resetRowLocks() {
    busyIds.value = new Set()
  }

  return { isBusy, withRowLock, resetRowLocks }
}

/** 在物资管理父页创建并下发唯一的行级防重锁，供各页签与审核/签收弹窗共享 */
export function provideResourceMaterialsRowLock(): ResourceMaterialsRowLock {
  const lock = createRowLock()
  provide(ROW_LOCK_KEY, lock)
  return lock
}

/** 行级提交锁：优先复用父页共享锁，组件独立渲染或单测挂载时自动回退本地锁 */
export function useResourceMaterialsRowLock(): ResourceMaterialsRowLock {
  return inject(ROW_LOCK_KEY, null) ?? createRowLock()
}
