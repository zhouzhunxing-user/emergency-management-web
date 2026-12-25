<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowDown, ArrowUp, Delete, Edit, InfoFilled, Plus, RefreshLeft } from '@element-plus/icons-vue'
import {
  getApprovalOptions,
  listApprovalFlows,
  resetApprovalFlow,
  saveApprovalFlow,
  type ApprovalApproverOptions,
  type ApprovalFlowDef,
  type ApprovalFlowNode,
} from '@/api/approval'
import { refreshApprovalTodoCount } from '@/composables/useApprovalBadge'
import { useAuthStore } from '@/stores/auth'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'

interface EditableNode {
  nodeName: string
  approverType: 'PERMISSION' | 'ROLE' | 'USER'
  approverValue: string
  approverLabel: string
}

const authStore = useAuthStore()
const readOnly = computed(() => authStore.isTenantReadOnly)
const canEdit = computed(() => !readOnly.value && authStore.hasPermission('emg:config:approval:edit'))

const loading = ref(false)
const saving = ref(false)
const flows = ref<ApprovalFlowDef[]>([])
const options = ref<ApprovalApproverOptions>({ roles: [], users: [], permissions: [] })

const drawerOpen = ref(false)
const editingBizType = ref('')
const form = reactive({
  flowName: '',
  moduleName: '',
  enabled: 1,
  allowWithdraw: 1,
  remark: '',
  defaultPermission: '',
  nodes: [] as EditableNode[],
})

async function load() {
  loading.value = true
  try {
    const [flowList, optData] = await Promise.all([
      listApprovalFlows(),
      canEdit.value ? getApprovalOptions() : Promise.resolve(null),
    ])
    flows.value = flowList || []
    options.value = optData || { roles: [], users: [], permissions: [] }
  } finally {
    loading.value = false
  }
}

function formatNodeApprover(row: ApprovalFlowDef, node: ApprovalFlowNode) {
  if (node.approverType === 'PERMISSION') {
    if (!row.defaultPermission || node.approverValue === row.defaultPermission) {
      return '默认审批权限'
    }
    return node.approverLabel || '默认审批权限'
  }
  if (node.approverType === 'ROLE') {
    return `角色：${node.approverLabel || node.approverValue}`
  }
  return node.approverLabel || node.approverValue
}

function openEdit(row: ApprovalFlowDef) {
  editingBizType.value = row.bizType
  form.flowName = row.flowName
  form.moduleName = row.moduleName
  form.enabled = row.enabled
  form.allowWithdraw = row.allowWithdraw
  form.remark = row.remark || ''
  form.defaultPermission = row.defaultPermission || ''
  form.nodes = (row.nodes || []).map((n) => ({
    nodeName: n.nodeName,
    approverType: n.approverType,
    approverValue: n.approverValue,
    approverLabel: n.approverLabel || '',
  }))
  if (form.enabled === 1 && form.nodes.length === 0) {
    addNode()
  }
  drawerOpen.value = true
}

function addNode() {
  if (form.nodes.length >= 8) {
    ElMessage.warning('单个流程最多配置 8 个审批步骤')
    return
  }
  const isFirst = form.nodes.length === 0
  if (isFirst && form.defaultPermission) {
    form.nodes.push({
      nodeName: form.flowName || '第 1 级审批',
      approverType: 'PERMISSION',
      approverValue: form.defaultPermission,
      approverLabel: '',
    })
    return
  }
  form.nodes.push({
    nodeName: `第 ${form.nodes.length + 1} 级审批`,
    approverType: 'ROLE',
    approverValue: options.value.roles[0]?.value || '',
    approverLabel: '',
  })
}

function removeNode(index: number) {
  form.nodes.splice(index, 1)
}

function moveNode(index: number, delta: -1 | 1) {
  const target = index + delta
  if (target < 0 || target >= form.nodes.length) return
  const item = form.nodes[index]
  if (!item) return
  form.nodes.splice(index, 1)
  form.nodes.splice(target, 0, item)
}

function canUseDefaultPermission(node: EditableNode) {
  return Boolean(form.defaultPermission) || node.approverType === 'PERMISSION'
}

