# D/K/O 原生版本摘要校验实现

执行检查点：2026-12-04（UTC）。实际 JVM 执行为
2026-12-04T16:42:42.162Z 至 16:42:46.603Z。
本文件使用 UTC 标注执行时间，不将历史执行日期当作当前本地日期。
本轮完成一个可复现源码缺陷的修复，D01-D03、K01-K03、O01-O03
状态均不提升，父项关闭为零。脱敏结构记录见
[delivery-implementation-20261204.json](../records/delivery-implementation-20261204.json)。

## 手册要求

125 页 PLM 手册没有定义完整原生市场安装、更新或事务回滚协议。
独立交付合同仍要求完整来源、构建与运行字节绑定、真实角色授权、
资源和业务数据保留、失败恢复及清理。组织管理员与平台超级用户不能混同，
配置文件、manifest、私有目录或 client fixture 不证明原生角色权限。
历史文件 CAS、SIGKILL 恢复和官方模型 ZIP 解析保留原范围，
不代替 `V2System`、source、version、merge、apply、reload 或整栈恢复。

## 本地实现观察

修复点为 `ibiz-service-hub` 的
`HubSysExtensionUtilRuntimeBase.onApplySystemVersion`。原代码获取版本 OSS ZIP 后
直接解压、解析并更新部署版本指针，没有比对 `V2SystemVersion.digest`。
同类构建代码明确使用 MD5 生成该字段；这是既有传输摘要合同，
不是来源真实性、签名或授权合同。

当前实现增加 20 行、替换 1 行：复制 OSS 缓存文件到默认私有权限的临时 ZIP，
比对该副本的 MD5，再解压同一份副本；缺少或不匹配的摘要在部署记录更新、
系统源发布及版本信号之前失败。大小写不同的合法 MD5 兼容。
`finally` 只删除新建的临时 ZIP，不删除原 OSS 文件或任一历史版本。
原有模型解析、数据源处理、版本指针及发布顺序未重构。

本轮只修改这一生产文件和对应 `HubSysExtensionVersionDigestTest.java`，
不改 POM、cloudconf、Modeling、安全源码、镜像、挂载输入、旧回执或任务总表。
源码和测试经独立审查后已提交并推送为
`ibiz-service-hub@7976a5d33f612ffa19d048dd2bf871a9579860a0`；
这是实测字节的 Git 归档，没有重新执行 JVM 或部署。入口差异必须保留：

- 本次 JVM 测试调用真实受保护方法 `onApplySystemVersion`，Cloud/OSS/部署记录及发布器
  使用受控 client fixture；模型解压和 `PSModelServiceImpl` 解析是真实依赖执行。
  未执行公共 `executeAction` 包装器、真实 HTTP、认证或持久化服务。
- `PSCorePrdVerRTService.doApply` 是另一条应用路径，本次没有改动；
  它直接修改指针并捕获版本配置发布异常，不能声称自动获得本次校验。
- `publishVer=false` 只禁止最终版本信号；仍会更新部署记录、发布系统源并调用
  DevOps callback，绝不是 dry-run。本测试的 `false` 分支也观察到 `update -> source`。

## 当前版本验收证据

协调器分配独占离线 JVM 窗口。第一次运行 r1 在 Java 启动前因运行器误读
宿主挂载的 `/sys/class/net` 停止，不是网络隔离失败或 Java 编译失败。
r1 的冻结来源、失败日志和释放回执原样保留。经重新分配，r2 只修正为读取
命名空间内 `/proc/net/dev`，要求接口集合恰好为 `["lo"]`。

| 顺序 | 当前命令范围 | 实际结果 |
| --- | --- | --- |
| 1 | 候选源码 + 同一测试 + 私有 JUnit runner，`javac --release 11 -proc:none -implicit:none` | exit 0 |
| 2 | 候选 class 的 JUnit4 discovery 与执行 | 7 run、7 pass、0 fail、0 ignored，exit 0 |
| 3 | 干净 HEAD 原始源码 + 同一测试 + runner，独立 class 目录重新编译 | exit 0 |
| 4 | 修复前 class 的同一 JUnit4 检查 | 7 run、5 pass、2 个预期失败、0 ignored，exit 1 |

修复前两项失败分别为
`validButDifferentModelZipCannotChangeTheDeployPointer` 和
`absentOrMalformedDigestCannotReachMutationOrPublication`。
前者使用合法但不同内容的 ZIP，旧实现仍应用它；后者在首个 `null` 摘要样本即发现
旧实现继续写入。候选测试覆盖全部五种缺失/错误摘要样本、合法 MD5、
大写 MD5、缺文件、摘要匹配但缺模型、`publishVer=false` 和发布失败。
缺模型负控产生的 `PSSYSTEM.json` FileNotFound 错误日志是预期拒绝，完整日志保留。

