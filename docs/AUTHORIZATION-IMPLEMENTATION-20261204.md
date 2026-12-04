# Authorization and Business Implementation

历史业务检查点：2026-12-04。当前修正观测：
`2026-12-04T18:30:52.503Z`（UTC，Node回执时间，不推定用户本地时区）。
范围为 F06、A01-A04、B01-B02。
全25父项仍为 PARTIAL16 / ACTIVE3 / OPEN4 / BLOCKED2，关闭0；
本分工的五个 PARTIAL 和两个 BLOCKED 均未改状态。

## 当前返回结果记录修正（P2，Node-only）

独立复审
`83eb3e73b8cdf135e85666dc8cb2791b69fe48de80990bc474b7e6e95a4edf60`
认可下述P1所有权修正，但另复现返回结果丢失：execute已经返回status23，
stdout的exclusive写入却先报EEXIST，commands行尚未加入，stderr也未尝试，
导致I/O错误替代已返回的启动失败。原审查、失败日志及旧字节保持私有原样。

当前executor先把command executable/args、status、signal和error字段加入report，
并独立判定非零/signal/error为primary执行失败，再分别尝试stdout、stderr。
每个流先写原exclusive文件；失败则单独记录目标路径和I/O错误，尝试
`execution.returned.<stream>.private.log`，不覆盖早先文件，也不中断另一流。
记录错误即使成功转存也保持FAILED，不能借用passing inner结果。

两个位置均不可写时，report携带该流base64 fallback，两个流共享原2MiB
encoded字符预算；原完整bytes/SHA与实际保留prefix的bytes/SHA、complete分开。
超出预算明确标记不完整，不承诺完整留存。report写入也失败时仍抛原Error；
若Error可附加字段，`a01RecordingFailure.report`仅保留内存结果，不能声称落盘。
冻结Error不能附加时仍保留原对象身份。完全不可写文件系统没有持久化保证。
Node maxBuffer、资源限制及P1预检/Description/InvocationID/cgroup/stop路径不变。

当前冻结source/test：

| File | SHA256 |
| --- | --- |
| Runner | `be8d3d2ea1e10e3f2b06f1aeced0f9f8f17814f0f155c3bc2479b250942071ed` |
| Node Tests | `ee87963f9f2544549c79f3d2aaf406b23d082d240f406f08b7fa6c5eb7419f18` |
| Unchanged Java Probe | `af202b62217e91abf08632358549f4339ac9e7f55153e6f6224640582ed3236b` |

本次只运行一次changed-risk suite：

```sh
node --max-old-space-size=192 --max-semi-space-size=4 --test --test-isolation=none --test-concurrency=1 scripts/tests/rehearse-a01-typed-boundary.test.mjs
```

环境`A01_RECORDING_BASELINE`指向私有冻结01d3源；另两个私有证据环境变量仅指定
receipt及tiny fixture归档位置。未指定baseline时该旧源对比控制明确skip，
本次指定后为34/34、0skip、退出0，1431.670328ms；原20项仍保留。
UTC `2026-12-04T18:30:52.503Z`，PID3761278/start109042905，
Node `/home/my/.nvm/versions/node/v24.21.0/bin/node`，
RSS169920/HWM181520KiB，小于448MiB；无子进程，fs/Module/resolver/child/global
状态恢复，精确PID已独立观察不存在。

46个详细场景记录包含四组status23（无collision/stdout/stderr/both）和完整的
旧01d3四组对照。旧源正常记录通过，但三组collision均commands0、primary EEXIST；
新源四组均保留原status/stdout/stderr、路径/bytes/SHA，原文件不变，
每组仍仅在两次精确所有权观察后stop一次。
另测signal、status0+signal、returned timeout/error、status0+error、四文件冲突的
report fallback、report写失败与冻结Error，以及真实函数体在仅fixture降至64字符
预算时的明确截断；生产2MiB限制未改。

私有标签`all25-a01-result-recording-fix-20261204-018417d7`保留修改前四文件、
tested source、每组原始tiny fixture/report、旧源失败及新源成功。
最终receipt `4d0301257b20ba59e342b594967fe89a1861dd54b97874a9ce60fabecea55bc2`，
日志 `5c4aabe702b1f7ab01227a950a2b6d39179b76afbfb0f68f95ace95f95b73a73`。
全部execute均为in-process回调，实际systemctl/systemd-run/JVM/native/HTTP为0。
未重跑原62 suite或consumed typed-boundary-r2；当前四文件仍未暂存/提交，
须独立复审。所有真实actor/HTTP/full physical/native/父项验收仍false，
全25状态及static120/1401/15不变。

