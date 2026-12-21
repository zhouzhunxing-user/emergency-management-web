import type * as echarts from 'echarts/core'

export const CHART_THEME_NAME = 'emergency'

export const CHART_COLORS = [
  '#1677ff',
  '#13a8a8',
  '#f59e0b',
  '#7c5cfc',
  '#ef6f6c',
  '#22b07d',
  '#3b82f6',
  '#e879f9',
  '#64748b',
]

/** 全局 ECharts 主题：与平台色板、字号、提示框保持一致 */
export function registerChartTheme(instance: typeof echarts) {
  instance.registerTheme(CHART_THEME_NAME, {
    color: CHART_COLORS,
    backgroundColor: 'transparent',
    textStyle: {
      fontFamily: "'PingFang SC', 'Microsoft YaHei', 'Segoe UI', sans-serif",
      color: '#333b48',
    },
    title: {
      textStyle: { color: '#1d2129', fontSize: 13, fontWeight: 600 },
      subtextStyle: { color: '#8c96a6', fontSize: 11 },
    },
    legend: {
      textStyle: { color: '#5c687a', fontSize: 11.5 },
      itemWidth: 10,
      itemHeight: 10,
      itemGap: 14,
      icon: 'roundRect',
    },
    tooltip: {
      backgroundColor: 'rgba(255, 255, 255, 0.96)',
      borderColor: '#e5eaf2',
      borderWidth: 1,
      padding: [8, 12],
      textStyle: { color: '#333b48', fontSize: 12 },
      extraCssText:
        'box-shadow: 0 12px 30px -14px rgba(15, 23, 42, 0.35); border-radius: 8px;',
    },
    categoryAxis: {
      axisLine: { lineStyle: { color: '#d8dfea' } },
      axisTick: { show: false },
      axisLabel: { color: '#7a8798', fontSize: 11 },
      splitLine: { show: false },
    },
    valueAxis: {
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: { color: '#7a8798', fontSize: 11 },
      splitLine: { lineStyle: { color: '#eef1f6' } },
    },
    line: {
      smooth: true,
      symbolSize: 5,
      lineStyle: { width: 2.2 },
    },
    bar: {
      barMaxWidth: 18,
      itemStyle: { borderRadius: [4, 4, 0, 0] },
    },
    pie: {
      itemStyle: { borderColor: '#fff', borderWidth: 2 },
    },
  })
}
