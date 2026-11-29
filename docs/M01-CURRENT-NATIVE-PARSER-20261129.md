# M01 当前源原生解析与离线生成

## 普通测试可移植性补证

2026-11-29，修复 scripts `4349803` 中两处普通测试无条件读取私有 r4 文件的问题。
默认两套测试只依赖维护源码、契约和 Git 历史，不读取 `.artifacts`；
继续检查精确已提交 SQL delta、伪造历史观察拒绝、旧 native contract 拒绝和未知漂移。
真正的 r4 receipt/model 检查仅在显式设置 `M01_PARSER_RECEIPT` 后定义并执行，
没有复制原始回执到源码 fixture，没有伪造成功观察或跳过失败。
证据参数一旦设置，缺文件、哈希不符或 native 结果不符均正常失败。

用只复制必要源码的临时目录执行两套普通测试，目录前后均无 `.artifacts`，
`M01_PARSER_RECEIPT` 未设置，243/243 通过；只读复用维护 vendor 的 Git object store
以提供固定提交历史，`GIT_OPTIONAL_LOCKS=0`，不依赖私有运行证据。
源码副本已删除；证明回执
`.artifacts/m01-source-only-portability-20261129-r1/report.private.json`，
SHA `9d9d83e29a3dbb4a4a6e4d06cf26eff920baf6b22bd4c8794cf0e4f969ee8fe6`。

更新冻结测试哈希后重放新的 r6 原生执行，15 actor、245 检查、六次实际生成及
六份 whole-SQL 字节比较全部通过。r6 保持 1 GiB、零 swap、CPU200% 的隔离，
memory peak `250761216` bytes；H2 关闭、runtime 清理且确切自有 cgroup 已消失。
显式私有证据测试为 246/246，通过原 r4 哈希 guard 和当前 r6 的实际输入/输出检查：

```sh
node --test scripts/tests/native-service-candidate.test.mjs \
  scripts/tests/current-central-member-parser.test.mjs
M01_PARSER_RECEIPT=.artifacts/m01-current-native-parser-20261129-r6-portable-tests/report.private.json \
  node --test scripts/tests/native-service-candidate.test.mjs \
    scripts/tests/current-central-member-parser.test.mjs
```

| 当前补证 | SHA-256 |
| --- | --- |
| native-service-candidate 测试 | `07b757ed31d2b784a670bc962322eff1511991e1c4e4e9c078addec02358e4a3` |
| current-central-member-parser 测试 | `719da5fad1844d470c69fc3441a761e37d0c5deb8c777dbc4d58f716deb1f814` |
| parser runner | `35ae6af73b80daafbc689829cdf7e62a7006827f4af04258b626a656ef05a9f6` |
| r6 report.private.json | `3f92acdbf0ad6af3e28c883eebe250abb220f624ca7b7982f1fb868b1e6627d7` |
| 显式证据测试 TAP | `f7500dfe5c3005d14429891604e6ce91eb62d98934c07b03accf757ecd69d4d0` |

显式 TAP 位于 `.artifacts/m01-private-evidence-focused-20261129-r6.tap`。
原 r1-r5 和下面的 318 项结果均为不可变历史，不能与本次 243/246 两种模式重复相加。
当前 SQL、厂商/hash guards、245 actor 检查、受控边界和权限未验收状态没有放宽。

## Canonical SQL 与 r5 历史快照

2026-11-29，source revision：
`central-member-vendor-canonical-sql-v1`，
维护基提交 `82cb9cd192b778544762322839be9fe35409bec7` 加唯一 SQL 括号补丁。
当前 parser 结果 contract 为
`current-central-native-parser-result-v2-canonical-sql`，
外层 receipt 为 `current-central-native-parser-inspection-v2-canonical-sql`。
旧 r1-r4 保留为历史，不被 v2 校验器接受为新通过结果。

### 手册要求

当前修正证明离线生成的字节可重复性；合成 actor、元数据代理和 H2
不等于生产授权。`parentClosure=false`、`nativeAcceptance=false`，
全角色、有效期、访问模式与 system access 仍开放。

### 本地实现观察

