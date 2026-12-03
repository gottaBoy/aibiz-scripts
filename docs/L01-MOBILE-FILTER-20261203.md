# L01 手机过滤弹层源码

结果：**SOURCE_READY_NATIVE_VALIDATION_PENDING**。
本轮只做有界源码与轻量回归；未启动浏览器/source-server/JVM 或构建。
此前客户原生报告中 690px popup 越出 393px 视口的失败仍有效，
不以 Happy DOM 或源码存在声明该原生问题已验收。

## 手册要求

原生过滤、搜索及重置控件必须可读、可操作，保留上下文、权限、
AND/OR/EXISTS/NOTEXISTS/PQL 条件、序列化及确认/取消语义。
不得隐藏功能、替换 DOM 文案、注入控制器/身份或绕过真实失败。
手机、桌面、中英文和真实请求仍需独立运行态证据。

## 本地实现观察

起点为 clean `ibiz-app-hub@5f5b5c4b831e11c27a6bfefb58f070241ca29429`。
修改前分别核对两个文件 `git status --porcelain` 为空，字节与提交一致，
复制为私有只读 baseline，并记录哈希：

| 文件 | 原始 SHA-256 |
| --- | --- |
| `src/control/search-bar/search-bar.tsx` | `040b14b5f30d7f0a6b5d7871a17612573df06a2bbc6a2e741e428fc9b22814a3` |
| `src/control/search-bar/filter-tree/filter-tree.scss` | `aee3ef33c96161473ee2a076de07d24725b13cbde703efafb0debdfbeb88bc30` |

上表路径相对 `components/ibiz-next-vue3/`。
原 `AppPopoverComponent` 默认 width=max-content，并原样接收字符串 `width`、
`modalClass`、Floating UI `options`；filter item/editor 分别有 574px/600px
固定宽度。原生观察中的 690px 弹层因此没有手机宽度约束。

### 有界修改

仅修改两个获准源文件，并新增一个 Node 测试文件：

- search-bar 仍通过既有 `ibiz.overlay.createPopover` 打开真实 FilterTree。
  传入 filter 专属 `modalClass`，字符串 width 使用 CSS variable、
  desktop fallback 为原 `max-content`；没有全局 overlay 改造或替换组件。
- 每次打开用现有 767px 手机断点。手机使用实际已有 Floating UI
  `offset(6)`、`flip({padding:12})`、`shift({padding:12,crossAxis:true})`；
  去掉手机装饰箭头，保留 backdrop autoClose、bottom-end 及原生命周期。
  宽桌面继续原有箭头与默认定位 middleware。
- 新 SCSS 全部在手机 media 内、且限定专属 popup。
  width/max-width 为 `100vw - 24px`，上下尺寸受 `100vh - 24px` 限制，
  支持时采用 100dvh，超高内容纵向滚动。
  nested group/item/field/operator/editor 可以分行并收敛到容器宽度；
  删除动作仍保留且变为正常流，最小 44px；PQL 高度及实际内容未替换。
  footer 允许换行、底部 sticky，Search/Reset 按钮不隐藏。
- >=768px 原 574/600/185/180px 宽度、footer 与 unscoped 编辑器不变。
  没有编辑 `filter-tree.tsx`、serializer、locale、全局 overlay、分页源或 dist；
  confirm/cancel/customCond/reset/search 处理正文完整保留。

因此预期 393px popup 宽度为 369px，Floating UI 的已测试平台矩形给出
左右至少 12px；这只是源码/计算证据，真实 viewport、长内容滚动和 footer
是否始终可操作仍待 native 验证。

## 当前版本验收证据

私有目录：`.artifacts/l01-mobile-filter-20261203-r1/`。
最终 32/32 通过：11 个新增过滤回归，加已提交分页 21 个回归。

新增回归执行真实 search-bar / FilterTree 源码窄编译后的 Vue VNode/callback，
真实 Namespace、Vue reactive/computed、已有 Floating UI middleware，
以及原 AppPopover 的字符串 width/modalClass 消费路径。
覆盖确认/PQL变更/重置/关闭再打开、原 context/params/filterNodes 引用、
AND/OR/EXISTS/NOTEXISTS 与 PQL 序列化往返、Unicode/引号/反斜线/换行不变、
hidden/disabled 和 model-driven filter/quick-search 可见性。
测试依赖隔离只存在于单元夹具，未向原生运行应用注入任何内容。

