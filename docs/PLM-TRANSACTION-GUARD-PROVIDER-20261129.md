# PLM 生产事务 Guard 第六修复候选

日期：2026-11-29。

## 手册要求

当前 TransactionalUtil.java 的现有 guard/suppressed 修复只读使用，不改写
或还原。上一轮原生管线三文件与 r14 回执冻结。只构建私有候选及自有
MySQL 演练，不部署、重启、写共享资源、stage、commit 或 push。

## 本地实现观察

以五修复组合候选 r3 的确切字节为基线，编译当前完整 Util 源码，只允许
TransactionalUtil 与既有 TransactionContext 伴随类。额外生成类必须先
报告，不自动封包。原包和原始类复制到私有 rollback 输入。

基线报告 SHA-256：
`5e605b262c02be4c19bc90b1780bf5d1f26d56da1b89e05fc6edb1eeb134b06b`；
原 provider：
`8e6a635af635163635f79f293a3b521de48830f5a889e48272fb9b5817a92b94`。

完整源文件 SHA-256：
`e11a3a3736134604c0c1ea4777071f9811c466696564687564ad7297627803fb`。
相对 HEAD 只包含现有 completed guard、suppressed 原异常保留及末尾换行。
源码原文复制后编译，未生成替代实现、未修改工作区生产源。

从原包的 cloud-core 提取旧类验证 magic、major 和 SHA，再以原生依赖顺序、
空 sourcepath、`-proc:none -implicit:none --release 11` 编译。只产生两个
允许的类，无额外类：

| 类 | 旧 SHA-256 | 新 SHA-256 | major |
| --- | --- | --- | --- |
| TransactionalUtil | `d01b920abe74e78e69123a083e41c1b669529af895226c3de83756961f38e642` | `585b7998fdada527bb521294789cba3c5f071f0f6bee5726fffffa916f558425` | 55 -> 55 |
| TransactionalUtil$TransactionContext | `095ef73ea8481dee0d343f0e3a6a2c1ddba63dd5ef14be01d6447d7ffb663fdc` | `59ade3c2a806feb50d3b9dd6e1dc8c18f088d4db14bd56127614695ba21b6d4d` | 55 -> 55 |

内层逐项审计只允许这两个 class payload 改变；外层只允许
`BOOT-INF/lib/ibiz-cloud-core-8.1.0.584.1.jar` 改变。其余五处修复、非目标
payload、配置、classpath 顺序保持；模型没有改动。独立重复封包逐字节一致。

构建及隔离运行均受 512 MiB cgroup 约束。重复封包比对后删除重复件，
数据库 tmpfs 收紧到 256 MiB，合计磁盘预算小于 1 GiB。
编译峰值 198,332,416 bytes，封包子进程峰值 422,170,624 bytes；
首套原生回归峰值 443,727,872 bytes。均为实际 cgroup `memory.peak`。
构建时保留静态输入/输出 553,928,601 bytes，运行预留 402,653,184 bytes。
包含本轮失败诊断及独立入口目录的静态总量约 568,480,349 bytes，叠加
运行预留为 971,133,533 bytes，低于 1 GiB。超预算输入在封包/运行前拒绝。

## 当前版本验收证据

最终构建：
`.artifacts/plm-transaction-guard-provider-20261129-r3/`，
`2026-11-29T15:13:27.245Z` 至 `2026-11-29T15:13:45.369Z`。
状态 `PREPARED-SIXTH-FIX-AND-NATIVE-GUARD-REHEARSAL-VERIFIED-NOT-DEPLOYED`。

- 新 provider：273,855,786 bytes，SHA-256
  `bfddc5e6c022b8905b7a1e28c38e5ba999a5b24cdca3c871542611e3913263cd`
- 构建报告 SHA-256：
  `e551e86accffee81336856a23c4df1d66095b1753fb1da2f024c53ce239a4aab`
- 不可覆盖的包输入报告 SHA-256：
  `a472ffe714db38a8e6792e70795a17f75ec60fd2ce6a592f233c78c52c3378d9`
- 构建封存清单 SHA-256：
  `75060d39fceeab17eb504fe7ee16e1eeb4f00b4260f2605e7c585816b0598a47`
- 执行脚本 SHA-256：
  `f92206ef918f0d83f392f9ae5888221a3c31a7f1f70ee9ff050612839bff70f6`
- 测试源码 SHA-256：
  `0950a87b4c1cc9fdeb6758f8f9fd832a62a8321fc9b92c1368a66d2457f0af86`

