<script setup lang="ts">
import AppPageHeader from '@/components/common/AppPageHeader.vue'

withDefaults(
  defineProps<{
    /** 无菜单命中时的兜底标题 */
    title?: string
    description?: string
    /** 强制使用传入 title，不跟随动态菜单名 */
    forceTitle?: boolean
  }>(),
  {
    title: '',
    description: '',
    forceTitle: false,
  },
)
</script>

<template>
  <!-- 系统页页头与业务页完全同源：直接复用 AppPageHeader，避免两套相似组件漂移 -->
  <AppPageHeader :title="title" :description="description" :force-title="forceTitle">
    <template #actions>
      <slot />
    </template>
  </AppPageHeader>
</template>