唯一维护源变化是成员 MYSQL5 的 CUSTOM 条件采用 r4 真实厂商生成的 AND
组括号，文件 SHA 从已提交 `c57101c8a8a0566a50eaa0bd580e65d827a1bf10aca49c34b2d6eb99bd26ecd3`
变为 `26e1c583988634c7b8135b149b4f77708158e08ce42d557963d802de149b91bc`。
PSDevSln `cfdd1b068109b0c08c8c1e0a20ac6f82ab8cb18677932dc3c4b1849433b284e5`
与 ModelAPI `fa82a0a59c315930448d998f14096cca5c9bb08d0047b5afd69919d2506328ba`
保持只读。字段、session kind、中心范围、管理员 SQL、其他 JSON 字段和非可选
条件不变。精确替换与完整对象回退比较证明只有一个字符串改变。

实际库、classpath 顺序和工具链与下方 r4 历史观察相同：488 个依赖、
452 个工具链文件前后核对，16 个目标 native class entry 与实际 JAR 对齐，
20 个解析文件按 current/fixed96e 分域记录。
当前 `frozenParserInputs` 锁定新生成器/测试/fixture 及两个只读关键模型；
说明文档不作为可执行输入，以避免回执哈希与文档回写形成循环。

Java fixture 已删除原先只允许组括号差异的比较分支。
每次真实 `generatePSDEDataQueryCode` 返回后必须同时满足：

```text
source.getQueryCode().equals(generated.getQueryCode())
conditions(source).equals(conditions(generated))
querySQL(source).equals(querySQL(generated))
```

不删除空白、不忽略括号、不做 SQL 归一化，也不允许部分生成失败算作
canonical 通过。当前成员绑定恰好一次，固定 96e 成员绑定为零。
MyBatis 原生参数绑定、H2 查询、元数据代理及未验生产边界与原范围相同。

### 当前版本验收证据

r5 时间为 `2026-11-29T16:42:01.396Z` 至 `2026-11-29T16:42:05.619Z`。
六次实际生成比较全部为 true，15 组合成 actor 的 245 项 native 检查通过：

| 版本/分支 | queryCode | 有序 CUSTOM 条件 | 完整执行 SQL | 完整 SQL SHA-256 |
| --- | --- | --- | --- | --- |
| current / CurDCAdmin | 相等 | 相等 | 相等 | `7a5e1111bb5ba77a729d6240da4b7db4f1cfe1344b372b7c1160980d097c12e6` |
| current / CurDCSLNAdmin | 相等 | 相等 | 相等 | `fde8be34bb7958477fc78f38ab6e046892e4c6acfee4f11699d658fad5194a7e` |
| current / CurDCSLNUser | 相等 | 相等 | 相等 | `17a8975627e5fd4e9287e0c744e12661a975a015459d177dc0e5865140e14dcd` |
| fixed96e / CurDCAdmin | 相等 | 相等 | 相等 | `7a5e1111bb5ba77a729d6240da4b7db4f1cfe1344b372b7c1160980d097c12e6` |
| fixed96e / CurDCSLNAdmin | 相等 | 相等 | 相等 | `fde8be34bb7958477fc78f38ab6e046892e4c6acfee4f11699d658fad5194a7e` |
| fixed96e / CurDCSLNUser | 相等 | 相等 | 相等 | `eeeeec698879a2d5175b5e4c2b06f2dca310ee2b3b178b3497e7b0c1d503fc7e` |

完整 SQL 仍指探针按原始厂商 queryCode/有序条件组合出的执行文本，
原始生成模型单独保留，不把组合器称为厂商生成器。
非成员、匿名、跨中心、错误身份键、null/空值和注入字符串覆盖保留；
管理员分支及所有 15 组结果没有回退。另将 r5 与不可变 r4 的整个 245 项
`checks` 数组逐项深比较，结果完全相同，fixture 全列快照也同为
`f027efb2298cc772123b56bfa4a9d0f05b36a08ea4d97db71cb118e19f490578`。
匹配身份的过期/ACCMODE=0 样本仍返回，
不据此关闭权限语义 gate。

```sh
node scripts/inspect-current-central-member-parser.mjs \
  --output .artifacts/m01-current-native-parser-20261129-r5-canonical
M01_PARSER_RECEIPT=.artifacts/m01-current-native-parser-20261129-r5-canonical/report.private.json \
  node --test scripts/tests/current-central-member-parser.test.mjs
```

