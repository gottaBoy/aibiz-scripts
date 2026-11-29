# L03 DTO 运行候选与严格 HTTP 门槛

检查点：2026-11-29，America/Los_Angeles。本轮只新增 scripts 工具、测试和脱敏记录，
没有修改后端源码、共享输入、数据库、缓存、配置或服务生命周期，没有 stage/commit/push。

## 手册要求

遵循 [工作区规则](manual/WORKSPACE-AGENTS.md) 及
[手册入口](manual/README.md)。API Reference 是独立能力，开放对象结构、
源码编译和本地类执行均不能代替真实账号、持久化、授权、双语及清理验收。
动态键和本轮合成值不补充权威字段、类型、nullable 或校验声明，不关闭 L03。

## 本地实现观察

既有真实失败仍为：

| 原生请求 | 保留的 HTTP 结果 | 已有源码缺口 |
| --- | --- | --- |
| `GET /view_theme_settings/{owned-id}` | 200，`theme_model` 保留 Unicode，缺少 `search_conds` | FillSearchConds 直接执行脚本后没有委派原生 END |
| `POST /products/{product-id}/ideas/{owned-id}/get_customer_score` | 200，正文 0 字节 | GetCustomerScore 没有进入返回 `result` 的 END |
| 精确自有主题删除后 `GET /view_theme_settings/{owned-id}` | 500；平台映射目标 GET 为 404 | 映射 catch 将目标 INVALIDDATA 包装成 INTERNALERROR |

旧 HTTP 摘要 `.artifacts/current-open-dto-api-20261129-r1/summary.private.json`
SHA-256 为 `f840039d2cb7cf06fe69656f1ead002a84258781199444cef0ac38bbc8860f8a`；
未重写或提升为通过。旧失败的清理核对只证明精确自有资源已不存在。

上述三个生产修复此前已存在于当前源码，详见
[返回合同](L03-RUNTIME-CONTRACT-20261126.md)、
[mapped Get 修复](L03-MAPPED-GET-MISSING-KEY-20261129.md) 和
[既有组合候选](PLM-SOURCE-FIXES-PROVIDER-20261129.md)。本轮不重复改写。

新增 `prepare-l03-dto-runtime-candidate.mjs` 锁定 24 个真实模型/源码输入，
核对实际 API/action 返回 DTO、系统 `Usr1014979662DTO`、DYNAMODEL、
`search_conds` 的对象数组语义、after-Get、映射及两个精确逻辑图。
`listMap=true`、系统 DTO/返回类型/END 改变、源码缺失或哈希漂移均拒绝。
两个开放 DTO 仍没有具名字段声明。

默认模式只在新的私有目录导出四个已审修复源及完整输入快照，不生成 provider、
不修改原源。`--native` 重放已有三个原生检查器，并将当前
`MethodHandlerBase.java` 以 `javac --release 11 -proc:none -implicit:none`
和空 sourcepath 编译后执行真实 `sendBack`；其输出与封存 sender 独立对照。
Servlet 只采用内存输出接收器，不创建监听端口或执行业务控制器。

新增响应检查函数只检查传入的实际状态/正文，拒绝空正文、null/数组冒充对象、
空嵌套列表冒充非空夹具、丢失 null、Unicode 归一化变化、非法 UTF-8，
以及错误的 HTTP/native code 配对。原生错误正文键为 `code`，不是 `status`。

## 当前版本验收证据

```sh
node --test scripts/tests/prepare-l03-dto-runtime-candidate.test.mjs \
  scripts/tests/prepare-l03-dto-runtime-native.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
node --test plm-e2e/config-tests/current-open-dto-api.test.mjs
node scripts/prepare-l03-dto-runtime-candidate.mjs \
  --output .artifacts/l03-dto-runtime-<fresh-run> --native
```

前两条本轮结果分别为 18/18 和 5/5；第三条是独立复现入口，必须使用新目录。
源码测试的临时副本不需要私有回执；native 测试明确需要本机已封存 JDK、
provider 和依赖，不在缺少输入时跳过或下载替代。

