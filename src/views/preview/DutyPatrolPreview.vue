<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Refresh, Upload, View } from '@element-plus/icons-vue'
import PreviewNav from './PreviewNav.vue'
import { useCompactViewport } from './useCompactViewport'
import {
  appendSyncedRecord,
  createSyncedRecord,
  previewUsers,
  previewUserName,
  type PreviewRecord,
  type PreviewRecordType,
} from './dutyPreviewSync'

type PatrolStatus = 'TODO' | 'RECTIFYING' | 'ACCEPTED'

interface PreviewPatrolTask {
  id: number
  point: string
  item: string
  planTime: string
  owner: string
  status: PatrolStatus
  recordId?: number
  recordCode?: string
}

const router = useRouter()
const compact = useCompactViewport()
const reportVisible = ref(false)
const activeTask = ref<PreviewPatrolTask>()
const lastSynced = ref<PreviewRecord>()

const tasks = ref<PreviewPatrolTask[]>([
  {
    id: 1,
    point: '省路网中心机房',
    item: 'UPS、空调和消防设备',
    planTime: '08:30',
    owner: '王敏',
    status: 'ACCEPTED',
    recordId: 7,
    recordCode: 'XX-20261129-007',
  },
  {
    id: 2,
    point: '京石高速 K128 收费站',
    item: '收费广场照明、监控',
    planTime: '10:00',
    owner: '张磊',
    status: 'RECTIFYING',
    recordId: 2,
    recordCode: 'XX-20261129-002',
  },
  {
    id: 3,
    point: '石安高速 K302 养护作业区',
    item: '施工围挡、警示标志',
    planTime: '14:00',
    owner: '张磊',
    status: 'TODO',
  },
  {
    id: 4,
    point: '省界主线站 ETC 车道',
    item: 'ETC 天线与栏杆机',
    planTime: '16:00',
    owner: '王敏',
    status: 'TODO',
  },
  {
    id: 5,
    point: '监控中心大屏',
    item: '拼接屏与信号源',
    planTime: '09:00',
    owner: '王敏',
    status: 'ACCEPTED',
  },
])

const form = reactive({
  category: 'EQUIPMENT' as PreviewRecordType,
  issue: '',
  assigneeId: 4 as number,
  deadline: '2026-11-29 18:00',
  focus: false,
})

const summary = computed(() => ({
  total: tasks.value.length,
  todo: tasks.value.filter((task) => task.status === 'TODO').length,
  rectifying: tasks.value.filter((task) => task.status === 'RECTIFYING').length,
  accepted: tasks.value.filter((task) => task.status === 'ACCEPTED').length,
}))

const statusMeta: Record<PatrolStatus, { label: string; type: 'info' | 'warning' | 'success' }> = {
  TODO: { label: '待巡查', type: 'info' },
  RECTIFYING: { label: '整改中', type: 'warning' },
  ACCEPTED: { label: '已验收', type: 'success' },
}

function openReport(task: PreviewPatrolTask) {
  activeTask.value = task
  form.category = 'EQUIPMENT'
  form.issue = ''
  form.assigneeId = 4
  form.deadline = '2026-11-29 18:00'
  form.focus = false
  reportVisible.value = true
}

function closeReport() {
  reportVisible.value = false
  activeTask.value = undefined
}

