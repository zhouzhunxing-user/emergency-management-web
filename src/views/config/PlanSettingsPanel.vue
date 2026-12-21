<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { InfoFilled } from '@element-plus/icons-vue'
import { getPlanSetting, savePlanSetting } from '@/api/plan'
import { useAuthStore } from '@/stores/auth'
import type { PlanSetting } from '@/types/plan'

const authStore = useAuthStore()
const loading = ref(false)
const submitting = ref(false)
const canSave = computed(() => authStore.hasPermission('plan:setting:edit'))
const readOnly = computed(() => authStore.readOnly)

const form = reactive<PlanSetting>({
  reviewCycleMonths: 12,
  reviewWarnDays: 30,
  drillWarnDays: 7,
  remark: '',
})

onMounted(load)

async function load() {
  loading.value = true
  try {
    Object.assign(form, await getPlanSetting())
  } catch {
    /* request 层提示 */
  } finally {
    loading.value = false
  }
}

async function save() {
  if (!canSave.value || readOnly.value) return
  const confirmed = await ElMessageBox.confirm('确认保存预案配置？', '保存预案配置', {
    type: 'warning',
  }).catch(() => false)
  if (!confirmed) return
  submitting.value = true
  try {
    await savePlanSetting({
      reviewCycleMonths: form.reviewCycleMonths,
      reviewWarnDays: form.reviewWarnDays,
      drillWarnDays: form.drillWarnDays,
      remark: form.remark,
    })
    ElMessage.success('预案配置已保存')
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
  <div v-loading="loading" class="plan-setting">
    <el-alert
      v-if="readOnly"
      type="warning"
      :closable="false"
      show-icon
      title="当前为含下级监管视图，预案配置只读"
      class="readonly-alert"
    />
    <section class="setting-block">
      <div class="setting-block__head">
        <span class="setting-block__title">预案复审与演练提醒</span>
      </div>
      <el-form label-position="top" class="setting-form plan-grid">
        <el-form-item label="复审周期（月）">
          <el-input-number
            v-model="form.reviewCycleMonths"
            :min="1"
            :max="60"
            controls-position="right"
            :disabled="!canSave || readOnly"
          />
        </el-form-item>
        <el-form-item label="复审提醒提前天数">
          <el-input-number
            v-model="form.reviewWarnDays"
            :min="0"
            :max="180"
            controls-position="right"
            :disabled="!canSave || readOnly"
          />
        </el-form-item>
        <el-form-item label="演练提醒提前天数">
          <el-input-number
            v-model="form.drillWarnDays"
            :min="0"
            :max="90"
            controls-position="right"
            :disabled="!canSave || readOnly"
          />
        </el-form-item>
      </el-form>
      <el-form label-position="top" class="plan-remark">
        <el-form-item label="说明">
          <el-input
            v-model="form.remark"
            type="textarea"
            :rows="2"
            maxlength="300"
            show-word-limit
            placeholder="可选，如复审要求或演练组织说明"
            :disabled="!canSave || readOnly"
          />
        </el-form-item>
      </el-form>
      <div class="setting-hint">
        <el-icon :size="14"><InfoFilled /></el-icon>
        <span>
          配置由调度消费：每日扫描复审到期与临近演练计划并推送站内通知。复审周期用于计算预案下次复审日期，提醒提前天数控制站内通知的触发时间。
        </span>
      </div>
      <div class="setting-actions">
        <el-button
          type="primary"
          :loading="submitting"
          :disabled="!canSave || readOnly"
          @click="save"
          >保存配置</el-button
        >
      </div>
    </section>
  </div>
</template>

<style scoped>
.plan-setting {
  display: flex;
  flex-direction: column;
  padding: 14px 16px;
}

.plan-grid {
  max-width: 780px;
}

.plan-remark {
  margin-top: 12px;
}

.plan-remark :deep(.el-form-item) {
  margin-bottom: 0;
}

.readonly-alert {
  margin-bottom: 12px;
}
</style>
