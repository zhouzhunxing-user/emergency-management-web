import type { Component } from 'vue'

// 排除 views/preview：设计预览页只给研发调试用，后台菜单不应误配，也不该被打进生产包
const viewModules = import.meta.glob(['../views/**/*.vue', '!../views/preview/**']) as Record<
  string,
  () => Promise<Component>
>

export function resolveView(component: string | null): () => Promise<Component> {
  const loader = component ? viewModules[`../views/${component}.vue`] : undefined
  return loader || viewModules['../views/placeholder/ModulePlaceholder.vue']
}
