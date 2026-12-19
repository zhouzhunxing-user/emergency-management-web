<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import {
  approvalActionLabels,
  approvalActionTone,
  approvalStatusLabels,
  approvalStatusTone,
  approveInstance,
  getApprovalByBiz,
  getApprovalInstanceDetail,
  rejectInstance,
  withdrawInstance,
  type ApprovalFlowNode,
  type ApprovalInstanceDetail,
  type ApprovalInstanceRow,
} from '@/api/approval'
import { refreshApprovalTodoCount } from '@/composables/useApprovalBadge'
import { formatDateTime } from '@/utils/format'

/**
 * 统一审批进度与办理面板：
 * 展示审批节点步骤条、当前用户可执行操作（通过/退回/撤回）以及完整审批记录。
 * 支持按 instanceId（审批中心）或按 bizType + bizId（各业务详情抽屉）两种加载方式。
 */
const props = withDefaults(
  defineProps<{
    instanceId?: number | null
    bizType?: string
    bizId?: number | null
    /** 是否显示办理意见框与通过/退回/撤回按钮 */
    showActions?: boolean
  }>(),
  {
    instanceId: null,
    bizType: '',
    bizId: null,
    showActions: true,
  },
)

const emit = defineEmits<{
  /** 审批动作执行完成后通知父页面刷新业务数据，同时传回最新实例快照 */
  (e: 'changed', instance: ApprovalInstanceRow | null): void
  /** 审批实例详情加载完成后回传完整详情（含 summaryFields 与 isFinalStep） */
  (e: 'loaded', detail: ApprovalInstanceDetail | null): void
}>()

const loading = ref(false)
const acting = ref(false)
const detail = ref<ApprovalInstanceDetail | null>(null)
const opinion = ref('')

const instance = computed(() => detail.value?.instance || null)
const nodes = computed(() => detail.value?.nodes || [])
const records = computed(() => detail.value?.records || [])

const activeStepIndex = computed(() => {
  if (!nodes.value.length) return 0
  const idx = nodes.value.findIndex((n) => n.state === 'CURRENT' || n.state === 'REJECTED')
  if (idx >= 0) return idx
  return nodes.value.every((n) => n.state === 'DONE') ? nodes.value.length : 0
})

function stepStatus(state?: string) {
  if (state === 'DONE') return 'success'
  if (state === 'CURRENT') return 'process'
  if (state === 'REJECTED') return 'error'
  return 'wait'
}

function statusText(code?: string | null) {
  if (!code) return '—'
  return approvalStatusLabels[code] || code
}

async function load() {
  if (!props.instanceId && !(props.bizType && props.bizId)) {
    detail.value = null
    return
  }
  loading.value = true
  try {
    detail.value = props.instanceId
      ? await getApprovalInstanceDetail(props.instanceId)
      : await getApprovalByBiz(props.bizType, props.bizId as number)
  } catch {
    detail.value = null
  } finally {
    loading.value = false
    emit('loaded', detail.value)
  }
}

function stepDescription(node: ApprovalFlowNode) {
  if (node.operatorName) {
    return [node.operatorName, node.remark].filter(Boolean).join(' · ')
  }
  return node.approverLabel || node.approverValue || ''
}

function stepCounterText(inst: ApprovalInstanceRow) {
  if (!inst.totalSteps || inst.totalSteps <= 0) return '免审直通'
  if (inst.status === 'APPROVED') return `已完成（共 ${inst.totalSteps} 步）`
  if (inst.status === 'WITHDRAWN' || inst.status === 'CANCELLED') {
    return `共 ${inst.totalSteps} 步`
  }
  return `第 ${Math.min(inst.currentStep || 1, inst.totalSteps)} / ${inst.totalSteps} 步`
}

async function handleAction(type: 'approve' | 'reject' | 'withdraw') {
  if (!instance.value) return
  const text = opinion.value.trim()
  if (type === 'approve' && detail.value?.passOpinionRequired && !text) {
    ElMessage.warning('当前审批节点要求填写审批意见')
    return
  }
  if (type === 'reject' && (detail.value?.rejectOpinionRequired ?? true) && !text) {
    ElMessage.warning('请填写退回原因')
    return
  }
  if (type === 'withdraw') {
    const confirmed = await ElMessageBox.confirm(
      '撤回后本次审批将中止并退回草稿/可修改状态，确定撤回吗？',
      '撤回提交',
      { type: 'warning', confirmButtonText: '确认撤回', cancelButtonText: '取消' },
    ).catch(() => false)
    if (!confirmed) return
  }
  acting.value = true
  try {
    if (type === 'approve') {
      const updated = await approveInstance(instance.value.instanceId, text)
      if (updated?.status === 'PENDING') {
        const nextName = updated.currentNodeName ? `（${updated.currentNodeName}）` : ''
        ElMessage.success(`当前节点已通过，已流转至下一审批节点${nextName}`)
      } else {
        ElMessage.success('审批已全部通过')
      }
    } else if (type === 'reject') {
      await rejectInstance(instance.value.instanceId, text)
      ElMessage.success('已退回修改')
    } else {
      await withdrawInstance(instance.value.instanceId, text || '申请人撤回')
      ElMessage.success('已撤回审批')
    }
    opinion.value = ''
    await load()
    void refreshApprovalTodoCount()
    emit('changed', detail.value?.instance ?? null)
  } catch {
    // 错误提示已由请求拦截器统一展示
  } finally {
    acting.value = false
  }
}

