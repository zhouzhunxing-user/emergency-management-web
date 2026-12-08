<script setup lang="ts">
import { Upload } from '@element-plus/icons-vue'
import type { IntegrationBadge } from '../complaintUi'

defineProps<{
  badge: IntegrationBadge
  canSimulate: boolean
  canImport: boolean
  loading: boolean
  readOnly: boolean
}>()

const emit = defineEmits<{
  simulate: []
  import: []
}>()
</script>

<template>
  <div class="complaint-bar">
    <span class="badge-pill" :class="`tone-${badge.tone}`">{{ badge.label }}</span>
    <span class="hint">
      {{
        readOnly
          ? '含下级监管视图只读，可查看客服受理记录'
          : '96122 客服工单按来源与回写状态如实标注，未接入时仅支持模拟与手工导入'
      }}
    </span>
    <div class="bar-actions">
      <el-button
        v-if="canSimulate"
        type="warning"
        plain
        :loading="loading"
        @click="emit('simulate')"
        >模拟接收 96122 工单</el-button
      >
      <el-button v-if="canImport" link type="primary" :icon="Upload" @click="emit('import')"
        >外部接入批量导入 ↗</el-button
      >
    </div>
  </div>
</template>

<style scoped>
.complaint-bar {
  display: flex;
  flex: 0 0 auto;
  align-items: center;
  gap: var(--space-2);
  height: 44px;
  padding: 0 var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--r-sm);
  background: #fff;
}

.badge-pill {
  flex: 0 0 auto;
  padding: 0 8px;
  height: 22px;
  line-height: 22px;
  border-radius: 11px;
  font-size: 12px;
  white-space: nowrap;
}

.badge-pill.tone-success {
  color: var(--success);
  border: 1px solid #86efac;
  background: var(--success-bg);
}

.badge-pill.tone-primary {
  color: var(--brand);
  border: 1px solid #bfdbfe;
  background: var(--primary-soft, #eef5ff);
}

.badge-pill.tone-warning {
  color: var(--warning);
  border: 1px solid #fcd34d;
  background: var(--warning-bg);
}

.badge-pill.tone-info {
  color: var(--ink-3);
  border: 1px solid var(--line-2);
  background: #f8fafc;
}

.hint {
  min-width: 0;
  overflow: hidden;
  color: var(--ink-4);
  font-size: 12px;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.bar-actions {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-left: auto;
}

.bar-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

@media (max-width: 1180px) {
  .complaint-bar {
    height: auto;
    flex-wrap: wrap;
    padding: var(--space-2) var(--space-3);
  }

  .bar-actions {
    margin-left: 0;
  }
}
</style>
