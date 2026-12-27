<script setup lang="ts">
/* eslint-disable @typescript-eslint/no-explicit-any */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Aim, FullScreen, Minus, Plus } from '@element-plus/icons-vue'
import {
  computeRingsBounds,
  extractOutlineRings,
  findCityByLngLat,
  indexCityGeometries,
  parseAmapLngLat,
  solveMercatorFitView,
  toAmapAvoidPadding,
  type GeoBounds,
  type IndexedCityGeometry,
} from '@/utils/mapGeo'
import type { BaseMapMarker } from '@/types/visualization'

export interface MapCityInfo {
  sub?: string
  meta?: string
  level?: 'high' | 'mid' | 'low' | 'none'
}

export interface MapHeatPoint {
  lng: number
  lat: number
  value: number
  level?: string
}

const DEFAULT_AMAP3D_CDN_BASE = 'https://a.amap.com/yunjing/static/web/amap3d/v1.0.0'
const DEFAULT_CENTER: [number, number] = [115.7, 39.1]
const DEFAULT_ZOOM = 6.8
const DEFAULT_3D_PITCH = -60
const MIN_ZOOM = 5
const MAX_ZOOM = 17
const MIN_ZOOM_DISTANCE = 600
const MAX_ZOOM_DISTANCE = 3_500_000
const AMAP_TILE_SUBDOMAINS = ['1', '2', '3', '4']
/** 高德桌面端标准浅色电子地图（style=8&scale=1：字号比例精致克制，适配政企桌面大屏，显式 HTTPS） */
const AMAP_RASTER_URL =
  'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}'
/** 高德卫星影像底图 */
const AMAP_SATELLITE_URL =
  'https://webst0{s}.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}'
/** 高德卫星图叠加路网与中文标注 */
const AMAP_ROADNET_URL =
  'https://wprd0{s}.is.autonavi.com/appmaptile?x={x}&y={y}&z={z}&lang=zh_cn&size=1&scl=1&style=8&ltype=11'

const props = withDefaults(
  defineProps<{
    markers?: BaseMapMarker[]
    theme?: 'light' | 'dark'
    height?: string
    showLabels?: boolean
    fitOnRender?: boolean
    cityInfo?: Record<string, MapCityInfo>
    activeCity?: string
    activeMarkerId?: string
    showHeat?: boolean
    heatPoints?: MapHeatPoint[]
    customControls?: boolean
    /** 适配浮层留白：[上, 右, 下, 左] */
    fitPadding?: [number, number, number, number]
    /** 选点模式：十字准星并回调点击坐标 */
    pickCoordinate?: boolean
    /** 默认视图模式 */
    defaultViewMode?: '2D' | '3D'
    /** 默认底图样式：标准电子地图 | 卫星影像+路网 */
    defaultBaseMap?: 'raster' | 'satellite'
    /** 是否显示 2D/3D 与 电子/卫星 切换控件 */
    showModeControls?: boolean
  }>(),
  {
    markers: () => [],
    theme: 'light',
    height: '520px',
    showLabels: true,
    fitOnRender: false,
    cityInfo: () => ({}),
    activeCity: '',
    activeMarkerId: '',
    showHeat: false,
    heatPoints: () => [],
    customControls: true,
    fitPadding: () => [24, 24, 24, 24],
    pickCoordinate: false,
    defaultViewMode: '2D',
    defaultBaseMap: 'raster',
    showModeControls: true,
  },
)

const emit = defineEmits<{
  select: [marker: BaseMapMarker]
  'select-city': [city: string]
  pick: [coords: { lng: number; lat: number }]
  ready: []
}>()

const stage = ref<HTMLDivElement | null>(null)
const container = ref<HTMLDivElement | null>(null)
const error = ref('')
const ready = ref(false)
const fullscreen = ref(false)
const currentViewMode = ref<'2D' | '3D'>(props.defaultViewMode)
const currentBaseMap = ref<'raster' | 'satellite'>(props.defaultBaseMap)

const hoverTip = ref<{
  visible: boolean
  source: '' | 'marker' | 'city'
  html: string
  x: number
  y: number
}>({
  visible: false,
  source: '',
  html: '',
  x: 0,
  y: 0,
})

const hoverTipStyle = computed(() => ({
  left: `${hoverTip.value.x}px`,
  top: `${hoverTip.value.y}px`,
}))

let map: any = null
let amap3d: any = null
let resizeObserver: ResizeObserver | null = null
let userInteracted = false
/** 组件卸载守卫：异步加载完成后不再初始化地图，避免对已销毁实例操作 */
let disposed = false
/** 已绑定交互事件的视口元素，卸载时逐一移除监听 */
let viewportEl: HTMLDivElement | null = null
let fitTimer: number | undefined
let fullscreenTimer: number | undefined
let morphTimer: number | undefined

let baseLayers: any[] = []
let provinceOverlays: any[] = []
let provinceBounds: GeoBounds | null = null
let markerInstances: any[] = []
let heatLayer: any = null
let scaleControl: any = null
const cityOverlayMap = new Map<string, any[]>()
let indexedCities: IndexedCityGeometry[] = []
let hoveredCity = ''
let hoveringMarker = false

const RISK_STYLE = {
  light: {
    high: { color: '#e5484d', alpha: 0.22, stroke: '#dc5a52' },
    mid: { color: '#f59e0b', alpha: 0.20, stroke: '#d98b2b' },
    low: { color: '#2f9e7a', alpha: 0.18, stroke: '#2f9e7a' },
    none: { color: '#94a3b8', alpha: 0.02, stroke: '#cbd5e1' },
  },
  dark: {
    high: { color: '#e5484d', alpha: 0.34, stroke: '#f87171' },
    mid: { color: '#f59e0b', alpha: 0.30, stroke: '#fbbf24' },
    low: { color: '#2f9e7a', alpha: 0.26, stroke: '#34d399' },
    none: { color: '#38bdf8', alpha: 0.04, stroke: '#38bdf8' },
  },
}

const PROVINCE_STROKE = {
  raster: '#3b82f6',
  satellite: '#7fd4ff',
}

function getCdnBase(): string {
  const custom = (import.meta.env.VITE_AMAP3D_CDN_BASE || '').trim().replace(/\/+$/, '')
  return custom || DEFAULT_AMAP3D_CDN_BASE
}

