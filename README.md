# Infinity 商店

面向顾客的 React 商店，支持中英文、跟随系统的明暗主题和金属礼品卡展示。前端可独立运行，结算目前关闭。

[Agent 入口](AGENTS.md) · [设计、技术选型与验收](docs/storefront.md) · [Blender 模型与渲染](art/README.md)

## 本地运行

在本仓库根目录执行。首次安装用 `npm ci`，已有匹配的依赖可跳过。以 Vite 打印的地址为准。

| 目标 | 命令 | 可验证的内容 |
| --- | --- | --- |
| 设计与交互预览 | `npm run showcase` | 本地商品、分档选择、购物袋和未登录界面，无需 API |
| 联调 | `npm run dev` | 先启动后端，核对 `VITE_BASE_URL`。商店保留本地卡并加载远端商品，登录后可查账户购物袋与订单 |
| 静态检查和构建 | `npm run lint`、`npm run build` | ESLint、TypeScript 和 Vite 构建 |
| 浏览器回归 | `npm test` | 用 Playwright 启动本机 Chrome 和独立的 Vite 测试服务，模拟 API，覆盖加购、登录、搜索、订单和评价 |
| 检查构建产物 | `npm run preview` | 运行上一步生成的 `dist/`，默认使用生产构建配置 |

从 `/` 进入首页，`/market` 浏览商品，`/product?id=preview-credits&pack=220` 直接检查指定面额。独立的 [定价试算页](previews/pricing.html) 可在开发服务器的 `/previews/pricing.html` 打开。试算汇率和面额只影响该页，商店数据见 [catalog.ts](src/storefront/catalog.ts)。

联调时后端需使用 `NODE_ENV=development`，商店使用 `http://localhost:5173`。测试使用 `127.0.0.1:4179`，端口需空闲。用例在 [tests/store.spec.ts](tests/store.spec.ts)，不会向真实账户或订单写入数据。
