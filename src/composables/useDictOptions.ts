import { reactive, ref } from 'vue'
import { getDictOptions } from '@/api/system'
import type { DictData } from '@/types/system'

export interface DictOption {
  label: string
  value: string
}

/** 兜底默认选项：离线/单测或字典暂未配置时仍可正常下拉，不阻断页面 */
const DEFAULT_DICT_VALUES: Record<string, string[]> = {
  // 事件类别 15 项：4 类预置标准模板对应类别排最前 4 位
  emg_event_type: [
    '恶劣天气',
    '交通事故',
    '施工养护',
    '大型活动',
    '水毁灾害',
    '危险货物运输',
    '隧道事故',
    '桥梁事故',
    '重点物资运输',
    '枢纽人员疏散',
    '公共卫生事件',
    '社会安全事件',
    '交通拥堵',
    '设施故障',
    '其他',
  ],
  emg_plan_category: ['总体预案', '专项预案', '现场处置方案'],
  emg_event_level: ['Ⅰ级', 'Ⅱ级', 'Ⅲ级', 'Ⅳ级'],
  emg_impact_degree: ['严重', '较严重', '一般'],
  emg_impact_scope: ['全网级', '区域级', '路段级', '点位级'],
  emg_road_direction: ['双向', '上行', '下行', '单向'],
  emg_rescue_post: [
    '现场指挥员',
    '抢险队员',
    '通信保障员',
    '急救医生',
    '驾驶员',
    '后台调度员',
    '技术专家',
    '清障操作员',
  ],
  emg_team_tech_level: ['一级', '二级', '三级', '专业级'],
  emg_driver_license_type: ['A1', 'A2', 'A3', 'B1', 'B2', 'C1', 'C2'],
  emg_driver_skill_type: ['客运疏散', '应急物资货运', '危化品运输', '大件平板托运', '恶劣天气及山区驾驶'],
  emg_transport_vehicle_type: [
    '大型应急客车',
    '固定班线旅游客车',
    '厢式物资运输车',
    '重型平板运输车',
    '高栏物资运输车',
    '冷链应急车',
  ],
  emg_material_unit: ['袋', '箱', '台', '套', '个', '部', '根', '副', '卷', '吨', '件'],
  emg_warehouse_type: ['综合仓库', '物资储备库', '设备库', '危化品库', '前置保障点'],
  emg_transfer_logistics: ['自有车辆', '应急运力调度', '外部物流', '快递专车'],
  emg_duty_doc_category: ['通知公告', '会议纪要', '应急指令', '工作简报', '请示报告', '函件'],
  emg_weather_warning_type: ['暴雨', '暴雪', '大雾', '道路结冰', '大风', '雷电', '高温', '沙尘暴'],
  emg_weather_warning_level: ['蓝色预警', '黄色预警', '橙色预警', '红色预警'],
}

/** 轻量内存缓存：同一次会话内同一字典只请求一次 */
const cache = new Map<string, DictOption[]>()
/** 进行中的请求：按字典类型登记，避免并发重复拉取 */
const pending = new Map<string, Promise<DictOption[]>>()

function fallbackOptions(type: string): DictOption[] {
  return (DEFAULT_DICT_VALUES[type] ?? []).map((value) => ({ label: value, value }))
}

function toOptions(list: DictData[] | undefined): DictOption[] {
  if (!list?.length) return []
  return list
    .filter((item) => item.dictValue)
    .map((item) => ({ label: item.dictLabel || item.dictValue, value: item.dictValue }))
}

function resolveOptions(type: string, map: Record<string, DictData[]> | undefined): DictOption[] {
  const options = toOptions(map?.[type])
  return options.length ? options : fallbackOptions(type)
}

/** 读取某类字典的候选值列表（优先已缓存字典项，未加载时回落兜底默认值） */
export function dictValues(type: string): string[] {
  return (cache.get(type) ?? fallbackOptions(type)).map((item) => item.value)
}

export function clearDictOptionsCache() {
  cache.clear()
  pending.clear()
}

/**
 * 字典批量加载：返回响应式字典选项表与加载方法。
 * 页面初始化时调用 loadDictOptions()，离线或接口异常自动回落兜底默认值。
 */
export function useDictOptions(dictTypes: string[]) {
  const dictOptions = reactive<Record<string, DictOption[]>>({})
  for (const type of dictTypes) {
    dictOptions[type] = cache.get(type) ?? fallbackOptions(type)
  }
  const loading = ref(false)

  async function loadDictOptions() {
    loading.value = true
    try {
      const uniqueTypes = [...new Set(dictTypes)]
      const missingTypes = uniqueTypes.filter((type) => !cache.has(type) && !pending.has(type))
      if (missingTypes.length) {
        const batchTask = getDictOptions(missingTypes)
          .then((map) => {
            const result = new Map<string, DictOption[]>()
            for (const type of missingTypes) {
              const options = resolveOptions(type, map)
              cache.set(type, options)
              result.set(type, options)
            }
            return result
          })
          .catch(() => {
            const result = new Map<string, DictOption[]>()
            for (const type of missingTypes) {
              result.set(type, fallbackOptions(type))
            }
            return result
          })
          .finally(() => {
            for (const type of missingTypes) {
              pending.delete(type)
            }
          })
        for (const type of missingTypes) {
          pending.set(
            type,
            batchTask.then((result) => result.get(type) ?? fallbackOptions(type)),
          )
        }
      }
      const entries = await Promise.all(
        uniqueTypes.map(async (type) => {
          const cached = cache.get(type)
          if (cached) return [type, cached] as const
          const running = pending.get(type)
          if (running) return [type, await running] as const
          return [type, fallbackOptions(type)] as const
        }),
      )
      for (const [type, options] of entries) {
        dictOptions[type] = options
      }
    } finally {
      loading.value = false
    }
  }

  return { dictOptions, loading, loadDictOptions }
}
