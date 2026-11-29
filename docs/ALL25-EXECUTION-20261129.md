# 25 父项剩余清单与本轮实现

检查点：2026-11-29，America/New_York。状态来源为
[总表](ALL-TASKS-20261111.md)，逐项门槛沿用
[当前执行表](REMAINING-25-CURRENT-20261126.md)。仍为 25 项：
PARTIAL 16、ACTIVE 3、OPEN 4、BLOCKED 2；本轮没有关闭父项。

R11 补充 A03 的真实 Spring Boot/Tomcat filter 分派和清理证据，并记录受限
管理员私有 schema/HTTP 前置。REQUEST、ASYNC、ERROR 均覆盖；受限管理员仍
在 bootstrap account 前阻塞。见
[R11 进展](ALL25-PROGRESS-20261130-R11.md)。

R12 继续推进 A01 当前权限 provider 封包和 PLM Cloud 实际 ServiceRuntime。
A01 候选尚未执行 HTTP；PLM 在缺失 OSS utility 处真实失败，仍保留全部父项状态。
见[R12 进展](ALL25-PROGRESS-20261130-R12.md)。

R13 的候选 A01 replay 已真实启动并在 whitespace UPDATE 处失败；currentAccess
仍为 false，失败和清理证据保留，先诊断不叠加重放。

R14 已修复并验证 owned runner 的 fetch 前 token freshness race；新 replay 尚未执行。

R15 新 replay 已证明候选 provider 的 currentAccess 来源，48 根请求、16 控制、
102 认证和 168 快照通过；typed roots 和完整 A01 仍开放。

R16 完成 K02/K03 原生市场入口只读审计和 PLM OSS utility 边界审计；均保留真实
未执行/缺失输入，不关闭父项。

R17 完成 A04 OAuth candidate、L03 DTO controlled evidence 和 D01/D02 当前
source-to-byte audit；三者的真实运行闭合仍开放。

R18 汇总本轮所有 worker 交付，M02/M03 和 O02/O03 也已形成可核验诊断；完整
业务、共享发布和恢复门槛仍保持开放。
M01 唯一括号差异已收敛为六份完整生成 SQL 逐字节相等，见
[R10 进展](ALL25-PROGRESS-20261129-R10.md)。318 项本地定向测试不掩盖
协调端新发现的两条私有输入依赖；普通测试的干净检出复跑正在修复。
A01 当前源码候选、实际 Cloud 启动和受限管理员 HTTP 由独立 worker 继续处理。

八服务自有命名空间中的真实 A01 矩阵及 M01 厂商生成补证见
[R9 进展](ALL25-PROGRESS-20261129-R9.md)：48 根请求、16 对照、102 认证、
166 完整物理边界通过；typed 根与当前源码差异仍开放。M01 生成差异与
真实权限边界分开保留。

事务 completed guard 源码、第六修复候选及真实管理器入口观测见
[R8 进展](ALL25-PROGRESS-20261129-R8.md)：原提交异常和 rollback 故障链
保留，sysUpdate UNKNOWN/autocommit 策略未改变；完整运行门槛继续开放。

人员缓存 r11 封包与全部类路径/归档复核、A01 全矩阵登录中心绑定和
R05 当前 ModelAPI 输入修复见[R7 进展](ALL25-PROGRESS-20261129-R7.md)。
源/包回归通过没有改写真实 HTTP 或共享目录失败。

最新源码构建、登录前双语四格、人员缓存真实类执行及 MCP 原生管线见
[R6 进展](ALL25-PROGRESS-20261129-R6.md)。保留 postcommit 异常掩盖、
sysUpdate autocommit 和管理员候选审查缺口，继续精确封包与自有 HTTP；
通过的限定检查不替代下表完整门槛。

自有 MySQL 持久化、条件恢复和清理见
[R5 进展](ALL25-PROGRESS-20261129-R5.md)：46 场景及封存证据已核验，
完整原生数据服务、生产事务入口与其他启动钩子继续推进。
组合候选及打包后原生旧新对照见
[R4 进展](ALL25-PROGRESS-20261129-R4.md)：五处修复已进入精确候选，
两个 DTO 修复已单独 push；共享 HTTP 和 UAA 原生集成仍未闭合。
前批源码交付和原生恢复范围见
[R3 进展](ALL25-PROGRESS-20261129-R3.md)：40 个英文词条已 push，原生 MCP
36 场景及只读恢复范围已验证；人员目录和组织管理员集成仍在执行。
下表保留每个父项的完整运行验收门槛。

## 手册要求

