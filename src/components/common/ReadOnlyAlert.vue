<template>
  <el-alert
    class="readonly-alert"
    type="warning"
    :closable="false"
    show-icon
    title="当前为含下级监管视图，页面只读，请切换为本级后再操作"
  />
</template>

<style scoped>
/* 32px 单行轻警示条：外边距统一交给父容器 gap 控制 */
.readonly-alert {
  flex: 0 0 auto;
  height: 32px;
  padding: 0;
  border-radius: var(--r-sm);
}

.readonly-alert :deep(.el-alert__content) {
  display: flex;
  align-items: center;
  padding: 0;
}

.readonly-alert :deep(.el-alert__icon) {
  margin-right: 6px;
  font-size: 14px;
}

.readonly-alert :deep(.el-alert__title) {
  font-size: 12.5px;
  line-height: 32px;
}
</style>
