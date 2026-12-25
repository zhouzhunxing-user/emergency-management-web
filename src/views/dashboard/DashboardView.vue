<script setup lang="ts">
import { formatDateTime } from '@/utils/format'
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  ArrowRight,
  Bell,
  Calendar,
  Clock,
  Connection,
  Document,
  Phone,
  Plus,
  Refresh,
  View,
  Warning,
} from '@element-plus/icons-vue'
import { getWorkbench } from '@/api/dashboard'
import { markAllNoticesRead, markNoticeRead } from '@/api/notice'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppSkeleton from '@/components/common/AppSkeleton.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import { getSourceLabel, getStatusLabel, getTypeLabel } from '@/config/duty'
import { useAuthStore } from '@/stores/auth'
import { findMenuTitleByRoute } from '@/utils/menu'
import type { Workbench, WorkbenchNotice, WorkbenchRecord } from '@/types/dashboard'

const router = useRouter()
const authStore = useAuthStore()
const loading = ref(false)
const loadError = ref(false)
const data = ref<Workbench>()
const itemTab = ref<'mine' | 'unclosed'>('mine')
/** 仅首次加载按角色设默认页签，后续刷新/切机构保留用户选择 */
const tabInitialized = ref(false)
const noticeTab = ref<'all' | 'unread'>('all')
const noticeLoading = ref(false)
/** 首屏无数据时用骨架屏占位；后续刷新保留旧数据并走 v-loading 遮罩，避免两者叠加 */
const showSkeleton = computed(() => loading.value && !data.value)
const showLoadingMask = computed(() => loading.value && Boolean(data.value))

const canCreate = computed(
  () => !authStore.readOnly && authStore.hasPermission('emg:duty:record:create'),
)
// F-01：普通值班员无排班列表权限，工作台只暴露「我的值班」，避免跳 403
const canViewScheduleList = computed(() => authStore.hasPermission('emg:duty:schedule:list'))
/** 记录入口按钮文案跟随菜单管理里的真实菜单名，避免硬编码与菜单改名字后不一致 */
const recordsMenuLabel = computed(
  () => findMenuTitleByRoute(authStore.userInfo?.menus || [], '/duty/records') || '值守记录',
)
// 快捷入口与顶部按钮按菜单权限显隐，无权则不显示，杜绝点进 /403
const canViewRecords = computed(() => authStore.hasPermission('emg:duty:record:list'))
const canViewComm = computed(() => authStore.hasPermission('emg:duty:comm:list'))
const canViewComplaints = computed(
  () =>
    authStore.hasPermission('emg:duty:comm:list') ||
    authStore.hasPermission('emg:duty:complaint:dispatch') ||
    authStore.hasPermission('emg:duty:complaint:work'),
)
const canViewTransfers = computed(
  () =>
    authStore.hasPermission('emg:duty:comm:list') ||
    authStore.hasPermission('emg:duty:transfer:dispatch') ||
    authStore.hasPermission('emg:duty:transfer:approve') ||
    authStore.hasPermission('emg:duty:transfer:work'),
)
const canViewDirectory = computed(() => authStore.hasPermission('emg:duty:directory:list'))