onMounted(async () => {
  try {
    await loadAssets()
    if (disposed) return
    amap3d = window.AMap3D
    const el = container.value
    if (!amap3d?.Map || !el) {
      error.value = '地图引擎未就绪，请刷新重试'
      return
    }
    initMap(el)
    viewportEl = el
    ready.value = true
    renderProvinceOutline()
    syncCityPolygons()
    renderMarkers()
    renderHeat()
    emit('ready')
    el.addEventListener('mousedown', markInteract)
    el.addEventListener('wheel', markInteract, { passive: true })
    el.addEventListener('touchstart', markInteract, { passive: true })
    document.addEventListener('fullscreenchange', onFullscreenChange)
    if (window.ResizeObserver) {
      resizeObserver = new globalThis.ResizeObserver(() => {
        map?.getViewer()?.resize?.()
        if (!userInteracted) fit()
      })
      resizeObserver.observe(el)
    }
    if (props.fitOnRender) {
      fit()
      fitTimer = window.setTimeout(() => {
        if (disposed) return
        map?.getViewer()?.resize?.()
        if (!userInteracted) fit()
      }, 120)
    }
  } catch {
    if (!disposed) error.value = '地图服务加载失败，请检查网络后刷新重试'
  }
})

watch(
  () => props.markers,
  () => renderMarkers(),
  { deep: true },
)

watch(
  () => props.cityInfo,
  () => syncCityPolygons(),
  { deep: true },
)

watch(
  () => props.activeCity,
  () => restyleCityPolygons(),
)

watch(
  () => props.activeMarkerId,
  () => renderMarkers(),
)

watch(
  () => [props.showHeat, props.heatPoints],
  () => renderHeat(),
  { deep: true },
)

watch(
  () => props.theme,
  () => {
    applySceneBackdrop()
    restyleCityPolygons()
  },
)

onBeforeUnmount(() => {
  disposed = true
  document.removeEventListener('fullscreenchange', onFullscreenChange)
  if (fitTimer) window.clearTimeout(fitTimer)
  if (fullscreenTimer) window.clearTimeout(fullscreenTimer)
  if (morphTimer) window.clearTimeout(morphTimer)
  if (viewportEl) {
    viewportEl.removeEventListener('mousedown', markInteract)
    viewportEl.removeEventListener('wheel', markInteract)
    viewportEl.removeEventListener('touchstart', markInteract)
    viewportEl = null
  }
  resizeObserver?.disconnect()
  resizeObserver = null
  hideTooltip()
  if (map) {
    map.off?.('click', onMapClick)
    map.off?.('mousemove', onMapMouseMove)
    map.off?.('camerachange', onCameraChange)
  }
  clearMarkers()
  clearCityPolygons()
  clearProvinceOutline()
  clearHeat()
  clearBaseLayers()
  scaleControl?.remove?.()
  scaleControl = null
  map?.destroy?.()
  map = null
  amap3d = null
  indexedCities = []
})

function markInteract() {
  userInteracted = true
}

function loadAssets() {
  const cdnBase = getCdnBase()
  const cssHref = `${cdnBase}/dist/Widgets/widgets.css`
  const sdkSrc = `${cdnBase}/dist/amap3d.js`

  if (!globalThis.document.querySelector('link[data-amap3d-css]')) {
    const link = globalThis.document.createElement('link')
    link.rel = 'stylesheet'
    link.href = cssHref
    link.dataset.amap3dCss = '1'
    globalThis.document.head.appendChild(link)
  }

  const sdkPromise = window.AMap3D ? Promise.resolve() : loadScript(sdkSrc, 'amap3dSdk', () => Boolean(window.AMap3D))
  // 河北行政区划仅作为可选叠层：加载失败不阻断地图初始化
  const geoPromise = window.HEBEI_GEO
    ? Promise.resolve()
    : loadScript('/map/hebei-geo.js', 'hebeiGeo', () => Boolean(window.HEBEI_GEO)).catch(() => undefined)

  return Promise.all([sdkPromise, geoPromise]).then(() => undefined)
}

function loadScript(src: string, dataKey: string, isLoaded: () => boolean) {
  return new Promise<void>((resolve, reject) => {
    if (isLoaded()) {
      resolve()
      return
    }
    const existing = globalThis.document.querySelector<globalThis.HTMLScriptElement>(
      `script[src="${src}"]`,
    )
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error(`加载失败：${src}`)), { once: true })
      if (isLoaded()) resolve()
      return
    }
    const script = globalThis.document.createElement('script')
    script.src = src
    script.async = true
    script.dataset[dataKey] = '1'
    script.onload = () => resolve()
    script.onerror = () => reject(new Error(`加载失败：${src}`))
    globalThis.document.head.appendChild(script)
  })
}

function createXyzLayer(url: string) {
  const Cesium = amap3d?.Cesium
  // 优先直接构建 Cesium.ImageryLayer 以开启 8x 各向异性过滤，显著改善 3D 俯仰角下文字与路网清晰度
  if (Cesium?.ImageryLayer && Cesium?.UrlTemplateImageryProvider) {
    const providerOptions: Record<string, any> = {
      url,
      subdomains: AMAP_TILE_SUBDOMAINS,
      minimumLevel: 1,
      maximumLevel: 18,
      tileWidth: 256,
      tileHeight: 256,
    }
    if (Cesium.WebMercatorTilingScheme) {
      providerOptions.tilingScheme = new Cesium.WebMercatorTilingScheme()
    }
    return new Cesium.ImageryLayer(new Cesium.UrlTemplateImageryProvider(providerOptions), {
      maximumAnisotropy: 8,
    })
  }
  if (amap3d?.layer?.XyzLayer) {
    return new amap3d.layer.XyzLayer({
      url,
      subdomains: AMAP_TILE_SUBDOMAINS,
      minimumLevel: 1,
      maximumLevel: 18,
    })
  }
  return null
}

function buildBaseLayers(type: 'raster' | 'satellite'): any[] {
  if (type === 'satellite') {
    const layers: any[] = []
    const sat = createXyzLayer(AMAP_SATELLITE_URL)
    if (sat) layers.push(sat)
    const roadNet = createXyzLayer(AMAP_ROADNET_URL)
    if (roadNet) layers.push(roadNet)
    return layers
  }
  const raster = createXyzLayer(AMAP_RASTER_URL)
  return raster ? [raster] : []
}