重放必须用新的空输出目录。含真实 r5 回执的 parser 测试 35 项、来源/篡改测试
209 项、相关契约 74 项，共 318/318，无失败或跳过。
TAP 为 `.artifacts/m01-canonical-member-focused-20261129-r1.tap`，
SHA `1a65d9ae2606546ce8fccc78daedb6c9ace2ec6fdc315777553ed5763ef9e2b9`。

| 交付/当前输出 | SHA-256 |
| --- | --- |
| runner | `35f1ffcfa050612e9d99400189d9e9d6cd7bd2c90a65eda34eb24c9cac7097fb` |
| parser 测试 | `94bdd70854b945753d2a50712071e2f5bd1588074b3658902d3c37da0239a1a0` |
| Java fixture | `aa02e15b77266258f3cc6e53f63742bdd687a0f5d18d4d143c788393e9d24c3d` |
| r5 report.private.json | `9fa296673128ba42860960523c93d0288b1b294f35f43a27755ef1e5c1cbb698` |
| r5 native-result.private.json | `378ea1b2cac01ddbf8de90e8eb10e87ff4a76281a4987bfbb378f4db0e740021` |

仍沿用单独 network/mount/PID/user/IPC/UTS namespace、只读宿主根、
1 GiB MemoryMax、零 swap、CPU `200000/100000` 和 256 MiB runtime tmpfs，
没有 writable host bind。r5 memory peak `241913856` bytes，约 231 MiB；
最终私有目录 `16763687` bytes，运行时与保留证据均远低于 1 GiB 磁盘预算。
H2 已关闭、全部 fixture 列前后相同、runtime 为空，自有 cgroup 已消失，
unit 为 not-found/inactive。没有操作协调端 A01 r7 资源或共享服务。

### 待决策/阻塞

括号 canonical 修正与六份离线生成字节复现已完成，不再保留原括号决策 gate。
生产 SystemRuntime/DBDataService、真实 HTTP/session/权限和完整发布流程仍未验，
元数据代理、合成参数、执行 SQL 组合与 H2 列类型边界仍明确存在；
父任务与 expiry/access-mode/system-access 不关闭。

当前 runner 前后核对原 r1-r4 四份回执 SHA，原 r4 只被识别为
`historical-uncanonical-observation-only`，其 `currentCanonicalAcceptance=false`，
旧输入仍是 c571、旧结果仍为五份字节相等；r5 是新的来源和新的回执。
以下原版内容来自 scripts `71c9698`，保留为版本化历史说明；
其中“当前”仅指当时的 c571/r4 来源，旧命令与 30 项结果不代表新版本。

## 历史观察：71c9698 的 r1-r4

2026-11-29。实际缓存的 native model parser、厂商 SQL 生成器和 MyBatis
参数绑定器均已在自有隔离进程中执行；15 组合成身份输入、245 项原生解析/
SQL 检查通过，绑定最终回执的专项测试 30/30 通过。
`parentClosure=false`、`nativeAcceptance=false`，不关闭父任务或运行权限验收。

本轮只新增四个文件：
`inspect-current-central-member-parser.mjs`、
`tests/current-central-member-parser.test.mjs`、
`fixtures/CurrentCentralMemberParserProbe.java` 和本文。
上一轮五文件、旧 Java/H2 探针及历史回执均保持原字节。
没有 Docker、共享 SQL、缓存、注册中心、服务操作、部署、重启或提交操作。

### 历史 r4 手册要求

Modeling、Development、Data Model 与 API Reference 仍为独立验收能力。
本轮 native 类型解析和隔离 SQL 返回不能代替真实认证身份、全角色授权、
跨中心/系统访问、有效期和编辑保存读回。READ 也不是行隔离的充分证据。

### 历史 r4 本地实现观察

### 当前源与固定负控

实际模型根为
`vendor-upstream/ibizmodeling-standard/modelapi-core/src/main/resources/model/net/ibizsys/modeling`。
先核对上一轮冻结文件及 fixture 中七输入的全部 SHA；下列三个关键当前输入
没有降级到 96e：

| 当前输入 | SHA-256 |
| --- | --- |
| `PSSYSSERVICEAPIS/ModelAPI.json` | `fa82a0a59c315930448d998f14096cca5c9bb08d0047b5afd69919d2506328ba` |
| `PSMODULES/SysDesign/PSDATAENTITIES/PSDevSln.json` | `cfdd1b068109b0c08c8c1e0a20ac6f82ab8cb18677932dc3c4b1849433b284e5` |
| `CurDCSLNUser/PSDEDQCODES/MYSQL5.json` | `c57101c8a8a0566a50eaa0bd580e65d827a1bf10aca49c34b2d6eb99bd26ecd3` |

