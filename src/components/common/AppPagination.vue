<script setup lang="ts">
withDefaults(
  defineProps<{
    page: number
    pageSize: number
    total: number
    pageSizes?: number[]
    layout?: string
    background?: boolean
    small?: boolean
  }>(),
  {
    pageSizes: () => [10, 20, 50, 100],
    layout: 'total, sizes, prev, pager, next',
    background: true,
    small: false,
  },
)

const emit = defineEmits<{
  'update:page': [value: number]
  'update:pageSize': [value: number]
  change: []
}>()

function handlePage(value: number) {
  emit('update:page', value)
  emit('change')
}

function handleSize(value: number) {
  emit('update:pageSize', value)
  emit('update:page', 1)
  emit('change')
}
</script>

<template>
  <div class="app-pagination">
    <div class="app-pagination__left">
      <slot />
    </div>
    <el-pagination
      :current-page="page"
      :page-size="pageSize"
      :page-sizes="pageSizes"
      :total="total"
      :layout="layout"
      :background="background"
      :size="small ? 'small' : 'default'"
      @update:current-page="handlePage"
      @update:page-size="handleSize"
    />
  </div>
</template>

<style scoped>
.app-pagination {
  display: flex;
  flex: 1;
  width: 100%;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.app-pagination__left {
  color: var(--text-muted);
  font-size: 12px;
  line-height: 18px;
}

.app-pagination :deep(.el-pagination) {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
}
</style>
