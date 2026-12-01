import type { Directive } from 'vue'
import { useAuthStore } from '@/stores/auth'

export const vPermission: Directive<HTMLElement, string> = {
  mounted(el, binding) {
    const authStore = useAuthStore()
    if (binding.value && !authStore.hasPermission(binding.value)) {
      el.remove()
    }
  },
}