样式回归以原 component 生成的节点和真实 SCSS 编译计算：
393px 的 369px 表达式、嵌套项/编辑器收宽换行、sticky footer、44px 按钮，
以及 1024px 和无专属 popup 类的原宽度。真实 Floating UI 使用已知矩形
分别测试顶部/底部 reference，x/y 两轴均保持 12px 边界。
没有浏览器像素、业务接口或持久化验收。

测试引擎限制明确保留：Happy DOM 13 的 style setter 会丢弃 var() 宽度，
故以普通 HTML style attribute 构造原生等价夹具；
多行 selector 经既有 parser 规范空白。这些是测试兼容处理，不修改产品 CSS。
早期 NOTEXISTS 夹具遗漏独立 controller、style/parser/class 夹具失败均保留，
没有当作本次生产源码错误或从原始证据中删除。

私有提交源码导出使用同一新版测试哈希，原 source 两项负对照恰有
**2 项预期失败**：缺少受限 overlay width，原 CSS 仍为 max-content。
工作区没有为负对照回退；原提交 blob/mode 清单与新测试哈希均核验。
首个 export 未绑定根依赖查找目录导致测试无法找到 Sass，该失败另存；
最后 export 只链接已有两处 node_modules 读取本地依赖，无安装/复制写入。

最终测试命令（在 ibiz-app-hub）：

```sh
node --max-old-space-size=192 --test-isolation=none --test \
  --test-concurrency=1 tests/mobile-filter-20261203.test.mjs \
  tests/pagination-display-20261203.test.mjs
node --max-old-space-size=192 --test-isolation=none --test \
  --test-name-pattern='native search component bounds|393px native CSS' \
  /absolute/private/old-source-r3/tests/mobile-filter-20261203.test.mjs
```

第二条预期 exit=1、tests=2/fail=2，不能写成全绿。
文档引用回归 `node --max-old-space-size=128 --test tests/plm-manual-reference.test.mjs`
在 scripts 下 10/10 通过；scoped diff/new-file whitespace 无诊断。

测试使用同一 Node 进程顺序运行，heap=192 MiB；
本任务已测 `/proc` 当前 PID/start ticks/exe 图像 HWM 峰值 **253736 KiB**。
资源 receipt 保留，已测图像均退出。没有声称测得整轮连续聚合峰值；
任务 aggregate 上限保持 **768 MiB**，不是先前未获准的 1 GiB 提案。
没有 JVM，本轮也不需要 per-JVM 384 MiB 预算。

### 冻结源码

| 文件（ibiz-app-hub 相对路径） | SHA-256 |
| --- | --- |
| `components/ibiz-next-vue3/src/control/search-bar/search-bar.tsx` | `42cb443416ad250c449f9e20e72afa2e39834b6c4a3708aab571187fa88b2063` |
| `components/ibiz-next-vue3/src/control/search-bar/filter-tree/filter-tree.scss` | `d8248a045e123c03041dfa7b210fa6639c5ea5e585017d552b0dc33b01eccd07` |
| `tests/mobile-filter-20261203.test.mjs` | `f299594cffd9e7f58e6296b92bdb6dacc3d896349f1bea1ec0130bbcda3dec1f` |

精确差异相对 `5f5b5c4b`：search-bar +20/-1、SCSS +101/-1、
新测试 +453/-0。私有 `source.private.patch` SHA-256：
`7899fdd5b233ed5c5748dd20ce22bac55d389857cd673c34dc8988345830fd79`。
`final-summary.private.json` SHA-256：
`36def19ee8bff4da60ce96491f9e1393aaccf305346c0a9d2d514a0418508cdb`。
脱敏记录列出关键 receipt 哈希，原业务数据/截图保持旧私有目录。

## 待决策/阻塞

源文件已冻结给协调者审查；没有 stage/commit/push。
后续必须先有明确提交及真实运行产物方案与排期，再自然加载该 source 修复，
核对 served bytes，验证 393px margin、真实长 nested/PQL/footer、
zh/en 及桌面/刷新/深链接；DPR 3 输入/捕获保真问题仍独立。
现有共享 dist 没有本轮修复，不能用旧 dist 验收，也不在本任务构建/覆盖它。
共享分页运行字节、产品计数器边界、非空数据 suffix 和完整业务流程仍待验。
本轮没有 build/install/download、source-server/browser/JVM、DB/seed/roles/
counter/reload、shared operation 或旧报告修改，不关闭父项。