function applySceneBackdrop() {
  const scene = map?.getViewer?.()?.scene
  const Color = amap3d?.Cesium?.Color
  if (!scene || !Color?.fromCssColorString) return
  const isDarkScene = currentBaseMap.value === 'satellite' || props.theme === 'dark'
  const bg = Color.fromCssColorString(isDarkScene ? '#0b192c' : '#e9eef5')
  if (scene.globe) {
    scene.globe.baseColor = bg
    scene.globe.enableLighting = false
    if ('showGroundAtmosphere' in scene.globe) {
      scene.globe.showGroundAtmosphere = isDarkScene
    }
  }
  scene.backgroundColor = bg
  if (scene.skyBox) {
    scene.skyBox.show = false
  }
  if (scene.skyAtmosphere) {
    scene.skyAtmosphere.show = isDarkScene
  }
}

function applyRenderSharpness() {
  const viewer = map?.getViewer?.()
  if (!viewer) return
  // 对齐设备高分屏 DPR（上限 2x），避免 WebGL 画布被浏览器拉伸发虚
  const dpr = Math.min(Math.max(Number(window.devicePixelRatio) || 1, 1), 2)
  if ('useBrowserRecommendedResolution' in viewer) {
    viewer.useBrowserRecommendedResolution = true
  }
  if ('resolutionScale' in viewer) {
    viewer.resolutionScale = dpr
  }
  const scene = viewer.scene
  if (scene?.globe) {
    // Cesium 内部已执行 l /= pixelRatio（按 CSS 像素判定）；1.15 保证一张图与资源总览
    // 都稳定落在清晰 7 级瓦片上（既不回落到模糊发大的 6 级，也不跳进过小的 8 级）
    scene.globe.maximumScreenSpaceError = 1.15
    scene.globe.tileCacheSize = 200
    scene.globe.preloadAncestors = true
    scene.globe.preloadSiblings = true
  }
  if (scene?.postProcessStages?.fxaa) {
    // 关闭 FXAA 后处理，避免把地图上的细小中文标注抹糊（矢量边界由原生 MSAA 抗锯齿）
    scene.postProcessStages.fxaa.enabled = false
  }
}

function applyStandardCameraInteraction() {
  const viewer = map?.getViewer?.()
  const Cesium = amap3d?.Cesium
  const controller = viewer?.scene?.screenSpaceCameraController
  if (controller) {
    // 限制合理缩放距离：最深到街道/立交级，最远到全国范围（不会滚进马赛克或飞进外太空）
    controller.minimumZoomDistance = MIN_ZOOM_DISTANCE
    controller.maximumZoomDistance = MAX_ZOOM_DISTANCE
    // 调优拖拽与缩放阻尼，贴近高德 Web 地图干脆利落的手感
    controller.inertiaTranslate = 0.72
    controller.inertiaSpin = 0.72
    controller.inertiaZoom = 0.55
    controller.zoomFactor = 3.5
    controller.enableLook = false
    controller.enableCollisionDetection = true
    if (Cesium?.CameraEventType) {
      const { WHEEL, PINCH, RIGHT_DRAG, MIDDLE_DRAG, LEFT_DRAG } = Cesium.CameraEventType
      controller.zoomEventTypes = [WHEEL, PINCH]
      if (Cesium.KeyboardEventModifier) {
        controller.tiltEventTypes = [
          RIGHT_DRAG,
          MIDDLE_DRAG,
          PINCH,
          { eventType: LEFT_DRAG, modifier: Cesium.KeyboardEventModifier.CTRL },
        ]
      }
    }
  }
  // 禁用 Cesium 默认双击锁定 Entity 跟踪视角（否则双击地市会导致地图被锁死拖不动），改为高德标准双击放大
  const handler = viewer?.cesiumWidget?.screenSpaceEventHandler
  const dblClickType = Cesium?.ScreenSpaceEventType?.LEFT_DOUBLE_CLICK
  if (handler && dblClickType !== undefined) {
    handler.removeInputAction?.(dblClickType)
    handler.setInputAction?.(() => {
      if (props.pickCoordinate) return
      userInteracted = true
      zoomIn()
    }, dblClickType)
  }
}

function initMap(el: HTMLDivElement) {
  const is2D = currentViewMode.value === '2D'
  const initialLayers = buildBaseLayers(currentBaseMap.value)
  map = new amap3d.Map(el, {
    center: DEFAULT_CENTER,
    zoom: DEFAULT_ZOOM,
    viewMode: currentViewMode.value,
    pitch: is2D ? -90 : DEFAULT_3D_PITCH,
    terrain: null,
    baseLayer: initialLayers[0] || false,
  })

  baseLayers = []
  if (initialLayers[0]) {
    baseLayers.push(initialLayers[0])
  }
  const imageryLayers = map.getViewer?.()?.imageryLayers
  for (let i = 1; i < initialLayers.length; i += 1) {
    if (imageryLayers?.add) {
      imageryLayers.add(initialLayers[i])
    } else {
      initialLayers[i]?.addTo?.(map)
    }
    baseLayers.push(initialLayers[i])
  }

  applyRenderSharpness()
  applySceneBackdrop()
  applyStandardCameraInteraction()

  if (amap3d.control?.Scale) {
    scaleControl = new amap3d.control.Scale()
    map.addControl?.(scaleControl)
  }

  if (window.HEBEI_GEO?.features?.length) {
    indexedCities = indexCityGeometries(window.HEBEI_GEO.features)
  }

  map.on?.('click', onMapClick)
  map.on?.('mousemove', onMapMouseMove)
  map.on?.('camerachange', onCameraChange)
}

function clearBaseLayers() {
  const imageryLayers = map?.getViewer?.()?.imageryLayers
  for (const layer of baseLayers) {
    if (imageryLayers?.remove) {
      imageryLayers.remove(layer, true)
    } else {
      layer?.remove?.()
    }
  }
  baseLayers = []
}