## 历史P1清理所有权修正（01d3检查点）

独立审查报告
`f52a9f503ec7dc4d674e7020ce76dcdb77120acbe6bb2cf3aa204eeb40a7ebc5`
复现P1：旧executor在unit校验失败后，finally仍查询并可能停止同一个被拒unit。
历史native成功未覆盖这个分支。修正后的四文件候选保持未暂存，须独立复审。

现在外部executor与内部entry共用prepared输入校验：目录形状/realpath/身份、
workspace、contract、exact unit和plan路径均先验证，再进入可能执行命令或
清理的路径。无效目录/unit直接拒绝，零execute回调，也不创建runtime/report。
后续只用已验证的unit/workspace值。

合法名字仍不等于本次所有权。启动前必须观察exact unit确实not-found、
inactive、MainPID0、空cgroup/InvocationID；已有或不确定unit不启动、不stop，
不把它报告为owned cleanup。每次执行生成新的随机description marker并写
exclusive launch-attempt。只有观测到该marker、非空systemd InvocationID和
exact规范化cgroup，并再次确认InvocationID/cgroup不变，才允许精确stop。
标记不匹配、缺失、替换、查询失败或状态歧义都保留uncertainty，不stop。
启动调用本身或名字正则匹配都不足以建立所有权。

原launch错误保持为primary，清理错误另列secondary；记录失败也不替换冻结的
原异常或覆盖已有证据。失败发生在runtime创建/launch之前时，cleanup范围为
not-launched，process/cgroup结论为null，不伪称已清理一个owned unit。

该次source/test（不是当前P2执行字节）：

| File | SHA256 |
| --- | --- |
| Runner | `01d3e8ee8e00311f976bc80e5712105b341368eedcebf1ce682d88eca9b9cd11` |
| Node Tests | `ff1a0d0eb539f72a733ff1a9f0ab020965654c9807f99529c8a165e6061f7290` |
| Unchanged Java Probe | `af202b62217e91abf08632358549f4339ac9e7f55153e6f6224640582ed3236b` |

## 历史P1验收证据（20项，Node-only）

```sh
node --max-old-space-size=192 --max-semi-space-size=4 --test --test-isolation=none --test-concurrency=1 scripts/tests/rehearse-a01-typed-boundary.test.mjs
```

最终20/20通过，0skip，退出0，1379.345235ms。
观测UTC为`2026-12-04T17:52:59.160Z`，
PID3658497/start108815576，RSS169604/HWM181244KiB（上限448MiB），
无子进程，fs/Module/resolver/child/global状态恢复，精确PID已独立确认退出。
此前修正迭代6/6及19/19日志也保留；增加冻结primary错误/写入失败控制后
才完成上述20项最终检查。

实际执行的是executor级in-process callbacks：

- 旧冻结runner对rejected unit产生show/stop/show；新runner零callbacks拒绝。
- 旧runner对已占用合法unit仍尝试launch并stop；新runner只做一次只读
  inspection，零launch/stop且不创建runtime。
- 新控制覆盖目录/contract/身份/symlink/plan路径、已有/歧义unit、runtime
  创建失败、launch拒绝/抛错、foreign description、替换InvocationID、
  错group、缺/重复属性、查询/stop/记录错误和正常collected completion。
- matching fresh marker+stable InvocationID的合法失败路径仍精确清理；
  未建立所有权的状态拒绝清理，原错误保留。

27个详细场景保存在新私有标签
`all25-a01-cleanup-fix-20261204-018417d7`。
最终Node回执
`55a4c151d7ffb00482024f2552f8e08c6a47f5f4a33353ab9e2a0955fe8ae88c`，
日志`8abd363aaeea262fab2451573a3759572ae32286cece71ccc7d5e490e0228929`。
所有systemctl/systemd-run均为回调记录，实际系统命令/JVM/HTTP/服务/DB为0。
没有在新runner字节上重做native trial，系统属性兼容性和所有真实故障分支
仍未实测；未知状态保守失败，须独立复审后再决定任何新鲜资源范围。

以下62检查、native0/0及release仍属于旧冻结runner
`f3616b4207ef2e1d6f2990a7aa3f9bc5b4de5d39a2bee7335776c6dbf6b041e6`
和tests
`d26d7e46259530d208b4d1d08096d578c4d9939ed21e5bfe44c0d975ce50a1b6`；
绝不作为修正后runner的原生执行结果。consumed `typed-boundary-r2` 的
input/source/result/release未修改、未重试，Java源也未修改。

