# L01 提交源码 UI

检查点：2026-12-02，America/New_York。结果为
**PARTIAL_REAL_SOURCE_UI_OBSERVED**，L01/L02 不关闭。
此前 `L01-NATIVE-BROWSER-20261202.md` 与其 OOM/阻塞回执保持原样；
本轮不是将其历史失败改写为通过。

## 手册要求

必须使用真实应用入口、原生模型/路由、正常配置账号及真实业务响应。
页面可打开、空数组 200、源码测试不等同完整验收；不能注入身份/控制器、
替换响应或绕过失败。只读验证要同时审查服务端副作用，不能只信 `READ`
标签或前端按钮状态。中英文、刷新、深链接与移动端需分开记录覆盖范围。

## 本地实现观察

扩展已提交的 `plm-web/tools/native-locale-browser-20261202.mjs`：

- 固定 `c602a27f60268bfd805346b8279ab117a2c37bb6` 的私有只读导出，
  启动时逐一复核既有 26,907 文件清单；使用原 `index.html`、`src/main.ts`、
  页面及 router，没有演示入口或当前脏模型覆盖。
- 独立 Vite `configFile:false`，仅监听 `127.0.0.1`，严格文件 allowlist，
  每次独占 cache，关闭 `optimizeDeps` 和依赖发现，不加载复制到
  node_modules 的原开发插件，也不设置远端 app proxy。
- 通过 Vite 现有 esbuild 去除 type-only import，再由本机已有
  es-module-lexer 按请求处理模块，不对所有大型第三方包建完整 TypeScript AST。
- 源码 bare import 由 `System.import` 加载现有真实本地运行包。命名导入先检查
  该实际 namespace 是否包含所需名字，再直接绑定原值；namespace/dynamic import
  保持实际对象。没有手造 exports 或业务替代实现。
- dayjs 中文 locale 的 CommonJS 包装只执行本地原始 locale 字节并引用实际
  dayjs 默认导出。新增 error/unhandledrejection 监听器仅记录 console。
- API 原路径/查询转发到既有本机 PLM 入口，不修改请求身份头或响应正文。
  默认拒绝所有未知请求及写操作；精确业务 fetch/config 读逐项由模型/运行时
  及真实观察审查后写入私有 allowlist。查询只允许指定产品的精确
  SysOperator 与 appdata 参数，不推断其他组织/产品。

新增契约覆盖实际 namespace 对象身份、缺失导出拒绝、动态导入、精确 fetch/
查询规则；本轮最终共 7 项契约通过。测试 fixture 只用于工具契约，未用于 UI。

## 当前版本验收证据

私有目录：`.artifacts/l01-native-source-ui-20261202-r1/`。
工具基础提交为 `plm-web@3435e943642e0ea67f0462d9bea44f9b7cdfca36`，
应用输入仍是上面的 `c602a27f`。本轮只编辑该工具、其测试及新报告/记录，
没有编辑 adapter、词典、生成模型、原报告或共享任务表。

### 真实 UI 观察

1. Orca 嵌入浏览器加载原始应用。首轮 JSX HMR 输出与生产 Vue 包不兼容，
   报 `__VUE_HMR_RUNTIME__ is not defined`；在独立 Vite 配置设置生产模式，
   不发出 HMR 代码后，真实登录页正常出现。没有伪造 HMR 全局对象。
2. 使用保留普通成员，通过 stdin 填入原生登录表单并点击 Sign In。
   登录 200、原生组织选择 200、appdata 200；服务返回组织、用户与 person
   和私有账号一致。凭据未打印，token 未注入或写入证据。
3. 正常 Products 菜单进入原生列表，真实 `products/fetch_main` 返回已有
   1 个可访问产品，行名称/编号/更新时间显示。没有创建测试数据。
4. 打开该产品的正常菜单流程被边界拒绝，原因见下文写副作用发现。
   保留原路由失败，未返回虚假计数、修改路由以替换该流程或强制点击。
