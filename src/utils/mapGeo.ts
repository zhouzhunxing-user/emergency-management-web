import type { HebeiGeoFeature, HebeiGeoGeometry } from '@/types/amap3d'

export type LngLatTuple = [number, number]

export interface GeoPolygonPart {
  outer: LngLatTuple[]
  holes: LngLatTuple[][]
}

export interface GeoBounds {
  minLng: number
  minLat: number
  maxLng: number
  maxLat: number
}

export interface IndexedCityGeometry {
  name: string
  center: LngLatTuple | null
  bounds: GeoBounds
  parts: GeoPolygonPart[]
}

function toRing(coords: number[][]): LngLatTuple[] {
  const ring: LngLatTuple[] = []
  for (const pt of coords) {
    if (!Array.isArray(pt) || pt.length < 2) continue
    const lng = Number(pt[0])
    const lat = Number(pt[1])
    if (Number.isFinite(lng) && Number.isFinite(lat)) {
      ring.push([lng, lat])
    }
  }
  return ring
}

/** 将 GeoJSON Polygon / MultiPolygon 统一展开为多组外环 + 孔洞列表 */
export function extractGeoPolygonParts(geometry?: HebeiGeoFeature['geometry']): GeoPolygonPart[] {
  if (!geometry?.coordinates) return []
  const parts: GeoPolygonPart[] = []
  if (geometry.type === 'Polygon') {
    const rings = geometry.coordinates as number[][][]
    if (rings.length) {
      const outer = toRing(rings[0])
      if (outer.length >= 3) {
        const holes = rings
          .slice(1)
          .map(toRing)
          .filter((r) => r.length >= 3)
        parts.push({ outer, holes })
      }
    }
  } else if (geometry.type === 'MultiPolygon') {
    const polys = geometry.coordinates as number[][][][]
    for (const poly of polys) {
      if (!poly?.length) continue
      const outer = toRing(poly[0])
      if (outer.length >= 3) {
        const holes = poly
          .slice(1)
          .map(toRing)
          .filter((r) => r.length >= 3)
        parts.push({ outer, holes })
      }
    }
  }
  return parts
}

/** 提取省界全部外环折线坐标（自动闭合首尾点；兼容裸 Geometry / Feature / FeatureCollection） */
export function extractOutlineRings(
  source?: HebeiGeoGeometry | HebeiGeoFeature | { type?: string; features?: HebeiGeoFeature[] },
): LngLatTuple[][] {
  if (!source) return []
  const geometries: Array<HebeiGeoGeometry | undefined> = []
  if ('features' in source && Array.isArray(source.features)) {
    for (const feature of source.features) {
      geometries.push(feature?.geometry)
    }
  } else if ('geometry' in source) {
    geometries.push(source.geometry)
  } else if ('coordinates' in source && (source.type === 'Polygon' || source.type === 'MultiPolygon')) {
    geometries.push(source as HebeiGeoGeometry)
  }
  const rings: LngLatTuple[][] = []
  for (const geometry of geometries) {
    for (const part of extractGeoPolygonParts(geometry)) {
      const ring = part.outer.slice()
      const first = ring[0]
      const last = ring[ring.length - 1]
      if (first && last && (first[0] !== last[0] || first[1] !== last[1])) {
        ring.push([first[0], first[1]])
      }
      rings.push(ring)
    }
  }
  return rings
}

/** 计算多组坐标环的外包矩形 */
export function computeGeoBounds(parts: GeoPolygonPart[]): GeoBounds | null {
  let minLng = Infinity
  let minLat = Infinity
  let maxLng = -Infinity
  let maxLat = -Infinity
  for (const part of parts) {
    for (const [lng, lat] of part.outer) {
      if (lng < minLng) minLng = lng
      if (lng > maxLng) maxLng = lng
      if (lat < minLat) minLat = lat
      if (lat > maxLat) maxLat = lat
    }
  }
  if (!Number.isFinite(minLng)) return null
  return { minLng, minLat, maxLng, maxLat }
}

/** 射线法判断点是否在单个闭合环内 */
export function pointInRing(lng: number, lat: number, ring: LngLatTuple[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    const intersect = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    if (intersect) inside = !inside
  }
  return inside
}

/** 为河北 11 地市构建带外包矩形的内存索引，用于快速悬停/点击命中 */
export function indexCityGeometries(features: HebeiGeoFeature[] = []): IndexedCityGeometry[] {
  const indexed: IndexedCityGeometry[] = []
  for (const feature of features) {
    const name = feature?.properties?.name
    if (!name) continue
    const parts = extractGeoPolygonParts(feature.geometry)
    const bounds = computeGeoBounds(parts)
    if (!bounds) continue
    const rawCenter = feature.properties?.center
    const center: LngLatTuple | null =
      Array.isArray(rawCenter) &&
      rawCenter.length >= 2 &&
      Number.isFinite(Number(rawCenter[0])) &&
      Number.isFinite(Number(rawCenter[1]))
        ? [Number(rawCenter[0]), Number(rawCenter[1])]
        : [(bounds.minLng + bounds.maxLng) / 2, (bounds.minLat + bounds.maxLat) / 2]
    indexed.push({ name, center, bounds, parts })
  }
  return indexed
}

/** 依据经纬度在已索引地市中查找命中的地市名称 */
export function findCityByLngLat(
  cities: IndexedCityGeometry[],
  lng: number,
  lat: number,
): string {
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return ''
  for (const city of cities) {
    const { minLng, minLat, maxLng, maxLat } = city.bounds
    if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) continue
    for (const part of city.parts) {
      if (!pointInRing(lng, lat, part.outer)) continue
      const inHole = part.holes.some((hole) => pointInRing(lng, lat, hole))
      if (!inHole) return city.name
    }
  }
  return ''
}

/**
 * 将本组件 CSS 顺序留白 [top, right, bottom, left] 换算为
 * AMap3D.Map.setFitView 的 avoid 顺序 [top, bottom, left, right]。
 */
export function toAmapAvoidPadding(
  fitPadding: [number, number, number, number],
): [number, number, number, number] {
  const [top, right, bottom, left] = fitPadding
  return [top, bottom, left, right]
}

/** 兼容解析 AMap3D 事件载荷中的 lnglat（数组 [lng, lat] 或对象 { lng, lat }） */
export function parseAmapLngLat(raw: unknown): { lng: number; lat: number } | null {
  if (Array.isArray(raw) && raw.length >= 2) {
    const lng = Number(raw[0])
    const lat = Number(raw[1])
    if (Number.isFinite(lng) && Number.isFinite(lat)) return { lng, lat }
  }
  if (raw && typeof raw === 'object') {
    const obj = raw as { lng?: unknown; lat?: unknown }
    const lng = Number(obj.lng)
    const lat = Number(obj.lat)
    if (Number.isFinite(lng) && Number.isFinite(lat)) return { lng, lat }
  }
  return null
}
