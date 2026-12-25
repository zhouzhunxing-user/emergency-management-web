import { ref } from 'vue'

/** 行级提交锁：防止双击导致同一单据重复审批/重复扣减库存 */
export function useResourceMaterialsRowLock() {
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
