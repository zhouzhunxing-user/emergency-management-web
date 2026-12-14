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
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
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
  if (status === 'PENDING_REVIEW') return 'warning'
  if (status === 'PENDING') return 'danger'
  if (status === 'PROCESSING') return 'primary'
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
  <section v-loading="loading" class="workbench app-page--scroll">
    <ReadOnlyAlert v-if="authStore.readOnly" />

    <AppPageHeader title="值守工作台">
      <template #meta>
        <span class="eyebrow">{{ data?.date || '' }} {{ data?.weekday || '' }}</span>
        <span v-if="data?.roleLabel" class="muted">当前为「{{ data.roleLabel }}」视角</span>
      </template>
      <template #actions>
        <el-button :icon="Refresh" circle title="刷新" @click="load" />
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

    <section class="shift-strip">
      <template v-if="shift">
        <div class="ss-main">
          <div class="ss-eyebrow">
            <span class="live-dot"></span>当前班次 · {{ shift.name }} · {{ shift.groupName }}
            <span class="ss-sep">|</span>值班长
            <b>{{ shift.leaderName || '—' }}</b>
          </div>
          <div class="ss-time">
            <b>{{ shift.start }}</b><span>—</span><b>{{ shift.end }}</b>
            <em>已运行 {{ shift.elapsedText }}</em>
          </div>
          <div class="ss-track"><span :style="{ width: `${shift.progress}%` }"></span></div>
          <div class="ss-meta">
            <span>距交接 <b>{{ shift.remainText }}</b></span>
            <span>在岗 {{ shift.staff.length }} 人</span>
          </div>
        </div>
        <div class="ss-team">
          <div class="ss-team-h">值班力量</div>
          <div class="ss-team-list">
            <span v-for="person in shift.staff" :key="person.name" class="ss-person">
              <i :class="{ lead: person.role === '值班长' }">{{ person.name.slice(0, 1) }}</i>
              <span>{{ person.name }}</span>
              <em>{{ person.role }}</em>
            </span>
            <span v-if="!shift.staff.length" class="ss-empty-text">班组未配置人员</span>
          </div>
        </div>
      </template>
      <div v-else class="ss-main ss-empty">
        <div class="ss-eyebrow"><span class="live-dot off"></span>当前班次未就绪</div>
        <p>{{ data?.shiftHint || '本月排班尚未发布' }}</p>
        <el-button v-if="canViewScheduleList" link type="primary" @click="go('/duty/schedule')">
          去值班安排<el-icon><ArrowRight /></el-icon>
        </el-button>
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
                <el-tag size="small" effect="plain">{{ item.typeLabel || item.type }}</el-tag>
                <el-tag size="small" effect="plain" type="info">
                  {{ item.sourceLabel || item.source }}
                </el-tag>
                <el-tag size="small" :type="statusTone(item.status)">
                  {{ item.statusLabel || item.status }}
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
          <el-empty
            v-if="!items.length"
            :description="itemTab === 'mine' ? '我的未闭环事项已全部处理' : '当前没有未闭环事项'"
            :image-size="60"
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
            <el-empty v-if="!visibleTodos.length" description="当前没有待办" :image-size="52" />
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
            <el-empty v-if="!noticeList.length" description="暂无通知" :image-size="52" />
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
      <button v-if="canViewRecords" type="button" class="quick" @click="go('/duty/records')">
        <el-icon><Document /></el-icon><span>信息记录</span>
      </button>
      <button v-if="canViewComm" type="button" class="quick" @click="go('/duty/communications')">
        <el-icon><Phone /></el-icon><span>通信受理</span>
      </button>
      <button v-if="canViewPatrol" type="button" class="quick" @click="go('/duty/patrols')">
        <el-icon><View /></el-icon><span>日常巡查</span>
      </button>
      <button
        type="button"
        class="quick"
        @click="go(canViewScheduleList ? '/duty/schedule' : '/duty/schedule?tab=my')"
      >
        <el-icon><Calendar /></el-icon
        ><span>{{ canViewScheduleList ? '值班安排' : '我的值班' }}</span>
      </button>
      <button v-if="canViewAttendance" type="button" class="quick" @click="go('/duty/attendance')">
        <el-icon><Clock /></el-icon><span>考勤管理</span>
      </button>
      <button v-if="canViewHandover" type="button" class="quick" @click="go('/duty/handovers')">
        <el-icon><Connection /></el-icon><span>交接班</span>
      </button>
      <span class="quick-tip">
        <el-icon><Warning /></el-icon>
        办理结果统一回写信息台账，不重复建账
      </span>
    </section>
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
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(240px, 0.8fr) minmax(300px, 0.9fr);
  gap: 20px;
  padding: 18px 22px;
  margin-bottom: 16px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: linear-gradient(135deg, var(--panel) 0%, var(--primary-soft) 100%);
}

