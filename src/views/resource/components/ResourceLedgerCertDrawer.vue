<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import AppEmptyState from '@/components/common/AppEmptyState.vue'
import AppStatusTag from '@/components/common/AppStatusTag.vue'
import { deleteStaffCert, listStaffCerts, saveStaffCert } from '@/api/resource'
import type { RescueStaff, StaffCert } from '@/types/resource'
import { certLabel, certTag } from '@/composables/useResourceLedgerDisplay'

const props = defineProps<{
  staff?: RescueStaff
  canStaffCert: boolean
}>()

const visible = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [] }>()

const submitting = ref(false)
const certs = ref<StaffCert[]>([])
const certDialog = ref(false)
const certForm = reactive<Partial<StaffCert>>({})

async function loadCerts(staffId: number) {
  try {
    certs.value = await listStaffCerts(staffId)
  } catch {
    certs.value = []
  }
}

watch(visible, (open) => {
  if (open && props.staff) void loadCerts(props.staff.staffId)
})

function openCertForm(row?: StaffCert) {
  Object.assign(certForm, {
    certId: row?.certId,
    staffId: props.staff?.staffId,
    certName: row?.certName || '',
    certNo: row?.certNo || '',
    issuedDate: row?.issuedDate || '',
    expireDate: row?.expireDate || '',
    issuer: row?.issuer || '',
  })
  certDialog.value = true
}

async function submitCert() {
  if (!certForm.certName?.trim()) {
    ElMessage.warning('请填写资质名称')
    return
  }
  submitting.value = true
  try {
    await saveStaffCert({
      ...certForm,
      certNo: certForm.certNo?.trim() || null,
      issuedDate: certForm.issuedDate || null,
      expireDate: certForm.expireDate || null,
      issuer: certForm.issuer?.trim() || null,
    })
    ElMessage.success('资质已保存')
    certDialog.value = false
    if (props.staff) await loadCerts(props.staff.staffId)
    emit('saved')
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

async function removeCert(row: StaffCert) {
  const confirmed = await ElMessageBox.confirm(`确认删除资质「${row.certName}」？`, '删除资质', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  try {
    await deleteStaffCert(row.certId)
    ElMessage.success('已删除')
    if (props.staff) await loadCerts(props.staff.staffId)
    emit('saved')
  } catch {
    /* request 层提示 */
  }
}
</script>

<template>
  <el-drawer v-model="visible" :title="`${staff?.staffName || ''} · 资质证书`" size="var(--drawer-sm)">
    <div class="toolbar">
      <span class="muted">有效期不足 {{ certs[0]?.warnDays ?? 60 }} 天会标记为即将到期</span>
      <el-button v-if="canStaffCert" type="primary" size="small" :icon="Plus" @click="openCertForm()"
        >新增资质</el-button
      >
    </div>
    <el-table :data="certs" size="small">
      <template #empty>
        <AppEmptyState compact description="暂无资质" />
      </template>
      <el-table-column prop="certName" label="资质" min-width="100" show-overflow-tooltip />
      <el-table-column prop="certNo" label="证书编号" width="90" show-overflow-tooltip />
      <el-table-column prop="expireDate" label="有效期至" width="96" />
      <el-table-column label="状态" width="76" align="center">
        <template #default="{ row }">
          <AppStatusTag
            :status="row.state || 'NONE'"
            :label="certLabel(row.state)"
            :type="certTag(row.state)"
          />
        </template>
      </el-table-column>
      <el-table-column label="操作" width="86" fixed="right" align="center">
        <template #default="{ row }">
          <el-button v-if="canStaffCert" link type="primary" @click="openCertForm(row)">编辑</el-button>
          <el-button v-if="canStaffCert" link type="danger" @click="removeCert(row)">删除</el-button>
        </template>
      </el-table-column>
    </el-table>
  </el-drawer>

  <el-dialog v-model="certDialog" :title="certForm.certId ? '编辑资质' : '新增资质'" width="480px">
    <el-form label-position="top">
      <el-form-item label="资质名称" required><el-input v-model="certForm.certName" /></el-form-item>
      <el-form-item label="证书编号"><el-input v-model="certForm.certNo" /></el-form-item>
      <el-row :gutter="12">
        <el-col :span="12"
          ><el-form-item label="发证日期"
            ><el-date-picker v-model="certForm.issuedDate" type="date" value-format="YYYY-MM-DD" style="width: 100%"
          /></el-form-item>
        </el-col>
        <el-col :span="12"
          ><el-form-item label="有效期至"
            ><el-date-picker v-model="certForm.expireDate" type="date" value-format="YYYY-MM-DD" style="width: 100%"
          /></el-form-item>
        </el-col>
      </el-row>
      <el-form-item label="发证机构"><el-input v-model="certForm.issuer" /></el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="certDialog = false">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submitCert">保存</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 12px;
}
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}
</style>
