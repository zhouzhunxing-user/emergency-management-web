import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

export default defineConfig(({ mode }) => {
  // 读取 .env.[mode]：测试环境在 .env.test 指定 VITE_PROXY_TARGET，dev 环境缺省走本机 8080
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [vue()],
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
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.ts'],
      testTimeout: 15000,
      hookTimeout: 15000,
      // 限制并行 worker，避免组件测试在大量 worker 启动时因资源争用超时
      maxWorkers: 4,
      minWorkers: 2,
    },
  }
})

