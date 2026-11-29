# L03 Native Mapped Get Missing-Key Correction

检查点：2026-11-29，America/Los_Angeles。范围为本地源码候选及真实类执行；
没有部署、业务 HTTP、数据库写入或父项关闭。

## 手册要求

API Reference 是独立能力，不能用导航、源码存在或空正文代替真实接口验收。
权限拒绝、内部故障与数据不存在必须分别验证；本任务要求不存在的键保持原生
missing-data 类型，并由既有 HTTP handler 映射为 404。该具体状态码合同来自
本任务及原生实现，不冒称手册目录已经定义全部 API 协议。

先前真实 HTTP 失败仍保留：
`.artifacts/current-open-dto-api-20261129-r1/summary.private.json`，
SHA-256 `f840039d2cb7cf06fe69656f1ead002a84258781199444cef0ac38bbc8860f8a`。
精确删除后 PLM keyed GET 为 500，映射平台 GET 为 404，物理只读计数为零。
本次没有重写或提升该回执。

## 本地实现观察

权威 `view_theme_setting` 模型将 `Get(KEYFIELD) -> DTO` 映射到平台
`app_view_theme.Get(KEYFIELD) -> DTO`。真实 `DataEntityRuntime.rawGet` 对空结果
抛出 `DataEntityRuntimeException(Errors.INVALIDDATA = 3)`；
`DEMapRuntimeBase.executeAction` 原 catch 将其重新包装为默认
`Errors.INTERNALERROR = 1`，既有 handler 因而返回 500。

经协调者批准，生产修改边界从 `DataEntityRuntime.java` 改为更窄的
`DEMapRuntimeBase.java`。修改只涉及 mapped-action catch：

- 通过既有 `ExceptionUtils.unwrapThrowable` 解开标准反射/代理包装。
- 只有异常所属实体与映射目标运行时相同，才保留原生实体异常的
  `INVALIDDATA` 或 `ACCESSDENY = 2`。
- 直接、明确的 `ErrorException(ACCESSDENY)` 保留拒绝语义。
- 普通异常、其他错误码、其他/无所属实体、仅含错误文字、普通包装深处的
  missing/denial cause 继续使用内部错误合同。没有递归搜索任意 cause 或消息匹配。
- 保留源实体/映射模型归属、原消息格式及完整原 cause；DTO 转换与其他映射逻辑未改。

`DataEntityRuntime.java`、`ResponseExceptionHandler.java`、FillSearchConds、
现有 DTO harness、模型和共享检查点均未由本任务修改。

## 当前版本验收证据

执行的是精确当前 provider 中的原生 `DEMapRuntimeBase`、`DEMapRuntime`、
`DataEntityRuntime.rawGet`、模型解析器及 `ResponseExceptionHandler`。
只有持久化边界和角色故障输入采用合成夹具；没有控制器注入、SQL、真实账号、
业务记录或网络 HTTP。found 分支使用通用 `EntityDTO` 验证原生字段映射，
不替代开放 DTO 的真实序列化验收。

| 映射类 / handler | missing（含两种反射包装） | 明确目标拒绝（含反射包装） | 普通内部故障 | 直接 gateway denial |
| --- | --- | --- | --- | --- |
| 精确 provider 旧类 / 旧 handler | 500 / code 1 | 500 / code 1 | 500 | 500 |
| 精确 provider 旧类 / 当前 handler 源码 | 500 / code 1 | 500 / code 1 | 500 | 403 |
| 当前映射源码 / 旧 handler | 404 / code 3 | 403 / code 2 | 500 | 500 |
| 当前映射源码 / 当前 handler 源码 | 404 / code 3 | 403 / code 2 | 500 | 403 |

每格执行 21 个 mapped Get 场景：3 个 missing、6 个 denial、11 个内部错误
负控及 1 个 found。另核对 Create/Update 输出参数回填、输入 DTO/数组复制、
附加参数、标量/列表结果、非法参数、无映射行为及空 DTO 转换。
中英文、补充平面字符、组合字符、引号、反斜线、换行和显式 null 的合成值保持；
这些独立检查不相加为业务验收总量。

当前 provider SHA-256：
`aa14fc31c081ddc2960842fadebe4bd21f0d6649ec03f93b10164188381f3965`。
从该 JAR 的 `BOOT-INF/classpath.idx` 原序提取并校验全部 488 个依赖；
索引 SHA-256：
`151dd27a8ab2d1150b7f797f560b1b66579aec003e414f38683845c2f3b9839b`。
较旧 bootstrap receipt 已有 `plm-core`、`ibiz-cloud-core`、`ibiz-runtime`
三个 JAR 差异，因此旧依赖集只用于提取工具启动，业务类执行使用本次精确提取集。
只读 Docker inspect 与 provider sha256sum 在执行前后相同；该检查证明磁盘输入，
不证明 JVM 已加载类字节或修复已发布。

