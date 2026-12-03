# L01 客户列表原生验证

结果：**TOOLBAR_GEOMETRY_IMPROVED_FULL_MOBILE_ACCEPTANCE_FALSE**。
本轮证明指定候选的客户 toolbar 几何改善；不代表完整手机 UI、过滤流程、
数值单位或业务流程通过。此前源码/加载报告、失败与记录保持冻结。

## 手册要求

使用原应用、正常账号、真实只读响应与原路由，分别验证中英文、刷新、深链接、
实际视口和控件。不得强制点击、移除覆盖层、注入控制器/身份、替换业务响应，
也不能把空数据 200 或源码提交当作全流程验收。

## 本地实现观察

应用固定为 `50a2786714c669dfbb8c925472f4d8e40ded667f`。
26908 项应用输入的完整 Git blob/mode 清单 SHA-256：
`1ba21f51c4c5a46bc424010df2b7034fba2accbc6311cbfcf942333557a37aef`。
私有只读 export 使用原 index/main/pages/router；没有使用后来出现的
`045631c9` 或脏工作区 overlay。五个工具/应用/测试源文件又与指定提交逐一匹配。
本任务没有编辑任何生产源码、既有工具、dist 或旧报告。

共享分页源码提交仍为 `ibiz-app-hub@5f5b5c4b831e11c27a6bfefb58f070241ca29429`，
但本轮实际加载的 `vue3-components/index-g6zAWAF4.js` 仍是旧字节，
SHA-256 `1afd4049c762b82de996233908d955eb896290b77ac844273829093303dd7fc8`。
英文分页实际仍显示 “Display 1 - 20 Piece，Total 0 Piece of data”；
没有替换 component、拼接新文案或伪称共享源码已进入运行态。

## 当前版本验收证据

私有目录：`.artifacts/l01-customer-grid-native-20261203-r1/`。
使用 Orca 嵌入浏览器，先从新 tab 捕获。
首次原客户路由复用了正常保留会话，因此等待 Sign In 超时；随后进入原
`#/login`，以 stdin 私下填写保留普通成员并正常点击 Sign In。
登录、组织选择、appdata 正常；返回 person/user/org 与私有账号一致。
没有打印凭据、注入 token 或身份头。

### Toolbar、语言和刷新

原 `#/product=<native-product-id>/customer_all_grid_view/-` 初次进入、
深链接及 reload 后，加载覆盖层均为 none。
通过原登录页面的 Language / 语言控件与确认框完成 en -> zh-CN -> en，
每次回到同一个客户深链接；没有写 localStorage/Store 或变换业务路由来获取 200。

九组捕获状态经私有校验脚本核对：完整标题、搜索占位、New/新建、Filter/过滤、
菜单都有可见盒，关键控件间无相互重叠、无隐藏/clip 祖先裁切，
document scrollWidth 等于视口宽度。实际桌面为 **691x685、DPR 1、
pointer:coarse=false**，不足以证明 >=768px 宽桌面断点。
手机为 **393x852、pointer:coarse**；DPR 3 和追加的 DPR 1 诊断均分开记录。

手机英文关键实测：

| 控件 | 盒/文字 |
| --- | --- |
| 标题 | All Customers，约 105x21，无省略 |
| 搜索 | input 宽 245px；占位文字约 91px；wrapper 高 44px |
| Filter | 44x44 |
| New Customer | 约 136x44，完整文字 |
| 菜单按钮 | 32x44；并非所有目标均为 44px 正方形 |

中文“全部客户”“客户名称”“新建客户”同样完整；中文 New 为 108x44。
搜索通过正常输入/Enter 提交只读请求后清空恢复；空结果不能证明搜索匹配正确。
New 只验证显示、正常 focus 和中心 hit-test，没有激活创建/草稿动作。
原 Import/Export Customers 与“导入客户/导出客户”菜单经正常 hover 打开，
DPR 1 的两种语言菜单截图及 popup 盒均留存；菜单位于视口内，没有执行导入或导出。
原 `.is-hidden` panel 在真实 DOM 中仍为 display:none；没有绕过其可见性逻辑，
也没有据此宣称完成跨角色权限验收。

### 过滤弹层失败

在 DPR 1 的 393x852 视口，两种语言正常点击过滤均打开原生弹层：
popover **690px** 宽，x=0/right=690；filter tree **688px** 宽，
x=1/right=689。Search/Reset 或“搜索/重置”不在截图可见范围，
因此 **native filter full acceptance=false**。
document scrollWidth 仍为 393，不能单靠该数值判定浮层没有越界。
没有添加/应用条件、点击 Reset 或写入配置。