5. 从原语言控件切换英文 -> 中文，使用确认框及正常键盘激活。
   页面重载后的原产品列表显示“全部产品”等中文；随后中文 -> 英文同样
   经原控件确认重载。没有改 localStorage/Store；只读观测语言及 DOM。
6. 另行测试注册在 `view-config/customer-all-grid-view.ts` 的独立客户深链接，
   只携带已由原生产品列表观察到的 product 上下文，仍执行原 AuthGuard。
   它不是受阻产品首页的替代成功回执。
   scoped appdata、SysOperator、category fetch、原
   `products/<native-id>/customers/fetch_normal` 均按原路径处理。
   客户数据真实为 `[]`；表格显示 “All Customers”“Completed Tickets”
   “Total Tickets” 与 “No data available”。不据此声称客户流程完整。
7. 桌面实际观测 viewport 为 **691×685**（另一次 691×726），即使一次请求
   1440×1000，嵌入浏览器仍给出该实际尺寸；没有冒充宽桌面验收。
   Orca iPhone 15 模式实际为 **393×852、DPR 3、pointer:coarse**。
   记录中文产品列表与英文客户视图的移动截图/DOM/真实 viewport。
   导航后按 Orca 规则重新应用设备模式；这仍是 Web 界面移动视口观察，
   不是 plmmob 原生移动应用验收。

### 保留的失败与缺口

- 首轮 HMR 错误完整保留；源码原生成 registry 另有重复 case 的 Vite 警告。
- allowlist 尚未审查的 customtheme、menu、filter、消息与 scoped appdata 等
  读请求曾产生 403、HttpError、未处理导航拒绝。审查后仅放行精确读，
  历史异常没有删除或计作“无异常”。
- 工作台 `count_my_todo` 未审查，保持拒绝。相关无权页面及未处理错误保留。
- 一次语言重载期间 server-r2 收到 SIGTERM；日志证明信号和进程身份，
  发送方未归因。浏览器因此进入连接失败页；不能据此认定 locale 故障。
  后来仅在确认旧 server 退出后，同一端口启动新自有 server，继续原页面重载。
- 独立客户深链接最终仍有原 `#app-loading-x` 覆盖层：
  `display:block; z-index:1000`。Orca 拒绝 action-menu 点击，提示输入会落到
  覆盖层；没有移除 overlay 或 force click。Import/Export Customers 及其他
  本批 40 个词条没有获得完整交互显示证明。
- 客户无行，无法验证真实人数数值后的 suffix；没有 seed 或打开会取草稿/
  可能写入的创建流程。天数 suffix/工作项业务视图没有验收。
- 初步截图存在字体/布局观感问题，本轮没有修改共享 CSS 或把它写成通过。

最终 console 捕获有 **19 条 error entries**，包括原错误与观察器输出，
不是 19 个独立根因；console 与 network 的截取上限/原始日志均留私有目录。
服务端请求、拒绝及响应哈希也独立留存，不能把 browser network 最后 250 条
当作完整网络史。请求边界触发的异常已解释，但仍保留为本轮限制。

### READ 计数器实际写入

原生产品首页请求
`POST products/<native-id>/product_index_addon_counter` 在本机边界被拒绝，
**没有发往共享 backend**。权威 action 标记 `dataAccessAction: READ`，
却委托 `product_addon_authority.json`；其中脚本显式调用
`predefine_addon.create()`、`cur_owner_addon.remove()` 同步产品组件。
该副作用已向协调者发 finding；协调者确认并安排独立修复。
本任务没有放行该计数器、注入计数值、修改模型/backend 或重载共享运行态。
挂载模型源码的后续变化不被当作运行态字节已经更新的证明。

### 源字节与资源

原始源码 SHA-256 与 Vite 实际 HTTP 返回字节分别记录，不把插件 transform
中间输出冒充最终 served bytes。以下为本轮服务直接读取的真实响应：

