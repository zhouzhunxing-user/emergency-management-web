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
.readonly-alert {
  margin-bottom: 12px;
}
</style>