/** 通信受理按目标页签校验权限，避免只有客服工单/转接权限的岗位被误判为无权 */
function communicationsVisible(path: string) {
  const query = path.includes('?') ? path.slice(path.indexOf('?') + 1) : ''
  const target = new globalThis.URLSearchParams(query).get('tab')
  if (target === 'COMPLAINTS' || target === 'CUSTOMER') return canViewComplaints.value
  if (target === 'TRANSFER') return canViewTransfers.value
  if (target === 'DIRECTORY') return canViewDirectory.value
  return canViewComm.value || canViewComplaints.value || canViewTransfers.value
}
const canViewPatrol = computed(() => authStore.hasPermission('emg:duty:patrol:list'))
const canViewAttendance = computed(() => authStore.hasPermission('emg:duty:attendance:list'))
const canViewHandover = computed(() => authStore.hasPermission('emg:duty:handover:list'))
// 「值班安排 / 我的值班」入口对所有值班人员常显，因此快捷入口区不再整体隐藏
const items = computed(() =>
  itemTab.value === 'mine' ? data.value?.myItems || [] : data.value?.unclosedItems || [],
)
// 前端双保险：即使后端漏配菜单权，也按目标路径再过滤一遍，避免点进 /403
const todoVisible = (path: string) => {
  if (path.startsWith('/duty/handovers')) return canViewHandover.value
  if (path.startsWith('/duty/attendance')) return canViewAttendance.value
  if (path.startsWith('/duty/patrols')) return canViewPatrol.value
  if (path.startsWith('/duty/communications')) return communicationsVisible(path)
  if (path.startsWith('/duty/assurance')) {
    return authStore.hasPermission('emg:duty:assurance:list')
  }
  // 跨模块待办：同样按目标页菜单权过滤，防进 /403
  if (path.startsWith('/resource/ledger')) {
    return authStore.hasPermission('resource:ledger:view') || authStore.hasPermission('resource:ledger:list')
  }
  if (path.startsWith('/resource/materials')) {
    return authStore.hasPermission('resource:material:list')
  }
  if (path.startsWith('/plan/')) return authStore.hasPermission('plan:doc:list')
  if (path.startsWith('/visualization/')) {
    return (
      authStore.hasPermission('visual:report:list') ||
      authStore.hasPermission('emg:visual:report:list')
    )
  }
  return true
}
const visibleTodos = computed(() => (data.value?.todos || []).filter((item) => todoVisible(item.path)))
const todoTotal = computed(() => visibleTodos.value.reduce((sum, item) => sum + item.count, 0))
const noticeList = computed(() =>
  (data.value?.notices || []).filter((notice) => {
    if (noticeTab.value === 'all') {
      return true
    }
    return !notice.noticeId || !notice.read
  }),
)
const shift = computed(() => data.value?.shift || null)
const noticeTone = (tone: string): 'danger' | 'warning' | 'info' =>
  tone === 'danger' ? 'danger' : tone === 'warn' ? 'warning' : 'info'
const statusTone = (
  status: string | null,
): 'primary' | 'success' | 'info' | 'warning' | 'danger' => {
  if (status === 'PENDING' || status === 'PENDING_REVIEW') return 'warning'
  if (status === 'PROCESSING') return 'primary'
  if (status === 'COMPLETED' || status === 'CLOSED' || status === 'ARCHIVED') return 'success'
  return 'info'
}

onMounted(() => {
  void load()
})

// 切机构/切含下级后立即刷新工作台，避免停留在上一个机构的数据
watch(
  () => authStore.scopeVersion,
  () => {
    void load()
  },
)

