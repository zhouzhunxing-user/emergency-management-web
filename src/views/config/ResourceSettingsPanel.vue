<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { InfoFilled } from '@element-plus/icons-vue'
import { getResourceSetting, saveResourceSetting } from '@/api/resource'
import { useAuthStore } from '@/stores/auth'
import type { ResourceSetting } from '@/types/resource'

const authStore = useAuthStore()
const readOnly = computed(() => authStore.readOnly)
const loading = ref(false)
const submitting = ref(false)
const canSetting = computed(() => !readOnly.value && authStore.hasPermission('resource:setting:edit'))
const canViewSetting = computed(() => authStore.hasPermission('resource:setting:edit'))

const setting = reactive<ResourceSetting>({ certWarnDays: 60, checkCycle: 'NONE' })

onMounted(load)

async function load() {
  if (!canViewSetting.value) return
  loading.value = true
  try {
    Object.assign(setting, await getResourceSetting())
  } catch {
    /* request 层提示 */
  } finally {
    loading.value = false
  }
}

async function saveSetting() {
  if (!canSetting.value) return
  submitting.value = true
  try {
    await saveResourceSetting({
      certWarnDays: setting.certWarnDays,
      checkCycle: setting.checkCycle,
    })
    ElMessage.success('资源配置已保存')
    await load()
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

defineExpose({ load })
</script>

<template>
  <div v-loading="loading" class="resource-setting">
    <section v-if="canViewSetting" class="setting-block">
      <div class="setting-block__head">
        <span class="setting-block__title">资源提醒与盘点规则</span>
      </div>
      <el-form label-position="top" class="setting-form resource-rule-form">
        <el-form-item label="资质到期提醒（天）">
          <el-input-number v-model="setting.certWarnDays" :min="0" :max="365" :disabled="!canSetting" />
        </el-form-item>
        <el-form-item label="盘点周期">
          <el-select v-model="setting.checkCycle" :disabled="!canSetting">
            <el-option label="不自动生成" value="NONE" />
            <el-option label="每月" value="MONTHLY" />
            <el-option label="每季度" value="QUARTERLY" />
          </el-select>
        </el-form-item>
      </el-form>
      <div class="setting-hint">
        <el-icon :size="14" aria-hidden="true"><InfoFilled /></el-icon>
        <span>
          每日自动检查应急人员与车辆资质到期情况并发送站内提醒；盘点周期在每月或每季度首日自动为有物资的仓库生成盘点单，最近生成日期：{{
            setting.lastCheckDate || '—'
          }}。仓库、物资分类与共享规则请在「物资管理」「资源共享」页面直接维护。
        </span>
      </div>
      <div class="setting-actions">
        <el-button type="primary" :loading="submitting" :disabled="!canSetting" @click="saveSetting"
          >保存规则</el-button
        >
      </div>
    </section>
  </div>
</template>

<style scoped>
.resource-setting {
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 14px 16px;
}

.resource-rule-form {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 280px));
  gap: 14px;
}
</style>
