<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Refresh, Search } from '@element-plus/icons-vue'
import {
  getScheduledJobRuns,
  getScheduledJobs,
  resetScheduledJob,
  runScheduledJob,
  saveScheduledJob,
} from '@/api/scheduledJob'
import AppPagination from '@/components/common/AppPagination.vue'
import { useAuthStore } from '@/stores/auth'
import type {
  ScheduledJob,
  ScheduledJobRun,
  ScheduledJobRunStatus,
  ScheduledJobSaveData,
  ScheduledJobTrigger,
} from '@/types/scheduledJob'

type IntervalUnit = 'MINUTE' | 'HOUR'
type EnabledFilter = '' | 0 | 1

const MODULE_ORDER = ['应急值守', '应急资源', '应急预案', '应急评估', '系统运维']

const authStore = useAuthStore()
const readOnly = computed(() => authStore.readOnly)
const canEdit = computed(() => authStore.hasPermission('emg:config:job:edit'))
const canRun = computed(() => authStore.hasPermission('emg:config:job:run'))

const loading = ref(false)
const jobs = ref<ScheduledJob[]>([])
const moduleFilter = ref('')
const enabledFilter = ref<EnabledFilter>('')
const keyword = ref('')

const savingCodes = reactive(new Set<string>())
const runningCodes = reactive(new Set<string>())

const configVisible = ref(false)
const configSubmitting = ref(false)
const configJob = ref<ScheduledJob>()
const configForm = reactive({
  triggerType: 'INTERVAL' as ScheduledJobTrigger,
  intervalValue: 60,
  intervalUnit: 'MINUTE' as IntervalUnit,
  dailyTime: '08:30',
  enabled: 1,
})

const runsVisible = ref(false)
const runsJob = ref<ScheduledJob>()
const runsLoading = ref(false)
const runs = ref<ScheduledJobRun[]>([])
const runsTotal = ref(0)
const runsPage = ref(1)
const runsPageSize = ref(10)
const runsStatus = ref<'' | ScheduledJobRunStatus>('')

const moduleOptions = computed(() => {
  const present = new Set(jobs.value.map((job) => job.module))
  return MODULE_ORDER.filter((module) => present.has(module))
})

const filteredJobs = computed(() => {
  const lower = keyword.value.trim().toLowerCase()
  return jobs.value.filter((job) => {
    if (moduleFilter.value && job.module !== moduleFilter.value) {
      return false
    }
    if (enabledFilter.value !== '' && job.enabled !== enabledFilter.value) {
      return false
    }
    if (lower) {
      const name = job.jobName?.toLowerCase() || ''
      const code = job.jobCode?.toLowerCase() || ''
      if (!name.includes(lower) && !code.includes(lower)) {
        return false
      }
    }
    return true
  })
})

const intervalMax = computed(() => (configForm.intervalUnit === 'HOUR' ? 168 : 10080))

watch(
  [() => authStore.userInfo?.currentOrgId, () => authStore.readOnly],
  () => {
    configVisible.value = false
    runsVisible.value = false
    moduleFilter.value = ''
    enabledFilter.value = ''
    keyword.value = ''
    void load()
  },
)

watch(runsStatus, () => {
  runsPage.value = 1
  void loadRuns()
})

onMounted(() => {
  void load()
})

async function load() {
  loading.value = true
  try {
    jobs.value = await getScheduledJobs()
  } catch {
    jobs.value = []
  } finally {
    loading.value = false
  }
}

function triggerText(job: ScheduledJob) {
  if (job.triggerType === 'DAILY') {
    return job.dailyTime ? `每天 ${job.dailyTime}` : '每天定时'
  }
  const minutes = job.intervalMinutes || 0
  if (minutes > 0 && minutes % 60 === 0) {
    return `每 ${minutes / 60} 小时`
  }
  return `每 ${minutes} 分钟`
}

function formatDuration(ms: number | null) {
  const value = ms ?? 0
  return value >= 1000 ? `${(value / 1000).toFixed(1)} s` : `${value} ms`
}

function triggerLabel(source: string | null) {
  return source === 'MANUAL' ? '手动' : '自动'
}

