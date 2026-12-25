<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Lock, Management, User } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import { useRouteTabs } from '@/composables/useRouteTabs'
import type { FormInstance, FormRules } from 'element-plus'

const router = useRouter()
const route = useRoute()
const authStore = useAuthStore()
const { resetTabs } = useRouteTabs()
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
    // 换号登录时清空上一个账号遗留的页签，避免新用户看到旧账号的访问记录
    resetTabs()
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
    <section class="login-shell">
      <aside class="login-aside">
        <div class="aside-brand">
          <span class="brand-mark">
            <el-icon :size="22" aria-hidden="true"><Management /></el-icon>
          </span>
          <div>
            <h1>应急管理平台</h1>
            <p>应急值守 · 资源保障 · 预案协同 · 评估复盘</p>
          </div>
        </div>

        <div class="aside-copy">
          <h2>值守调度一体化工作台</h2>
          <p>从值班记录、通信受理到资源调度与复盘评估，让每一次处置都有迹可循。</p>
        </div>

        <ul class="aside-points">
          <li>
            <i>01</i>
            <div>
              <b>一图统览</b>
              <span>事件、风险与资源在离线地图上一屏掌握</span>
            </div>
          </li>
          <li>
            <i>02</i>
            <div>
              <b>闭环处置</b>
              <span>登记、转办、审批、归档全程留痕</span>
            </div>
          </li>
          <li>
            <i>03</i>
            <div>
              <b>复盘评估</b>
              <span>用数据沉淀预案与处置经验</span>
            </div>
          </li>
        </ul>

        <div class="aside-foot">河北省交通运输厅 · 应急值守与业务协同平台</div>
      </aside>

      <section class="login-panel">
        <div class="panel-head">
          <h2>欢迎登录</h2>
          <p>请使用分配的账号进入工作台</p>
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
          class="login-form"
          @submit.prevent="handleLogin"
        >
          <el-form-item prop="username">
            <el-input
              v-model="form.username"
              placeholder="请输入账号"
              autocomplete="username"
              :prefix-icon="User"
            />
          </el-form-item>
          <el-form-item prop="password">
            <el-input
              v-model="form.password"
              type="password"
              show-password
              placeholder="请输入密码"
              autocomplete="current-password"
              :prefix-icon="Lock"
              @keyup.enter="handleLogin"
            />
          </el-form-item>
          <el-button type="primary" class="login-button" :loading="loading" @click="handleLogin">
            登录
          </el-button>
        </el-form>

        <div v-if="isDev" class="demo-accounts">
          <span class="demo-title">快捷登录</span>
          <div class="demo-grid">
            <code>admin / 123456</code>
            <code>prov_admin / 123456</code>
            <code>prov_leader / 123456</code>
            <code>prov_operator / 123456</code>
          </div>
        </div>

        <p class="login-copyright">建议使用 Chrome / Edge 浏览器 · 分辨率 1366 及以上</p>
      </section>
    </section>
  </main>
</template>

