<script setup lang="ts">
import { computed } from 'vue'
import { Edit } from '@element-plus/icons-vue'
import { formatDateTime } from '@/utils/format'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import {
  disposalStatusLabel,
  moveStatusLabel,
  moveStatusTag,
} from '@/composables/usePlanGenerateHelpers'
import type {
  PlanDisposal,
  PlanEvent,
  PlanEventStockMove,
  PlanPush,
  PlanPushChannel,
} from '@/types/plan'

const props = defineProps<{
  event: PlanEvent
  disposal: PlanDisposal
  pushes: PlanPush[]
  stockMoves: PlanEventStockMove[]
  pushChannel?: PlanPushChannel | null
  canGenerate: boolean
  canPush: boolean
  submitting: boolean
}>()
const tab = defineModel<string>('tab', { required: true })
const note = defineModel<string>('note', { required: true })
const emit = defineEmits<{
  edit: []
  push: []
  'save-adjust': []
  'view-payload': [row: PlanPush]
}>()

const disposalNodes = computed(() => props.disposal.nodes || [])
const disposalTasks = computed(() => props.disposal.tasks || [])
const disposalResources = computed(() => props.disposal.resources || [])
const disposalStaff = computed(() => props.disposal.staff || [])
const disposalAdjustments = computed(() => props.disposal.adjustments || [])
</script>