| 绑定 | SHA-256 |
| --- | --- |
| 修改后 `DEMapRuntimeBase.java` | `cbba7496de5fb2dfe33292246b0efbc49a9dc0d9a93eece72c8a1a4bc4fe10f2` |
| 精确 provider 旧映射 class | `d67579b740b853394c4080404657f78a98d7bd6a7d3231ebc1649aa8ebd60ed9` |
| 编译后的当前映射 class | `b47a9b81818840e6a8f67eff6d5cb683b3b87ff6dd815efe945b56b6db6aa20e` |
| provider 旧 handler class | `3a7cd7a1e28d9e4eea58c3eee10a2a1169cb9d0b934145c5b6d601718abbfbdf` |
| 未改源码编译的当前 handler class | `e32ce7b722df0a088648f7c58f3de91588619967718d8ae2b322334bed51abcb` |

工具链为已封存 OpenJDK 17，使用 `javac --release 11 -proc:none -implicit:none`
及空 `sourcepath`，避免隐式编译其他脏源码。私有回执绑定 Java/Javac、
JDK modules/JVM/启动库、Node、全部依赖、实际加载类、命令、源/模型快照和稳定性检查。
基线 HEAD 为 service hub `afb9bde916a8f1365a8d7cec839d212ef3b0d71b`、
scripts `939e1b30ae47d657c814e8732ec8e0a92fbccab7`、
PLM `cbde1141ea74f963fb44643114a2d541b635bceb`；
未提交候选另以源码哈希绑定。

有效运行回执：
`.artifacts/mapped-get-missing-key-20261129-r3/report.private.json`，
SHA-256 `15c630c85f13bdbb161dd5cdecbad97d8f0dfe4ce7f0523f4ca19ea9e46cbff4`。
最终 focused tests 的独立回执：
`.artifacts/mapped-get-missing-key-tests-f0d7cf2f6a75/report.private.json`，
SHA-256 `f276cf73b10653479715e1b2d08994a27df695e4c9eaccdebfed257d2099ecad`。
原始失败尝试和诊断保留私有，未覆写为通过。

复现命令：

```sh
node --test scripts/tests/mapped-get-missing-key-runtime.test.mjs
node scripts/inspect-mapped-get-missing-key-runtime.mjs --output .artifacts/mapped-get-missing-key-20261129-r4 --observe-current-provider
```

第一条为本地封存输入测试，不调用 Docker；最终结果 7/7。
第二条需要新的输出目录，只额外读取既有容器身份和 provider 哈希。
`node --test scripts/tests/plm-manual-reference.test.mjs` 为 10/10；
生产差异及三个新文件的 diff whitespace 检查没有诊断。
没有 Docker create/recreate/pull/restart、系统 reload、业务写入或共享运行修改。

## 待决策/阻塞

候选尚未封装或发布。共享发布必须以当前 provider 和精确回滚输入为起点，
保留现有三个依赖差异及其他已审修复，不能用旧 receipt 的 JAR 或脏整树覆盖运行版。
既有 PLM 安装钩子默认写入及 13,725 文件启动基线门槛仍适用，详见
[刷新审查](PLM-NOTIFICATION-REFRESH-REVIEW-20261129.md)；
本任务没有以重启或重载绕过。

发布后仍需真实 native Create/Get/Delete/Get-404、双语/视口/角色拒绝及无副作用、
精确自有数据清理与运行字节绑定。FillSearchConds 嵌套 DTO 与客户评分空正文
是其他独立门槛；本地 404 probe 不关闭 L03、B03 或其他 25 父项。

worker 交付时仅改动以下四个路径，未自行 stage、commit 或 push。主线随后将生产
源码纳入 `ibiz-service-hub@f80ac183`；共享运行未发布，原业务 HTTP 失败仍保留：

- `ibiz-service-hub/libs/ibiz-runtime/src/main/java/net/ibizsys/central/dataentity/demap/DEMapRuntimeBase.java`
- `scripts/inspect-mapped-get-missing-key-runtime.mjs`
- `scripts/tests/mapped-get-missing-key-runtime.test.mjs`
- `scripts/docs/L03-MAPPED-GET-MISSING-KEY-20261129.md`
