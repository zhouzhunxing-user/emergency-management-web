/* 全站主题色常量：供 ECharts / Leaflet / 工具函数统一引用，禁止散落硬编码旧蓝 */
export const THEME_COLORS = {
  primary: '#1668e3',
  primaryHover: '#1254ba',
  primarySoft: '#eef5ff',
  primaryLine: '#c6ddff',
  success: '#16a34a',
  warning: '#d97706',
  danger: '#dc2626',
  neutral: '#64748b',
} as const

export function primaryRgba(alpha: number): string {
  return `rgba(22, 104, 227, ${alpha})`
}