受控保存见证包括原 ZIP 字节、previous 版本对象、部署 system ID、原 OSS/digest、
分支/配置/权限字符串和既有数据源名称；这些是内存 fixture 见证，
不证明真实资源权限、关联或数据库保存行为。
`sourcePublishFailureStillPropagatesAndDoesNotClaimRollback` 明确验证：
系统源发布抛出时异常仍传播，部署指针已是 next，最终版本信号未发布。
该测试通过表示准确保留这一限制，不表示恢复成功。

| 绑定 | SHA-256 |
| --- | --- |
| 修复前生产源码 | `d986fd0f24d246294d8461e76792df9436c9648b418aa3c701e6f5047ba9d6cc` |
| 当前生产源码 | `c545bc6b985c702a7f430a6d86fb261c5e17c4ceaa81664e62c22374bd46122d` |
| 当前 JVM 测试 | `3f3ee07a8fc773f906888493a776447afae1660bb06cf803df1b173ad88d4af7` |
| 实际加载候选主 class | `ef0b10ae25d5e6e0e5ec75b109fd584c89bbbb0d8b48b0623b177864fe68eab4` |
| 实际加载修复前主 class | `5b329bf18b7fbd822e4282194d54857d530a1f7f9178533dec85d7c2124dc4b1` |
| r2 资源释放回执 | `a576ed663d0563260ecde843a66f03faa6cc99da21192e9b695ecd01d6db1066` |

私有证据根为 `.artifacts/all25-delivery-20261204-464012b4/`。
两个 JVM 分别校验 class 的 CodeSource、resource 字节和编译清单，
测试类字节相同，主类字节不同；每次 discovery 精确为七个命名测试。
现有 488 个 JAR 与其已有声明逐一匹配；452 个工具链文件/链接、guard、来源及测试
共 950 个绑定在执行前后稳定。未下载依赖或调用 Maven。

r2 四条命令严格串行，单条约 0.5 至 1.3 秒。堆 192 MiB、metaspace 96 MiB、
code cache 32 MiB、CPU 1、SerialGC、线程栈 512 KiB；单命令最大 RSS
243972 KiB。直接读取 cgroup 的已观察 `memory.peak` 为 329789440 字节，
采样控制器加 cgroup 为 474066944 字节，均在分配范围内；
swap 0，memory.events 的 max/oom/oom_kill/oom_group_kill 均为 0。
NoNewPrivs=1、Seccomp=2、网络/挂载/PID namespace 独立、无 IPv4 路由、
根只读、仅精确自有输出可写。

11 个被记录 PID/start/exe 身份独立复核全部退出，精确自有 unit/cgroup 消失。
临时 ZIP 遗留为 0；既有方法产生的模型临时目录也在本次私有 TMPDIR 内，
验证器保存清单后删除了精确自有 tmp/home/classes，未声称生产方法自行清理模型目录。
协调器已收到释放消息 `msg_04b16dda7d57`。

候选与修复前 class 位于独立目录及进程，编译清单、CodeSource 和加载资源哈希一致。
目录在测试中仍可写，未执行只读封存，不能称不可变目录。独立审查未发现新增生产
缺陷，并重新核对选定输入、两份 JUnit 日志、编译/加载哈希及全部进程退出。
审查 SHA-256 为
`5842e217964617f5876c94beba65f5736d73fe151f7826bfa7ebf07373cbd23c`。
原报告的 Tokyo 日期及目录不可变措辞已更正，原私有副本和审查不改写。

轻量检查为手册引用测试 10/10、既有 closeout classifier 定向测试 1/1，
均使用 Node heap192/semi4、`--test-isolation=none`，不启动子进程或服务。
语法、JSON 结构与本任务差异空白检查通过。未运行全量 scripts、Maven reactor、
浏览器、中英文角色流程或共享服务验收；新服务端错误沿用现有中文异常风格，
未证明英文映射或语言切换。

## 待决策/阻塞

