<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { ArrowDown, ArrowUp, Delete, Edit, Plus, RefreshLeft } from '@element-plus/icons-vue'
import {
  approverTypeLabels,
  getApprovalOptions,
  listApprovalFlows,
  resetApprovalFlow,
  saveApprovalFlow,
  type ApprovalApproverOptions,
  type ApprovalFlowDef,
} from '@/api/approval'
import { refreshApprovalTodoCount } from '@/composables/useApprovalBadge'
import { useAuthStore } from '@/stores/auth'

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
  nodes: [] as Array<{
    nodeName: string
    approverType: 'PERMISSION' | 'ROLE' | 'USER'
    approverValue: string
    passOpinionRequired: number
    rejectOpinionRequired: number
  }>,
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

function openEdit(row: ApprovalFlowDef) {
  editingBizType.value = row.bizType
  form.flowName = row.flowName
  form.moduleName = row.moduleName
  form.enabled = row.enabled
  form.allowWithdraw = row.allowWithdraw
  form.remark = row.remark || ''
  form.nodes = (row.nodes || []).map((n) => ({
    nodeName: n.nodeName,
    approverType: n.approverType,
    approverValue: n.approverValue,
    passOpinionRequired: n.passOpinionRequired ?? 0,
    rejectOpinionRequired: n.rejectOpinionRequired ?? 1,
  }))
  if (form.enabled === 1 && form.nodes.length === 0) {
    addNode()
  }
  drawerOpen.value = true
}

