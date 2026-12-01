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
