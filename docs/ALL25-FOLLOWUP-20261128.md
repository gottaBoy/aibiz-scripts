# 25 项多 Agent 跟进

检查点：2026-11-28，America/Los_Angeles。接续
[当前清单](REMAINING-25-CURRENT-20261126.md)，状态权威仍为
[总表](ALL-TASKS-20261111.md)。本轮没有关闭父项，不能将以下子门通过换算成完成率。
11 月 29 日的完整剩余门槛及本轮真实失败/修复见
[25 项执行更新](ALL25-EXECUTION-20261129.md)。

## 手册要求

正常角色登录、真实业务流、拒绝无持久化副作用、双语与视口、当前服务字节以及
自有数据清理分别验收。Development、API Reference、Data Model、Modeling IDE、
通知与离线交付保持独立门槛。继续复用现有 Docker，不拉镜像、不创建容器、
不直接写业务 SQL。用户最新确认仅授权 UAA 专属 Redis 配置及同一个 UAA 容器
的一次受控重启，其他共享服务与外项目资源仍不在本轮恢复范围内。

## 本地实现观察

### 人员选择器和通知

前批人员选择器四格的正常创建、搜索、故障 Retry、保存与新会话读回证据保留。
但前批的两个解释需要纠正：

- 实际选择的负责人等于操作者本人。权威 `assignee_onchange` 模型明确要求
  `ASSIGNEE_ID != update_man` 才发送 `idea_assignee`；这不能作为通知实现失败的证据。
- `recent` 可见集合仍会变化，旧比较显式排除了该集合；旧人员流程没有物理 SQL
  快照，不能继承 B03 的 `sqlWriteCount=0` 快照证据。

新 runner 排除操作者本人，固定源事件和模板、接收者与链接，要求恰好一条自有消息、
接收者新正常会话读回及精确清理。可选的只读 SQL 使用真实五表全部 schema 列，
对每个拒绝操作前后比较自有范围的行数和完整行哈希；不启用时该副作用门为
`PARTIAL_VISIBLE_ONLY`。不再以响应本身的 event 作为期望值。

三类负责人通知模板将 21 处 HTML 插值按上下文转义。模型字段、模板 ID、消息类型、
钉钉/微信纯文本、任务链接等其他内容逐字节不变。工具的逆变换重建原始整文件，
保留旧模板的负控。

### 视图错误

前批 `ctrlParam` 热补丁将 error 降为 debug，不能作为生命周期问题已经解决的证据。
本轮恢复维护 runtime 的严格错误日志，并撤回自动给缺失视图状态补 `null` 的代码。
已声明 `srfactiveviewdata=null` 的合法空态处理保留；缺失、继承属性和无效值仍拒绝。

真正的 `form` 来源是 `create_idea_and_relation_customer` 的 AFTER 逻辑：
弹窗完成后在原列表视图上执行 `create_and_relation_customer`，其未使用的 `form`
参数被急切解析。权威应用模型和对应前端输出已只删除该无用声明。
`node tools/sync-idea-create-logic.mjs --check|--write` 可重复同步该窄输出。
真实旧 HTTP 模型与新 TS 模型执行后比较，差异严格只有此参数。

三份静态根因修复已按独立精确计划发布到宿主和现有容器：需求模型、严格 null
组件和恢复 error 日志的既有版本 runtime。六个写入的字节、各自权限及保留树核对
通过；无恢复动作或传输错误，没有重启容器。两个 scope 的原 index/import map
分别保持，不宣称宿主启动输入与当前容器整树等价。

三个旧快捷发布工具现仅允许只读操作；旧默认调用、apply、rollback 在 Docker
调用前拒绝。修正了权限八进制表示问题，并删除缺少可靠恢复约束的写入路径。
原执行回执没有改写。新的发布回执仅证明这三份文件生效，正常业务仍待登录恢复后验收。

### M02

新 `PSDevCenter.FetchDefault` 路由仍需中心范围保护。当前 provider 的默认 search
管理器没有该保护，不能仅刷新新 ModelAPI。候选使用现有的实体专用原生插件 tag，
追加可信中心 EQ 条件，并保留调用者 OR 条件及原 record 权限。该窄插件及其唯一
注册已落实到权威模型源码，防止未来只加载新路由却没有守卫；当前 registry 未刷新，
没有把挂载源码字节称为当前 HTTP 授权已生效。
见 [原生刷新审查](../m02-native-refresh-review.md)。

