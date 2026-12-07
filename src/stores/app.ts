import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

const COLLAPSED_KEY = 'emergency-sidebar-collapsed'

function readCollapsed(): boolean {
  return localStorage.getItem(COLLAPSED_KEY) === 'true'
}

export const useAppStore = defineStore('app', () => {
  const collapsed = ref(readCollapsed())
  const sidebarWidth = computed(() => (collapsed.value ? 64 : 220))

  function toggleSidebar() {
    collapsed.value = !collapsed.value
    localStorage.setItem(COLLAPSED_KEY, String(collapsed.value))
  }

  return { collapsed, sidebarWidth, toggleSidebar }
})
