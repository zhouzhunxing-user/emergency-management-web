<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { saveRescueTeam } from '@/api/resource'
import type {
  EmergencyExpert,
  EmergencyOrg,
  RescueStaff,
  RescueTeam,
  ResourceWarehouse,
} from '@/types/resource'
import type { DictOption } from '@/composables/useDictOptions'
import { joinMultiValue, splitMultiValue } from '@/utils/multiValue'
import { mountWarehouseOptions, normalizeWarehouseId } from '@/composables/useResourceLedgerWarehouse'

const props = defineProps<{
  team?: RescueTeam
  teamTypes: string[]
  allOrgs: EmergencyOrg[]
  allWarehouses: ResourceWarehouse[]
  currentOrgId?: number
  allStaff: RescueStaff[]
  allExperts: EmergencyExpert[]
  eventTypeOptions: DictOption[]
  techLevelOptions: DictOption[]
  canAudit: boolean
}>()

const visible = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [] }>()

const submitting = ref(false)
const teamForm = reactive<Partial<RescueTeam>>({})
// 记录当前编辑对象原为已审核且操作人具备审核权，保存后后端自动复核保持生效
const editingApproved = ref(false)

function markApprovedEdit(row: { auditStatus?: string | null } | undefined, canAudit: boolean) {
  editingApproved.value = Boolean(row && row.auditStatus === 'APPROVED' && canAudit)
}

function initForm() {
  const row = props.team
  Object.assign(teamForm, {
    teamId: row?.teamId,
    teamName: row?.teamName || '',
    teamType: row?.teamType || '综合救援',
    emergencyOrgId: row?.emergencyOrgId ?? null,
    peopleCount: row?.peopleCount ?? 0,
    leader: row?.leader || '',
    phone: row?.phone || '',
    location: row?.location || '',
    warehouseId: row?.warehouseId ?? null,
    eventTypes: row?.eventTypes || '',
    equipment: row?.equipment || '',
    expertNames: row?.expertNames || '',
    techLevel: row?.techLevel || '',
    teamStatus: row?.teamStatus || 'ON_DUTY',
  })
  markApprovedEdit(row, props.canAudit)
}

watch(visible, (open) => {
  if (open) initForm()
})

const teamEventValues = computed({
  get: () => splitMultiValue(teamForm.eventTypes),
  set: (val: string[]) => {
    teamForm.eventTypes = joinMultiValue(val)
  },
})
const teamExpertValues = computed({
  get: () => splitMultiValue(teamForm.expertNames),
  set: (val: string[]) => {
    teamForm.expertNames = joinMultiValue(val)
  },
})

function mergeSelected(values: string[], extra: string[]): string[] {
  const result = [...values]
  for (const value of extra) {
    if (value && !result.includes(value)) result.push(value)
  }
  return result
}

const teamEventOptions = computed(() =>
  mergeSelected(
    props.eventTypeOptions.map((item) => item.value),
    splitMultiValue(teamForm.eventTypes),
  ),
)
const teamExpertOptions = computed(() =>
  mergeSelected(
    props.allExperts.map((item) => item.expertName).filter(Boolean),
    splitMultiValue(teamForm.expertNames),
  ),
)

/** 队长下拉：优先本机构应急人员，同名去重（基于全量人员，不受列表搜索影响） */
const leaderOptions = computed(() => {
  const currentOrg = props.currentOrgId
  const scoped = currentOrg
    ? props.allStaff.filter((item) => item.orgId === currentOrg)
    : props.allStaff
  const source = scoped.length ? scoped : props.allStaff
  const seen = new Set<string>()
  const result: RescueStaff[] = []
  for (const item of source) {
    if (!item.staffName || seen.has(item.staffName)) continue
    seen.add(item.staffName)
    result.push(item)
  }
  return result
})

function onTeamLeaderChange(name: string) {
  const matched = leaderOptions.value.find((item) => item.staffName === name)
  if (matched?.phone) teamForm.phone = matched.phone
}

function warehouseOptions(currentWarehouseId?: number | null) {
  return mountWarehouseOptions(props.allWarehouses, props.currentOrgId, currentWarehouseId)
}

