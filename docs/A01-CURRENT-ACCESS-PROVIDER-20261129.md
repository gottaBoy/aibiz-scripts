# A01 当前 Access 源码候选

2026-11-29。两份维护源码已经用实际 A01 provider 的 496 个依赖完整编译，
生成精确私有档案 overlay；编译无缺失 API 或支持类替代，只有维护源码原有的
unchecked/unsafe 警告。候选也通过实际 Spring Boot archive loader 的非初始化
类来源检查。本轮没有运行八服务、HTTP、生产授权或完整 A01 回归。

`httpAcceptance=false`、`fullA01Acceptance=false`、
`typedRoot36Acceptance=false`、`eightServiceReplayExecuted=false`。
已有 r7 的 `currentAccess:false` 回执不改写；新的运行源码匹配须在后续重放中
由实际候选 JAR 路径和活 JVM class origin 证明。

## 手册要求

编译、原生 class loader 加载和源码匹配不代替真实认证/授权、多角色、过期、
跨中心和系统访问验证。保留未支持的 36 项 typed-root 及其他 A02/A03 gate，
不把 package/source 测试称为 HTTP 或完整 A01 通过。

## 本地实现观察

### 原始输入锁

| 输入 | SHA-256 |
| --- | --- |
| 实际 A01 provider | `d274d8486e9fcd959a5484bfbcc18002146b91c30bd23fada0adda07172185c8` |
| convergence package report | `a553af61f84e3861fca174e82989c3b9808a9fd9a1d871610945a780e89990b9` |
| convergence image report | `1072e628ff017eba815bd08baf24bda2b5b0f31a43343f26fc69c02fa184b82f` |
| 原 ibiz-modeling-core | `8301bae9dd54277aa51b5168fa70c49555ec000e3ef95bb0912aa256601f4abc` |
| BOOT-INF/classpath.idx | `acd016c9ca0d07a4f7713011adcb79d58bd00c62a3b941acca4de77960e45d84` |

原 provider 路径：
`.artifacts/convergence-images-20261121-r1/provider-context/ibizservicerunner-provider.jar`。
读取 package report 的 `packages.archives`，不误用其 `originalArchives`
中的较早归档作为编译输入；原 `originalArchives.before/after` 和
`originalCache.before/after` 一致性检查继续保留，cache fingerprint 为
`90e843e03f3db77a14c34c8ab4a093ff1740a97ae1b03a7b2a3719bb2550ab37`。

classpath.idx 的实际语法是 `- "basename.jar"`，没有 `BOOT-INF/lib/` 前缀。
解析器只接受此格式，依次解析全部 496 项，并与实际 provider 提取结果及包回执
逐项核对 entry/SHA/bytes；不使用其他 PLM provider 的 classpath。
r2 有序依赖清单 JSON 的 SHA 为
`9c8c72b7af22c4f7f3aa70bcaf97ec4b2b1d4cd0ddde2e913d2e9cba46cedf7a`。

### 维护源与全部输出

两份原本已脏的维护源仅只读，不编辑、不还原、不暂存：

| 源码 | SHA-256 |
| --- | --- |
| modeling/core/security/SystemAccessManagerBase.java | `937e6369c768dcaf0dc0516550a6a075eb719aca80e51d29b969f7fe2856394b` |
| modeling/core/util/PSDevSysUserHolder.java | `6c68f12d1ed00c2d2b7fee96f42400c6d49d0a9907525974dc758129f2032f8c` |

路径前缀：
`ibiz-service-hub/libs/ibiz-modeling-core/src/main/java/net/ibizsys/`。
源码在编译前后与候选使用时都按完整 SHA 核对，私有源快照为编译实际输入。
使用缓存 JDK17，`--release 11 -proc:none -implicit:none`、空 sourcepath，
授权目标编译 classpath 只有实际 496 个 JAR，没有合成授权 supporting classes。

实际发现恰好三个目标 class，均 major 55；任何额外输出在打包前拒绝：

