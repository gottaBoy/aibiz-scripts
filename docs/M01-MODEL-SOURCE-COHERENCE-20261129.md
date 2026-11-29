# M01 当前模型来源与生成一致性

日期：2026-11-29。当前七项受控输入、成员结构化条件及引用的 MYSQL5
谓词已对齐；这是源码与隔离 SQL 验证，不是运行版本、完整权限或 Modeling
编辑流程验收。没有执行共享数据库、缓存、注册中心、Docker、部署、reload
或服务重启操作，没有 stage、commit 或 push。

## 手册要求

Development、Data Model、API Reference 和 Modeling IDE 是独立能力，
不由 PLM 手册导航或 READ 标记代替验收。真实身份映射、当前用户行隔离、
跨中心拒绝、完整角色、有效期和系统访问语义仍须分别验证。
本轮没有关闭这些能力项，也未修改既有检查表。

## 本地实现观察

维护源位于
`vendor-upstream/ibizmodeling-standard/modelapi-core/src/main/resources/model/net/ibizsys/modeling`。
检查开始时该仓库干净，HEAD 为
`e6a61c450939fa4afb369fbd368d7200718934d2`。

| 来源 | 已核对的变化 |
| --- | --- |
| `96e9e54e5a20c0eea7f9ada21bdd1a38177caf9f` | 历史基线；成员 EXISTS 没有当前身份条件，中心尚未发布 FetchDefault |
| `87e634326a39a303b253b3ff05659046961e7a9e` | 只在 ModelAPI 的 PSDevCenter 增加 FetchDefault，POST、READ、Default dataset、FilterDTO 输入和 PAGE 输出 |
| `e6a61c450939fa4afb369fbd368d7200718934d2` | 只在成员 MYSQL5 条件增加 `PSDEVUSEROBJID = #{ctx.sessioncontext.srfpersonid}` |
| 本轮本地模型修复 | 在权威 PSDevSln 的 CurDCSLNUser 成员 1:N join 增加同一 SESSIONCONTEXT 条件；其余 JSON 路径不变，文件补末尾换行 |

发现的问题不是 SQL 缺少身份绑定：当前 SQL 已正确绑定，但其结构化来源仍是
旧的无身份 EXISTS。仅更新生成器的服务 SHA 会保留这个生成回退风险。
本轮只修复以下结构化位置，没有编辑当前 MYSQL5 文件或 ModelAPI：

```text
PSMODULES/SysDesign/PSDATAENTITIES/PSDevSln.json
/getAllPSDEDataQueries/3/getPSDEDQMain/getChildPSDEDQJoins/0/getPSDEDQGroupCondition
AND / SINGLE EQ / PSDEVUSEROBJID / SESSIONCONTEXT / SRFPERSONID
```

该组只有一个条件，没有 `ignoreEmpty`。中心 DATACONTEXT 范围、CurDCAdmin、
CurDCSLNAdmin、三查询 dataset UNION、方法 READ 和 grid handler READ 均保留。
成员身份不是 LOGINNAME，也不是 PSDEVSLNUSERID。真实会话 person 与开发用户
对象之间的映射没有在本轮执行验证。

### 当前输入

下列路径相对上述模型根。完整文件 SHA 被生成器和 fixture 同时锁定：

| 输入 | SHA-256 |
| --- | --- |
| `PSSYSAPPS/Central/PSAPPDEVIEWS/PSDevSlnGridView.json` | `b4c04b664cbcd1508edcaa684fd510de7b2a885139367d6fe02b834b77c1e5ce` |
| `PSSYSAPPS/Central/PSAPPDATAENTITIES/PSDevSln.json` | `7a447b9b968aad98c62e358418d5eaa17a7b37d0007222cb89762e6a53f21f4b` |
| `PSSYSSERVICEAPIS/ModelAPI.json` | `fa82a0a59c315930448d998f14096cca5c9bb08d0047b5afd69919d2506328ba` |
| `PSMODULES/SysDesign/PSDATAENTITIES/PSDevSln.json` | `cfdd1b068109b0c08c8c1e0a20ac6f82ab8cb18677932dc3c4b1849433b284e5` |
| `CurDCAdmin/PSDEDQCODES/MYSQL5.json` | `bdaf03403febd4b2fecd04919fa8bea4f58866ad7d4661eb47b55ab818708b29` |
| `CurDCSLNAdmin/PSDEDQCODES/MYSQL5.json` | `84ff636105da5a55adf3d86036c3ff20e30d19d4db1f8a2efecfce93294566df` |
| `CurDCSLNUser/PSDEDQCODES/MYSQL5.json` | `c57101c8a8a0566a50eaa0bd580e65d827a1bf10aca49c34b2d6eb99bd26ecd3` |