function openConfig(row: ScheduledJob) {
  if (readOnly.value || !canEdit.value) {
    return
  }
  configJob.value = row
  configForm.triggerType = row.triggerType
  configForm.enabled = row.enabled
  configForm.dailyTime = row.dailyTime || '08:30'
  const minutes = row.intervalMinutes || 60
  if (minutes % 60 === 0) {
    configForm.intervalUnit = 'HOUR'
    configForm.intervalValue = minutes / 60
  } else {
    configForm.intervalUnit = 'MINUTE'
    configForm.intervalValue = minutes
  }
  configVisible.value = true
}

function changeIntervalUnit(unit: IntervalUnit) {
  if (unit === configForm.intervalUnit) {
    return
  }
  if (unit === 'HOUR') {
    configForm.intervalValue = Math.min(168, Math.max(1, Math.round(configForm.intervalValue / 60)))
  } else {
    configForm.intervalValue = Math.min(10080, configForm.intervalValue * 60)
  }
  configForm.intervalUnit = unit
}

async function submitConfig() {
  if (!configJob.value || configSubmitting.value) {
    return
  }
  const payload: ScheduledJobSaveData = {
    jobCode: configJob.value.jobCode,
    triggerType: configForm.triggerType,
    enabled: configForm.enabled,
  }
  if (configForm.triggerType === 'INTERVAL') {
    const minutes =
      configForm.intervalUnit === 'HOUR' ? configForm.intervalValue * 60 : configForm.intervalValue
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 10080) {
      ElMessage.warning('间隔须在 1 分钟 ~ 10080 分钟（7 天）之间')
      return
    }
    payload.intervalMinutes = minutes
  } else {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(configForm.dailyTime || '')) {
      ElMessage.warning('请选择每日执行时刻（北京时间）')
      return
    }
    payload.dailyTime = configForm.dailyTime
  }
  configSubmitting.value = true
  try {
    await saveScheduledJob(payload)
    ElMessage.success('已保存，下一次心跳立即按新配置生效')
    configVisible.value = false
    await load()
  } catch {
    return
  } finally {
    configSubmitting.value = false
  }
}

async function onEnabledChange(row: ScheduledJob, value: string | number | boolean) {
  if (readOnly.value || !canEdit.value || savingCodes.has(row.jobCode)) {
    return
  }
  const enabled = Number(value) === 1 ? 1 : 0
  savingCodes.add(row.jobCode)
  try {
    await saveScheduledJob({
      jobCode: row.jobCode,
      triggerType: row.triggerType,
      intervalMinutes: row.triggerType === 'INTERVAL' ? row.intervalMinutes : undefined,
      dailyTime: row.triggerType === 'DAILY' ? row.dailyTime : undefined,
      enabled,
    })
    ElMessage.success(enabled === 1 ? '任务已启用' : '任务已停用')
    // 保存后重新拉取：同步「已自定义」标签、「恢复默认」按钮与下次执行时间
    await load()
  } catch {
    // 保存失败回滚开关显示
    row.enabled = enabled === 1 ? 0 : 1
  } finally {
    savingCodes.delete(row.jobCode)
  }
}