async function load() {
  loading.value = true
  loadError.value = false
  try {
    data.value = await getWorkbench()
    if (!tabInitialized.value) {
      itemTab.value = data.value.roleLabel === '值班员' ? 'mine' : 'unclosed'
      tabInitialized.value = true
    }
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}

function go(path: string) {
  void router.push(path)
}

function openRecord(record: WorkbenchRecord) {
  void router.push({ path: '/duty/records', query: { recordId: String(record.recordId) } })
}

function openCreate() {
  void router.push({ path: '/duty/records', query: { action: 'create' } })
}

async function openNotice(notice: WorkbenchNotice) {
  if (notice.noticeId && !notice.read) {
    try {
      await markNoticeRead(notice.noticeId)
      notice.read = true
      if (data.value?.unreadTotal) {
        data.value.unreadTotal -= 1
      }
    } catch {
      return
    }
  }
  if (notice.path) {
    go(notice.path)
  }
}

async function readAllNotices() {
  if (noticeLoading.value) {
    return
  }
  noticeLoading.value = true
  try {
    await markAllNoticesRead()
    data.value?.notices.forEach((notice) => {
      if (notice.noticeId) {
        notice.read = true
      }
    })
    if (data.value) {
      data.value.unreadTotal = 0
    }
    ElMessage.success('已全部标记为已读')
  } finally {
    noticeLoading.value = false
  }
}
</script>

<template>
  <section v-loading="showLoadingMask" class="workbench app-page--scroll">
    <ReadOnlyAlert v-if="authStore.readOnly" />

    <AppPageHeader title="值守工作台">
      <template #meta>
        <span class="eyebrow">{{ data?.date || '' }} {{ data?.weekday || '' }}</span>
        <span v-if="data?.roleLabel" class="muted">当前为「{{ data.roleLabel }}」视角</span>
      </template>
      <template #actions>
        <el-button :icon="Refresh" circle title="刷新" aria-label="刷新" @click="load" />
        <el-button v-if="canViewRecords" :icon="Document" @click="go('/duty/records')"
          >{{ recordsMenuLabel }}</el-button
        >
        <el-button v-if="canCreate" type="primary" :icon="Plus" @click="openCreate">
          新增记录
        </el-button>
      </template>
    </AppPageHeader>

    <el-alert
      v-if="loadError"
      type="error"
      :closable="false"
      show-icon
      title="工作台数据加载失败，请稍后刷新重试。"
      class="load-error"
    >
      <el-button size="small" @click="load">重新加载</el-button>
    </el-alert>

    <template v-if="showSkeleton">
      <AppSkeleton variant="kpi" :rows="4" />
      <div class="wb-grid">
        <AppSkeleton variant="list" :rows="5" />
        <div class="wb-side-skeleton">
          <AppSkeleton variant="list" :rows="3" />
          <AppSkeleton variant="list" :rows="4" />
        </div>
      </div>
    </template>

    <template v-else>
    <section class="shift-strip">
      <template v-if="shift">
        <div class="ss-main">
          <div class="ss-head">
            <span class="live-dot"></span>
            <span class="ss-shift-title">{{ shift.name }} · {{ shift.groupName }}</span>
            <span class="ss-time-range">{{ shift.start }}—{{ shift.end }}</span>
            <span class="ss-elapsed">已运行 {{ shift.elapsedText }}</span>
          </div>
          <div class="ss-progress-row">
            <div class="ss-track"><span :style="{ width: `${shift.progress}%` }"></span></div>
            <span class="ss-remain">距交接 <b>{{ shift.remainText }}</b></span>
            <span class="ss-sep">·</span>
            <span class="ss-leader">值班长 <b>{{ shift.leaderName || '—' }}</b></span>
          </div>
        </div>
        <div class="ss-team">
          <div class="ss-team-h">
            <span>值班力量</span>
            <em>在岗 {{ shift.staff.length }} 人</em>
          </div>
          <div class="ss-team-list">
            <span
              v-for="person in shift.staff"
              :key="person.name"
              class="ss-person"
              :class="{ 'is-lead': person.role === '值班长' }"
              :title="`${person.name}（${person.role}）`"
            >
              <i :class="{ lead: person.role === '值班长' }">{{ person.name.slice(0, 1) }}</i>
              <span>{{ person.name }}</span>
              <em v-if="person.role === '值班长'">值班长</em>
            </span>
            <span v-if="!shift.staff.length" class="ss-empty-text">班组未配置人员</span>
          </div>
        </div>
      </template>
      <div v-else class="ss-main ss-empty">
        <div class="ss-empty-row">
          <span class="live-dot off"></span>
          <b>当前班次未就绪</b>
          <span class="ss-sep">·</span>
          <span class="ss-empty-hint">{{ data?.shiftHint || '本月排班尚未发布' }}</span>
          <el-button v-if="canViewScheduleList" link type="primary" @click="go('/duty/schedule')">
            去值班安排<el-icon><ArrowRight /></el-icon>
          </el-button>
        </div>
      </div>
      <div class="ss-metrics">
        <div v-for="metric in data?.metrics || []" :key="metric.label" class="ss-metric">
          <span>{{ metric.label }}</span>
          <b :class="metric.tone">{{ metric.value }}<small>{{ metric.unit }}</small></b>
        </div>
      </div>
    </section>

    <div class="wb-grid">
      <section class="card items-card">
        <header class="card-head">
          <div>
            <h2>事项工作区</h2>
            <p>未闭环事项会随交接单自动结转下一班</p>
          </div>
          <el-radio-group v-model="itemTab" size="small">
            <el-radio-button value="mine">我的事项</el-radio-button>
            <el-radio-button value="unclosed">未闭环</el-radio-button>
          </el-radio-group>
        </header>
        <div class="feed">
          <article
            v-for="item in items"
            :key="item.recordId"
            class="feed-row"
            :class="{ focus: item.focus, overdue: item.overdue }"
            @click="openRecord(item)"
          >
            <div class="fr-time">{{ formatDateTime(item.happenAt) }}</div>
            <div class="fr-body">
              <div class="fr-top">
                <el-tag size="small" effect="plain">{{ getTypeLabel(item.typeLabel || item.type) }}</el-tag>
                <el-tag size="small" effect="plain" type="info">
                  {{ getSourceLabel(item.sourceLabel || item.source) }}
                </el-tag>
                <el-tag size="small" :type="statusTone(item.status)">
                  {{ getStatusLabel(item.statusLabel || item.status) }}
                </el-tag>
                <el-tag v-if="item.focus" size="small" type="warning" effect="light">关注</el-tag>
                <el-tag v-if="item.overdue" size="small" type="danger" effect="light">逾期</el-tag>
              </div>
              <h3>{{ item.title }}</h3>
              <div class="fr-meta">
                <span>{{ item.recordNo }}</span>
                <span>记录人 {{ item.ownerName || '—' }}</span>
                <span v-if="item.assigneeName && item.assigneeName !== item.ownerName">
                  责任人 {{ item.assigneeName }}
                </span>
              </div>
            </div>
            <span class="fr-action">查看<el-icon><ArrowRight /></el-icon></span>
          </article>
          <AppEmptyState
            v-if="!items.length"
            compact
            :description="itemTab === 'mine' ? '我的未闭环事项已全部处理' : '当前没有未闭环事项'"
          />
        </div>
      </section>

      <aside class="wb-side">
        <section class="card todo-card">
          <header class="card-head">
            <div>
              <h2>我的待办</h2>
              <p>需要我审核、签字或补正的事项</p>
            </div>
            <span class="count-chip">{{ todoTotal }} 项</span>
          </header>
          <div class="todo-list">
            <button
              v-for="todo in visibleTodos"
              :key="todo.key"
              type="button"
              class="todo-row"
              @click="go(todo.path)"
            >
              <span class="todo-count">{{ todo.count }}</span>
              <span class="todo-main">
                <b>{{ todo.title }}</b>
                <em>{{ todo.sub }}</em>
              </span>
              <el-icon><ArrowRight /></el-icon>
            </button>
            <AppEmptyState v-if="!visibleTodos.length" compact description="当前没有待办" />
          </div>
        </section>

        <section class="card notice-card">
          <header class="card-head">
            <div>
              <h2>通知中心</h2>
              <p>预警、漏登与交接提醒</p>
            </div>
            <div class="notice-head-actions">
              <el-tag v-if="data?.unreadTotal" type="danger" size="small" effect="plain">
                {{ data.unreadTotal }} 未读
              </el-tag>
              <el-button
                v-if="data?.unreadTotal"
                link
                type="primary"
                size="small"
                :loading="noticeLoading"
                @click="readAllNotices"
                >全部已读</el-button
              >
              <el-icon class="head-icon"><Bell /></el-icon>
            </div>
          </header>
          <div class="notice-filter">
            <el-radio-group v-model="noticeTab" size="small">
              <el-radio-button value="all">全部</el-radio-button>
              <el-radio-button value="unread">未读</el-radio-button>
            </el-radio-group>
          </div>
          <div class="notice-list">
            <button
              v-for="notice in noticeList"
              :key="notice.noticeId || notice.title"
              type="button"
              class="notice-row"
              @click="openNotice(notice)"
            >
              <el-tag :type="noticeTone(notice.tone)" size="small" effect="light">
                {{ notice.tone === 'danger' ? '紧急' : notice.tone === 'warn' ? '提醒' : '提示' }}
              </el-tag>
              <span class="notice-main">
                <b>
                  <i v-if="notice.noticeId && !notice.read" class="unread-dot"></i>{{ notice.title }}
                </b>
                <em>{{ notice.sub }}</em>
              </span>
              <em v-if="notice.time" class="notice-time">{{ notice.time }}</em>
            </button>
            <AppEmptyState v-if="!noticeList.length" compact description="暂无通知" />
          </div>
        </section>

        <section v-if="data?.monthPlan" class="card plan-card">
          <header class="card-head">
            <div>
              <h2>本月排班</h2>
              <p>{{ data.monthPlan.text }}</p>
            </div>
            <el-tag
              size="small"
              :type="data.monthPlan.status === 'PUBLISHED' ? 'success' : 'warning'"
              effect="plain"
            >
              {{ data.monthPlan.statusLabel }}
            </el-tag>
          </header>
          <div class="plan-grid">
            <div><b>{{ data.monthPlan.days }}</b><span>覆盖天数</span></div>
            <div><b>{{ data.monthPlan.shifts }}</b><span>班次数</span></div>
            <div><b>{{ data.monthPlan.groups }}</b><span>参与班组</span></div>
          </div>
          <div class="plan-actions">
            <el-button link type="primary" @click="go('/duty/schedule?tab=my')">
              我的值班<el-icon><ArrowRight /></el-icon>
            </el-button>
            <el-button v-if="canViewScheduleList" link type="primary" @click="go('/duty/schedule')">
              进入值班安排<el-icon><ArrowRight /></el-icon>
            </el-button>
          </div>
        </section>
      </aside>
    </div>

    <section class="quick-row">
      <el-button v-if="canViewRecords" class="quick" :icon="Document" @click="go('/duty/records')">
        信息记录
      </el-button>
      <el-button v-if="canViewComm" class="quick" :icon="Phone" @click="go('/duty/communications')">
        通信受理
      </el-button>
      <el-button v-if="canViewPatrol" class="quick" :icon="View" @click="go('/duty/patrols')">
        日常巡查
      </el-button>
      <el-button
        class="quick"
        :icon="Calendar"
        @click="go(canViewScheduleList ? '/duty/schedule' : '/duty/schedule?tab=my')"
      >
        {{ canViewScheduleList ? '值班安排' : '我的值班' }}
      </el-button>
      <el-button v-if="canViewAttendance" class="quick" :icon="Clock" @click="go('/duty/attendance')">
        考勤管理
      </el-button>
      <el-button v-if="canViewHandover" class="quick" :icon="Connection" @click="go('/duty/handovers')">
        交接班
      </el-button>
      <span class="quick-tip">
        <el-icon><Warning /></el-icon>
        办理结果自动同步至信息记录，无需重复登记
      </span>
    </section>
    </template>
  </section>
</template>

<style scoped>
.workbench {
  gap: var(--space-3);
}

.eyebrow {
  color: var(--brand);
  font-size: 12px;
  font-weight: 600;
}

.muted {
  color: var(--text-secondary);
  font-size: 12px;
}

.head-actions {
  display: flex;
  gap: 10px;
}

.load-error {
  margin-bottom: 14px;
}

.shift-strip {
  position: relative;
  display: grid;
  grid-template-columns: minmax(280px, 1.1fr) minmax(260px, 1.05fr) minmax(290px, 1fr);
  align-items: center;
  padding: 12px 16px 12px 18px;
  overflow: hidden;
  border: 1px solid var(--line-2);
  border-radius: 10px;
  background:
    radial-gradient(60% 120% at 0% 50%, rgb(var(--primary-rgb) / 7%) 0%, transparent 62%),
    linear-gradient(100deg, #f7fbff 0%, var(--panel) 42%, var(--panel) 100%);
  box-shadow: 0 8px 22px -18px rgb(15 23 42 / 38%);
}

.shift-strip::before {
  position: absolute;
  top: 14px;
  bottom: 14px;
  left: 0;
  width: 3px;
  border-radius: 0 3px 3px 0;
  background: linear-gradient(180deg, var(--brand), #7db9ff);
  content: '';
}

.ss-main {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 8px;
  padding-right: 16px;
}

.ss-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.ss-shift-title {
  color: var(--ink);
  font-size: 13.5px;
  font-weight: 600;
  white-space: nowrap;
}

.ss-time-range {
  color: var(--ink);
  font-family: var(--num-font);
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.01em;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.ss-elapsed {
  padding: 2px 8px;
  border: 1px solid var(--primary-line);
  border-radius: 999px;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 11px;
  font-weight: 600;
  line-height: 16px;
  white-space: nowrap;
}

.ss-sep {
  color: var(--ink-5);
}

.live-dot {
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--success);
  box-shadow: 0 0 0 3px rgb(23 160 94 / 16%);
  animation: live-pulse 2.4s ease-out infinite;
}

@keyframes live-pulse {
  0% {
    box-shadow: 0 0 0 0 rgb(23 160 94 / 34%);
  }

  70% {
    box-shadow: 0 0 0 6px rgb(23 160 94 / 0%);
  }

  100% {
    box-shadow: 0 0 0 0 rgb(23 160 94 / 0%);
  }
}

.live-dot.off {
  background: var(--ink-5);
  box-shadow: 0 0 0 3px rgba(182, 193, 208, 0.2);
  animation: none;
}

.ss-progress-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  color: var(--text-secondary);
  font-size: 11.5px;
}

.ss-track {
  flex: 1 1 88px;
  min-width: 64px;
  height: 5px;
  border-radius: 999px;
  background: #e6effc;
  overflow: hidden;
  box-shadow: inset 0 1px 1px rgb(15 23 42 / 6%);
}

.ss-track span {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--primary), var(--brand));
  transition: width 0.4s ease;
}