function applyBaseMap(type: 'raster' | 'satellite') {
  if (!map) return
  clearBaseLayers()
  const imageryLayers = map.getViewer?.()?.imageryLayers
  const nextLayers = buildBaseLayers(type)
  for (const layer of nextLayers) {
    if (imageryLayers?.add) {
      imageryLayers.add(layer)
    } else {
      layer?.addTo?.(map)
    }
    baseLayers.push(layer)
  }
  currentBaseMap.value = type
  applySceneBackdrop()
  restyleProvinceOutline()
  restyleCityPolygons()
  map.getViewer?.()?.scene?.requestRender?.()
}

function setBaseMap(type: 'raster' | 'satellite') {
  if (type === currentBaseMap.value) return
  applyBaseMap(type)
}

function toggleBaseMap() {
  setBaseMap(currentBaseMap.value === 'raster' ? 'satellite' : 'raster')
}

function setViewMode(mode: '2D' | '3D') {
  if (mode === currentViewMode.value || !map || !amap3d) return
  const viewer = map.getViewer?.()
  const scene = viewer?.scene
  const Cesium = amap3d.Cesium
  if (scene && Cesium?.SceneMode && scene.mode === Cesium.SceneMode.MORPHING) return

  currentViewMode.value = mode
  hideTooltip()

  if (mode === '2D') {
    scene?.morphTo2D?.(0.45)
  } else {
    scene?.morphTo3D?.(0.45)
    if (morphTimer) window.clearTimeout(morphTimer)
    morphTimer = window.setTimeout(() => {
      if (disposed || !map || currentViewMode.value !== '3D') return
      const curViewer = map.getViewer?.()
      const center = map.getCenter?.()
      const zoom = map.getZoom?.()
      if (curViewer?.camera && Cesium?.Math && Array.isArray(center)) {
        // 切回 3D 后恢复温和俯仰角，保留当前中心与缩放
        const heading = curViewer.camera.heading || 0
        const pitchRad = Cesium.Math.toRadians(DEFAULT_3D_PITCH)
        if (typeof map._zoomToHeight === 'function' && typeof map._lookAtTarget === 'function') {
          const height = map._zoomToHeight(zoom || DEFAULT_ZOOM, Cesium.Math.toRadians(center[1]), pitchRad)
          map._lookAtTarget(center, height, heading, pitchRad)
        }
      }
    }, 520)
  }

  if (heatLayer) {
    try {
      heatLayer.setHeightScale?.(mode === '3D' ? 18000 : 0)
      heatLayer.setLighting?.(mode === '3D')
    } catch {
      // 视角动画切换期间忽略热力层瞬态异常
    }
  }
}

function toggleViewMode() {
  setViewMode(currentViewMode.value === '3D' ? '2D' : '3D')
}

function clearProvinceOutline() {
  for (const line of provinceOverlays) {
    line?.remove?.()
  }
  provinceOverlays = []
  provinceBounds = null
}

function renderProvinceOutline() {
  clearProvinceOutline()
  if (!map || !amap3d?.overlay?.Polyline || !window.HEBEI_GEO?.province) return
  const rings = extractOutlineRings(window.HEBEI_GEO.province)
  provinceBounds = computeRingsBounds(rings)
  const color = PROVINCE_STROKE[currentBaseMap.value]
  for (const ring of rings) {
    const polyline = new amap3d.overlay.Polyline({
      positions: ring,
      style: {
        color,
        width: 2,
        clampToGround: true,
        zIndex: 10,
      },
    })
    polyline.addTo(map)
    provinceOverlays.push(polyline)
  }
}

function restyleProvinceOutline() {
  if (!provinceOverlays.length) return
  const color = PROVINCE_STROKE[currentBaseMap.value]
  for (const line of provinceOverlays) {
    line?.setStyle?.({ color, width: 2, clampToGround: true, zIndex: 10 })
  }
}

function hasCityOverlay(): boolean {
  return Object.keys(props.cityInfo || {}).length > 0
}

function cityStyleFor(name: string, hovered = false) {
  const level = props.cityInfo?.[name]?.level || 'none'
  const paletteKey = currentBaseMap.value === 'satellite' || props.theme === 'dark' ? 'dark' : 'light'
  const risk = RISK_STYLE[paletteKey][level] || RISK_STYLE[paletteKey].none
  const active = props.activeCity === name
  const dim = Boolean(props.activeCity) && !active
  if (hovered && !active) {
    return {
      fill: true,
      material: paletteKey === 'dark' ? '#38bdf8' : '#2563eb',
      opacity: paletteKey === 'dark' ? 0.22 : 0.1,
      outline: true,
      outlineColor: paletteKey === 'dark' ? '#7fd4ff' : '#3b82f6',
      outlineWidth: 1.5,
      zIndex: 5,
    }
  }
  const opacity = dim ? Number((risk.alpha * 0.55).toFixed(2)) : risk.alpha
  return {
    fill: true,
    material: risk.color,
    opacity,
    outline: true,
    outlineColor: active ? (paletteKey === 'dark' ? '#7fd4ff' : '#2563eb') : risk.stroke,
    outlineWidth: active ? 2 : 1,
    zIndex: active ? 6 : 2,
  }
}

function clearCityPolygons() {
  cityOverlayMap.forEach((polys) => {
    for (const poly of polys) poly?.remove?.()
  })
  cityOverlayMap.clear()
  hoveredCity = ''
  hideTooltip('city')
}

function syncCityPolygons() {
  if (!ready.value || !map || !amap3d?.overlay?.Polygon) return
  if (!hasCityOverlay()) {
    clearCityPolygons()
    return
  }
  if (!cityOverlayMap.size && indexedCities.length) {
    for (const city of indexedCities) {
      const overlays: any[] = []
      const style = cityStyleFor(city.name)
      for (const part of city.parts) {
        const polygon = new amap3d.overlay.Polygon({
          positions: part.outer,
          holes: part.holes,
          style,
        })
        polygon.addTo(map)
        overlays.push(polygon)
      }
      cityOverlayMap.set(city.name, overlays)
    }
    return
  }
  restyleCityPolygons()
}

function restyleCityPolygons() {
  if (!cityOverlayMap.size) return
  cityOverlayMap.forEach((polys, name) => {
    const style = cityStyleFor(name, name === hoveredCity)
    for (const poly of polys) {
      poly?.setStyle?.(style)
    }
  })
}

