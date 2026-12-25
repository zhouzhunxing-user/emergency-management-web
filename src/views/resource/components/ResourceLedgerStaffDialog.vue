<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { saveRescueStaff } from '@/api/resource'
import type { RescueStaff, RescueTeam } from '@/types/resource'
import type { DictOption } from '@/composables/useDictOptions'

const props = defineProps<{
  staff?: RescueStaff
  allTeams: RescueTeam[]
  postOptions: DictOption[]
  canAudit: boolean
}>()

const visible = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [] }>()

const submitting = ref(false)
const staffForm = reactive<Partial<RescueStaff>>({})
const staffStatuses = [
  { value: 'ON_DUTY', label: '在岗' },
  { value: 'STANDBY', label: '备勤' },
  { value: 'LEAVE', label: '休假' },
  { value: 'TRAINING', label: '培训' },
]
// 记录当前编辑对象原为已审核且操作人具备审核权，保存后后端自动复核保持生效
const editingApproved = ref(false)

function markApprovedEdit(row: { auditStatus?: string | null } | undefined, canAudit: boolean) {
  editingApproved.value = Boolean(row && row.auditStatus === 'APPROVED' && canAudit)
}

function initForm() {
  const row = props.staff
  Object.assign(staffForm, {
    staffId: row?.staffId,
    teamId: row?.teamId,
    staffName: row?.staffName || '',
    idCard: row?.idCard || '',
    gender: row?.gender || '男',
    birthMonth: row?.birthMonth || '',
    phone: row?.phone || '',
    post: row?.post || '抢险队员',
    staffStatus: row?.staffStatus || 'ON_DUTY',
    leaveEndDate: row?.leaveEndDate || '',
    taskBusy: row?.taskBusy ?? 0,
  })
  markApprovedEdit(row, props.canAudit)
}

watch(visible, (open) => {
  if (open) initForm()
})

async function submitStaff() {
  if (!staffForm.staffName?.trim()) {
    ElMessage.warning('请填写人员姓名')
    return
  }
  submitting.value = true
  try {
    await saveRescueStaff(staffForm)
    ElMessage.success(
      staffForm.staffId
        ? editingApproved.value
          ? '已更新并自动复核生效'
          : '人员已更新，需重新审核'
        : props.canAudit
          ? '人员已新建并自动审核生效'
          : '人员已提交审核',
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
  <el-dialog v-model="visible" :title="staffForm.staffId ? '编辑人员' : '新增人员'" width="600px" align-center>
    <el-form label-position="top">
      <el-row :gutter="12">
        <el-col :span="10"
          ><el-form-item label="姓名" required><el-input v-model="staffForm.staffName" /></el-form-item
        ></el-col>
        <el-col :span="7"
          ><el-form-item label="性别">
            <el-select v-model="staffForm.gender" style="width: 100%">
              <el-option label="男" value="男" /><el-option label="女" value="女" />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="7"
          ><el-form-item label="出生年月">
            <el-date-picker
              v-model="staffForm.birthMonth"
              type="month"
              value-format="YYYY-MM"
              placeholder="选择年月"
              style="width: 100%"
            /></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="所属队伍">
            <el-select v-model="staffForm.teamId" clearable style="width: 100%">
              <el-option v-for="item in allTeams" :key="item.teamId" :label="item.teamName" :value="item.teamId" />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="岗位">
            <el-select
              v-model="staffForm.post"
              filterable
              clearable
              allow-create
              default-first-option
              placeholder="请选择岗位"
              style="width: 100%"
            >
              <el-option
                v-for="item in postOptions"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="联系电话"><el-input v-model="staffForm.phone" /></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="身份证号"><el-input v-model="staffForm.idCard" /></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="人员状态">
            <el-select v-model="staffForm.staffStatus" style="width: 100%">
              <el-option v-for="item in staffStatuses" :key="item.value" :label="item.label" :value="item.value" />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="离岗截止日期">
            <el-date-picker
              v-model="staffForm.leaveEndDate"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="当天及之前不参与匹配"
              style="width: 100%"
            /></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="任务占用">
            <el-tag :type="staffForm.taskBusy ? 'warning' : 'info'" size="small">{{
              staffForm.taskBusy ? '占用中' : '空闲'
            }}</el-tag>
            <span class="switch-hint">由任务派发与事件处置自动维护，不可手工调整</span></el-form-item
          ></el-col>
      </el-row>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submitStaff">保存</el-button>
    </template>
  </el-dialog>
</template>
