<script setup lang="ts">
import { useRouter } from 'vue-router'

const router = useRouter()
</script>

<template>
  <section class="page-panel not-found">
    <el-result icon="warning" title="页面不存在" sub-title="请检查地址，或返回信息记录页面。">
      <template #extra>
        <el-button type="primary" @click="router.push('/duty/records')">返回信息记录</el-button>
      </template>
    </el-result>
  </section>
</template>

<style scoped>
.not-found {
  display: grid;
  min-height: calc(100vh - 108px);
  place-items: center;
}
</style>
