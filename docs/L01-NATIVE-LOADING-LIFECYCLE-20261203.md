# L01 原生启动加载生命周期

结果：**LOADING_LIFECYCLE_NATIVE_PASS_BUSINESS_ACCEPTANCE_PARTIAL**。
报告名沿用本任务指定的 20261203；实际浏览器运行在 2026-12-03 UTC，
即 America/Los_Angeles 的 2026-12-02。L01/L02/B01 不据此关闭。
此前 NATIVE-BROWSER、NATIVE-SOURCE-UI 报告、OOM 与阻塞回执保持不变。

## 手册要求

真实应用入口、原始模型/路由、正常账号登录和真实业务响应是验收前提。
启动失败不能靠隐藏覆盖层、强制点击、控制器/Store/身份注入来掩盖。
中英文、刷新、深链接、移动端与完整业务流程必须分别记录；
空数组 200 不能证明数值单位、持久化流程或权限完整。

## 本地实现观察

实际加载的 runtime 来自本机
`ibiz-app-hub/packages/runtime/dist/index.system.min.js`，
SHA-256 为 `3e06caf4699e3945878c84c16f911cdb14b40d0871faa64fa91ea5c5ecfa8155`。
其 `showAppLoading()` 设置 `display:none`，`hiddenAppLoading()` 在 300 ms
后设置 `display:none`；本次没有假定未构建源码与 dist 不同。
问题在于独立客户 grid 的启动路径没有调用完成操作。

真实 vue3-components chunk 为
`ibiz-app-hub/components/ibiz-next-vue3/dist/index-g6zAWAF4.js`，
SHA-256 为 `1afd4049c762b82de996233908d955eb896290b77ac844273829093303dd7fc8`。
其中 `runApp` 安装 router、初始化 i18n、mount 后返回；
登录、首页、欢迎及错误视图等选择性路径会隐藏覆盖层，直接 grid 路径没有。
旧回执记录原客户深链接 `display:block`，且正常菜单点击被覆盖层拒绝。
上述两个 runtime 输入也在本轮实际 served-assets 日志中匹配同一哈希。

生产修复由协调者提交为 `plm-web@82ae4033`：

- `src/main.ts` 在成功 `runApp` 后等待新的生命周期 helper。
- `src/runtime/bootstrap-loading-lifecycle.ts` 通过正常 Vue plugin 捕获首个
  根 app，等待其实际 `$router.isReady()`、Vue `nextTick()`，最后调用既有
  `ibiz.util.hiddenAppLoading()`。后续 overlay app 不覆盖首个 app。
- SystemJS、启动、router 或 render 失败继续抛出，不执行完成隐藏。
  缺少 router 明确失败；没有 `.finally`、DOM 移除或定时兜底隐藏。
  `index.html` 原始覆盖层和 `/src/main.ts` 入口未修改。

工具加固独立提交为 `plm-web@c418e2a431b177c3ece40a9cc2bed1365d3cd601`：

- serve output 必须为自有私有 `.artifacts` 父目录中的新目录，拒绝 symlink。
- 完整清单核对 Git blob OID、mode、SHA-256、文件大小、可执行位及实际文件集合；
  拒绝遗漏、额外、重复、修改或 symlink 输入。
- `--application-commit` 只接受显式完整小写 40 位提交，Git 解析必须精确一致；
  默认仍为 `c602a27f60268bfd805346b8279ab117a2c37bb6`，不跟随 HEAD。
- 资源采样使用 PID/start ticks/exe 图像，计算与 PID 排序无关的传递后代，
  保留已观察且身份一致的 reparent 子进程；记录 `/proc` 不可读及扫描竞争限制。

## 当前版本验收证据

