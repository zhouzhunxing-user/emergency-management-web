import type { Component } from 'vue'
import {
  Aim,
  Bell,
  Box,
  Calendar,
  Clock,
  Collection,
  Connection,
  DataAnalysis,
  DataBoard,
  DataLine,
  Document,
  EditPen,
  Files,
  Grid,
  HomeFilled,
  List,
  Location,
  Lock,
  MagicStick,
  Money,
  OfficeBuilding,
  Phone,
  PieChart,
  Reading,
  Setting,
  Share,
  Stamp,
  Tickets,
  Tools,
  TrendCharts,
  User,
  VideoPlay,
  Warning,
} from '@element-plus/icons-vue'

const ICONS: Record<string, Component> = {
  HomeFilled,
  Calendar,
  Box,
  Document,
  EditPen,
  Files,
  MagicStick,
  DataAnalysis,
  PieChart,
  DataLine,
  Setting,
  User,
  Lock,
  Grid,
  Collection,
  Connection,
  Clock,
  Phone,
  Aim,
  Bell,
  DataBoard,
  OfficeBuilding,
  Reading,
  Stamp,
  Location,
  Money,
  Share,
  Tickets,
  Tools,
  TrendCharts,
  List,
  VideoPlay,
  Warning,
}

const ROUTE_ICON_FALLBACKS: Record<string, Component> = {
  '/system/users': User,
  '/system/orgs': OfficeBuilding,
  '/system/depts': Connection,
  '/system/roles': Stamp,
  '/system/menus': List,
  '/system/dicts': Collection,
  '/system/audit-logs': Tickets,
  '/config': Tools,
  '/approval': Stamp,
}

export function resolveIcon(name: string | null | undefined): Component {
  return (name && ICONS[name]) || Grid
}

export function resolveMenuIcon(
  name: string | null | undefined,
  route?: string | null,
): Component {
  if (name && ICONS[name]) return ICONS[name]
  if (route && ROUTE_ICON_FALLBACKS[route]) return ROUTE_ICON_FALLBACKS[route]
  return Grid
}
