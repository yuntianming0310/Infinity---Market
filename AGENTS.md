# Infinity 前台接手入口

先看 [设计与交互指南](docs/storefront.md) 的实机图和对应章节。启动方式见 [README](README.md)，修改卡面时另读 [渲染说明](art/README.md)。

涉及 API、真实商品或结算时，在完整 Infinity 工作区查阅后端仓库的 `../Backend/docs/storefront-contract.md`。现行接口和支付提案分开维护在该文档中。

- 做页面时延续黑白、大留白、商品主导的排版。复用 [全局样式](src/main.css)、[双语与主题](src/storefront/preferences.ts) 和 [站内导航](src/components/TransitionLink.tsx)。
- 做商品时先分清展示入口与加入购物袋的具体规格。当前本地卡仅用于预览，真实商品、账户和订单另走 API。
- 验收时按指南复走改动涉及的路径。说明使用的模式、验证过的设备尺寸和未覆盖的状态。纯文档改动可检查链接和示例。
- 交互约定或选型变化时更新主指南。价格维护在商品数据中，建模命令维护在渲染说明中，避免多份副本漂移。