| 父项 | 保留的最近来源/运行证明 | 本轮增量与精确剩余 gate |
| --- | --- | --- |
| D01 PARTIAL | `DELIVERY-CLOSEOUT-20261123.md`：12 组件来源审计与局部编译 | 当前单类/fixture 离线编译；仍需全 12 组件递归源码、工具链、依赖、生成器及完整构建闭包 |
| D02 PARTIAL | 历史窄范围 source/artifact/image/mount/served 证明，见任务总表 | 当前 class 来源已绑定，未进入服务；仍需完整 source -> artifact -> image/mount -> 非空 HTTP 字节对应 |
| D03 PARTIAL | 历史输入双遍测量及挂载字段见证，见交付 closeout/任务总表 | 此次只证明固定工具/依赖/源码稳定；仍需全部有效挂载、启动覆盖、缓存和动态输入对应 |
| K01 PARTIAL | 23 目录审计：20 checkout、1 对象仓库、2 未知；一个真实目录的两本地版 | 无新来源/许可结论；仍需全部安装 revision、来源真实性、传递依赖/许可和宿主前端闭包 |
| K02 PARTIAL | 官方包解析及文件安装、`K02-K03-OFFLINE-CLOSEOUT-20261130.md` | Hub apply 摘要缺陷已修；仍需断网原生注册/source/version/merge/install、资源、授权和实际重载读回 |
| K03 OPEN | 文件 CAS/update/rollback/SIGKILL 恢复；原生源码审计未执行回滚 | 摘要拒绝在指针更新前，发布失败限制已复现；仍需明确恢复合同、原生更新/故障/恢复及业务数据/权限/关联读回 |
| O01 OPEN | 同宿主 seccomp 下三官方类、688 个预编译依赖的历史重放 | 本次仍使用同宿主预编译依赖；仍需干净目标全 12 组件离线重建、启动、关键业务 smoke |
| O02 PARTIAL | 历史备份及三表 Unicode 克隆/恢复的窄范围回执 | 无新恢复；仍需数据、模型、配置、权限与关联的整栈备份/隔离恢复/迁移/回滚一致性 |
| O03 OPEN | 历史窄 overlay apply/rollback/reapply，保留其失败与范围 | 当前仅源码候选；仍需完整共享发布输入、独占窗口、恢复方案、回滚/再发布及多角色双语回归 |

分派检查点的静态认证为 120/1401 模块、15 批。本 worker 没有续跑静态认证，
该子集也不代表完整 build/runtime/source 闭包。

已确认修复的是源码摘要校验缺陷。其余主要是未执行真实运行、未闭合来源/依赖，
或缺少角色/恢复决策；没有把“未发现 rollback 方法”直接当作源码缺陷。
同版本/空版本 apply 的空对象日志访问、版本/OSS 缓存复用、
跨调用并发、发布后部分失败、解压资源/路径策略仍未在本轮修复或完整验证。
校验/解压仍位于既有 `!systemModelFile.exists()` 分支；当前使用新建目录，
不外推缓存重用路径。临时 ZIP 删除失败会中止后续指针写入；如果同时存在原始错误，
Java `finally` 的删除异常可能覆盖该错误，尚无清理失败注入证明。
旧官方包/审计记录绑定的是修复前 consumer 哈希，不静默改写历史回执为当前版本。

后续命令只能在协调器重新审查精确目标、身份、输入和恢复合同后执行：

```java
// Source-level target for the changed path; this call mutates even when false.
runtime.applySystemVersion(ownedDeploySystemId, nextBuiltVersionId, false);
// A prior-version apply is only a pointer/source reapplication, not transactional rollback.
runtime.applySystemVersion(ownedDeploySystemId, retainedPreviousBuiltVersionId, false);
```

这里的 runtime 必须是当前候选字节对应、正常认证调用链中的
`ISysCloudExtensionUtilRuntime`；本轮没有证明一个公开 HTTP 路由会调用该方法。
已有源码的 REST 模板是
`POST /devops/dynamodelapi/{id}/{model}/{key}/{method}`，
其中 `PSCOREPRDFUNC` 的 `INSTALL/RELOAD` 和 `PSCOREPRDVER` 的 `APPLY`
须分别验证实际分派。`PSCOREPRDVER/APPLY` 进入另一实现，不能用它冒充候选路径验收。
`{id}`、`{key}` 和请求体需从自有 native system/source/version/merge 关系逐项绑定，
不能把文件 bundle manifest 或 catalog ID 直接充当原生请求。

执行前必须保留 previous/next 的 source/version/OSS ID、实际 MD5 与 SHA-256、
原部署指针/data_sources/settings、全部 merge 状态与顺序、数据/关系/权限基线，
以及 source-image-mount-served 的精确字节和当前认证 actor/范围。
必须有真实非授权/跨根拒绝对照、独占已有可恢复资源、断网策略、reload gate 观察、
系统源配置和 callback 失败的恢复顺序，以及完整业务读回和清理方案。
缺少其中任何一项都不进入原生写入；本轮未执行这些调用或恢复。
