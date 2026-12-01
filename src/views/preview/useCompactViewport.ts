import { onBeforeUnmount, onMounted, ref } from 'vue'

export function useCompactViewport(threshold = 1300) {
  const compact = ref(globalThis.innerWidth < threshold)
  const handleResize = () => {
    compact.value = globalThis.innerWidth < threshold
  }
  onMounted(() => globalThis.addEventListener('resize', handleResize))
  onBeforeUnmount(() => globalThis.removeEventListener('resize', handleResize))
  return compact
}