function addNode() {
  if (form.nodes.length >= 8) {
    ElMessage.warning('单个流程最多配置 8 个审批节点')
    return
  }
  form.nodes.push({
    nodeName: `第 ${form.nodes.length + 1} 级审批`,
    approverType: 'ROLE',
    approverValue: options.value.roles[0]?.value || '',
    passOpinionRequired: 0,
    rejectOpinionRequired: 1,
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

function onApproverTypeChange(node: (typeof form.nodes)[number]) {
  node.approverValue = ''
}

function approverCandidates(type: 'PERMISSION' | 'ROLE' | 'USER') {
  if (type === 'ROLE') return options.value.roles
  if (type === 'USER') {
    return options.value.users.map((u) => ({
      value: u.value,
      label: u.username ? `${u.label}（${u.username}）` : u.label,
    }))
  }
  return options.value.permissions
}

function onEnabledChange(val: string | number | boolean) {
  if (Number(val) === 1 && form.nodes.length === 0) {
    addNode()
  }
}

async function submitFlow() {
  if (form.enabled === 1) {
    if (form.nodes.length === 0) {
      ElMessage.warning('启用审批时至少需要配置 1 个审批节点')
      return
    }
    for (let i = 0; i < form.nodes.length; i++) {
      const n = form.nodes[i]!
      if (!n.nodeName.trim()) {
        ElMessage.warning(`请填写第 ${i + 1} 步的节点名称`)
        return
      }
      if (!n.approverValue) {
        ElMessage.warning(`请为第 ${i + 1} 步「${n.nodeName}」选择审批人`)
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
      remark: form.remark.trim() || null,
      nodes:
        form.enabled === 1
          ? form.nodes.map((n) => ({
              nodeName: n.nodeName.trim(),
              approverType: n.approverType,
              approverValue: n.approverValue,
              passOpinionRequired: n.passOpinionRequired,
              rejectOpinionRequired: n.rejectOpinionRequired,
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

onMounted(() => {
  void load()
})
</script>

<template>
  <div class="approval-flows-panel">
    <div class="toolbar">
      <div class="toolbar-desc">
        支持按本机构业务需要开启/关闭审批（免审直通）、配置多级审批节点与审批人范围；保存后新提交单据按新流程流转，在途待审单据自动适配最新节点配置。
      </div>
    </div>

    <el-table v-loading="loading" :data="flows" border stripe>
      <el-table-column prop="moduleName" label="所属模块" width="116" />
      <el-table-column prop="flowName" label="审批流程" width="160" show-overflow-tooltip />
      <el-table-column label="模式" width="108">
        <template #default="{ row }">
          <el-tag size="small" :type="row.enabled === 1 ? 'primary' : 'info'" effect="light">
            {{ row.enabled === 1 ? '启用审批' : '免审直通' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="审批链路" min-width="280">
        <template #default="{ row }">
          <div v-if="row.enabled === 1 && row.nodes?.length" class="node-chain">
            <span v-for="(node, idx) in row.nodes" :key="node.stepNo" class="node-pill">
              <span class="node-step">{{ Number(idx) + 1 }}. {{ node.nodeName }}</span>
              <span class="node-who">（{{ approverTypeLabels[node.approverType] }}：{{ node.approverLabel || node.approverValue }}）</span>
              <span v-if="Number(idx) < row.nodes.length - 1" class="node-arrow">→</span>
            </span>
          </div>
          <span v-else class="muted">提交即自动通过，无需人工审批</span>
        </template>
      </el-table-column>
      <el-table-column label="允许撤回" width="90" align="center">
        <template #default="{ row }">
          <span>{{ row.allowWithdraw === 1 ? '允许' : '禁止' }}</span>
        </template>
      </el-table-column>
      <el-table-column label="来源" width="104" align="center">
        <template #default="{ row }">
          <el-tag size="small" :type="row.customized ? 'success' : 'info'" effect="light">
            {{ row.customized ? '本机构自定义' : '平台默认' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="操作" width="160" fixed="right">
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
    </el-table>

    <el-drawer
      v-model="drawerOpen"
      size="var(--drawer-md)"
      destroy-on-close
      :title="`配置审批流程 · ${form.flowName}`"
    >
      <el-form label-width="104px" class="flow-form">
        <el-form-item label="流程名称">
          <el-input v-model="form.flowName" maxlength="100" />
        </el-form-item>
        <el-form-item label="是否启用审批">
          <el-switch
            v-model="form.enabled"
            :active-value="1"
            :inactive-value="0"
            active-text="启用审批"
            inactive-text="免审直通"
            @change="onEnabledChange"
          />
        </el-form-item>
        <el-form-item label="允许撤回">
          <el-switch
            v-model="form.allowWithdraw"
            :active-value="1"
            :inactive-value="0"
            active-text="审批中允许发起人撤回"
            inactive-text="禁止撤回"
          />
        </el-form-item>
        <el-form-item label="流程说明">
          <el-input v-model="form.remark" type="textarea" :rows="2" maxlength="300" show-word-limit />
        </el-form-item>

        <template v-if="form.enabled === 1">
          <div class="nodes-header">
            <span class="nodes-title">审批节点（按顺序逐级审批）</span>
            <el-button size="small" type="primary" plain :icon="Plus" @click="addNode">
              添加审批节点
            </el-button>
          </div>

          <div v-for="(node, idx) in form.nodes" :key="idx" class="node-editor-card">
            <div class="node-editor-head">
              <span class="step-badge">第 {{ idx + 1 }} 步</span>
              <div class="node-editor-ops">
                <el-button
                  link
                  size="small"
                  :icon="ArrowUp"
                  :disabled="idx === 0"
                  @click="moveNode(idx, -1)"
                >
                  上移
                </el-button>
                <el-button
                  link
                  size="small"
                  :icon="ArrowDown"
                  :disabled="idx === form.nodes.length - 1"
                  @click="moveNode(idx, 1)"
                >
                  下移
                </el-button>
                <el-button
                  link
                  size="small"
                  type="danger"
                  :icon="Delete"
                  :disabled="form.nodes.length <= 1"
                  @click="removeNode(idx)"
                >
                  删除
                </el-button>
              </div>
            </div>

            <div class="node-editor-grid">
              <el-input v-model="node.nodeName" placeholder="节点名称，如：值班长初审" maxlength="64" />
              <el-select v-model="node.approverType" @change="onApproverTypeChange(node)">
                <el-option label="按角色" value="ROLE" />
                <el-option label="指定人员" value="USER" />
                <el-option label="按权限码" value="PERMISSION" />
              </el-select>
              <el-select
                v-model="node.approverValue"
                filterable
                placeholder="请选择审批对象"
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

            <div class="node-editor-checks">
              <el-checkbox v-model="node.passOpinionRequired" :true-value="1" :false-value="0">
                通过时意见必填
              </el-checkbox>
              <el-checkbox v-model="node.rejectOpinionRequired" :true-value="1" :false-value="0">
                退回时原因必填
              </el-checkbox>
            </div>
          </div>
        </template>
      </el-form>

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
  color: var(--ink-1);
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

.nodes-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 12px 0 10px;
}

.nodes-title {
  font-size: 14px;
  font-weight: 600;
  color: var(--ink-1);
}

.node-editor-card {
  border: 1px solid var(--line-1);
  border-radius: var(--radius-md);
  padding: 12px;
  margin-bottom: 10px;
  background: var(--surface-2);
}

.node-editor-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.step-badge {
  font-size: 12px;
  font-weight: 600;
  color: var(--brand-primary);
}

.node-editor-ops {
  display: flex;
  gap: 4px;
}

.node-editor-grid {
  display: grid;
  grid-template-columns: 1.1fr 0.8fr 1.3fr;
  gap: 8px;
  margin-bottom: 8px;
}

.node-editor-checks {
  display: flex;
  gap: 18px;
}
</style>
