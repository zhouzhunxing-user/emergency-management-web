import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
// Element Plus 改为按需引入：模板组件由 unplugin-vue-components 自动引入，编程式 API 的样式在此显式引入
import 'element-plus/es/components/base/style/css'
import 'element-plus/es/components/message/style/css'
import 'element-plus/es/components/message-box/style/css'
import 'element-plus/es/components/notification/style/css'
import 'element-plus/es/components/loading/style/css'
import './styles/theme.css'
import './style.css'
import { vPermission } from '@/directives/permission'
import { installGlobalErrorHandlers } from '@/utils/runtimeError'
import router from './router'

const app = createApp(App)
app.use(createPinia()).use(router)
app.directive('permission', vPermission)
installGlobalErrorHandlers(app, router)
// 等待首屏路由（含用户信息拉取与动态菜单注册）就绪后再挂载，避免刷新过渡期出现纯白屏闪烁
void router.isReady().finally(() => {
  app.mount('#app')
})