应用输入为协调者明确指定的
`c418e2a431b177c3ece40a9cc2bed1365d3cd601`，包括上述生产修复。
26908 项完整 committed export 清单 SHA-256：
`836f95db1196b9eb677788d1adfb503a81d736d38ae75b05682478ac2ee75f6d`。
使用原 `index.html`、`src/main.ts`、pages/router，没有脏工作区 overlay。
五个已冻结生产/工具/测试文件在浏览器结束前逐一与该提交字节匹配。
源码与工具改动分别保存在私有 `lifecycle.private.patch`、`tool.private.patch`。
相对 `0bf63ffd98772b409d2309cb20fb5c2aa56e0d2b` 的精确文件增删：
main +5/-1，helper +26/-0，lifecycle test +163/-0，
工具 +129/-26，工具 test +83/-1。浏览器阶段这些文件无新增修改；
本轮最终只新增本报告和对应脱敏记录。

### 轻量回归与负对照

19/19 通过：8 项 lifecycle、11 项工具契约。
生命周期测试执行真实 main 中的 bootstrap 与真实 helper，覆盖异步顺序、
三类失败传播、SystemJS 失败、缺 router、原始 HTML、实际 dist hide 方法
及首个根 app 保留；fixture 只用于契约，没有进入浏览器应用。
私有导出恢复 `0bf63ffd98772b409d2309cb20fb5c2aa56e0d2b` 的原始 main，
运行同一首项契约，恰有 1 项预期失败：旧启动从未进入 `router-ready`。
原始源码和本次新源码均未为负对照而修改。
测试进程 `--max-old-space-size=128`，当前进程图像 VmHWM 为 136236 KiB。
文档引用回归 `node --max-old-space-size=128 --test tests/plm-manual-reference.test.mjs`
在 scripts 下 10/10 通过；两个新文件及五个冻结文件的 whitespace 检查无诊断。

```sh
node --max-old-space-size=128 --test \
  tools/tests/bootstrap-loading-lifecycle-20261203.test.mjs \
  tools/tests/native-locale-browser-20261202.test.mjs
node --max-old-space-size=128 --test \
  --test-name-pattern='the real bootstrap releases only after startup' \
  /absolute/private/old-bootstrap-source/tools/tests/bootstrap-loading-lifecycle-20261203.test.mjs
```

### 实际 UI

Orca 嵌入浏览器从新建空 tab 开始捕获。正常普通成员通过原生登录表单登录；
凭据以 stdin 私下输入。登录、原生组织选择、appdata 均为 200；
返回 organization/user/person 与私有保留账号一致，没有注入身份头或 token。

原注册的 `#/product=<native-product-id>/customer_all_grid_view/-` 初次加载、
独立深链接与 reload 后，`#app-loading-x` 均为 `display:none`。
正常菜单操作不再被覆盖层拒绝；英文菜单显示 Import Customers / Export
Customers，中文移动截图显示“导入客户”“导出客户”。仅检查菜单显示和可达性，
没有触发导入、导出、创建或其他业务写操作。

通过原生全局 Language / 语言菜单和确认框完成 en -> zh-CN -> en；
每次返回原客户深链接并刷新，中文“全部客户”与英文 All Customers、
Completed Tickets、Total Tickets、No data available 按语言显示。
没有写 localStorage/Store；只读观察语言与 DOM。
客户 fetch 共 6 次，均为真实 200 和 `[]`，未造数。

实际桌面 viewport 为 691x726（初次）及 691x685（刷新/中文），pointer:coarse=false；
没有将请求的宽桌面尺寸当作实际尺寸。
导航后重新应用 Orca iPhone 15 模式，zh-CN/en 实测均为
393x852、DPR 3、pointer:coarse、document scrollWidth 393。
两种语言移动截图留私有目录。截图仍显示标题与新建按钮截断；
英文分页有 “Piece of data” 等混合/不自然措辞，不能写成布局或语言完整通过。

### 错误和边界

本轮完整 server request 日志共 20494 项，75 个转发业务响应均为 200。
仅有 3 个 403，均为边界拒绝的 `POST work_items/count_my_todo`，
没有转发给共享 backend；console 有对应 3 条 unhandled HttpError entries。
它们按拒绝原因解释但仍是实际失败，未删掉或当作“无异常”。
最终 browser network 仅最后 2000 项且 `truncated:true`，其中 2 项失败；
完整 server 日志才是本轮请求/业务响应计数依据。
server 另保留原 pages/model registry 的两个 duplicate case Vite 警告。
私有证据脚本先遇 gzip、再遇空响应解码错误，修正证据读取器后完成，
没有改应用/运行包或将这两个采集错误归为应用错误。

