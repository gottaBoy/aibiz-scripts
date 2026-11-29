# O01 离线重建审计

检查点：2026-11-30（由 2026-11-29 当前工作区回执生成）。审计入口是
[`../o01-offline-rebuild-audit.mjs`](../o01-offline-rebuild-audit.mjs)，脱敏记录是
[`../records/o01-offline-rebuild-audit-20261130.json`](../records/o01-offline-rebuild-audit-20261130.json)。
审计只读当前 source、dependency、build、image 回执；不启动 Docker、不拉取镜像、不下载依赖、
不改共享服务，也不把审计输出当作发布回执。

## 手册要求

O01 的目标是“在没有网络的干净主机和固定工具链上重建完整栈”。执行清单要求：

- 干净主机没有未声明的预装依赖；
- 固定工具链、离线依赖、配置和备份在断网条件下可重放；
- 全部 12 个组件完成来源、依赖、构建、镜像、启动就绪和 served-byte 绑定；
- 有界 smoke 通过，输出摘要和记录的候选摘要一致，完成后销毁临时主机。

三类 Modeling core 的局部编译、已有缓存依赖、可运行的旧容器或历史 image lock 都是输入观察，
不能替代上述完整重建能力。

## 本地实现观察

`o01-offline-rebuild-audit.mjs` 建立以下只读 gate，并对每项返回 `proved`、`missing` 或
`contradictory`：

- `cleanHost`：一次性主机、无预装依赖、禁网和证据后销毁；
- `toolchain`：固定版本、递归工具链源码闭包、覆盖全部组件；
- `dependencies`：递归依赖源码、离线 bundle、许可证和全部组件绑定；
- `images`：镜像身份与本次离线构建绑定；
- `offlineReplay`：禁网构建、启动就绪、served bytes 和 smoke；
- `components`：12 个组件逐项 source/build/image/mount/http 阶段；
- `O01`：上述条件全部为 `proved` 才能通过。

缺少 clean-host、toolchain、dependency 或 offline-replay 回执时审计失败关闭。读取到
`recursiveDependencyClosure=false` 的当前 ledger 会标记为 `contradictory`，明确指出缓存依赖
或非递归解析不能关闭 O01。2026-11-13 的历史 image lock 及 `acceptedRelease=false` 的保留
镜像同样标记为 `contradictory`，不能证明本次离线重建。审计固定写出
`cacheDependenciesAccepted=false`、`coreOnlyCompilationAccepted=false`、
`historicalImageLockAccepted=false`、`dockerMutations=false` 和 `dependencyDownloads=false`。

## 当前版本验收证据

当前记录的 gate 结果如下：

| Gate | 状态 | 依据 |
| --- | --- | --- |
| cleanHost | `missing` | 没有当前 O01 clean-host receipt |
| toolchain | `missing` | 没有递归固定工具链 replay receipt |
| dependencies | `contradictory` | 当前 ledger 的 `recursiveDependencyClosure=false` |
| images | `contradictory` | 仅有 2026-11-13 历史 image lock/retention |
| offlineReplay | `missing` | 没有禁网整栈 replay receipt |
| components | `contradictory` | 12 项中不存在完整 source/build/image/mount/http 链 |
| O01 | `blocked` | `fullOfflineReconstruction=false`，`acceptedRelease=false` |

12 个组件均被审计；source 阶段 9 项为 `proved`、3 项为 `missing`，build 阶段 5 项为
`contradictory`、7 项为 `missing`。没有任何组件被接受为离线重建完成。现有 D01/D02
回执仍是当前字节和历史构建绑定观察，不能升级为 clean-host replay。

定向验证：

```sh
node --test scripts/tests/o01-offline-rebuild-audit.test.mjs
node --test scripts/tests/o01-offline-rebuild-audit.test.mjs scripts/tests/plm-manual-reference.test.mjs
git diff --check
```

本轮结果为定向测试 5/5、定向加 manual-reference 15/15 通过，`git diff --check` 通过。
实现、测试和记录 SHA-256：

| 文件 | SHA-256 |
| --- | --- |
| `scripts/o01-offline-rebuild-audit.mjs` | `b78582aa604e1c0f981edf2c5b2f249f7b7e74ced8d470996e1dd21aa947eec5` |
| `scripts/tests/o01-offline-rebuild-audit.test.mjs` | `429c8c8e43d5b189850288d1886868c144a6f345f8c7956a12813992bcb2ca49` |
| `scripts/records/o01-offline-rebuild-audit-20261130.json` | `7b01e9e6a4cefd7f931fd379d931432fe321a2e91274bb99d6e8336c85d5aa69` |

## 待决策/阻塞

O01 仍为 `OPEN`/`blocked`。关闭前需要在一套自有 disposable clean host 上保留脱敏回执，
覆盖全部 12 个组件的递归源码和依赖、固定工具链、离线构建、镜像产生、启动就绪、served-byte
摘要和 bounded smoke；完成后销毁该主机。当前记录不触碰 O02/O03 的数据库、共享发布或回滚范围。