function permissionNodeHint(node: EditableNode) {
  if (!node.approverValue || node.approverValue === form.defaultPermission || !node.approverLabel) {
    return '本单位拥有该业务审批权限的人员'
  }
  return `本单位拥有「${node.approverLabel}」权限的人员`
}

function onApproverTypeChange(node: EditableNode) {
  node.approverLabel = ''
  if (node.approverType === 'PERMISSION') {
    node.approverValue = form.defaultPermission
    return
  }
  if (node.approverType === 'ROLE') {
    node.approverValue = options.value.roles[0]?.value || ''
    return
  }
  node.approverValue = ''
}

function approverCandidates(type: 'ROLE' | 'USER') {
  if (type === 'ROLE') return options.value.roles
  return options.value.users.map((u) => ({
    value: u.value,
    label: u.username ? `${u.label}（${u.username}）` : u.label,
  }))
}

function onEnabledChange(val: string | number | boolean) {
  if (Number(val) === 1 && form.nodes.length === 0) {
    addNode()
  }
}

async function submitFlow() {
  if (form.enabled === 1) {
    if (form.nodes.length === 0) {
      ElMessage.warning('启用审批时至少需要配置 1 个审批步骤')
      return
    }
    for (let i = 0; i < form.nodes.length; i++) {
      const n = form.nodes[i]!
      if (!n.nodeName.trim()) {
        ElMessage.warning(`请填写第 ${i + 1} 步的步骤名称`)
        return
      }
      if (n.approverType === 'PERMISSION' && !n.approverValue && form.defaultPermission) {
        n.approverValue = form.defaultPermission
      }
      if (!n.approverValue) {
        ElMessage.warning(
          n.approverType === 'PERMISSION'
            ? `第 ${i + 1} 步暂无默认审批权限，请改选按角色或指定人员`
            : `请为第 ${i + 1} 步「${n.nodeName}」选择审批对象`,
        )
        return
      }
    }
  }
  saving.value = true
  try {
    await saveApprovalFlow(editingBizType.value, {
      flowName: form.flowName.trim(),
      enabled: form.enabled,
      allowWithdraw: form.allowWithdraw,
      nodes:
        form.enabled === 1
          ? form.nodes.map((n) => ({
              nodeName: n.nodeName.trim(),
              approverType: n.approverType,
              approverValue: n.approverValue,
              passOpinionRequired: 0,
              rejectOpinionRequired: 1,
            }))
          : [],
    })
    ElMessage.success('审批流程已保存，新提交与在途待审单据已同步更新')
    drawerOpen.value = false
    void refreshApprovalTodoCount()
    await load()
  } finally {
    saving.value = false
  }
}

async function handleReset(row: ApprovalFlowDef) {
  await ElMessageBox.confirm(
    `确定将「${row.flowName}」恢复为平台默认配置？恢复后新提交与在途待审单据将按平台默认流程流转。`,
    '恢复默认流程',
    { type: 'warning', confirmButtonText: '恢复默认', cancelButtonText: '取消' },
  )
  await resetApprovalFlow(row.bizType)
  ElMessage.success('已恢复为平台默认流程')
  void refreshApprovalTodoCount()
  await load()
}

defineExpose({ refresh: load })

watch(
  () => [authStore.userInfo?.currentOrgId, authStore.isTenantReadOnly],
  () => {
    drawerOpen.value = false
    void load()
  },
)

onMounted(() => {
  void load()
})
</script>