## 手册要求

按 `manual/ADMIN-INTEGRATION-METRICS.md`、`PRODUCT-PROJECT.md`、
`TEST-KNOWLEDGE.md`，权限需要真实归属、角色、合法迁移、持久化读回、
拒绝后的副作用检查及精确清理。产品管理员不是组织所有者，五个已配置
PLM资源角色也不是 Modeling管理员。源码、受控框架探针、当前原生HTTP
和父项验收分别记录；不改变存储ID、权限值或路径来制造通过。

## 本地实现观察（历史A01机制）

本轮实现 A01 缺失的可执行 Java typed-entry rehearsal，新增：

- `rehearse-a01-typed-boundary.mjs`：复用现有 transport classifier 和原84条
  canonical matrix，准备源快照、类型计划、离线编译/执行命令及失败保留。
- `fixtures/OwnedA01TypedBoundaryProbe.java`：调用继承的
  `DEServiceAPIRuntime.invokeMethod`，继续执行原参数处理、原
  `PSModelDEAccessManager` 根检查和原异常映射。没有新HTTP端点、
  controller、header、认证提供者、角色或数据库。
- `tests/rehearse-a01-typed-boundary.test.mjs`：验证 canonical actor/root/job/
  source 绑定、类型不被转字符串、拒绝/副作用/恢复及失败证据合同。

现有 `a01-transport-coverage.mjs` 和 owned HTTP runner 正确，本轮未改。
36条 String-path请求、12条 parentless absent候选、36条 typed根的原分母不变。

| Native Boundary | 数量 | 精确值与行为 |
| --- | ---: | --- |
| null | 12 | `contains=true`，Java值为null；六个actor标签×READ/UPDATE |
| empty | 12 | `contains=true`，`java.lang.String`，值为`""` |
| number-zero | 12 | `contains=true`，`java.lang.Integer`，值为0 |
| absent control | 12 | 不设置键；`contains=false`，不把它算成null |
| whitespace control | 12 | 保留原尾部空格String，原根检查应拒绝 |
| String surrogate control | 24 | `"null"` / `"0"`保留String，必须到达grant-lookup tripwire，不能借用typed拒绝结果 |

前三行才是36条待补 typed输入；后三行是单独控制，不改变原84条矩阵。
parentless候选仅有已声明的 MAJOR `PSModule`：
`POST .../psmodules/fetchcursys`（READ）和
`PUT .../psmodules/<owned-sentinel>`（UPDATE）。
原ModelAPI、关系、adapter、包/运行源与正常新会话门仍必须验证。
字面路径`null`、`0`、双斜线、JSON body或自定义header不是typed传输。

新probe明确控制方法元数据、DTO工厂、UserContext和tripwire依赖；
它不创建认证或授予任何角色。输入actor仅是原计划标签，不是六个真实登录。
当前源码的public invocation、argument/access路径执行后，要求入口/manager各一次，
manager处前后 `present/type/value` 完全一致、原DTO读回完全一致、
grant lookup为0、下游data call为0、实际异常为ACCESSDENY并映射403。
String surrogate必须单独触发lookup tripwire，不计为授权通过。

Java失败结果，包括部分或非完整JSON字节，在清理runtime前原样保留；
已有证据不能被重写。源/计划漂移、类型丢失、actor或case替换、漏项、
401/500、意外数据调用、上下文未恢复及夸大HTTP/物理/父项声明都拒绝。
普通import不执行javac、JVM、服务、SQL或HTTP。

## 历史执行证据（2026-12-04原runner）

本轮先执行 Node source/contract tests：

```sh
node --max-old-space-size=192 --max-semi-space-size=4 --test --test-isolation=none --test-concurrency=1 scripts/tests/rehearse-a01-typed-boundary.test.mjs scripts/tests/a01-transport-coverage.test.mjs scripts/tests/owned-a01-root-http.test.mjs scripts/tests/run-owned-a01-root-http.test.mjs
```

最终62/62通过，0跳过，退出0，18160.657353ms。
PID3403700/start108422136已独立确认不存在；
RSS296640/HWM386504KiB，小于448MiB；无子进程，fs/Module/resolver/child/
global状态恢复。Node syntax checks通过。
首次60/61失败是负控误选已absent行，已保留；改为真正present-null攻击后61/61通过。
随后增加失败原始字节保留控制并完成最终62/62。没有运行全scripts suite。

该次历史执行冻结源码：

