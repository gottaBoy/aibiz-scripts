# 25 项源码构建与原生管线进展

检查点：2026-11-29，America/New_York。接续
[R5](ALL25-PROGRESS-20261129-R5.md)，全部剩余项见
[25 项执行表](ALL25-EXECUTION-20261129.md)。状态仍为 PARTIAL 16、
ACTIVE 3、OPEN 4、BLOCKED 2，没有新增父项关单。

## 手册要求

沿用已跑通的本地基线，区分缺失、优化与验收缺口。构建源码、生成资源、
实际服务字节及真实角色流程分别绑定证据；保留失败回执，不以登录页或局部
原生方法通过代替业务完成。本轮没有 Docker 创建/重建、拉取镜像、共享
服务重启/部署、共享数据库写入或缓存清理。

## 本地实现观察

### 前端构建与语言

`plm-web@ecc549f3e4038c4e4e4873a437fb372e21738aaa` 修复 Vite 插件
将资源发布到默认 dist 而非已解析 outDir 的问题，绝对/相对输出目录均有
实际 hook 回归。`0631cb826d261a1f5c1df530a5f6bfb910aa656f`
在原生 AppTitle 缓存前翻译应用标题。两个精确提交均已 push。
model-loader 中其他既有未提交改动没有混入提交。

新工具从 `git archive` 导出精确提交，显式绑定继承的文档/模型/六个 DTO
运行源码与现有依赖，执行真实 Vite 构建。使用独立网络、挂载和 PID
命名空间、seccomp 断网保护、只读宿主、私有输出及自有 systemd unit；
配置内存上限 16 GiB、swap 为 0、CPU 200%、Node heap 12 GiB。
没有重建全部依赖或声称完成 12 组件源码闭合。

首个 8 GiB 构建因 OOM 失败，回执独立保留；失败报告中的
`sharedDistUnchanged=false` 不改写。后续独立比对和成功构建均验证现有
共享 dist 的 38,180 个文件保持。不能将 systemd 终端的异常低
“Memory peak”摘要当作真实构建峰值。

首次真实登录前四格失败于匿名 UAA 401 和 navigation-aborted。
当前 core/components 源码与既有 D01 r10 源码构建输入一致，完整
9,326 输出重新核验后，仅重配这两个包的完整私有目录并移除旧 chunk，
其他应用/运行时资源逐文件保持。runtime/vue3-util 源码已漂移，没有
据旧 r10 产物声称它们对应当前源码。

语言切换通过后，视觉检查另发现英文下标题仍为中文；新增标题断言使旧候选
四格均失败，修复后重建、重配及正常菜单切换/取消/刷新全部通过。
错误收集和通过条件没有放宽。

### 人员缓存

真实目录仍有缺项：原生 Employee 查询有 13 个启用人员，运行目录只有 9 个。
已定位到 SysPerson create/remove 缺少现有 update 使用的 Employee
缓存失效。源码转换仅在成功 create/remove 后增加同一失效调用；失败返回、
DAO 异常、角色清理顺序和缓存错误传播均保留。

原始/候选真实 SysPersonServiceImpl 分别以 267 个 UAA 依赖编译，
在独立 JVM 各执行 10 场景。DAO、身份/角色和缓存基础设施受控，
没有真实 Redis/数据库/认证 HTTP。封包 r10 已生成，但协调复核发现
类路径顺序与报告声明不符，已交原 worker 修正并保留旧回执；
本批不交付该封包工具或声明共享缓存已修复。

### MCP 与受限管理员

MCP 已推进到选定两实体的真实 RTCode/prod、DTO/action、
SysDBPersistentAdapter、SysDBSchemeRuntime、MyBatis DBDataService/
mapper、Spring JDBC 和生产 ActionSession/TransactionalUtil 管线，
使用自有 MySQL，46 场景及精确恢复、独立读回和清理通过。

演练同时发现真实候选缺陷：commit 已成功后抛异常，旧 TransactionalUtil
再 rollback 已完成状态，掩盖原异常。已有窄修复保留原异常并保护 completed
状态，worker 正在编译、封包和复跑。直接 sysUpdate 的 UNKNOWN
事务路径另有 autocommit 行为，不能由此次异常处理修复冒称原子性已改变。