成员 SQL 路径前缀为
`PSMODULES/SysDesign/PSDATAENTITIES/PSDevSln/PSDEDATAQUERIES/`。
当前来源为维护提交
`e6a61c450939fa4afb369fbd368d7200718934d2` 加已审结构化条件补丁，
包含 `87e634326a39a303b253b3ff05659046961e7a9e` 的中心发布。

负控只从固定提交
`96e9e54e5a20c0eea7f9ada21bdd1a38177caf9f` 用精确 `git show <commit>:<path>`
读取三个覆盖文件，并核对其完整 SHA：

| 固定 96e 覆盖输入 | SHA-256 |
| --- | --- |
| ModelAPI | `9d149f310a527954d003dc7eff669a9cb34cf85e9d6c6b7b7c67233f99684428` |
| PSDevSln | `e3be8184e95dc32b011d733416e89b04f746ffc556911ecc50695849839100e9` |
| 成员 MYSQL5 | `d3bd98b9670bab408a9f4f60e41b052574b9bc40a9a99b85bad7ed1935e81844` |

负控的其他依赖由只读当前模型根提供，不称为整个 96e 工作树。
回执按 `scope=current/fixed96e` 分别记录实际读取文件，共 20 个不同输入：
当前整实体、七份链接 SQL、服务发布、所需实体与关系，以及三个历史覆盖。
每次解析前后均比对实际文件字节和 native loader 的 JSON；外层再次核对全部
已读取路径 SHA。嵌入实体的关系/字段也由实际 native 类型解析，不另造关系。

### 实际 Parser

探针的 `TrackingModels` 只增加路径/字节记录与显式历史覆盖适配。
当前路径调用真实 `PSModelServiceImpl.getObjectNode`；之后使用其实际
`getPSModelObject`、`getAllPSDEDataQueries`、`getAllPSDEDataQueryCodes`、
`getJoinPSDERMust` 和 `getPSDEFieldMust`。
整体 PSDevSln 保留七条查询；七条 MYSQL5 modelref 的解析 ID 均等于原始路径。

实际类型读回：

| 属性 | 原生结果 |
| --- | --- |
| join / relationship | `1N` / `PSDER1NImpl` |
| group | `PSDEDQGroupConditionImpl`，AND，只有一个条件 |
| condition | `PSDEDQFieldConditionImpl`，EQ |
| field | `PSPickupDEFieldImpl`；name `PSDEVUSEROBJID`，id `PSDevUserObjId` |
| variable / value | `SESSIONCONTEXT` / `SRFPERSONID` |
| non-optional | `isIgnoreEmpty() == false` |
| 96e 负控 | 同一位置的 native group 为 null |

当前整份 ModelAPI 也由 native service API 模型解析，确认中心
FetchDefault 为 POST/READ；固定 96e 模型没有该方法。
三查询 dataset union 保持 `CurDCAdmin, CurDCSLNAdmin, CurDCSLNUser`。

### 实际厂商生成器

本机存在且已调用：

```java
new PSDEDQSQLCodeGenEngine(metadataRuntime, new MySQL5Dialect())
    .generatePSDEDataQueryCode(actualNativeQuery, null)
```

完整类名为
`net.ibizsys.central.plugin.util.dataentity.ds.util.PSDEDQSQLCodeGenEngine`。
缓存 `ibiz-plugin-util` JAR 含此类，`javap` 在相同隔离环境内确认真实构造器及 API。
源码 `RealtimeDEDataQueryCodeRuntime.preparePSDEDataQueryCode` 使用同一构造器和调用；
其来源与引擎源码 SHA 均保留在回执。没有调用可能写入的 GenerateCode 服务端操作。

当前三分支和固定 96e 三分支共六次实际生成全部成功。
比较完整 `queryCode` 和有序 CUSTOM 条件列表，保留原始模型及全部 SQL 文本：

| 分支 | 当前与链接 SQL | 固定 96e 与链接 SQL |
| --- | --- | --- |
| CurDCAdmin | 完整 queryCode/条件一致 | 一致 |
| CurDCSLNAdmin | 完整 queryCode/条件一致 | 一致 |
| CurDCSLNUser | queryCode 一致；成员条件多一层显式组括号 | 一致，继续缺少身份绑定 |