| File | SHA256 |
| --- | --- |
| Runner | `f3616b4207ef2e1d6f2990a7aa3f9bc5b4de5d39a2bee7335776c6dbf6b041e6` |
| Node Tests | `d26d7e46259530d208b4d1d08096d578c4d9939ed21e5bfe44c0d975ce50a1b6` |
| Java Probe | `af202b62217e91abf08632358549f4339ac9e7f55153e6f6224640582ed3236b` |
| Final Light Receipt | `e7cba54a00e9a24ada74efbcc7a33dd68887c471e4ed5194a5520a623ca15541` |
| Final Light Log | `7e270b7d647867c15057aaf7e0e2b57a540b133eaa9f77861a37753952aa3519` |

私有证据标签 `all25-authorization-20261204-018417d7`。
新鲜 `typed-boundary-r2` 计划随后获单次离线资源窗并执行通过，现已consumed；
plan SHA `7227ee5336cae80c9b1239954a34d887dc829a3dc961ecf8617b974624f963f3`，
input SHA `8d66b5a75939af5a26a7dd0c91118ff19540d215898d76ee1150bf9ff9f4e9b2`。
最初prepare的源快照保持原样，不用修改后的代码重用其过期绑定。

协调者另行审查源码并授予一个离线编译/probe窗口。严格按冻结源码执行一次：
cached javac与Java main均退出0，五个当前生产类及新probe编译成功。
真实继承的native entry通过36 typed拒绝、12 absent控制、12 whitespace控制，
并单独验证24个String-surrogate lookup tripwire；全部60个拒绝均来自实际
ErrorException/ACCESSDENY及原mapper403，DTO/context不变、data call为0。
这不是六个真实登录或HTTP/数据库验收；方法metadata、DTO工厂、UserContext
仍明确为受控依赖，没有读取凭据或构造任何真实角色授权。

五个实际加载类的resource origin都指向本次source-compiled classes，
其resource bytes与编译输出哈希一致：

| Class | SHA256 |
| --- | --- |
| DEServiceAPIRuntime | `92cf97661df6f0f9ec271e89a1a295e57717e94004329e474ef2d528d0711f13` |
| PSModelDEAccessManager | `2b033011e762f8dbce5d899638d36d89c9b8bd593cb5dadedf08089cafdd18ac` |
| AppContext | `859071d3b6a4b62449dc9e9478e42e92e3e18604d08eb6d13356d67e3e2483e2` |
| EntityBase | `45c9e5443e35a2b39ed5912271cff044da43ba4c3352f918dfd47a62695a19e7` |
| ResponseExceptionHandler | `e32ce7b722df0a088648f7c58f3de91588619967718d8ae2b322334bed51abcb` |

其余1242个support class仍是已声明的旧构建输入，688个JAR来自本地seal，
不是clean reactor build。17个live source/snapshot、canonical manifest、plan、
toolchain/seal/JDKmodules及依赖/support共1934外部pin均经前后及独立复核。
编译的deprecated/unchecked notes保留，不作为缺失回归的豁免。

javac/probe HWM为289832/148532KiB；精确unit峰值350711808bytes，
observer+waiter等外侧RSS峰值159220KiB，保守聚合501712KiB，小于768MiB。
memory max/OOM和pids-max事件均0。独立内核start-time复核确认10个实际采样
PID身份均退出，waiter退出0；精确unit not-found/inactive/MainPID0、
cgroup absent、runtime empty。短暂monitor查询有退出码但未采到start ticks，
不声称采到所有瞬时进程。

独立slot-release回执
`ef3e7fab1116688f322ec80417f04feca993dc7a0220a02199ac1740881bf0fb`
已先于本次文档更新发送协调者（`msg_2bf5413aa088`）。
native结果`2f19d9ccb600e29b30633123c8e5df398e8cf8ef59a3198035d813e88a4000a0`，
outer执行`c8addb86fbbf3cf9d5744452c0cf642db501e0600bb665ebaa36c00b9bc8d718`，
observer结果`accc17eb0c4a881c408ff4b2c62342d5f7211fe2f490a0b88eacd543dc6c2473`。
没有第二次编译/probe、源码替换、服务/DB/HTTP阶段或失败重试。
原native结果/outer/release文件的UTC mtime观测分别为
`2026-12-04T17:02:48.695Z`、`2026-12-04T17:02:49.252Z`、
`2026-12-04T17:05:11.346Z`；这是文件元数据观测，不是密码学证明的执行开始时间。

