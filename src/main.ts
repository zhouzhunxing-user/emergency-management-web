import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import './styles/theme.css'
import './style.css'
import { vPermission } from '@/directives/permission'
import router from './router'

const app = createApp(App)
app.use(createPinia()).use(router).use(ElementPlus)
app.directive('permission', vPermission)
app.mount('#app')
