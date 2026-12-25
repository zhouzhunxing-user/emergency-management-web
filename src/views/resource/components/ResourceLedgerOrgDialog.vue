<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { saveResourceOrg } from '@/api/resource'
import type { EmergencyOrg, ResourceWarehouse } from '@/types/resource'
import type { DictOption } from '@/composables/useDictOptions'
import { joinMultiValue, splitMultiValue } from '@/utils/multiValue'
import { mountWarehouseOptions, normalizeWarehouseId } from '@/composables/useResourceLedgerWarehouse'

const props = defineProps<{
  org?: EmergencyOrg
  orgTypes: string[]
  eventTypeOptions: DictOption[]
  allWarehouses: ResourceWarehouse[]
  currentOrgId?: number
  canAudit: boolean
}>()

const visible = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [] }>()

const submitting = ref(false)
const orgForm = reactive<Partial<EmergencyOrg>>({})
// 记录当前编辑对象原为已审核且操作人具备审核权，保存后后端自动复核保持生效
const editingApproved = ref(false)

function markApprovedEdit(row: { auditStatus?: string | null } | undefined, canAudit: boolean) {
  editingApproved.value = Boolean(row && row.auditStatus === 'APPROVED' && canAudit)
}

function resetOrgForm() {
  Object.assign(orgForm, {
    emergencyOrgId: undefined,
    orgName: '',
    orgType: '救援机构',
    creditCode: '',
    address: '',
    warehouseId: null,
    phone: '',
    leader: '',
    leaderTitle: '',
    duties: '',
    coverage: '',
    eventTypes: '',
    staffCount: 0,
    auditRemark: undefined,
  })
}

function initForm() {
  if (!props.org) {
    resetOrgForm()
    markApprovedEdit(undefined, false)
    return
  }
  resetOrgForm()
  // 白名单回填：不再透传已废弃的历史经纬度列
  Object.assign(orgForm, {
    emergencyOrgId: props.org.emergencyOrgId,
    orgName: props.org.orgName || '',
    orgType: props.org.orgType || '',
    creditCode: props.org.creditCode || '',
    address: props.org.address || '',
    warehouseId: props.org.warehouseId ?? null,
    phone: props.org.phone || '',
    leader: props.org.leader || '',
    leaderTitle: props.org.leaderTitle || '',
    duties: props.org.duties || '',
    coverage: props.org.coverage || '',
    eventTypes: props.org.eventTypes || '',
    staffCount: props.org.staffCount ?? 0,
  })
  markApprovedEdit(props.org, props.canAudit)
}

watch(visible, (open) => {
  if (open) initForm()
})

const orgEventValues = computed({
  get: () => splitMultiValue(orgForm.eventTypes),
  set: (val: string[]) => {
    orgForm.eventTypes = joinMultiValue(val)
  },
})

function mergeSelected(values: string[], extra: string[]): string[] {
  const result = [...values]
  for (const value of extra) {
    if (value && !result.includes(value)) result.push(value)
  }
  return result
}

const orgEventOptions = computed(() =>
  mergeSelected(
    props.eventTypeOptions.map((item) => item.value),
    splitMultiValue(orgForm.eventTypes),
  ),
)

function warehouseOptions(currentWarehouseId?: number | null) {
  return mountWarehouseOptions(props.allWarehouses, props.currentOrgId, currentWarehouseId)
}

async function submitOrg() {
  if (!orgForm.orgName?.trim() || !orgForm.orgType) {
    ElMessage.warning('请填写机构名称并选择类型')
    return
  }
  submitting.value = true
  try {
    await saveResourceOrg({ ...orgForm, warehouseId: normalizeWarehouseId(orgForm.warehouseId) })
    ElMessage.success(
      orgForm.emergencyOrgId
        ? editingApproved.value
          ? '已更新并自动复核生效'
          : '机构已更新，需重新审核'
        : props.canAudit
          ? '机构已新建并自动审核生效'
          : '机构已提交审核',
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
  <el-dialog v-model="visible" :title="orgForm.emergencyOrgId ? '编辑应急机构' : '新增应急机构'" width="640px" align-center>
    <el-form label-position="top">
      <el-row :gutter="12">
        <el-col :span="12"
          ><el-form-item label="机构名称" required
            ><el-input v-model="orgForm.orgName" placeholder="如省医疗急救中心"
          /></el-form-item>
        </el-col>
        <el-col :span="12"
          ><el-form-item label="机构类型" required>
            <el-select v-model="orgForm.orgType" style="width: 100%">
              <el-option v-for="item in orgTypes" :key="item" :label="item" :value="item" /> </el-select></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="统一社会信用代码"
            ><el-input v-model="orgForm.creditCode" /></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="联系电话"><el-input v-model="orgForm.phone" /></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="负责人"><el-input v-model="orgForm.leader" /></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="负责人职务"><el-input v-model="orgForm.leaderTitle" /></el-form-item
        ></el-col>
        <el-col :span="24"
          ><el-form-item label="详细地址"><el-input v-model="orgForm.address" /></el-form-item
        ></el-col>
        <el-col :span="24"
          ><el-form-item label="挂载仓库（可选）">
            <el-select
              v-model="orgForm.warehouseId"
              clearable
              filterable
              placeholder="选择后将在资源总览地图对应仓库点位展示"
              style="width: 100%"
            >
              <el-option
                v-for="item in warehouseOptions(orgForm.warehouseId)"
                :key="item.value"
                :label="item.label"
                :value="item.value"
                :disabled="item.disabled"
              />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="核心职能"><el-input v-model="orgForm.duties" /></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="覆盖范围"><el-input v-model="orgForm.coverage" /></el-form-item
        ></el-col>
        <el-col :span="16"
          ><el-form-item label="事件类型">
            <el-select
              v-model="orgEventValues"
              multiple
              filterable
              clearable
              allow-create
              default-first-option
              placeholder="请选择事件类型"
              style="width: 100%"
            >
              <el-option v-for="item in orgEventOptions" :key="item" :label="item" :value="item" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="8"
          ><el-form-item label="人员规模"
            ><el-input-number v-model="orgForm.staffCount" :min="0" style="width: 100%"
          /></el-form-item>
        </el-col>
      </el-row>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submitOrg">保存</el-button>
    </template>
  </el-dialog>
</template>
