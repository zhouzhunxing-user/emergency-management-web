<script setup lang="ts">
import { computed } from 'vue'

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

const successWords = ['正常', '已审核', '在岗', '已完成', '启用', '已发布', '已归档', '已签字', '已通过', '已确认']
const warningWords = ['预警', '待审核', '迟到', '早退', '待办', '待处理', '待签字', '待确认', '待发布', '草稿', '待接收']
const dangerWords = ['缺勤', '异常', '已驳回', '超期', '告警', '逾期', '作废']
const infoWords = ['进行中', '办理中', '同步中', '处理中', '已推送']

const resolvedType = computed<TagType>(() => {
  if (props.type) return props.type
  const text = `${props.status}${props.label}`
  if (successWords.some((word) => text.includes(word))) return 'success'
  if (warningWords.some((word) => text.includes(word))) return 'warning'
  if (dangerWords.some((word) => text.includes(word))) return 'danger'
  if (infoWords.some((word) => text.includes(word))) return 'primary'
  return 'info'
})
</script>

<template>
  <el-tag :type="resolvedType" effect="light">{{ label || status }}</el-tag>
</template>
