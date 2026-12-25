<script setup lang="ts">
import { formatDateTime } from '@/utils/format'
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import { getReportPrint } from '@/api/visualization'
import { parseReportContent, reportTypeLabel } from '@/utils/visualization'
import type { Report } from '@/types/visualization'

const route = useRoute()
const router = useRouter()
const report = ref<(Report & { printedAt?: string }) | null>(null)
const loading = ref(true)
const error = ref('')
/** 自动打印定时器，卸载时必须清理，避免离开页面后仍触发打印 */
let printTimer: ReturnType<typeof setTimeout> | null = null

const parsed = computed(() => parseReportContent(report.value?.contentJson || null))
const isPending = computed(() => report.value?.status === 'PENDING')
const isUnconfirmed = computed(() => report.value?.status !== 'CONFIRMED' && report.value?.status !== 'ARCHIVED')
const statusText = computed(() => {
  const s = report.value?.status
  if (s === 'DRAFT') return '草稿（未确认）'
  if (s === 'PENDING') return '审批中（未确认）'
  if (s === 'ARCHIVED') return '已归档'
  if (s === 'CONFIRMED') return '已确认'
  return s || '未确认'
})
const isUploaded = computed(() => report.value?.source === 'UPLOADED')

onMounted(async () => {
  const reportId = Number(route.params.id)
  if (!Number.isFinite(reportId) || reportId <= 0) {
    error.value = '报告编号不正确'
    loading.value = false
    return
  }
  try {
    report.value = await getReportPrint(reportId)
    await nextTick()
    if (route.query.auto !== '0') {
      printTimer = setTimeout(() => printNow(), 400)
    }
  } catch {
    error.value = '报告加载失败或无权查看'
  } finally {
    loading.value = false
  }
})

onUnmounted(() => {
  if (printTimer) {
    clearTimeout(printTimer)
    printTimer = null
  }
})

function printNow() {
  if (isUploaded.value) return
  globalThis.window.print()
}
</script>

<template>
  <div class="print-page">
    <div class="print-toolbar no-print">
      <el-button @click="router.back()">返回</el-button>
      <el-button v-if="!isUploaded" type="primary" @click="printNow">打印</el-button>
    </div>

    <el-alert
      v-if="isUploaded"
      class="no-print"
      type="info"
      :closable="false"
      show-icon
      title="该报告为外部上传原件，请在报告列表中使用「下载原件」查看，系统不提供在线打印。"
    />

    <article v-if="report" class="paper">
      <div v-if="isUnconfirmed" class="draft-banner">
        {{ isPending ? '【审批中 · 未确认】本报告正在审批流程中，尚未最终确认，仅作内部预览，不得对外使用' : '【草稿 · 未确认】本报告尚未审核确认，仅作内部预览，不得对外使用' }}
      </div>
      <h1 class="paper-title">{{ report.title }}</h1>
      <p class="paper-subtitle">{{ reportTypeLabel(report.reportType) }}</p>

      <table class="info-table">
        <tbody>
          <tr>
            <th>报告编号</th>
            <td>{{ report.reportNo }}</td>
            <th>所属机构</th>
            <td>{{ report.orgName }}</td>
          </tr>
          <tr>
            <th>关联对象</th>
            <td>{{ report.relatedLabel || '—' }}</td>
            <th>版本号</th>
            <td>V{{ report.versionNo || 1 }}</td>
          </tr>
          <tr>
            <th>统计周期</th>
            <td>{{ report.period || '—' }}</td>
            <th>报告状态</th>
            <td>{{ statusText }}</td>
          </tr>
          <tr>
            <th>编制人</th>
            <td>{{ report.authorName || '—' }}</td>
            <th>打印时间</th>
            <td>{{ formatDateTime(report.printedAt) }}</td>
          </tr>
          <tr v-if="report.confirmedAt || report.archivedAt">
            <th>确认时间</th>
            <td>{{ formatDateTime(report.confirmedAt) }}</td>
            <th>归档时间</th>
            <td>{{ formatDateTime(report.archivedAt) }}</td>
          </tr>
        </tbody>
      </table>

      <h2>一、报告摘要</h2>
      <p>{{ report.summary || '—' }}</p>

      <h2>二、评估结论</h2>
      <ol v-if="parsed.conclusion.length">
        <li v-for="(item, index) in parsed.conclusion" :key="index">{{ item }}</li>
      </ol>
      <p v-else>无</p>

      <h2>三、主要问题</h2>
      <ol v-if="parsed.problems.length">
        <li v-for="(item, index) in parsed.problems" :key="index">{{ item }}</li>
      </ol>
      <p v-else>无</p>

      <h2>四、工作建议</h2>
      <ol v-if="parsed.suggestions.length">
        <li v-for="(item, index) in parsed.suggestions" :key="index">{{ item }}</li>
      </ol>
      <p v-else>无</p>

      <template v-for="(table, tableIndex) in parsed.tables" :key="tableIndex">
        <h2>{{ table.title }}</h2>
        <table class="data-table">
          <thead>
            <tr>
              <th v-for="header in table.headers" :key="header">{{ header }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, rowIndex) in table.rows" :key="rowIndex">
              <td v-for="(cell, cellIndex) in row" :key="cellIndex">{{ cell }}</td>
            </tr>
          </tbody>
        </table>
      </template>

      <p v-if="report.confirmNote" class="confirm-note">确认意见：{{ report.confirmNote }}</p>
    </article>

    <AppEmptyState v-else-if="!loading" :description="error || '报告不存在'" />
  </div>