三个 SQL 路径前缀为
`PSMODULES/SysDesign/PSDATAENTITIES/PSDevSln/PSDEDATAQUERIES/`。
后台原始 SHA
`e3be8184e95dc32b011d733416e89b04f746ffc556911ecc50695849839100e9`
在 `sourceRevisions.localChanges` 中明确列为补丁前输入，未冒充当前输入。

### 生成行为

保留 `--member-binding` 和现有候选 contract 名以兼容读取者；fixture 升为
schema 2，新 receipt 为 schema 3。两种模式均读取、锁定并复核七个当前输入。
只接受当前服务发布与结构化/native SQL 一致的来源，不支持把 96e 作为当前输入。

- 默认模式只输出 grid view，改变主 fetch 和 handler fetch 两个引用：
  `FetchDefault` -> `FetchCurDCSLNUser`。
- `--member-binding` 输出五个文件：同一 view、当前后台实体和三份 SQL。
  后四份与本轮修复后的输入逐字节相同，三项 `sqlBindings.changed` 均为 false。
- ModelAPI 没有输出替换文件，当前 PSDevCenter FetchDefault 发布保持原字节。
- 回执的 `changes` 只有两个 grid 位置；权威源修复单独列在
  `sourceRevisions.localChanges`，没有伪称运行生成器时修改过源文件。
- 校验结构化查询完整对象、SQL 完整对象及实际 SQL 引用；对受控成员谓词作
  有界投影后与 native 条件精确比较，SRFPERSONID 只能出现一次。
- 保留空目标、独占创建、symlink 拒绝、输入读回复核、回执精确重算、
  未声明输出拒绝以及失败产物保留规则。

`sourceCoherence.vendorSQLGeneratorExecuted=false`：此投影不是厂商完整 SQL
生成器。本轮恢复了权威条件和当前 native 条件的一致性，并让受控候选生成
拒绝条件丢失、重复、可选身份或未知字节漂移；未证明任意版本厂商生成器的行为。
`originalsReadOnly=true` 只说明候选生成/复验不修改其输入，不否认本轮显式源修复。

## 当前版本验收证据

使用 Node `v24.21.0`、内置 SQLite `3.53.4`，没有安装依赖。
专项测试 205/205 通过；相关四个文件的契约回归 74/74 通过，
合计 279 项、无失败或跳过。相关回归中的 Docker inspection 是注入的模拟执行器，
本轮没有调用 Docker CLI。旧 compose config 测试改为只读检查 overlay 源，
不宣称验证了合并后的 Compose 或运行挂载。

```sh
node --test scripts/tests/native-service-candidate.test.mjs
node --test scripts/tests/central-member-route.test.mjs \
  scripts/tests/owned-native-runtime-context.test.mjs \
  scripts/tests/native-model-browser-contract.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
node scripts/prepare-native-service-candidate.mjs --member-binding \
  --output .artifacts/native-service-migration/current-input-coherence-20261129-r1
node scripts/prepare-native-service-candidate.mjs --verify-receipt \
  .artifacts/native-service-migration/current-input-coherence-20261129-r1/receipt.json
node scripts/prepare-native-service-candidate.mjs \
  --output .artifacts/native-service-migration/current-view-coherence-20261129-r1
node scripts/prepare-native-service-candidate.mjs --verify-receipt \
  .artifacts/native-service-migration/current-view-coherence-20261129-r1/receipt.json
```

重放生成须使用新的空输出目录，不覆盖上列已生成证据。
完整候选复验为 `verified-member-binding-candidate-not-accepted`，
七输入、五输出；view 候选为 `verified-published-query-candidate-not-accepted`，
七输入、一输出。两者均保持生产、native 和权限未验收。