function setCityHover(name: string) {
  if (hoveredCity === name) return
  const prev = hoveredCity
  hoveredCity = name
  if (prev) {
    const prevPolys = cityOverlayMap.get(prev)
    if (prevPolys) {
      const style = cityStyleFor(prev, false)
      for (const poly of prevPolys) poly?.setStyle?.(style)
    }
  }
  if (name) {
    const nextPolys = cityOverlayMap.get(name)
    if (nextPolys) {
      const style = cityStyleFor(name, true)
      for (const poly of nextPolys) poly?.setStyle?.(style)
    }
  }
}

function onMapClick(event: any) {
  const pos = parseAmapLngLat(event?.lnglat)
  if (!pos) return
  if (props.pickCoordinate) {
    emit('pick', {
      lng: Number(pos.lng.toFixed(6)),
      lat: Number(pos.lat.toFixed(6)),
    })
    return
  }
  if (!hasCityOverlay() || !indexedCities.length) return
  const hitCity = findCityByLngLat(indexedCities, pos.lng, pos.lat)
  if (hitCity) {
    emit('select-city', hitCity)
  }
}

function onMapMouseMove(event: any) {
  if (props.pickCoordinate || hoveringMarker || !hasCityOverlay() || !indexedCities.length) {
    if (hoveredCity) {
      setCityHover('')
      hideTooltip('city')
    }
    return
  }
  const pos = parseAmapLngLat(event?.lnglat)
  if (!pos) {
    if (hoveredCity) {
      setCityHover('')
      hideTooltip('city')
    }
    return
  }
  const hitCity = findCityByLngLat(indexedCities, pos.lng, pos.lat)
  if (!hitCity) {
    if (hoveredCity) {
      setCityHover('')
      hideTooltip('city')
    }
    return
  }
  setCityHover(hitCity)
  const px = event?.pixel
  if (px && Number.isFinite(px.x) && Number.isFinite(px.y)) {
    showTooltipAt('city', cityTooltip(hitCity), Number(px.x), Number(px.y) - 14)
  }
}

function onCameraChange() {
  hideTooltip()
}

function clearMarkers() {
  for (const instance of markerInstances) {
    instance?.remove?.()
  }
  markerInstances = []
  hoveringMarker = false
  hideTooltip('marker')
}

function renderMarkers() {
  if (!ready.value || !map || !amap3d?.overlay?.Marker) return
  clearMarkers()
  for (const marker of props.markers) {
    const lng = Number(marker.lng)
    const lat = Number(marker.lat)
    if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue
    const color = marker.color || '#1668e3'
    let html: string
    if (marker.shape === 'pin') {
      html = marker.html || defaultPin(marker, color)
    } else if (marker.shape === 'bubble') {
      const size = marker.size || 30
      const active =
        Boolean(props.activeMarkerId) && String(marker.id) === String(props.activeMarkerId)
      html =
        `<span class="atlas-bubble${active ? ' is-active' : ''}" style="--c:${color};width:${size}px;height:${size}px">` +
        `<b>${escapeHtml(marker.label || '')}</b></span>`
    } else {
      html =
        `<span class="atlas-event${marker.pulse ? ' is-pulse' : ''}" style="--c:${color}">` +
        '<i></i></span>'
    }

    const instance = new amap3d.overlay.Marker({
      position: [lng, lat, 0],
      style: {
        html: `<div class="amap3d-marker-wrap">${html}</div>`,
        anchor: 'center',
      },
    })
    instance.on?.('click', () => emit('select', marker))
    instance.on?.('mouseover', () => {
      hoveringMarker = true
      setCityHover('')
      showMarkerTooltip(instance, marker)
    })
    instance.on?.('mouseout', () => {
      hoveringMarker = false
      hideTooltip('marker')
    })
    instance.addTo(map)
    markerInstances.push(instance)
  }
}

function clearHeat() {
  heatLayer?.remove?.()
  heatLayer = null
}

function renderHeat() {
  clearHeat()
  if (!ready.value || !map || !props.showHeat || !props.heatPoints.length) return
  if (!amap3d?.visual?.GeoJSONSource || !amap3d?.visual?.HeatMapLayer) return
  const features = props.heatPoints
    .filter((p) => Number.isFinite(Number(p.lng)) && Number.isFinite(Number(p.lat)))
    .map((p) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [Number(p.lng), Number(p.lat)],
      },
      properties: {
        weight: Math.max(1, Number(p.value) || 1),
      },
    }))
  if (!features.length) return
  try {
    const source = new amap3d.visual.GeoJSONSource({
      data: {
        type: 'FeatureCollection',
        features,
      },
    })
    heatLayer = new amap3d.visual.HeatMapLayer({
      source,
      weightField: 'weight',
      style: {
        radius: 36000,
        resolution: 256,
        surfaceResolution: 192,
        max: 'auto',
        scaleMode: 'sqrt',
        heightScale: currentViewMode.value === '3D' ? 18000 : 0,
        lighting: currentViewMode.value === '3D',
        opacity: 0.78,
        colorStops: [
          { stop: 0.0, color: '#22c55e' },
          { stop: 0.45, color: '#facc15' },
          { stop: 0.75, color: '#f97316' },
          { stop: 1.0, color: '#ef4444' },
        ],
      },
    })
    heatLayer.addTo(map)
  } catch {
    heatLayer = null
  }
}

function showMarkerTooltip(instance: any, marker: BaseMapMarker) {
  const html = marker.tooltipHtml || defaultTooltip(marker)
  if (!html) return
  const stageEl = stage.value
  const markerEl = instance.getHtmlElement?.() as globalThis.HTMLElement | null | undefined
  if (stageEl && markerEl) {
    const stageRect = stageEl.getBoundingClientRect()
    const rect = markerEl.getBoundingClientRect()
    const x = rect.left - stageRect.left + rect.width / 2
    const y = rect.top - stageRect.top - 10
    showTooltipAt('marker', html, x, y)
  }
}