原五修复 provider、原 cloud-core 和两个原 class 均实际复制到 `rollback/`
并封存；不是仅保留路径。回滚输入及新候选保持私有，未替换共享运行文件。

按精确 SHA 受控派生 r14 完整原生管线，使用新包中的实际 Util class，
保留 native DBDataService、RTCode/prod、AiToolDTO、原生 CRUD/恢复：
两配置各 23 场景，共 46 场景通过。另有每配置三项、共六项真实数据库
事务控制；独立连接读回完整列。

| 控制 | 新包结果 |
| --- | --- |
| Create 提交成功后注入异常 | 保留 `JDBC commit failed` 及原 `owned create-after-commit` cause；行已提交，未被 completed 回滚错误覆盖 |
| 未完成事务中抛出原异常 | 原异常对象引用不变，rollback 一次，独立读回无残留，suppressed=0 |
| 实际 rollback 返回处抛错 | 原异常对象引用不变，rollback 故障以 suppressed 附着，数量=1；数据库已执行的回滚读回不回退 |
| completed 事务异常 | 已提交变更保留，原 cause 链保留，completed status 不再 rollback |
| sysUpdate SQL 后异常 | UNKNOWN/autocommit 语义保持，变更仍保留；没有擅自套 REQUIRED |
| 条件恢复/重试 | 原生 sysUpdate/rawRemove、完整列比较、唯一 ID/引用条件和重复恢复拒绝均保持 |

六项附加控制中的“提交异常”检查原 cause 链；仅两种回滚控制检查
`caught.is(original)`。提交控制里预先创建但未抛出的 marker 对象不是提交
异常，因此其 identity=false 不是失败。

旧 r14 回执 SHA-256
`268ec016026ce46279b0bcc220da8ed7e0fd1f722d381cb6062490773e8ca0cf`
保持不变，继续作为异常覆盖负控。新包没有伪造旧负控为通过。

独立入口计数复核见
[PLM-MCP-TRANSACTION-GUARD-20261129.md](PLM-MCP-TRANSACTION-GUARD-20261129.md)：
它复用同一包，不再复制 JAR，直接观察真实 PlatformTransactionManager
调用，排除只凭 JDBC rollback 日志作结论。

首轮锚点歧义、次轮 60 秒命令上限退出均记为失败；保留源码、命令及退出/
清理诊断，删除失败轮可重建大包以控制总磁盘。第三轮采用有界异常图、
阶段记录及 160 MiB JVM 堆/90 秒命令上限，仍保留 512 MiB 硬内存上限。
最终自有 MySQL、unit、datadir、socket 和复制二进制均清理。

```sh
node scripts/prepare-plm-transaction-guard-provider.mjs \
  --output .artifacts/plm-transaction-guard-provider-20261129-next
PLM_TRANSACTION_GUARD_REPORT=.artifacts/plm-transaction-guard-provider-20261129-r3/report.private.json \
  node --test scripts/tests/prepare-plm-transaction-guard-provider.test.mjs
```

输出目录不可覆盖。构建测试 6/6、复用归档契约 2/2、独立入口测试 2/2、
手册契约 10/10，共 20 项零跳过通过；普通测试不自行启动数据库。
最终复核三层清单共 223 条记录的哈希与私有权限、当前源码及冻结 r14
输入均通过；无自有进程/临时数据残留，六个新增文件及 tracked diff
的空白检查通过。

完整轻量检查命令：

```sh
PLM_TRANSACTION_GUARD_REPORT=.artifacts/plm-transaction-guard-provider-20261129-r3/report.private.json \
MCP_TRANSACTION_GUARD_REPORT=.artifacts/plm-mcp-owned-native-txg-20261129-r1/report.private.json \
  node --test scripts/tests/prepare-plm-transaction-guard-provider.test.mjs \
  scripts/tests/prepare-plm-source-fixes-provider.test.mjs \
  scripts/tests/rehearse-owned-mcp-transaction-guard.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
```

## 待决策/阻塞

不改变 MCP sysUpdate UNKNOWN/autocommit 策略。完整 Hub、跨角色权限、
外部同步、MCP 端点及共享切换仍需独立验收。
事务故障是自有数据库上的受控注入，不声称真实断链后提交/回滚结果也已
完全判定。下一步由协调端审查第六修复源码、组合包及回滚输入，再决定
后续受授权验证；本工具不自动部署或进行共享生命周期切换。
