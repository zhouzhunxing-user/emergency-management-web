import type { PlanVariable } from '@/types/plan'

const SCENARIO_PARAMS: Record<string, PlanVariable[]> = {
  恶劣天气: [
    { name: '预警等级机制', value: '蓝/黄/橙/红四级联动响应' },
    { name: '路段封闭方案', value: '收费站入口限行+主线枢纽分流' },
    { name: '区域交通诱导方案', value: '跨路段情报板联动+导航平台同步推送' },
    { name: '双向反馈要求', value: '每30分钟上报路面状态与滞留车辆数' },
  ],
  交通事故: [
    { name: '事故预案区域', value: '事故点上游2公里至下游500米管控区' },
    { name: '事故路段', value: '按实际桩号区间填写' },
    { name: '事故专用车道', value: '应急车道全程管控为救援专用通道' },
    { name: '临时管制措施', value: '压缩受阻车道、必要时主线间断放行或收费站分流' },
  ],
  施工养护: [
    { name: '施工路段', value: '按涉路施工许可桩号范围填写' },
    { name: '施工影响范围', value: '作业区上游3公里缓行影响带' },
    { name: '公路占用与车道关闭方案', value: '单幅封闭行车道、保留超车道通行，高峰期暂停占道' },
  ],
  大型活动: [
    { name: '大型活动区域', value: '活动核心场馆及周边5公里路网' },
    { name: '影响范围', value: '关联高速收费站、连接线及周边主干道' },
    { name: '封闭路段', value: '按公安交管通告明确的管制路段填写' },
    { name: '周边临时交通干预措施', value: '外围远端分流、潮汐车道开启、货车限时绕行' },
  ],
}

export const SUPPORTED_SCENARIO_TYPES = Object.keys(SCENARIO_PARAMS)

/**
 * 按事件类别返回典型场景推荐参数变量列表（深拷贝，避免外部修改污染常量）。
 */
export function getScenarioParams(eventType?: string): PlanVariable[] {
  const key = (eventType || '').trim()
  const list = SCENARIO_PARAMS[key]
  if (!list) return []
  return list.map((item) => ({ ...item }))
}

/**
 * 将场景推荐参数合并到既有变量列表，不覆盖已有同名变量。
 */
export function mergeScenarioParams(
  existing: PlanVariable[],
  eventType?: string,
): {
  merged: PlanVariable[]
  addedCount: number
} {
  const recommended = getScenarioParams(eventType)
  if (!recommended.length) {
    return { merged: existing, addedCount: 0 }
  }
  const existingNames = new Set(existing.map((v) => (v.name || '').trim()).filter(Boolean))
  const toAdd = recommended.filter((v) => !existingNames.has(v.name.trim()))
  return {
    merged: [...existing, ...toAdd],
    addedCount: toAdd.length,
  }
}
