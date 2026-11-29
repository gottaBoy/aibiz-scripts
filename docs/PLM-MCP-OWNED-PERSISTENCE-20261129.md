# MCP 自有数据库持久化演练

日期：2026-11-29。本轮在自有宿主进程中执行真实 MySQL 写入与恢复，
区别于上一任务的内存持久化边界；不代表共享运行版或整栈验收通过。

## 手册要求

保留完整 MCP 能力及初始化写入，不关闭 utility 或隐藏其副作用。
不创建 Docker 容器、不拉取镜像、不下载或安装依赖，不写共享数据库、
schema、缓存、模型或配置，不重启共享服务。旧工具及封存回执只读。
凭据、物理 schema、行主键、原始 SQL/响应和进程信息只保留在私有目录。

## 本地实现观察

本机三个标准路径均无 mysqld；现有 aibiz MySQL 5.7.41 ARM64 容器中的
二进制、动态加载器、所需库及 share 文件可通过只读 `docker cp` 使用。
源容器 ID/镜像严格匹配上一任务封存输入，复制前核算大小，复制后校验版本、
大小及关键字节哈希。未使用其他项目资源。

普通 `unshare` 的 uid_map 写入被拒绝，用户服务直接创建挂载命名空间也
不可用；本机 `bwrap` 可建立独立 user/mount/network/PID 命名空间。
工具将整个演练放在独占用户 systemd cgroup 内，内存硬上限 512 MiB、
swap 为零；宿主根只读，仅指定私有输出可写，临时 datadir 位于
768 MiB 的有界 tmpfs。复制输入预算 96 MiB、保留输出预算 32 MiB，
与 tmpfs 合计 896 MiB，低于 1 GiB。

启动使用 `--no-defaults`、`--skip-networking`、独立 socket/datadir/pid/log/
tmp/secure-file 目录；网络命名空间无共享服务入口。Connector/J 的专用
Unix socket 工厂拒绝其他 host/port、其他路径和不符的 socket 所有者，
不提供 TLS/TCP 回退。连接后再次核对 MySQL 返回的 socket、datadir、
pid_file、skip_networking、schema、版本及真实 PID。

模型与插件来自上一任务封存的 r7，依赖及 JDK 字节也校验封存清单。
本轮只读复核两张当前物理表的完整元数据，以及大小写、SQL 模式和索引
前缀条件；自有库恢复 `AI_TOOL` 的 23 列与 `AI_AGENT_TOOL_REL` 的
8 列、主键和其余索引，并从 information_schema 逐项读回核对。
原始业务行未复制，使用自有合成行，包括 NULL、中文、emoji、组合字符、
引号、反斜线和换行。

真实调用链为：未改动模型插件的 public install/uninstall ->
原生 DTO rawSelect/reload、create dispatch、sysUpdate/rawRemove ->
真实 `SysDBPersistentAdapter` 列映射 -> 自有参数绑定 JDBC 边界 ->
MySQL。创建主键由原生 GUID 生成器产生；当前物理 ID 是 varchar 主键，
并非数据库自增列。审计字段由真实持久化适配器填充。

事务由真实 Spring `DataSourceTransactionManager` 和 `TransactionTemplate`
执行；第二条独立 JDBC 连接读取全部列的二进制 hex，核对已提交状态。
DBDataService/完整行为前后置管线、生产事务配置、权限及外部同步被明确
留在边界外；固定的自有 base URL 与基础设施替身不构成 MCP 端点验收。
原生生命周期钩子本身及 create/update/remove 写入均保留。

## 当前版本验收证据

最终执行：`2026-11-29T13:49:12.761Z` 至 `2026-11-29T13:49:21.837Z`，
私有目录 `.artifacts/plm-mcp-owned-20261129-r8/`，状态
`PASS-OWNED-MYSQL-NATIVE-MCP-PERSISTENCE`。旧/default 与候选/FALSE
各 23 个场景，共 46 个；两者的插件/框架 class 输入相同，配置差异由
上轮真实 Binder 回执约束，本轮不启动两个完整 provider 应用。
对照比较操作、安装标记、异常和提交结果；随机 GUID/时间戳不要求跨轮相等。

