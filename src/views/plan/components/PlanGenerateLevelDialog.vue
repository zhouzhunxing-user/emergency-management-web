<script setup lang="ts">
const visible = defineModel<boolean>({ required: true })
const level = defineModel<string>('level', { required: true })
const impact = defineModel<string>('impact', { required: true })
defineProps<{
  levels: string[]
  impacts: string[]
  submitting: boolean
}>()
const emit = defineEmits<{
  confirm: []
}>()
</script>

<template>
  <!-- 调整/升级事件级别 -->
  <el-dialog v-model="visible" title="调整事件级别与影响程度" width="440px">
    <el-form label-position="top">
      <el-form-item label="事件级别">
        <el-select v-model="level" clearable style="width: 100%">
          <el-option v-for="item in levels" :key="item" :label="item" :value="item" />
        </el-select>
      </el-form-item>
      <el-form-item label="影响程度">
        <el-select v-model="impact" clearable style="width: 100%">
          <el-option v-for="item in impacts" :key="item" :label="item" :value="item" />
        </el-select>
      </el-form-item>
    </el-form>
    <p class="muted">处置过程中事态升级或降级可随时调整，系统将自动写入事件时间线留痕。</p>
    <template #footer>
      <el-button @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="emit('confirm')">确认调整</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.muted {
  color: var(--ink-4);
  font-size: 12px;
}
</style>
