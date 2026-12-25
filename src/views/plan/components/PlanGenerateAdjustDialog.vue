<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { Plus } from '@element-plus/icons-vue'
import { materialOptionLabel } from '@/utils/share'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import type { DictOption } from '@/composables/useDictOptions'
import type {
  PlanDisposal,
  PlanDisposalAdjustRequest,
  PlanLinkOptions,
  PlanSnapshotRow,
} from '@/types/plan'

const visible = defineModel<boolean>({ required: true })
const props = defineProps<{
  disposal?: PlanDisposal
  linkOptions: PlanLinkOptions
  rescuePosts: DictOption[]
  submitting: boolean
}>()
const emit = defineEmits<{
  save: [payload: PlanDisposalAdjustRequest]
}>()

const adjustTab = ref('nodes')
const adjustDraft = reactive<{
  note: string
  nodes: PlanSnapshotRow[]
  tasks: PlanSnapshotRow[]
  resources: PlanSnapshotRow[]
  staff: PlanSnapshotRow[]
}>({
  note: '',
  nodes: [],
  tasks: [],
  resources: [],
  staff: [],
})

watch(visible, (open) => {
  if (!open) return
  const disposal = props.disposal
  if (!disposal) return
  adjustDraft.note = ''
  adjustDraft.nodes = (disposal.nodes || []).map((row) => ({ ...row }))
  adjustDraft.tasks = (disposal.tasks || []).map((row) => ({ ...row }))
  adjustDraft.resources = (disposal.resources || []).map((row) => ({ ...row }))
  adjustDraft.staff = (disposal.staff || []).map((row) => ({ ...row }))
  adjustTab.value = 'nodes'
})

function addAdjustNode() {
  adjustDraft.nodes.push({ name: '', duration: '', owner: '', output: '', standard: '' })
}
function addAdjustTask() {
  adjustDraft.tasks.push({ task: '', owner: '', due: '', standard: '' })
}
function addAdjustResource() {
  adjustDraft.resources.push({ materialId: null, name: '', qty: 1, unit: '', note: '' })
}
function addAdjustStaff() {
  adjustDraft.staff.push({ staffId: null, name: '', role: '', post: '', team: '', phone: '' })
}
function onAdjustMaterialChange(row: PlanSnapshotRow) {
  const mat = props.linkOptions.materials.find((item) => item.materialId === row.materialId)
  if (mat) {
    row.name = mat.materialName
    row.unit = mat.unit
    return
  }
  // 清空台账关联后恢复自由录入自定义物资
  row.name = ''
  row.unit = ''
}
function onAdjustStaffChange(row: PlanSnapshotRow) {
  const person = props.linkOptions.staff.find((item) => item.staffId === row.staffId)
  if (person) {
    row.name = person.staffName
    row.post = person.post || ''
    row.teamId = person.teamId
    row.team = person.teamName
    // 换人必须清空上一位的明文手机号，改由后端按新台账人员回填
    row.phone = ''
    if (!row.role) row.role = person.post || '抢险队员'
  } else {
    row.phone = ''
  }
}

function submitAdjustDialog() {
  emit('save', {
    note: adjustDraft.note,
    nodes: adjustDraft.nodes,
    tasks: adjustDraft.tasks,
    resources: adjustDraft.resources,
    staff: adjustDraft.staff,
  })
}
</script>

