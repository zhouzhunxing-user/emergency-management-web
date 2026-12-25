import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import Components from 'unplugin-vue-components/vite'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => {
  // 读取 .env.[mode]：测试环境在 .env.test 指定 VITE_PROXY_TARGET，dev 环境缺省走本机 8080
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [
      vue(),
      // Element Plus 组件按需自动引入（含样式），不生成 .d.ts 到仓库
      Components({
        resolvers: [ElementPlusResolver()],
        dts: false,
      }),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: env.VITE_PROXY_TARGET || 'http://127.0.0.1:8080',
          changeOrigin: true,
          rewrite: (path: string) => path.replace(/^\/api/, ''),
        },
      },
    },
    build: {
      rolldownOptions: {
        output: {
          // 手动拆包：vue 全家桶 / echarts / axios 独立成 chunk；
          // Element Plus 不强制聚合成单 chunk，交给 Rollup 按路由按需自然分包，避免整库 700KB+ 进入首屏预加载
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return
            if (id.includes('/echarts/') || id.includes('/zrender/')) return 'echarts'
            if (
              id.includes('/vue/')
              || id.includes('/@vue/')
              || id.includes('/vue-router/')
              || id.includes('/pinia/')
            ) {
              return 'vue-vendor'
            }
            if (id.includes('/axios/')) return 'axios'
          },
        },
      },
    },
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.ts'],
      testTimeout: 15000,
      hookTimeout: 15000,
      // 限制并行 worker，避免组件测试在大量 worker 启动时因资源争用超时
      maxWorkers: 4,
      minWorkers: 2,
      // 按需引入后 SFC 会注入 element-plus 的 style/css 导入，需由 Vite 转换（否则 Node 原生加载 .css 报错）
      server: {
        deps: {
          inline: ['element-plus'],
        },
      },
    },
  }
})
