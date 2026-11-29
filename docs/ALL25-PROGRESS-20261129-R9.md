# 25 项真实根矩阵与模型生成进展

检查点：2026-11-29，America/New_York。接续
[R8](ALL25-PROGRESS-20261129-R8.md)。完整范围见
[25 项执行表](ALL25-EXECUTION-20261129.md)：PARTIAL 16、ACTIVE 3、
OPEN 4、BLOCKED 2，没有新增父项关单。

## 手册要求

真实 HTTP 必须通过正常认证、实际角色、合法对照和完整物理快照。
不能把数值/null 根改成字符串，不能延长令牌或省略副作用检查换取通过。
模型结构、生成 SQL、运行字节和权限验收各自补证，不以源码或隔离查询替代业务。

## 本地实现观察

### A01 的实际前置修复

原宿主入口只执行一个 absent-root 请求，现复用已有完整矩阵，执行全部可表达
请求及六账号对照。新重放器只读复制已停止的自有 MySQL 数据，封存当前执行
闭包，使用独立网络/挂载/PID 命名空间、只读宿主和 2 GiB 临时盘启动八个
宿主进程；没有创建/重建 Docker 或拉镜像。

真实重放纠正了先前仅加 `dc` 的不完整判断：standalone UAA 使用 `dc`，
Cloud `AuthorizationLogin` 使用 `domain` 并形成 `loginname|domain`。
RT 代理不会自动转发请求体中的 `dc`。现在按原生接口分别构造请求，并精确
核对 JWT 与 userinfo 的 domain-qualified subject。没有新增身份头或改写
JWT claims；正常组织/系统上下文仍来自已验证的 UAA 身份。

原 20 秒令牌在完整引导审计结束前过期。保留令牌时效和每个请求的完整快照，
新增只读输入摘要复用：只有内核只读挂载上的普通文件，在 inode/size/
mtime/ctime 和挂载 namespace 保持时复用既有摘要；元数据改变重新读取，
可写输入及既有 MySQL 库别名继续逐次完整哈希。初始与最终完整字节检查保持。
实际内核测试、相同字节换 inode、恢复 mtime、symlink、namespace 和可写
覆盖挂载均有定向验证。
本轮 A01 实现提交为 `scripts@a97cff33492d7e7219f3febf4a817b215299a1d7`，
对应执行闭包内的实际源码字节。

完整快照压缩保存，未缩减字段或行。配置硬内存 8 GiB、swap 0、CPU 200%、
TasksMax 1024；有界运行最长 12 分钟，原宿主嵌套操作最长 10 分钟。
512 任务上限确实不足，后续实际峰值为 880，没有关闭资源保护。

### M01 来源与实际生成

已发现并修复维护 SQL 与其结构化来源不一致：SQL 已有当前 person 条件，
结构化成员 join 仍可能生成旧 any-member 查询。权威模型只增加一个
非可选 SESSIONCONTEXT/SRFPERSONID 条件，ModelAPI 和三份 SQL 保持原字节；
当前候选锁定七输入，后端/SQL 输出逐字节保持，只改两个 grid fetch 引用。

模型提交 `82cb9cd1` 已本地保存，Gitee HTTPS 缺凭据导致 push 失败。
工具提交 `scripts@4d300d0` 已 push；来源与范围见
[M01 一致性](M01-MODEL-SOURCE-COHERENCE-20261129.md)。

后续实际执行缓存 PSModelServiceImpl、PSDEDQSQLCodeGenEngine、MySQL5Dialect、
MyBatis 参数绑定器及 H2。当前/固定 96e 三分支各生成一次，共六次；
五份完整 SQL 字节一致，当前成员条件仅多一层厂商组括号，明确保留
`wholeSQLByteEqual=false`，没有用泛化归一化隐藏差异。
15 组合成 actor、245 项原生解析/查询检查和定向测试 30/30 通过。
该工具已提交并 push 为 `scripts@71c9698`，详见
[原生解析与生成](M01-CURRENT-NATIVE-PARSER-20261129.md)。

## 当前版本验收证据

### A01 真实 HTTP

最终 `.artifacts/owned-a01-host-replay-20261129-r7/`，
执行时间 `2026-11-29T16:17:37.212Z` 至 `16:26:52.312Z`：