| 输入 | 源 SHA-256 | 实际 served SHA-256 |
| --- | --- | --- |
| `src/main.ts` | `cc2f45143f20ccb21c53cad035a7341d3df4a9a772450fb7d5fc74d0249d739a` | `818e2195d4902065e1789fed23e9e75b6819d564da3bcd691d30ffce197d3163` |
| `src/locale/model-locale.ts` | `b11d78731a45b62f7b0705e5d9557f0b2b0d261c7daa0cce91b84a534cb0ac7b` | `45ed6f29b2125ad5d6d9a6e997cf9f464832dae72dcafd1211424992006b55e8` |
| 客户 grid 模型 | `1b3c593ad206aa214f8f40fb0343165a118223c529824021a61186411f476cf7` | `79d86e4a5c926d1f812d6ccdb9e0fc9c9fc3e2ea30daf01d9a96a0be75b34ba1` |
| 词典（原始 JSON 请求） | `3a95d900172aab88dcc06a65ff309d09ccdf4c1c53e32d93192ad48dbfb4b0ae` | `3a95d900172aab88dcc06a65ff309d09ccdf4c1c53e32d93192ad48dbfb4b0ae` |

实际浏览器请求记录与源模块路径对应；SystemJS 框架/chunk 的源路径、字节数、
哈希另在各 server 的 `served-assets.private.jsonl`。没有使用共享旧 dist
当应用输入；既有 runtime dist 是明确记录的依赖，不是本轮新建框架构建。

源码 server 使用 Node `--max-old-space-size=192`。Linux `/proc/<pid>/stat`
的 start ticks 与 `/proc/<pid>/exe` 绑定进程图像，再采样 `/proc/<pid>/status`：
本轮 Node 当前图像峰值 VmHWM **434,244 KiB**，source-server/esbuild
树采样聚合峰值 **476,820 KiB**，共 3,600 份资源采样。
旧 preflight 的 GNU time OOM 资源记录不覆盖或混入本轮当前图像峰值。
这些是 source-serving 自有树测量；未把共享 Orca 的全部 UI/renderer 资源算成
自有进程，也不据此声称连续量得整台宿主机的任务聚合峰值。

五次自有 server 是**顺序尝试**，同时最多一套；端口第一次随机，后续保持同一
自有 loopback 端口。结束前按 PID/start ticks/exe 精确发 SIGTERM，验证所有
采样记录的自有 Node/esbuild 均不存在，loopback 监听已关闭，任务浏览器 tab
关闭且没有影响用户 tab。没有遗留需用户停止的服务。

启动方式（需新的私有 output、已核验的原始导出清单）：

```sh
node --max-old-space-size=192 tools/native-locale-browser-20261202.mjs \
  --serve --source-export /absolute/private/committed-export \
  --manifest /absolute/private/source-inputs.private.json \
  --output /absolute/private/new-run
node --max-old-space-size=192 --test tools/tests/native-locale-browser-20261202.test.mjs
```

本轮源码工具 SHA-256：
`1b71894f90256e699f313700f4b74dca69c98e338e2b55674dd7e6476fa801a8`；
测试 SHA-256：
`b428a87596e31a32c1820d64874a292fd924614d62cefacedd0a3be6d695b3ef`。
脱敏回执见 `../records/l01-native-source-ui-20261202.json`。

## 待决策/阻塞

仍需 READ 计数器独立修复、协调运行态转换和真实加载字节证明，
修复/解释原深链接加载覆盖层与样式问题，取得非空但无需本任务造数的数据，
再验收 headcount/day suffix、40 个词条交互、客户/工作项完整路径、宽桌面/
移动、刷新/深链接以及实际导出。真实源 UI 与正常登录已得到本轮证据，
但这不关闭上述能力项。
没有 full build、安装/下载、Docker、DB、共享重启、账号/授权操作、数据 seed、
commit 或 push。登录会产生正常会话/审计；不声明服务端完全无副作用。