| 场景 | 旧/候选真实数据库结果 |
| --- | --- |
| 缺行创建 | 原生 GUID、审计字段和 MCP 字段实际入库；其他 NULL 列保留；同对象及新对象重复安装不重复创建 |
| ACTIVE=1/非零 | 只读选择，不更新 |
| ACTIVE=0/NULL | 原生 sysUpdate 激活，同一主键及其余完整列不变 |
| 单体卸载/主系统卸载 | 前者只读，后者设置 ACTIVE=0；均不删除工具行 |
| 重复 tag | 真实数据库允许重复；原生仍 limit-one；恢复合同要求唯一选择，未虚构唯一约束 |
| create/update/remove SQL 前失败 | 事务回滚，独立连接确认原行/缺行状态不变 |
| DML 后、提交前失败 | 真实 DML 已执行，随后真实回滚；独立连接确认无持久化残留 |
| 提交后失败 | 独立连接确认变更保留；异常不等于未写入；安装重试不产生第二条工具行 |
| 卸载失败及重试 | 框架吞并记录异常，installed 保持 true；重试可再次 update，成功后 installed=false，再次调用无写入 |
| 新建行恢复 | 锁定并核对完整 expected-after、唯一行及无引用，只按捕获 ID 调用原生 rawRemove；结果恢复为缺行 |
| 已有行恢复 | 同样条件核对后，原生 sysUpdate 恢复全部 23 列，包括 NULL；全部列 hex 与原始快照一致 |
| 重复恢复/并发改行/已有引用 | 条件不满足即拒绝，独立读回无新增恢复副作用；未按 tag 删除、未覆盖已改行 |

内核 cgroup `memory.peak` 为 **352,804,864 bytes**，低于硬上限；
运行时目录 **55,646,159 bytes**，复制输入 **42,650,936 bytes**。
私有清理回执确认 mysqld 正常退出（code=0），独占 unit 无 MainPID，
datadir/socket 等临时内容及复制二进制均已移除，宿主 runtime 目录为空。
保留的是约 2 MiB 的私有证据及最后的清单/报告。

共享 MySQL 的启动时间、重启计数和配置哈希前后相同；共享写入为零。
未 stage、commit 或 push，未修改上一任务工具/回执。r1-r4 保留为前置/
工具失败证据，r5-r7 是逐步补强期间的通过回执；本次结论只绑定最终 r8。

- 最终报告 SHA-256：
  `f7d695b9fafd14cdba2f56ec3b8bcf8880aacb5544a1bff86727a42e2fc54fc1`
- 输入/输出清单 SHA-256：
  `a5140b8c53de0a0bda5d61850e2b1c7c1a3d799f3f157ad4ed61722ac8f72901`
- 执行脚本 SHA-256：
  `2bdc32eb3d226cb2d90eed4aab892140bd32b735d37e5c1706ea213188313ca3`
- 测试源码 SHA-256：
  `8b7678b8ea195288ba891149ab90006923a4223f79d4e4a1423f9c3d28cb0359`

可重放命令使用尚不存在的独占输出目录，原输出不会覆盖：

```sh
node scripts/rehearse-owned-mcp-persistence.mjs \
  --output .artifacts/plm-mcp-owned-20261129-next
MCP_OWNED_REPORT=.artifacts/plm-mcp-owned-20261129-r8/report.private.json \
  node --test scripts/tests/rehearse-owned-mcp-persistence.test.mjs
node --test scripts/tests/plm-manual-reference.test.mjs
```

已执行定向测试 5/5（含真实私有回执校验，零跳过），手册契约 10/10。
77 个封存文件的哈希和私有权限、当前脚本/测试源码、旧 r7 回执哈希
均复核通过；r1-r8 的复制二进制和临时数据均已清理，无残留自有 MySQL
进程。`git diff --check` 及三个新增文件的空白检查通过。
默认不提供私有回执路径时，该回执测试显式跳过；普通测试不自行启动数据库。
未运行整套容器测试。

## 待决策/阻塞

已完成自有 MySQL 的实际持久化、事务和精确条件恢复，不再以单纯内存
持久化替身表示这些结果。完整系统初始化、DBDataService 的生产执行链、
生产事务配置、外部同步、MCP 传输端点及权限仍未验收。

引用拒绝与并发改行测试是串行冲突场景；不证明共享环境中并发插入引用
与恢复之间的原子安全。共享操作仍需独占业务窗口和重新核对的范围。

下一步是在同等隔离中审查并接入完整行为管线/实际 DBDataService 与生产
事务入口，再补齐其余 startup hooks 及可隔离的同步回执。外部依赖若不能
可靠隔离，继续保留未验；本报告不授权共享 reload/restart 或配置发布。