| 输出 | 原 SHA-256 | 新 SHA-256 |
| --- | --- | --- |
| SystemAccessManagerBase.class | `86d1edd53cb320c58ac1bca9babc7f65ff4b564568081f2bf36491a59567cb37` | `6806ed906d37634c1e5e52355e88164d18ec713b41075bb91fb921e88c5184b3` |
| PSDevSysUserHolder.class | `44ebc5aed914fd791af665961a465272d9dad486279e42ba0089b1b1e703e7f1` | `517540f64aa674f384a754a100041ac2f170a1f9b34303ff5089006b37e6f0f8` |
| PSDevSysUserHolder$Entry.class | 不存在 | `714b490fbcfc806aa4df06ea6ad996872e13acbac73d7f3e698fceccc4524421` |

三类的完整 `javap -p -c -s` 均保留并审阅。Entry 包含实际账户名/ID、
employee ID/tenant 和 required flags 的快照比较；holder 的 native context
读取与 peek/push/poll、manager 对 holder guard 的调用与拒绝路径均可见。
这是源码/字节审查，不是这些权限分支的本轮业务验收。

另编译两个独立标准工具 class，均 major 55，不进入 modeling-core：
既有 `PrepareRuntimeArchiveOverlay` 和新增 `OwnedA01CurrentAccessProbe`，
后者 SHA 为 `f8359f70de5542198f3be01a1c4a4a831442efcb5889e195c7a689356f4b8ce7`。
工具源码、JDK manifest、452 个工具链文件、编译命令和全部 class 哈希均在回执。

### 精确档案差异

目标模块为 `BOOT-INF/lib/ibiz-modeling-core-8.1.0.584.1.jar`：

- 模块只有两个 class 替换和一个 Entry 新增；其余 1093 个 ZIP entry payload
  保持相同，原有 entry compression method 不变，新类 major 与原模块相同。
- 外层全部 593 个 ZIP entry（含目录）中仅该模块变化，其他 592 项不变。
  包回执列出的 573 个文件与目录 entry 数量分别记录，没有混为同一个计数。
- classpath.idx、配置、模型、其他 JAR 和应用 class 没有替换。
- 同一原包重复 overlay 得到相同 candidate 字节；r1/r2 两次目标候选也均为
  同一 SHA。原始 provider 保留原路径和原字节，原模块另有私有 rollback 副本。

| 候选 | SHA-256 |
| --- | --- |
| 新 modeling-core | `f01ccde6a8698aa3395c6dff0aa03c1a843135c7e497040f2dce095c693e2316` |
| 新 provider | `2e1883791fde6d4bd92d5c4c78ec69f638bdd6daf3c7f1f0c4687230b29d4fa0` |
| r2 report.private.json | `4450fc34ef0b7713f96c3e6dfa8db21099fea3d1a91ac9d8a010c6f9a0487b26` |
| candidate-selection.private.json | `8e22c1782fd21528596d8dfe8f73520713451d187ee4de45eb18a5cfff30f07b` |

r2 私有目录：
`.artifacts/owned-a01-current-access-provider-20261129-r2`。
选择文件只含显式 receipt/candidate 路径和两个完整 SHA，不含 match override。

### 来源与运行接入

离线首先用实际有序依赖加载候选模块，再通过候选外层原生 JarLauncher 的
`createClassLoader` 建立真实 `LaunchedURLClassLoader`，以 `Class.forName(..., false)`
读取全部目标类。三类 code source/resource 均位于：

```text
jar:file:<actual candidate provider>!/BOOT-INF/lib/ibiz-modeling-core-8.1.0.584.1.jar!/
```

实际 resource SHA 与三个编译输出逐项相等，没有调用 application main、
SpringApplication、SystemRuntime 初始化或 HTTP。
该项为 `runtimeObservation=false` 的 archive-loader 证据。

runner/replayer 仅在显式 candidate selection 下采用 overlay，并且：

1. 原始 image/package/provider/UAA 和原输入 hash 锁照常检查。
2. 重算原包到候选的完整 archive delta、编译源/工具链及所有相关输出哈希。
3. 新输入只能增加到原 plan，冲突或替换原 lock 被拒绝。
4. 原始 provider hash 通过后才选候选实际路径；原 `ownedHostRuntimeCommand`
   及活进程 cmdline/input witness 继续约束 `java -jar <candidate>`。
5. 后续 HTTP 矩阵结束后，用只读 observer 读取确切 owned provider PID 的
   活 class origin。manager 必须此前已经由 provider 加载；其他类如仅为检查
   而加载，会保留 `alreadyLoaded=false`，不计业务使用。