受限管理员候选仍未通过协调复核：旧记录授权与请求体的组织/关联变更没有
同时校验，新增角色绑定的关联核验、disabled/DC 角色加载、列表范围和
完整授权负控仍有缺口。物理 SYS_ROLE_MEMBER 缺少模型声明的 ENABLED，
HTTP 预演已在启动前停止。worker 继续修复并执行自有克隆迁移/真实 HTTP，
不是等待共享迁移；所有者权威模型和下游 PLM 集成继续独立开放。

## 当前版本验收证据

| 范围 | 当前证据与边界 |
| --- | --- |
| 最终应用源码构建 | 精确 `0631cb82`，38,167 输出；unit 已退出，共享 dist 保持。报告 `605eccf4ca711157ca6ebba75069e202c65787bf1128254a4ee4ee462e44cc86`。 |
| 最终私有运行时配对 | 38,168 输出，当前 core/components 源码匹配、其余载荷不变。报告 `5876206d74ec026a4c2fbb2e087241af05387b46594acbdf830ac8ff49e7f4f3`。 |
| 登录前真实浏览器 | 中英文桌面/手机 4/4，正常切换、取消、刷新、原生标题及视口适配；console/HTTP/page/request 错误均为零。报告 `b3c0fb0e28cacf716ea2f893fb30be2186c6b887d8d5312a2bb7af37c726886b`。仅登录前，无角色业务或共享发布验收。 |
| 旧标题负控 | 四格均失败于英文标题仍中文；报告 `d38bbfd33fb5c72539994723c0708016a95ae77585f80a09897ec9abc9891f43`。 |
| 缓存原生方法 | 原始/候选共 20 场景；报告 `caf6d7e2dec5dd0e1e94b3e425d204c75a537f34e1aaf2f6f57bd34b089a8a3b`。仅源码及受控基础设施的真实类调用。 |
| MCP 原生管线 | wrapper 报告 `268ec016026ce46279b0bcc220da8ed7e0fd1f722d381cb6062490773e8ca0cf`；核心报告 `d83ec022cd70757931d99636ce4acbab97fedae4a7c02c5feb8ad5371c76fa5a`。46 场景包含已复现缺陷，不是候选发布通过。 |

前端构建/配对的全部最终输出再次逐文件复核，共享 dist 38,180 文件再次保持；
40 个词典新增值均存在于实际编译入口。MCP 外层清单的 82 文件及私有权限
已复核，当前自有 unit inactive、MainPID=0、runtime 空，复制二进制已清理。
更完整边界见[人员缓存源码](L02-OPERATOR-DIRECTORY-SOURCE-20261129.md)和
[MCP 原生管线](PLM-MCP-NATIVE-PIPELINE-20261129.md)。

定向 scripts 测试 28/28，前端构建/标题/本批业务词条测试 10/10，
手册引用检查 10/10，均无跳过；scripts/plm-web 的 `git diff --check`
通过。未运行可能启动共享依赖的全量 scripts 测试。
原始浏览器抓取、账号、配置、SQL、业务行和 JAR 保持私有，
脱敏路径及哈希见[结构化回执](../records/aibiz-multiagent-progress-20261129-r6.json)。

## 待决策/阻塞

1. 继续事务 guard 精确封包和原生矩阵，保留旧 postcommit 负控；
   sysUpdate 的整体原子性策略另行处理。
2. 继续受限管理员请求体/关联/角色/列表约束、自有克隆迁移及真实登录 HTTP；
   所有者模型缺口不能用 super 账号或隐藏按钮替代。
3. 修正 UAA 候选封包类路径后再审查；真实缓存、禁用物理映射、多节点、
   重启持久性、目录/通知完整流程仍待验证。
4. 前端登录前通过不关闭 L01、D01-D03 或 O03。业务文案全名册、原生
   Modeling/IDE、73 插件、完整角色流程、市场断网安装/更新、整栈恢复和
   共享发布继续按全部 25 项清单执行。