.ss-eyebrow {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--ink-3);
  font-size: 12px;
}

.ss-eyebrow b {
  color: var(--ink);
}

.ss-sep {
  color: var(--ink-5);
}

.live-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--success);
  box-shadow: 0 0 0 3px rgba(23, 160, 94, 0.15);
}

.live-dot.off {
  background: var(--ink-5);
  box-shadow: 0 0 0 3px rgba(182, 193, 208, 0.2);
}

.ss-time {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 10px 0 12px;
}

.ss-time b {
  font-size: 30px;
  line-height: 1;
  color: var(--ink);
}

.ss-time span {
  color: var(--ink-4);
}

.ss-time em {
  margin-left: 10px;
  color: var(--brand);
  font-size: 12px;
  font-style: normal;
  font-weight: 600;
}

.ss-track {
  height: 6px;
  border-radius: 999px;
  background: var(--primary-soft);
  overflow: hidden;
}

.ss-track span {
  display: block;
  height: 100%;
  border-radius: 999px;
  background: linear-gradient(90deg, var(--primary), var(--brand));
  transition: width 0.4s ease;
}

.ss-meta {
  display: flex;
  justify-content: space-between;
  margin-top: 8px;
  color: var(--text-secondary);
  font-size: 12px;
}

.ss-meta b {
  color: var(--ink);
}

.ss-team-h {
  margin-bottom: 8px;
  color: var(--text-secondary);
  font-size: 12px;
}

.ss-team-list {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.ss-person {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 9px 4px 4px;
  border: 1px solid var(--line-2);
  border-radius: 999px;
  background: var(--panel);
  font-size: 12px;
  color: var(--ink-2);
}

.ss-person i {
  display: grid;
  width: 22px;
  height: 22px;
  place-items: center;
  border-radius: 50%;
  background: var(--primary-soft);
  color: var(--brand);
  font-size: 10px;
  font-style: normal;
  font-weight: 700;
}

.ss-person i.lead {
  background: var(--brand);
  color: var(--panel);
}

.ss-person em {
  color: var(--ink-4);
  font-size: 10px;
  font-style: normal;
}

.ss-empty-text {
  color: var(--ink-4);
  font-size: 12px;
}

.ss-empty {
  grid-column: span 2;
}

.ss-empty p {
  margin: 8px 0 4px;
  color: var(--text-secondary);
  font-size: 12px;
}

.ss-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.ss-metric {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  border: 1px solid var(--line-2);
  border-radius: 9px;
  background: var(--panel);
}

.ss-metric span {
  color: var(--text-secondary);
  font-size: 11.5px;
}

.ss-metric b {
  font-size: 22px;
  color: var(--ink);
}

.ss-metric b small {
  margin-left: 3px;
  color: var(--ink-4);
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
  gap: 16px;
}

.card {
  border: 1px solid var(--border-color);
  border-radius: var(--r-card);
  background: var(--panel);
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
  margin: 0 0 4px;
  font-size: 15px;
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
  padding: 12px 0;
  border-bottom: 1px dashed var(--line-3);
  cursor: pointer;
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
  left: -16px;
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
  width: 100%;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
  border: 0;
  border-bottom: 1px dashed var(--line-3);
  background: transparent;
  text-align: left;
  cursor: pointer;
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
  gap: 4px 12px;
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
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 12px;
  border: 1px solid var(--border-color);
  border-radius: var(--r-card);
  background: var(--panel);
  color: var(--ink-3);
  font-size: 12px;
  cursor: pointer;
}

.quick:hover {
  border-color: var(--primary-line);
  color: var(--brand);
}

.quick-tip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: auto;
  color: var(--ink-4);
  font-size: 11px;
}

@media (max-width: 1180px) {
  .shift-strip {
    grid-template-columns: 1fr;
  }

  .ss-empty {
    grid-column: auto;
  }

  .wb-grid {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 720px) {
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
