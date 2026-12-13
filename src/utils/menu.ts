import type { MenuNode } from '@/types/system'

interface FlatMenu {
  node: MenuNode
  parentName?: string
}

export function flattenMenus(menus: MenuNode[]): FlatMenu[] {
  const result: FlatMenu[] = []
  const walk = (nodes: MenuNode[], parentName?: string) => {
    nodes.forEach((node) => {
      if (node.menuType === 'M') {
        result.push({ node, parentName })
      }
      if (node.children?.length) {
        walk(node.children, node.menuType === 'D' ? node.menuName : parentName)
      }
    })
  }
  walk(menus)
  return result
}

/** 路由路径规范化：去掉末尾多余斜杠，便于菜单路由与当前地址精确比对 */
export function normalizeMenuPath(path: string): string {
  const trimmed = (path || '').trim()
  if (trimmed.length > 1 && trimmed.endsWith('/')) {
    return trimmed.replace(/\/+$/, '') || '/'
  }
  return trimmed
}

/**
 * 按当前路由路径在菜单树中查找菜单链。
 *
 * @param menus     后端返回的菜单树
 * @param routePath 当前路由路径
 * @return 从顶级目录到当前菜单节点的完整数组；未命中返回空数组
 */
export function findMenuChainByRoute(menus: MenuNode[], routePath: string): MenuNode[] {
  const target = normalizeMenuPath(routePath)
  if (!target) return []
  const walk = (nodes: MenuNode[], chain: MenuNode[]): MenuNode[] | undefined => {
    for (const node of nodes) {
      const next = [...chain, node]
      if (node.route && normalizeMenuPath(node.route) === target) {
        return next
      }
      if (node.children?.length) {
        const hit = walk(node.children, next)
        if (hit) return hit
      }
    }
    return undefined
  }
  return walk(menus, []) || []
}

/**
 * 按当前路由路径查找菜单名称。
 *
 * @param menus     后端返回的菜单树
 * @param routePath 当前路由路径
 * @return 命中菜单的 menuName；未命中返回空字符串
 */
export function findMenuTitleByRoute(menus: MenuNode[], routePath: string): string {
  const chain = findMenuChainByRoute(menus, routePath)
  return chain[chain.length - 1]?.menuName || ''
}
