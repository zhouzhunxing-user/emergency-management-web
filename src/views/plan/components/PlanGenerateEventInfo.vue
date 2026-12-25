<script setup lang="ts">
import { Edit, Paperclip, View } from '@element-plus/icons-vue'
import { formatDateTime } from '@/utils/format'
import type { PlanEvent } from '@/types/plan'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import { statusLabel, statusTag } from '@/composables/usePlanGenerateHelpers'

defineProps<{
  event: PlanEvent
  stepActive: number
  needConfirm: boolean
  submitting: boolean
  canEditEvent: boolean
  canConfirm: boolean
  canCancelEvent: boolean
  showTraceEntry: boolean
  levels: string[]
  impacts: string[]
}>()
const level = defineModel<string>('level', { required: true })
const impact = defineModel<string>('impact', { required: true })
const emit = defineEmits<{
  'edit-event': []
  'open-level-dialog': []
  'cancel-event': []
  'delete-event': []
  'open-attachment': []
  trace: []
  confirm: []
}>()
</script>

<template>
  <!-- 四步业务状态条：接报定级 → 匹配生成方案 → 推送与现场处置 → 结果与闭环 -->
  <el-steps
    v-if="event.status !== 'CANCELED'"
    :active="stepActive"
    simple
    finish-status="success"
    class="event-steps"
  >
    <el-step title="接报定级" />
    <el-step title="匹配生成方案" />
    <el-step title="推送与现场处置" />
    <el-step title="结果与闭环" />
  </el-steps>
  <el-alert
    v-else
    type="error"
    :closable="false"
    show-icon
    class="canceled-tip"
    title="该事件已作废，不再参与预案匹配、推送与统计，可在事件头部删除。"
  />
  <div class="info-card">
    <div class="info-head">
      <div>
        <h3>{{ event.title }}</h3>
        <p class="muted">
          {{ event.eventNo }}｜{{ event.category }}
          <template v-if="event.eventType"> / {{ event.eventType }}</template>
          ｜{{ event.orgName || '—' }}
        </p>
      </div>
      <div class="info-head-actions">
        <el-button
          v-if="
            canEditEvent && event.status !== 'CLOSED' && event.status !== 'CANCELED'
          "
          size="small"
          :icon="Edit"
          @click="emit('edit-event')"
          >编辑事件</el-button
        >
        <el-button
          v-if="canConfirm && event.status !== 'CLOSED' && event.status !== 'CANCELED'"
          size="small"
          @click="emit('open-level-dialog')"
          >调整级别</el-button
        >
        <el-button
          v-if="
            canCancelEvent && event.status !== 'CLOSED' && event.status !== 'CANCELED'
          "
          size="small"
          type="danger"
          plain
          :loading="submitting"
          @click="emit('cancel-event')"
          >误报作废</el-button
        >
        <el-button
          v-if="canCancelEvent && event.status === 'CANCELED'"
          size="small"
          type="danger"
          plain
          :loading="submitting"
          @click="emit('delete-event')"
          >删除</el-button
        >
        <el-button size="small" :icon="Paperclip" @click="emit('open-attachment')"
          >过程附件</el-button
        >
        <el-button
          v-if="showTraceEntry"
          size="small"
          :icon="View"
          :type="event.status === 'CLOSED' ? 'primary' : 'default'"
          :plain="event.status === 'CLOSED'"
          @click="emit('trace')"
          >查看回溯与复盘</el-button
        >
        <AppStatusTag :status="statusLabel(event.status)" :type="statusTag(event.status)" />
      </div>
    </div>
    <el-descriptions :column="3" border size="small">
      <el-descriptions-item label="级别 / 来源">
        {{ event.level || '待确认' }} / {{ event.levelSource || '—' }}
      </el-descriptions-item>
      <el-descriptions-item label="影响程度 / 来源">
        {{ event.impactDegree || '待确认' }} / {{ event.impactSource || '—' }}
      </el-descriptions-item>
      <el-descriptions-item label="影响范围">{{ event.impactScope || '—' }}</el-descriptions-item>
      <el-descriptions-item label="位置">
        {{ event.location || '—' }}（{{ event.road || '—' }}）
      </el-descriptions-item>
      <el-descriptions-item label="方向 / 区域">
        {{ event.direction || '—' }} / {{ event.region || '—' }}
      </el-descriptions-item>
      <el-descriptions-item label="发生时间">{{
        formatDateTime(event.occurredAt)
      }}</el-descriptions-item>
      <el-descriptions-item label="来源系统">{{
        event.sourceSystem || '—'
      }}</el-descriptions-item>
      <el-descriptions-item label="上报人">{{ event.reporter || '—' }}</el-descriptions-item>
      <el-descriptions-item label="伤亡 / 天气 / 车辆">
        {{ event.casualties || '—' }} / {{ event.weather || '—' }} / {{ event.vehicles || '—' }}
      </el-descriptions-item>
    </el-descriptions>
    <p class="desc-text">{{ event.description || '暂无事件描述' }}</p>
    <p v-if="event.keywords" class="muted">关键字：{{ event.keywords }}</p>
    <el-alert
      v-if="event.sourceType === 'SYSTEM_PUSH' && event.status === 'PENDING'"
      type="warning"
      :closable="false"
      show-icon
      class="auto-draft-tip"
      title="该事件由外部接口推送，暂未自动匹配到本机构已发布预案或模板，请人工定级或手动生成处置方案。"
    />
  </div>

  <!-- 级别确认 -->
  <div v-if="needConfirm" class="section confirm-section">
    <div class="section-head"><span>确认事件级别</span></div>
    <el-alert
      type="warning"
      :closable="false"
      show-icon
      title="事件级别或影响程度缺失，需人工确认后才能准确匹配预案模板。"
    />
    <div class="confirm-form">
      <el-select v-model="level" placeholder="事件级别" clearable style="width: 150px">
        <el-option v-for="item in levels" :key="item" :label="item" :value="item" />
      </el-select>
      <el-select v-model="impact" placeholder="影响程度" clearable style="width: 150px">
        <el-option v-for="item in impacts" :key="item" :label="item" :value="item" />
      </el-select>
      <el-button v-if="canConfirm" type="primary" :loading="submitting" @click="emit('confirm')"
        >确认事件级别</el-button
      >
      <span class="muted">确认后可重新匹配预案</span>
    </div>
  </div>
</template>

<style scoped>
.info-card,
.section {
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: #fff;
  box-shadow: 0 2px 8px rgb(15 23 42 / 3%);
}
.info-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 12px;
}
.info-head-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.info-head h3 {
  margin: 0 0 4px;
  color: var(--ink);
  font-size: 16px;
  font-weight: 650;
}
.desc-text {
  margin: 12px 0 4px;
  color: var(--ink-3);
  font-size: 13px;
  line-height: 1.7;
  white-space: pre-wrap;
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
.confirm-form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}
/* 顶部四步业务状态条与作废提示 */
.event-steps {
  flex: none;
  padding: 10px 14px;
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: #fff;
  box-shadow: 0 2px 8px rgb(15 23 42 / 3%);
}
.canceled-tip {
  flex: none;
}
.auto-draft-tip {
  margin: 10px 0;
}
.muted {
  color: var(--ink-4);
  font-size: 12px;
}
</style>
