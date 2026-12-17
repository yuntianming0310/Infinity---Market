# Infinity 前台接入 v2

更新于 2026-12-18。顾客前台已接入同源 v2，结算以服务端目录为准。本机支付演示只使用隔离数据，运行方式见 [README](../README.md)。下方各轮记录保留当时的验证范围。

## 支付尝试与核实

订单列表和详情支持可选的 `paymentAttemptState`。仅在开放结算、订单未付且开放、无需核查、未到截止前 30 秒时允许付款。缺字段的旧服务沿用原流程。`none` 可发起，`ready` 由买家点击继续原支付，沿用锁定渠道。`starting` 和 `unconfirmed` 只查单，展开时分别按约 2 秒、最长 30 秒和 5/10/15/30 秒间隔核实，之后可手动刷新。关闭、切换账户、离页和限流时停止。旧版 API 无法在整页刷新后判别未核实尝试，该行为依赖后端同步上线。

## 第一轮 · 已完成（2026-12-16 验收通过）

1. **同源代理与环境配置。** [vite.config.ts](../vite.config.ts) 已将 `/api/v2` 原路径代理至 `VITE_API_TARGET`（默认 `http://127.0.0.1:3000`），`changeOrigin: false` 保留真实浏览器 `Origin`。[.env.development](../.env.development)、[.env.production](../.env.production) 与 [playwright.config.ts](../playwright.config.ts) 均指向 `/api/v2`。`npm run showcase` 全程不发 API 请求。
2. **会话与 CSRF。** [api/index.ts](../src/api/index.ts)、[authentication.ts](../src/api/authentication.ts)、[AuthProvider](../src/providers/AuthProvider/index.tsx) 与 [Account](../src/components/Account.tsx) 已切换至 v2：`User.id`、注册密码 12–128 位且本地比对确认密码（不传 `passwordConfirm`）、内存维护 `csrfToken`、无 body POST 不发 `Content-Type: application/json`、仅对 `403 CSRF_INVALID` 刷新 `/session` 且确认同账户同代次后重试幂等请求一次（`POST /quotes` 不自动重放）、403 不清会话、错误码双语映射；通过 `BroadcastChannel` + `storage` 事件实现跨标签页登录/退出同步。
3. **目录与动效保留。** [products.ts](../src/api/products.ts)、[catalogStore.ts](../src/stores/catalogStore.ts)、[catalog.ts](../src/storefront/catalog.ts) 与 [products.ts](../src/storefront/products.ts) 已接入 `GET /api/v2/catalog`。拆开金属卡外观（`isMetalCard`）、数据来源（`source: 'v2' | 'preview'`）与币种（`BigInt` 整数分格式化 CNY），按稳定 ID 保持 GPT 在前、Credits 在后，兼容旧直链（`/product?id=preview-credits&pack=220` 与单档 ID），完整保留 [Credits.tsx](../src/pages/ProductView/Credits.tsx) 选档点亮与滚轮缓动，目录失败显示重试且不拿预览价下单。
4. **版本化账户袋与服务端报价。** [carts.ts](../src/api/carts.ts)、[quotes.ts](../src/api/quotes.ts)、[cartStore.ts](../src/stores/cartStore.ts)、[bag.ts](../src/storefront/bag.ts) 与 [Cart](../src/pages/Cart/index.tsx) 已接入 `GET/PUT/DELETE /api/v2/bag` 与 `POST /api/v2/quotes`。账户袋按 SKU 保存 `version`，遇到 `409 BAG_CHANGED` 自动重读并作废旧报价（不自动重放）。预览袋与账户袋严格隔离、分开小计，绝不把 `preview-*` 提交给 v2。

## 第二轮 · 已完成（2026-12-16 验收通过）

1. **幂等下单。** [Cart](../src/pages/Cart/index.tsx) 与 [OrderSection](../src/pages/Cart/components/OrderSection.tsx) 仅在 `checkoutEnabled === true` 且存在未过期有效报价时启用「确认下单」；同一报价的超时/网络重试复用同一个 UUID `Idempotency-Key`；创建成功后重读账户袋并跳转 `/order?orderId=<id>`；`checkoutEnabled === false` 或 `503 CHECKOUT_DISABLED` 时保持禁用并刷新目录状态。
2. **发起支付与回跳查单。** [orders.ts](../src/api/orders.ts)、[Order](../src/pages/Order/index.tsx) 与 [OrderItemRow](../src/pages/Order/components/OrderItemRow.tsx) 接入 `GET /orders/:id` 与 `POST /orders/:id/payments`（支付跳转仅允许 `https:` 或同源本地 `http:`，并在预留截止前 30 秒禁用发起支付）。从 `/order?orderId=<id>&returned=1` 回跳后只通过 `GET /orders/:id` 核实服务端状态，不以回跳参数认定已付款；已付待发时支持手动刷新进度；存在 `needsReview: true` 时保留原交付并显著告警，禁止引导再次支付。
3. **主动取码与明文安全。** 仅在 `fulfillmentStatus === 'issued'` 且用户主动点击「查看兑换码」后调用 `POST /orders/:id/codes`，按 SKU 与序号展示原码并提供单码复制（不回显明文到 toast）。折叠订单、点击隐藏、离页/`pagehide`、本页退出、切号以及**其他标签页退出**均立即清除内存与 DOM 中的明文并丢弃迟到响应，明文码不进入 URL、存储、日志或截图。

