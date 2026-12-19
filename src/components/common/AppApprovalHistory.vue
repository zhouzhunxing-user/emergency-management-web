<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  approvalActionLabels,
  approvalActionTone,
  approvalStatusLabels,
  getApprovalHistory,
  type ApprovalRecord,
} from '@/api/approval'
import { formatDateTime } from '@/utils/format'

/**
 * 通用审批历史时间线：考勤申请、预案详情、资源台账、评估报告等模块共用。
 */
const props = withDefaults(
  defineProps<{
    /** 业务类型，如 RESOURCE_ORG / ATTENDANCE_APP / STOCK_MOVE / PLAN_DOC */
    bizType: string
    /** 业务对象ID */
    bizId?: number | null
    /** 标题（传空字符串时隐藏头部，避免与外层标题或折叠面板重复） */
    title?: string
    /** 空数据文案 */
    emptyText?: string
    /** 是否自动加载（弹窗内延迟加载时可置 false 后手动 refresh） */
    autoLoad?: boolean
  }>(),
  { bizId: null, title: '审批留痕', emptyText: '暂无审批记录', autoLoad: true },
)

const records = ref<ApprovalRecord[]>([])
const loading = ref(false)
const failed = ref(false)

const visible = computed(() => records.value.length > 0)

function statusText(code?: string | null) {
  if (!code) return '—'
  return approvalStatusLabels[code] || code
}

async function load() {
  if (!props.bizId) {
    records.value = []
    return
  }
  loading.value = true
  failed.value = false
  try {
    records.value = await getApprovalHistory(props.bizType, props.bizId)
  } catch {
    records.value = []
    failed.value = true
  } finally {
    loading.value = false
  }
}

watch(
  () => [props.bizType, props.bizId] as const,
  () => {
    if (props.autoLoad) void load()
  },
  { immediate: true },
)

defineExpose({ refresh: load })
</script>

<template>
  <div class="approval-history">
    <div v-if="title" class="approval-history__head">
      <span>{{ title }}</span>
      <small v-if="visible" class="muted">共 {{ records.length }} 条</small>
    </div>
    <div v-loading="loading" class="app-compact-timeline">
      <el-timeline v-if="visible">
        <el-timeline-item
          v-for="item in records"
          :key="item.recordId"
          :timestamp="formatDateTime(item.createTime)"
          placement="top"
        >
          <div class="approval-item">
            <el-tag size="small" effect="light" :type="approvalActionTone(item.action)">
              {{ approvalActionLabels[item.action] || item.action }}
            </el-tag>
            <span v-if="item.nodeName" class="node-name">{{ item.nodeName }}</span>
            <span class="operator">{{ item.operatorName || '系统' }}</span>
            <span v-if="item.fromStatus || item.toStatus" class="transition">
              {{ statusText(item.fromStatus) }} → {{ statusText(item.toStatus) }}
            </span>
          </div>
          <p v-if="item.remark" class="remark">{{ item.remark }}</p>
        </el-timeline-item>
      </el-timeline>
      <div v-else-if="!loading" class="app-inline-empty">
        {{ failed ? '审批留痕加载失败，请稍后重试' : emptyText }}
      </div>
    </div>
  </div>
</template>

<style scoped>
.approval-history {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.approval-history__head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 13px;
  font-weight: 500;
}

.approval-item {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.node-name {
  color: var(--ink-1);
  font-size: 13px;
  font-weight: 500;
}

.operator {
  color: var(--ink-2);
  font-size: 13px;
}

.transition {
  color: var(--ink-4);
  font-size: 12px;
}

.remark {
  margin: 4px 0 0;
  color: var(--ink-3);
  font-size: 12px;
  line-height: 1.6;
}

.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
</style>