<style scoped>
.login-page {
  display: grid;
  min-height: 100vh;
  padding: 28px;
  place-items: center;
  background:
    radial-gradient(52% 46% at 12% 8%, rgb(var(--primary-rgb) / 16%), transparent 70%),
    radial-gradient(46% 42% at 92% 96%, rgb(var(--primary-rgb) / 12%), transparent 70%),
    linear-gradient(135deg, #eef4ff 0%, #f7faff 52%, #eaf2fe 100%);
}

.login-shell {
  display: grid;
  width: min(960px, 100%);
  min-height: 560px;
  grid-template-columns: 1.06fr 0.94fr;
  overflow: hidden;
  border: 1px solid rgb(255 255 255 / 80%);
  border-radius: 18px;
  background: #fff;
  box-shadow: 0 34px 90px -34px rgb(11 61 128 / 38%);
}

.login-aside {
  position: relative;
  display: flex;
  flex-direction: column;
  padding: 38px 38px 30px;
  overflow: hidden;
  background: linear-gradient(150deg, var(--brand-deep) 0%, var(--primary) 48%, var(--brand-active) 100%);
  color: #fff;
}

.login-aside::before {
  position: absolute;
  top: -140px;
  right: -120px;
  width: 380px;
  height: 380px;
  border: 1px solid rgb(255 255 255 / 16%);
  border-radius: 50%;
  box-shadow:
    0 0 0 44px rgb(255 255 255 / 4%),
    0 0 0 92px rgb(255 255 255 / 3%);
  content: '';
  pointer-events: none;
}

.login-aside::after {
  position: absolute;
  bottom: -110px;
  left: -80px;
  width: 280px;
  height: 280px;
  border-radius: 50%;
  background: radial-gradient(circle, rgb(255 255 255 / 12%) 0%, transparent 68%);
  content: '';
  pointer-events: none;
}

.aside-brand {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 12px;
}

.brand-mark {
  display: grid;
  width: 44px;
  height: 44px;
  flex: none;
  place-items: center;
  border-radius: 12px;
  background: linear-gradient(150deg, #fff 0%, #e8f2ff 100%);
  box-shadow: 0 8px 20px rgb(3 44 95 / 26%);
  color: var(--brand-deep);
}

.aside-brand h1 {
  margin: 0 0 4px;
  font-size: 19px;
  font-weight: 600;
  letter-spacing: 0.6px;
  line-height: 1.2;
}

.aside-brand p {
  margin: 0;
  color: rgb(255 255 255 / 72%);
  font-size: 11.5px;
  letter-spacing: 0.4px;
}

.aside-copy {
  position: relative;
  z-index: 1;
  margin-top: 46px;
}

.aside-copy h2 {
  margin: 0 0 10px;
  font-size: 25px;
  font-weight: 600;
  letter-spacing: 0.5px;
  line-height: 1.35;
}

.aside-copy p {
  max-width: 340px;
  margin: 0;
  color: rgb(255 255 255 / 76%);
  font-size: 13px;
  line-height: 1.75;
}

.aside-points {
  position: relative;
  z-index: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 30px 0 0;
  padding: 0;
  list-style: none;
}

.aside-points li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 12px;
  border: 1px solid rgb(255 255 255 / 14%);
  border-radius: 10px;
  background: rgb(255 255 255 / 9%);
  backdrop-filter: blur(4px);
}

.aside-points i {
  display: grid;
  width: 28px;
  height: 28px;
  flex: none;
  place-items: center;
  border-radius: 8px;
  background: rgb(255 255 255 / 16%);
  font-family: var(--num-font);
  font-size: 11px;
  font-style: normal;
  font-weight: 700;
  letter-spacing: 0.5px;
}

.aside-points b {
  display: block;
  margin-bottom: 2px;
  font-size: 13px;
  font-weight: 600;
}

.aside-points span {
  color: rgb(255 255 255 / 70%);
  font-size: 11.5px;
}

.aside-foot {
  position: relative;
  z-index: 1;
  margin-top: auto;
  padding-top: 22px;
  color: rgb(255 255 255 / 52%);
  font-size: 11px;
  letter-spacing: 0.3px;
}

.login-panel {
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 40px 42px 30px;
  background: #fff;
}

.panel-head {
  margin-bottom: 24px;
}

.panel-head h2 {
  margin: 0 0 6px;
  color: var(--ink);
  font-size: 22px;
  font-weight: 600;
  letter-spacing: 0.3px;
}

.panel-head p {
  margin: 0;
  color: var(--ink-4);
  font-size: 12.5px;
}

.expired-tip {
  margin-bottom: 16px;
}

.login-form :deep(.el-form-item) {
  margin-bottom: 18px;
}

.login-form :deep(.el-input__wrapper) {
  min-height: 44px;
  padding: 0 12px;
  border-radius: 8px;
  background: var(--thead);
  box-shadow: 0 0 0 1px #e3e9f2 inset;
}

.login-form :deep(.el-input__wrapper:hover) {
  box-shadow: 0 0 0 1px #b7c6d9 inset;
}

.login-form :deep(.el-input__wrapper.is-focus) {
  background: #fff;
  box-shadow:
    0 0 0 1px var(--primary) inset,
    0 0 0 4px rgb(var(--primary-rgb) / 12%) !important;
}

.login-form :deep(.el-input__inner) {
  font-size: 14px;
}

.login-button {
  width: 100%;
  height: 44px;
  margin-top: 4px;
  border-radius: 8px;
  font-size: 14.5px;
  letter-spacing: 2px;
}

.demo-accounts {
  margin-top: 24px;
  padding: 12px 14px;
  border: 1px solid var(--line-2);
  border-radius: 10px;
  background: var(--surface-subtle);
}

.demo-title {
  display: block;
  margin-bottom: 8px;
  color: var(--ink-3);
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.4px;
}

.demo-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px 10px;
}

.demo-grid code {
  color: #475569;
  font-family: ui-monospace, Consolas, monospace;
  font-size: 11.5px;
}

.login-copyright {
  margin: 18px 0 0;
  color: var(--ink-5);
  font-size: 11px;
  text-align: center;
}

@media (max-width: 860px) {
  .login-shell {
    width: min(440px, 100%);
    min-height: 0;
    grid-template-columns: 1fr;
  }

  .login-aside {
    display: none;
  }

  .login-panel {
    padding: 32px 26px 24px;
  }
}
</style>
