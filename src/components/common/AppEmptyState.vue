<script setup lang="ts">
/**
 * 全站统一空态：插画 + 场景化文案 + 可选操作。
 * - 表格 / 卡片内嵌用 compact，压缩上下留白并缩小插画
 * - 文案写清业务对象（如「暂无审批记录」），避免笼统的「暂无数据」
 * - 筛选项导致无结果时，通过默认插槽提供「重置筛选」等出口
 */
withDefaults(
  defineProps<{
    description?: string
    compact?: boolean
  }>(),
  {
    description: '暂无数据',
    compact: false,
  },
)
</script>

<template>
  <div class="app-empty-state" :class="{ 'is-compact': compact }">
    <el-empty :description="description" :image-size="compact ? 56 : 72">
      <slot />
    </el-empty>
  </div>
</template>

<style scoped>
.app-empty-state {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
}

/* 文案字号/颜色走 element-overrides.css 的全局 .el-empty 规则，这里只控制留白 */
.app-empty-state.is-compact :deep(.el-empty) {
  --el-empty-padding: 4px 0;
}

.app-empty-state :deep(.el-empty__description) {
  margin-top: 6px;
}
</style>