按真实配置身份执行正常操作、持久化读回、跨角色拒绝与无副作用检查、双语与视口、
当前运行字节和自有数据清理。Development、API Reference、Data Model、
Modeling IDE、MQTT、原生市场及离线恢复各自验收。源码、空数组或 HTTP 200
空正文不能替代业务结果。

## 本地实现观察

- UAA 专属 Redis profile、同一容器的一次重启及日志 tmpfs 所有权修复已按用户
  确认执行。没有拉镜像、创建容器或修改其他项目。正常 UI 登录恢复。
- M01 权威成员查询新增原生会话 person 条件，保留中心条件；隔离 SQL 正负控
  通过，运行中的 Modeling registry 尚未刷新。
- DevOps 普通身份的真实 500 定位到网关异常错误码被丢弃。维护
  `ResponseExceptionHandler` 已保留实际错误码，真实类编译正负控通过；
  未替换共享 JAR，原 HTTP 失败不改写。
- `FillSearchConds` 未执行原生逻辑后继节点，导致真实 GET 缺失嵌套 DTO。
  已恢复委派，并补精确生成重放工具。真实类、END 返回、原生反序列化及
  Unicode/null 测试通过；共享 provider 尚未更新。
- 非本人负责人通知确实投递，但内存旧模板缺 HTML 转义，操作者文案还出现代码表
  查找失败。两条消息以旧原生模板逐字节复现证明归属后，经真实只读成员会话
  精确删除。清理通过不改变功能失败。
- 两个开放 DTO 的真实 HTTP 都未通过：主题 GET 缺 `search_conds`，客户评分
  POST 返回 200 空正文。主题删除后 PLM GET 返回 500；平台映射接口 404、
  当前用户集合零结果和只读物理计数证明主题实际已删除。

## 当前版本验收证据

| 本轮范围 | 结果与边界 |
| --- | --- |
| UAA | 正常 UI 登录 1/1；唯一配置 POST 1、同容器 restart 1。启动至就绪窗口仍有 7 条 Nacos 本地缓存目录权限错误，不称零错误启动。 |
| B03/L03 宿主 | 当前精确发布输入下中英文桌面/手机 4/4；每格前后 19 项 HTTP 字节一致、211 来源稳定，菜单/iframe/刷新/深链通过，原始浏览器错误为 0。代表产品 API 正反向和清理通过，完整角色/业务 DTO 另验。 |
| M01 | 当前成员查询与审计/中心候选 13/13；旧查询匿名和他人成员可见作为负控。没有共享 SQL 写入或原生 HTTP 成功声明。 |
| 网关错误码 | 实际封存旧类重现 500，新类将网关拒绝及两层包装映射为 403；普通故障仍 500。3/3 测试通过，只是源码候选。 |
| 嵌套 DTO 委派 | 生成重放、真实原生分派/END/Mapper 5/5；旧源不返回 DTO 的负控保留。 |
| M02 身份与备份 | 正常 native super 可读 GETSYSTEMINFO；普通成员 500 保留。按本次原生 `srfdcid` 而非组织 ID 核实，精确当前中心/开发者/管理员物理计数均为 0。完整备份 17,200 模型文件及 provider，不能据此声称旧 JVM 已加载字节可恢复。 |
| 通知残留 | 两条自有旧模板消息 DELETE 200、GET 404，其余接收者行保持；原始失败回执未改。 |
| DTO 残留 | 自有需求清理通过；主题平台 GET 404、当前用户集合零、精确只读物理计数零。原 PLM missing-key 500 合同仍失败。 |

私有证据路径与 SHA 见[本轮回执](../records/aibiz-multiagent-followup-20261128.json)、
[前批连续记录](ALL25-FOLLOWUP-20261128.md)和
[M02 来源审查](M02-CURRENT-READINESS-20261129.md)。
原始请求、账号、业务正文、备份和令牌均留在 `.artifacts/`。
模板加载的精确基线、真实配置、初始化写链与两个具体后续方案见
[通知刷新审查](PLM-NOTIFICATION-REFRESH-REVIEW-20261129.md)。13,725 文件和两个
已审差异均已封存；本地 Spring Binder 的 `FALSE` 对照不冒称运行配置已改变。

### 提交记录

以下是本轮交付已观察到的提交和推送状态，不代表共享运行已更新：