### M01 当前成员绑定

权威 `PSDevSln/CurDCSLNUser/PSDEDQCODES/MYSQL5.json` 的成员 EXISTS 条件已补
`t41.PSDEVUSEROBJID = #{ctx.sessioncontext.srfpersonid}`。所选中心条件、所有查询
输出和关联保持。逆变换除文件结尾新增换行外，逐字节恢复此前
`d3bd98b9670bab408a9f4f60e41b052574b9bc40a9a99b85bad7ed1935e81844` 输入。

新测试把维护模型的实际条件交给隔离内存 SQLite 执行，仅将框架占位符转换为
绑定参数；不连接共享数据库。真实非空算例覆盖当前成员、他人成员、双中心、
重复关系、无身份/无中心及引号注入。旧查询的匿名和他人成员泄露作为负控保留，
query-only 连接拒绝写入，执行前后完整自有行保持一致。

这只补上当前成员谓词。没有刷新 Modeling registry，未将本地 SQLite 算例冒称
MySQL 方言/原生 HTTP 验收；过期、访问模式、具体系统授权、合法开发者及完整
中心切换矩阵仍需分别关闭。定向成员/审计/中心候选测试共 13/13 通过。
源修复提交为 `e6a61c45`。当前审计回执：
`.artifacts/m01-current-member-contract-20261128-r1/report.private.json`，
SHA-256 `ae0aa9ead3e342d753f497cfa763f34afad25c9a342389626a8125f0f44fc8b2`。

## 当前版本验收证据

| 范围 | 实际执行结果 | 不能外推的范围 |
| --- | --- | --- |
| L03 文档发布 | 宿主 1、现有容器 9 个文档文件精确发布，10 个写入和 HTTP 哈希验证通过；未改 index/runtime/plugin | 真实业务 API、mapper 与角色矩阵 |
| L03 浏览器 | 中文/English × 桌面/手机 4/4；两个开放 DTO 均通过真实搜索、锚点、渲染 JSON Schema 与未声明字段说明；错误 Retry 通过 | 认证后 Development 宿主操作与序列化 |
| 通知模板 | 原生 `SysMsgTemplRuntime`/FreeMarker 渲染 6 组通过；原模板 3 个负控失败 | 当前内存模板与完整通知投递 |
| 无用 form | 实际 runtime 参数解析和两种客户输入脚本执行通过；真正缺少必需 controller 的对照仍记录 error | 认证后新建、关联客户与完整列表生命周期 |
| 严格 null 与 form | 两次隔离完整构建的 874 文件逐字节一致，含声明和样式；实际 bundle 正负控与 SystemJS 契约通过；三资产已发布，登录页双语桌面/手机 4/4 实际加载严格 runtime 哈希 | 认证、新建需求后的真实生命周期与通知 |
| M02 | 维护类与候选权限探针各 21/21；旧 provider 有 13 个预期负控失败；原生插件工厂私有构造与公开守卫入口 5/5 | 真实账号、共享 registry、HTTP 和五实体 CRUD |
| B03/L03 认证宿主复跑 | 恢复正常登录后，当前文档/三资产/移动布局精确回执绑定下，真实中英文桌面/手机 4/4；每格前后 19 项 HTTP 文件字节一致，菜单、iframe、刷新、深链和两个开放 DTO 文档通过，原始 console/page/request/HTTP/capture 错误均为 0。中文桌面另含真实产品创建、Unicode GET/PUT、匿名 GET/PUT 401、拒绝无副作用和产品/成员/通知精确清理；其余三格无写入意图 | 受限组织管理员、完整角色矩阵、两个开放 DTO 本身的业务 HTTP 及完整 B03/L03 |

认证宿主四格的独立脱敏汇总：
`.artifacts/current-native-api-documentation-20261129-r2/summary.private.json`，
SHA-256 `e6a119414f4dbd4022125265c4be0023f1a8c90ab88b0b09a71335027c2aa12c`。
其实现提交 `plm-e2e@34afd37`，状态
`PASS-FOUR-NATIVE-CELLS-REPRESENTATIVE-API-ONLY`。211 个来源输入及每格 19 项
HTTP 字节逐项封印。完整角色矩阵及两个开放 DTO 的真实业务 HTTP 仍未通过。