隔离 SQL 测试依据六个本地实体的字段建立全内存表，插入显式合成样本后启用
`PRAGMA query_only=ON`，只对已核对的 session/center 占位符进行参数绑定。
直接执行当前三份完整 native SELECT 与三分支 UNION，不替换为空查询或手写简化
SELECT。15 组 actor 输入覆盖普通成员、其他成员、非成员、中心管理员、
方案管理员、跨中心、login/grant 非身份值、匿名、缺失/空 person 和注入字符串。
管理员分支保留无成员方案；当前成员查询与结构化成员条件的有界关系判定结果一致。
所有样本列在 SELECT 前后保持相同，数据库 close 后不留数据文件。

历史负控通过 `git show 96e9e54e...:<exact path>` 读取，先验证原文件完整 SHA；
同中心非成员及缺失 person 的旧 any-member 披露得到重现。旧服务、旧后台或
旧 SQL 分别替入当前源时，两种生成模式都在输出前拒绝。未知七输入字节漂移、
可选/重复/请求控制身份、READ 和 fetch 漂移、伪造回执与候选篡改均有拒绝测试。
逐路径比较还证明：后台只加一个条件，维护服务只新增中心发布，原生 SQL
已提交修复只改变成员条件，其他模型路径与两条管理员分支没有改动。

| 交付/证据 | SHA-256 |
| --- | --- |
| `scripts/prepare-native-service-candidate.mjs` | `961daa85795cf0116c8bbbb32115113c5235212ccfc5fb045ba2d116315d7768` |
| `scripts/tests/native-service-candidate.test.mjs` | `746a27b76e8a1f967357324a3b8ea61511f7774d3c70feabbb0e7674fc52ff9e` |
| `scripts/fixtures/native-service-migration-contract.json` | `a1aa98f9d98459554105334d24abb3d2a0e149ccda8033c019409f5ec294c444` |
| 完整候选 `current-input-coherence-20261129-r1/receipt.json` | `41ca83db6734618e281eb37f7e5cd7aa0534cc52467a379e79fb9fbb6b61fa82` |
| view 候选 `current-view-coherence-20261129-r1/receipt.json` | `3da30f6646d336bd1f28b03582c6999afa3d146fed8da8112bbeffcf9acd61d6` |
| 两种候选的 grid view 输出 | `1f87afb96b4de5a47d69b74fe16d1b57b9b5b12c0381f28531a71f55f078d345` |
| 专项 205 项 TAP 记录 | `1c82d01bb5d87450771e69186704a21ae57d961e9f77e4a03598da1dacc00247` |

专项 TAP 记录位于私有
`.artifacts/m01-model-source-coherence-20261129-tests-r1.tap`。
scripts 本任务文件和 vendor 模型的 `git diff --check` 均通过。
既有封存候选/历史回执和上一任务 transaction/Util 文件没有修改。

## 待决策/阻塞

本轮闭合的是七个受控来源、成员条件两种表示和候选生成的来源一致性。
SQLite 不是生产 MySQL；参数绑定器和结构化关系判定是隔离检查代码，
没有执行 native DataService、权限入口、真实认证会话、浏览器或厂商完整模型生成器。
没有全模型传递依赖指纹或运行部署字节的验收声明。

旧 `harness-central-member-binding-sql.mjs` 与
`fixtures/CentralMemberBindingSqlProbe.java` 的 original/candidate 对照仍专用于
96e 的无条件成员基线；其 probe 明确要求 original 无结构化身份条件。
它们不属于本轮独占修改范围，未执行，也不能把当前 source 当成旧 original 再运行。
旧 2026-11-10 回执保留历史含义。若需继续该 Java 原生 parser/H2 路径，
须先显式区分固定版本负控与当前源输入，再在获准的独立范围更新 runner。

下一可执行步骤是审查本轮五个文件及当前来源 SHA，再按获准范围以实际模型解析/
厂商生成器读取本轮权威条件并对比生成 SQL；如需运行验收，另外建立明确自有且隔离
的 backend 输入，验证本轮发布字节、真实身份映射、多角色/跨中心拒绝及刷新读回。
现有 SQL 对匹配身份的过期或 ACCMODE=0 成员仍可返回记录，测试特意保留这一结果；
有效期、访问模式、目标类型/根及 system access 的完整语义仍开放，不外推为权限通过。
