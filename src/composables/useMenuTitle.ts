import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { findMenuChainByRoute } from '@/utils/menu'

/**
 * 统一的菜单标题解析：页头标题、顶部面包屑与浏览器标题共用，
 * 菜单名称在菜单管理中修改后随 authStore.userInfo 实时刷新。
 */
export function useMenuTitle() {
  const route = useRoute()
  const authStore = useAuthStore()
  const menuChain = computed(() => findMenuChainByRoute(authStore.userInfo?.menus || [], route.path))
  const dynamicMenuTitle = computed(() => menuChain.value[menuChain.value.length - 1]?.menuName || '')
  const breadcrumbItems = computed<string[]>(() => {
    if (menuChain.value.length) {
      return menuChain.value.map((node) => node.menuName)
    }
    const items: string[] = []
    if (route.meta.module && route.meta.module !== route.meta.title) {
      items.push(String(route.meta.module))
    }
    items.push(String(route.meta.title || '页面'))
    return items
  })
  return { menuChain, dynamicMenuTitle, breadcrumbItems }
}