function showTooltipAt(source: 'marker' | 'city', html: string, rawX: number, rawY: number) {
  const stageEl = stage.value
  let x = rawX
  let y = rawY
  if (stageEl) {
    const w = stageEl.clientWidth || 600
    const h = stageEl.clientHeight || 400
    x = Math.max(96, Math.min(w - 96, x))
    y = Math.max(56, Math.min(h - 16, y))
  }
  hoverTip.value = { visible: true, source, html, x, y }
}

function hideTooltip(source?: 'marker' | 'city') {
  if (source && hoverTip.value.source !== source) return
  if (!hoverTip.value.visible) return
  hoverTip.value = { visible: false, source: '', html: '', x: 0, y: 0 }
}

function cityTooltip(name: string) {
  const info = props.cityInfo?.[name]
  if (!info) {
    return `<div class="bm-tip__title">${escapeHtml(name)}</div>`
  }
  const level = info.level || 'none'
  return (
    `<div class="bm-tip__title">${escapeHtml(name)}</div>` +
    (info.sub ? `<div class="bm-tip__sub">${escapeHtml(info.sub)}</div>` : '') +
    (info.meta
      ? `<div class="bm-tip__meta"><i class="atlas-dot atlas-dot--${level}"></i>${escapeHtml(info.meta)}</div>`
      : '')
  )
}

function defaultPin(marker: BaseMapMarker, color: string) {
  const text = escapeHtml((marker.label || '·').slice(0, 1))
  return (
    `<span class="bm-pin" style="--bm-color:${color}">` +
    '<span class="bm-pin__pulse"></span>' +
    `<span class="bm-pin__dot">${text}</span>` +
    '</span>'
  )
}

function defaultTooltip(marker: BaseMapMarker) {
  if (!marker.label && !marker.sub && !marker.meta) return ''
  return (
    (marker.label ? `<div class="bm-tip__title">${escapeHtml(marker.label)}</div>` : '') +
    (marker.sub ? `<div class="bm-tip__sub">${escapeHtml(marker.sub)}</div>` : '') +
    (marker.meta ? `<div class="bm-tip__meta">${escapeHtml(marker.meta)}</div>` : '')
  )
}

function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function fitBounds2D(bounds: GeoBounds, maxZoom: number, immediately: boolean): boolean {
  if (!map || currentViewMode.value !== '2D') return false
  const el = container.value
  const viewer = map.getViewer?.()
  const Cesium = amap3d?.Cesium
  if (!el || !viewer?.camera || !Cesium?.Cartesian3?.fromDegrees) return false
  const width = el.clientWidth || viewer.scene?.canvas?.clientWidth || 0
  const height = el.clientHeight || viewer.scene?.canvas?.clientHeight || 0
  if (width < 100 || height < 100) return false
  const solved = solveMercatorFitView(bounds, width, height, props.fitPadding, maxZoom, MIN_ZOOM)
  const destination = Cesium.Cartesian3.fromDegrees(solved.center[0], solved.center[1], solved.height2D)
  const orientation = { heading: 0, pitch: -Math.PI / 2, roll: 0 }
  if (immediately) {
    viewer.camera.setView?.({ destination, orientation })
  } else if (viewer.camera.flyTo) {
    viewer.camera.flyTo({ destination, orientation, duration: 0.65 })
  } else {
    viewer.camera.setView?.({ destination, orientation })
  }
  return true
}

function markersBounds(): GeoBounds | null {
  const pts: Array<[number, number]> = []
  for (const marker of props.markers) {
    const lng = Number(marker.lng)
    const lat = Number(marker.lat)
    if (Number.isFinite(lng) && Number.isFinite(lat)) pts.push([lng, lat])
  }
  return pts.length ? computeRingsBounds([pts]) : null
}

function fit() {
  if (!map) return
  if (provinceBounds && fitBounds2D(provinceBounds, 8.5, true)) return
  const avoid = toAmapAvoidPadding(props.fitPadding)
  if (provinceOverlays.length) {
    map.setFitView?.(provinceOverlays, true, avoid, 7.2)
    return
  }
  const mBounds = markersBounds()
  if (mBounds && fitBounds2D(mBounds, 10, true)) return
  if (markerInstances.length) {
    map.setFitView?.(markerInstances, true, avoid, 10)
    return
  }
  map.setCenter?.(DEFAULT_CENTER)
  map.setZoom?.(DEFAULT_ZOOM)
}

function flyTo(lng: number, lat: number, zoom = 10) {
  if (!map || !Number.isFinite(lng) || !Number.isFinite(lat)) return
  const clampedZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom))
  const viewer = map.getViewer?.()
  const Cesium = amap3d?.Cesium
  if (
    viewer?.camera?.flyTo &&
    Cesium?.Cartesian3?.fromDegrees &&
    Cesium?.Math?.toRadians &&
    typeof map._zoomToHeight === 'function'
  ) {
    const pitch = currentViewMode.value === '2D' ? -Math.PI / 2 : Cesium.Math.toRadians(DEFAULT_3D_PITCH)
    const height = map._zoomToHeight(clampedZoom, Cesium.Math.toRadians(lat), pitch)
    viewer.camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(lng, lat, height),
      orientation: { heading: 0, pitch, roll: 0 },
      duration: 0.65,
    })
    return
  }
  map.setCenter?.([lng, lat])
  map.setZoom?.(clampedZoom)
}

function focusCity(name: string, zoom = 8.8) {
  if (!map) return
  const city = indexedCities.find((item) => item.name === name)
  if (city?.bounds && fitBounds2D(city.bounds, zoom, false)) return
  const polys = cityOverlayMap.get(name)
  if (polys?.length) {
    map.setFitView?.(polys, false, toAmapAvoidPadding(props.fitPadding), zoom)
    return
  }
  if (city?.center) {
    flyTo(city.center[0], city.center[1], zoom)
  }
}

function resetView() {
  if (!map) return
  if (provinceBounds && fitBounds2D(provinceBounds, 8.5, false)) return
  // 复位时同步归正正北方向，避免 3D 旋转后视野歪斜
  const camera = map.getViewer?.()?.camera
  if (camera && typeof camera.setView === 'function' && camera.heading) {
    camera.setView({ orientation: { heading: 0, pitch: camera.pitch, roll: 0 } })
  }
  const avoid = toAmapAvoidPadding(props.fitPadding)
  if (provinceOverlays.length) {
    map.setFitView?.(provinceOverlays, false, avoid, 7.2)
    return
  }
  flyTo(DEFAULT_CENTER[0], DEFAULT_CENTER[1], DEFAULT_ZOOM)
}

