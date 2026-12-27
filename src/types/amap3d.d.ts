/* eslint-disable @typescript-eslint/no-explicit-any */
export {}

export interface HebeiGeoFeature {
  type: 'Feature'
  properties?: {
    name?: string
    adcode?: number
    center?: [number, number]
  }
  geometry?: {
    type: 'Polygon' | 'MultiPolygon'
    coordinates: number[][][] | number[][][][]
  }
}

export interface HebeiGeoCollection {
  type: 'FeatureCollection'
  features: HebeiGeoFeature[]
  province?: HebeiGeoFeature | HebeiGeoCollection
}

declare global {
  interface Window {
    AMap3D?: any
    HEBEI_GEO?: HebeiGeoCollection
  }

  interface ImportMetaEnv {
    readonly VITE_AMAP3D_CDN_BASE?: string
  }
}
