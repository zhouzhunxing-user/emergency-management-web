<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { saveDriver } from '@/api/resource'
import type { TransportCompany, TransportDriver } from '@/types/resource'
import type { DictOption } from '@/composables/useDictOptions'
import { joinMultiValue, splitMultiValue } from '@/utils/multiValue'

const props = defineProps<{
  driver?: TransportDriver
  allCompanies: TransportCompany[]
  licenseTypeOptions: DictOption[]
  skillTypeOptions: DictOption[]
  canAudit: boolean
}>()

const visible = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [] }>()

const submitting = ref(false)
const driverForm = reactive<Partial<TransportDriver>>({})
// 记录当前编辑对象原为已审核且操作人具备审核权，保存后后端自动复核保持生效
const editingApproved = ref(false)

function markApprovedEdit(row: { auditStatus?: string | null } | undefined, canAudit: boolean) {
  editingApproved.value = Boolean(row && row.auditStatus === 'APPROVED' && canAudit)
}

function initForm() {
  const row = props.driver
  Object.assign(driverForm, {
    driverId: row?.driverId,
    driverName: row?.driverName || '',
    companyId: row?.companyId,
    phone: row?.phone || '',
    licenseType: row?.licenseType || 'A2',
    skillType: row?.skillType || '',
    licenseNo: row?.licenseNo || '',
    licenseExpire: row?.licenseExpire || '',
    driverStatus: row?.driverStatus || 'ON_DUTY',
    trips: row?.trips ?? 0,
  })
  markApprovedEdit(row, props.canAudit)
}

watch(visible, (open) => {
  if (open) initForm()
})

const driverSkillValues = computed({
  get: () => splitMultiValue(driverForm.skillType),
  set: (val: string[]) => {
    driverForm.skillType = joinMultiValue(val)
  },
})

function mergeSelected(values: string[], extra: string[]): string[] {
  const result = [...values]
  for (const value of extra) {
    if (value && !result.includes(value)) result.push(value)
  }
  return result
}

const driverSkillOptions = computed(() =>
  mergeSelected(
    props.skillTypeOptions.map((item) => item.value),
    splitMultiValue(driverForm.skillType),
  ),
)

async function submitDriver() {
  if (!driverForm.driverName?.trim()) {
    ElMessage.warning('请填写驾驶员姓名')
    return
  }
  submitting.value = true
  try {
    await saveDriver(driverForm)
    ElMessage.success(
      driverForm.driverId
        ? editingApproved.value
          ? '已更新并自动复核生效'
          : '驾驶员已更新，需重新审核'
        : props.canAudit
          ? '驾驶员已新建并自动审核生效'
          : '驾驶员已提交审核',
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
  <el-dialog v-model="visible" :title="driverForm.driverId ? '编辑驾驶员' : '新增驾驶员'" width="520px">
    <el-form label-position="top">
      <el-row :gutter="12">
        <el-col :span="12"
          ><el-form-item label="姓名" required><el-input v-model="driverForm.driverName" /></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="所属企业">
            <el-select v-model="driverForm.companyId" clearable style="width: 100%">
              <el-option v-for="item in allCompanies" :key="item.companyId" :label="item.companyName" :value="item.companyId" />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="联系电话"><el-input v-model="driverForm.phone" /></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="准驾车型">
            <el-select v-model="driverForm.licenseType" clearable placeholder="请选择准驾车型" style="width: 100%">
              <el-option
                v-for="item in licenseTypeOptions"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="技能分类">
            <el-select
              v-model="driverSkillValues"
              multiple
              filterable
              clearable
              allow-create
              default-first-option
              placeholder="请选择技能分类"
              style="width: 100%"
            >
              <el-option v-for="item in driverSkillOptions" :key="item" :label="item" :value="item" />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="驾驶证号"><el-input v-model="driverForm.licenseNo" /></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="驾驶证有效期"
            ><el-date-picker v-model="driverForm.licenseExpire" type="date" value-format="YYYY-MM-DD" style="width: 100%"
          /></el-form-item>
        </el-col>
      </el-row>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submitDriver">保存</el-button>
    </template>
  </el-dialog>
</template>
