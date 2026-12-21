import { reactive } from 'vue'
import type { RouteLocationNormalizedLoaded } from 'vue-router'

export interface RouteTab {
  path: string
  fullPath: string
  title: string
  affix?: boolean
}

const MAX_TABS = 7
const tabs = reactive<RouteTab[]>([])

export function useRouteTabs() {
  function addRoute(route: RouteLocationNormalizedLoaded) {
    const title = String(route.meta?.title || '')
    if (!title || route.path === '/login') return
    if (route.path.startsWith('/preview') || route.path.includes('/print/')) return
    const existing = tabs.find((tab) => tab.path === route.path)
    if (existing) {
      existing.fullPath = route.fullPath
      existing.title = title
      return
    }
    tabs.push({
      path: route.path,
      fullPath: route.fullPath,
      title,
      affix: route.path === '/dashboard',
    })
    if (tabs.length > MAX_TABS) {
      const index = tabs.findIndex((tab) => !tab.affix && tab.path !== route.path)
      if (index >= 0) tabs.splice(index, 1)
    }
  }

  function removeTab(path: string) {
    const index = tabs.findIndex((tab) => tab.path === path)
    if (index >= 0) tabs.splice(index, 1)
  }

  function closeOthers(path: string) {
    for (let index = tabs.length - 1; index >= 0; index -= 1) {
      const tab = tabs[index]
      if (tab.path !== path && !tab.affix) tabs.splice(index, 1)
    }
  }

  function closeLeft(path: string) {
    const index = tabs.findIndex((tab) => tab.path === path)
    if (index <= 0) return
    for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
      if (!tabs[cursor].affix) tabs.splice(cursor, 1)
    }
  }

  function closeRight(path: string) {
    const index = tabs.findIndex((tab) => tab.path === path)
    if (index < 0) return
    for (let cursor = tabs.length - 1; cursor > index; cursor -= 1) {
      if (!tabs[cursor].affix) tabs.splice(cursor, 1)
    }
  }

  function closeAll() {
    for (let index = tabs.length - 1; index >= 0; index -= 1) {
      if (!tabs[index].affix) tabs.splice(index, 1)
    }
  }

  function resetTabs() {
    tabs.splice(0, tabs.length)
  }

  return { tabs, addRoute, removeTab, closeOthers, closeLeft, closeRight, closeAll, resetTabs }
}
