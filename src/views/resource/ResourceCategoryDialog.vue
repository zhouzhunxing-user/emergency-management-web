<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { saveCategory } from '@/api/resource'
import { useDictOptions } from '@/composables/useDictOptions'
import type { ResourceCategory } from '@/types/resource'

/**
 * 物资分类新增/编辑公共弹窗：物资管理页与业务配置页共用。
 */
const props = withDefaults(
  defineProps<{
    modelValue: boolean
    category?: ResourceCategory | null
  }>(),
  { category: null },
)

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  saved: [categoryId?: number]
}>()

const visible = computed({
  get: () => props.modelValue,
  set: (value: boolean) => emit('update:modelValue', value),
})

const submitting = ref(false)
const { dictOptions, loadDictOptions } = useDictOptions(['emg_material_unit'])

const form = reactive<Partial<ResourceCategory>>({})

function resetForm() {
  Object.assign(form, {
    categoryId: undefined,
    categoryName: '',
    description: '',
    unitHint: '',
    sortOrder: 0,
    techSupport: 0,
    status: 1,
  })
}

function fillForm(row: ResourceCategory) {
  Object.assign(form, {
    categoryId: row.categoryId,
    categoryName: row.categoryName || '',
    description: row.description || '',
    unitHint: row.unitHint || '',
    sortOrder: row.sortOrder ?? 0,
    techSupport: row.techSupport ?? 0,
    status: row.status ?? 1,
  })
}

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    if (props.category) fillForm(props.category)
    else resetForm()
    void loadDictOptions()
  },
  { immediate: true },
)

async function submit() {
  if (!form.categoryName?.trim()) {
    ElMessage.warning('请填写分类名称')
    return
  }
  submitting.value = true
  try {
    const id = await saveCategory({
      ...form,
      categoryName: form.categoryName.trim(),
      description: form.description ?? '',
      unitHint: form.unitHint ?? '',
      sortOrder: form.sortOrder ?? 0,
      techSupport: form.techSupport ?? 0,
      status: form.status ?? 1,
    })
    ElMessage.success(form.categoryId ? '分类已更新' : '分类已新增')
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
    :title="form.categoryId ? '编辑分类' : '新增分类'"
    width="520px"
    align-center
    :close-on-click-modal="false"
  >
    <el-form label-position="top">
      <el-form-item label="分类名称" required>
        <el-input v-model="form.categoryName" maxlength="60" />
      </el-form-item>
      <el-form-item label="说明">
        <el-input v-model="form.description" type="textarea" :rows="2" maxlength="200" />
      </el-form-item>
      <el-row :gutter="16">
        <el-col :span="12">
          <el-form-item label="常用单位">
            <el-select
              v-model="form.unitHint"
              filterable
              clearable
              allow-create
              default-first-option
              placeholder="请选择或录入常用单位"
              style="width: 100%"
            >
              <el-option
                v-for="item in dictOptions.emg_material_unit"
                :key="item.value"
                :label="item.label"
                :value="item.value"
              />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="排序">
            <el-input-number v-model="form.sortOrder" :min="0" :max="999" style="width: 100%" />
          </el-form-item>
        </el-col>
      </el-row>
      <el-form-item label="技术保障资源">
        <div class="switch-line">
          <el-switch v-model="form.techSupport" :active-value="1" :inactive-value="0" />
          <span class="muted">开启后该分类物资计入资源总览的技术保障统计</span>
        </div>
      </el-form-item>
      <el-form-item label="启用状态">
        <el-switch
          v-model="form.status"
          :active-value="1"
          :inactive-value="0"
          active-text="启用"
          inactive-text="停用"
        />
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submit">保存</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.switch-line {
  display: flex;
  align-items: center;
  gap: 10px;
}

.muted {
  color: var(--ink-4);
  font-size: 12px;
}
</style>