L03 发布计划：
`.artifacts/api-documentation-install-prepare-20261129-l03-r1/prepared.private.json`，
SHA-256 `e876b2e80bfa12444955b32a2938fe15633258228dbb2f86ebe19c7fc411c75d`。
实际 apply 回执 SHA-256
`6108077a585747f9ed4a1c36fe42e799699b2c1b2a5c2f872cf7fa3c6790189b`。
双语/视口及开放 DTO 浏览器回执位于
`.artifacts/host-api-documentation-20261129-l03-r2/report.private.json`，
SHA-256 `ddc6086ebce4ee2d77b9341912b0af61ff126d92d53d514c2094860258c01c07`。
文档 manifest 声明两个开放 DTO、5,373 个具名字段、7,829 个已解析方法引用，
方法及嵌套未解析引用均为 0；字段类型/可空性/校验规则没有猜补。

最终定向 scripts 组合 88/88、人员验收器契约 15/15、面板/导航相关单测 17/17、
需求模型生成与实际参数/脚本回归 2/2 通过。计数分别对应各自范围，不相加为父项
完成数；未运行可能启动服务的 scripts 全量测试或认证后的新通知业务回归。

模板当前源码检查：
`.artifacts/idea-assignee-template-source-check-20261129-r1/report.private.json`，
SHA-256 `ef72aaec2d8c6c19ca1f985fdd8f79df21ad3389164dfb3f4d1920c7a780c42b`。
严格 null 候选：
`.artifacts/plm-vue3-util-strict-null-20261129-r4/report.private.json`，
SHA-256 `88452085ec37b936c7a79274ac2977407988723b4b5577e7dfc689d904003d4b`。

三资产实际发布：
`.artifacts/plm-idea-create-runtime-install-apply-20261129-r1/report.private.json`，
SHA-256 `26176ff7cb8c0ca6b7835e3e831524926580c083abf696f6de68977fd1737185`。
其后只访问真实登录页、不提交凭据的四格启动回执：
`.artifacts/plm-root-fix-login-20261129-r1/report.private.json`，
SHA-256 `bdb8a0f450e7be38b60ab8e95993bebc3d2ee2b91f13953860a6ebd8cd22728f`。
状态为 `PASS-FOUR-CELL-BOOTSTRAP-NOT-AUTHENTICATED`，不称正常登录成功。

## 待决策/阻塞

新非自分配通知的前次回归在首个正常 UI 登录遇到 `/v7/login` HTTP 500，
`NO-CREATE-ATTEMPT`，没有生成测试业务数据。UAA 日志显示 Redis 旧地址连接失败；
单次 DNS/PING 成功不足以证明所有地址有效。已在外项目 Redis 实际启动时捕获其
旧地址和重复 `redis` 别名，未操作该项目。现有 aibiz Redis 的唯一短 DNS 名可从
UAA 精确解析和 PING。没有叠加运行、重启或改共享网络。无受支持且已验证的连接
刷新入口，见 [Redis 只读审查](../uaa-redis-reconnect-review.md)。
仅 UAA 专属配置及同一个 UAA 容器的受控重启方案已具体准备，含日志 tmpfs 权限
恢复和失败停止条件，见[原恢复审查](../uaa-redis-reconnect-recovery-plan.md)。
用户随后明确确认了该范围，恢复已执行；原失败回执保持。

实际只发布一条 UAA 专属 profile，使用现有 aibiz Redis 的唯一 DNS 名。
第一次写入已成功，紧接的即时回读遇到传播期 404，因此首轮在重启前停止。
有界只读等待与精确续接确认原发布后，没有再次 POST，执行同一个 UAA 容器的一次
重启及原有日志 tmpfs 所有权修复。容器/image/env/HostConfig/mount/network 和
12 个 JAR 哈希保持；Redis 生命周期保持；未创建容器、拉镜像或修改外项目。
恢复回执：
`.artifacts/uaa-redis-recovery-execution-20261128-r2/report.private.json`，
SHA-256 `c10947954042bb953a8857476dba320158a443f99012ac6ca4eeaa6aab3043f2`。
状态 `PASS_RESTART_CONFIG_LOG_REPAIR_READINESS_ONLY` 本身不是认证通过。