<template>
  <div class="approval-flows-panel">
    <div class="toolbar">
      <div class="toolbar-desc">
        支持按本机构需要开启或关闭审批（免审直通），并按顺序配置单级或多级审批人；保存后新提交与在途待审单据同步生效。
      </div>
    </div>

    <el-table v-loading="loading" :data="flows">
      <el-table-column prop="moduleName" label="所属模块" width="116" />
      <el-table-column prop="flowName" label="审批流程" width="168" show-overflow-tooltip />
      <el-table-column label="模式" width="108">
        <template #default="{ row }">
          <AppStatusTag
            :status="row.enabled === 1 ? '启用审批' : '免审直通'"
            :type="row.enabled === 1 ? 'primary' : 'info'"
          />
        </template>
      </el-table-column>
      <el-table-column label="审批链路" min-width="260">
        <template #default="{ row }">
          <div v-if="row.enabled === 1 && row.nodes?.length" class="node-chain">
            <span v-for="(node, idx) in row.nodes" :key="node.stepNo" class="node-pill">
              <span class="node-step">{{ Number(idx) + 1 }}. {{ node.nodeName }}</span>
              <span class="node-who">（{{ formatNodeApprover(row, node) }}）</span>
              <span v-if="Number(idx) < row.nodes.length - 1" class="node-arrow">→</span>
            </span>
          </div>
          <span v-else class="muted">提交即自动通过，无需人工审批</span>
        </template>
      </el-table-column>
      <el-table-column label="允许撤回" width="90" align="center">
        <template #default="{ row }">
          <span v-if="row.enabled === 1">{{ row.allowWithdraw === 1 ? '允许' : '禁止' }}</span>
          <span v-else class="muted">—</span>
        </template>
      </el-table-column>
      <el-table-column label="来源" width="104" align="center">
        <template #default="{ row }">
          <AppStatusTag
            :status="row.customized ? '本机构自定义' : '平台默认'"
            :type="row.customized ? 'success' : 'info'"
          />
        </template>
      </el-table-column>
      <el-table-column label="操作" width="160" fixed="right" align="center">
        <template #default="{ row }">
          <el-button link type="primary" :icon="Edit" :disabled="!canEdit" @click="openEdit(row)">
            配置流程
          </el-button>
          <el-button
            v-if="row.customized"
            link
            type="warning"
            :icon="RefreshLeft"
            :disabled="!canEdit"
            @click="handleReset(row)"
          >
            恢复默认
          </el-button>
        </template>
      </el-table-column>
      <template #empty>
        <AppEmptyState compact description="暂无审批流程" />
      </template>
    </el-table>

    <el-drawer
      v-model="drawerOpen"
      size="var(--drawer-md)"
      destroy-on-close
      :title="`配置审批流程 · ${form.flowName}`"
    >
      <div class="flow-drawer-body">
        <div v-if="form.remark" class="flow-tip-banner">
          <el-icon class="flow-tip-icon" aria-hidden="true"><InfoFilled /></el-icon>
          <span>{{ form.remark }}</span>
        </div>

        <div class="flow-switch-row">
          <span class="switch-label">是否需要审批</span>
          <div class="switch-controls">
            <el-switch
              v-model="form.enabled"
              :active-value="1"
              :inactive-value="0"
              active-text="启用审批"
              inactive-text="免审直通"
              @change="onEnabledChange"
            />
            <el-checkbox
              v-if="form.enabled === 1"
              v-model="form.allowWithdraw"
              :true-value="1"
              :false-value="0"
              class="withdraw-check"
            >
              允许发起人审批中撤回
            </el-checkbox>
          </div>
        </div>

        <div v-if="form.enabled === 0" class="direct-pass-box">
          当前为免审直通模式，单据提交后自动通过，无需人工审批。
        </div>

        <template v-else>
          <div class="nodes-header">
            <div class="nodes-header-left">
              <span class="nodes-title">审批步骤（按顺序逐级审批）</span>
              <span class="nodes-sub">通过意见选填，退回原因必填</span>
            </div>
            <el-button size="small" type="primary" plain :icon="Plus" @click="addNode">
              添加步骤
            </el-button>
          </div>

          <div class="node-list">
            <div v-for="(node, idx) in form.nodes" :key="idx" class="node-row-card">
              <span class="step-index">{{ idx + 1 }}</span>

              <div class="node-row-fields">
                <el-input
                  v-model="node.nodeName"
                  placeholder="步骤名称，如：初审"
                  maxlength="64"
                />
                <el-select v-model="node.approverType" @change="onApproverTypeChange(node)">
                  <el-option
                    v-if="canUseDefaultPermission(node)"
                    label="默认审批权限"
                    value="PERMISSION"
                  />
                  <el-option label="按角色" value="ROLE" />
                  <el-option label="指定人员" value="USER" />
                </el-select>

                <div v-if="node.approverType === 'PERMISSION'" class="permission-readonly">
                  {{ permissionNodeHint(node) }}
                </div>
                <el-select
                  v-else
                  v-model="node.approverValue"
                  filterable
                  :placeholder="node.approverType === 'ROLE' ? '请选择角色' : '请选择审批人员'"
                  class="approver-select"
                >
                  <el-option
                    v-for="opt in approverCandidates(node.approverType)"
                    :key="opt.value"
                    :label="opt.label"
                    :value="opt.value"
                  />
                </el-select>
              </div>

              <div v-if="form.nodes.length > 1" class="node-row-ops">
                <el-button
                  link
                  size="small"
                  :icon="ArrowUp"
                  title="上移"
                  aria-label="上移"
                  :disabled="idx === 0"
                  @click="moveNode(idx, -1)"
                />
                <el-button
                  link
                  size="small"
                  :icon="ArrowDown"
                  title="下移"
                  aria-label="下移"
                  :disabled="idx === form.nodes.length - 1"
                  @click="moveNode(idx, 1)"
                />
                <el-button
                  link
                  size="small"
                  type="danger"
                  :icon="Delete"
                  title="删除步骤"
                  aria-label="删除步骤"
                  @click="removeNode(idx)"
                />
              </div>
            </div>
          </div>
        </template>
      </div>

      <template #footer>
        <el-button @click="drawerOpen = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="submitFlow">保存配置</el-button>
      </template>
    </el-drawer>
  </div>
