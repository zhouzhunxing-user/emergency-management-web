<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { createRescueTask, matchRescueStaff } from '@/api/resource'
import type { RescueStaff, RescueTask } from '@/types/resource'
import type { DictOption } from '@/composables/useDictOptions'

defineProps<{
  allStaff: RescueStaff[]
  eventTypeOptions: DictOption[]
}>()

const visible = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [] }>()

const submitting = ref(false)
const taskForm = reactive<Partial<RescueTask>>({})
const matchRows = ref<Array<Record<string, unknown>>>([])
const matching = ref(false)

function initForm() {
  Object.assign(taskForm, { eventType: '交通事故', title: '', staffId: undefined })
  matchRows.value = []
}

watch(visible, (open) => {
  if (open) initForm()
})

async function doMatch() {
  if (!taskForm.eventType) {
    ElMessage.warning('请选择事件类型')
    return
  }
  matching.value = true
  try {
    matchRows.value = await matchRescueStaff(taskForm.eventType)
    if (!matchRows.value.length) ElMessage.warning('没有匹配到持证且状态合适的人员')
  } catch {
    matchRows.value = []
  } finally {
    matching.value = false
  }
}

function selectMatchRow(row?: Record<string, unknown>) {
  taskForm.staffId = row?.staffId as number | undefined
}

async function submitTask() {
  if (!taskForm.staffId || !taskForm.title?.trim()) {
    ElMessage.warning('请选择人员并填写任务标题')
    return
  }
  submitting.value = true
  try {
    await createRescueTask(taskForm)
    ElMessage.success('任务已派发')
    visible.value = false
    emit('saved')
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <el-dialog v-model="visible" title="派发人员任务" width="640px">
    <el-form label-position="top">
      <el-row :gutter="12">
        <el-col :span="12"
          ><el-form-item label="事件类型" required>
            <el-select v-model="taskForm.eventType" style="width: 100%">
              <el-option
                v-for="item in eventTypeOptions"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="任务标题" required><el-input v-model="taskForm.title" /></el-form-item
        ></el-col>
      </el-row>
      <el-form-item label="指定人员（可直接选择或下方按资质匹配）" required>
        <el-select v-model="taskForm.staffId" filterable clearable placeholder="请选择派发人员" style="width: 100%">
          <el-option
            v-for="item in allStaff"
            :key="item.staffId"
            :label="`${item.staffName}${item.teamName ? ` · ${item.teamName}` : ''}${item.post ? `（${item.post}）` : ''}`"
            :value="item.staffId"
          />
        </el-select>
      </el-form-item>
      <el-button :loading="matching" @click="doMatch">按事件类型匹配持证人员</el-button>
      <el-table
        v-if="matchRows.length"
        :data="matchRows"
        size="small"
        class="match-table"
        highlight-current-row
        @current-change="selectMatchRow"
      >
        <el-table-column width="46">
          <template #default="{ row }">
            <el-radio v-model="taskForm.staffId" :value="row.staffId"><span /></el-radio>
          </template>
        </el-table-column>
        <el-table-column prop="staffName" label="人员" width="100" />
        <el-table-column prop="teamName" label="队伍" min-width="180" />
        <el-table-column prop="post" label="岗位" width="110" />
        <el-table-column label="匹配资质" min-width="160">
          <template #default="{ row }">{{ (row.matchedCerts || []).join('、') || '—' }}</template>
        </el-table-column>
      </el-table>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submitTask">派发</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.match-table {
  margin-top: 12px;
}
</style>