<template>
  <!-- 处置方案 -->
  <div class="section">
    <div class="section-head">
      <span>处置方案</span>
      <div class="section-actions">
        <el-button
          v-if="canGenerate && disposal.status === 'DRAFT' && event.status !== 'CANCELED'"
          size="small"
          :icon="Edit"
          @click="emit('edit')"
          >编辑方案内容</el-button
        >
        <el-button
          v-if="canPush && disposal.status === 'DRAFT' && event.status !== 'CANCELED'"
          size="small"
          type="primary"
          :loading="submitting"
          @click="emit('push')"
          >确认并推送</el-button
        >
      </div>
    </div>
    <el-alert
      v-if="event.sourceType === 'SYSTEM_PUSH' && disposal.status === 'DRAFT'"
      type="info"
      :closable="false"
      show-icon
      class="auto-draft-tip"
      title="该事件由外部接口推送，系统已自动生成处置方案初稿，请值班人员核对或编辑内容后点击右上角「确认并推送」发送给对方。"
    />
    <el-descriptions :column="4" border size="small">
      <el-descriptions-item label="处置单号">{{ disposal.disposalNo }}</el-descriptions-item>
      <el-descriptions-item label="状态">{{
        disposalStatusLabel(disposal.status)
      }}</el-descriptions-item>
      <el-descriptions-item label="预案版本">{{
        disposal.planVersion || '—'
      }}</el-descriptions-item>
      <el-descriptions-item label="编制人">{{
        disposal.createdByName || '—'
      }}</el-descriptions-item>
    </el-descriptions>

    <el-tabs v-model="tab" class="disposal-tabs">
      <el-tab-pane label="流程节点" name="nodes">
        <el-table :data="disposalNodes" size="small">
          <template #empty>
            <AppEmptyState compact description="暂无节点" />
          </template>
          <el-table-column prop="no" label="#" width="50" align="center" />
          <el-table-column prop="name" label="节点" min-width="160" />
          <el-table-column prop="duration" label="时限" width="100" />
          <el-table-column prop="owner" label="责任岗位" width="130" />
          <el-table-column prop="output" label="输出物" width="120" />
          <el-table-column prop="standard" label="标准" min-width="170" show-overflow-tooltip />
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="执行任务" name="tasks">
        <el-table :data="disposalTasks" size="small">
          <template #empty>
            <AppEmptyState compact description="暂无任务" />
          </template>
          <el-table-column prop="no" label="#" width="50" align="center" />
          <el-table-column prop="task" label="任务" min-width="160" />
          <el-table-column prop="owner" label="责任单位" width="130" />
          <el-table-column prop="due" label="时限" width="100" />
          <el-table-column prop="standard" label="标准" min-width="170" show-overflow-tooltip />
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="联动人员" name="staff">
        <el-table :data="disposalStaff" size="small">
          <template #empty>
            <AppEmptyState compact description="暂无关联人员" />
          </template>
          <el-table-column prop="name" label="姓名" width="100" />
          <el-table-column prop="role" label="角色" width="130" />
          <el-table-column prop="post" label="岗位" width="130" />
          <el-table-column prop="team" label="队伍" min-width="160" />
          <el-table-column prop="phone" label="联系电话" width="150" />
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="保障物资" name="resources">
        <el-table :data="disposalResources" size="small">
          <template #empty>
            <AppEmptyState compact description="暂无联动物资" />
          </template>
          <el-table-column prop="name" label="物资" min-width="170" />
          <el-table-column prop="qty" label="需求" width="90" align="right" />
          <el-table-column prop="unit" label="单位" width="80" />
          <el-table-column prop="stock" label="库存" width="90" align="right" />
          <el-table-column prop="gap" label="缺口" width="90" align="right" />
          <el-table-column label="状态" width="100" align="center">
            <template #default="{ row }">
              <AppStatusTag
                :status="row.status || ''"
                :type="row.status === '可满足' ? 'success' : 'warning'"
              />
            </template>
          </el-table-column>
        </el-table>

        <template v-if="stockMoves.length">
          <div class="sub-head">关联出库申请进度（{{ stockMoves.length }} 条）</div>
          <el-table :data="stockMoves" size="small">
            <el-table-column prop="moveNo" label="单号" width="150" />
            <el-table-column prop="materialName" label="物资" min-width="140" />
            <el-table-column label="数量" width="100" align="right">
              <template #default="{ row }">{{ row.quantity }} {{ row.unit || '' }}</template>
            </el-table-column>
            <el-table-column prop="warehouseName" label="仓库" width="130" />
            <el-table-column label="状态" width="90" align="center">
              <template #default="{ row }">
                <AppStatusTag
                  :status="moveStatusLabel(row.status)"
                  :type="moveStatusTag(row.status)"
                />
              </template>
            </el-table-column>
            <el-table-column prop="operator" label="申请人" width="90" />
            <el-table-column label="申请时间" width="160">
              <template #default="{ row }">{{ formatDateTime(row.moveTime) }}</template>
            </el-table-column>
            <el-table-column prop="note" label="备注" min-width="160" show-overflow-tooltip />
          </el-table>
        </template>
      </el-tab-pane>

      <el-tab-pane label="调整与推送记录" name="records">
        <div class="sub-head" style="margin-top: 0">人工调整记录</div>
        <el-table :data="disposalAdjustments" size="small">
          <template #empty>
            <AppEmptyState compact description="暂无调整记录" />
          </template>
          <el-table-column prop="time" label="时间" width="100" />
          <el-table-column prop="user" label="操作人" width="110" />
          <el-table-column prop="content" label="调整说明" min-width="260" />
        </el-table>

        <div
          v-if="canGenerate && disposal.status === 'DRAFT' && event.status !== 'CANCELED'"
          class="adjust-box"
        >
          <el-input
            v-model="note"
            type="textarea"
            :rows="2"
            maxlength="300"
            placeholder="填写人工调整说明，如调整巡查频次、增设值守点等"
          />
          <el-button type="primary" :loading="submitting" @click="emit('save-adjust')"
            >记录调整</el-button
          >
        </div>

        <div class="sub-head">推送通道状态</div>
        <el-descriptions :column="3" border size="small" class="push-channel">
          <el-descriptions-item label="推送通道">
            <AppStatusTag
              :status="pushChannel?.statusText || '未接入'"
              :type="
                pushChannel?.status === 'LIVE'
                  ? 'success'
                  : pushChannel?.status === 'MOCK'
                    ? 'warning'
                    : 'info'
              "
            />
          </el-descriptions-item>
          <el-descriptions-item label="接入模式">{{
            pushChannel?.mode || '—'
          }}</el-descriptions-item>
          <el-descriptions-item label="通道说明">{{
            pushChannel?.note || pushChannel?.lastMessage || '—'
          }}</el-descriptions-item>
        </el-descriptions>

        <template v-if="disposal.receipt">
          <div class="sub-head">推送回执</div>
          <el-descriptions :column="3" border size="small">
            <el-descriptions-item label="推送目标">{{
              disposal.pushTarget || '—'
            }}</el-descriptions-item>
            <el-descriptions-item label="推送时间">{{
              formatDateTime(disposal.pushedAt)
            }}</el-descriptions-item>
            <el-descriptions-item label="任务 / 节点">
              {{ disposal.pushTasks ?? 0 }} / {{ disposal.pushNodes ?? 0 }}
            </el-descriptions-item>
            <el-descriptions-item label="回执" :span="3">{{
              disposal.receipt
            }}</el-descriptions-item>
          </el-descriptions>
        </template>

        <template v-if="pushes.length">
          <div class="sub-head">推送历史（{{ pushes.length }} 条）</div>
          <el-table :data="pushes" size="small" class="push-table">
            <el-table-column prop="target" label="推送目标" min-width="150" />
            <el-table-column prop="tasks" label="任务" width="80" align="right" />
            <el-table-column prop="nodes" label="节点" width="80" align="right" />
            <el-table-column prop="operator" label="操作人" width="100" />
            <el-table-column label="推送时间" width="165">
              <template #default="{ row }">{{ formatDateTime(row.pushTime) }}</template>
            </el-table-column>
            <el-table-column prop="receipt" label="回执" min-width="220" show-overflow-tooltip />
            <el-table-column label="操作" width="100" align="center">
              <template #default="{ row }">
                <el-button
                  v-if="row.payloadJson"
                  link
                  type="primary"
                  @click="emit('view-payload', row)"
                  >查看报文</el-button
                >
                <span v-else class="muted">—</span>
              </template>
            </el-table-column>
          </el-table>
        </template>
      </el-tab-pane>
    </el-tabs>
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
.sub-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 14px 0 8px;
  color: var(--ink-3);
  font-size: 13px;
  font-weight: 600;
}
.adjust-box {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  margin-top: 12px;
}
.disposal-tabs {
  margin-top: 10px;
}
.push-table {
  margin-top: 10px;
}
.auto-draft-tip {
  margin: 10px 0;
}
.muted {
  color: var(--ink-4);
  font-size: 12px;
}
</style>