## 第三轮 · 已完成（2026-12-17）

1. **支付方式选择与锁定。** [products.ts](../src/api/products.ts)、[catalogStore.ts](../src/stores/catalogStore.ts) 与 [OrderItemRow](../src/pages/Order/components/OrderItemRow.tsx) 接入 `GET /catalog` 的 `paymentChannels` 与订单 `paymentChannel`。当渠道列表非空时由买家选择 `alipay` / `wxpay`，服务端锁定活动尝试后界面自动保持原通道并禁用切换，兼容 `dev:sim` / `dev:ops` 的无请求体发起支付。
2. **本地 SVG 二维码与跳转白名单收紧。** [qrcode.ts](../src/pages/Order/utils/qrcode.ts) 纯本地生成 ISO/IEC 18004 SVG 二维码（覆盖 Version 1–8，经独立解码核验，零第三方图片外链）；[orders.ts](../src/api/orders.ts) 取消任意 `https:` 放行，仅允许后端返回的同源精确路径 `/api/v2/sim/pay/<attemptId>`、`/api/v2/epay/pay/<attemptId>` 或支付宝通道限定的 HTTPS 来源（以 [校验函数](../src/api/orders.ts) 为准），排除 userinfo/query/hash，按 UTF-8 字节数校验 QR 上限；二维码面板带退避与焦点恢复轮询并在折叠、`pagehide`、卸载、切换账号或终态时立即清理并丢弃迟到支付结果。
3. **管理后台 `Infinity-Panel` v2。** 按前台单色设计体系重构，独立 `http://localhost:5185` 来源与 HttpOnly Cookie + CSRF + RBAC（`operator` / `auditor`），提供概览、订单与详情、库存余量、异常实收与审计日志只读核查。

## 验证记录（2026-12-17 · 双独立盲审修复后终验）

| 验证层次 | 实测结果 |
| --- | --- |
| 静态检查与构建 | `Backend`（`check` / `build`）、`Frontend`（`lint` 0 错误 / `build`）、`Infinity-Panel`（`lint` 0 错误 0 警告 / `build`）全部通过 |
| 后端隔离 PostgreSQL + 真实 HTTP | `npm test` **30/30 通过** + `npm run demo` 通过（含 0007 迁移、100 坏单不饿死第 101 单、旧异常实收不遮蔽新尝试、批次失败不静默积压告警、连接池断连恢复、空库与首导密钥一致性绑定） |
| Playwright 模拟 v2 API（[store.spec.ts](../tests/store.spec.ts)） | Chrome **19/19 通过**（新增停用/无效 `pack` 阻断加购、慢列表不倒退已发码单态、`503 CHECKOUT_DISABLED` 本地即刻停售及通道/本地 SVG 二维码/拒绝外部非白名单跳转回归） |
| 独立 CoreImage QR 解码 | macOS CoreImage `CIDetector` 对 [qrcode.ts](../src/pages/Order/utils/qrcode.ts) 版本 1–8（含 192 字节上限）**9/9 解码通过** |
| 第三轮真实浏览器直连 `dev:ops` 与 `dev:epay` | Chrome 零拦截终验通过：Panel（`localhost:5185` -> `dev:ops` 3100，21 次 `/api/v2/admin` 请求，0 页错误）与顾客前台（`127.0.0.1:5183` -> `dev:epay` 3111，0 页错误，Alipay 本地 SVG 二维码 + 停售后收款发 3 码、WeChat 跳转回店 + 漏通知恢复发 3 码，6 张合成码全不重复） |
| `npm run showcase` | 通过，全程 `0` 次 `/api/` 请求，本地预览袋独立可用 |
| 仍未验收（上线前单独审批） | 真实支付渠道书面核实（硬到期、退款权限开关、品类准入、账单对账）、生产凭据注入与外部监控/异地恢复演练 |
