<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox, genFileId, type UploadFile, type UploadInstance, type UploadRawFile } from 'element-plus'
import { Download, Upload } from '@element-plus/icons-vue'
import {
  downloadIntegrationTemplate,
  getIntegrationStatus,
  getIntegrationSyncLogs,
  getOutboundLogs,
  importIntegrationData,
} from '@/api/integration'
import { generateAttendanceSamples } from '@/api/dutyAttendance'
import { formatDateTime } from '@/utils/format'
import { useAuthStore } from '@/stores/auth'
import type {
  IntegrationCapability,
  IntegrationImportFailure,
  IntegrationOutboundLog,
  IntegrationStatusValue,
  IntegrationSyncLog,
} from '@/types/integration'

const authStore = useAuthStore()
const readOnly = computed(() => authStore.readOnly)

const loading = ref(false)
const rows = ref<IntegrationCapability[]>([])
const logVisible = ref(false)
const logLoading = ref(false)
const logs = ref<IntegrationSyncLog[]>([])
const logTitle = ref('')
const outboundVisible = ref(false)
const outboundLoading = ref(false)
const outboundLogs = ref<IntegrationOutboundLog[]>([])
const outboundTitle = ref('')
const importVisible = ref(false)
const importing = ref(false)
const importTarget = ref<IntegrationCapability>()
const selectedFile = ref<globalThis.File>()
const uploadRef = ref<UploadInstance>()
const generatingDemo = ref(false)
const importFailures = ref<IntegrationImportFailure[]>([])

/** 手工导入是否为 Excel 模板（历史事件为 xlsx，考勤/仓储为 csv） */
const importIsExcel = computed(() => importTarget.value?.importFormat === 'EXCEL')
const importAccept = computed(() =>
  importIsExcel.value ? '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' : '.csv,text/csv',
)
const importFileLabel = computed(() => (importIsExcel.value ? 'Excel (.xlsx)' : 'CSV (.csv)'))

onMounted(() => {
  void load()
})

async function load() {
  loading.value = true
  try {
    rows.value = await getIntegrationStatus()
  } catch {
    rows.value = []
  } finally {
    loading.value = false
  }
}

function statusType(status: IntegrationStatusValue): 'success' | 'warning' | 'info' | 'primary' {
  if (status === 'LIVE') return 'success'
  if (status === 'MANUAL_IMPORT') return 'primary'
  if (status === 'MOCK') return 'warning'
  return 'info'
}

function resultType(result: string | null): 'success' | 'warning' | 'danger' | 'info' {
  if (result === 'SUCCESS') return 'success'
  if (result === 'SIMULATED' || result === 'PARTIAL') return 'warning'
  if (result === 'FAILED') return 'danger'
  return 'info'
}

function resultText(result: string | null) {
  if (!result) return '—'
  return (
    {
      SUCCESS: '成功',
      PARTIAL: '部分成功',
      FAILED: '失败',
      SIMULATED: '模拟',
      NOT_CONNECTED: '未接入',
    }[result] || result
  )
}

function sourceText(source: string | null | undefined) {
  if (source === 'IMPORT') return '手工导入'
  if (source === 'PUSH') return '外部推送'
  return '—'
}

/** 是否有可查看的记录：本系统自建与完全未接入的能力不展示记录按钮 */
function hasLogs(row: IntegrationCapability) {
  return row.kind === 'INBOUND' || row.kind === 'OUTBOUND'
}

function logButtonText(row: IntegrationCapability) {
  return row.kind === 'OUTBOUND' ? '调用记录' : '同步记录'
}

function openLogs(row: IntegrationCapability) {
  if (row.kind === 'OUTBOUND') {
    void openOutboundLogs(row)
    return
  }
  logTitle.value = `同步记录 · ${row.name}`
  logVisible.value = true
  logLoading.value = true
  logs.value = []
  void (async () => {
    try {
      logs.value = await getIntegrationSyncLogs(row.capability)
    } catch {
      logs.value = []
    } finally {
      logLoading.value = false
    }
  })()
}