当前成员条件的唯一精确差异为：

```sql
-- 已提交 SQL
AND t41.`PSDEVUSEROBJID` = #{ctx.sessioncontext.srfpersonid}
-- 厂商生成结果
AND ( t41.`PSDEVUSEROBJID` = #{ctx.sessioncontext.srfpersonid} )
```

实际空白和整段 EXISTS 也保留于私有输出；比较没有进行泛化 SQL 归一化。
新探针只接受已明确描述的这一处组括号差异，保留
`wholeConditionsEqual=false`、`wholeSQLByteEqual=false`，
并验证生成结果仍只有一个可信 session 身份绑定。
没有修改已冻结的 SQL、生成器或模型以抹平差异。

| 完整 SQL 输出 | SHA-256 |
| --- | --- |
| 两版本 CurDCAdmin | `7a5e1111bb5ba77a729d6240da4b7db4f1cfe1344b372b7c1160980d097c12e6` |
| 两版本 CurDCSLNAdmin | `fde8be34bb7958477fc78f38ab6e046892e4c6acfee4f11699d658fad5194a7e` |
| 当前链接成员 SQL | `7740b1bef910dbcf156eba2e54ad12f5ac4a9583d06cd7912afd69795f5857a2` |
| 当前实际生成成员 SQL | `17a8975627e5fd4e9287e0c744e12661a975a015459d177dc0e5865140e14dcd` |
| 固定 96e 成员 SQL | `eeeeec698879a2d5175b5e4c2b06f2dca310ee2b3b178b3497e7b0c1d503fc7e` |

这里的完整 SQL 是探针将厂商返回的完整 `queryCode` 与其有序 CUSTOM 条件
组合后的执行文本。生成器本身的原始模型输出另外逐字节封存；
不把这段执行文本组合器或差异比较器称为厂商 SQL 生成器。

### 依赖与类

classpath 顺序及全部 488 个 JAR 的完整 SHA 来自现有 r3 依赖回执：
`.artifacts/plm-source-fixes-provider-20261129-r3/report.private.json`，
SHA `5e605b262c02be4c19bc90b1780bf5d1f26d56da1b89e05fc6edb1eeb134b06b`。
使用其已缓存 r2 dependency 路径，不下载、不安装，也不复制整个 classpath。
全部依赖在执行前后逐项核对；这不是声称整个 r3 provider 启动过。

| 关键 JAR | SHA-256 |
| --- | --- |
| ibiz-model-8.1.0.584.1 | `6caab7ad89e7078db7255565cacc84727ed99a7dbb4d8e6fea85a8b3db874feb` |
| ibiz-runtime-8.1.0.584.1 | `5c083a340ee7ca2b92320788256e0a710bc4a808e481f793710d0aa76df5945c` |
| ibiz-plugin-util-8.1.0.584.1 | `1c33f8eae5863abf9b29855126496287f190dd6e855b4124ea8947335a570ff8` |
| mybatis-3.5.9 | `75dc886b6b0a0a1a2a1c6cb3d3ca6d393a0b53a51d43464fd01243cf979e1fdc` |
| h2-1.4.200 | `3ad9ac4b6aae9cd9d3ac1c447465e1ed06019b851b893dd6a8d76ddb6d85bca6` |
| jackson-core-2.11.3 | `78cd0a6b936232e06dd3e38da8a0345348a09cd1ff9c4d844c6ee72c75cfc402` |
| jackson-databind-2.11.3 | `5eb2fa8403a077a15391b80f43784fe09f8787863f5c6f53cc9edd710fd3c1ae` |
| jackson-annotations-2.11.3 | `6519b3811cb1c0afbbdab74fd841b0b34f3a489fccb43e9f981da1328d8ec23d` |
| commons-io-2.19.0 | `824268919b4b62f9f40f08c54381de5993b078f58667e332d17348ae019d72b9` |
| spring-core-5.3.1 | `6ee995055163c59703be237be59f0565acb97c9d42c5d60df2bf3a4b4c6ef6e9` |
| spring-jcl-5.3.1 | `31081cbd5bdfb2cc80d50f11d59deb6a410b1f21593af9e20f6ec6b4c0fe220d` |