</template>

<style scoped>
.print-page {
  min-height: 100vh;
  padding: 24px;
  background: var(--line-3);
}

.print-toolbar {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  max-width: 820px;
  margin: 0 auto 16px;
}

.paper {
  max-width: 820px;
  margin: 0 auto;
  padding: 48px 56px;
  border-radius: 4px;
  background: #fff;
  box-shadow: 0 10px 30px -18px rgb(15 23 42 / 35%);
  color: var(--ink);
  font-size: 13px;
  line-height: 1.8;
}

.paper-title {
  margin: 0;
  font-size: 22px;
  text-align: center;
}

.draft-banner {
  margin-bottom: 14px;
  padding: 8px 12px;
  border: 1px dashed var(--warning);
  border-radius: 4px;
  background: #fff7e6;
  color: #b45309;
  font-size: 12px;
  text-align: center;
}

.paper-subtitle {
  margin: 6px 0 20px;
  color: var(--ink-3);
  font-size: 13px;
  text-align: center;
}

.info-table {
  width: 100%;
  margin-bottom: 18px;
  border-collapse: collapse;
}

.info-table th,
.info-table td {
  padding: 6px 8px;
  border: 1px solid var(--line);
  font-size: 12px;
  text-align: left;
}

.info-table th {
  width: 90px;
  background: #f5f7fa;
  font-weight: 600;
}

h2 {
  margin: 20px 0 8px;
  font-size: 15px;
}

ol {
  margin: 0 0 12px;
  padding-left: 20px;
}

.data-table {
  width: 100%;
  margin-bottom: 14px;
  border-collapse: collapse;
}

.data-table th,
.data-table td {
  padding: 6px 8px;
  border: 1px solid #bfc7d2;
  font-size: 12px;
  text-align: left;
  vertical-align: top;
}

.data-table th {
  background: #f2f4f6;
  font-weight: 600;
}

.confirm-note {
  margin-top: 24px;
  color: var(--ink-3);
  font-size: 12px;
}

@media print {
  :global(body) {
    background: #fff;
  }

  .no-print {
    display: none !important;
  }

  .print-page {
    padding: 0;
    background: #fff;
  }

  .paper {
    max-width: none;
    margin: 0;
    padding: 0;
    box-shadow: none;
  }

  @page {
    size: A4;
    margin: 18mm;
  }
}
</style>
