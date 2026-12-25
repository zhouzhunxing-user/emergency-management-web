<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Refresh, Search, Setting } from '@element-plus/icons-vue'
import AppPageHeader from '@/components/common/AppPageHeader.vue'
import AppWorkspaceCard from '@/components/common/AppWorkspaceCard.vue'
import AppPagination from '@/components/common/AppPagination.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import ReadOnlyAlert from '@/components/common/ReadOnlyAlert.vue'
import AppApprovalPanel from '@/components/common/AppApprovalPanel.vue'
import {
  approvalStatusLabels,
  approvalStatusTone,
  getApprovalInstanceDetail,
  pageApprovalInstances,
  type ApprovalInstanceDetail,
  type ApprovalInstanceRow,
  type ApprovalSummaryField,
} from '@/api/approval'
import { setApprovalTodoCount } from '@/composables/useApprovalBadge'
import { useAuthStore } from '@/stores/auth'
import { flattenMenus, normalizeMenuPath } from '@/utils/menu'
import { formatDateTime } from '@/utils/format'

const route = useRoute()
const router = useRouter()
const authStore = useAuthStore()

const BIZ_TYPE_OPTIONS = [
  { value: 'DUTY_DOCUMENT', label: '收发文审批' },
  { value: 'PATROL_PLAN', label: '日常巡查审批' },
  { value: 'ASSURANCE_TASK', label: '保障任务验收' },
  { value: 'ATTENDANCE_APP', label: '考勤请假加班审批' },
  { value: 'DUTY_TRANSFER', label: '值班转办交办审批' },
  { value: 'PLAN_DOC', label: '应急预案审批' },
  { value: 'PLAN_TEMPLATE_APPLY', label: '预案模板使用申请' },
  { value: 'KNOWLEDGE_DOC', label: '知识文献审核' },
  { value: 'STOCK_MOVE', label: '物资出入库审批' },
  { value: 'STOCK_CHECK', label: '物资盘点审批' },
  { value: 'STOCK_TRANSFER', label: '物资调拨审批' },
  { value: 'EVAL_REPORT', label: '评估报告审核' },
]

const STATUS_OPTIONS = [
  { value: 'PENDING', label: '待审批' },
  { value: 'APPROVED', label: '已通过' },
  { value: 'REJECTED', label: '已退回' },
  { value: 'WITHDRAWN', label: '已撤回' },
  { value: 'CANCELLED', label: '已撤销' },
]

const activeScope = ref<'TODO' | 'MINE' | 'DONE' | 'ALL'>('TODO')
const query = reactive({
  bizType: '',
  status: '',
  keyword: '',
  page: 1,
  size: 20,
})

const loading = ref(false)
const rows = ref<ApprovalInstanceRow[]>([])
const total = ref(0)
const todoCount = ref(0)
const drawerOpen = ref(false)
const currentRow = ref<ApprovalInstanceRow | null>(null)
const summaryFields = ref<ApprovalSummaryField[]>([])

const readOnly = computed(() => authStore.readOnly)
const canConfigFlows = computed(
  () =>
    authStore.hasPermission('emg:config:approval:edit') &&
    authStore.hasPermission('emg:config:view'),
)

function goFlowConfig() {
  void router.push({ path: '/config', query: { tab: 'approval' } })
}

function statusText(code: string) {
  return approvalStatusLabels[code] || code
}

async function load(resetPage = false) {
  if (resetPage) query.page = 1
  loading.value = true
  try {
    const res = await pageApprovalInstances({
      scope: activeScope.value,
      bizType: query.bizType || undefined,
      status: activeScope.value === 'TODO' ? undefined : query.status || undefined,
      keyword: query.keyword.trim() || undefined,
      page: query.page,
      size: query.size,
    })
    rows.value = res.records || []
    total.value = res.total || 0
    todoCount.value = readOnly.value ? 0 : res.todoCount || 0
    setApprovalTodoCount(todoCount.value)
  } finally {
    loading.value = false
  }
}

function resetFilters() {
  query.bizType = ''
  query.status = ''
  query.keyword = ''
  void load(true)
}

function openDetail(row: ApprovalInstanceRow) {
  currentRow.value = row
  summaryFields.value = []
  drawerOpen.value = true
}

function jumpToBiz(row: ApprovalInstanceRow) {
  if (!row.routePath || !canJumpToBiz(row)) return
  drawerOpen.value = false
  void router.push(row.routePath)
}

/**
 * 原单据路由可达性校验：菜单未注册或缺少目标路由权限时，禁止跳转，避免直撞 /403。
 *
 * @param row 审批实例
 * @returns 当前账号是否可访问原业务页面
 */
