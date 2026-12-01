# emergency-management-web

应急管理平台前端，基于 Vue 3、TypeScript、Vite 和 Element Plus。

## 本地运行

```bash
pnpm install
pnpm dev
```

前端默认运行在 `http://localhost:5173`，开发环境通过 `/api` 代理到 `http://127.0.0.1:8080`。接口地址可在 `.env.development` 和 `.env.production` 中通过 `VITE_API_BASE_URL` 配置。

## 常用命令

```bash
pnpm lint          # ESLint 检查
pnpm typecheck     # TypeScript 检查
pnpm test          # Vitest 单元测试
pnpm build         # 类型检查并生成生产构建
pnpm preview       # 预览生产构建
```

当前已实现登录鉴权、动态菜单、单位范围、只读监管视图、值守工作台和信息记录查询、分页、新增、编辑、详情、删除，其余业务模块为占位页。

## 登录与演示账号

先启动后端 `emergency-management`，再启动前端。开发环境登录页会显示演示账号：

| 账号             | 密码   | 用例             |
| ---------------- | ------ | ---------------- |
| `admin`          | `123456` | 系统管理员       |
| `prov_admin`     | `123456` | 省厅管理员       |
| `prov_leader`    | `123456` | 省厅值班长       |
| `prov_operator`  | `123456` | 省厅值班员       |

其余单位账号规则相同：`jt_`（交投）、`gs_`（高速）、`js_`（京石）、`sa_`（石安）前缀，配合 `_admin`、`_leader`、`_operator` 后缀，密码统一为 `123456`。每单位另有 `*_o02` 至 `*_o12` 的独立值班员账号；四个班组（监控一组至监控四组）组长分别为 `*_leader`、`*_leader02`、`*_leader03`、`*_leader04`，可直接演示两班倒、三班三倒、四班三倒等排班模板。

生产环境不要保留演示账号和默认密码。菜单与按钮权限来自后端 `sys_menu`，前端不硬编码角色菜单。
