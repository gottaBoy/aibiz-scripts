# K02/K03 原生市场离线闭合审计

本轮交付只读、可复验的文件证据审计，**K02 保持 PARTIAL，K03 保持 OPEN**。
`nativeMarketplaceAcceptance=false`，没有关闭任何顶层能力项。
文件名按宿主机 `2026-11-30`（UTC+08:00）标记；本轮执行时 UTC 和
America/Los_Angeles 仍为 `2026-11-29`，准确生成时间见 JSON 的 `recordedAt`。

## 手册要求

125 页 PLM 手册未规定原生市场的完整安装/更新协议，Development 和市场能力需要独立合同。
组织所有者、受限组织管理员、对象管理员及成员权限不能从菜单或文件权限推断。
验收必须记录真实角色/API 拒绝、刷新读回及业务数据、关联和权限保留；历史本地包、
原生 ZIP parser 成功和文件级 CAS 均不能替代原生 registration/merge/reload/rollback。

## 本地实现观察

新增 `scripts/k02-k03-offline-closeout.mjs`，直接复用
`verifyOfflineMarketplaceBundle`、`offlineMarketplaceStatus`、`PinnedDirectories`/
`readPinnedFile`/`readTree` 和既有 native marketplace source audit。
运行器默认只读并输出 JSON，`--check` 只比较既有脱敏记录，不调用写入或恢复入口。
没有修改既有市场脚本、其他仓库、Docker 配置或任务总表。

审计将本地版本登记定义为 manifest、package receipt 与 retained release 三方字节一致，
不生成或冒充原生 `V2System`/source/version/merge 登记。两个版本均来自上游修订
`d0ef3450691bf8833b51c40bd97001bd2e8aff6e`，不是上游升级：

| 本地交付 | Manifest SHA-256 | 完整 payload |
| --- | --- | --- |
| `1.0.0.0-local.1` | `e7173b600758e1428e9843627c32074db5cabd50a4d7010fab202b2d94164e62` | 2317 文件 |
| `1.0.0.0-local.2` | `fc780895f45c7cad50c08932e33c7319a8af787013efcacd9e10ea4973aa6bca` | 2317 文件 |

审计重新校验模型、JAR、图标、README、CHANGELOG、license、source 和 provenance
的完整字节集合，并重新校验 store 中两版 retained releases。
provenance 的打包器、Java probe 和 native consumer 分别比较历史/当前哈希，
不把来源声明升级为源码真实性、许可证闭合或完整依赖闭合。

## 当前版本验收证据

自有 store `6e0b3a9d582f` 当前为 generation 3，活动版本为 local.1；
state SHA-256 为
`e7013a02dcb7dcf4d44916a5472fd8770fec424730260eef1a3bd8f08bce0b04`。
审计从保留的 history 重建各代 state 哈希，对照 2026-11-22 历史回执中的
install -> update -> rollback 及其 fresh-process 读回，再逐项核对当前 intent/committed journal。
第四次更新只有未提交 intent，没有 committed receipt，旧指针仍为 local.1，
且没有待恢复 lock；本轮没有重放历史包的安装、更新或恢复。

资源保留证据覆盖两个完整 release 及一个自有非业务 Unicode 文件见证，
见证 SHA-256 为
`8000357cf30b6cbdc90145def54e0c3cba8e018d6f1db7e3783d8f10f025f700`。
当前 store 元数据覆盖 1461 个目录、6972 个文件，均属于当前 UID，
目录为 `0700`、文件为 `0600`；审计前后 state、journal、属主和模式一致。
此数量包含 retained/staging/journal 文件，不代表业务资源数量。
历史文件模式基线不存在，不能宣称更新/回滚前后权限已保持。

新测试使用临时自有 fixture，通过既有离线合同真实执行文件 install/update、
提交前失败和 rollback，再验证审计不写入；同时覆盖 payload 篡改、版本错配、
假 fresh-process 回读、假失败提交、权限放宽、符号链接、见证变化、旧哈希及越界路径。
这些是当前文件合同回归，不是原生市场或业务权限验收。

| 本轮命令范围 | 结果 |
| --- | --- |
| 新 closeout、native audit、closeout plan、owned store、offline prepare、真实 package 定向测试 | 39/39，通过，0 跳过 |
| `offline-network-guard.test.mjs` | 4 通过，0 失败，1 跳过 |
| `plm-manual-reference.test.mjs` | 10/10，通过，0 跳过 |
| 脚本语法、`git diff --check` 和新增文件空白检查 | 通过 |

guard 的跳过项为未选择的 live UAA 401 对照；显式设置
`AIBIZ_OFFLINE_GUARD_LIVE=0`，不连接共享服务。
原生 Node 与子进程 fetch/TCP/UDP 均由 seccomp 拒绝为 EACCES，
guard 内部文件合同测试也通过；不据此声称干净主机工具链闭合。
未运行全量 scripts、原生市场写操作、浏览器/移动端、中英文角色流程或共享服务验收。

脱敏 JSON 为 `scripts/records/k02-k03-offline-closeout-20261130.json`，
绑定审计器、测试、本文哈希、当前 22 个原生源码绑定及三组测试日志哈希。
其中 `audit` 的序列化 SHA-256：
`d445fd94f02aee3348792336f04c1d82fcdf4e4896e7072561c66f41e2121eea`。
私有原始日志仅保留在 `.artifacts/k02-k03-offline-closeout-20261130-r1/`，不提交。

在工作区根重验：

```sh
node scripts/k02-k03-offline-closeout.mjs \
  --check scripts/records/k02-k03-offline-closeout-20261130.json
AIBIZ_OFFICIAL_MARKETPLACE_PACKAGE=.artifacts/owned-marketplace-packages/4a9bb362d8c1/package-local-r5 \
  node --test scripts/tests/k02-k03-offline-closeout.test.mjs \
  scripts/tests/k02-k03-native-marketplace-audit.test.mjs \
  scripts/tests/prepare-marketplace-closeout-plan.test.mjs \
  scripts/tests/owned-marketplace-offline.test.mjs \
  scripts/tests/prepare-owned-marketplace-offline.test.mjs \
  scripts/tests/package-owned-marketplace-offline.test.mjs
AIBIZ_OFFLINE_GUARD_LIVE=0 node --test scripts/tests/offline-network-guard.test.mjs
node --test scripts/tests/plm-manual-reference.test.mjs
git -C scripts diff --check
```

私有历史输入必须仍在本机且哈希匹配；缺失或漂移时失败，不自动下载、重建或恢复。
`--check` 对源码 Git HEAD 和文件字节也严格比较；后续提交改变绑定时需审阅新审计，
不能无条件沿用旧记录。

## 待决策/阻塞

K02 的 gate 为 `BLOCKED-NATIVE-MARKET-UNEXECUTED`：
native OSS/system/source/version/merge 关系、资源合并、运行重载、实际服务字节和
业务/权限读回尚未执行；宿主前端资源和原生 parser 本轮也未重新运行。

K03 的 gate 为 `BLOCKED-NATIVE-UPDATE-ROLLBACK-UNEXECUTED`：
native previous -> next 更新、失败注入恢复、next -> previous 回滚和重载后
业务数据/权限/关联读回均未执行；既有源码审计未发现显式 rollback 方法，
apply prior version 不等于事务回滚，仍需明确策略。

八种角色、`zh-CN`/English、语言切换/刷新/深链接/移动端、镜像/挂载与 HTTP
服务字节均未验收。下一阶段需要另行授权的独占原生环境、真实账号和可恢复方案；
本任务禁止网络下载、Docker 生命周期及共享服务写入，未等待或触发这些操作。
