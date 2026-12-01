import type { Component } from 'vue'

const viewModules = import.meta.glob('../views/**/*.vue') as Record<
  string,
  () => Promise<Component>
>

export function resolveView(component: string | null): () => Promise<Component> {
  const loader = component ? viewModules[`../views/${component}.vue`] : undefined
  return loader || viewModules['../views/placeholder/ModulePlaceholder.vue']
}