<template>
  <!-- 编辑草稿方案内容 -->
  <el-dialog
    v-model="visible"
    title="编辑处置方案内容（草稿）"
    width="min(1080px, 96vw)"
    top="6vh"
  >
    <el-tabs v-model="adjustTab">
      <el-tab-pane label="流程节点" name="nodes">
        <div class="sub-head" style="margin-top: 0; justify-content: space-between">
          <span>流程节点</span>
          <el-button size="small" :icon="Plus" @click="addAdjustNode">新增节点</el-button>
        </div>
        <el-table :data="adjustDraft.nodes" size="small">
          <template #empty>
            <AppEmptyState compact description="暂无节点" />
          </template>
          <el-table-column label="#" width="46" align="center">
            <template #default="{ $index }">{{ $index + 1 }}</template>
          </el-table-column>
          <el-table-column label="节点名称" min-width="170">
            <template #default="{ row }"><el-input v-model="row.name" size="small" /></template>
          </el-table-column>
          <el-table-column label="时限" width="120">
            <template #default="{ row }"><el-input v-model="row.duration" size="small" /></template>
          </el-table-column>
          <el-table-column label="责任岗位" width="160">
            <template #default="{ row }">
              <el-select
                v-model="row.owner"
                size="small"
                filterable
                clearable
                allow-create
                default-first-option
                placeholder="选择或录入岗位"
                style="width: 100%"
              >
                <el-option
                  v-for="item in rescuePosts"
                  :key="item.value"
                  :label="item.label"
                  :value="item.value"
                />
              </el-select>
            </template>
          </el-table-column>
          <el-table-column label="输出物" width="130">
            <template #default="{ row }"><el-input v-model="row.output" size="small" /></template>
          </el-table-column>
          <el-table-column label="标准" min-width="180">
            <template #default="{ row }"><el-input v-model="row.standard" size="small" /></template>
          </el-table-column>
          <el-table-column label="操作" width="70" align="center">
            <template #default="{ $index }">
              <el-button link type="danger" @click="adjustDraft.nodes.splice($index, 1)"
                >删除</el-button
              >
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="处置任务" name="tasks">
        <div class="sub-head" style="margin-top: 0; justify-content: space-between">
          <span>任务清单</span>
          <el-button size="small" :icon="Plus" @click="addAdjustTask">新增任务</el-button>
        </div>
        <el-table :data="adjustDraft.tasks" size="small">
          <template #empty>
            <AppEmptyState compact description="暂无任务" />
          </template>
          <el-table-column label="#" width="46" align="center">
            <template #default="{ $index }">{{ $index + 1 }}</template>
          </el-table-column>
          <el-table-column label="任务内容" min-width="180">
            <template #default="{ row }"><el-input v-model="row.task" size="small" /></template>
          </el-table-column>
          <el-table-column label="责任单位" width="180">
            <template #default="{ row }">
              <el-select
                v-model="row.owner"
                size="small"
                filterable
                clearable
                allow-create
                default-first-option
                placeholder="选择部门/队伍或录入"
                style="width: 100%"
              >
                <el-option-group v-if="linkOptions.departments?.length" label="本机构部门">
                  <el-option
                    v-for="item in linkOptions.departments"
                    :key="`dept-${item.deptId}`"
                    :label="item.deptName"
                    :value="item.deptName"
                  />
                </el-option-group>
                <el-option-group v-if="linkOptions.teams.length" label="应急队伍">
                  <el-option
                    v-for="item in linkOptions.teams"
                    :key="`team-${item.teamId}`"
                    :label="item.teamName"
                    :value="item.teamName"
                  />
                </el-option-group>
              </el-select>
            </template>
          </el-table-column>
          <el-table-column label="时限" width="120">
            <template #default="{ row }"><el-input v-model="row.due" size="small" /></template>
          </el-table-column>
          <el-table-column label="标准" min-width="180">
            <template #default="{ row }"><el-input v-model="row.standard" size="small" /></template>
          </el-table-column>
          <el-table-column label="操作" width="70" align="center">
            <template #default="{ $index }">
              <el-button link type="danger" @click="adjustDraft.tasks.splice($index, 1)"
                >删除</el-button
              >
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="联动物资" name="resources">
        <div class="sub-head" style="margin-top: 0; justify-content: space-between">
          <span>物资需求（保存后自动重算库存与缺口）</span>
          <el-button size="small" :icon="Plus" @click="addAdjustResource">新增物资</el-button>
        </div>
        <el-table :data="adjustDraft.resources" size="small">
          <template #empty>
            <AppEmptyState compact description="暂无物资" />
          </template>
          <el-table-column label="台账物资" width="210">
            <template #default="{ row }">
              <el-select
                v-model="row.materialId"
                clearable
                filterable
                size="small"
                placeholder="可选关联台账"
                style="width: 100%"
                @change="onAdjustMaterialChange(row)"
              >
                <el-option
                  v-for="item in linkOptions.materials"
                  :key="item.materialId"
                  :label="materialOptionLabel(item)"
                  :value="item.materialId"
                />
              </el-select>
            </template>
          </el-table-column>
          <el-table-column label="名称" min-width="160">
            <template #default="{ row }">
              <el-input v-model="row.name" size="small" :disabled="row.materialId != null" />
            </template>
          </el-table-column>
          <el-table-column label="需求数量" width="130">
            <template #default="{ row }">
              <el-input-number
                v-model="row.qty"
                :min="0.01"
                :precision="2"
                size="small"
                style="width: 100%"
              />
            </template>
          </el-table-column>
          <el-table-column label="单位" width="90">
            <template #default="{ row }">
              <el-input v-model="row.unit" size="small" :disabled="row.materialId != null" />
            </template>
          </el-table-column>
          <el-table-column label="说明" min-width="150">
            <template #default="{ row }"><el-input v-model="row.note" size="small" /></template>
          </el-table-column>
          <el-table-column label="操作" width="70" align="center">
            <template #default="{ $index }">
              <el-button link type="danger" @click="adjustDraft.resources.splice($index, 1)"
                >删除</el-button
              >
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="联动人员" name="staff">
        <div class="sub-head" style="margin-top: 0; justify-content: space-between">
          <span>拟调度人员</span>
          <el-button size="small" :icon="Plus" @click="addAdjustStaff">新增人员</el-button>
        </div>
        <el-table :data="adjustDraft.staff" size="small">
          <template #empty>
            <AppEmptyState compact description="暂无人员" />
          </template>
          <el-table-column label="从台账选人" width="200">
            <template #default="{ row }">
              <el-select
                v-model="row.staffId"
                clearable
                filterable
                size="small"
                placeholder="选择在册救援人员"
                style="width: 100%"
                @change="onAdjustStaffChange(row)"
              >
                <el-option
                  v-for="item in linkOptions.staff"
                  :key="item.staffId"
                  :label="`${item.staffName}（${item.teamName}）${item.available === false ? ` · ${item.unavailableReason || '不可用'}` : ''}`"
                  :value="item.staffId"
                >
                  <span>{{ item.staffName }}（{{ item.teamName }}）</span>
                  <el-tag
                    v-if="item.available === false"
                    size="small"
                    type="warning"
                    effect="plain"
                    style="margin-left: 6px"
                    >{{ item.unavailableReason || '不可用' }}</el-tag
                  >
                </el-option>
              </el-select>
            </template>
          </el-table-column>
          <el-table-column label="姓名" width="110">
            <template #default="{ row }"><el-input v-model="row.name" size="small" /></template>
          </el-table-column>
          <el-table-column label="角色" width="130">
            <template #default="{ row }"><el-input v-model="row.role" size="small" /></template>
          </el-table-column>
          <el-table-column label="岗位" width="120">
            <template #default="{ row }"><el-input v-model="row.post" size="small" /></template>
          </el-table-column>
          <el-table-column label="队伍" min-width="140">
            <template #default="{ row }"><el-input v-model="row.team" size="small" /></template>
          </el-table-column>
          <el-table-column label="联系电话" width="140">
            <template #default="{ row }"
              ><el-input v-model="row.phone" size="small" placeholder="留空按台账带入"
            /></template>
          </el-table-column>
          <el-table-column label="操作" width="70" align="center">
            <template #default="{ $index }">
              <el-button link type="danger" @click="adjustDraft.staff.splice($index, 1)"
                >删除</el-button
              >
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
    </el-tabs>

    <el-form label-position="top" style="margin-top: 12px">
      <el-form-item label="调整说明（选填，留空将自动汇总变更项）">
        <el-input
          v-model="adjustDraft.note"
          type="textarea"
          :rows="2"
          maxlength="300"
          placeholder="如：增派 2 名抢险队员并调增反光锥桶至 50 个"
        />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submitAdjustDialog"
        >保存调整</el-button
      >
    </template>
  </el-dialog>
</template>

<style scoped>
.sub-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 14px 0 8px;
  color: var(--ink-3);
  font-size: 13px;
  font-weight: 600;
}
</style>