function zoomIn() {
  if (!map) return
  const current = Number(map.getZoom?.()) || DEFAULT_ZOOM
  map.setZoom?.(Math.min(MAX_ZOOM, current + 1))
}

function zoomOut() {
  if (!map) return
  const current = Number(map.getZoom?.()) || DEFAULT_ZOOM
  map.setZoom?.(Math.max(MIN_ZOOM, current - 1))
}

function toggleFullscreen() {
  const el = stage.value
  if (!el) return
  if (document.fullscreenElement === el) {
    void document.exitFullscreen()
  } else {
    void el.requestFullscreen?.()
  }
}

function onFullscreenChange() {
  fullscreen.value = document.fullscreenElement === stage.value
  fullscreenTimer = window.setTimeout(() => {
    map?.getViewer?.()?.resize?.()
    if (!userInteracted) fit()
  }, 80)
}

defineExpose({
  fit,
  flyTo,
  focusCity,
  resetView,
  zoomIn,
  zoomOut,
  toggleFullscreen,
  setViewMode,
  setBaseMap,
})
</script>

<template>
  <div
    ref="stage"
    class="map-canvas"
    :class="[`is-${theme}`, { 'is-fullscreen': fullscreen, 'is-picking': pickCoordinate }]"
  >
    <div ref="container" class="map-canvas__viewport" :style="{ height }" @contextmenu.prevent />
    <div v-if="customControls && ready" class="map-canvas__controls">
      <button type="button" title="放大" aria-label="放大" @click="zoomIn">
        <el-icon><Plus /></el-icon>
      </button>
      <button type="button" title="缩小" aria-label="缩小" @click="zoomOut">
        <el-icon><Minus /></el-icon>
      </button>
      <span class="map-canvas__sep" />
      <button type="button" title="复位视野" aria-label="复位视野" @click="resetView">
        <el-icon><Aim /></el-icon>
      </button>
      <button
        type="button"
        :title="fullscreen ? '退出全屏' : '全屏查看'"
        aria-label="全屏查看"
        @click="toggleFullscreen"
      >
        <el-icon><FullScreen /></el-icon>
      </button>
      <template v-if="showModeControls">
        <span class="map-canvas__sep" />
        <button
          type="button"
          class="map-canvas__text-btn"
          :class="{ 'is-active': currentViewMode === '3D' }"
          :title="currentViewMode === '3D' ? '切换为 2D 平面视角' : '切换为 3D 立体视角'"
          aria-label="切换二三维视角"
          @click="toggleViewMode"
        >
          {{ currentViewMode }}
        </button>
        <button
          type="button"
          class="map-canvas__text-btn"
          :class="{ 'is-active': currentBaseMap === 'satellite' }"
          :title="currentBaseMap === 'raster' ? '切换为卫星影像' : '切换为标准电子地图'"
          aria-label="切换底图图层"
          @click="toggleBaseMap"
        >
          {{ currentBaseMap === 'raster' ? '卫星' : '电子' }}
        </button>
      </template>
    </div>
    <!-- eslint-disable vue/no-v-html -->
    <div
      v-if="hoverTip.visible"
      class="map-canvas__tooltip bm-tip"
      :class="{ 'bm-tip--dark': theme === 'dark' || currentBaseMap === 'satellite' }"
      :style="hoverTipStyle"
      v-html="hoverTip.html"
    />
    <!-- eslint-enable vue/no-v-html -->
    <slot name="overlay" />
    <el-alert v-if="error" :title="error" type="warning" :closable="false" />
    <div v-if="!ready && !error" class="map-canvas__loading">正在加载地图…</div>
  </div>
</template>

<style scoped>
.map-canvas {
  position: relative;
  display: flex;
  height: 100%;
  min-height: 0;
  flex-direction: column;
  overflow: hidden;
  border-radius: inherit;
  isolation: isolate;
}

.map-canvas__viewport {
  position: relative;
  z-index: 1;
  width: 100%;
  flex: 1 1 auto;
  min-height: 0;
}

/* 选点模式：容器与 Cesium 画布统一保持十字准星 */
.map-canvas.is-picking,
.map-canvas.is-picking :deep(canvas) {
  cursor: crosshair;
}

