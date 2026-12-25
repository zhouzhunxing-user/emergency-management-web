<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { saveCompany } from '@/api/resource'
import type { TransportCompany } from '@/types/resource'

const props = defineProps<{
  company?: TransportCompany
  canAudit: boolean
}>()

const visible = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [] }>()

const submitting = ref(false)
const companyForm = reactive<Partial<TransportCompany>>({})
// 记录当前编辑对象原为已审核且操作人具备审核权，保存后后端自动复核保持生效
const editingApproved = ref(false)

function markApprovedEdit(row: { auditStatus?: string | null } | undefined, canAudit: boolean) {
  editingApproved.value = Boolean(row && row.auditStatus === 'APPROVED' && canAudit)
}

function initForm() {
  const row = props.company
  Object.assign(companyForm, {
    companyId: row?.companyId,
    companyName: row?.companyName || '',
    creditCode: row?.creditCode || '',
    companyType: row?.companyType || '客货运输',
    routes: row?.routes || '',
    contact: row?.contact || '',
    phone: row?.phone || '',
    address: row?.address || '',
    vehicleCount: row?.vehicleCount ?? 0,
    driverCount: row?.driverCount ?? 0,
  })
  markApprovedEdit(row, props.canAudit)
}

watch(visible, (open) => {
  if (open) initForm()
})

async function submitCompany() {
  if (!companyForm.companyName?.trim()) {
    ElMessage.warning('请填写企业名称')
    return
  }
  submitting.value = true
  try {
    await saveCompany(companyForm)
    ElMessage.success(
      companyForm.companyId
        ? editingApproved.value
          ? '已更新并自动复核生效'
          : '企业已更新，需重新审核'
        : props.canAudit
          ? '企业已新建并自动审核生效'
          : '企业已提交审核',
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
  <el-dialog v-model="visible" :title="companyForm.companyId ? '编辑企业' : '新增企业'" width="560px">
    <el-form label-position="top">
      <el-form-item label="企业名称" required><el-input v-model="companyForm.companyName" /></el-form-item>
      <el-row :gutter="12">
        <el-col :span="12"
          ><el-form-item label="统一社会信用代码"><el-input v-model="companyForm.creditCode" /></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="企业类型">
            <el-select v-model="companyForm.companyType" style="width: 100%">
              <el-option label="客货运输" value="客货运输" />
              <el-option label="固定班线旅游客车" value="固定班线旅游客车" />
            </el-select></el-form-item
          ></el-col>
        <el-col :span="24"
          ><el-form-item label="固定班线"
            ><el-input v-model="companyForm.routes" placeholder="如 石家庄—保定 每日 2 班"
          /></el-form-item>
        </el-col>
        <el-col :span="12"
          ><el-form-item label="联系人"><el-input v-model="companyForm.contact" /></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="联系电话"><el-input v-model="companyForm.phone" /></el-form-item
        ></el-col>
        <el-col :span="6"
          ><el-form-item label="车辆数"
            ><el-input-number v-model="companyForm.vehicleCount" :min="0" style="width: 100%"
          /></el-form-item>
        </el-col>
        <el-col :span="6"
          ><el-form-item label="驾驶员数"
            ><el-input-number v-model="companyForm.driverCount" :min="0" style="width: 100%"
          /></el-form-item>
        </el-col>
        <el-col :span="24"
          ><el-form-item label="地址"><el-input v-model="companyForm.address" /></el-form-item
        ></el-col>
      </el-row>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submitCompany">保存</el-button>
    </template>
  </el-dialog>
</template>