async function openOutboundLogs(row: IntegrationCapability) {
  outboundTitle.value = `调用记录 · ${row.name}`
  outboundVisible.value = true
  outboundLoading.value = true
  outboundLogs.value = []
  try {
    outboundLogs.value = await getOutboundLogs(row.capability)
  } catch {
    outboundLogs.value = []
  } finally {
    outboundLoading.value = false
  }
}

function openImport(row: IntegrationCapability) {
  if (readOnly.value) return
  importTarget.value = row
  selectedFile.value = undefined
  importFailures.value = []
  uploadRef.value?.clearFiles()
  importVisible.value = true
}

function onFileChange(file: UploadFile) {
  selectedFile.value = file.raw
}

function onExceed(files: globalThis.File[]) {
  uploadRef.value?.clearFiles()
  const [file] = files
  if (file) {
    const rawFile = file as UploadRawFile
    rawFile.uid = genFileId()
    uploadRef.value?.handleStart(rawFile)
    selectedFile.value = rawFile
  }
}

async function downloadTemplate() {
  if (!importTarget.value) return
  try {
    const blob = await downloadIntegrationTemplate(importTarget.value.capability)
    const suffix = importIsExcel.value ? 'xlsx' : 'csv'
    saveBlob(blob, `${importTarget.value.capability}-导入模板.${suffix}`)
  } catch {
    /* request 层统一提示 */
  }
}

async function generateDemo() {
  if (readOnly.value || generatingDemo.value) return
  const confirmed = await ElMessageBox.confirm(
    '为今天生成演示考勤数据？演示数据只用于演练，正式环境请关闭演示开关。',
    '生成演示考勤',
    { type: 'warning', confirmButtonText: '生成' },
  ).catch(() => false)
  if (!confirmed) return
  generatingDemo.value = true
  try {
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
    const count = await generateAttendanceSamples(today)
    ElMessage.success(count ? `已生成 ${count} 条演示考勤` : '没有符合条件的未同步班次')
    await load()
  } finally {
    generatingDemo.value = false
  }
}

function failureRow(failure: IntegrationImportFailure) {
  return failure.rowNumber ?? failure.row ?? '—'
}

function failureReason(failure: IntegrationImportFailure) {
  return failure.message ?? failure.reason ?? '—'
}

async function copyFailures() {
  const text = importFailures.value
    .map((failure) => `第 ${failureRow(failure)} 行：${failureReason(failure)}`)
    .join('\n')
  try {
    await globalThis.navigator.clipboard.writeText(text)
    ElMessage.success('失败明细已复制')
  } catch {
    ElMessage.warning('复制失败，请手动选择文本复制')
  }
}

async function submitImport() {
  if (!importTarget.value || !selectedFile.value) {
    ElMessage.warning(`请先选择要导入的 ${importFileLabel.value} 文件`)
    return
  }
  importing.value = true
  try {
    const result = await importIntegrationData(importTarget.value.capability, selectedFile.value)
    const failures = result.failures || []
    if (result.failed > 0) {
      // 存在失败行时保留弹窗，直接展示行号与原因，便于修正后重传
      importFailures.value = failures
      ElMessage.warning(
        failures.length
          ? `导入完成：成功 ${result.success} 条，失败 ${result.failed} 条，请按下方明细修正后重新上传`
          : `导入完成：成功 ${result.success} 条，失败 ${result.failed} 条，可在同步记录中查看原因`,
      )
      await load()
      return
    }
    importFailures.value = []
    ElMessage.success(`导入完成：成功 ${result.success} 条`)
    importVisible.value = false
    await load()
  } catch {
    /* request 层统一提示 */
  } finally {
    importing.value = false
  }
}

function saveBlob(blob: globalThis.Blob, fileName: string) {
  const url = globalThis.URL.createObjectURL(blob)
  const anchor = globalThis.document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  anchor.click()
  globalThis.URL.revokeObjectURL(url)
}

defineExpose({ load })
</script>

