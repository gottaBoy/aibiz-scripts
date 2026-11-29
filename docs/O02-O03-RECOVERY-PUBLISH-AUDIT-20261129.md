# O02/O03 Recovery And Shared Publish Audit

检查点：2026-11-29，America/Los_Angeles。本文和
`o02-o03-recovery-publish-audit-20261129.mjs` 只读既有回执、模型/JAR、
静态资源、配置、挂载、启动输入及保留镜像范围；没有 Docker
create/recreate/pull/start/restart，没有共享数据库、缓存、配置或发布写入，
也没有 stage、commit、push。

## 手册要求

O02 需要当前整栈持久化备份、隔离完整恢复、schema/model 迁移重放、失败恢复
及数据/权限/模型读回。O03 需要书面变更窗口和回滚授权、完整候选输入、精确
served bytes、真实双语多角色验证，以及数据、模型、配置和权限的整栈回滚。
单表/单卷恢复、旧镜像健康检查、页面可打开、空数组 HTTP 200 或旧回执不能
替代这些门槛。

## 本地实现观察

审计器通过单文件 SHA-256 绑定已有公开记录和私有回执的路径、大小及摘要，
不复制备份 payload、数据库值、凭据或原始日志。它读取：

- 2026-11-06 两种 owned MySQL 拓扑的 cold backup/restore closeout、两份
  final report 和 cleanup；
- 2026-11-29 D01/D02 当前 source-to-byte 阶段矩阵；
- 2026-11-13 Compose image lock、image retention；
- runtime input manifest、PLM pre-login startup、PLM full-startup 和 MCP
  owned-persistence 回执。

`--live-docker` 仅调用已有 inventory 的只读 inspect；默认不访问 Docker。
审计输出中的 `acceptedRelease`、`wholeStackRestoreAccepted`、
`sharedPublishAccepted`、所有 mutation/write 标志始终为 `false`。

## 当前版本验收证据

可重复入口：

```sh
node scripts/o02-o03-recovery-publish-audit-20261129.mjs \
  --output scripts/records/o02-o03-recovery-publish-audit-20261129.json

node --test scripts/tests/o02-o03-recovery-publish-audit-20261129.test.mjs
node --test scripts/tests/plm-manual-reference.test.mjs
git -C scripts diff --check
```

审计命令退出码 `2` 表示只读审计完成但 O02/O03 仍有缺口，不表示发布通过。
当前记录：

`scripts/records/o02-o03-recovery-publish-audit-20261129.json`

记录 SHA-256：`c16e37c47691cf0f63e056ab17920464357f3d70b6e5cc41098ac061791053de`。

| 范围 | 状态 | 证据和边界 |
| --- | --- | --- |
| Owned MySQL cold backup/restore | `proved` | 两个拓扑各 2 次新卷恢复；每次 2,461 个 regular files、13 个目录；物理行、权限投影、scoped grants 和探针清理均读回。 |
| 当前共享数据库/整栈恢复 | `missing` / `contradictory` | closeout 明确是 bounded owned drill；production whole-stack acceptance 为 `false`。 |
| Redis/Nacos/ZooKeeper/cache/credential durable state | `missing` | 不在 MySQL cold drill 的 archive/restore 范围。 |
| 12 个当前 source stage | `proved` | D01/D02 记录绑定当前阶段计数：source 9/3/0、build 3/5/4、image 8/4/0、mount 1/9/2、HTTP 1/11/0（proved/missing/contradictory）。这只证明阶段回执存在，不关闭 D02。 |
| Model/JAR/static/config/mount chain | `missing` / `contradictory` | backend 旧 build receipt 与当前 revision 不同；两个 modeling plugin/runtime mount 指向保留迁移产物；当前 source-to-served-byte 等价未证明。 |
| PLM startup input | `proved`（bounded） | pre-login 四格回执通过且明确 `sharedDeployment=false`、`businessWritesExecuted=false`。 |
| Full startup and MCP persistence | `contradictory` | full startup 在缺失 runtime prerequisite 处失败；MCP owned persistence rehearsal 失败；两者均保留零共享写入。 |
| Shared image lock | `proved`（observation） | 12 个 service、10 个 unique service image IDs、`pull_policy=never`。 |
| Image retention | `proved`（observation） | 18 个受保留 image IDs；记录明确 `acceptedRelease=false`。 |
| Complete shared publish input set | `missing` | D02 仍 blocked，未形成 source → build → JAR/static/model → image → mount → served byte 完整集合。 |
| Rollback authority and role smoke | `missing` | 没有本版本书面 change window/rollback authority，也没有候选发布后再回滚的真实双语多角色读回。 |

主要矛盾：

- owned MySQL closeout 的 bounded restore 通过，但同一 closeout 记录了既有
  unrelated lifecycle drift，且 production backup/restore acceptance 为
  `false`；
- UAA、modeling backend、allinone、gateway 的保留 build receipt 与当前
  source fingerprint/revision 不一致；
- modeling plugins/runtime-model 的当前 mount 指向保留 migration artifact，
  不是当前 local-plugin source；
- PLM pre-login startup 的通过只覆盖未登录页面；full production startup
  在缺失 OSS/cloud runtime prerequisite 处失败；
- 12-service image lock 和 18-image retention 是基线观察，不是新候选发布；
- MCP persistence receipt 明确失败，不能被 `sharedWrites=0` 解读为完整启动
  或回滚成功。

## 待决策/阻塞

O02 仍缺当前共享数据库和全栈持久化备份、Redis/Nacos/ZooKeeper/cache/
credential 备份、隔离整栈恢复、迁移重放及失败后数据/模型/权限读回。已有
MySQL drill 可以作为 owned-volume 恢复方案输入，不能直接恢复共享服务。

O03 仍缺审核后的完整发布输入集合、发布窗口和回滚授权、candidate-to-served
byte 绑定、失败注入后的整栈回滚，以及中英文多角色真实服务验证。旧 image
lock、旧 HTTP、静态文件存在或健康检查均不提升这些状态。

下一步只应在明确的 owned clone、恢复计划和书面共享变更授权下执行；保留本轮
记录和私有备份，不覆盖历史失败回执。
