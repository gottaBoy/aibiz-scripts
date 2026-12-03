# L01 客户列表响应式与分页

结果：**SOURCE_READY_NATIVE_VALIDATION_PENDING**。报告名沿用任务指定的
20261203；本轮只做源码、轻量组件及 CSS 计算测试，没有新的浏览器验收，
不关闭 L01/L02/B01。此前加载生命周期报告/记录保持冻结。

## 手册要求

中英文标题、搜索、动作与分页应可读、可操作，保留原权限、ID、数据及正常控件。
不得通过隐藏功能、DOM 文案替换、强制点击或控制器/Store 注入掩盖问题。
源码测试不替代实际普通账号的手机、桌面、刷新及深链接验收。

## 本地实现观察

### 客户响应式布局

基线为 `plm-web@c418e2a431b177c3ece40a9cc2bed1365d3cd601`。
真实 `customer-all-grid-view.ts` 把标题、搜索与 toolbar 放在可收缩的 FLEX 列中；
既有 `list-toolbar.css` 手机规则只覆盖 product/project/library/space 四个列表。
共享 caption 样式有 nowrap/ellipsis，搜索默认宽度为 220px，
toolbar item 的 overflow:hidden 会在压缩后裁掉动作文字。

最终只修改应用 `src/runtime/list-toolbar.css`：

- 将 customer 加入已有七条列表规则；原四列表的七组属性声明完整保留。
- 仅 customer 新增 toolbar 行换行/间距、搜索和动作分行、完整标题换行、
  可伸展搜索框、动作不裁切，以及输入/筛选/动作的 44px 最小高度。
- 保留原生动作、搜索及筛选，不改字号/字体、不隐藏功能。
  原四列表、桌面及无关视图不获得这些新增 sizing 属性。

首版曾把新增 sizing 施加到五个列表；协调者审查后收窄为上述 customer-only。
首版私有补丁仍在 r1，明确被 r2 取代，没有覆写成最终通过证据。
既有 `tools/tests/list-toolbar.test.mjs` 的“每条规则必须包含四个列表”
断言与 customer-only 新规则冲突；在明确获得该文件独占授权后，
改为核对七组原声明、新规则 customer 范围、media/import/no-important 等保护。
新测试仍保留计算后的原四列表 before/after 基线比较，没有弱化为只检查字符串。

### 共享分页

协调者扩展独占范围后修复真正的来源：
`ibiz-app-hub/components/ibiz-next-vue3/src/common/pagination/pagination.tsx`。
原 range 按 page/size 计算而不看 total，因此 total=0 显示 1-20；
原 `component.pagination.display/piece/total/pieceData` 分段拼接产生
“Display 1-20 Piece，Total 0 Piece of data”。

新增 colocated `pagination-range.ts` 仅计算显示范围，不改 props 或数据：
0 条或非法 size 显示 0-0，末页收敛到 total；
越过实际末页显示 0-0，不假装已经导航到末页。
负数、非有限数、分数及超出安全整数的输入做有限非负显示处理。
当前页、每页数量、totalPages、API 数据与权限不被重写。

通过既有 `ibiz.i18n.t(key, params)` 使用完整消息：
英文 `Showing {start}-{end} of {total}` / `Total: {total}`，
中文 `显示 {start}-{end} 条，共 {total} 条数据` / `共 {total} 条数据`。
没有按语言硬编码分支，旧四个 key 保留兼容。
default/simple 模式、未知/不匹配 totalPages 的 count-only 规则、
page-count 与所有 page/page-size/refresh/input 事件保留原语义。
没有修改共享 pagination.scss 或 dist。

五个共享文件已由协调者提交为
`5f5b5c4b831e11c27a6bfefb58f070241ca29429`；
本 worker 核对提交只有这五个文件，当前字节与该提交逐一一致，仓库 clean。
协调者报告 pre-commit 自动运行了 git pull 并返回 Already up to date；
这是协调者提交的 hook 边界，本 worker 没有执行 stage/commit/push 或网络操作。

### 字体与 source-serving 边界

前轮实际 served-assets 日志证明已提供 web-theme 的 `index.min.css`，
SHA-256 为 `bb6c55a7b5950a622e24d8793cb4ecdfc579a3c28ea2bfb82a4f0b26a136c2a8`。
主题源码 `components/web-theme/src/theme/elements/index.scss` 指定
`Microsoft YaHei` 而没有通用字体 fallback；本轮没有测实际浏览器字体。
不能仅凭 serif 截图推断主题 CSS 缺失，亦没有在列表 CSS 中补全局字体来遮盖。
共享 dist 尚未包含新 pagination 源码；旧加载字节不能证明本次分页修复。
后续需协调决定 bounded runtime candidate 输入，逐项绑定源码与实际 served bytes。

