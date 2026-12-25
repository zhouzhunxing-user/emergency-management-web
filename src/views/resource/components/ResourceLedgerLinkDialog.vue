<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { saveOrgLink } from '@/api/resource'
import type { EmergencyOrg, EmergencyOrgLink } from '@/types/resource'

const props = defineProps<{
  link?: EmergencyOrgLink
  allOrgs: EmergencyOrg[]
}>()

const visible = defineModel<boolean>({ required: true })
const emit = defineEmits<{ saved: [] }>()

const submitting = ref(false)
const linkForm = reactive<Partial<EmergencyOrgLink>>({})

function initForm() {
  const row = props.link
  Object.assign(linkForm, {
    linkId: row?.linkId,
    fromOrgId: row?.fromOrgId,
    toOrgId: row?.toOrgId,
    linkName: row?.linkName || '',
    triggerCondition: row?.triggerCondition || '',
    actionDesc: row?.actionDesc || '',
    enabled: row?.enabled ?? 1,
  })
}

watch(visible, (open) => {
  if (open) initForm()
})

async function submitLink() {
  if (!linkForm.fromOrgId || !linkForm.toOrgId || !linkForm.linkName?.trim()) {
    ElMessage.warning('请选择协同双方并填写协同名称')
    return
  }
  submitting.value = true
  try {
    await saveOrgLink(linkForm)
    ElMessage.success('协同关系已保存')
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
  <el-dialog v-model="visible" :title="linkForm.linkId ? '编辑协同关系' : '新增协同关系'" width="560px">
    <el-form label-position="top">
      <el-form-item label="协同名称" required><el-input v-model="linkForm.linkName" /></el-form-item>
      <el-row :gutter="12">
        <el-col :span="12"
          ><el-form-item label="机构 A" required>
            <el-select v-model="linkForm.fromOrgId" filterable style="width: 100%">
              <el-option v-for="item in allOrgs" :key="item.emergencyOrgId" :label="item.orgName" :value="item.emergencyOrgId" />
            </el-select></el-form-item
        ></el-col>
        <el-col :span="12"
          ><el-form-item label="机构 B" required>
            <el-select v-model="linkForm.toOrgId" filterable style="width: 100%">
              <el-option v-for="item in allOrgs" :key="item.emergencyOrgId" :label="item.orgName" :value="item.emergencyOrgId" />
            </el-select></el-form-item
        ></el-col>
      </el-row>
      <el-form-item label="触发条件"><el-input v-model="linkForm.triggerCondition" /></el-form-item>
      <el-form-item label="协同动作"><el-input v-model="linkForm.actionDesc" type="textarea" :rows="2" /></el-form-item>
      <el-form-item label="启用"
        ><el-switch v-model="linkForm.enabled" :active-value="1" :inactive-value="0"
      /></el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submitLink">保存</el-button>
    </template>
  </el-dialog>
</template>