产品/项目/library/space 等 mutation-capable 计数器仍不放行，
共享运行态修复后的加载字节尚未证明。本轮没有调用产品计数器，
没有伪造响应、计数值、替换业务路由或重载共享运行态。
客户独立深链接证据不替代此前受阻的正常产品首页流程。

### 源与实际 HTTP 字节

哈希分别来自 committed 输入及实际 HTTP 返回，未以 transform 中间输出冒充响应。

| 输入 | 源 SHA-256 | HTTP SHA-256 |
| --- | --- | --- |
| `src/main.ts` | `bdc46d4854d66f1f8ac835a9d9c2e172f241917fc0355d6a84fe9d20992100e9` | `a75d9a668ccf49f515340280d179a36930c57869488a9c0d26456441245c2338` |
| lifecycle helper | `611da7d3103bf9b05e838834783b5df5842911b7e4e5367341a2f25834240bf3` | `ab811daaae960c77eb8d0fa10bb16b908708e384d214b7ddcb28ee9a9a0c466c` |
| model locale adapter | `b11d78731a45b62f7b0705e5d9557f0b2b0d261c7daa0cce91b84a534cb0ac7b` | `45ed6f29b2125ad5d6d9a6e997cf9f464832dae72dcafd1211424992006b55e8` |
| customer grid model | `1b3c593ad206aa214f8f40fb0343165a118223c529824021a61186411f476cf7` | `79d86e4a5c926d1f812d6ccdb9e0fc9c9fc3e2ea30daf01d9a96a0be75b34ba1` |

router/pages 完整源/served 哈希、五个冻结文件哈希与原始 HTTP 字节见脱敏记录和私有
final-summary。工具 SHA-256：
`c5695ebc92325949703b72af26c40f55826bb26a0fb53d098a5adc33688bc1fa`。

本轮命令（从 plm-web 运行；export/manifest 先经完整 Git blob/mode 核验）：

```sh
node --max-old-space-size=192 tools/native-locale-browser-20261202.mjs \
  --serve --application-commit c418e2a431b177c3ece40a9cc2bed1365d3cd601 \
  --output ../.artifacts/l01-native-loading-lifecycle-20261203-r1/server \
  --source-export ../.artifacts/l01-native-loading-lifecycle-20261203-r1/candidate-source \
  --manifest ../.artifacts/l01-native-loading-lifecycle-20261203-r1/candidate-manifest.private.json
```

只有一个自有 loopback source server，Vite own cache、无 configFile/依赖发现、
无远端 app proxy，SystemJS adapter 绑定实际 namespace 并检查命名导出。
2873 份当前 Linux 图像样本：单进程 VmRSS/VmHWM 峰值 452660 KiB，
server/esbuild 树采样聚合峰值 493852 KiB。
每次 `/proc` 扫描最多 756 项不可读/消失，不能声称无竞争连续测量；
共享 Orca browser host 未算作自有 server 后代或整机任务峰值。

结束时先关闭自建 tab，按原 PID/start ticks/exe 验证身份后只向自有 root
发 SIGTERM；Node 与已观察 esbuild 图像均消失、端口 43641 不再监听、
exec session 退出 0，保留用户其他 tab。已向协调者明确释放 heavy slot。
原始证据仅在 `.artifacts/l01-native-loading-lifecycle-20261203-r1/`，
final-summary SHA-256 为
`8b3e99c71b2624aeab71f2ded64f711d1a6d8049d083369e1554017ee99f527c`。

## 待决策/阻塞

加载生命周期修复已有本次原生 UI 证据；仍需非空合法数据验证人数/天数 suffix、
40 个词条及客户/工作项完整流程、实际导出、宽桌面与移动布局。
计数器需要独立修复、协调运行态转换及真实加载字节证明。
没有 full build、安装/下载、Docker、DB、共享重启、seed、账号/授权变更，
本 worker 未 stage/commit/push，也未编辑旧报告/回执或共享任务审计文件。
正常登录自身可能生成会话/审计，不声明服务端绝无副作用。
