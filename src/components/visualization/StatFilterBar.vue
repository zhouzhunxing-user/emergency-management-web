<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Search } from '@element-plus/icons-vue'
import AppFilterBar from '@/components/common/AppFilterBar.vue'
import { getVisualStatOptions } from '@/api/visualization'
import { RANGE_OPTIONS } from '@/utils/visualization'
import type { StatFilter, StatOptions } from '@/types/visualization'

const props = withDefaults(
  defineProps<{
    modelValue: StatFilter
    loading?: boolean
  }>(),
  { loading: false },
)

const emit = defineEmits<{
  'update:modelValue': [value: StatFilter]
  search: []
  reset: []
}>()

const options = ref<StatOptions>({ categories: [], levels: [], regions: [] })
const currentYear = new Date().getFullYear()
const yearOptions = [currentYear, currentYear - 1, currentYear - 2, currentYear - 3]

const showYear = computed(() => props.modelValue.range === 'YEAR')

async function loadOptions() {
  try {
    options.value = await getVisualStatOptions()
  } catch {
    options.value = { categories: [], levels: [], regions: [] }
  }
}

onMounted(() => void loadOptions())

// 区域坐标增删改后由父页面调用，立即刷新区域下拉
defineExpose({ refreshOptions: loadOptions })

function update<K extends keyof StatFilter>(key: K, value: StatFilter[K]) {
  emit('update:modelValue', { ...props.modelValue, [key]: value })
}
</script>

<template>
  <AppFilterBar>
    <el-select
      :model-value="modelValue.range"
      placeholder="时间范围"
      style="width: 150px"
      @update:model-value="(value: StatFilter['range']) => update('range', value)"
    >
      <el-option v-for="item in RANGE_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
    </el-select>
    <el-select
      v-if="showYear"
      :model-value="modelValue.year"
      placeholder="年度"
      style="width: 110px"
      @update:model-value="(value: number) => update('year', value)"
    >
      <el-option v-for="year in yearOptions" :key="year" :label="`${year} 年`" :value="year" />
    </el-select>
    <el-select
      :model-value="modelValue.category"
      placeholder="事件类别"
      clearable
      style="width: 150px"
      @update:model-value="(value: string) => update('category', value || '')"
    >
      <el-option v-for="item in options.categories" :key="item" :label="item" :value="item" />
    </el-select>
    <el-select
      :model-value="modelValue.level"
      placeholder="事件等级"
      clearable
      style="width: 130px"
      @update:model-value="(value: string) => update('level', value || '')"
    >
      <el-option v-for="item in options.levels" :key="item" :label="item" :value="item" />
    </el-select>
    <el-select
      :model-value="modelValue.region"
      placeholder="区域"
      clearable
      style="width: 140px"
      @update:model-value="(value: string) => update('region', value || '')"
    >
      <el-option v-for="item in options.regions" :key="item" :label="item" :value="item" />
    </el-select>
    <slot name="extra" />
    <template #actions>
      <el-button type="primary" :icon="Search" :loading="loading" @click="emit('search')">查询</el-button>
      <el-button @click="emit('reset')">重置</el-button>
    </template>
  </AppFilterBar>
</template>
