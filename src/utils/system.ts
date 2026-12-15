import { formatDateTime } from '@/utils/format'
export interface SystemTreeNode {
  id: number
  label: string
  status?: number
  nodeType?: 'D' | 'M' | 'F'
  badge?: number | string
  children?: SystemTreeNode[]
  raw?: unknown
}

export interface FlatTreeItem<T> {
  node: T
  parent?: T
  depth: number
}

export function flattenTree<T>(nodes: T[], childrenKey: 'children' = 'children'): FlatTreeItem<T>[] {
  const result: FlatTreeItem<T>[] = []
  const walk = (items: T[], parent?: T, depth = 0) => {
    items.forEach((node) => {
      result.push({ node, parent, depth })
      const children = (node as T & { children?: T[] })[childrenKey]
      if (children?.length) {
        walk(children, node, depth + 1)
      }
    })
  }
  walk(nodes)
  return result
}

export function findTree<T>(nodes: T[], id: number, idKey: keyof T = 'id' as keyof T): T | undefined {
  for (const node of nodes) {
    if (node[idKey] === id) {
      return node
    }
    const children = (node as T & { children?: T[] }).children
    if (children?.length) {
      const found = findTree(children, id, idKey)
      if (found) {
        return found
      }
    }
  }
  return undefined
}

export function formatSystemDateTime(value?: string | null): string {
  // 统一走 formatDateTime：去掉 ISO 的 T、按分钟截取，空值返回破折号
  return formatDateTime(value)
}

export function statusTagType(status: number): 'success' | 'info' {
  return status === 1 ? 'success' : 'info'
}

export function statusLabel(status: number): string {
  return status === 1 ? '启用' : '停用'
}

export function orgLevelLabel(level: number): string {
  const labels: Record<number, string> = {
    1: '省级机构',
    2: '集团机构',
    3: '分公司/路公司',
  }
  return labels[level] || `第 ${level} 级`
}
