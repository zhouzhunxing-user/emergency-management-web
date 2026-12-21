import { createRouter, createWebHistory } from 'vue-router'
import type { RouteRecordRaw } from 'vue-router'
import MainLayout from '@/layouts/MainLayout.vue'
import { useAuthStore } from '@/stores/auth'
import { flattenMenus } from '@/utils/menu'
import { resolveView } from '@/utils/view'

// P-10：预案编制页可由「编制/新建/编辑/批量生成」任一权限进入，避免自定义角色被单一权限锁死
export const PLAN_EDITOR_PERMISSIONS = ['plan:doc:compose', 'plan:doc:create', 'plan:doc:edit', 'plan:doc:batch']

/**
 * 设计预览路由：仅研发调试使用。
 * <p>
 * 生产构建时 `import.meta.env.DEV` 被静态替换为 false，三元表达式整段被摇掉，
 * 因此 `views/preview/*.vue` 不会产生独立 chunk，也不会被菜单误配访问。
 * 单独导出便于单测断言。
 */
export const previewRoutes: RouteRecordRaw[] = import.meta.env.DEV
  ? [
      {
        path: 'preview/duty-schedule',
        name: 'DutySchedulePreview',
        component: () => import('@/views/preview/DutySchedulePreview.vue'),
        meta: { title: '值班安排预览', module: '设计预览' },
      },
      {
        path: 'preview/duty-records',
        name: 'DutyRecordPreview',
        component: () => import('@/views/preview/DutyRecordPreview.vue'),
        meta: { title: '信息记录预览', module: '设计预览' },
      },
      {
        path: 'preview/duty-communications',
        name: 'DutyCommunicationPreview',
        component: () => import('@/views/preview/DutyCommunicationPreview.vue'),
        meta: { title: '通信受理预览', module: '设计预览' },
      },
      {
        path: 'preview/duty-patrols',
        name: 'DutyPatrolPreview',
        component: () => import('@/views/preview/DutyPatrolPreview.vue'),
        meta: { title: '日常巡查预览', module: '设计预览' },
      },
    ]
  : []

/**
 * 预览路由按环境装配：生产构建（DEV=false）返回空数组，预览地址落入 GlobalNotFound。
 *
 * @param dev    是否开发环境
 * @param routes 预览路由清单，默认取 {@link previewRoutes}，单测可传入样例数据
 * @return 实际注册的预览路由
 */
export function selectPreviewRoutes(
  dev: boolean,
  routes: RouteRecordRaw[] = previewRoutes,
): RouteRecordRaw[] {
  return dev ? routes : []
}

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'RootLayout',
      component: MainLayout,
      redirect: '/dashboard',
      children: [
        // 预览页只在开发环境注册，生产环境手输 /preview/... 直接落到 404
        ...selectPreviewRoutes(import.meta.env.DEV),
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


/** 按登录用户菜单注册动态路由；无排班菜单时补一条仅需登录的兜底路由（F-01）。 */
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
    router.addRoute('RootLayout', {
      path: node.route.replace(/^\//, ''),
      name: `Menu_${node.menuId}`,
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
  }
  // 通信受理同样承担工作台待办的落地页，菜单未注册时补兜底，避免 /duty/communications 落到 /403
  if (!pages.some(({ node }) => node.route === '/duty/communications')) {
    router.addRoute('RootLayout', {
      path: 'duty/communications',
      name: 'DutyCommunicationsFallback',
      component: () => import('@/views/duty/CommunicationView.vue'),
      meta: { title: '通信受理', module: '应急值守' },
    })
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