</template>

<style scoped>
.approval-flows-panel {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.toolbar-desc {
  font-size: 13px;
  color: var(--ink-3);
  line-height: 1.5;
}

.node-chain {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 6px;
  font-size: 13px;
}

.node-step {
  font-weight: 500;
  color: var(--ink);
}

.node-who {
  color: var(--ink-3);
  font-size: 12px;
}

.node-arrow {
  color: var(--ink-4);
  margin: 0 2px;
}

.muted {
  color: var(--ink-4);
  font-size: 13px;
}

.flow-drawer-body {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.flow-tip-banner {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 12px;
  border-radius: var(--r-card);
  background: var(--primary-soft);
  border: 1px solid var(--primary-line);
  color: var(--ink-2);
  font-size: 13px;
  line-height: 1.5;
}

.flow-tip-icon {
  margin-top: 2px;
  color: var(--primary);
  flex-shrink: 0;
}

.flow-switch-row {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 14px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--panel);
}

.switch-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--ink);
  white-space: nowrap;
}

.switch-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 20px;
}

.withdraw-check {
  margin-right: 0;
}

.direct-pass-box {
  padding: 14px;
  border-radius: var(--r-card);
  background: var(--thead);
  border: 1px dashed var(--line);
  color: var(--ink-3);
  font-size: 13px;
  line-height: 1.5;
}

.nodes-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.nodes-header-left {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px;
}

.nodes-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--ink);
}

.nodes-sub {
  font-size: 12px;
  color: var(--ink-4);
}

.node-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.node-row-card {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--line-2);
  border-radius: var(--r-card);
  background: var(--thead);
}

.step-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--primary);
  color: var(--panel);
  font-size: 12px;
  font-weight: 600;
  flex-shrink: 0;
}

.node-row-fields {
  flex: 1;
  min-width: 0;
  display: grid;
  grid-template-columns: 1fr 132px 1.25fr;
  gap: 8px;
  align-items: center;
}

.permission-readonly {
  height: 32px;
  padding: 0 10px;
  border-radius: var(--r);
  border: 1px solid var(--line-2);
  background: var(--panel);
  color: var(--ink-3);
  font-size: 12px;
  line-height: 30px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.node-row-ops {
  display: flex;
  align-items: center;
  gap: 2px;
  flex-shrink: 0;
}

.node-row-ops :deep(.el-button + .el-button) {
  margin-left: 0;
}
</style>