历史R15已有48个String/absent HTTP、16控制、102认证请求和168完整快照，
当时四个关键source match均true（回执`c540e264...`）。
它不是本轮脏工作区的最新授权验收。A03的195 JVM+64 HTTP及
`ibiz-service-hub@1617e3ad`仍保留，不重复实现已修复的请求清理。
R60静态认证120/1401、15批及heap96最终认证通过属于协调者工作流，
不由本轮工具改变或外推。

## 待决策/阻塞

| Parent / Status | 现有已证范围 | 精确剩余门与分类 |
| --- | --- | --- |
| F06 / PARTIAL | 个人配置GUI12格、native六身份66检查、SYSTEM拒写、限定撤权路径 | **真实运行/角色与政策范围**：受限组织管理员、三类个人目录共享政策、跨租户和同token完整撤权/副作用读回；不是要求重做已完成的SYSTEM保护 |
| A01 / PARTIAL | 历史bounded String/absent HTTP与36 typed受控JVM机制；当前cleanup为Node-only修正 | **历史机制门已补证**：类型、原entry/manager/mapper与无data call；**当前修正须复审**，不是新native证据；**父项另需**：正常配置Modeling身份/真实API实例、当前包/服务源字节、完整物理before/after与两中心矩阵。typed null不是可承诺的String URL |
| A02 / BLOCKED | 当前开发者/root/grant重读、身份/中心绑定、同中心WXMP兜底和后台scope源码/回归 | **协议/运行/部署**：权威WXMP角色刷新、后台capability签发撤销、同token/多节点/事务可见性及延迟；现有脏候选不在本轮编辑范围，不能由线程测试关闭 |
| A03 / BLOCKED | 195 JVM+64 HTTP、请求遗留手动事务回滚、原错误保留和UNKNOWN隔离 | **兼容性/恢复策略/部署**：动态调用者、durable UNKNOWN reconciliation、工作线程退役、真实角色业务与受控发布；无物理重试不等于持久恢复已实现 |
| A04 / PARTIAL | native非人client创建/读回、过期/重授权/撤销/精确删除及14源快照 | **真实下游/密钥/多节点**：Cloud最小privileged scope、服务身份下游API、secret轮换、LB/多节点读回与清理；不重写已通过的standalone生命周期 |
| B01 / PARTIAL | 五资源角色、产品/需求58检查、版本/消息局部证据、知识草稿/锁隔离 | **跨领域实际流程**：完整Create链、项目/测试/知识多角色生命周期、匿名分享、版本报表通知/关联读回与清理。五账号未被提升为组织所有者或Modeling管理员 |
| B02 / PARTIAL | 选择器/严格runtime与模型修复、原生转义模板正负控、旧失败消息独立精确清理 | **服务字节/运行与广度**：受支持模板重载后的当前转义投递、实际物理副作用和73插件角色/生命周期矩阵。两旧消息后续已清理（`90e3374b...`），保留原失败而不继续误报残留或把清理当模板验收 |

下列命令已在协调者单次资源窗执行一次；该prepared target已消费，不能重跑：

```sh
node --max-old-space-size=128 --max-semi-space-size=4 scripts/rehearse-a01-typed-boundary.mjs --execute-native .artifacts/all25-authorization-20261204-018417d7/typed-boundary-r2
```

只做离线五类javac+受控Java entry probe，无服务器/端口/数据库/缓存/HTTP。
576MiB专有cgroup + outer192MiB = 768MiB聚合；swap0、CPU200%、Tasks128、
单JVM RSS384MiB、heap192/metaspace96/code32、runtime tmpfs64MiB、
整体90s/outer105s、两个JVM顺序各35s。私有user/net/pid/ipc/uts namespace、
host只读，无网络默认路由，无下载。失败保留stdout/stderr/native bytes；
清理仅精确owned unit/cgroup及该runtime tmpfs，验证inactive/MainPID0/cgroup absent。
该离线编译和机制probe保持历史通过；新cleanup wrapper只有Node修正证据，
资源批准不延伸到新runner，也不是父项或共享部署批准。
下一步是协调者独立复审这四个修正文件、未变Java及分开的历史/当前证据，
再决定scoped commit/push。
真实A01需新鲜、正常配置的Modeling身份/实际API及完整物理读回执行范围；
不能复活历史fixture、复用PLM五账号权限或把native context注入称为HTTP。

候选保持unstaged，无commit/push；不编辑其他工作流、脏授权文件、共享任务表、
R60或auditor源码。所有七父项的acceptance仍false。
