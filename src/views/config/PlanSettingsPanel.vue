<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Refresh } from '@element-plus/icons-vue'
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
      <div class="block-head">
        <span>预案复审与演练提醒</span>
        <el-button :icon="Refresh" size="small" circle title="刷新" @click="load" />
      </div>
      <el-form label-position="top" class="setting-form">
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
        <el-form-item label="说明">
          <el-input
            v-model="form.remark"
            type="textarea"
            :rows="2"
            maxlength="300"
            show-word-limit
            placeholder="可选，如复审要求或演练组织说明"
            style="width: 320px"
            :disabled="!canSave || readOnly"
          />
        </el-form-item>
        <el-form-item label=" ">
          <el-button
            type="primary"
            :loading="submitting"
            :disabled="!canSave || readOnly"
            @click="save"
            >保存配置</el-button
          >
        </el-form-item>
      </el-form>
      <p class="muted">
        配置由调度消费：每日扫描复审到期与临近演练计划并推送站内通知。复审周期用于计算预案下次复审日期，提醒提前天数控制站内通知的触发时间。
      </p>
    </section>
  </div>
</template>

<style scoped>
.plan-setting {
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.setting-block {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 10px;
  padding: 14px 16px;
  margin: 14px 16px;
}
.block-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
  font-weight: 600;
}
.setting-form {
  display: flex;
  gap: 18px;
  flex-wrap: wrap;
}
.readonly-alert {
  margin: 14px 16px 0;
}
.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  line-height: 1.6;
}
</style>
