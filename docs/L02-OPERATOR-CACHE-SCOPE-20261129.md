# Operator Cache Scope And Current Directory

检查点：2026-11-29。范围为操作者代码表的真实类源码回归与现有目录的只读浏览器
观察，不关闭 B02、L02、A02 或其他父项。

## 手册要求

通知操作者必须来自当前真实身份和组织，不能以报错文字、持久化 ID 或猜测姓名
代替。代码表读取不得因共享缓存泄露其他组织/租户的条目；源码测试和目录 GET
不替代完整通知投递、新会话读回、双语、角色拒绝及清理验收。

## 本地实现观察

`idea.CREATE_MAN` 和 `UPDATE_MAN` 引用 `SysOperator`。其实际原生实现是空的
`OperatorCodeListRuntime` 子类，继承 `CloudCodeListRuntime` 的实例级条目列表及
`CodeListRuntimeBase` 的值映射缓存。两层缓存原来均未绑定当前 tenant/org。
只要 key 已命中，普通的缺项刷新逻辑就不会重新读取当前组织。

维护源码现仅在 `OperatorCodeListRuntime` 增加当前 employee tenant 和 org 检查，
在 scope 切换时同步清空继承的两层缓存；列表和按值查询共用同一实例锁。
缺少当前身份或有效 tenant/org 时拒绝读取暖缓存。保留现有正常缺项刷新、显式
reset 和上游异常传播，没有改其他代码表或关闭错误日志。

这仍不足以修复当前真实通知：正常 UI 账号下的上游 `SysOperator` 目录确实缺少
普通成员和只读成员。当前维护的云配置代码经 `getEmployeesByOrg` 读取组织员工；
还需核实实际个人主组织、Employee 查询与上游缓存，不能只归咎于本地缓存。

## 当前版本验收证据

真实类探针使用当前 provider
`aa14fc31c081ddc2960842fadebe4bd21f0d6649ec03f93b10164188381f3965`
按原始 classpath 索引提取的 488 个依赖，并校验完整 Java 工具链、来源和 class
加载位置。目录接口边界和身份是合成输入；EmployeeContext、继承缓存、模型对象、
线程切换和被测源码编译类为真实原生实现。

16 个场景中，旧类保留 10 个失败负控，新类全部通过。覆盖同 tenant 换 org、
换 tenant、相同 key 对应不同名称、try 模式、列表、缺失/空身份字段和双线程
交错；正常新增条目刷新、显式重置及上游失败保持原行为。

```sh
node --test scripts/tests/operator-scope-runtime.test.mjs \
  scripts/tests/current-operator-directory.test.mjs
```

定向测试 7/7。真实类回执：
`.artifacts/operator-scope-runtime-test-KGXbjb/report.private.json`，
SHA-256 `9b6596337ab5b00991e3c268d53c83fb333e02a7d24f49a107858114bebdd7e0`。
先前较旧依赖集的回执保持，不冒称其等于当前 provider。

只读真实回归依次使用普通成员、只读成员、跨组织账号和新的普通成员会话。
全部经正常 UI 输入登录，完整 native appdata 与 UI 身份投影一致；没有注入
person/DC 身份头。四次目录 GET 均为 200，条目数依次为 9、9、1、9：

| 真实角色 | 自身条目 | 自身名称 | 配置的跨组织账号混入 |
| --- | --- | --- | --- |
| 普通成员 | 0 | 无法核对 | 0 |
| 只读成员 | 0 | 无法核对 | 0 |
| 跨组织账号 | 1 | 与 native appdata 相同 | 0 |
| 普通成员新会话 | 0 | 无法核对 | 0 |

状态为 `FAILED-CURRENT-DIRECTORY-CONTENT`。浏览器错误门、关闭后的采集门和运行
身份前后比较均通过；未创建业务对象、修改角色或刷新/重启服务。回执：
`.artifacts/current-operator-directory-20261129-r3/report.private.json`，
SHA-256 `61ede4cd40394420a42eb462244ba5095fad14b2417b5ab4e8c90129f1756343`。
r1 因误将 helper 的窄身份投影视为完整上下文而失败，r2 仍保留其当时范围，
均未覆写。

## 待决策/阻塞

本地缓存修复未进入共享 provider。上游目录缺项尚未定位到最终写入或缓存失效
节点；不得用正常 GET 200、跨组织单账号通过或当前源码修复外推通知功能通过。
下一步需把同一真实账号的主组织/有效状态、原生 Employee 查询结果及目录缓存
逐层对应，再修复实际缺项来源。部署、真实非本人消息、操作者显示、HTML 转义、
拒绝物理副作用和四格通知继续独立验收。