16 个实际目标类的 code source、class entry、完整 SHA 与 major 均记录，
再从对应已锁定 JAR 提取该 entry 校验，未仅相信包名。关键 class SHA：

| 类 | SHA-256 / major |
| --- | --- |
| PSModelServiceImpl | `7098a58034c1b499c4f2b0525691140a7ba1886ddba5f8df9d4d8ee6b692cf6b` / 55 |
| PSDEDQSQLCodeGenEngine | `5a18fa5d59a7fd8300a9ffce53fcd532c8f7423846690fb80baa3cf7e1de9655` / 55 |
| MySQL5Dialect | `70419529ff783f8b291f9adc8c6ce184faacd9be19ef810bde8737dc6b3fccc5` / 55 |
| PSDEDQFieldConditionImpl | `8a3f88a0f3d519cae42108894201b011584a1d17c3c236decf4a31f5e8eb466a` / 55 |
| PSPickupDEFieldImpl | `05587902680139c8ca8e4363b5689dd6ab386efa3f128a38b8653b54309a7a21` / 55 |
| SqlSourceBuilder | `96516a23c4af109b847981fbbf2f9704129be39c5fd5e86ec0379d9a94d9c7d2` / 52 |
| DefaultParameterHandler | `fbbb64bfe5482f78ed0b086118fd0a57f1dd52b1e6e07f7704bc7525fb261498` / 52 |
| H2 Driver | `7816b95264903465ac72e31e0909bbe6003fc9524355fc3aea267b614266b1f7` / 51 |

使用缓存 Temurin `17.0.20+8` 编译/执行新 fixture；工具链原 manifest
SHA `843b2f703335c5e1a3007389b24fa52b4aa2fc4b29f9a8767b602129bd7f5b3d`，
其 452 个文件全部前后核对。Java launcher SHA 为
`0cd543f9949605b5eccb1d2b98c2b8637bb0953f0b5087208393b4b7ded73c1a`；
新主 class SHA 为
`dd87c2b881cc5113074c3b00f8826bfc90c3dd09eafc1086e081f2b8cb091e0a`。
完整工具链文件、其余 class、四个编译输出及八份审查源码的 SHA 均在私有回执。

### 历史 r4 验收证据

最终 r4 时间为 `2026-11-29T16:22:28.324Z` 至 `2026-11-29T16:22:32.394Z`。
运行及检查命令：

```sh
node scripts/inspect-current-central-member-parser.mjs \
  --output .artifacts/m01-current-native-parser-20261129-r4
M01_PARSER_RECEIPT=.artifacts/m01-current-native-parser-20261129-r4/report.private.json \
  node --test scripts/tests/current-central-member-parser.test.mjs
```

重放生成必须使用新的输出目录；已封存的 r1-r4 不覆盖、不清空。
30 项测试包括冻结输入/未知漂移/symlink 拒绝、资源隔离合同、非可选身份、
生成失败显式保留、括号差异不可隐藏、真实 r4 输入/输出哈希及清理复核。
新文件空白检查通过，没有运行全量 scripts 或触发依赖服务。

15 组合成 actor 参数覆盖成员、其他成员、非成员、两类管理员、跨中心、
login/grant 非身份键、匿名、null/空 person 和注入字符串。
真实 `SqlSourceBuilder` 解析 native 占位符，真实 `DefaultParameterHandler`
向 H2 PreparedStatement 绑定参数；只允许 session person 和 data center 两条属性。
请求数据中的 person 覆盖值不参与 session 绑定，未知属性在 JDBC 执行前拒绝。
每个 actor 都执行两版本的三份链接查询、三份实际生成查询及两类 UNION。
当前与生成结果一致，96e 非成员披露被真实重现，两条管理员分支没有回退。

六个 fixture 表来自真实实体全部字段，采用受控 `VARCHAR(2000)` 类型。
全部列执行前后快照 SHA 均为
`f027efb2298cc772123b56bfa4a9d0f05b36a08ea4d97db71cb118e19f490578`，
H2 连接退出前关闭；没有数据库文件或业务账号写入。
匹配身份的过期/ACCMODE=0 样本仍返回，明确保留未验收语义。

### 隔离与清理

