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
  DataLine,
  Document,
  Grid,
  HomeFilled,
  Lock,
  Phone,
  PieChart,
  Setting,
  User,
} from '@element-plus/icons-vue'

const ICONS: Record<string, Component> = {
  HomeFilled,
  Calendar,
  Box,
  Document,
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
}

export function resolveIcon(name: string | null | undefined): Component {
  return (name && ICONS[name]) || Grid
}
