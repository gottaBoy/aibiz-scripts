# A02/A03 当前运行门槛只读审计

状态：**审计完成，A02/A03 均保持 BLOCKED**。文件名沿用派发的 2026-11-30 检查点；本轮用户所在 America/Los_Angeles 日期为 2026-11-29，机器为 UTC+08:00。机器可读记录的 `generatedAt` 是真实 UTC 观察时间，不将文件名当执行时间。

仅新增本任务四个文件；未修改已有授权脚本、Java 源码、其他仓库或 Docker 配置。没有网络请求、Docker 命令、共享数据库/cache/broker 写入、服务重启、部署、commit 或 push。

## 手册要求

`manual/ADMIN-INTEGRATION-METRICS.md` 要求组织和对象权限边界、角色变更后的 UI/直接 API 复核及无权操作拒绝。原生 Modeling、后台能力、操作会话与事务是独立平台能力；手册与源码单测不能关闭其运行验收。任务检查点 `ALL-TASKS-20261111.md` 中 A02/A03 保持 BLOCKED，本轮不修改总表。

## 本地实现观察

审计入口：`scripts/a02-a03-current-gate-audit.mjs`。只读扫描维护仓库 `ibiz-service-hub/libs/**/src/main/java/**/*.java`，屏蔽注释、字符串、字符和文本块，保留调用行号，同时识别静态导入候选与方法引用。它不是 Java 语义调用图，不覆盖反射、二进制插件、外部仓库、生成类或运行时可达性。

扫描 13,110 个 Java 文件，记录 134 个词法调用点，其中 7 个在 ActionSessionManager 自身；外部为 25 个文件、127 个点。记录中的 `callers.occurrences` 含逐项路径/行号/API，`callerBindings` 含对应文件哈希，`sourceInventorySha256` 绑定完整扫描输入。

| API/消费者 | 管理器以外的调用点 | 当前意义 |
| --- | ---: | --- |
| `openSession` / `closeSession` | 33 / 57 | 8 个文件仍保留旧式会话配对，不能把新增嵌套 API 当全部迁移 |
| `execute` | 26 | 旧式事务执行入口，须逐个核对所有权/异常/回调 |
| `executeSession` | 2 | `SysBackendTaskRuntimeBase`、`ModelServerSysUtilRuntimeBase` |
| 显式 open/close/executeNestedSession | 0 | 其他生产文件没有直接调用；两个 owned 入口经管理器内部委派 |
| `clearThreadState` | 2 | 都在 AuthorizationFilter，覆盖请求进入与 finally |
| `beginTrans` / `rollbackTrans` | 1 / 1 | 手动事务仍需独立生命周期合同 |
| `PSDevSysUserHolder.peek` | 5 | 身份绑定不等于同身份授权刷新；其余 push/poll/clear 无直接维护源码调用 |

8 个旧式 open 文件为 cloud `DataEntityRuntime`、`ServiceSystemRuntimeBase`，modeling `DataEntityRuntimeBase`，plugin-ai `DefaultSysAIFactoryRuntimeBase`、`OpenAIAdapterBase`，plugin-util `PSDEDQSQLCodeGenEngine`，runtime 下 `central/dataentity/DataEntityRuntime`、`runtime/dataentity/DataEntityRuntimeBase`。这里只列迁移审查边界，不直接判定每个配对有缺陷。

5 个 raw holder 读取文件为 `SystemAccessManagerBase`、`ModelSysDBSchemeRuntimeBase`、`V5CoreAPIClientRuntimeBase`、`PSDevSlnSysIdHolder`、`ModelServerSysUtilRuntimeBase`。manager 对有认证 holder 重走当前 SYS 授权；无认证 holder 保留 scope 能力，其他 raw consumer 的调用前置、发行/撤销与清理所有权仍待独立证明。

当前 manager 不再把 token JSON 解码或 ActionSession 参数作为 grant 权威；中心身份、SYS/SLN 目标、owner/admin/grants 重新解析。WXMP 无成员兜底要求非空且同中心，但仍读取平台 EmployeeContext/角色接口，未建立权威角色失效协议。旧 `openSession` 仍幂等，显式子回调延迟依赖父 `isInTransaction()`，不是 Spring 外部/手动事务的完整结果合同。

## 当前版本验收证据

本轮重新读取并核对三份历史私有回执，不执行其中任何命令，不发布私有请求、账号或业务内容：

