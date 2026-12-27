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
const showCustom = computed(() => props.modelValue.range === 'CUSTOM')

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
  <AppFilterBar actions-end>
    <el-select
      :model-value="modelValue.range"
      placeholder="时间范围"
      @update:model-value="(value: StatFilter['range']) => update('range', value)"
    >
      <el-option v-for="item in RANGE_OPTIONS" :key="item.value" :label="item.label" :value="item.value" />
    </el-select>
    <el-select
      v-if="showYear"
      :model-value="modelValue.year"
      placeholder="年度"
      @update:model-value="(value: number) => update('year', value)"
    >
      <el-option v-for="year in yearOptions" :key="year" :label="`${year} 年`" :value="year" />
    </el-select>
    <el-date-picker
      v-if="showCustom"
      :model-value="modelValue.customRange || undefined"
      type="daterange"
      value-format="YYYY-MM-DD"
      start-placeholder="开始日期"
      end-placeholder="结束日期"
      style="width: 240px"
      @update:model-value="(value: [string, string] | null) => update('customRange', value || null)"
    />
    <el-select
      :model-value="modelValue.category"
      placeholder="事件类别"
      clearable
      @update:model-value="(value: string) => update('category', value || '')"
    >
      <el-option v-for="item in options.categories" :key="item" :label="item" :value="item" />
    </el-select>
    <el-select
      :model-value="modelValue.level"
      placeholder="事件等级"
      clearable
      @update:model-value="(value: string) => update('level', value || '')"
    >
      <el-option v-for="item in options.levels" :key="item" :label="item" :value="item" />
    </el-select>
    <el-select
      :model-value="modelValue.region"
      placeholder="区域"
      clearable
      @update:model-value="(value: string) => update('region', value || '')"
    >
      <el-option v-for="item in options.regions" :key="item" :label="item" :value="item" />
    </el-select>
    <el-select
      v-if="options.roads?.length"
      :model-value="modelValue.road || ''"
      placeholder="路线"
      clearable
      @update:model-value="(value: string) => update('road', value || '')"
    >
      <el-option v-for="item in options.roads" :key="item" :label="item" :value="item" />
    </el-select>
    <slot name="extra" />
    <template #actions>
      <el-button type="primary" :icon="Search" :loading="loading" @click="emit('search')">查询</el-button>
      <el-button @click="emit('reset')">重置</el-button>
    </template>
  </AppFilterBar>
</template>
