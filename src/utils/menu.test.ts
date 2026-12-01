import { describe, expect, it } from 'vitest'
import { flattenMenus } from '@/utils/menu'
import type { MenuNode } from '@/types/system'

function menu(
  partial: Partial<MenuNode> & Pick<MenuNode, 'menuId' | 'menuName' | 'menuType'>,
): MenuNode {
  return {
    parentId: 0,
    route: null,
    component: null,
    perms: null,
    icon: null,
    visible: 1,
    sortOrder: 0,
    status: 1,
    isCache: 0,
    children: [],
    ...partial,
  }
}

describe('flattenMenus', () => {
  it('keeps page menus and carries the directory name as module', () => {
    const result = flattenMenus([
      menu({
        menuId: 10,
        menuName: '应急值守',
        menuType: 'D',
        children: [
          menu({
            menuId: 13,
            parentId: 10,
            menuName: '信息记录',
            menuType: 'M',
            route: '/duty/records',
            component: 'duty/DutyRecordList',
            perms: 'emg:duty:record:list',
          }),
        ],
      }),
    ])

    expect(result).toHaveLength(1)
    expect(result[0].parentName).toBe('应急值守')
    expect(result[0].node.route).toBe('/duty/records')
  })

  it('does not expose button permissions as routes', () => {
    const result = flattenMenus([
      menu({
        menuId: 13,
        menuName: '信息记录',
        menuType: 'M',
        route: '/duty/records',
        children: [menu({ menuId: 101, menuName: '新增记录', menuType: 'F' })],
      }),
    ])

    expect(result.map((item) => item.node.menuType)).toEqual(['M'])
  })
})