.map-canvas.is-light .map-canvas__viewport {
  background: radial-gradient(120% 90% at 50% 38%, var(--thead) 0%, #e9eef5 72%, #e2e8f1 100%);
}

.map-canvas.is-dark .map-canvas__viewport {
  background: radial-gradient(120% 90% at 50% 30%, #12304a 0%, #0a1e30 60%, #071726 100%);
}

.map-canvas::after {
  position: absolute;
  z-index: 3;
  inset: 0;
  box-shadow: inset 0 0 70px rgb(15 23 42 / 7%);
  content: '';
  pointer-events: none;
}

.map-canvas.is-dark::after {
  box-shadow: inset 0 0 90px rgb(2 10 20 / 65%);
}

.map-canvas__controls {
  position: absolute;
  z-index: 520;
  top: 14px;
  right: 14px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 4px;
  border: 1px solid var(--line-2, var(--line-2));
  border-radius: 10px;
  background: rgb(255 255 255 / 92%);
  box-shadow: 0 10px 28px -16px rgb(15 23 42 / 38%);
  backdrop-filter: blur(8px);
}

.map-canvas__controls button {
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--ink-3, var(--ink-3));
  font-size: 15px;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.map-canvas__controls button:hover {
  background: var(--primary-soft, var(--primary-soft));
  color: var(--primary, var(--primary));
}

.map-canvas__controls .map-canvas__text-btn {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.2px;
}

.map-canvas__controls .map-canvas__text-btn.is-active {
  background: var(--primary-soft, var(--primary-soft));
  color: var(--primary, var(--primary));
}

.map-canvas__sep {
  height: 1px;
  margin: 2px 4px;
  background: var(--line-2, var(--line-2));
}

.map-canvas.is-dark .map-canvas__controls {
  border-color: rgb(56 189 248 / 22%);
  background: rgb(7 28 46 / 86%);
}

.map-canvas.is-dark .map-canvas__controls button {
  color: #a9d8f5;
}

.map-canvas.is-dark .map-canvas__controls button:hover {
  background: rgb(22 70 104 / 85%);
  color: #e6f7ff;
}

.map-canvas.is-dark .map-canvas__sep {
  background: rgb(56 189 248 / 20%);
}

.map-canvas__tooltip {
  position: absolute;
  z-index: 540;
  max-width: 260px;
  transform: translate(-50%, -100%);
  pointer-events: none;
}

.map-canvas__loading {
  position: absolute;
  z-index: 4;
  inset: 0;
  display: grid;
  place-items: center;
  color: var(--ink-4, var(--ink-4));
  font-size: 13px;
  letter-spacing: 1px;
  pointer-events: none;
}

.map-canvas:fullscreen {
  width: 100vw;
  height: 100vh;
  border-radius: 0;
}

.map-canvas:fullscreen .map-canvas__viewport {
  height: 100% !important;
}

@media (max-width: 900px) {
  .map-canvas__viewport {
    height: 400px !important;
  }
}
</style>

<style>
.map-canvas .cesium-viewer,
.map-canvas .cesium-widget,
.map-canvas .cesium-widget canvas {
  width: 100%;
  height: 100%;
  outline: none;
}

.map-canvas .cesium-viewer-bottom {
  display: none;
}

.map-canvas .amap3d-control-scale {
  border: 1px solid rgb(120 140 165 / 35%);
  background: rgb(255 255 255 / 78%) !important;
  color: #5f6f85 !important;
  backdrop-filter: blur(4px);
}

.map-canvas.is-dark .amap3d-control-scale {
  background: rgb(6 24 40 / 72%) !important;
  color: rgb(190 226 250 / 88%) !important;
}

.amap3d-marker-wrap {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.bm-pin {
  position: relative;
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
}

.bm-pin__pulse {
  position: absolute;
  inset: 1px;
  border-radius: 50%;
  background: var(--bm-color);
  opacity: 0.35;
  animation: bm-pulse 2.4s ease-out infinite;
}

.bm-pin__dot {
  position: relative;
  display: grid;
  width: 21px;
  height: 21px;
  place-items: center;
  border: 2px solid rgb(255 255 255 / 88%);
  border-radius: 50%;
  background: var(--bm-color);
  box-shadow: 0 0 12px var(--bm-color);
  color: #04202f;
  font-size: 10px;
  font-weight: 700;
}

@keyframes bm-pulse {
  0% {
    opacity: 0.45;
    transform: scale(0.7);
  }

  70% {
    opacity: 0;
    transform: scale(2.1);
  }

  100% {
    opacity: 0;
    transform: scale(2.1);
  }
}

.atlas-bubble {
  display: grid;
  place-items: center;
  border: 2px solid var(--c);
  border-radius: 50%;
  background: rgb(255 255 255 / 94%);
  box-shadow:
    0 2px 10px rgb(15 23 42 / 16%),
    0 0 0 4px rgb(255 255 255 / 55%);
  color: var(--c);
  font-family: var(--num-font, 'Bahnschrift', 'DIN Alternate', sans-serif);
  font-size: 12px;
  font-weight: 700;
  line-height: 1;
  transition:
    transform 0.15s ease,
    box-shadow 0.15s ease;
}

.atlas-bubble b {
  font-weight: 700;
  line-height: 1;
}

.amap3d-marker-wrap:hover .atlas-bubble {
  transform: scale(1.08);
}

.atlas-bubble.is-active {
  background: var(--c);
  box-shadow:
    0 5px 16px -4px rgb(15 23 42 / 35%),
    0 0 0 5px rgb(var(--primary-rgb, 22 104 227) / 18%);
  color: #fff;
}

.atlas-event {
  position: relative;
  display: grid;
  width: 12px;
  height: 12px;
  place-items: center;
}

.atlas-event i {
  display: block;
  width: 9px;
  height: 9px;
  border: 1.5px solid #fff;
  border-radius: 50%;
  background: var(--c);
  box-shadow: 0 1px 4px rgb(15 23 42 / 35%);
}

.atlas-event.is-pulse::before {
  position: absolute;
  inset: -3px;
  border: 1.5px solid var(--c);
  border-radius: 50%;
  animation: atlas-pulse 2.2s ease-out infinite;
  content: '';
}

@keyframes atlas-pulse {
  0% {
    opacity: 0.65;
    transform: scale(0.6);
  }

  70% {
    opacity: 0;
    transform: scale(2.3);
  }

  100% {
    opacity: 0;
    transform: scale(2.3);
  }
}

.atlas-dot {
  display: inline-block;
  width: 7px;
  height: 7px;
  margin-right: 5px;
  border-radius: 50%;
  background: var(--ink-muted);
  vertical-align: 1px;
}

.atlas-dot--high {
  background: #dc5a52;
}

.atlas-dot--mid {
  background: #d98b2b;
}

.atlas-dot--low {
  background: #2f9e7a;
}

.bm-tip {
  padding: 9px 12px;
  border: 1px solid var(--line-2, var(--line-2));
  border-radius: 10px;
  background: rgb(255 255 255 / 96%);
  box-shadow: 0 14px 34px -16px rgb(15 23 42 / 45%);
  color: var(--ink-2, var(--ink-2));
  backdrop-filter: blur(6px);
}

.bm-tip--dark {
  border-color: rgb(95 208 255 / 35%);
  background: rgb(6 24 40 / 94%);
  color: #d9efff;
}

.bm-tip__title {
  color: var(--ink, var(--ink));
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.35;
}

.bm-tip__sub {
  margin-top: 3px;
  color: var(--ink-3, var(--ink-3));
  font-size: 11.5px;
  line-height: 1.45;
}

.bm-tip--dark .bm-tip__title {
  color: #e6f7ff;
}

.bm-tip--dark .bm-tip__sub {
  color: rgb(166 205 232 / 90%);
}

.bm-tip__meta {
  margin-top: 5px;
  color: var(--primary, var(--primary));
  font-size: 11px;
  line-height: 1.4;
}

.bm-tip--dark .bm-tip__meta {
  color: #5fd0ff;
}
</style>
