# D03 跨仓库版本与运行输入审计

日期：2026-11-30，Asia/Singapore。交付是只读审计工具和聚焦测试，D03 保持 PARTIAL。

## 手册要求

交付闭包是手册目录以外的独立能力。沿用 `harness-required-source-gates.mjs`
的 12 组件清单，但不能将它与 image lock 的 12 服务混为一谈：Nacos 是服务，
框架、runtime-model 和 native-cli 则没有可据名称直接推导的独立运行服务。
源码存在、声明了生成命令、锁中有镜像 ID，都不能证明当前运行通过。

## 本地实现观察

新增 `d03-version-runtime-audit.mjs`，不执行构建、业务 HTTP、SQL、Compose
配置展开或 Docker 生命周期操作。`--live-docker` 仅对固定的 12 个既有容器
执行 `docker container inspect`；省略该参数时不访问 Docker。

每组件记录真实仓库 HEAD/tree、仓库与选定范围的脏状态、index/status 哈希，
并双遍测量 Git 可见的已跟踪及未跟踪文件。HEAD/status 不变而脏文件或未跟踪
文件再次修改时，字节指纹会变化。ignored、排除目录、文件缺失、链接和预算失败
均显式保留；无 Git 的维护版 UAA 和物化 CLI 不伪造本地 HEAD。

生成来源仅绑定声明的模型、清单、构建入口及命令哈希；未执行生成或构建。
CLI 历史回执中的 commit 仅作为 claimedCommit，不提升为经过认证的原始来源。
UAA 重构、runtime-model 本地替代及 Task 恢复源码保留各自来源边界。

运行输入按实际 Compose 标签保留配置文件顺序和显式环境文件，并根据真实 bind
挂载规划输入。只读测量包含忽略文件和隐藏文件，但不输出文件内容。每个唯一输入
独立使用 2 GiB / 150,000 项预算，避免前一个大目录耗尽后续小脚本的预算；
源码每组件为 512 MiB / 100,000 项。预算不足是缺失，不能当作文件损坏或通过。

检查现有 image lock 与 retention 合同、完整服务集合、完整 image ID、
`pull_policy: never`、实际 service/project 标签和运行镜像 ID。开始与结束复核
容器配置、挂载和生命周期；挂载保留原始 JSON 哈希，并使用保留所有字段的规范
排序哈希识别实质漂移，避免把数组顺序变化直接判为挂载内容变化。

结果分为 `proven`（仅所述观察有证据）、`missing`（未取得或未覆盖）、
`contradiction`（已观察输入不一致）。所有输出保持 `acceptedRelease`、
`runtimePassed`、`fullSourceClosure`、`servedHTTPBytesVerified`、
`atomicSnapshot` 为 false。双遍读不是冻结、备份或跨组件原子快照。

输出规则：

- stdout 仅使用固定字段白名单，不导出路径、命令、异常消息、环境值或 Docker 原始数据。
- 私有逐文件哈希和路径只能写入全新 `.artifacts/d03-audit-ID/`，目录 0700、文件 0600。
- 不覆盖历史回执；拒绝路径穿越、绝对输出路径、链接祖先和向仓库目录写私有回执。
- `--verify` 重新采集并比较指纹；MATCH 仍仅表示观察相同。时间字段不参与指纹。
- 退出码 2 为审计完成且仍有缺口，3 为矛盾或复验漂移，1 为工具执行失败；没有运行验收成功码。

重复入口，在工作区根执行：

```sh
node scripts/d03-version-runtime-audit.mjs --live-docker \
  --output=.artifacts/d03-audit-NEW-ID
node scripts/d03-version-runtime-audit.mjs --live-docker \
  --verify=.artifacts/d03-audit-NEW-ID/report.private.json \
  --output=.artifacts/d03-audit-NEXT-ID
node --test scripts/tests/d03-version-runtime-audit.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
git -C scripts diff --check
```

`.artifacts/` 父目录需已存在且属于当前用户。工具的 `captureAudit` 接口提供
`onProgress` 回调，可记录阶段、固定组件 ID 和输入路径哈希；CLI 仅输出最终摘要。

## 当前版本验收证据

聚焦测试 12/12、手册契约 10/10，合计 22/22，通过且无跳过。
覆盖路径穿越、链接、未跟踪输入、同 HEAD/status 字节漂移、预算与 ignored 缺失、
锁矛盾、完整挂载字段、Compose 顺序、环境与隐藏输入、独立预算、运行元数据漂移、
私有输出权限/路径/覆盖限制、公开字段白名单和伪造指纹拒绝。

首次测试发现路径被正确拒绝但错误码分类不一致，修正后重跑通过；首次失败未被记为通过。
工具及测试哈希与命令结果保存在 `records/d03-version-runtime-audit-20261130.json`。

真实完整采集命令使用了 `.artifacts/d03-audit-20261130-r1` 输出目标。
协调者要求立即收尾时采集仍未完成，因此核对本任务 Node PID/命令后仅终止该采集进程，
退出码 143；进程已经退出，未生成 `report.private.json`。该次采集不是通过，
不能据它宣布本版本已完成 12 组件源码及运行输入测量。

## 待决策/阻塞

尚需在受控资源预算下完成一次完整采集及独立复验，保留私有回执和脱敏摘要。
ignored/未挂载的有效构建输入、递归依赖/工具链、全部生成输入与输出等价、
源码到产物到镜像/实际挂载到服务字节闭包仍未完成。Compose 插值、自动发现环境、
镜像内部字节、启动复制/插件覆盖、named volumes、动态配置、缓存和真实业务/权限
验收均不能由本工具的观察代替。

本任务仅新增四个 D03 文件，未更新任务总表，未改既有脚本、其他仓库或 Docker 配置，
未创建或重建容器、pull 镜像、重启服务或写共享资源；未执行全量 scripts 测试。