async function runNow(row: ScheduledJob) {
  if (readOnly.value || !canRun.value || runningCodes.has(row.jobCode)) {
    return
  }
  const confirmText =
    row.scopeType === 'GLOBAL'
      ? `确定立即执行「${row.jobName}」吗？将执行一次平台级任务，并记录手动执行流水。`
      : `确定立即执行「${row.jobName}」吗？将只对当前机构执行一次，并记录手动执行流水。`
  try {
    await ElMessageBox.confirm(confirmText, '立即执行', {
      type: 'warning',
      confirmButtonText: '立即执行',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  runningCodes.add(row.jobCode)
  try {
    const result = await runScheduledJob(row.jobCode)
    if (result.status === 'SUCCESS') {
      ElMessage.success(
        `执行完成，处理 ${result.affectedCount ?? 0} 条，耗时 ${formatDuration(result.durationMs)}`,
      )
    } else {
      ElMessage.error(`执行失败：${result.message || '请查看执行记录'}`)
    }
    await load()
    if (runsVisible.value && runsJob.value?.jobCode === row.jobCode) {
      void loadRuns()
    }
  } catch {
    return
  } finally {
    runningCodes.delete(row.jobCode)
  }
}

async function resetJob(row: ScheduledJob) {
  if (readOnly.value || !canEdit.value) {
    return
  }
  try {
    await ElMessageBox.confirm(
      `确定将「${row.jobName}」恢复为系统默认配置吗？当前机构的频率与启停设置将被清除。`,
      '恢复默认',
      { type: 'warning', confirmButtonText: '恢复默认', cancelButtonText: '取消' },
    )
  } catch {
    return
  }
  try {
    await resetScheduledJob(row.jobCode)
    ElMessage.success('已恢复系统默认配置')
    await load()
  } catch {
    return
  }
}

function openRuns(row: ScheduledJob) {
  runsJob.value = row
  runsStatus.value = ''
  runsPage.value = 1
  runs.value = []
  runsTotal.value = 0
  runsVisible.value = true
  void loadRuns()
}

async function loadRuns() {
  if (!runsJob.value) {
    return
  }
  runsLoading.value = true
  try {
    const data = await getScheduledJobRuns({
      jobCode: runsJob.value.jobCode,
      status: runsStatus.value || undefined,
      pageNum: runsPage.value,
      pageSize: runsPageSize.value,
    })
    runs.value = data.records
    runsTotal.value = data.total
  } catch {
    runs.value = []
    runsTotal.value = 0
  } finally {
    runsLoading.value = false
  }
}

defineExpose({ load })
</script>

<template>
  <div class="scheduled-jobs">
    <div class="scheduled-jobs__filter">
      <el-select v-model="moduleFilter" style="width: 136px" placeholder="全部模块">
        <el-option label="全部模块" value="" />
        <el-option v-for="module in moduleOptions" :key="module" :label="module" :value="module" />
      </el-select>
      <el-select v-model="enabledFilter" style="width: 116px">
        <el-option label="全部状态" value="" />
        <el-option label="启用" :value="1" />
        <el-option label="停用" :value="0" />
      </el-select>
      <el-input
        v-model="keyword"
        clearable
        :prefix-icon="Search"
        placeholder="搜索任务名称或编码"
        style="width: 220px"
      />
      <el-button :icon="Refresh" @click="load">刷新</el-button>
      <span class="scheduled-jobs__hint">执行时间均为北京时间，配置保存后下一次心跳立即生效</span>
    </div>

    <div class="scheduled-jobs__body">
      <el-table
        v-loading="loading"
        :data="filteredJobs"
        row-key="jobCode"
        stripe
        size="small"
        height="100%"
        empty-text="暂无定时任务"
      >
        <el-table-column label="任务名称与说明" min-width="300">
          <template #default="{ row }">
            <div class="job-cell">
              <div class="job-cell__title">
                <b>{{ row.jobName }}</b>
                <el-tag
                  v-if="row.scopeType === 'GLOBAL'"
                  type="primary"
                  size="small"
                  effect="plain"
                  >平台级</el-tag
                >
                <el-tag
                  v-else
                  :type="row.customized ? 'warning' : 'info'"
                  size="small"
                  effect="plain"
                  >{{ row.customized ? '已自定义' : '继承默认' }}</el-tag
                >
              </div>
              <em>{{ row.description || row.jobCode }}</em>
            </div>
          </template>
        </el-table-column>
        <el-table-column prop="module" label="所属模块" width="104" align="center" />
        <el-table-column label="触发频率" width="132" align="center">
          <template #default="{ row }">
            <div class="trigger-cell">
              <span>{{ triggerText(row) }}</span>
              <em v-if="row.nextRunAt && row.enabled === 1">下次 {{ row.nextRunAt }}</em>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="启用" width="84" align="center">
          <template #default="{ row }">
            <el-switch
              v-model="row.enabled"
              :active-value="1"
              :inactive-value="0"
              :disabled="!canEdit || readOnly || savingCodes.has(row.jobCode)"
              :loading="savingCodes.has(row.jobCode)"
              @change="(value: string | number | boolean) => onEnabledChange(row, value)"
            />
          </template>
        </el-table-column>
        <el-table-column label="最近执行" min-width="240">
          <template #default="{ row }">
            <div v-if="row.lastRunAt" class="last-run">
              <div class="last-run__line">
                <span class="last-run__time">{{ row.lastRunAt }}</span>
                <el-tag
                  :type="row.lastStatus === 'SUCCESS' ? 'success' : 'danger'"
                  size="small"
                  effect="plain"
                  >{{ row.lastStatus === 'SUCCESS' ? '成功' : '失败' }}</el-tag
                >
                <em>{{ row.lastAffectedCount ?? 0 }} 条 · {{ formatDuration(row.lastDurationMs) }}</em>
              </div>
              <em v-if="row.lastMessage" class="last-run__message">{{ row.lastMessage }}</em>
            </div>
            <span v-else class="muted">暂未执行</span>
          </template>
        </el-table-column>
        <el-table-column
          label="操作"
          width="252"
          fixed="right"
          align="center"
          class-name="operation-cell"
        >
          <template #default="{ row }">
            <div class="cell-actions">
              <el-button
                v-if="canEdit && !readOnly"
                link
                type="primary"
                size="small"
                @click="openConfig(row)"
                >配置频率</el-button
              >
              <el-button
                v-if="canRun && !readOnly"
                link
                type="primary"
                size="small"
                :loading="runningCodes.has(row.jobCode)"
                @click="runNow(row)"
                >立即执行</el-button
              >
              <el-button link size="small" @click="openRuns(row)">执行记录</el-button>
              <el-button
                v-if="row.scopeType === 'ORG' && row.customized && canEdit && !readOnly"
                link
                type="danger"
                size="small"
                @click="resetJob(row)"
                >恢复默认</el-button
              >
            </div>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-dialog
      v-model="configVisible"
      :title="`配置频率 · ${configJob?.jobName || ''}`"
      width="520px"
      :close-on-click-modal="false"
      :close-on-press-escape="!configSubmitting"
      :before-close="(done: () => void) => !configSubmitting && done()"
    >
      <el-form label-position="top" class="config-form">
        <el-form-item label="触发方式">
          <el-radio-group v-model="configForm.triggerType">
            <el-radio-button value="INTERVAL">按固定间隔</el-radio-button>
            <el-radio-button value="DAILY">每日定时</el-radio-button>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="configForm.triggerType === 'INTERVAL'" label="执行间隔">
          <div class="interval-row">
            <el-input-number
              v-model="configForm.intervalValue"
              :min="1"
              :max="intervalMax"
              controls-position="right"
              style="width: 150px"
            />
            <el-radio-group
              :model-value="configForm.intervalUnit"
              @change="(value: string | number | boolean | undefined) => changeIntervalUnit(value as IntervalUnit)"
            >
              <el-radio-button value="MINUTE">分钟</el-radio-button>
              <el-radio-button value="HOUR">小时</el-radio-button>
            </el-radio-group>
          </div>
          <div class="field-hint">分钟 1~10080（最长 7 天）；切换单位自动换算。</div>
        </el-form-item>
        <el-form-item v-else label="执行时刻（北京时间）">
          <el-time-picker
            v-model="configForm.dailyTime"
            type="time"
            format="HH:mm"
            value-format="HH:mm"
            placeholder="选择时刻"
            style="width: 180px"
          />
          <div class="field-hint">每天到达该时刻后执行一次；当天已执行不会重复执行。</div>
        </el-form-item>
        <el-form-item label="启用状态">
          <el-switch v-model="configForm.enabled" :active-value="1" :inactive-value="0" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="configSubmitting" @click="configVisible = false">取消</el-button>
        <el-button type="primary" :loading="configSubmitting" @click="submitConfig">保存</el-button>
      </template>
    </el-dialog>

    <el-drawer
      v-model="runsVisible"
      :title="`执行记录 · ${runsJob?.jobName || ''}`"
      size="var(--drawer-lg)"
      :close-on-click-modal="false"
    >
      <div class="runs-drawer">
        <div class="runs-drawer__filter">
          <el-select v-model="runsStatus" style="width: 130px">
            <el-option label="全部结果" value="" />
            <el-option label="成功" value="SUCCESS" />
            <el-option label="失败" value="FAILED" />
          </el-select>
          <span class="scheduled-jobs__hint">手动执行不覆盖自动调度节奏</span>
        </div>
        <div class="runs-drawer__body">
          <el-table
            v-loading="runsLoading"
            :data="runs"
            row-key="runId"
            stripe
            size="small"
            height="100%"
            empty-text="暂无执行记录"
          >
            <el-table-column prop="startedAt" label="执行时间" width="156" align="center" />
            <el-table-column prop="orgName" label="机构" width="128" align="center">
              <template #default="{ row }">{{ row.orgName || '-' }}</template>
            </el-table-column>
            <el-table-column label="触发方式" width="88" align="center">
              <template #default="{ row }">
                <el-tag size="small" effect="plain" :type="row.triggerSource === 'MANUAL' ? 'warning' : 'info'">
                  {{ triggerLabel(row.triggerSource) }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column label="结果" width="76" align="center">
              <template #default="{ row }">
                <el-tag
                  :type="row.status === 'SUCCESS' ? 'success' : 'danger'"
                  size="small"
                  effect="plain"
                >
                  {{ row.status === 'SUCCESS' ? '成功' : '失败' }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column prop="affectedCount" label="处理条数" width="88" align="center" />
            <el-table-column label="耗时" width="90" align="center">
              <template #default="{ row }">{{ formatDuration(row.durationMs) }}</template>
            </el-table-column>
            <el-table-column label="操作人" width="110" align="center">
              <template #default="{ row }">{{ row.operatorName || '系统调度' }}</template>
            </el-table-column>
            <el-table-column label="摘要" min-width="200" show-overflow-tooltip>
              <template #default="{ row }">{{ row.message || '-' }}</template>
            </el-table-column>
          </el-table>
        </div>
        <AppPagination
          v-model:page="runsPage"
          v-model:page-size="runsPageSize"
          :total="runsTotal"
          @change="loadRuns"
        />
      </div>
    </el-drawer>
  </div>
</template>

<style scoped>
.scheduled-jobs {
  display: flex;
  height: 100%;
  min-height: 0;
  flex-direction: column;
  gap: 10px;
  padding: 10px 14px;
}

.scheduled-jobs__filter {
  display: flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.scheduled-jobs__hint {
  color: var(--ink-4);
  font-size: 11.5px;
}

.scheduled-jobs__body {
  flex: 1;
  min-height: 0;
}

.job-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.job-cell__title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.job-cell__title b {
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
}

.job-cell em {
  overflow: hidden;
  color: var(--ink-4);
  font-size: 11px;
  font-style: normal;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.trigger-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: center;
}

.trigger-cell em {
  color: var(--ink-4);
  font-size: 10.5px;
  font-style: normal;
}

.last-run {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.last-run__line {
  display: flex;
  align-items: center;
  gap: 8px;
}

.last-run__time {
  color: var(--ink-3);
  font-size: 12px;
}

.last-run__line em {
  color: var(--ink-4);
  font-size: 11px;
  font-style: normal;
}

.last-run__message {
  overflow: hidden;
  color: var(--ink-4);
  font-size: 11px;
  font-style: normal;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.muted {
  color: #94a3b8;
  font-size: 12px;
}

.cell-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2px;
}

.config-form {
  padding: 0 4px;
}

.interval-row {
  display: flex;
  align-items: center;
  gap: 12px;
}

.field-hint {
  margin-top: 4px;
  color: var(--ink-4);
  font-size: 11.5px;
  line-height: 1.5;
}

.runs-drawer {
  display: flex;
  height: 100%;
  min-height: 0;
  flex-direction: column;
  gap: 10px;
}

.runs-drawer__filter {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 12px;
}

.runs-drawer__body {
  flex: 1;
  min-height: 0;
}
</style>