.ss-remain,
.ss-leader {
  white-space: nowrap;
}

.ss-remain b,
.ss-leader b {
  color: var(--ink);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.ss-team {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 5px;
  padding: 0 14px;
  border-left: 1px solid var(--line-2);
}

.ss-team-h {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--text-secondary);
  font-size: 11.5px;
  font-weight: 500;
}

.ss-team-h em {
  padding: 0 6px;
  border-radius: 999px;
  background: var(--thead);
  color: var(--ink-3);
  font-size: 11px;
  font-style: normal;
  line-height: 16px;
}

.ss-team-list {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 5px;
}

.ss-person {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 23px;
  padding: 0 8px 0 3px;
  border: 1px solid var(--line-2);
  border-radius: 999px;
  background: #fff;
  box-shadow: 0 1px 2px rgb(15 23 42 / 4%);
  font-size: 11.5px;
  color: var(--ink-2);
  white-space: nowrap;
}

.ss-person.is-lead {
  border-color: var(--primary-line);
  background: var(--primary-soft);
  color: var(--ink);
  font-weight: 500;
}

.ss-person i {
  display: grid;
  width: 16px;
  height: 16px;
  place-items: center;
  border-radius: 50%;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 10px;
  font-style: normal;
  font-weight: 700;
}

.ss-person i.lead {
  background: var(--primary);
  color: var(--panel);
}