function saveReport() {
  const task = activeTask.value
  if (!task) return
  if (!form.issue.trim()) {
    ElMessage.warning('请填写发现的问题')
    return
  }
  const isEquipment = form.category === 'EQUIPMENT'
  const record = createSyncedRecord({
    type: form.category,
    title: `${task.point}：${form.issue.trim()}`,
    content: form.issue.trim(),
    source: 'PATROL',
    sourceNo: `PATROL-20261129-${String(task.id).padStart(3, '0')}`,
    sourceSummary: '巡查发现现场异常，已上传照片',
    occurredAt: '2026-11-29 15:10',
    location: task.point,
    assigneeId: form.assigneeId,
    extraFields: isEquipment
      ? {
          equipmentName: task.item,
          maintainAt: '2026-11-29 15:10',
          maintenanceContent: form.issue.trim(),
          maintainer: previewUserName(form.assigneeId),
        }
      : {
          roadSection: task.point,
          workStart: '2026-11-29 15:10',
          expectedFinish: form.deadline,
          constructionUnit: '待明确',
        },
    focus: form.focus,
  })
  appendSyncedRecord(record)
  task.status = 'RECTIFYING'
  task.recordId = record.id
  task.recordCode = record.code
  lastSynced.value = record
  closeReport()
  ElMessage.success(`异常已上报并同步至信息记录（${record.code}）`)
}

function viewRecordById(recordId?: number) {
  if (!recordId) return
  void router.push({ path: '/preview/duty-records', query: { recordId: String(recordId) } })
}

function refreshTasks() {
  ElMessage.success('巡查任务已刷新')
}
</script>

<template>
  <section class="patrol-preview-page">
    <header class="page-header">
      <div>
        <h2>
          日常巡查
          <el-tag type="warning" effect="plain" size="small">交互预览</el-tag>
        </h2>
        <p>巡查任务、异常上报和整改验收在这一页完成；异常上报后自动生成信息记录，处理闭环到信息记录里做。</p>
      </div>
      <PreviewNav />
    </header>

    <div class="summary-strip">
      <div class="summary-item"><span>今日点位</span><strong>{{ summary.total }}</strong></div>
      <div class="summary-item"><span>待巡查</span><strong class="warning">{{ summary.todo }}</strong></div>
      <div class="summary-item"><span>整改中</span><strong>{{ summary.rectifying }}</strong></div>
      <div class="summary-item"><span>已验收</span><strong>{{ summary.accepted }}</strong></div>
      <div class="summary-note">异常只上报一次，信息记录里不再重复登记。</div>
    </div>

    <el-alert v-if="lastSynced" class="sync-alert" type="success" :closable="false" show-icon>
      <template #title>
        最近同步：{{ lastSynced.code }}「{{ lastSynced.title }}」已进入信息记录
        <el-button link type="primary" @click="viewRecordById(lastSynced.id)">查看这条记录</el-button>
      </template>
    </el-alert>

    <div class="page-panel">
      <div class="panel-toolbar">
        <div class="panel-title">巡查任务</div>
        <div class="toolbar-actions">
          <el-button :icon="Refresh" circle title="刷新" @click="refreshTasks" />
        </div>
      </div>

      <el-table :data="tasks" row-key="id" empty-text="今日暂无巡查任务">
        <el-table-column prop="point" label="巡查点位" min-width="170" show-overflow-tooltip />
        <el-table-column prop="item" label="巡查内容" min-width="150" show-overflow-tooltip />
        <el-table-column v-if="!compact" prop="planTime" label="计划时间" width="90" />
        <el-table-column prop="owner" label="责任人" width="80" />
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag :type="statusMeta[row.status as PatrolStatus].type" effect="light">
              {{ statusMeta[row.status as PatrolStatus].label }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column v-if="!compact" prop="recordCode" label="关联记录" width="140">
          <template #default="{ row }">{{ row.recordCode || '-' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="160" fixed="right">
          <template #default="{ row }">
            <el-button
              v-if="row.status === 'TODO'"
              link
              type="primary"
              :icon="Upload"
              @click="openReport(row)"
              >上报异常</el-button
            >
            <el-button
              v-else-if="row.recordId"
              link
              type="primary"
              :icon="View"
              @click="viewRecordById(row.recordId)"
              >查看记录</el-button
            >
            <span v-else class="muted">已验收</span>
          </template>
        </el-table-column>
      </el-table>
    </div>

    <el-dialog v-model="reportVisible" title="上报巡查异常" width="560px" @closed="closeReport">
      <div v-if="activeTask" class="report-dialog">
        <div class="task-card">
          <div>
            <strong>{{ activeTask.point }}</strong>
            <span>{{ activeTask.item }}</span>
          </div>
          <small>{{ activeTask.planTime }} · 责任人 {{ activeTask.owner }}</small>
        </div>
        <el-form label-position="top">
          <div class="form-row">
            <el-form-item label="问题类别">
              <el-select v-model="form.category" class="full-width">
                <el-option label="机电维护" value="EQUIPMENT" />
                <el-option label="路段养护" value="ROAD" />
              </el-select>
            </el-form-item>
            <el-form-item label="整改时限">
              <el-input v-model="form.deadline" placeholder="如 2026-11-29 18:00" />
            </el-form-item>
          </div>
          <el-form-item label="发现的问题" required>
            <el-input
              v-model="form.issue"
              type="textarea"
              :rows="4"
              maxlength="500"
              show-word-limit
              placeholder="现场情况、异常位置和影响范围"
            />
          </el-form-item>
          <div class="form-row">
            <el-form-item label="整改责任人">
              <el-select v-model="form.assigneeId" class="full-width">
                <el-option
                  v-for="user in previewUsers.slice(2)"
                  :key="user.id"
                  :label="user.name"
                  :value="user.id"
                />
              </el-select>
            </el-form-item>
            <el-form-item label="重点关注">
              <el-switch v-model="form.focus" />
            </el-form-item>
          </div>
        </el-form>
        <p class="auto-fill">记录人、所属班次（2026-11-29 · 白班）由系统自动填写，异常同步到信息记录。</p>
      </div>
      <template #footer>
        <el-button @click="closeReport">取消</el-button>
        <el-button type="primary" @click="saveReport">上报并同步</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.patrol-preview-page {
  display: flex;
  max-width: 1600px;
  flex-direction: column;
  gap: 14px;
  margin: 0 auto;
}

.page-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px;
}

