<script setup lang="ts">
import { computed } from 'vue'
import { resolveStatusTone, type StatusTone } from '@/utils/statusTone'

type TagType = 'primary' | 'success' | 'info' | 'warning' | 'danger'

const props = withDefaults(
  defineProps<{
    status: string
    label?: string
    type?: TagType
  }>(),
  {
    label: '',
    type: undefined,
  },
)

const resolvedType = computed<TagType>(() => {
  if (props.type) return props.type
  return resolveStatusTone(props.status, props.label) as StatusTone
})
</script>

<template>
  <el-tag :type="resolvedType" effect="light">{{ label || status }}</el-tag>
</template>
