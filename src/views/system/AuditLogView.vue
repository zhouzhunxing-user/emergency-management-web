<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { Download, FolderOpened, Refresh, Search } from '@element-plus/icons-vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import {
  archiveOperationLogs,
  countArchivableLogs,
  exportOperationLogs,
  getAuditArchivePolicy,
  pageOperationLogs,
} from '@/api/audit'
import {
  AUDIT_ACTION_OPTIONS,
  AUDIT_MODULE_OPTIONS,
  getResultLabel,
  getResultTagType,
} from '@/config/audit'
import type { AuditArchivePolicy, OperationLog, OperationLogQueryRequest } from '@/types/audit'

const authStore = useAuthStore()
const logs = ref<OperationLog[]>([])
const total = ref(0)
const loading = ref(false)
const detailVisible = ref(false)
const detail = ref<OperationLog>()

const archiveVisible = ref(false)
const archiveDays = ref(90)
const archivePolicy = ref<AuditArchivePolicy>()
const archiveCount = ref<number>()
const archiveLoading = ref(false)

const query = reactive({
  dateRange: defaultDateRange(),
  keyword: '',
  module: '',
  action: '',
  result: '' as '' | 0 | 1,
  includeArchived: false,
  pageNum: 1,
  pageSize: 20,
})

onMounted(() => {
  void loadLogs()
})

function defaultDateRange(): string[] {
  const end = new Date()
  const start = new Date()
  start.setDate(start.getDate() - 6)
  return [formatDate(start), formatDate(end)]
}

function formatDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

function buildParams(): OperationLogQueryRequest {
  return {
    startDate: query.dateRange?.[0] || undefined,
    endDate: query.dateRange?.[1] || undefined,
    keyword: query.keyword.trim() || undefined,
    module: query.module || undefined,
    action: query.action || undefined,
    result: query.result === '' ? undefined : query.result,
    includeArchived: query.includeArchived || undefined,
  }
}

async function loadLogs() {
  loading.value = true
  try {
    const page = await pageOperationLogs({
      ...buildParams(),
      pageNum: query.pageNum,
      pageSize: query.pageSize,
    })
    logs.value = page.records
    total.value = page.total
  } catch {
    logs.value = []
    total.value = 0
  } finally {
    loading.value = false
  }
}

function handleSearch() {
  query.pageNum = 1
  void loadLogs()
}

function handleReset() {
  Object.assign(query, {
    dateRange: defaultDateRange(),
    keyword: '',
    module: '',
    action: '',
    result: '',
    includeArchived: false,
    pageNum: 1,
  })
  void loadLogs()
}

function handlePageChange(page: number) {
  query.pageNum = page
  void loadLogs()
}

function handleSizeChange(size: number) {
  query.pageSize = size
  query.pageNum = 1
  void loadLogs()
}

function openDetail(row: OperationLog) {
  detail.value = row
  detailVisible.value = true
}

function objectText(row: OperationLog) {
  if (row.objectLabel) {
    return row.objectLabel
  }
  return row.objectType && row.objectId ? `${row.objectType} #${row.objectId}` : '—'
}

function objectSubText(row: OperationLog) {
  if (row.objectLabel && row.objectType && row.objectId) {
    return `${row.objectType} #${row.objectId}`
  }
  return row.objectType || ''
}

async function handleExport() {
  const blob = await exportOperationLogs(buildParams())
  const url = globalThis.URL.createObjectURL(blob)
  const link = globalThis.document.createElement('a')
  link.href = url
  link.download = `审计日志-${formatDate(new Date())}.csv`
  link.click()
  globalThis.URL.revokeObjectURL(url)
  ElMessage.success('日志已导出')
}

async function openArchive() {
  archiveVisible.value = true
  archiveCount.value = undefined
  archivePolicy.value = undefined
  try {
    archivePolicy.value = await getAuditArchivePolicy()
    archiveDays.value = archivePolicy.value.keepDays
  } catch {
    // 请求层已提示；手动归档仍可用。
  }
  await refreshArchiveCount()
}

async function refreshArchiveCount() {
  archiveCount.value = undefined
  try {
    archiveCount.value = await countArchivableLogs(archiveDays.value)
  } catch {
    archiveCount.value = undefined
  }
}

