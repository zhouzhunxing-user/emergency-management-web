<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import { useAuthStore } from '@/stores/auth'
import { listEvalImprovements, transferEvalImprovements } from '@/api/evaluation'
import { getDutyAssuranceCandidates } from '@/api/dutyAssurance'
import type { EvalImprovement } from '@/types/evaluation'
import type { UserOption } from '@/types/system'

const authStore = useAuthStore()

const props = defineProps<{
  modelValue: boolean
  taskId?: number
  suggestions?: string | null
  canTransfer: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [value: boolean]; changed: [] }>()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const loading = ref(false)
const submitting = ref(false)
const improvements = ref<EvalImprovement[]>([])
const candidates = ref<UserOption[]>([])
const selected = ref<string[]>([])
const ownerId = ref<number>()
const dueAt = ref('')

/** 已转办且保障任务未取消的建议文本，用于禁用复选框。 */
const transferred = computed(() => {
  const set = new Set<string>()
  for (const row of improvements.value) {
    if (row.assuranceTaskStatus === 'CANCELLED') continue
    if (row.suggestionText) set.add(row.suggestionText.trim())
  }
  return set
})

const suggestionLines = computed(() =>
  (props.suggestions || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean),
)

watch(
  () => authStore.scopeVersion,
  () => {
    // 切机构后旧机构候选人一律失效，避免把别家人员选成本责任人
    candidates.value = []
    improvements.value = []
  },
)

watch(
  () => props.modelValue,
  (value) => {
    if (value) void load()
  },
)

async function load() {
  if (!props.taskId) return
  loading.value = true
  if (!dueAt.value) {
    const date = new Date()
    date.setDate(date.getDate() + 7)
    dueAt.value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')} 18:00:00`
  }
  // 两个请求互不冲空：任一失败不影响另一侧的展示
  const [rowsResult, usersResult] = await Promise.allSettled([
    listEvalImprovements(props.taskId),
    candidates.value.length ? Promise.resolve(candidates.value) : getDutyAssuranceCandidates(),
  ])
  improvements.value = rowsResult.status === 'fulfilled' ? rowsResult.value : []
  if (usersResult.status === 'fulfilled') candidates.value = usersResult.value
  // 已转办且仍在办理中的建议默认不勾选，避免重复建单后才发现
  selected.value = suggestionLines.value.filter((line) => !transferred.value.has(line))
  loading.value = false
}

async function submit() {
  if (!props.taskId) return
  if (!selected.value.length) {
    ElMessage.warning('请选择要转办的改进建议')
    return
  }
  if (!ownerId.value) {
    ElMessage.warning('请选择责任人')
    return
  }
  if (!dueAt.value) {
    ElMessage.warning('请选择完成时限')
    return
  }
  submitting.value = true
  try {
    improvements.value = await transferEvalImprovements(props.taskId, {
      suggestions: selected.value,
      ownerId: ownerId.value,
      dueAt: dueAt.value,
    })
    selected.value = []
    ElMessage.success('已转办为保障任务')
    emit('changed')
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

const STATUS_LABELS: Record<string, string> = {
  ASSIGNED: '待办理',
  IN_PROGRESS: '办理中',
  PENDING_ACCEPT: '待验收',
  COMPLETED: '已完成',
  RETURNED: '退回补正',
  CANCELLED: '已取消',
}
</script>

<template>
  <el-dialog v-model="visible" title="改进建议转办为保障任务" width="760px" destroy-on-close>
    <div v-loading="loading" class="improvement-body">
      <template v-if="suggestionLines.length">
        <div class="section-title">选择改进建议</div>
        <el-checkbox-group v-model="selected" class="suggestion-list">
          <el-checkbox
            v-for="line in suggestionLines"
            :key="line"
            :value="line"
            :disabled="transferred.has(line)"
          >
            {{ line }}
            <el-tag v-if="transferred.has(line)" size="small" type="info" effect="plain">
              已转办
            </el-tag>
          </el-checkbox>
        </el-checkbox-group>
      </template>
      <el-alert
        v-else
        type="info"
        :closable="false"
        show-icon
        title="该任务没有填写改进建议，请先在评估结论中补充。"
      />

      <div v-if="canTransfer && suggestionLines.length" class="transfer-form">
        <el-form label-position="top">
          <div class="form-grid">
            <el-form-item label="责任人" required>
              <el-select v-model="ownerId" filterable placeholder="选择责任人" style="width: 100%">
                <el-option
                  v-for="user in candidates"
                  :key="user.userId"
                  :label="user.nickName"
                  :value="user.userId"
                />
              </el-select>
            </el-form-item>
            <el-form-item label="完成时限" required>
              <el-date-picker
                v-model="dueAt"
                type="datetime"
                value-format="YYYY-MM-DD HH:mm:ss"
                style="width: 100%"
              />
            </el-form-item>
          </div>
        </el-form>
        <div class="transfer-actions">
          <el-button type="primary" :loading="submitting" @click="submit">确认转办</el-button>
        </div>
      </div>

      <div class="section-title">已转办记录</div>
      <el-table :data="improvements" size="small">
        <template #empty>
          <AppEmptyState compact description="暂无转办记录" />
        </template>
        <el-table-column prop="suggestionText" label="改进建议" min-width="240" show-overflow-tooltip />
        <el-table-column prop="assuranceTaskNo" label="保障任务编号" width="150" />
        <el-table-column prop="assuranceOwnerName" label="责任人" width="100" />
        <el-table-column label="状态" width="100" align="center">
          <template #default="{ row }">
            {{ STATUS_LABELS[row.assuranceTaskStatus] || row.assuranceTaskStatus || '—' }}
          </template>
        </el-table-column>
        <el-table-column prop="assuranceDueAt" label="完成时限" width="160" />
      </el-table>
    </div>
    <template #footer>
      <el-button @click="visible = false">关闭</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.improvement-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 160px;
}

.section-title {
  color: var(--text-primary);
  font-size: 14px;
  font-weight: 600;
}

.suggestion-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.transfer-form {
  padding: 12px 16px;
  border: 1px solid var(--border-light);
  border-radius: var(--r-card);
  background: var(--bg-subtle);
}

.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 16px;
}

.transfer-actions {
  display: flex;
  justify-content: flex-end;
}

@media (max-width: 760px) {
  .form-grid {
    grid-template-columns: 1fr;
  }
}
</style>