function canJumpToBiz(row: ApprovalInstanceRow): boolean {
  const raw = (row.routePath || '').trim()
  if (!raw) return false
  const path = normalizeMenuPath(raw.split('?')[0].split('#')[0])
  if (!path) return false
  const resolved = router.resolve(raw)
  // 未注册路由会落到 404/403 兜底，菜单不可达
  if (
    !resolved.matched.length ||
    resolved.name === 'GlobalNotFound' ||
    resolved.name === 'NotFound' ||
    resolved.name === 'Forbidden'
  ) {
    return false
  }
  const menus = flattenMenus(authStore.userInfo?.menus || [])
  if (menus.some(({ node }) => normalizeMenuPath(node.route || '') === path)) {
    return true
  }
  const permission = resolved.meta?.permission as string | string[] | undefined
  if (!permission) return false
  return Array.isArray(permission)
    ? permission.some((code) => authStore.hasPermission(code))
    : authStore.hasPermission(permission)
}

function handleApprovalLoaded(detail: ApprovalInstanceDetail | null) {
  summaryFields.value = detail?.summaryFields || []
}

function handleApprovalChanged(updated: ApprovalInstanceRow | null) {
  if (updated) {
    currentRow.value = updated
  }
  void load(false)
}

async function openFromQuery() {
  const raw = route.query.instanceId
  const id = Number(Array.isArray(raw) ? raw[0] : raw)
  if (!Number.isSafeInteger(id) || id <= 0) return
  try {
    const detail = await getApprovalInstanceDetail(id)
    if (detail?.instance) {
      currentRow.value = detail.instance
      drawerOpen.value = true
    }
  } catch {
    // 无权或不存在时由请求拦截器统一提示
  }
}

watch(
  () => route.query.instanceId,
  () => {
    void openFromQuery()
  },
)

watch(activeScope, () => {
  query.status = ''
  void load(true)
})

watch(
  () => [authStore.userInfo?.currentOrgId, authStore.userInfo?.includeChildren],
  () => {
    drawerOpen.value = false
    currentRow.value = null
    void load(true)
  },
)

onMounted(async () => {
  await load(true)
  await openFromQuery()
})
</script>

