import type { Component } from 'vue'

// 收集 views 下页面组件，排除子组件目录避免弹窗/抽屉/面板混入动态路由表
const viewModules = import.meta.glob(['../views/**/*.vue', '!../views/**/components/**']) as Record<
  string,
  () => Promise<Component>
>

export function resolveView(component: string | null): () => Promise<Component> {
  const loader = component ? viewModules[`../views/${component}.vue`] : undefined
  return loader || viewModules['../views/placeholder/ModulePlaceholder.vue']
}