.ss-person em {
  color: var(--primary);
  font-size: 10px;
  font-style: normal;
  font-weight: 600;
}

.ss-empty-text {
  color: var(--ink-4);
  font-size: 12px;
}

.ss-empty {
  grid-column: span 2;
  padding-right: 16px;
}

.ss-empty-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  color: var(--ink);
  font-size: 13px;
}

.ss-empty-hint {
  color: var(--text-secondary);
  font-size: 12px;
}

.ss-metrics {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  align-items: center;
  padding-left: 10px;
  border-left: 1px solid var(--line-2);
}

.ss-metric {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 2px 10px;
  min-width: 0;
}

.ss-metric + .ss-metric::before {
  position: absolute;
  top: 6px;
  bottom: 6px;
  left: 0;
  width: 1px;
  background: var(--line-3);
  content: '';
}

.ss-metric span {
  color: var(--text-secondary);
  font-size: 11.5px;
  white-space: nowrap;
}

.ss-metric b {
  font-family: var(--num-font);
  font-size: 19px;
  font-weight: 700;
  line-height: 1.15;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.ss-metric b small {
  margin-left: 2px;
  color: var(--ink-4);
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
}

.ss-metric b.warn {
  color: var(--warning);
}

.ss-metric b.danger {
  color: var(--danger);
}

.wb-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.55fr) minmax(320px, 0.75fr);
  align-items: start;
  gap: 16px;
}