Escape 未证明关闭该弹层；随后点击被原生 `.ibiz-popover__overlay` 拒绝，
保留实际拒绝，没有 force。通过本来就要求的页面 reload 继续独立验证。
权威 `filter-tree.scss` 有 574px item、600px editor 等固定宽度；
该新发现已交协调者确认，本任务未修改共享 filter 源码。

### DPR 3 保真限制

初始 DPR 3 中英文截图与 DOM 几何正确显示上述完整 toolbar。
后续部分正常点击/hover 没有得到预期 popup，截图出现约三倍放大；
同期 DOM 仍报告 innerWidth=393、visualViewport=393x852/scale=1、
CSS zoom=1，控件盒未变。原失败交互及放大截图全部保留。
同页面改为 **393x852、DPR 1、pointer:coarse** 后，正常点击打开原生过滤，
正常 hover 打开两种语言菜单；这是额外诊断，不能覆盖为 DPR 3 交互全部通过。
目前归为 Orca device/input/capture 保真问题待查，不以产品 CSS 强行修正。

### 错误、响应和服务生命周期

完整 source-server 请求日志共 **20155** 项；**66** 个转发业务响应均为 200。
客户 fetch **9** 次，均为真实 `[]`，未 seed，人数/天数 suffix 和全流程仍未验。
浏览器捕获 **6321** 个 network entries，返回 `truncated:false`；
它与 server 完整日志分别保留，不将两者数量视为同一统计口径。

实际 403 共两项：

- `work_items/count_my_todo` 继续在本地边界拒绝，未发往共享 backend。
- 顺序恢复 source-server 时，Vite 客户端先重连，已审查的 scoped appdata
  在 allowlist 文件复制完成前被拒绝：拒绝 05:27:35.491Z，
  allowlist mtime 05:27:45.671Z。同一原路由在显式正常 reload 后成功。
  这是启动窗口的工具边界问题，不能归为角色无权或静默删掉。

console 有 **5 条 error entries**：1 条 HttpError 与上述 counter 拒绝相符，
另 4 条 observer/runtime 记录来自恢复时的 navigation-aborted；
不是 5 个独立根因。另保留原 registry 两个 duplicate-case Vite 警告。
本轮还有 stale ref、等待超时及覆盖层拒绝等 6 个命令失败回执，
均保留，未当作无异常。

首个自有 server 在 05:22:15.358Z 收到 **未知发送者 SIGTERM**，
无 budget-failure，当前图像 VmHWM 449852 KiB；exec session 确认退出 0。
确认 Node/esbuild 和端口均退出后，以同一个只读 export/提交/端口、
新 output/cache 启动第二个自有 server，使用独立 Orca terminal，
从未同时运行两套 source server。没有重启共享服务。

4275 个 `/proc` 图像样本：单进程 HWM 峰值 **449852 KiB**，
采样 RSS 峰值 439996 KiB，source-server/esbuild 树采样聚合峰值
**486108 KiB**。每轮最多 774 项不可读/消失，未声称无竞争连续测量；
共享 Orca browser host 未计入自有 server 树或整机峰值。

结束时关闭自建 browser tab；按 PID/start ticks/exe 验证当前 root 后仅向它
发 SIGTERM，四个已观察 Node/esbuild 图像均消失，43965 不再监听；
新 terminal 回到 shell prompt 后关闭该自有 terminal，shell 亦消失。
用户其他 tab 保留；已明确向协调者释放 native slot。

### 实际字节

| 输入 | Source SHA-256 | 实际 HTTP SHA-256 |
| --- | --- | --- |
| `src/main.ts` | `bdc46d4854d66f1f8ac835a9d9c2e172f241917fc0355d6a84fe9d20992100e9` | `a75d9a668ccf49f515340280d179a36930c57869488a9c0d26456441245c2338` |
| `list-toolbar.css` | `8538f983da4670e28efa77bb7a5e643cb5115beadafdfdd7f8e7e9fe9c704078` | JS module `ccb7b66fa8070b81c868390d15490c99af6926d7e3f5eee11c74db8b9a18ff60` |
| `list-toolbar.css?direct` | 同上 | `8538f983da4670e28efa77bb7a5e643cb5115beadafdfdd7f8e7e9fe9c704078` |

