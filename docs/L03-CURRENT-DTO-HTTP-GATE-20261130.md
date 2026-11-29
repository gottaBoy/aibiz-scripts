# L03 当前 DTO 源码与 HTTP 门槛

观察时间：2026-11-29，America/Los_Angeles；UTC 为
`2026-11-29T23:04:56.293Z`。文件名 `20261130` 沿用派发批次标签，
不表示已执行未来日期的验收。本次只新增派发限定的四个 scripts 文件。

## 手册要求

依据 [工作区规则](manual/WORKSPACE-AGENTS.md)、
[手册入口](manual/README.md) 和 [已有 DTO 候选边界](L03-DTO-RUNTIME-CANDIDATE-20261129.md)，
API Reference 是手册外独立能力。开放对象不补充具名字段、类型、nullable 或权限声明。
源码、类执行、候选归档、空正文 HTTP 200 和历史回执都不关闭 L03。
实际验收仍需正常账号、持久化读回、中英文、桌面/移动端、角色拒绝及精确清理。

## 本地实现观察

新增 `l03-current-dto-http-gate.mjs` 是只读检查器。它只读文件并运行
Git `rev-parse/show`，没有网络请求、构建、服务转换、数据库或发布入口。
24 项输入分别绑定其独立仓库当前 HEAD 的已提交字节，执行前后复核输入及 HEAD。
不要求其他工作区文件干净；被检查路径的未提交漂移、符号链接或硬链接均拒绝。

观察到的 HEAD：

| 仓库 | HEAD |
| --- | --- |
| `plm/backend` | `8f8a82dc6b8f94033d6128d60856fa64b7f91e34` |
| `plm` | `cbde1141ea74f963fb44643114a2d541b635bceb` |
| `ibiz-service-hub` | `9d6a84cbe18bf6706f80e0aaaf1bdfbccca225b9` |

复用精确来源检查，核对 FillSearchConds 的 `RAWSFCODE1 -> END1 -> Default`、
客户评分的 `END1 -> result`、权威嵌入/独立逻辑一致性、ServiceAPI/action 返回类型、
两个空 generated DTO、父 DTO、GroovyDTO、EntityDTO、DTOS mapper、sender、
mapped Get 及 handler。源码已包含已审修复，本次没有改后端或重做修复。
两个开放 DTO 的字段声明缺口保持开放。

默认模式核对三份受版本管理摘要，明确标记私有证据未重放。
`--private-evidence` 另外复核五份固定历史回执、24 份 native 输入快照、
三个 native 子回执、四份打包源快照及编译类、五修复与六修复候选 JAR、
原始 HTTP 证据，共 43 个文件，并验证其来源关系。候选 JAR 以流式哈希读取。
历史证据只证明这些封存文件仍与来源相符，不证明当前 JVM 加载或部署。

两个模式都输出 `HTTPGatePassed=false`。默认退出 0 只表示检查完成；
加 `--require-http` 明确退出 2；来源漂移、缺私有输入或未知参数退出 1。
检查器不接受任意新回执来自动提升 HTTP 结果，后续真机重放需独立审查。

## 当前版本验收证据

```sh
node scripts/l03-current-dto-http-gate.mjs
node scripts/l03-current-dto-http-gate.mjs --private-evidence --require-http
node --test scripts/tests/l03-current-dto-http-gate.test.mjs scripts/tests/prepare-l03-dto-runtime-candidate.test.mjs scripts/tests/prepare-l03-dto-runtime-native.test.mjs scripts/tests/plm-manual-reference.test.mjs
node --test plm-e2e/config-tests/current-open-dto-api.test.mjs
git -C scripts diff --check
```

本轮 L03/native/manual 测试 **26/26**，HTTP runner 配置/来源契约 **5/5**，
无跳过或取消；这 5 项不是 HTTP 业务通过。定向 native 测试约 25 秒，
使用本地封存工具链/依赖并产生自有私有输出，没有下载或启动服务。
新增八项测试包括旧生成源码、24 项输入逐项缺失、源码逐项漂移、回执替换、
重复输入、虚假发布/HTTP 标志、编译来源失配、历史失败被改写、
目标工作树漂移、链接拒绝及 CLI 非零门槛。合成 metadata 仅测试拒绝规则。
响应负控继续拒绝空正文、`{}`、数组/null、空嵌套列表及 Unicode/null 丢失。

新的 native 回执：
`.artifacts/l03-dto-runtime-tests-d7806ee4e8e9/report.private.json`，
SHA-256 `49c08a757d35bd5aa4f44b8816ab8b2687163d7ae8f30648437d49b0a63c7be0`，
状态 `PREPARED-NATIVE-DTO-AND-RESPONSE-VERIFIED-NOT-HTTP`。
原始真实 HTTP 失败回执仍为
`f840039d2cb7cf06fe69656f1ead002a84258781199444cef0ac38bbc8860f8a`，
没有重写或升级。

源码清单以按路径排序的 `{path,sha256}` 数组作无空白 JSON 编码后计算 SHA-256：
`d07ee5ad65d8db82cd4b24bf204af56628621eaa1bccf44ce88bf5aaf44c52ba`。
完整 24 项由 checker 输出，关键来源及命令结果见
[脱敏记录](../records/l03-current-dto-http-gate-20261130.json)。

## 待决策/阻塞

| 真实路径 | 保留的失败 | 仍需本版本业务证据 |
| --- | --- | --- |
| `POST /products/{product-id}/ideas/{owned-id}/get_customer_score` | 200，0 字节 | 非空 JSON 对象，两个精确输出键，空/非空客户关联分支及持久化 |
| `GET /view_theme_settings/{owned-id}` | 200，缺 `search_conds` | 非空嵌套对象数组，Unicode/显式 null，保存与重复读回 |
| 删除自有主题后 `GET /view_theme_settings/{owned-id}` | 500 | 原生 Create/Get/Delete/Get-404、404/code 3 与拒绝 403/code 2 分离 |

本任务没有共享部署或真实业务 HTTP，因此上述三项继续开放。
发布前还需真实 provider/类、完整模型、配置、挂载和启动/恢复输入审查；
发布后复用已有正常 UI/API runner，完成双语、视口、多角色、非空评分和无副作用验收。
既有 native 元数据、封存候选或本检查器不会绕过这些条件。
未运行全量 scripts 测试；未改 backend、provider、Docker、共享服务或任务矩阵；
未 stage、commit 或 push。
