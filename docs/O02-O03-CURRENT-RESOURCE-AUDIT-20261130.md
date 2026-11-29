# O02/O03 Current Resource Audit

文件标识：`20261130`；本次只读快照实际生成于 `2026-11-29`（America/Los_Angeles）。
`scripts/o02-o03-current-resource-audit.mjs` 复用已有 bounded MySQL、D01/D02、
运行时、启动和候选发布回执，建立数据库、模型/JAR、静态资源、配置、
bind/volume、启动复制、共享发布及回滚输入矩阵。没有恢复、发布、重启、
Docker 生命周期请求、共享数据库/缓存/配置写入，也没有覆盖历史失败回执。

**手册要求**

O02 要求当前整栈持久化备份、隔离完整恢复、schema/model 迁移重放，以及失败
后的数据、模型和权限读回。O03 要求完整候选输入、书面变更窗口和回滚授权、
精确 served bytes、真实双语多角色验证，以及整栈回滚读回。单个 MySQL 卷、
旧镜像锁、页面可打开、HTTP 200 或准备回执不能替代这些门槛。

**本地实现观察**

审计器只读取单文件并记录路径、大小及 SHA-256；JSON 契约错误为
`contradictory`，缺失输入为 `missing`，观察到但受边界限制的输入为
`proved`。`resourceMatrix` 固定包含九行，状态只使用 `proved`、
`missing`、`contradictory`。历史候选失败、full startup 失败、MCP
persistence 失败和 business-pending 发布均保留在矩阵或
`historical` 中，不被准备态替换。

**当前版本验收证据**

入口和定向检查：

```sh
node scripts/o02-o03-current-resource-audit.mjs \
  --output scripts/records/o02-o03-current-resource-audit-20261130.json
node --test scripts/tests/o02-o03-current-resource-audit.test.mjs
node --test scripts/tests/o02-o03-recovery-publish-audit-20261129.test.mjs
node --test scripts/tests/plm-manual-reference.test.mjs
git -C scripts diff --check
```

审计 CLI 返回码 `2` 是预期结果：它表示只读审计完成，同时 O02/O03 仍存在
缺口；它不表示发布或恢复通过。当前记录：

`scripts/records/o02-o03-current-resource-audit-20261130.json`

记录 SHA-256：`8a290b9607e85bb08f122140831f56c585912edb530cf4f7fdcee6539787d881`

| 资源范围 | 状态 | 当前证据和边界 |
| --- | --- | --- |
| 数据库 | `contradictory` | Owned MySQL cold restore 仍是 bounded 通过；既有 closeout 明确拒绝 whole-stack production restore，并保留 lifecycle drift。 |
| 模型 | `contradictory` | current model manifest 和 `/app/model` 观测存在，但 D01/D02 mount/source 链仍漂移，未形成 served-byte 等价。 |
| JAR | `contradictory` | provider JAR 可读并有摘要；当前 source/build 绑定缺失，不能作为共享候选。 |
| 静态资源 | `contradictory` | 前端、插件及 runtime-model 阶段矩阵保留旧/部分回执；build、mount 或 HTTP 等价仍有矛盾。 |
| 配置 | `proved`（观察） | runtime-input manifest 与 12-service image lock 可读且均明确 `acceptedRelease=false`；这不是发布批准。 |
| bind/volume | `contradictory` | runtime mounted input 可观察，但至少一个 mount 被阻塞或指向保留迁移产物。 |
| 启动复制 | `contradictory` | pre-login bounded copy 通过；full startup 和 MCP persistence 回执失败，且共享写入保持为零。 |
| 共享发布 | `missing` | D02 仍 blocked；image lock/retention 只是观察，不构成 source → artifact → image → mount → served closure。 |
| 回滚输入 | `contradictory` | exact prepared candidate、provider/model/UAA rollback inputs 被保留；历史 shared apply 仍 business-pending，未形成授权或真实回滚验收。 |

门禁仍为：

- O02 `blocked`：缺当前共享数据库或逻辑备份、整栈持久化恢复，以及
  Redis/Nacos/ZooKeeper/cache/credential durable-state 备份。
- O03 `blocked`：缺审核后的完整发布输入集合、书面 change window 和
  rollback authority、真实双语多角色 rollout/rollback smoke，以及整栈数据和
  权限读回。

**待决策/阻塞**

本轮只完成资源和回执审计，没有执行恢复、发布、重启或共享写入。下一步必须
在明确的 owned clone、恢复计划和书面共享变更授权下补齐上述门禁；本记录及
历史失败回执应继续保留。