.wb-side-skeleton {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.card {
  border: 1px solid var(--line-2);
  border-radius: 10px;
  background: var(--panel);
  box-shadow: 0 8px 22px -20px rgb(15 23 42 / 35%);
}

.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
  border-bottom: 1px solid var(--line-2);
}

.card-head h2 {
  position: relative;
  margin: 0 0 4px;
  padding-left: 10px;
  color: var(--ink);
  font-size: 14.5px;
  font-weight: 600;
}

.card-head h2::before {
  position: absolute;
  top: 3px;
  bottom: 3px;
  left: 0;
  width: 3px;
  border-radius: 2px;
  background: linear-gradient(180deg, var(--brand), #7db9ff);
  content: '';
}

.card-head p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 11.5px;
}

.head-icon {
  color: var(--ink-4);
}

.count-chip {
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--warning-bg);
  color: var(--warning);
  font-size: 12px;
  font-weight: 600;
}

.feed {
  padding: 6px 16px 14px;
}

.feed-row {
  display: grid;
  grid-template-columns: 74px minmax(0, 1fr) auto;
  gap: 12px;
  align-items: center;
  margin: 0 -10px;
  padding: 11px 10px;
  border-bottom: 1px solid var(--line-3);
  border-radius: 8px;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.feed-row:hover {
  background: #f6f9fe;
}

.feed-row:last-child {
  border-bottom: 0;
}

.feed-row:hover h3 {
  color: var(--brand);
}

.feed-row.focus {
  position: relative;
}

.feed-row.focus::before {
  position: absolute;
  left: 0;
  width: 3px;
  height: 28px;
  border-radius: 3px;
  background: var(--warning);
  content: '';
}

.fr-time {
  color: var(--ink-3);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

.fr-top {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 5px;
}

.fr-body h3 {
  margin: 0 0 5px;
  color: var(--ink);
  font-size: 13.5px;
  font-weight: 600;
  transition: color 0.15s ease;
}

.fr-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  color: var(--ink-4);
  font-size: 11.5px;
}

.fr-action {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  color: var(--brand);
  font-size: 12px;
  white-space: nowrap;
}

.todo-list,
.notice-list {
  padding: 8px 16px 12px;
}

.notice-head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.notice-filter {
  display: flex;
  justify-content: flex-end;
  padding: 10px 16px 0;
}

.notice-time {
  flex: none;
  color: var(--ink-4);
  font-size: 11px;
  font-style: normal;
  white-space: nowrap;
}

.unread-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-right: 5px;
  border-radius: 50%;
  background: var(--danger);
  vertical-align: middle;
}

