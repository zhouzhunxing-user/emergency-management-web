import type { Directive, DirectiveBinding } from 'vue'
import { useAuthStore } from '@/stores/auth'

/**
 * 权限显隐指令。
 *
 * 注意：这里**绝对不能**用 `el.remove()` 删除节点。
 * 指令直接摘掉 DOM 节点后，Vue 的 vnode 仍持有该节点引用，一旦同级的 `v-if`
 * 分支在后续渲染中重新挂载，Vue 会拿这个已脱离文档的节点当锚点调用
 * `insertBefore`，父节点为 null 直接抛
 * `TypeError: Cannot read properties of null (reading 'insertBefore')`，
 * 导致整次调度器 flush 中断 —— 表现为页面一直转圈（v-loading 遮罩永远不消失）、
 * 后续兄弟按钮不再渲染。
 *
 * 因此改为用 `display` 控制显隐：节点始终留在文档里，Vue 的锚点始终有效。
 * 视觉上与删除等价（不占位），并且补了 `updated` 钩子，
 * 使权限异步加载完成、以及 `v-permission` 绑定表达式变化（如 发布/撤回 切换）时能重新判定。
 */
function apply(el: HTMLElement, binding: DirectiveBinding<string>) {
  // 指令挂在组件上时，若组件根节点是注释节点（内部 v-if 为假），没有 style 可用
  if (!el || el.nodeType !== 1) return
  const authStore = useAuthStore()
  const allowed = !binding.value || authStore.hasPermission(binding.value)
  el.style.display = allowed ? '' : 'none'
}

export const vPermission: Directive<HTMLElement, string> = {
  mounted: apply,
  updated: apply,
}