6. `currentSourceMatches.currentAccess` 从维护源/编译源、候选/运行 JAR、
   编译/运行 class 的七个 SHA 推导；不接收外部 matches 布尔值。
   原 `originalCurrentSourceMatches` 另存，其他 A01 source 校验保持原逻辑。

observer 作为单独私有 agent JAR，不修改 provider payload；manifest 明确禁用
redefine/retransform，代码没有 transformer、认证上下文写入或授权替代。
该 JAR 的 SHA 为
`91878a53832ae98e3a8e8ab4d96ae7e51d48d411edd87e17b6644f22ce6c25a6`，
也纳入显式 candidate plan 输入锁。
本轮没有执行活 JVM attach；此后的实际进程检查和 HTTP 结果仍待协调端重放。

## 当前版本验收证据

```sh
node scripts/prepare-owned-a01-current-access-provider.mjs \
  --output .artifacts/owned-a01-current-access-provider-20261129-r2
```

已封存目录不可复写；重放打包须用新的输出目录。
r2 编译/打包在独立 user/net/mount/PID/IPC/UTS namespace 和自有 systemd unit 中，
MemoryMax 2 GiB、swap 0、CPU `200000/100000`、TasksMax 128。
宿主根 ro，只开放自己的私有输出和 1 GiB runtime tmpfs；
保留输出限 768 MiB，总预算低于 2 GiB。实际 r2 memory peak
`1045520384` bytes，保留输出约 291 MB；runtime 已清空，确切自有 cgroup 已消失。
没有 dependency download、Docker、共享数据库/缓存、部署或重启。

普通 source/plan 单测 28/28；显式私有候选验证 29/29，分别记录，
不相加当作 57 条独立功能验收。私有验证也在 2 GiB/零 swap/CPU200%
独立 namespace 内执行，实际重读全部 ZIP payload 和 class origin 证据。

| 检查 | SHA-256 |
| --- | --- |
| 普通 28 项 TAP | `a9fa3f176c9d0fc96ac9f0f7ea9e5f64ba75339f06597721b04f2ce740c67f1e` |
| 私有 29 项 TAP | `5223507feac6c24d2a56ca859aed4d65855f893bf60ae2e213bba68a957d89c6` |
| 私有验证 report | `3ee806458bbec8207dc539ac7b183fd93f61dcff3bf335ef8b8919ef07e05e86` |

私有验证目录为
`.artifacts/owned-a01-current-access-verification-20261129-r4`，
该回执绑定最终七个执行源码/测试文件的 SHA；较早 r3 的 29 项通过记录保留原样。
之前的 verification r2 因 systemd unit 未继承调用目录，未找到相对测试路径，
0 项测试执行；失败日志保留，改为显式 working-directory 后通过。
它不是编译失败，也未执行八服务。源码/候选准备没有发现编译缺口。

### 后续精确命令

以下命令只供协调端审查后执行，本轮未运行：

```sh
node scripts/replay-owned-a01-host.mjs --execute \
  --output .artifacts/owned-a01-host-replay-20261129-current-access-r1 \
  --label a01-access-20261129-r1 \
  --current-access-provider-receipt \
    .artifacts/owned-a01-current-access-provider-20261129-r2/report.private.json \
  --current-access-provider-sha256 \
    4450fc34ef0b7713f96c3e6dfa8db21099fea3d1a91ac9d8a010c6f9a0487b26
```

它会保留旧计划的原始输入检查，密封当前执行源码 closure，创建新 plan/runtime，
并在所选候选和真实进程类来源之间建立证明链。不会覆盖 r7 或改写旧回执。

## 待决策/阻塞

编译与精确 overlay 已完成，无合成 supporting classes 或编译缺口。
尚未执行新的八服务 replay、活进程 attach 或 HTTP，所以没有本轮
`currentAccess:true`、新 HTTP 通过数或完整 A01 声明。
原未支持 typed-root36 及 A02/A03 权限 gate 仍保留。
维护 Hub 源码保持原来的脏状态和原 SHA，没有 stage/commit/push。

另按协调端优先指令修复了 M01 普通测试的私有文件依赖：
无 `.artifacts` 源码副本 243 项通过、显式原私有证据 246 项通过，
新 r6 仍为六份 whole-SQL 相等及 245 actor 检查，旧 318 项仅为历史结果；
详见两个 M01 文档的当前可移植性补证，不与本节 A01 测试混计。