watch(
  () => [props.instanceId, props.bizType, props.bizId] as const,
  () => {
    opinion.value = ''
    void load()
  },
  { immediate: true },
)

defineExpose({ refresh: load })
</script>

<template>
  <div v-loading="loading" class="approval-panel">
    <!-- 流程状态摘要与节点步骤条 -->
    <div v-if="instance" class="panel-card">
      <div class="panel-card__head">
        <div class="head-left">
          <span class="flow-title">{{ detail?.flow?.flowName || instance.bizTypeName }}</span>
          <el-tag size="small" :type="approvalStatusTone(instance.status)" effect="light">
            {{ statusText(instance.status) }}
          </el-tag>
        </div>
        <span class="step-counter">{{ stepCounterText(instance) }}</span>
      </div>

      <el-steps
        v-if="nodes.length"
        :active="activeStepIndex"
        align-center
        finish-status="success"
        class="approval-steps"
      >
        <el-step
          v-for="node in nodes"
          :key="node.stepNo"
          :title="node.nodeName"
          :status="stepStatus(node.state)"
          :description="stepDescription(node)"
        />
      </el-steps>
    </div>

    <!-- 在线审批操作区 -->
    <div
      v-if="showActions && instance && (detail?.canApprove || detail?.canWithdraw)"
      class="action-card"
    >
      <el-input
        v-model="opinion"
        type="textarea"
        :rows="2"
        maxlength="500"
        show-word-limit
        :placeholder="
          detail?.canApprove
            ? detail?.passOpinionRequired
              ? '请填写审批意见（通过/退回均必填）'
              : '可填写审批意见（退回时必填）'
            : '撤回说明（选填）'
        "
      />
      <div class="action-buttons">
        <el-button
          v-if="detail?.canApprove"
          type="primary"
          :loading="acting"
          @click="handleAction('approve')"
        >
          审批通过
        </el-button>
        <el-button
          v-if="detail?.canReject"
          type="danger"
          plain
          :loading="acting"
          @click="handleAction('reject')"
        >
          退回修改
        </el-button>
        <el-button
          v-if="detail?.canWithdraw"
          type="warning"
          plain
          :loading="acting"
          @click="handleAction('withdraw')"
        >
          撤回提交
        </el-button>
      </div>
    </div>

    <!-- 审批记录时间线 -->
    <div class="timeline-card">
      <div class="timeline-card__title">审批记录（{{ records.length }}）</div>
      <el-timeline v-if="records.length" class="compact-timeline">
        <el-timeline-item
          v-for="item in records"
          :key="item.recordId"
          :timestamp="formatDateTime(item.createTime)"
          placement="top"
        >
          <div class="rec-row">
            <el-tag size="small" effect="light" :type="approvalActionTone(item.action)">
              {{ approvalActionLabels[item.action] || item.action }}
            </el-tag>
            <span v-if="item.nodeName" class="rec-node">{{ item.nodeName }}</span>
            <span class="rec-operator">{{ item.operatorName || '系统' }}</span>
            <span v-if="item.fromStatus || item.toStatus" class="rec-transition">
              {{ statusText(item.fromStatus) }} → {{ statusText(item.toStatus) }}
            </span>
          </div>
          <p v-if="item.remark" class="rec-remark">{{ item.remark }}</p>
        </el-timeline-item>
      </el-timeline>
      <div v-else class="app-inline-empty">暂无审批记录</div>
    </div>
  </div>
</template>

<style scoped>
.approval-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.panel-card,
.action-card,
.timeline-card {
  padding: 12px 14px;
  border: 1px solid var(--line-1);
  border-radius: var(--radius-md);
  background: var(--surface-1);
}

.panel-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 12px;
}

.head-left {
  display: flex;
  align-items: center;
  gap: 8px;
}

.flow-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--ink-1);
}

.step-counter {
  font-size: 12px;
  color: var(--ink-4);
}

.approval-steps {
  margin-top: 6px;
}

.action-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: var(--surface-2);
}

.action-buttons {
  display: flex;
  gap: 8px;
}

.timeline-card__title {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink-1);
  margin-bottom: 10px;
}

.compact-timeline {
  padding-left: 4px;
}

.rec-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.rec-node {
  font-size: 13px;
  font-weight: 500;
  color: var(--ink-1);
}

.rec-operator {
  font-size: 13px;
  color: var(--ink-2);
}

.rec-transition {
  font-size: 12px;
  color: var(--ink-4);
}

.rec-remark {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--ink-3);
  line-height: 1.6;
}
</style>
