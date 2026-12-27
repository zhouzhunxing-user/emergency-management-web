import vue from '@vitejs/plugin-vue'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import Components from 'unplugin-vue-components/vite'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

/** 收集 Element Plus 全部按需样式入口，供开发期一次性预构建，避免切菜单时运行期 re-optimize 触发 504/白屏 */
function collectElementPlusStyleEntries(): string[] {
  const dir = fileURLToPath(new URL('./node_modules/element-plus/es/components', import.meta.url))
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((name) => fs.existsSync(path.join(dir, name, 'style', 'css.mjs')))
    .map((name) => `element-plus/es/components/${name}/style/css`)
}

export default defineConfig(({ command, mode }) => {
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
    // 仅作用于 pnpm dev 预热，不影响 pnpm build 生产按需分包体积
    optimizeDeps:
      command === 'serve' && !process.env.VITEST
        ? {
            include: [
              'element-plus',
              'element-plus/es',
              'element-plus/es/locale/lang/zh-cn',
              '@element-plus/icons-vue',
              'axios',
              'echarts/core',
              'echarts/charts',
              'echarts/components',
              'echarts/renderers',
              ...collectElementPlusStyleEntries(),
            ],
          }
        : undefined,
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