| 范围 | 实际结果 |
| --- | --- |
| 自有进程 | MySQL/Redis/ZooKeeper/Nacos/UAA/All-in-One/provider/gateway 八个均启动；六账号 UAA login/self 另有检查。 |
| 根请求 | absent/whitespace/system-id-as-root/unknown-root 各 12，共 48 个真实请求，全部 403；READ/UPDATE 均覆盖。 |
| 角色对照 | 16 个：4 个合法 sentinel 读回、8 个授权拒绝、4 个匿名 401。六账号为两中心各 editor/viewer/no-access。 |
| 认证 | 矩阵内 102 个正常认证/self/appdata 请求通过，包含正常续发；20 秒令牌保持。 |
| 物理读回 | 168 次完整快照；848 表、30,660 列，NULL/二进制 hex 编码。协调端独立解压并复核 166 HTTP 边界，所有 before/after 与同一完整基线一致。 |
| 输入 | 86 份执行源码快照复核；运行记录绑定 1,106 个输入。4 个关键权限源码中 3 个与当前一致，SystemAccessManagerBase 仍有差异。 |
| 清理 | 当前 unit inactive、MainPID=0；临时盘已卸载且目录空；原自有冷数据完整哈希保持。 |
| 资源 | cgroup 实际峰值 7,187,513,344 bytes，低于 8 GiB；OOM 和 pids-limit 事件均为 0，pids.peak=880。 |

上述是封存输入下的 bounded HTTP 验收，**不是当前全部维护源码或 A01 父项通过**。
36 个 null/empty/numeric 逻辑根仍没有保留类型语义的原生 HTTP 入口；
没有把它们换成 `"null"`、`"0"`。当前权限源码差异也必须另行构建和复跑。
服务日志中的 Mongo/UDP 等独立错误保持原文，未声明完整零错误启动。

| 私有证据 | SHA-256 |
| --- | --- |
| r7 `report.private.json` | `bbd95f495eb1fa6c6ace1717b161ecda5d43d5254a5eb10a9a628134464d2fd5` |
| r7 `campaign-result.private.json` | `02b8431feea5129f0f53f8216b56fc1e36a50b14698382da0c3f033bca032fdf` |
| r7 执行闭包 `execution.private.json` | `8ba43d3fd76f65fae192d8610f11e5849db0aec9234a361cbc0b85131188340d` |
| r7 协调端独立复核 | `41edef3569b34643d353e8c2719d1c51614077e5779b7f31adfda39fc29f3d46` |
| r7 五份实际执行源码与提交逐字节绑定 | `e755ea3a84fb57c946f8d8faea3387378887e9eb3c4611336d1bfaf11f4856b3` |
| 全部物理快照的紧凑 JSON SHA | `5493cc35e29cace7144703d2051d292ff63352337478cbd100f3ea54fdcb2429` |
| M01 原生 parser r4 | `6466f856e07cee9bab7495219e701423689e630848f9d29613ff9664bcad044e` |

重放必须使用新的输出目录与 label：

```sh
node scripts/replay-owned-a01-host.mjs --execute \
  --output .artifacts/owned-a01-host-replay-<new-id> --label <new-label>
```

保留失败 r1-r6：TS 版本错误、512 任务上限、Cloud `dc` 不透传、
裸 subject 假定、审计耗时导致自然过期、缓存误拒已审库内别名。
每轮进程退出、临时盘清理和原冷数据不变均有回执，没有并行叠加启动。
A01/启动/摘要定向测试 94/94；M01 来源回归 279/279；原生 parser 定向
30/30，均无跳过。命令与全部失败哈希见
[结构化记录](../records/aibiz-multiagent-progress-20261129-r9.json)。
收尾手册检查 10/10，scripts 的 `git diff --check` 通过。

## 待决策/阻塞

1. A01 保留 typed-root 36 项及当前 SystemAccessManagerBase 的完整源码/
   发布输入/真实矩阵；本次 12 absent-root 仅关闭所述封存运行范围的证据缺口。
2. M01 继续将唯一厂商组括号差异收敛为可重复的精确 SQL 输出；真实会话、
   权限、expiry/access-mode/system-access 和编辑流程仍独立开放。
3. BI r15 复核未接受为实际选择/配置证据：它直接构造基础类、手动关闭 schema
   更新并使用受控解析器；不能替代实际 Cloud 工厂与有效配置。
   相关 worker 继续实际初始化、克隆和恢复，当前三个文件未纳入本批提交。
4. 受限管理员仍在执行自有克隆/HTTP。完整 PLM 启动、其余业务角色/插件/
   双语、市场断网更新、全组件重建与整栈恢复均继续按 25 项执行表推进。
5. 厂商模型 Gitee push 缺 HTTPS 凭据；源码本地提交保留，未伪称已推送。
