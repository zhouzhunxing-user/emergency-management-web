import { THEME_COLORS } from './theme'

export interface ResourceLayerStyle {
  key: string
  label: string
  char: string
  color: string
}

/** 资源图层统一配色：与一张图的浅色底图、语义色保持一致 */
export const RESOURCE_LAYERS: ResourceLayerStyle[] = [
  { key: 'material', label: '物资', char: '物', color: THEME_COLORS.primary },
  { key: 'warehouse', label: '仓库', char: '仓', color: '#0f9d76' },
  { key: 'org', label: '机构', char: '机', color: '#7c5cfc' },
  { key: 'team', label: '队伍', char: '队', color: '#d97706' },
  { key: 'vehicle', label: '运力', char: '运', color: '#0891b2' },
  { key: 'expert', label: '专家', char: '专', color: '#db2777' },
]

export const RESOURCE_WARN_COLOR = '#dc2626'

export function resourceLayerStyle(key: string): ResourceLayerStyle {
  return RESOURCE_LAYERS.find((item) => item.key === key) || RESOURCE_LAYERS[0]
}