## 当前版本验收证据

最终私有目录：`.artifacts/l01-customer-grid-responsive-20261203-r2/`。
r1 的 OOM、失败、初版补丁保留；r2 包含最终范围和原始负对照。

1. 响应式 6/6：新测试 5 项，加更新后的既有契约 1 项。
   使用真实客户模型结构与本地六个相关 SCSS 输入，经 Sass/PostCSS 和
   Happy DOM 计算 CSS，检查 customer 的 zh/en 控件、完整标题/特殊字符、
   桌面/无关视图、权限隐藏、七组原声明及四列表 before/after sizing。
   Happy DOM 13 不支持 `:is()`，测试用现有 selector parser 展开 AST 并规范空白；
   这是测试兼容处理，不是对产品 CSS 的变换，也没有真实布局像素证明。
2. 共享分页 21/21：真实 component 源码窄编译后调用真实 Vue VNode render、
   真实 Vue reactive/computed 和 vue-i18n，检查 default/simple、zh/en、
   0/1/partial/last/out-of-range、数值边界、未知 totalPages、
   props/导航/页大小/refresh/input 事件及 fresh/reactive renders。
   namespace/showTitle 等测试依赖被隔离，未加载真实应用控制器/服务；
   这些单元测试不能被称作原生应用验收或运行态身份注入。
3. 两个私有只读有界源码导出中的旧代码负对照，均恰有 1 项预期失败：
   原 CSS 保持 customer header 64px；原共享 component 仍显示错误的 1-20/Piece。
   使用与当前文件一致的新测试哈希；没有回退工作区源码。
4. 文档引用回归 10/10；沿用本任务 r1 已完成的同一检查回执。
   最终所有源码/测试及新报告/JSON 的 scoped whitespace 检查无诊断。

首轮 Vitest 在 Node heap=192 MiB 下 OOM，退出 134，未进入通过回执；
失败保存在 r1 `pagination-first.private.tap`，退出后未发现遗留 worker。
后改用仓库既有 Node test 模式，避免 Vite 对大依赖的处理。
早期 Sass 路径、selector/空白、跨 realm 测试夹具和旧契约失败也保留，
没有将其全部描述为产品故障或删除历史失败。
最终测量测试进程以 PID/start ticks/exe 绑定 `/proc` 当前图像，
r2 最大 VmHWM 为 **239616 KiB**，本任务 r1/r2 已测最大值为 244264 KiB；
早期 OOM 进程退出后的 RSS 无法追溯，不以成功测试的峰值替代它。
测得的测试图像均已退出；不声称测得连续任务聚合峰值。

复现命令（现有本地依赖，不安装、不下载）：

```sh
# plm-web
node --max-old-space-size=192 --test --test-concurrency=1 \
  tools/tests/customer-grid-responsive-20261203.test.mjs tools/tests/list-toolbar.test.mjs
# ibiz-app-hub
node --max-old-space-size=192 --test tests/pagination-display-20261203.test.mjs
# scripts
node --max-old-space-size=128 --test tests/plm-manual-reference.test.mjs
```

精确 scoped patch：r2 `plm-web.private.patch` SHA-256
`c0ec17594c91e0aff7d0d975c0598b83be75efc73916945feb1b13ff3cb41059`；
`ibiz-app-hub.private.patch` SHA-256
`53503204f3651e5377a6a6e11a1f6525e56b6384b0f335185b91a406211b809a`。
最终清单 `final-summary.private.json` SHA-256：
`23962dcf787de81126d2f30335439364c6fe1e49be68ae2af3155728b9f5f9c7`。
八个源码/测试文件哈希及主要原始回执哈希见对应脱敏 JSON。

## 待决策/阻塞

本轮没有启动 source-server/browser/JVM，没有 build/install/download、
共享服务 reload、counter 调用、DB/seed/SQL/grant 或账号变更。
应用 CSS 候选仍待协调者提交；浏览器/server 继续受调度门禁约束。
共享分页虽已提交，仍需证明实际运行包加载了新源码，再按原普通账号路径
验证 393px customer 标题/search/New/actions、分页、zh/en、刷新及深链接。
还需实际宽桌面和非空合法客户/工时数据验证人数/天数 suffix 与完整流程；
产品计数器边界保持关闭。没有用新源码单测关闭旧浏览器或业务缺口。