| 历史回执 | SHA-256 | 与当前输入比对 |
| --- | --- | --- |
| `authorization-closeout-20261123-r5/report.private.json` | `eb6e65a10738e3d32348b12803fb89c337046e259910d73bcab326f58aa10957` | 52 项中 AuthorizationFilter 已变化，不能称本版本完整回归 |
| `authorization-closeout-20261130-r12/report.private.json` | `d8d232394273921d47e99c496cdd268b58e6adb5cc47acc3084e696b23962503` | 52/52 当前输入匹配；历史编译/测试 exit 0，44 套件，393/393 |
| `authorization-servlet-20261130-r6/report.private.json` | `3989e87af214a268c3ab4e14717156360ff0d93ca096bca64fd267d8de77cdca` | 6/6 当前输入匹配；历史有界 Tomcat/Spring REQUEST/ASYNC/ERROR、0 状态泄漏、16 rollback 回调 |

路径均位于 `.artifacts/`。393 的数量来自已独立计算哈希的历史 JUnit 控制台汇总，并非结构化 testcase XML；本轮未重跑 393 项。历史编译依赖旧 supporting classes，不是 clean reactor。Servlet 回执真实执行于 `2026-11-29T17:33:56.923Z` 至 `17:34:00.515Z`；其 `realIdentityAuthorization`、业务 HTTP、完整 A03 均为 false。历史记录清理完成，本轮未重新检查进程/cgroup，不声称旧环境现在仍在运行。

历史矛盾明确保留：11 月 14 日旧缓存早返回描述不再代表当前源码；11 月 23 日“未启动 Servlet”只描述当轮，不能抹去较新的有界 Servlet 证据。新证据也不能提升为完整原生业务验收。

本轮定向验证：

```sh
node --test scripts/tests/a02-a03-current-gate-audit.test.mjs
node --test scripts/tests/plm-manual-reference.test.mjs
git -C scripts diff --check
node scripts/a02-a03-current-gate-audit.mjs
```

新测试 **4/4**、manual-reference **10/10**，零失败、零跳过；差异检查通过。审计 CLI 只向 stdout 输出 JSON，拒绝 action/output 参数；缺失或篡改历史回执不产生当前输入通过结论。记录绑定本轮工具/测试、当前 9 个核心生产输入、44 个 Java 测试源码与全部 caller 文件哈希。

### 已锁定的未修复缺陷

`A03-AFTERCOMMIT-OUTCOME`：Spring REQUIRES_NEW 已提交数据库，随后 Spring `afterCommit` observer 抛错，`TransactionalUtil` 正确保留原异常、不二次 rollback；但 `ActionSession.execute` 将这次异常当事务失败，调用 rollback future action。

新测试仅用已有 JDK/JAR/supporting classes，重新编译当前 `ActionSession`、`ActionSessionManager`、`TransactionalUtil` 和内嵌反例，独立连接读回测试自有内存 H2：**持久化行数 1、future rollback 1、原异常对象保留**。JVM 使用 `-Xmx256m -XX:ActiveProcessorCount=2`，单次编译/执行各限时 60 秒；finally 清除会话、shutdown H2、移除唯一临时目录，并核对生产源码未变。

这项测试通过表示缺陷成功复现，不表示生产通过。它把已有文档中的 future 结果分类缺口变成可重复反例；本轮不修生产源码，也未证明真实业务安全影响。父版本 393/393 不能覆盖这个独立反例。

## 待决策/阻塞

| 门槛 | 当前状态 | 所需证据 |
| --- | --- | --- |
| 同 token 撤权 | BLOCKED | 真实 native root/nested/internal grant 变更，原 token 下 3→1、移除/0/过期，READ/UPDATE 及 owner/admin/派生 SLN；拒绝后模型/版本/audit 持久化无副作用 |
| WXMP/后台能力 | BLOCKED | 权威角色刷新、capability 发行/撤销/到期、raw holder consumer 所有权 |
| 多节点/可见性/成本 | MISSING | 至少两个真实节点同 token，提交/回滚/副本可见性、失败源/并发操作政策、查询数与延迟 |
| 实际 caller 迁移 | PARTIAL | 逐点审查旧式配对、replacement、父恢复、原始/抑制异常、数据源/用户/future 生命周期 |
| 事务结果分类 | BLOCKED | 修复并负对照上述已提交却 rollback future 的缺陷；补外部/手动事务与异步结果合同 |
| 生命周期 | PARTIAL | 实际 native Servlet/认证/注册/代理字节，pooled identity/holder/manual transaction、异步 worker body、嵌套 ERROR |
| 实际运行字节 | MISSING | reviewed build、已加载 class、镜像/挂载/配置/模型/静态哈希，多角色/中英文/视口与自有数据清理 |

后续运行步骤需在经授权的自有环境执行。本任务没有共享写入权限，不等待共享服务，也不通过部署或构造成功 HTTP 补齐门槛。