async function confirmArchive() {
  if (!archiveCount.value) {
    ElMessage.info('没有到期可归档的日志')
    return
  }
  try {
    await ElMessageBox.confirm(
      `将归档 ${archiveDays.value} 天前的日志，本次最多 ${archivePolicy.value?.manualBatchSize ?? 500} 条。归档后默认列表不再显示，需要时勾选“含已归档”可查看，确定继续吗？`,
      '归档确认',
      { type: 'warning', confirmButtonText: '确定归档', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  archiveLoading.value = true
  try {
    const archived = await archiveOperationLogs(archiveDays.value)
    ElMessage.success(`已归档 ${archived} 条日志`)
    if (archived < archiveCount.value) await refreshArchiveCount()
    else archiveVisible.value = false
    await loadLogs()
  } finally {
    archiveLoading.value = false
  }
}
</script>

<template>
  <section class="audit-page">
    <header class="page-header">
      <div class="page-title">
        <h2>审计日志</h2>
        <el-tag type="info" effect="plain" size="small">只读留痕</el-tag>
      </div>
      <div class="header-actions">
        <el-button :icon="Refresh" circle title="刷新" @click="loadLogs" />
        <el-button v-permission="'sys:audit:export'" :icon="Download" @click="handleExport"
          >导出</el-button
        >
        <el-button
          v-if="!authStore.readOnly"
          v-permission="'sys:audit:archive'"
          :icon="FolderOpened"
          @click="openArchive"
          >归档</el-button
        >
      </div>
    </header>

    <div class="page-card">
      <div class="filter-bar">
        <el-date-picker
          v-model="query.dateRange"
          type="daterange"
          value-format="YYYY-MM-DD"
          start-placeholder="开始日期"
          end-placeholder="结束日期"
          range-separator="至"
          class="range-filter"
        />
        <el-input
          v-model="query.keyword"
          class="keyword-input"
          clearable
          placeholder="搜索操作人 / 对象 / 摘要"
          :prefix-icon="Search"
          @keyup.enter="handleSearch"
        />
        <el-select v-model="query.module" clearable placeholder="全部模块" class="filter-select">
          <el-option
            v-for="item in AUDIT_MODULE_OPTIONS"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
        <el-select v-model="query.action" clearable placeholder="全部动作" class="filter-select">
          <el-option
            v-for="item in AUDIT_ACTION_OPTIONS"
            :key="item.value"
            :label="item.label"
            :value="item.value"
          />
        </el-select>
        <el-select v-model="query.result" clearable placeholder="全部结果" class="result-filter">
          <el-option label="成功" :value="1" />
          <el-option label="失败" :value="0" />
        </el-select>
        <el-checkbox v-model="query.includeArchived" @change="handleSearch">含已归档</el-checkbox>
        <el-button type="primary" :icon="Search" @click="handleSearch">查询</el-button>
        <el-button :icon="Refresh" @click="handleReset">重置</el-button>
      </div>

      <div class="table-body">
        <el-table v-loading="loading" :data="logs" row-key="logId" height="100%" stripe>
          <el-table-column prop="createTime" label="操作时间" width="152" />
          <el-table-column label="操作人" width="150">
            <template #default="{ row }">
              <div class="person-cell">
                <strong>{{ row.operatorName || '未登录' }}</strong>
                <span>{{ row.orgName || '—' }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column prop="module" label="模块" width="100" />
          <el-table-column label="动作" width="100">
            <template #default="{ row }">
              <el-tag size="small" effect="plain">{{ row.action }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="对象" min-width="240">
            <template #default="{ row }">
              <div class="object-cell">
                <strong>{{ objectText(row) }}</strong>
                <span v-if="objectSubText(row)">{{ objectSubText(row) }}</span>
              </div>
            </template>
          </el-table-column>
          <el-table-column label="结果" width="84" align="center">
            <template #default="{ row }">
              <el-tag :type="getResultTagType(row.result)" size="small" effect="light">
                {{ getResultLabel(row.result) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="74" fixed="right" align="center">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click="openDetail(row)">查看</el-button>
            </template>
          </el-table-column>
          <template #empty>
            <div class="empty-state">
              <strong>当前条件下没有操作记录</strong>
              <span>可放宽时间范围，或清空模块与动作筛选后重试。</span>
            </div>
          </template>
        </el-table>
      </div>

      <div class="card-footer">
        <span>共 {{ total }} 条 · 只读留痕，不可修改或删除</span>
        <el-pagination
          :current-page="query.pageNum"
          :page-size="query.pageSize"
          :page-sizes="[20, 50, 100]"
          :total="total"
          layout="sizes, prev, pager, next, jumper"
          background
          @current-change="handlePageChange"
          @size-change="handleSizeChange"
        />
      </div>
    </div>

    <el-drawer v-model="detailVisible" title="操作详情" size="620px">
      <div v-if="detail" class="detail-panel">
        <div class="detail-head">
          <div>
            <span class="detail-code">{{ detail.createTime }}</span>
            <h3>{{ detail.summary || `${detail.action}${detail.objectType || ''}` }}</h3>
            <div class="detail-tags">
              <el-tag type="info" effect="plain">{{ detail.module }}</el-tag>
              <el-tag effect="plain">{{ detail.action }}</el-tag>
              <el-tag :type="getResultTagType(detail.result)" effect="light">
                {{ getResultLabel(detail.result) }}
              </el-tag>
              <el-tag v-if="detail.archived" type="warning" effect="plain">已归档</el-tag>
            </div>
          </div>
        </div>

        <el-descriptions :column="2" border>
          <el-descriptions-item label="操作人">
            {{ detail.operatorName || '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="所属机构">{{ detail.orgName || '—' }}</el-descriptions-item>
          <el-descriptions-item label="所属班次">{{
            detail.shiftName || '—'
          }}</el-descriptions-item>
          <el-descriptions-item label="对象类型">{{
            detail.objectType || '—'
          }}</el-descriptions-item>
          <el-descriptions-item label="对象标识">
            {{ detail.objectLabel || '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="对象ID">{{ detail.objectId || '—' }}</el-descriptions-item>
          <el-descriptions-item label="请求">
            {{ detail.requestMethod || '' }} {{ detail.requestUri || '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="客户端IP">{{ detail.clientIp || '—' }}</el-descriptions-item>
          <el-descriptions-item label="耗时">
            {{ detail.durationMs != null ? `${detail.durationMs} ms` : '—' }}
          </el-descriptions-item>
          <el-descriptions-item label="归档时间">
            {{ detail.archivedAt || '—' }}
            <span v-if="detail.archiveMode"
              >（{{ detail.archiveMode === 'AUTO' ? '自动' : '手动' }}）</span
            >
          </el-descriptions-item>
        </el-descriptions>

        <section v-if="detail.errorMsg" class="detail-section">
          <h4>失败原因</h4>
          <el-alert type="error" :closable="false" :title="detail.errorMsg" />
        </section>

        <p class="muted">为保护个人信息和凭据，审计日志不展示请求正文。</p>
      </div>
    </el-drawer>

    <el-dialog v-model="archiveVisible" title="归档到期日志" width="460px">
      <el-form label-position="top">
        <p v-if="archivePolicy" class="archive-tip">
          {{
            archivePolicy.enabled
              ? `自动归档已启用，保留最近 ${archivePolicy.keepDays} 天在默认列表。`
              : '自动归档未启用。'
          }}
          手动归档每次最多 {{ archivePolicy.manualBatchSize }} 条，不删除原始记录。
        </p>
        <el-form-item label="保留天数">
          <el-input-number
            v-model="archiveDays"
            :min="1"
            :max="3650"
            :step="30"
            controls-position="right"
            @change="refreshArchiveCount"
          />
        </el-form-item>
        <div class="archive-tip">
          将归档 <strong>{{ archiveDays }}</strong> 天前的日志，共
          <strong>{{ archiveCount ?? '—' }}</strong>
          条。归档后默认列表不再显示，需要时勾选“含已归档”可查看。
        </div>
      </el-form>
      <template #footer>
        <el-button @click="archiveVisible = false">取消</el-button>
        <el-button
          type="primary"
          :disabled="!archiveCount"
          :loading="archiveLoading"
          @click="confirmArchive"
          >确定归档</el-button
        >
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.audit-page {
  display: flex;
  height: 100%;
  min-height: 0;
  flex-direction: column;
  gap: 12px;
}

.page-header {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.page-title {
  display: flex;
  align-items: center;
  gap: 10px;
}

.page-title h2 {
  margin: 0;
  color: var(--ink);
  font-size: 18px;
}

.page-card {
  display: flex;
  flex: 1;
  min-height: 0;
  flex-direction: column;
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: #fff;
  box-shadow: 0 2px 8px rgb(15 23 42 / 3%);
}

.filter-bar {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 12px 16px;
  border-bottom: 1px solid var(--line-2);
}

.range-filter {
  width: 240px;
}

.keyword-input {
  width: 220px;
}

.filter-select {
  width: 124px;
}

.result-filter {
  width: 110px;
}

.table-body {
  flex: 1;
  min-height: 0;
  padding: 0 16px;
}

.table-body :deep(.el-table th.el-table__cell) {
  height: 42px;
  color: var(--ink-3);
  font-size: 12px;
}

.table-body :deep(.el-table td.el-table__cell) {
  height: 50px;
}

.person-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.person-cell strong {
  color: var(--ink-2);
  font-size: 13px;
  font-weight: 500;
}

.person-cell span {
  color: var(--ink-4);
  font-size: 11px;
}

.object-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.object-cell strong {
  overflow: hidden;
  color: var(--ink-2);
  font-size: 13px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.object-cell span {
  color: var(--ink-4);
  font-size: 11px;
}

.empty-state {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 28px 0;
  color: var(--ink-4);
  font-size: 12px;
}

.empty-state strong {
  color: #4a5863;
  font-size: 13px;
}

.card-footer {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: space-between;
  padding: 10px 16px;
  border-top: 1px solid var(--line-2);
  color: var(--ink-4);
  font-size: 12px;
}

.detail-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.detail-head h3 {
  margin: 4px 0 8px;
  color: var(--ink);
  font-size: 16px;
}

.detail-code {
  color: var(--ink-4);
  font-size: 12px;
}

.detail-tags {
  display: flex;
  gap: 6px;
}

.detail-section h4 {
  margin: 0 0 8px;
  color: var(--ink-2);
  font-size: 13px;
}

.detail-section .muted {
  margin: 0;
  color: var(--ink-4);
  font-size: 12px;
}

.content-block {
  max-height: 320px;
  margin: 0;
  padding: 12px;
  overflow: auto;
  border-radius: 6px;
  background: #f6f8f9;
  color: var(--ink-2);
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-all;
}

.archive-tip {
  color: #5c6b76;
  font-size: 12px;
  line-height: 1.7;
}
</style>
