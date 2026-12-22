import { computed, onMounted, ref, watch } from 'vue'
import { listVisualRegionOptions } from '@/api/visualization'
import { useAuthStore } from '@/stores/auth'
import type { VisualRegion } from '@/types/visualization'

/** 标准区域下拉项：同时携带默认路线，便于选中区域后自动带出 */
export interface VisualRegionOption {
  regionId: number
  regionName: string
  road: string | null
}

/**
 * 跨模块标准区域选项：区域与路线候选项统一从一张图区域坐标读取。
 * 按当前机构 scopeVersion 自动刷新，普通业务角色仅需登录即可读取。
 */
export function useVisualRegions() {
  const authStore = useAuthStore()
  const regions = ref<VisualRegion[]>([])
  const loading = ref(false)

  async function loadRegions() {
    loading.value = true
    try {
      regions.value = await listVisualRegionOptions()
    } catch {
      regions.value = []
    } finally {
      loading.value = false
    }
  }

  watch(
    () => authStore.scopeVersion,
    () => {
      void loadRegions()
    },
  )

  onMounted(() => {
    void loadRegions()
  })

  /** 区域候选：同名区域已由后端按「本机构 > 下级 > 全省通用」去重 */
  const regionOptions = computed<VisualRegionOption[]>(() =>
    regions.value
      .filter((item) => item.regionName)
      .map((item) => ({
        regionId: item.regionId,
        regionName: item.regionName,
        road: item.road,
      })),
  )

  /** 路线候选：区域默认路线去重，供路线下拉直接选择 */
  const roadOptions = computed<string[]>(() => {
    const names = new Set<string>()
    regions.value.forEach((item) => {
      const road = (item.road || '').trim()
      if (road) names.add(road)
    })
    return [...names]
  })

  return { regions, regionOptions, roadOptions, loading, loadRegions }
}