| 实际类执行 | 本轮结果与边界 |
| --- | --- |
| 评分旧/当前源和原生 END | 4 个控制分支；旧默认路径 null，当前均返回同一 DTO，计算值保持 |
| FillSearchConds 旧/当前源 | 旧源不返回，当前进入 `RAWSFCODE1 -> END1`；实际反序列化及 typed nested DTO 通过 |
| 原生 mapped Get/error handler | 21 场景的四组映射/handler 对照；目标 missing 404/code 3，明确 denial 403/code 2，其他错误保持 500/code 1 |
| 封存/当前源码 sender | null 均为 0 字节；空开放 DTO 均为 `{}`；合成评分 86 字节、两项嵌套 DTO 156 字节 |
| Unicode/null | 中文、补充平面字符、组合字符、引号、反斜线、换行与显式 null 保持；错误 message 也保持 |

评分/填充使用各自既有封存 488 依赖，mapped Get/sender 使用精确封存 provider
解出的 488 依赖。DTO 类从该 provider 的 plm-core 模块加载，sender 和 handler
从本次编译目录加载；这些是分别执行的原生边界，不是同一完整业务 action/HTTP。

最终回执：
`.artifacts/l03-dto-runtime-tests-2214458dd0cf/report.private.json`，
SHA-256 `4867c45df06226a6de8a1bbf369cb58e983f2fa01158419f7585720fac58a184`。
状态为 `PREPARED-NATIVE-DTO-AND-RESPONSE-VERIFIED-NOT-HTTP`；
24 个源输入前后稳定，编译 sender class 为
`cefb4775d674889d87c676f53ac74f8663cb106f3543e6e798dc1f4adbc3f9b1`。

最终回执捕获的 preparer 与当前源码均为
`27111d7457d45343d61637557d302c1039bd4db088746a1b5e9e4e02908dd869`。
首次新探针错误使用正文 `status` 键的失败，以及编辑期间并行启动而触发源码漂移
守卫的失败，均保留私有，未覆盖。后者正确拒绝变化输入，不属于业务运行缺陷。

观察到的仓库 HEAD：scripts `76cd3ba102b2deb5bfc7d83099a8d41955b1d4a2`，
PLM `cbde1141ea74f963fb44643114a2d541b635bceb`，
backend `8f8a82dc6b8f94033d6128d60856fa64b7f91e34`，
service hub `e2c37b7f7cbf0e239931aab6c3fb6a7009c39dea`，
E2E `256b00eec47fc0ab512bfb0ae1d1eb28dab000f8`。
候选工作区源码另以完整哈希绑定；其他 agent 的脏文件保持原样。
脱敏索引见 `scripts/records/l03-dto-runtime-20261129.json`。

## 待决策/阻塞

当前共享输入尚未由本轮发布，真实旧失败继续有效。此任务禁止共享写入及容器
生命周期操作，因此没有重新登录、创建业务夹具或运行 HTTP 写入流程。
既有候选发布还需启动钩子、完整模型/挂载、回滚输入和授权窗口的独立审查；
不能通过重启、配置替换或把空正文改成 `{}` 绕过。

发布到已授权环境后，先正常登录并提供当前私有凭据、当前文档 release set/hash、
合法自有 product fixture/hash，以及同目录真实只读接收者凭据。导出对应
`PLM_CURRENT_PRODUCT_CREDENTIALS`、`PLM_CURRENT_API_DOCUMENTATION_INPUTS`、
`PLM_CURRENT_API_DOCUMENTATION_INPUTS_SHA256`、
`PLM_CURRENT_OPEN_DTO_API_PRODUCT_FIXTURE`、
`PLM_CURRENT_OPEN_DTO_API_PRODUCT_FIXTURE_SHA256` 后，从 `plm-e2e` 执行：

```sh
PLM_CURRENT_OPEN_DTO_API_ARTIFACT_DIR="$PWD/../.artifacts/current-open-dto-api-<fresh-run>" \
  ./node_modules/.bin/playwright test --config playwright.current-open-dto-api.config.ts \
  current-open-dto-api.spec.ts --workers=1 --retries=0
```

该现有命令包含真实 UI 创建需求、主题 Create/Get、评分 POST、精确 Delete/Get-404
及持久化/通知/资产清理核对；它会写入明确自有业务夹具，本轮未执行。
目前只覆盖 zh-CN 桌面和空客户关联分支，仍需后续非空评分、英文/移动端、
完整角色拒绝及无副作用验收。不能把 runner 的配置契约 5/5 当 HTTP 通过。
