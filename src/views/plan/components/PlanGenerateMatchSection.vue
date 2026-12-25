<script setup lang="ts">
import type { PlanEvent, PlanEventMatches } from '@/types/plan'
import AppEmptyState from '@/components/common/AppEmptyState.vue'

defineProps<{
  event: PlanEvent
  matches?: PlanEventMatches
  matchesLoading: boolean
  submitting: boolean
  canStartEvent: boolean
  canGenerate: boolean
}>()
const selectedKey = defineModel<string | undefined>('selectedKey')
const emit = defineEmits<{
  rematch: []
  start: []
  generate: []
}>()
</script>

<template>
  <!-- 匹配结果：待生成与已生成初稿默认直接展开，仅展示候选匹配表；已推送后不再展示 -->
  <div class="section">
    <div class="section-head">
      <span>预案与模板匹配（本机构已发布预案优先）</span>
      <div class="section-actions">
        <el-button size="small" :loading="matchesLoading" @click="emit('rematch')"
          >重新匹配</el-button
        >
        <el-button
          v-if="canStartEvent && event.status === 'PENDING'"
          size="small"
          :loading="submitting"
          @click="emit('start')"
          >无方案直处</el-button
        >
        <el-button
          v-if="canGenerate"
          size="small"
          type="primary"
          :loading="submitting"
          :disabled="
            !selectedKey ||
            event.status === 'PUSHED' ||
            event.status === 'HANDLING' ||
            event.status === 'CLOSED'
          "
          @click="emit('generate')"
          >生成处置方案</el-button
        >
      </div>
    </div>

    <el-alert
      v-if="matches && matches.excluded > 0"
      type="warning"
      :closable="false"
      show-icon
      :title="`已排除 ${matches.excluded} 份预案/模板（适用级别不含当前事件级别）`"
    />

    <el-table
      v-if="matches"
      :data="matches.candidates"
      size="small"
      row-key="candidateKey"
    >
      <template #empty>
        <AppEmptyState
          compact
          description="暂无匹配的已发布预案或模板，可使用「无方案直处」或先发布预案/模板"
        />
      </template>
      <el-table-column width="56" align="center" label="选择">
        <template #default="{ row }">
          <el-radio v-model="selectedKey" :value="row.candidateKey" :aria-label="row.name">
            <span />
          </el-radio>
        </template>
      </el-table-column>
      <el-table-column label="来源" width="115" align="center">
        <template #default="{ row }">
          <el-tag v-if="row.sourceType === 'PLAN'" type="success" size="small">已发布预案</el-tag>
          <el-tag v-else type="info" size="small">本机构模板</el-tag>
        </template>
      </el-table-column>
      <el-table-column label="预案类型" width="115" align="center">
        <template #default="{ row }">
          <el-tag
            v-if="row.category || row.plan?.category || row.template?.category"
            size="small"
            effect="light"
            :type="
              (row.category || row.plan?.category || row.template?.category) === '总体预案'
                ? 'info'
                : (row.category || row.plan?.category || row.template?.category) ===
                    '现场处置方案'
                  ? 'warning'
                  : 'primary'
            "
            >{{ row.category || row.plan?.category || row.template?.category }}</el-tag
          >
          <span v-else class="muted">—</span>
        </template>
      </el-table-column>
      <el-table-column label="预案 / 模板名称" min-width="230">
        <template #default="{ row }">
          <div>{{ row.name }}</div>
          <span class="muted">
            {{ row.code || '—' }}｜{{ row.version || '—' }}｜{{ row.orgName || '—' }}
          </span>
        </template>
      </el-table-column>
      <el-table-column label="事件类别" width="110">
        <template #default="{ row }">{{ row.eventType || '—' }}</template>
      </el-table-column>
      <el-table-column label="适用级别" width="130">
        <template #default="{ row }">{{ row.levels || '—' }}</template>
      </el-table-column>
      <el-table-column label="影响程度" width="120">
        <template #default="{ row }">{{ row.impacts || '—' }}</template>
      </el-table-column>
      <el-table-column label="匹配分值" width="90" align="right">
        <template #default="{ row }">{{ row.score }}</template>
      </el-table-column>
    </el-table>
  </div>
</template>

<style scoped>
.section {
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: #fff;
  box-shadow: 0 2px 8px rgb(15 23 42 / 3%);
}
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
  color: var(--ink);
  font-weight: 600;
}
.section-actions {
  display: flex;
  gap: 8px;
}
.muted {
  color: var(--ink-4);
  font-size: 12px;
}
</style>