.todo-row,
.notice-row {
  display: flex;
  width: calc(100% + 16px);
  align-items: center;
  gap: 10px;
  margin: 0 -8px;
  padding: 9px 8px;
  border: 0;
  border-bottom: 1px solid var(--line-3);
  border-radius: 8px;
  background: transparent;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.todo-row:hover,
.notice-row:hover {
  background: #f6f9fe;
}

.todo-row:last-child,
.notice-row:last-child {
  border-bottom: 0;
}

.todo-count {
  display: grid;
  min-width: 30px;
  height: 30px;
  place-items: center;
  border-radius: var(--r-card);
  background: var(--warning-bg);
  color: var(--warning);
  font-size: 13px;
  font-weight: 700;
}

.todo-main,
.notice-main {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
  gap: 2px;
}

.todo-main b,
.notice-main b {
  color: var(--ink);
  font-size: 12.5px;
  font-weight: 600;
}

.todo-main em,
.notice-main em {
  overflow: hidden;
  color: var(--ink-4);
  font-size: 11px;
  font-style: normal;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plan-card {
  padding-bottom: 12px;
}

.plan-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  padding: 12px 16px 8px;
}

.plan-grid div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px;
  border-radius: var(--r-card);
  background: var(--hover);
  text-align: center;
}

.plan-grid b {
  color: var(--ink);
  font-size: 18px;
}

.plan-grid span {
  color: var(--ink-4);
  font-size: 10.5px;
}

.plan-card .el-button {
  margin-left: 16px;
}

.plan-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 14px;
  padding: 0 16px 14px;
}

.plan-actions .el-button {
  margin-left: 0;
}

.quick-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 14px 0 6px;
}

.quick {
  margin-left: 0;
  color: var(--ink-3);
  font-size: 12.5px;
}

.quick :deep(.el-icon) {
  color: var(--primary);
  font-size: 14px;
}

.quick:hover {
  border-color: var(--primary-line);
  background: var(--primary-soft);
  color: var(--primary);
}

.quick-tip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  color: var(--ink-4);
  font-size: 11px;
}

@media (max-width: 1240px) {
  .shift-strip {
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
    row-gap: 10px;
  }

  .ss-empty {
    grid-column: span 2;
    padding-right: 0;
  }

  .ss-team {
    padding-right: 0;
  }

  .ss-metrics {
    grid-column: span 2;
    padding: 10px 0 0;
    border-left: 0;
    border-top: 1px solid var(--line-2);
  }

  .wb-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 760px) {
  .shift-strip {
    grid-template-columns: 1fr;
  }

  .ss-main,
  .ss-empty {
    grid-column: auto;
    padding-right: 0;
  }

  .ss-team {
    padding: 10px 0 0;
    border-left: 0;
    border-top: 1px solid var(--line-2);
  }

  .ss-metrics {
    grid-column: auto;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    row-gap: 8px;
  }

  .ss-metric:nth-child(odd)::before {
    display: none;
  }

  .page-head {
    flex-direction: column;
    align-items: flex-start;
  }

  .feed-row {
    grid-template-columns: 1fr;
  }

  .fr-time {
    order: -1;
  }
}
</style>
