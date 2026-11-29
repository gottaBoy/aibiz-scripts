# MCP 原生数据服务隔离演练

日期：2026-11-29。原生选定实体管线演练已完成，同时复现候选事务异常
处理缺陷；`PASS` 表示预演断言与取证完成，不表示候选无缺陷或可部署。

## 手册要求

沿用上一轮的自有 MySQL、Unix socket、bwrap 和 512 MiB cgroup 隔离。
磁盘总量小于 1 GiB，不创建 Docker、不下载依赖，不写共享资源或改动
上一任务工具/r8 回执，不部署、重启、stage、commit 或 push。

## 本地实现观察

采用组合候选 `.artifacts/plm-source-fixes-provider-20261129-r3`：

- 报告 SHA-256：
  `5e605b262c02be4c19bc90b1780bf5d1f26d56da1b89e05fc6edb1eeb134b06b`
- Provider SHA-256：
  `8e6a635af635163635f79f293a3b521de48830f5a889e48272fb9b5817a92b94`

按报告依赖顺序加载 `second/` 中的包，以整包审计的 after 哈希逐包验证，
不使用当前工作区源码冒充候选字节。模型、MCP 插件和两张物理表的完整
元数据仍取自上一任务的封存输入，并重新只读核对当前表定义。

本轮真实调用链：

`PlmSysMcpServerUtilRuntime.install/uninstall` ->
服务端 cloud `DataEntityRuntime` 原生初始化/DTO/action ->
`SysDBPersistentAdapter` -> `SysDBSchemeRuntime` 原生参数构造 ->
`MybatisDbDataService` -> 随包 `DbDataMapper.xml` 与真实 mapper ->
MyBatis/Spring JDBC -> 自有 MySQL。

实际 RTCode 与 prod 开关经封存配置和真实 Spring Binder 绑定为 **true**。
原生 `RTCodeUtils`、插件工厂和服务代理参与执行，Create 输入实际为
`cn.ibizlab.plm.ai.aitool.dto.AiToolDTO`。没有手动补 GUID 或绕过
`onExecuteAction`；默认值、字段检查、格式化、翻译及前后置入口均由
原类执行。本模型 Create 为 BUILTIN，未据此外推其他实体的额外逻辑。

生产事务入口为 `ActionSessionManager` / `ActionSession` /
`TransactionalUtil`，经真实 Spring 注入独立 DataSourceTransactionManager。
没有以统一 TransactionTemplate 包装全部 MCP 写入，也没有覆写
executeInsert/executeUpdate 或用手写 DML 替代 DBDataService。
直接 JDBC 只用于自有表初始化、合成数据、独立读回、恢复前锁定/比较与
连接故障注入；MCP 及恢复写入经过上述原生数据服务。

观察到的关键差异：

| 原生路径 | 实际行为 |
| --- | --- |
| Create | 模型默认 REQUIRED；执行后 SQL 异常可回滚 |
| MCP execute + sysUpdate | 外层 UNKNOWN，不自动建立同一 REQUIRED 事务；SQL 返回后注入异常时，autocommit 写入已保留 |
| 原生 Create 默认处理 | 空名称保存为 NULL；填充 GET、空 JSON、10000 毫秒等模型默认值；Bearer 的 ENCRYPT 翻译实际参与入库 |
| 卸载失败 | native public uninstall 捕获并记录异常，installed 保持 true；重试可再次 update |
| 条件恢复 | 显式调用生产 TransactionalUtil.required，锁定、比对唯一行及全部列/引用后，原生 sysUpdate 或 rawRemove 按捕获 ID 恢复 |

## 当前版本验收证据

最终目录 `.artifacts/plm-mcp-owned-native-20261129-r14/`，
执行时间 `2026-11-29T14:44:06.545Z` 至 `2026-11-29T14:44:43.498Z`。
同一组合候选原生字节下，对 DEFAULT/FALSE 两个配置条件各跑 23 场景，
共 46 场景；这不是两个完整 provider 应用的启动对比。
跨轮对照操作、安装标记、失败与提交结果，不要求随机 GUID、时间戳和
加密输出跨轮字节相同。

原生 mapper 的 `queryData`、`insertData`、`updateData`、`removeData`
均有实际调用记录，包含 MyBatis 六参数 query 路径；加载的关键 class
来源/字节逐项与封存输入验证。独立连接按完整 23 列的二进制 hex 比较
已提交结果，避免同连接未提交状态造成假通过。

| 场景 | 真实数据库证据 |
| --- | --- |
| 缺行/ACTIVE=0/NULL/非零 | 原生创建、激活或只读，GUID 与默认值实际持久化 |
| 重复调用 | 同对象重复安装/卸载无再次调用；新对象读取已激活记录不重复创建 |
| 单体/主系统卸载 | 单体只读；主系统 deactivation；不以卸载冒充删除 |
| Create SQL 前/SQL 后异常 | REQUIRED 回滚，独立读回缺行；重试成功且不重复创建 |
| sysUpdate SQL 后异常 | 独立读回激活或卸载变更已保留，回滚标记为 false |
| 提交后异常 | 独立读回确认提交保留；异常不等于未写入 |
| 已有行恢复 | 原生 sysUpdate 恢复全部 23 列，包含 NULL/Unicode，hex 与原始合成行一致 |
| 新建行恢复 | 唯一行与引用条件满足后，原生 rawRemove 只删除捕获 ID |
| 恢复 SQL 后异常 | 显式生产 REQUIRED 事务回滚，原行保留；恢复提交后异常则已删除 |
| 已改变行/引用/重复恢复 | 条件不符即拒绝，独立读回没有新增恢复副作用 |

