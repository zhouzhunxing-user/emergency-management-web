<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Management } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import type { FormInstance, FormRules } from 'element-plus'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const formRef = ref<FormInstance>()
const loading = ref(false)
const isDev = import.meta.env.DEV
const form = reactive({ username: '', password: '' })
const rules: FormRules<typeof form> = {
  username: [{ required: true, message: '请输入账号', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
}
const redirect = computed(() => (route.query.redirect as string) || '/dashboard')

async function handleLogin() {
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) {
    return
  }
  loading.value = true
  try {
    await authStore.loginByPassword(form.username.trim(), form.password)
    ElMessage.success('登录成功')
    await router.replace(redirect.value)
  } catch {
    return
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <main class="login-page">
    <section class="login-panel">
      <div class="login-brand">
        <div class="brand-mark">
          <el-icon :size="30"><Management /></el-icon>
        </div>
        <div>
          <h1>应急管理平台</h1>
          <p>应急值守 · 资源保障 · 预案协同 · 评估复盘</p>
        </div>
      </div>

      <el-alert
        v-if="route.query.expired"
        class="expired-tip"
        type="warning"
        :closable="false"
        show-icon
        title="登录已过期，请重新登录。"
      />

      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        size="large"
        @submit.prevent="handleLogin"
      >
        <el-form-item prop="username">
          <el-input v-model="form.username" placeholder="请输入账号" autocomplete="username" />
        </el-form-item>
        <el-form-item prop="password">
          <el-input
            v-model="form.password"
            type="password"
            show-password
            placeholder="请输入密码"
            autocomplete="current-password"
            @keyup.enter="handleLogin"
          />
        </el-form-item>
        <el-button type="primary" class="login-button" :loading="loading" @click="handleLogin">
          登录
        </el-button>
      </el-form>

      <div v-if="isDev" class="demo-accounts">
        <span>演示账号</span>
        <code>admin / 123456</code>
        <code>prov_admin / 123456</code>
        <code>prov_leader / 123456</code>
        <code>prov_operator / 123456</code>
      </div>
    </section>
  </main>
</template>

<style scoped>
.login-page {
  display: grid;
  min-height: 100vh;
  padding: 24px;
  place-items: center;
  background:
    radial-gradient(circle at 15% 20%, rgb(20 135 254 / 16%), transparent 34%),
    linear-gradient(135deg, #eef3ff 0%, #f7faff 50%, #e8f0fe 100%);
}

.login-panel {
  width: min(440px, 100%);
  padding: 36px;
  border: 1px solid rgb(255 255 255 / 80%);
  border-radius: var(--r-card);
  background: rgb(255 255 255 / 94%);
  box-shadow: 0 24px 70px rgb(15 23 42 / 12%);
}

.login-brand {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 30px;
}

.brand-mark {
  display: grid;
  width: 52px;
  height: 52px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: var(--r-card);
  background: var(--brand);
  color: #fff;
}

h1 {
  margin: 0 0 6px;
  font-size: 23px;
}

p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 12px;
}

.expired-tip {
  margin-bottom: 18px;
}

.login-button {
  width: 100%;
  margin-top: 6px;
}

.demo-accounts {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-top: 24px;
  padding-top: 18px;
  border-top: 1px dashed var(--border-color);
  color: var(--text-secondary);
  font-size: 12px;
}

code {
  color: #475569;
  font-family: ui-monospace, Consolas, monospace;
}
</style>
