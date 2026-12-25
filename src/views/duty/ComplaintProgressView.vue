<script setup lang="ts">
import { ref } from 'vue'
import { complaintStatuses, lookupComplaint, type ComplaintProgress } from '@/api/dutyComplaint'
import AppStatusTag from '@/components/common/AppStatusTag.vue'

const code = ref('')
const loading = ref(false)
const error = ref('')
const result = ref<ComplaintProgress>()
async function search() {
  if (loading.value) return
  error.value = ''
  result.value = undefined
  if (!/^[A-Za-z0-9_-]{32}$/.test(code.value.trim())) {
    error.value = '请输入受理人员提供的完整查询码。'
    return
  }
  loading.value = true
  try {
    result.value = await lookupComplaint(code.value.trim())
  } catch {
    error.value = '未能查询。请核对查询码；若已重新签发，请使用新码。'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <main class="progress-page">
    <section class="progress-card" aria-labelledby="progress-title">
      <div class="eyebrow">应急值守 · 客服受理</div>
      <h1 id="progress-title">投诉进度查询</h1>
      <p>输入受理人员提供的查询码，无需登录。不知道查询码时，请联系受理人员。</p>
      <el-form label-position="top" @submit.prevent="search">
        <el-form-item label="投诉查询码">
          <el-input
            v-model="code"
            placeholder="输入 32 位查询码"
            maxlength="40"
            autocomplete="off"
            spellcheck="false"
          />
        </el-form-item>
        <el-button type="primary" native-type="submit" :loading="loading">查询进度</el-button>
      </el-form>
      <p v-if="error" role="alert" class="error">{{ error }}</p>
      <section v-if="result" class="result" aria-live="polite">
        <div class="result-head">
          <strong>{{ result.complaintNo }}</strong
          ><AppStatusTag :status="complaintStatuses[result.status]" type="primary" />
        </div>
        <p>{{ result.publicFeedback || '暂无已确认的对外反馈。' }}</p>
      </section>
    </section>
  </main>
</template>

<style scoped>
.progress-page {
  min-height: 100vh;
  display: grid;
  place-items: start center;
  padding: clamp(24px, 10vh, 96px) 16px;
  background: var(--neutral-bg);
  color: var(--ink);
}
.progress-card {
  width: min(100%, 510px);
  padding: clamp(18px, 6vw, 32px);
  border: 1px solid var(--line);
  border-radius: var(--r-card);
  background: #fff;
  box-shadow: 0 12px 32px rgb(15 23 42 / 6%);
}
.eyebrow {
  color: var(--ink-3);
  font-size: 14px;
}
h1 {
  font-size: 27px;
  margin: 8px 0;
}
p {
  line-height: 1.65;
  color: var(--ink-3);
}
.error {
  color: var(--danger);
}
.result {
  margin-top: 20px;
  padding: 14px;
  background: var(--thead);
  border: 1px solid var(--line);
  border-radius: var(--r-card);
}
.result-head {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
}
.result p {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  margin-bottom: 0;
}
</style>