<template>
  <section class="approval-page app-page--fixed">
    <AppPageHeader title="审批中心">
      <template #tabs>
        <el-radio-group v-model="activeScope" aria-label="审批视图">
          <el-radio-button value="TODO">
            待我审批<span v-if="!readOnly && todoCount > 0" class="app-tab-count is-danger">{{
              todoCount
            }}</span>
          </el-radio-button>
          <el-radio-button value="MINE">我发起的</el-radio-button>
          <el-radio-button value="DONE">我已审批</el-radio-button>
          <el-radio-button value="ALL">全部记录</el-radio-button>
        </el-radio-group>
      </template>
      <template #actions>
        <el-button v-if="canConfigFlows" :icon="Setting" @click="goFlowConfig">流程配置</el-button>
      </template>
    </AppPageHeader>

    <ReadOnlyAlert v-if="readOnly" />

    <div class="app-page__body">
      <AppWorkspaceCard :padded="false">
        <template #toolbar>
          <AppFilterBar actions-end>
            <el-input
              v-model="query.keyword"
              class="app-filter-keyword"
              placeholder="搜索单号、标题或发起人"
              clearable
              @keyup.enter="load(true)"
              @clear="load(true)"
            />
            <el-select
              v-model="query.bizType"
              placeholder="业务类型"
              clearable
              @change="load(true)"
            >
              <el-option v-for="item in BIZ_TYPE_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
            <el-select
              v-if="activeScope !== 'TODO'"
              v-model="query.status"
              placeholder="审批状态"
              clearable
              @change="load(true)"
            >
              <el-option v-for="item in STATUS_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
            <template #actions>
              <el-button type="primary" :icon="Search" :loading="loading" @click="load(true)">查询</el-button>
              <el-button @click="resetFilters">重置</el-button>
              <el-button :icon="Refresh" circle title="刷新" aria-label="刷新" :loading="loading" @click="load(false)" />
            </template>
          </AppFilterBar>
        </template>

        <div class="table-wrap">
        <div class="table-body">
        <el-table
          v-loading="loading"
          :data="rows"
          size="small"
          row-key="instanceId"
          height="100%"
          class="approval-table"
          @row-click="openDetail"
        >
          <el-table-column
            v-if="readOnly"
            prop="orgName"
            label="所属机构"
            width="110"
            show-overflow-tooltip
          >
            <template #default="{ row }">{{ row.orgName || '—' }}</template>
          </el-table-column>
          <el-table-column prop="bizTypeName" label="业务类型" width="110" show-overflow-tooltip />
          <el-table-column prop="bizNo" label="单号" width="135" show-overflow-tooltip>
            <template #default="{ row }">{{ row.bizNo || '—' }}</template>
          </el-table-column>
          <el-table-column prop="bizTitle" label="审批事项" min-width="140" show-overflow-tooltip />
          <el-table-column prop="applicantName" label="发起人" width="80" show-overflow-tooltip>
            <template #default="{ row }">{{ row.applicantName || '—' }}</template>
          </el-table-column>
          <el-table-column label="当前进度" width="130" show-overflow-tooltip>
            <template #default="{ row }">
              <span v-if="row.totalSteps > 0">
                {{ row.currentNodeName || '审批中' }}（{{ Math.min(row.currentStep || 1, row.totalSteps) }}/{{ row.totalSteps }}）
              </span>
              <span v-else>{{ row.currentNodeName || '免审直通' }}</span>
            </template>
          </el-table-column>
          <el-table-column label="状态" width="80" align="center">
            <template #default="{ row }">
              <AppStatusTag
                :status="statusText(row.status)"
                :type="approvalStatusTone(row.status)"
              />
            </template>
          </el-table-column>
          <el-table-column prop="createTime" label="发起时间" width="135">
            <template #default="{ row }">{{ formatDateTime(row.createTime) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="110" fixed="right" align="center">
            <template #default="{ row }">
              <el-button link type="primary" @click.stop="openDetail(row)">
                {{ row.canApprove ? '去办理' : '查看详情' }}
              </el-button>
              <el-button
                v-if="row.routePath && canJumpToBiz(row)"
                link
                type="info"
                @click.stop="jumpToBiz(row)"
              >
                原单据
              </el-button>
            </template>
          </el-table-column>
          <template #empty>
            <AppEmptyState compact description="暂无审批记录" />
          </template>
        </el-table>
        </div>
        </div>

        <template #footer>
          <AppPagination
            v-model:page="query.page"
            v-model:page-size="query.size"
            :total="total"
            @change="load(false)"
          />
        </template>
      </AppWorkspaceCard>
    </div>

    <el-drawer
      v-model="drawerOpen"
      size="var(--drawer-md)"
      destroy-on-close
      :title="currentRow ? `${currentRow.bizTypeName} · ${currentRow.bizTitle}` : '审批详情'"
    >
      <template v-if="currentRow">
        <el-descriptions :column="2" border size="small" class="drawer-meta">
          <el-descriptions-item label="业务类型">{{ currentRow.bizTypeName }}</el-descriptions-item>
          <el-descriptions-item label="状态">
            <AppStatusTag
              :status="statusText(currentRow.status)"
              :type="approvalStatusTone(currentRow.status)"
            />
          </el-descriptions-item>
          <el-descriptions-item label="业务单号">{{ currentRow.bizNo || '—' }}</el-descriptions-item>
          <el-descriptions-item label="发起人">{{ currentRow.applicantName || '—' }}</el-descriptions-item>
          <el-descriptions-item label="所属机构">{{ currentRow.orgName || '—' }}</el-descriptions-item>
          <el-descriptions-item label="发起时间">{{ formatDateTime(currentRow.createTime) }}</el-descriptions-item>
        </el-descriptions>

        <div v-if="summaryFields.length" class="drawer-summary">
          <div class="drawer-summary__title">原单据核心摘要</div>
          <el-descriptions :column="2" border size="small">
            <el-descriptions-item
              v-for="field in summaryFields"
              :key="field.label"
              :label="field.label"
              :span="field.value.length > 24 ? 2 : 1"
            >
              {{ field.value }}
            </el-descriptions-item>
          </el-descriptions>
        </div>

        <div v-if="currentRow.routePath" class="drawer-jump">
          <el-button
            v-if="canJumpToBiz(currentRow)"
            size="small"
            plain
            type="primary"
            @click="jumpToBiz(currentRow)"
          >
            跳转到原业务页面查看完整内容
          </el-button>
          <span v-else class="drawer-jump__hint">
            当前账号无原业务页面菜单权限，请在上方查看核心摘要并办理
          </span>
        </div>

        <AppApprovalPanel
          :instance-id="currentRow.instanceId"
          :show-actions="!readOnly"
          @loaded="handleApprovalLoaded"
          @changed="handleApprovalChanged"
        />
      </template>
    </el-drawer>
  </section>
</template>

<style scoped>
.approval-page {
  gap: var(--space-3);
}

.table-wrap {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  padding: 0 16px;
}

.table-body {
  flex: 1;
  min-height: 0;
}

.approval-table :deep(.el-table__row) {
  cursor: pointer;
}

.drawer-meta {
  margin-bottom: 12px;
}

.drawer-summary {
  margin-bottom: 12px;
}

.drawer-summary__title {
  margin-bottom: 6px;
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 600;
}

.drawer-jump {
  margin-bottom: 14px;
}

.drawer-jump__hint {
  color: var(--text-secondary);
  font-size: 12px;
}
</style>