原 pages/router、客户模型、locale adapter、runtime、theme 的源/HTTP 哈希
在私有 `live-binding.private.json` 与脱敏记录中。没有把 transform 中间结果
当作最终 HTTP 字节；theme 确实已服务，computed font 为 Microsoft YaHei，
不能从截图 serif 外观推断主题未加载。

实际第二次命令（需要先准备完整清单；重跑应选择新的私有 output）：

```sh
node --max-old-space-size=192 tools/native-locale-browser-20261202.mjs \
  --serve --application-commit 50a2786714c669dfbb8c925472f4d8e40ded667f \
  --port 43965 --output /absolute/private/server-r2 \
  --source-export /absolute/private/candidate-source \
  --manifest /absolute/private/candidate-manifest.private.json
```

## 待决策/阻塞

### 分页 runtime 候选提案，仅静态

没有 build、override、组件替换或工具编辑。
已导出并逐 blob/mode 绑定共享 `5f5b5c4b` 的原 component source/config、
package 与 lock，共 **1153** 文件；manifest SHA-256：
`e97fd1161b79ba2ef1b0cae8d7efa91edee85589454ed83f482aaf752773cb19`。
原 `src/index.ts` 经逐模块词法扫描可达上界 **879** code files、
**3474094** 字节、263 个直接 style 输入，最大 code 文件 70761 字节，
无未解析的 relative import。上界包括 type-only import，未构建第三方 AST。

合法提案是从该原 entry 生成独立私有 **单一 SystemJS 产物集合**，
保留真实 public exports 与原 external 规则；不能只把新 pagination 注册为
全局 replacement component。已有 Rollup 4.44.1、esbuild 0.24.2、
Vue JSX plugin 1.1.5 可用；与该 JSX plugin 配对的本地 Babel core 为 7.23.2。
工具 entry 哈希与完整 source manifest 留私有目录；不要启动完整 package CLI build。

此闭包仍有明确审查缺口：file-saver、xlsx、jspdf、modern-screenshot、snabbdom、
monaco-editor、@monaco-editor/loader、@amap/amap-jsapi-loader、nprogress 等
并非现配置显式 external，也不在当前 app import map；@ibiz/model-core 的大量
引用可能经 type-only elimination 消失。不能手造 exports 或随意 external 化，
需先批准这些确切本地包及其闭合 lock/input manifest，防止扩展成大范围依赖发现。
因此尚不能把“1153 个组件源文件”称作完整第三方 build 闭包。

建议后续单独排期：主 Rollup Node heap <=256 MiB、逐模块 esbuild/JSX 子进程
heap <=128 MiB，最多一个转换子进程；每模块 <=256 KiB、总代码闭包 <=8 MiB、
Linux RSS 每进程 <=512 MiB、聚合 <=1 GiB，任一超限即保存诊断并退出。
不生成 d.ts/es/lib、不跑完整 SCSS/terser/全包构建；分页样式未变时可显式绑定
本轮已有 CSS 哈希，但需披露旧构建来源未知带来的更广回归风险。
这些只是待批准上限，不是已量得成功构建的资源数据。

批准后才可扩展 owned source 工具的显式 artifact selection/manifest allowlist，
自然加载真实新 namespace 并检查所需 public names；原 main/pages/router、
未知请求拒绝规则、实际模型与普通登录不变。
构建必须先完全退出，再使用一套 source-server/browser 验证新 served bytes。
回滚只停止该自有 tree/tab，恢复默认真实 dependency selection；
共享 dist/node_modules/服务始终不写，失败产物保留私有。

### 过滤与工具的下一步

建议独立审查 `search-bar/filter-tree/filter-tree.scss` 和必要的
`search-bar/search-bar.tsx`：现 API 已支持 popover `width` 字符串与 `modalClass`，
可对 filter 专属浮层限制宽度、换行固定 item/editor、让 footer 保持可见。
保留现 confirm/cancel/filter-node/PQL 语义，扩展真实 style/event 测试。
现 `app.search`、`app.reset`、`control.common.determine` 已正常翻译，
本次没有证据要求改 i18n 或存储逻辑值。

另建议 source tool 未来从已审查的私有 allowlist 文件在 listen **之前**
验证/装入精确读清单，避免重连窗口；本轮工具仍冻结。
DPR 3 输入/截图保真、>=768px 桌面、非空合法数据、数值 suffix、完整流程、
实际导出和共享分页 served-byte 证明继续待验，产品计数器边界保持关闭。
本 worker 没有 stage/commit/push、安装/下载、JVM、Docker、DB/seed/grant、
共享 reload 或业务写动作；正常登录自身会产生会话/审计。
