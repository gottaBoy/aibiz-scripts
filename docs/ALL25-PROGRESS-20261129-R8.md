# 25 项事务异常修复与候选验证

检查点：2026-11-29，America/New_York。接续
[R7](ALL25-PROGRESS-20261129-R7.md)。完整剩余范围仍见
[25 项执行表](ALL25-EXECUTION-20261129.md)：PARTIAL 16、ACTIVE 3、
OPEN 4、BLOCKED 2，没有新增父项关单。

## 手册要求

提交后的异常不等于写入已回滚。保留原异常、真实事务状态、独立数据读回和
回滚故障证据；不能用 JDBC 日志缺少 rollback 推断事务管理器没有接到调用。
维持原生产传播语义，不将一个错误处理修复扩充为全部事务或 A03 已验收。

## 本地实现观察

已提交并 push 的窄修复为
`ibiz-service-hub@a88eaf676b53d7aad39a4886b5977d24b2936211`：
只有尚未 completed 的 TransactionStatus 才尝试 rollback；rollback 抛错
时把故障附加到原异常的 suppressed，继续抛原异常对象。
其余 ThreadLocal/manual/传播入口未修改。

第六修复封包以原五修复 provider 的确切字节为基线，完整编译已审源文件，
替换 cloud-core 中 Util 及现有 TransactionContext 两个 class，major 均保持 55。
其他模块、配置、模型、classpath 次序和非目标载荷保持；原始 provider、
cloud-core 和两个 class 有实际回滚副本。重复封包逐字节相同，没有共享发布。

协调端额外比较原包与候选包 `javap -c -p -s` 输出，归一化 constant-pool
索引和排版空白后，Util 的 24 个方法/初始化块中仅四参 execute 指令变化；
字段及签名一致。伴随类的完整反汇编一致，1 个构造方法未变。
此项是明确范围的反汇编比较，不是全应用行为等价声明。

## 当前版本验收证据

以自有真实 MySQL、原生 RTCode/prod、DTO/action、DBDataService/mapper、
ActionSession/TransactionalUtil 跑同一 46 场景，另加六项事务控制。
第二套 observer 只透明委托真实 DataSourceTransactionManager，并在
PlatformTransactionManager 接口入口记录调用，没有替换状态或事务算法。

| 条件 | 当前候选与真实数据库结果 |
| --- | --- |
| commit 成功后返回异常 | completed=true，rollback 入口 0 次；原 commit cause 保留，独立连接确认写入已提交。 |
| 未完成事务抛异常 | rollback 入口恰好 1 次，入口 completed=false；原异常对象不变、suppressed=0，独立读回无残留。 |
| rollback 完成后返回异常 | 原异常对象不变，实际注入故障以 suppressed=1 附着；数据库读回已执行回滚。未声称真实断链回滚结果总可判定。 |
| sysUpdate UNKNOWN | 仍无 REQUIRED 入口，SQL 后异常仍可能留下 autocommit 写入；此次未改变该策略。 |
| 条件恢复与重试 | 完整列、捕获 ID、唯一选择/引用条件及拒绝重复恢复保持。 |

| 私有回执 | SHA-256 |
| --- | --- |
| `plm-transaction-guard-provider-20261129-r3/report.private.json` | `e551e86accffee81336856a23c4df1d66095b1753fb1da2f024c53ce239a4aab` |
| 同目录 `package/plm-provider.candidate.private.jar` | `bfddc5e6c022b8905b7a1e28c38e5ba999a5b24cdca3c871542611e3913263cd` |
| `plm-mcp-owned-native-txg-20261129-r1/observer-report.private.json` | `4965431df8b4edc90d7c8510d7ebd33a49a7503645fad7e8215e20a4eb257211` |
| 同目录原生核心 `report.private.json` | `09a3b64e2485117986ab7ee03e0ea81f5a7550eebad24a7128bb01218b641f0b` |

协调端逐项复核三层清单共 223 条记录及私有权限、候选/回滚 provider、
当前源文件与旧 r14 负控。两个自有 unit 当前 inactive、MainPID=0，
runtime 空且复制 MySQL 二进制不存在。observer 的实际 cgroup 峰值
433,049,600 bytes，小于 512 MiB；整套静态与运行预算低于 1 GiB。
旧异常覆盖负控、首轮锚点失败和次轮超时诊断均未改成通过。

完整命令与范围见[第六修复封包](PLM-TRANSACTION-GUARD-PROVIDER-20261129.md)
及[事务入口观测](PLM-MCP-TRANSACTION-GUARD-20261129.md)。
协调端带两个真实私有回执执行构建/归档/入口/手册定向测试 20/20，无跳过；
scripts 与 service-hub 的 `git diff --check` 通过。没有重复启动数据库。
两套观测针对同一候选，不包装成新增业务能力数。

## 待决策/阻塞

本轮没有创建/重建 Docker、拉镜像、共享数据库/缓存/账号写入、
重启、reload 或部署。原生场景仍限两实体与已声明受控基础设施；
完整 Hub、跨角色权限、外部同步、MCP 传输端点和共享切换继续开放。

三个 worker 继续：完整启动钩子的实际类选择/副作用/恢复、受限管理员
自有克隆迁移与真实 HTTP、M01 维护 SQL 与结构化模型及候选生成一致性。
A01 的新源快照和真实根矩阵，以及其余全部 25 项的完整门槛保持。
