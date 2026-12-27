import { createRouter, createWebHistory } from 'vue-router'
import MainLayout from '@/layouts/MainLayout.vue'
import { useAuthStore } from '@/stores/auth'
import { flattenMenus } from '@/utils/menu'
import { resolveView } from '@/utils/view'

// P-10：预案编制页可由「编制/新建/编辑/批量生成」任一权限进入，避免自定义角色被单一权限锁死
export const PLAN_EDITOR_PERMISSIONS = ['plan:doc:compose', 'plan:doc:create', 'plan:doc:edit', 'plan:doc:batch']

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'RootLayout',
      component: MainLayout,
      redirect: '/dashboard',
      children: [
        {
          path: 'approval',
          name: 'ApprovalCenter',
          component: () => import('@/views/approval/ApprovalCenterView.vue'),
          meta: {
            title: '审批中心',
            permission: ['emg:approval:center:list', 'emg:approval:center:handle'],
          },
        },
        {
          path: 'plan/editor',
          name: 'PlanEditorHidden',
          component: () => import('@/views/plan/PlanEditorView.vue'),
          meta: { title: '预案编制', module: '应急预案', permission: PLAN_EDITOR_PERMISSIONS },
        },
      ],
    },
    { path: '/login', name: 'Login', component: () => import('@/views/auth/LoginView.vue') },
    {
      path: '/visualization/reports/print/:id',
      name: 'ReportPrint',
      component: () => import('@/views/visualization/ReportPrintView.vue'),
      meta: {
        title: '报告打印',
        permission: ['visual:report:export'],
      },
    },
    {
      path: '/complaints/progress',
      name: 'ComplaintProgress',
      component: () => import('@/views/duty/ComplaintProgressView.vue'),
    },
    { path: '/403', name: 'Forbidden', component: () => import('@/views/error/ForbiddenView.vue') },
    { path: '/404', name: 'NotFound', component: () => import('@/views/error/NotFound.vue') },
    {
      path: '/:pathMatch(.*)*',
      name: 'GlobalNotFound',
      component: () => import('@/views/error/NotFound.vue'),
    },
  ],
})

let dynamicRoutesReady = false
const registeredDynamicRouteNames = new Set<string>()

/** 移除已注册的动态菜单路由与兜底路由，供切换机构、修改菜单或退出登录时重建。 */
export function resetDynamicRoutes() {
  for (const name of registeredDynamicRouteNames) {
    if (router.hasRoute(name)) {
      router.removeRoute(name)
    }
  }
  registeredDynamicRouteNames.clear()
  dynamicRoutesReady = false
}

/** 立即重置并按当前会话菜单重新注册动态路由。 */
export function refreshDynamicRoutes() {
  resetDynamicRoutes()
  registerDynamicRoutes()
}

/** 按登录用户菜单注册动态路由；无对应菜单时补仅需登录的兜底路由，避免直达链接落到 /403。 */
export function registerDynamicRoutes() {
  if (dynamicRoutesReady) {
    return
  }
  const authStore = useAuthStore()
  const menus = authStore.userInfo?.menus || []
  const pages = flattenMenus(menus)
  pages.forEach(({ node, parentName }) => {
    if (!node.route) {
      return
    }
    const routeName = `Menu_${node.menuId}`
    router.addRoute('RootLayout', {
      path: node.route.replace(/^\//, ''),
      name: routeName,
      component: resolveView(node.component),
      meta: {
        title: node.menuName,
        module: parentName,
        // 菜单覆盖注册时也保留编制页的多权限放行
        permission:
          node.route === '/plan/editor'
            ? PLAN_EDITOR_PERMISSIONS
            : node.perms || undefined,
        menuId: node.menuId,
      },
    })
    registeredDynamicRouteNames.add(routeName)
  })
  // F-01：普通值班员没有「排班管理」菜单权限，但「我的值班」与站内信链接仍需可达，
  // 因此菜单未注册该路径时补一条仅需登录的兜底路由，避免直接落到 /403。
  if (!pages.some(({ node }) => node.route === '/duty/schedule')) {
    router.addRoute('RootLayout', {
      path: 'duty/schedule',
      name: 'DutyScheduleFallback',
      component: () => import('@/views/duty/ScheduleView.vue'),
      meta: { title: '我的值班', module: '应急值守' },
    })
    registeredDynamicRouteNames.add('DutyScheduleFallback')
  }
  // 收发文/转接咨诉抽屉挂在信息记录页，菜单未注册该路径时同样补兜底，
  // 否则从工作台待办点 /duty/records?transfers=1 会直接落到 /403。
  if (!pages.some(({ node }) => node.route === '/duty/records')) {
    router.addRoute('RootLayout', {
      path: 'duty/records',
      name: 'DutyRecordsFallback',
      component: () => import('@/views/duty/DutyRecordList.vue'),
      meta: { title: '信息记录', module: '应急值守' },
    })
    registeredDynamicRouteNames.add('DutyRecordsFallback')
  }
  // 通信受理同样承担工作台待办的落地页，菜单未注册时补兜底，避免 /duty/communications 落到 /403
  if (!pages.some(({ node }) => node.route === '/duty/communications')) {
    router.addRoute('RootLayout', {
      path: 'duty/communications',
      name: 'DutyCommunicationsFallback',
      component: () => import('@/views/duty/CommunicationView.vue'),
      meta: { title: '通信受理', module: '应急值守' },
    })
    registeredDynamicRouteNames.add('DutyCommunicationsFallback')
  }
  // 审批中心与评估消息会直达 /visualization/reports?tab=report&reportId=xxx，无报表菜单权限时补兜底避免 /403
  if (!pages.some(({ node }) => node.route === '/visualization/reports')) {
    router.addRoute('RootLayout', {
      path: 'visualization/reports',
      name: 'VisualizationReportsFallback',
      component: () => import('@/views/visualization/ReportView.vue'),
      meta: { title: '评估报告', module: '应急评估' },
    })
    registeredDynamicRouteNames.add('VisualizationReportsFallback')
  }
  dynamicRoutesReady = true
}

router.beforeEach(async (to) => {
  const authStore = useAuthStore()

  if (to.name === 'ComplaintProgress') return true
  if (to.path === '/login') {
    return authStore.token ? '/dashboard' : true
  }
  if (!authStore.token) {
    return { path: '/login', query: { redirect: to.fullPath } }
  }

  if (!authStore.userInfo) {
    try {
      authStore.loading = true
      await authStore.fetchUserInfo()
    } catch {
      authStore.clearSession()
      return { path: '/login', query: { redirect: to.fullPath } }
    } finally {
      authStore.loading = false
    }
  }

  const wasReady = dynamicRoutesReady
  registerDynamicRoutes()

  if (!wasReady && to.name === 'GlobalNotFound') {
    return { path: to.path, query: to.query, hash: to.hash, replace: true }
  }

  if (to.path === '/') {
    return '/dashboard'
  }
  if (
    to.name === 'GlobalNotFound' &&
    /^\/(dashboard|approval|duty|resource|plan|evaluation|visualization|system|config)(\/|$)/.test(to.path)
  ) {
    return '/403'
  }
  const permission = to.meta.permission as string | string[] | undefined
  if (permission) {
    const allowed = Array.isArray(permission)
      ? permission.some((code) => authStore.hasPermission(code))
      : authStore.hasPermission(permission)
    if (!allowed) {
      return '/403'
    }
  }
  return true
})

export default router