其后 fresh 正常 UI 登录 1/1 通过，实际工作台可见，无伪造身份头或控制器注入。
Playwright 回执：
`.artifacts/uaa-recovery-normal-ui-20261128-r1/reports/test-results.json`，
SHA-256 `201b58b60e9d4ad766d260a2eed7db5ccff3a547264f7fe9d650834e98ae5ebd`。
这个结果解除此前登录门，不替代后续业务或授权验收。

恢复后的 Redis 旧地址/连接失败检查为 0；仍有 7 条 Nacos 本地 snapshot/naming
cache 目录写权限启动错误。这是另一个未关闭的启动输入问题，不计为零错误启动。
本次没有为消除日志修改 HOME/cache 目录、其他挂载或重启第二次。
该判断只绑定重启后至就绪的非空 10 秒窗口，不外推到整个运行历史：
`.artifacts/uaa-redis-recovery-execution-20261128-r2/startup-log-summary-r2.private.json`，
SHA-256 `91f6ddb63f491e5e98d0e1b12bd22224d75f744b38e4b919e063318d087be935`。

已按新 manifest 绑定已发布的严格 runtime/需求模型，继续重跑非自分配通知、
只读物理副作用快照、模板渲染及四格；不得复用旧降低错误等级的回执关单。
M02 还需保护后的原生部署、真实开发者授权与 HTTP 权限矩阵。
其余 25 项的门槛继续见当前清单；MQTT、原生市场、干净主机重建、整栈恢复
没有由本轮文档或私有框架探针代替。

新通知中文桌面 r2 进一步完成正常非本人分配，确有 `idea_assignee` 消息到达。
浏览器加载三资产逐字节匹配、255 来源稳定，原始 console/network 错误为 0；
消息正文仍来自旧内存模板，未转义的引号使严格 HTML 属性解析失败，因此整格
保留失败。需求已恢复、删除、404 和三个数据集零结果验证；两条消息因未符合
当前模板 oracle 暂时保留，不将需求清理的 PASS 外推到消息清理。后续需要单独
证明旧模板精确输出归属后清理，并在受支持的模板重载后重新验收。
原始失败回执 SHA-256
`f363a4206a905fee16792d4d4ad40a71187b15a3fdef7b57b9f7019f454d973f`
保持；其原 `cleanup=PASS` 只覆盖需求，不覆盖被保留的消息。验收器将进一步区分
`PARTIAL_RETAINED_UNVERIFIED_NOTIFICATIONS`，后续清理以独立新回执补证，不回写旧失败。

后续两条消息已用原始失败回执和抓包哈希绑定、旧原生模板逐字节复现、同一真实
只读接收者正常 UI 会话，完成两次全字段集合比对、精确 DELETE 200 和 GET 404；
其他消息保持。独立清理回执
`.artifacts/person-select-notification-recovery-20261129-r2/report.private.json`，
SHA-256 `90e3374bf598d7820431d8fff7bbd48c8e8b68753eebb29536cd9ec6d07690e6`。
原消息还包含操作者代码表查找失败文字；清理没有把该错误文案或旧模板算作通过。

两开放 DTO 的独立真实 HTTP 均失败：主题 `theme_model` Unicode 持久化通过，
GET 缺 `search_conds`；客户评分 POST 返回 200 空正文。需求精确清理通过，主题
DELETE 200 后 PLM GET 500 保留；平台映射 GET 404、当前用户集合零和只读物理
计数零证明无残留。最终汇总
`.artifacts/current-open-dto-api-20261129-r1/summary.private.json`，
SHA-256 `f840039d2cb7cf06fe69656f1ead002a84258781199444cef0ac38bbc8860f8a`。
`FillSearchConds` 的原生委派已修并通过真实类/END/Mapper 及生成重放 5/5，
尚未更新共享 provider；客户评分既有候选也未进入共享运行。

M02 的最终身份、原生 tenant 来源、只读物理前置和完整 17,200 文件备份见
[当前来源审查](M02-CURRENT-READINESS-20261129.md)。普通用户 DevOps 500
定位为网关错误码被丢弃；维护 handler 已补并通过真实旧/新类 3/3，但未部署。