<template>
  <div class="integration-panel">
    <el-alert
      class="panel-alert"
      type="info"
      :closable="false"
      show-icon
      title="状态按实际接入情况显示：已接入、手工导入、模拟、未接入。手工导入表示当前靠导表录入，尚未接入外部自动推送；模拟与未接入的能力不会产生真实的外部调用。"
    />
    <div class="panel-table">
      <el-table
        v-loading="loading"
        :data="rows"
        row-key="capability"
        stripe
        size="small"
        height="100%"
        empty-text="暂无外部能力"
      >
        <el-table-column label="能力" min-width="190">
          <template #default="{ row }">
            <div class="capability-cell">
              <b>{{ row.name }}</b>
              <em>{{ row.capability }} · {{ row.usage }}</em>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="provider" label="提供方" width="100" align="center" />
        <el-table-column prop="accessMode" label="接入方式" min-width="150" show-overflow-tooltip />
        <el-table-column label="当前状态" width="120" align="center">
          <template #default="{ row }">
            <el-tooltip v-if="row.note" :content="row.note" placement="top">
              <el-tag :type="statusType(row.status)" size="small" effect="plain">
                {{ row.statusText }}
              </el-tag>
            </el-tooltip>
            <el-tag v-else :type="statusType(row.status)" size="small" effect="plain">
              {{ row.statusText }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="最近同步时间" width="160" align="center">
          <template #default="{ row }">{{ formatDateTime(row.lastSyncTime) }}</template>
        </el-table-column>
        <el-table-column label="最近一次结果" min-width="170">
          <template #default="{ row }">
            <el-tooltip v-if="row.lastMessage" :content="row.lastMessage" placement="top">
              <el-tag :type="resultType(row.lastResult)" size="small" effect="plain">
                {{ resultText(row.lastResult) }}
              </el-tag>
            </el-tooltip>
            <span v-else class="muted">{{ resultText(row.lastResult) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="操作" width="250" align="center" class-name="operation-cell">
          <template #default="{ row }">
            <div class="cell-actions">
              <el-button
                v-if="hasLogs(row)"
                v-permission="'emg:config:integration:log'"
                link
                type="primary"
                size="small"
                @click="openLogs(row)"
                >{{ logButtonText(row) }}</el-button
              >
              <el-button
                v-if="row.importable"
                v-permission="'emg:config:integration:import'"
                link
                type="primary"
                size="small"
                :disabled="readOnly"
                @click="openImport(row)"
                >手工导入</el-button
              >
              <el-button
                v-if="row.demoEnabled"
                v-permission="'emg:duty:attendance:handle'"
                link
                type="warning"
                size="small"
                :loading="generatingDemo"
                :disabled="readOnly"
                @click="generateDemo()"
                >生成演示考勤</el-button
              >
            </div>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-drawer v-model="logVisible" :title="logTitle" size="var(--drawer-md)">
      <el-table
        v-loading="logLoading"
        :data="logs"
        row-key="logId"
        stripe
        size="small"
        height="100%"
        empty-text="暂无同步记录"
      >
        <el-table-column prop="batchNo" label="批次号" min-width="180" show-overflow-tooltip />
        <el-table-column label="来源" width="90" align="center">
          <template #default="{ row }">
            <el-tag :type="row.source === 'IMPORT' ? 'primary' : 'success'" size="small" effect="plain">
              {{ sourceText(row.source) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="条数" width="150" align="center">
          <template #default="{ row }">
            {{ row.successCount }}/{{ row.totalCount }}
            <span v-if="row.failCount" class="failed">失败 {{ row.failCount }}</span>
          </template>
        </el-table-column>
        <el-table-column label="结果" width="90" align="center">
          <template #default="{ row }">
            <el-tag :type="resultType(row.status)" size="small" effect="plain">
              {{ resultText(row.status) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="errorMsg" label="失败明细" min-width="220" show-overflow-tooltip>
          <template #default="{ row }">{{ row.errorMsg || '—' }}</template>
        </el-table-column>
        <el-table-column label="接收时间" width="160" align="center">
          <template #default="{ row }">{{ formatDateTime(row.receivedAt) }}</template>
        </el-table-column>
      </el-table>
    </el-drawer>

    <el-drawer v-model="outboundVisible" :title="outboundTitle" size="var(--drawer-md)">
      <el-table
        v-loading="outboundLoading"
        :data="outboundLogs"
        row-key="logId"
        stripe
        size="small"
        height="100%"
        empty-text="暂无调用记录"
      >
        <el-table-column label="调用时间" width="160" align="center">
          <template #default="{ row }">{{ formatDateTime(row.createdAt) }}</template>
        </el-table-column>
        <el-table-column prop="bizType" label="业务类型" width="110" align="center">
          <template #default="{ row }">{{ row.bizType || '—' }}</template>
        </el-table-column>
        <el-table-column prop="receivers" label="接收方" min-width="140" show-overflow-tooltip>
          <template #default="{ row }">{{ row.receivers || '—' }}</template>
        </el-table-column>
        <el-table-column prop="content" label="内容摘要" min-width="200" show-overflow-tooltip>
          <template #default="{ row }">{{ row.content || '—' }}</template>
        </el-table-column>
        <el-table-column label="结果" width="90" align="center">
          <template #default="{ row }">
            <el-tag :type="resultType(row.result)" size="small" effect="plain">
              {{ resultText(row.result) }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="errorMsg" label="失败原因" min-width="160" show-overflow-tooltip>
          <template #default="{ row }">{{ row.errorMsg || '—' }}</template>
        </el-table-column>
      </el-table>
    </el-drawer>

    <el-dialog
      v-model="importVisible"
      :title="`手工导入 · ${importTarget?.name || ''}`"
      width="560px"
      :close-on-click-modal="false"
      :close-on-press-escape="!importing"
      :before-close="(done: () => void) => !importing && done()"
    >
      <div class="import-body">
        <p class="import-tip">
          按模板整理 {{ importFileLabel }} 后导入，数据来源记为手工导入；导入结果与失败原因写入同步记录。
        </p>
        <div class="import-actions">
          <el-button :icon="Download" @click="downloadTemplate">下载模板</el-button>
          <el-upload
            ref="uploadRef"
            :auto-upload="false"
            :limit="1"
            :accept="importAccept"
            :on-change="onFileChange"
            :on-exceed="onExceed"
          >
            <el-button :icon="Upload">选择 {{ importFileLabel }} 文件</el-button>
          </el-upload>
        </div>
        <p v-if="selectedFile" class="selected-file">已选择：{{ selectedFile.name }}</p>
        <div v-if="importFailures.length" class="failure-block">
          <div class="failure-head">
            <span>失败明细（{{ importFailures.length }} 行）</span>
            <el-button link type="primary" size="small" @click="copyFailures()">复制明细</el-button>
          </div>
          <el-table :data="importFailures" size="small" stripe max-height="220">
            <el-table-column label="行号" width="80" align="center">
              <template #default="{ row }">{{ failureRow(row) }}</template>
            </el-table-column>
            <el-table-column prop="externalNo" label="外部编号" width="150">
              <template #default="{ row }">{{ row.externalNo || '—' }}</template>
            </el-table-column>
            <el-table-column label="失败原因" min-width="220">
              <template #default="{ row }">{{ failureReason(row) }}</template>
            </el-table-column>
          </el-table>
        </div>
      </div>
      <template #footer>
        <el-button :disabled="importing" @click="importVisible = false">取消</el-button>
        <el-button type="primary" :loading="importing" @click="submitImport">开始导入</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.integration-panel {
  display: flex;
  height: 100%;
  min-height: 0;
  flex-direction: column;
}

.panel-alert {
  flex: 0 0 auto;
  margin: 10px 16px 0;
}

.panel-table {
  flex: 1;
  min-height: 0;
}

.capability-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.capability-cell b {
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
}

.capability-cell em {
  overflow: hidden;
  color: var(--ink-4);
  font-size: 11px;
  font-style: normal;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cell-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}

.muted,
.failed {
  color: var(--ink-4);
  font-size: 12px;
}

.failed {
  margin-left: 4px;
  color: var(--danger, #dc2626);
}

.import-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.import-tip {
  margin: 0;
  color: var(--ink-3);
  font-size: 12.5px;
  line-height: 1.6;
}

.import-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.selected-file {
  margin: 0;
  color: var(--ink-3);
  font-size: 12px;
}

.failure-block {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.failure-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--danger, #dc2626);
  font-size: 12.5px;
}
</style>