| 仓库 | 提交/分支 | 已观察交付状态 |
| --- | --- | --- |
| scripts | `588f496`，`main` | 全部 25 项清单、实现及失败证据摘要已提交并 push。 |
| plm-e2e | `256b00e`，`main` | 认证文档四格、独立 DTO HTTP 和清理复核工具已提交并 push。 |
| ibiz-service-hub | `afb9bde9`，`master` | 网关错误码源码修复已提交并 push；共享 JAR 未替换。 |
| plm/backend | `d09882b`，`fix/fill-search-conds-dispatch-20261129` | 仅包含本次 DTO 委派修复的独立分支已 push；未合并或发布共享 provider。原工作分支提交为 `922a1ff`，其余本地提交和修改保持。 |
| vendor-upstream/ibizmodeling-standard | `e6a61c45`，`20250421` | 当前成员查询已本地提交；Gitee HTTPS 凭据缺失导致 push 失败，分支仍领先远端 5 个提交。 |

完整原始回执仍保留在私有目录。提交记录不改变 25 个父项状态，不包含账号、令牌、
业务正文或数据库备份；其他已有工作区修改未混入本轮提交。

## 待决策/阻塞

| ID | 状态 | 剩余实现或关闭门槛 |
| --- | --- | --- |
| F06 | PARTIAL | 受限组织管理员、个人目录共享政策、完整配置生命周期及撤权/隔离。 |
| M01 | ACTIVE | 当前成员源码进入受保护的原生运行；合法开发者、非空双中心导航、过期/系统授权及成员/非成员矩阵。 |
| M02 | ACTIVE | 合法中心/开发者初始化来源、受保护 ModelAPI/registry、五实体 CRUD 和官方配置来源；UAA super 不授予隐式开发者管理权。 |
| M03 | ACTIVE | 八种编辑器组合正常保存、新会话读回、恢复，消除真实浏览器错误。 |
| M04 | OPEN | viewer 非空自有数据、完整布局导航与 API 拒写，48 行权限矩阵。 |
| A01 | PARTIAL | 当前 SystemAccessManagerBase 对应构建与完整 HTTP 复跑、36 typed-root 原生入口；封存输入中的 12 absent/36 string 根已通过，未外推完整维护源码。 |
| A02 | BLOCKED | 权威 WXMP 角色刷新/撤权，同 token、多节点、事务可见性与延迟。 |
| A03 | BLOCKED | 实际 Servlet 部署、剩余后台调用方、外部/手工事务及后续任务生命周期。 |
| A04 | PARTIAL | Cloud 下游服务令牌、最小 scope、密钥轮换及多节点。 |
| B01 | PARTIAL | 匿名知识分享的密码/撤销/过期/子集/附件，以及项目、测试、知识完整多角色流程。 |
| B02 | PARTIAL | 当前模板安全重载、操作者代码表解析、非本人通知/拒写物理快照复跑，73 插件完整生命周期矩阵。 |
| B03 | PARTIAL | 受限组织管理员、当前完整角色矩阵，以及 Data Model/Modeling IDE 独立能力；宿主四格已通过限定范围。 |
| B04 | PARTIAL | 原生 Data Model/Modeling IDE CRUD 与集成、IDE 独立 MQTT 实时日志及断线恢复。 |
| L01 | PARTIAL | 完整运行版本的业务文案、弹窗/空态/错误/格式化输出语言名册。 |
| L02 | PARTIAL | 其余插件、通知代码表/错误、导出与嵌入 IDE 的中英文真实流程。 |
| L03 | PARTIAL | 两开放 DTO 的运行修复与真实业务 HTTP、mapper/角色矩阵；保留空正文、缺嵌套值及 missing-key 500 的真实失败。 |
| D01 | PARTIAL | 12 组件全源码构建和递归依赖、编译器、工具链来源。 |
| D02 | PARTIAL | 全范围源码/生成/构建/镜像/挂载/HTTP 字节对应。 |
| D03 | PARTIAL | 未挂载源码、缓存、动态配置、构建等价及完整运行输入。 |
| K01 | PARTIAL | 23 catalog 全部安装 revision、可信精确来源、许可证与递归依赖。 |
| K02 | PARTIAL | 原生市场真实断网安装、登记/合并/重载、资源及角色读回。 |
| K03 | OPEN | 原生市场断网更新、失败恢复、运行重载、数据保留及回滚。 |
| O01 | OPEN | 干净主机、完整工具链及全组件真正断网重建与服务重放。 |
| O02 | PARTIAL | 整栈备份/克隆恢复/迁移/回滚及数据、模型、配置一致性。 |
| O03 | OPEN | 完整共享发布范围、多角色回归、启动输入等价及逐项回滚。 |

PLM 的候选模板刷新必须保留经过历史启动清单证明的 13,725 文件基线及两个已审
差异。已确认 `updatedbschema=false` 不能阻止默认安装钩子写入配置表；
需要真实配置关闭安装或先完成精确数据恢复与初始化预演，再执行受支持的重载。
当前没有用整树脏工作区、修改无关资源或容器重启绕过这个门。
