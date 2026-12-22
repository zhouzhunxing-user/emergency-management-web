<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import {
  getShareTargets,
  listCategories,
  saveShareRule,
  type ShareTargetDirectory,
} from '@/api/resource'
import { groupShareTargets } from '@/utils/share'
import { joinMultiValue, splitMultiValue } from '@/utils/multiValue'
import type { ResourceCategory, ResourceShareRule } from '@/types/resource'

/**
 * 共享规则新增/编辑公共弹窗：资源共享页与业务配置页共用。
 * 清空共享对象 / 分类 / 说明时显式提交空串，由后端 FieldStrategy.ALWAYS 持久化生效。
 */
const props = withDefaults(
  defineProps<{
    modelValue: boolean
    rule?: ResourceShareRule | null
  }>(),
  { rule: null },
)

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: [ruleId?: number]
}>()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const submitting = ref(false)
const targetDirectory = ref<ShareTargetDirectory>({ internalOrgs: [], externalTargets: [] })
const categoryOptions = ref<ResourceCategory[]>([])
const form = reactive<Partial<ResourceShareRule>>({})

const targetGroups = computed(() => groupShareTargets(targetDirectory.value))

const targetValues = computed({
  get: () => splitMultiValue(form.target),
  set: (value: string[]) => {
    form.target = joinMultiValue(value, '、')
  },
})

const categoryValues = computed({
  get: () => splitMultiValue(form.categories),
  set: (value: string[]) => {
    form.categories = joinMultiValue(value, ',')
  },
})

function resetForm() {
  Object.assign(form, {
    ruleId: undefined,
    ruleName: '',
    target: '',
    categories: '',
    shareMode: 'AUTO',
    enabled: 1,
    note: '',
  })
}

function fillForm(row: ResourceShareRule) {
  Object.assign(form, {
    ruleId: row.ruleId,
    ruleName: row.ruleName || '',
    target: row.target || '',
    categories: row.categories || '',
    shareMode: row.shareMode || 'AUTO',
    enabled: row.enabled ?? 1,
    note: row.note || '',
  })
}

async function loadOptions() {
  const [targetResult, categoryResult] = await Promise.allSettled([
    getShareTargets(),
    listCategories({ includeDisabled: true }),
  ])
  targetDirectory.value =
    targetResult.status === 'fulfilled'
      ? targetResult.value
      : { internalOrgs: [], externalTargets: [] }
  categoryOptions.value = categoryResult.status === 'fulfilled' ? categoryResult.value : []
}

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    if (props.rule) fillForm(props.rule)
    else resetForm()
    void loadOptions()
  },
  { immediate: true },
)

async function submit() {
  if (!form.ruleName?.trim()) {
    ElMessage.warning('请填写规则名称')
    return
  }
  submitting.value = true
  try {
    const id = await saveShareRule({
      ...form,
      ruleName: form.ruleName.trim(),
      target: form.target ?? '',
      categories: form.categories ?? '',
      note: form.note ?? '',
      shareMode: form.shareMode || 'AUTO',
      enabled: form.enabled ?? 1,
    })
    ElMessage.success(form.ruleId ? '共享规则已更新' : '共享规则已新增')
    emit('saved', id)
    visible.value = false
  } catch {
    /* request 层提示 */
  } finally {
    submitting.value = false
  }
}

defineExpose({ form, submit, fillForm })
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="form.ruleId ? '编辑共享规则' : '新增共享规则'"
    width="540px"
    align-center
    :close-on-click-modal="false"
  >
    <el-form label-position="top">
      <el-form-item label="规则名称" required>
        <el-input v-model="form.ruleName" maxlength="80" />
      </el-form-item>
      <el-form-item label="共享对象">
        <el-select
          v-model="targetValues"
          multiple
          filterable
          clearable
          allow-create
          default-first-option
          collapse-tags
          collapse-tags-tooltip
          placeholder="请选择平台内单位 / 外部协作单位，可临时补充"
          style="width: 100%"
        >
          <el-option-group
            v-for="group in targetGroups"
            :key="group.key"
            :label="group.label"
          >
            <el-option
              v-for="name in group.names"
              :key="`${group.key}-${name}`"
              :label="name"
              :value="name"
            />
          </el-option-group>
        </el-select>
      </el-form-item>
      <el-form-item label="物资分类">
        <el-select
          v-model="categoryValues"
          multiple
          filterable
          clearable
          collapse-tags
          collapse-tags-tooltip
          placeholder="请选择物资分类"
          style="width: 100%"
        >
          <el-option
            v-for="item in categoryOptions"
            :key="item.categoryId"
            :label="item.categoryName"
            :value="item.categoryName"
          />
        </el-select>
      </el-form-item>
      <el-row :gutter="16">
        <el-col :span="12">
          <el-form-item label="共享方式">
            <el-select v-model="form.shareMode" style="width: 100%">
              <el-option label="人工导出" value="MANUAL" />
              <el-option label="自动推送" value="AUTO" />
              <el-option label="协议推送" value="AGREEMENT" />
              <el-option label="一键推送" value="PUSH" />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="启用状态">
            <el-switch
              v-model="form.enabled"
              :active-value="1"
              :inactive-value="0"
              active-text="启用"
              inactive-text="停用"
            />
          </el-form-item>
        </el-col>
      </el-row>
      <el-form-item label="说明">
        <el-input v-model="form.note" type="textarea" :rows="2" maxlength="200" />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submit">保存</el-button>
    </template>
  </el-dialog>
</template>