async function submitTeam() {
  if (!teamForm.teamName?.trim() || !teamForm.teamType) {
    ElMessage.warning('请填写队伍名称并选择类型')
    return
  }
  submitting.value = true
  try {
    await saveRescueTeam({ ...teamForm, warehouseId: normalizeWarehouseId(teamForm.warehouseId) })
    ElMessage.success(
      teamForm.teamId
        ? editingApproved.value
          ? '已更新并自动复核生效'
          : '队伍已更新，需重新审核'
        : props.canAudit
          ? '队伍已新建并自动审核生效'
          : '队伍已提交审核',
    )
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
  <el-dialog v-model="visible" :title="teamForm.teamId ? '编辑队伍' : '新增队伍'" width="600px" align-center>
    <el-form label-position="top">
      <el-row :gutter="12">
        <el-col :span="16"
          ><el-form-item label="队伍名称" required><el-input v-model="teamForm.teamName" /></el-form-item
        ></el-col>
        <el-col :span="8"
          ><el-form-item label="队伍类型" required>
            <el-select v-model="teamForm.teamType" style="width: 100%">
              <el-option v-for="item in teamTypes" :key="item" :label="item" :value="item" />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="24"
          ><el-form-item label="所属应急机构（可选）">
            <el-select
              v-model="teamForm.emergencyOrgId"
              clearable
              filterable
              placeholder="请选择所属应急机构"
              style="width: 100%"
            >
              <el-option
                v-for="item in allOrgs"
                :key="item.emergencyOrgId"
                :label="item.orgName"
                :value="item.emergencyOrgId"
              />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="8"
          ><el-form-item label="队长">
            <el-select
              v-model="teamForm.leader"
              filterable
              clearable
              allow-create
              default-first-option
              placeholder="请选择本机构应急人员"
              style="width: 100%"
              @change="onTeamLeaderChange"
            >
              <el-option
                v-for="item in leaderOptions"
                :key="item.staffName"
                :label="item.phone ? `${item.staffName}（${item.phone}）` : item.staffName"
                :value="item.staffName"
              />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="8"
          ><el-form-item label="联系电话"><el-input v-model="teamForm.phone" /></el-form-item
        ></el-col>
        <el-col :span="8"
          ><el-form-item label="队伍规模"
            ><el-input-number v-model="teamForm.peopleCount" :min="0" style="width: 100%"
          /></el-form-item>
        </el-col>
        <el-col :span="24"
          ><el-form-item label="驻地"><el-input v-model="teamForm.location" /></el-form-item
        ></el-col>
        <el-col :span="24"
          ><el-form-item label="挂载仓库（可选）">
            <el-select
              v-model="teamForm.warehouseId"
              clearable
              filterable
              placeholder="选择后将在资源总览地图对应仓库点位展示"
              style="width: 100%"
            >
              <el-option
                v-for="item in warehouseOptions(teamForm.warehouseId)"
                :key="item.value"
                :label="item.label"
                :value="item.value"
                :disabled="item.disabled"
              />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="24"
          ><el-form-item label="处置事件类型">
            <el-select
              v-model="teamEventValues"
              multiple
              filterable
              clearable
              allow-create
              default-first-option
              placeholder="请选择处置事件类型"
              style="width: 100%"
            >
              <el-option v-for="item in teamEventOptions" :key="item" :label="item" :value="item" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="24"
          ><el-form-item label="主要装备"><el-input v-model="teamForm.equipment" /></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="专家名单">
            <el-select
              v-model="teamExpertValues"
              multiple
              filterable
              clearable
              allow-create
              default-first-option
              placeholder="从专家库选择或临时录入"
              style="width: 100%"
            >
              <el-option v-for="item in teamExpertOptions" :key="item" :label="item" :value="item" />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="技术水平">
            <el-select v-model="teamForm.techLevel" clearable placeholder="请选择技术水平" style="width: 100%">
              <el-option
                v-for="item in techLevelOptions"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select></el-form-item
        ></el-col>
      </el-row>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submitTeam">保存</el-button>
    </template>
  </el-dialog>
</template>
