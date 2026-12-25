<script setup lang="ts">
// Element Plus 中文化配置（按需模式下由 el-config-provider 提供语言包）
import zhCn from 'element-plus/es/locale/lang/zh-cn'
</script>

<template>
  <el-config-provider :locale="zhCn">
    <RouterView />
  </el-config-provider>
</template>