.page-header h2 {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 6px;
  font-size: 18px;
}

.page-header p {
  margin: 0;
  color: var(--ink-4);
  font-size: 13px;
}

.summary-strip {
  display: flex;
  align-items: center;
  gap: 26px;
  padding: 14px 18px;
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: #fff;
}

.summary-item {
  display: flex;
  align-items: baseline;
  gap: 8px;
  color: var(--ink-4);
  font-size: 13px;
}

.summary-item strong {
  color: var(--ink);
  font-size: 22px;
}

.summary-item strong.warning {
  color: var(--warning);
}

.summary-note {
  margin-left: auto;
  color: var(--ink-4);
  font-size: 12px;
}

.sync-alert {
  border-radius: var(--r-card);
}

.page-panel {
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: #fff;
  box-shadow: 0 2px 8px rgb(15 23 42 / 3%);
}

.panel-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 18px;
  border-bottom: 1px solid var(--line-2);
}

.panel-title {
  color: var(--ink);
  font-size: 15px;
  font-weight: 600;
}

.toolbar-actions {
  display: flex;
  gap: 10px;
}

.muted {
  color: #9aa6ae;
  font-size: 13px;
}

.report-dialog {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.task-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid var(--line-2);
  border-radius: 7px;
  background: #f7fafb;
}

.task-card div {
  display: flex;
  align-items: baseline;
  gap: 10px;
}

.task-card span {
  color: var(--ink-4);
  font-size: 12px;
}

.task-card small {
  color: var(--ink-4);
  font-size: 12px;
}

.form-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 16px;
}

.full-width {
  width: 100%;
}

.auto-fill {
  margin: 0;
  color: var(--ink-4);
  font-size: 12px;
}

@media (max-width: 900px) {
  .page-header,
  .summary-strip {
    flex-direction: column;
    align-items: flex-start;
  }

  .summary-strip {
    gap: 10px;
  }

  .summary-note {
    margin-left: 0;
  }

  .form-row {
    grid-template-columns: 1fr;
  }
}
</style>
