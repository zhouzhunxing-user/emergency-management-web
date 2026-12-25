<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { saveExpert } from '@/api/resource'
import type { EmergencyExpert, ResourceWarehouse } from '@/types/resource'
import { mountWarehouseOptions, normalizeWarehouseId } from '@/composables/useResourceLedgerWarehouse'

const props = defineProps<{
  expert?: EmergencyExpert
  allWarehouses: ResourceWarehouse[]
  currentOrgId?: number
  canAudit: boolean
}>()

const visible = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [] }>()

const submitting = ref(false)
const expertForm = reactive<Partial<EmergencyExpert>>({})
// 记录当前编辑对象原为已审核且操作人具备审核权，保存后后端自动复核保持生效
const editingApproved = ref(false)

function markApprovedEdit(row: { auditStatus?: string | null } | undefined, canAudit: boolean) {
  editingApproved.value = Boolean(row && row.auditStatus === 'APPROVED' && canAudit)
}

function initForm() {
  const row = props.expert
  Object.assign(expertForm, {
    expertId: row?.expertId,
    expertName: row?.expertName || '',
    unit: row?.unit || '',
    birthMonth: row?.birthMonth || '',
    gender: row?.gender || '男',
    title: row?.title || '',
    post: row?.post || '',
    phone: row?.phone || '',
    address: row?.address || '',
    field: row?.field || '',
    specialties: row?.specialties || '',
    warehouseId: row?.warehouseId ?? null,
  })
  markApprovedEdit(row, props.canAudit)
}

watch(visible, (open) => {
  if (open) initForm()
})

function warehouseOptions(currentWarehouseId?: number | null) {
  return mountWarehouseOptions(props.allWarehouses, props.currentOrgId, currentWarehouseId)
}

async function submitExpert() {
  if (!expertForm.expertName?.trim()) {
    ElMessage.warning('请填写专家姓名')
    return
  }
  submitting.value = true
  try {
    await saveExpert({ ...expertForm, warehouseId: normalizeWarehouseId(expertForm.warehouseId) })
    ElMessage.success(
      expertForm.expertId
        ? editingApproved.value
          ? '已更新并自动复核生效'
          : '专家已更新，需重新审核'
        : props.canAudit
          ? '专家已新建并自动审核生效'
          : '专家已提交审核',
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
  <el-dialog v-model="visible" :title="expertForm.expertId ? '编辑专家' : '新增专家'" width="600px">
    <el-form label-position="top">
      <el-row :gutter="12">
        <el-col :span="8"
          ><el-form-item label="姓名" required><el-input v-model="expertForm.expertName" /></el-form-item
        ></el-col>
        <el-col :span="8"
          ><el-form-item label="所属单位"><el-input v-model="expertForm.unit" /></el-form-item
        ></el-col>
        <el-col :span="8"
          ><el-form-item label="职称"><el-input v-model="expertForm.title" /></el-form-item
        ></el-col>
        <el-col :span="8"
          ><el-form-item label="职务"><el-input v-model="expertForm.post" /></el-form-item
        ></el-col>
        <el-col :span="8"
          ><el-form-item label="性别">
            <el-select v-model="expertForm.gender" style="width: 100%">
              <el-option label="男" value="男" /><el-option label="女" value="女" />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="8"
          ><el-form-item label="出生年月">
            <el-date-picker
              v-model="expertForm.birthMonth"
              type="month"
              value-format="YYYY-MM"
              placeholder="选择年月"
              style="width: 100%"
            /></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="联系电话"><el-input v-model="expertForm.phone" /></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="专业领域"><el-input v-model="expertForm.field" /></el-form-item
        ></el-col>
        <el-col :span="24"
          ><el-form-item label="专业特长"><el-input v-model="expertForm.specialties" /></el-form-item
        ></el-col>
        <el-col :span="24"
          ><el-form-item label="家庭住址"><el-input v-model="expertForm.address" /></el-form-item
        ></el-col>
        <el-col :span="24"
          ><el-form-item label="挂载仓库（可选）">
            <el-select
              v-model="expertForm.warehouseId"
              clearable
              filterable
              placeholder="选择后将在资源总览地图对应仓库点位展示"
              style="width: 100%"
            >
              <el-option
                v-for="item in warehouseOptions(expertForm.warehouseId)"
                :key="item.value"
                :label="item.label"
                :value="item.value"
                :disabled="item.disabled"
              />
            </el-select></el-form-item
        ></el-col>
      </el-row>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submitExpert">保存</el-button>
    </template>
  </el-dialog>
</template>