执行在唯一 `aibiz-m01-parser-*` systemd user unit 内完成：
MemoryMax `1073741824`、swap `0`、CPU `200000/100000`、TasksMax `128`。
JVM、javac、javap 及内层 Node 都在单独 network/mount/PID/user/IPC/UTS
namespace；实际 namespace 与父进程不同，`/proc/net/dev` 仅有 lo。
宿主根挂载为 ro，没有 writable host bind。
只开放 256 MiB 自有 runtime tmpfs，另有各 1 MiB 的 `/tmp`、`/run`；
编译文件在那里生成并清理。保留输出额外限制 64 MiB，合计小于 1 GiB。

实际 cgroup memory peak `248139776` bytes，约 237 MiB。
r4 最终保留证据 `16760362` bytes；四次尝试合计约 62 MiB。
各次运行均已退出，最终 unit 为 not-found/inactive，确切自有 cgroup 已不存在，
runtime 目录为空。未操作协调端 A01 的目录、namespace、端口或进程。

### 输出与失败保留

私有 r4 目录包含原始命令输出、API 签名、完整 native JSON、六份生成模型与
六份完整 SQL。凭据、生产人员 ID、token、业务数据不在输入或公开摘要中。

| 交付/回执 | SHA-256 |
| --- | --- |
| 新 runner | `73e7e73376c2d6d0ed604e0c7935716d3af6e70aeb9b1186980d756d1564bf73` |
| 新测试 | `d659125dd1d00925cd70e631c79179552d05ec322c7cd09f2b132185dc5c9139` |
| 新 Java fixture | `14018cc969e13342374fe8be6e6ef11f7200ab900189e786abfb70226dc55404` |
| r4 `report.private.json` | `6466f856e07cee9bab7495219e701423689e630848f9d29613ff9664bcad044e` |
| r4 `native-result.private.json` | `3d6c01716b29d661a97595cd66482c6a4d4afd69ed8727027457227bcfb6483c` |
| 专项 TAP | `c31030236ee9a5497138d08a191c3b6a49667acad7023b4dd346913071e8b938` |

TAP 位于 `.artifacts/m01-current-native-parser-focused-20261129-r4.tap`。
所有实际读取源、全部依赖和编译/生成输出均有精确哈希，没有只做标签比对。

| 尝试 | 结果和修正范围 |
| --- | --- |
| r1 | 原生 parser 拒绝探针用大写 field name 充当模型键；修正新探针的元数据查找，未改模型，失败日志和清理证据保留 |
| r2 | genuine parser/查询检查通过；四次生成因只读代理尚未实现 `isEnableLogicValid` 明确失败；按已审源码补充 native `model.isLogicValid()` 映射，没有假定 false |
| r3 | 六次真实生成、245 检查通过，并发现当前成员组括号差异 |
| r4 | 增加强断言和完整生成输出封存后重放，六次生成、245 检查及 30 项专项测试通过 |

r1-r3 回执 SHA 分别为
`4e5af91739d7092be422ca3d2d7070e577bf3eeebcf0c402199f88c985fef94f`、
`0756e64cbc8b5da437ee7b5f10ac4700ffc8f189c5568da65ce38c6fceeee05a`、
`00876cdfcb28b38b0873e7358615d540ecc41cc0cadcc88ecad6e211d185f5b2`。
它们保持原样，未把失败改写为成功。

### 历史 r4 待决策/阻塞

本轮证明缓存厂商生成器存在且可离线调用，关闭了“只有字符串投影、没有实际生成”
这一具体证据缺口；当前成员 SQL 仍有明确括号字节差异，canonical serialization/
发布取舍留待审查，不改冻结来源。

仍被控制的边界逐项保留：元数据型 `ISystemRuntime/IDataEntityRuntime` 代理、
合成 session/data 参数映射、native code/condition 到执行 SQL 的组合、
H2 fixture 列类型，以及直接 MyBatis/JDBC 的查询执行。
代理只提供实际读取模型的元数据，未知运行时调用立即失败并进入生成失败记录，
没有替换真实 parser、dialect、generator 或参数绑定类。

未执行生产 SystemRuntime/DataEntityRuntime 初始化、DBDataService、HTTP/认证/
权限入口、共享 MySQL、编辑保存、真实账号映射或完整发布生成流程。
全角色、有效期、访问模式和 system access 仍开放，父任务不关闭。
下一步可审查 r4 的原始生成模型、完整 SQL 差异及代理调用列表，再独立决定
是否在获准的自有后端运行环境推进实际会话、数据服务和权限回归。
