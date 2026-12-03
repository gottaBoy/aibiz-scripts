# L01 原生浏览器前置

检查点：2026-12-02，America/New_York。结果为 **BLOCKED_BEFORE_SOURCE_SERVER**；
没有完成原生 UI 验收，L01/L02 仍为 PARTIAL。

## 手册要求

中英文须覆盖真实业务界面、切换、刷新、深链接、桌面/移动与业务响应。
源文件哈希、测试通过或空数组 200 不能代替 UI 及业务数据验收。
本轮限定真实提交源码、既有本地依赖和正常账号，不允许演示页、业务响应
替身、控制器/身份注入、全量构建、共享服务变更或业务写入。

## 本地实现观察

新工具 `plm-web/tools/native-locale-browser-20261202.mjs` 是**前置检查器**，
没有实现或启动 Vite server，不能称为可用浏览器环境。
它固定提交 `c602a27f60268bfd805346b8279ab117a2c37bb6`，私有导出
26,907 个源码/静态/配置文件，逐个验证 Git blob OID 与 SHA-256。
源文件及 6,368 个目录已设只读，未叠加当前脏 adapter、模型或插件。
没有读取旧共享 dist 来替代本轮源码。

原 Vite 配置存在以下边界，故未直接运行 `npm run dev`：

- 开发插件的 `configResolved` 会向共享 `node_modules` 复制 Vue runtime-core。
- 原配置监听 `0.0.0.0`、关闭严格文件边界，且包含远端子应用代理。
- `optimizeDeps` 包含整个运行时/组件图，现有缓存不能证明绑定当前输入。

检查了现有本地 Vite/Vue/JSX 与运行依赖、源码入口、SystemJS import map、
运行时消费者/认证逻辑。48 个 SystemJS 输入均找到并记录当前哈希。
已考虑“独立 config、只读提交导出、独占 cache、关闭广泛依赖发现、保留
真实应用入口、使用本地 SystemJS 包”的方案，但没有完成其兼容闭包证明；
这只是设计，未用桥接模块替换应用并声称 UI 已验收。

## 当前版本验收证据

私有目录：`.artifacts/l01-native-browser-20261202-r1/`。
新增工具的 4 项契约测试通过，覆盖固定提交、精确请求白名单、SystemJS
静态导出检查/大小限制、原生组织选择及拒绝后的停止行为。契约测试的隔离
fixture 不用于浏览器或业务验收。

保留普通成员私有账号通过了真实正常登录及 bootstrap：

1. `POST /api/ibizplm__plmweb/v7/login` -> 200。
2. `GET /api/ibizplm__plmweb/uaa/getbydcsystem/ibizplm` -> 200，1 个原生选择。
3. `GET /api/ibizplm__plmweb/appdata` -> 200，组织/用户/person 与私有账号一致。

组织头仅取原生返回的第一项，与既有 AuthGuard/interceptor 的选择一致，
没有提供用户/person 头、伪造组织或写入浏览器身份。成功响应只留字节数/
哈希，token 未持久化，凭据没有打印。该序列在诊断及前置中共运行 3 次，
合计 9 个真实 HTTP 请求；没有发出客户/工作项业务请求，也没有正常 UI 登录。
登录本身可能产生原生会话/审计，不声明它完全没有服务端副作用。

第一次宽泛 AST 检查以 256 MiB 堆运行，**OOM，退出码 134**，
最大 RSS **551,536 KiB，超过 512 MiB 的每进程限制**。
这是本轮实际资源偏差，不能写成预算合规或通过；当时尚未启动源码 server。
随后为 AST 输入加 256 KiB 上限，对大源码先使用轻量导入扫描，并以
192 MiB 堆重跑；最终最大 RSS **492,600 KiB**，退出码 **2**，
明确保留“尚未证明”的模块，不尝试扩大内存或运行应用。
未连续采样首轮进程树聚合 RSS，不能补造其聚合峰值。

最终报告的阻塞是本工具未能在预算内证明以下依赖闭包，并非这些模块缺失：

- 11 个大型运行模块的静态导出：echarts、element-plus、MQTT、cherry-markdown、
  model-helper、runtime、wangEditor、ai-chat、x6、gantt、bi-report。
- 3 个生成入口的外部导入：model/index、model/view-config/index、pages/index。

这些记录是保守的**未证明项**，不是已确认的导出不兼容；
也不能据本次 AST 内存失败断言 Vite 本身一定无法满足预算。
需要先取得/实现与这批哈希一致、可在预算内验证的运行时导出/导入清单及
独立 Vite 配置，再审查具体业务只读请求，才能启动真实源码 UI。

可复现最终前置（在 `plm-web/` 下）：

```sh
node --max-old-space-size=192 tools/native-locale-browser-20261202.mjs \
  --output ../.artifacts/l01-native-browser-20261202-r1/replay-new \
  --source-export ../.artifacts/l01-native-browser-20261202-r1/preflight/source \
  --credentials ../.artifacts/native-actors-run-20261124-r7/ordinary.credentials.private.json
node --max-old-space-size=192 --test tools/tests/native-locale-browser-20261202.test.mjs
```

`--output` 必须尚不存在；不传 `--source-export` 时重新从固定提交导出。
前置失败后没有自动 server 启动、依赖安装、构建或放宽请求规则。
只读导出及原始 OOM/前置/测试日志均留私有目录。

| 输入 | SHA-256 |
| --- | --- |
| 新前置工具 | `f2ac766def3797e6f88120a539005389e2b0d135c5b551e5e1bc00724706c420` |
| 新契约测试 | `377c1ce760048592929eea70aedc6bcb8630ec753add8ded8a3629ec694431ab` |
| 导出 adapter | `b11d78731a45b62f7b0705e5d9557f0b2b0d261c7daa0cce91b84a534cb0ac7b` |
| 导出词典 | `3a95d900172aab88dcc06a65ff309d09ccdf4c1c53e32d93192ad48dbfb4b0ae` |
| 导出 main.ts | `cc2f45143f20ccb21c53cad035a7341d3df4a9a772450fb7d5fc74d0249d739a` |
| 导出输入清单 | `54d4429e9016fdbdbbc460b62cf4e9bbc4587a36475694987e7775820675e9e0` |
| 最终运行依赖输入清单 | `affb649c0984ff62701b910fa0c0e30791080c839e295d284003328e27777327` |

## 待决策/阻塞

已读 Orca browser skill，并通过 Orca CLI 检查标签页；前后均无标签页。
**未打开共享旧 UI，也未打开源码 UI**。没有伪造的演示页、stub、强制点击、
控制器/存储/身份注入。所有界面/console/未处理 Promise/失败网络/业务响应/
源服务字节检查均为 **NOT_OBSERVED**，不是“零异常”。
人数/天数单位与业务词条的真实界面显示、语言切换、刷新/深链接、桌面/
移动及实际 served-byte 绑定全部仍待验收。

没有启动源码 server、创建浏览器标签或执行需要清理的源码服务；
确认本任务 Node/导出子进程均退出，未停止任何既有进程。
没有全量构建、下载/安装、Docker、数据库、共享重启、账号/授权/业务修改、
commit 或 push；只发生上述本机 bootstrap HTTP。脱敏记录见
`../records/l01-native-browser-20261202.json`，没有关闭父项。

协调者复核了两份当前源码哈希及八份私有证据哈希，均与回执一致。
前置工具与四项契约已单独提交为 `plm-web@3435e943`；仍是未启动源码
server 的前置实现，不能据此宣称浏览器已通过。后续实现继续保留本轮
OOM 与未证明结果，不修改这些历史回执。
