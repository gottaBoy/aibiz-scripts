# MCP 事务 Guard 管理器入口观测

日期：2026-11-29。

## 手册要求

复用已封存第六修复包，不重新复制大包，不修改上一轮工具/回执。
沿用自有 MySQL、Unix socket、bwrap、512 MiB 和总磁盘 1 GiB 边界，
不部署、不写共享资源、不 stage/commit/push。

## 本地实现观察

独立 runner 在实际 PlatformTransactionManager 接口前做透明计数，
委托真实 DataSourceTransactionManager，不伪造状态、不改变传播，
并保留原始调用异常。这样能区分“未发起 rollback”与“rollback 在
进入 JDBC 前就因 completed 状态失败”。

封包输入来自
[第六修复构建报告](PLM-TRANSACTION-GUARD-PROVIDER-20261129.md)，
报告 SHA-256
`e551e86accffee81336856a23c4df1d66095b1753fb1da2f024c53ce239a4aab`，
provider SHA-256
`bfddc5e6c022b8905b7a1e28c38e5ba999a5b24cdca3c871542611e3913263cd`。
先核对该报告/清单、包字节和受控派生 runner，再只增加透明委托计数。
事务状态仍由真实 Spring 管理器提供，反射调用异常解包后原样重抛。

## 当前版本验收证据

最终目录 `.artifacts/plm-mcp-owned-native-txg-20261129-r1/`，
`2026-11-29T15:20:28.762Z` 至 `2026-11-29T15:20:40.987Z`。
两配置共 46 个原生场景与六个事务控制通过，实际管理器入口证明：

| 入口控制 | 调用/状态与结果 |
| --- | --- |
| Create 提交后异常 | commit 返回异常时 status.completed=true；rollback 入口调用数为 0；原 cause 保留 |
| 显式 completed 控制 | commit 调用前 completed=false、返回异常后 true；rollback 入口数为 0；已提交行保留 |
| 未完成事务抛出原异常 | rollback 入口恰好一次，入口 completed=false、返回后 true；原对象身份不变，行恢复，suppressed=0 |
| rollback 抛错 | rollback 入口恰好一次且 completed=false；原对象身份不变，suppressed=1，内含实际回滚返回处的注入异常 |
| sysUpdate UNKNOWN 路径 | 不调用事务管理器入口，SQL 后异常仍保留 autocommit 写入，策略未改变 |

rollback 控制在真实数据库回滚完成后、返回时注入 SQLException。
该结果验证异常处理、原对象和 suppressed 链，不等于断链场景下可无条件
判断回滚是否成功。独立连接仍核对全部列的真实已提交状态。

入口 observer 仅记录和委托，未用 mock manager、伪造 TransactionStatus、
Prepared JDBC 业务 DML 或替代算法获得通过。原生 DBDataService、
mapper、完整选定 action、RTCode/prod 和候选字节仍受上一层校验。

- Observer 报告 SHA-256：
  `4965431df8b4edc90d7c8510d7ebd33a49a7503645fad7e8215e20a4eb257211`
- 原生核心报告 SHA-256：
  `09a3b64e2485117986ab7ee03e0ea81f5a7550eebad24a7128bb01218b641f0b`
- Observer 清单 SHA-256：
  `494383af0283995e1df57438603f1aaf011a72d617d3f6d0deb4b2c72c3f422c`
- 执行脚本 SHA-256：
  `77237e9b0c0d8e58b6a73d2bad3720de6bc9c29f442e571a37ba0e1db042cb41`
- 测试 SHA-256：
  `57af1a543e115efe116d3ff20e6de81a0f657589935a257fde47cc5267e4fa75`

实际 cgroup 内存峰值 433,049,600 bytes，小于 512 MiB；运行目录
55,646,180 bytes，小于 256 MiB tmpfs 上限。自有进程正常退出，unit 无
MainPID，datadir/socket/复制二进制清理；不额外复制 provider 和依赖。
阶段回执完成至 `candidate-false:completed-transaction-keeps-cause`。

```sh
node scripts/rehearse-owned-mcp-transaction-guard.mjs \
  --output .artifacts/plm-mcp-owned-native-txg-20261129-next
MCP_TRANSACTION_GUARD_REPORT=.artifacts/plm-mcp-owned-native-txg-20261129-r1/report.private.json \
  node --test scripts/tests/rehearse-owned-mcp-transaction-guard.test.mjs
```

使用其他输出位置重建的同字节候选时，显式传入 `--package-report` 和
`--package-report-sha`，不猜测“最新”目录。定向入口测试 2/2，通过，
零跳过；无私有回执时该测试显式跳过，不自动启动数据库。
封存清单、当前 observer/测试字节及清理状态已独立读回验证；与构建、
归档和手册契约合并的 20 项轻量测试均通过。

## 待决策/阻塞

不改变 sysUpdate UNKNOWN/autocommit，不外推全 Hub、权限、同步或端点。
该独立 runner 是对同一候选的第二套观测证明，不将重复执行次数包装为
新增业务能力。完整应用切换仍需独立授权和新鲜运行输入检查。
