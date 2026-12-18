# Infinity 商店

面向顾客的 React 商店，支持中英文、跟随系统的明暗主题和金属礼品卡展示。前端可独立预览。联调和线上结算以 v2 目录返回的开关为准。

[Agent 入口](AGENTS.md) · [设计、技术选型与验收](docs/storefront.md) · [Blender 模型与渲染](art/README.md)

## 本地运行

在本仓库根目录执行。首次安装用 `npm ci`，已有匹配的依赖可跳过。以 Vite 打印的地址为准。

| 目标 | 命令 | 可验证的内容 |
| --- | --- | --- |
| 设计与交互预览 | `npm run showcase` | 本地商品、分档选择、购物袋和未登录界面，无需 API |
| 开发与 v2 联调 | `npm run dev` | Vite 将 `/api/v2` 代理至 `VITE_API_TARGET`（默认 `http://127.0.0.1:3000`），可直连隔离 v2 后端。联调时可用 `npx vite --host 127.0.0.1 --port 5183 --strictPort` 对齐 `INFINITY_ORIGIN`，见 [v2 对接交接](docs/v2-handoff.md) |
| 本地支付演示 | `npm run demo:payment` | 访问 `http://127.0.0.1:5197/cart`，使用合成数据验收下单、扫码界面、核实结果和发码，无需后端或真实付款 |
| 静态检查和构建 | `npm run lint`、`npm run build` | ESLint、TypeScript 和 Vite 构建 |
| 浏览器回归 | `npm test` | 用 Playwright 启动本机 Chrome 和独立的 Vite 测试服务，模拟 `/api/v2` 接口，覆盖目录、认证与 CSRF、版本化购物袋、报价冲突、v2 订单和交互动效 |
| 首屏性能对比 | `npm run perf` | 用本机 Chrome 和模拟目录测量生产包的首页及额度包详情，见 [性能与复测](docs/performance.md) |
| 检查构建产物 | `npm run preview` | 运行上一步生成的 `dist/`，默认使用生产构建配置 |

从 `/` 进入首页，`/market` 浏览商品，`/product?id=preview-credits&pack=220` 直接检查指定面额。独立的 [定价试算页](previews/pricing.html) 可在开发服务器的 `/previews/pricing.html` 打开。试算汇率和面额只影响该页，商店数据见 [catalog.ts](src/storefront/catalog.ts)。

测试使用 `127.0.0.1:4179`，端口需空闲。用例在 [tests/store.spec.ts](tests/store.spec.ts)，拦截 `/api/v2` 请求，不会向真实账户或订单写入数据。