故意注入的 SQL/提交异常保留原生 ERROR 日志和完整异常链。mapper 加载
时的两条重复 queryData 注解注册日志表示已有随包 XML statement 优先，
并由实际 queryData 执行记录复核；未通过隐藏错误换取结果。

内核 cgroup 内存峰值 **405,372,928 bytes**，小于 512 MiB 硬上限；
运行目录 **55,646,115 bytes**，复制输入 **42,650,936 bytes**。
沿用 768 MiB tmpfs、96 MiB 复制输入、32 MiB 保留输出预算，总预算
896 MiB。自有 mysqld 退出 code=0，unit 无 MainPID，临时数据/socket/
复制二进制已清理。共享 MySQL 生命周期及配置哈希前后不变。

- Wrapper 报告 SHA-256：
  `268ec016026ce46279b0bcc220da8ed7e0fd1f722d381cb6062490773e8ca0cf`
- 核心报告 SHA-256：
  `d83ec022cd70757931d99636ce4acbab97fedae4a7c02c5feb8ad5371c76fa5a`
- 外层清单 SHA-256（82 个文件）：
  `310f5e8bdec23ef2e3917dad68bd2d184ff86b7561996cab509734b585c17922`
- 执行脚本 SHA-256：
  `c181ef5c11ebafff52c41cf42bff78319318939fd839ec602ca4d0dbcb656b18`
- 测试 SHA-256：
  `944cf34e8eeb5e146970d49dbca8b7b634f1c4337b15a0471cf71d91bb9850d8`
- 受控派生 driver SHA-256：
  `2c12f396aefc2242f83b8a470e57c988ca6f814ec1d309fe126093356ac7f0f6`

派生严格检查前一工具 SHA-256
`2bdc32eb3d226cb2d90eed4aab892140bd32b735d37e5c1706ea213188313ca3`
和 r8 报告 SHA-256
`f7d695b9fafd14cdba2f56ec3b8bcf8880aacb5544a1bff86727a42e2fc54fc1`；
所有替换锚点要求唯一，旧文件没有修改。探索期的未通过输出保留为诊断
证据，其中关闭 RTCode 的探索结果不计入最终生产入口结论。

```sh
node scripts/rehearse-owned-mcp-native-pipeline.mjs \
  --output .artifacts/plm-mcp-owned-native-20261129-next
MCP_NATIVE_PIPELINE_REPORT=.artifacts/plm-mcp-owned-native-20261129-r14/report.private.json \
  node --test scripts/tests/rehearse-owned-mcp-native-pipeline.test.mjs
node --test scripts/tests/plm-manual-reference.test.mjs
```

输出目录必须尚不存在。定向测试 4/4、手册契约 10/10，真实回执测试
已提供私有路径，零跳过；默认无私有回执时该测试显式跳过，不自动启动
数据库。未执行全量容器测试。
82 个文件的哈希/私有权限、当前源码和旧工具/r8 回执哈希复核通过；
本轮实际创建的输出目录均无复制二进制或临时数据残留，无自有 MySQL
进程残留。`git diff --check` 及三个新增文件的空白检查通过。

## 待决策/阻塞

**已复现缺陷：MCP-NATIVE-POSTCOMMIT-ERROR-MASKING。** JDBC 代理在真实
commit 成功后故意抛出异常，候选 TransactionalUtil 再对已完成状态调用
rollback，产生 `Transaction is already completed`，覆盖原始提交异常。
独立连接证明行已经提交。该候选类 SHA-256：
`d01b920abe74e78e69123a083e41c1b669529af895226c3de83756961f38e642`。
包内字节码的 catch 分支仅判断 status 非 null，未检查 isCompleted。
这是受控故障下复现的候选处理缺陷，不声称共享现场发生过该故障。

**事务行为待决策：MCP-NATIVE-SYSUPDATE-AUTOCOMMIT。** MCP 的 UNKNOWN
execute 加直接 sysUpdate 不等价于 Create action 的 REQUIRED。上轮统一
TransactionTemplate 的通过证据不能证明这条生产路径会回滚。本轮如实
记录其 SQL 后异常仍保留写入，未擅自改变生产事务语义。

仍被替代或限定的边界，均载于 wrapper 报告：

- 只注册两张目标表/实体；原生 PSSystemImpl 读取封存原文，运行时目录
  索引限定目标范围，避免全域预载耗尽 128 MiB JVM 堆；不代表全 PLM
  模型、所有实体或 ServiceHub 已初始化。
- 只绑定合法独立 DataSource；未验跨数据源路由/事务或共享 schema。
- RTCode/prod 采用真实 Binder 的 true 值，原生 RTCodeUtils/插件工厂已
  初始化；模块 utility 注册仍在作用域外，完整 Hub 没有启动。
- 原生访问管理器已初始化，但 cache preparation 被隔离；本轮只以系统
  上下文执行初始化，不构成跨角色、跨组织和跨租户授权验收。
- MCP cache/file 准备和 base URL 绑定自有替身；外部同步只记录，不发送。
  完整传输端点、通知、缓存及外部副作用/恢复均未验。
- JDBC 代理仅负责连接记录和故障注入，mapper、DBDataService、事务实现
  及选定实体可达 action 不被 Prepared JDBC 替换。

下一步先审查并将 completed 状态保护及原异常保留行为纳入新封包候选，
更新精确字节输入后重跑同一隔离矩阵。sysUpdate 原子性策略需单独确认；
其余 startup hooks、完整初始化、外部同步和共享切换仍保留独立验收，
本回执不授权 reload/restart/部署。
