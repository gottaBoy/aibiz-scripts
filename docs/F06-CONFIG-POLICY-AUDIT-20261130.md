# F06 配置权限与个人/系统隔离审计

检查点：2026-11-30。此文件与 `scripts/f06-config-policy-audit.mjs`
及其 focused 测试只做当前源码、模型和既有回执的只读核对，没有 HTTP、SQL
写入、容器操作或共享服务变更。

**手册要求**

- 个人配置、对象配置和系统/全局模板必须保持作用范围差异，不能把管理员名称、
  菜单可见或空数组响应当作权限完成。
- 组织所有者与受限组织管理员按委派权限区分；子产品/对象管理员不自动取得组织管理权。
- 角色撤销需用旧会话和新登录分别复核；跨组织、非成员、只读和匿名拒绝必须没有持久化副作用。
- 配置保存、刷新、读回和清理要绑定当前模型、运行包、语言/视口/身份及物理数据证据。

**本地实现观察**

`APP_VIEW_THEME` 的模型把 `cur_user` 与 `cur_system` 合并为目录：

- `cur_user` 按 `CREATE_MAN = srfuserid` 和 `SYSTEM_TAG = srfdcsystemid` 过滤；
- `cur_system` 按同一 `SYSTEM_TAG` 和 `OWNER_TYPE = SYSTEM` 过滤；
- `CurUser` 有读写四项操作，`SystemRead` 只有 READ，管理员 `ALL` 为全数据读写。

当前 `DataEntityAccessManager` 要求非匿名员工、用户 ID 和系统 ID。PERSONAL
创建默认允许，SYSTEM 创建/更新/删除只在 `isSystemadmin()` 或
`isSuperuser()` 下允许；已存在记录必须匹配 `system_tag`，普通用户还必须是
PERSONAL 且创建人相同，`id/create_man/system_tag` 不可改写。源码没有
`organizationAdmin` 分支，因此组织管理员是否可以管理 SYSTEM 配置仍是开放门槛。

`PSSysSFPub` 的 `CurSys2` 查询按 `PSSYSTEMID` 且排除父发布记录
(`PPSSYSSFPUBID IS NULL`)。模型声明 CREATE/UPDATE/DELETE/READ，建模访问管理器
按 access mode 的读位、写位或 `adminMode` 判断；这些声明不等同于当前加载包的
非空 HTTP CRUD、撤权缓存或无副作用证明。

**当前审计证据**

`native-view-theme-real-role-matrix-v1` 既有回执记录了 6 个身份的
AppViewTheme 目录、个人分组和 SYSTEM 写拒绝：SYSTEM 读取 4 条、普通/只读/
非成员/对象管理员/跨组织身份的个人越权读写均为 403，SYSTEM 写 guard 为 403，
管理员可创建 SYSTEM，最后清理验证通过。该回执仍是历史版本证据；本轮没有重放。

视图主题只读回执确认网页与原生用户 API 返回相同 4 条 SYSTEM、0 条 PERSONAL，
匿名双端均 401，表为 `utf8mb4`；这证明路由和存储观察，不证明完整 F06。

建模注册表文档和 `m02-m03-native-config-20261129.json` 仍把
`PSSysSFPub` 非空 CRUD、保存/恢复、完整权限矩阵和当前加载模型绑定列为开放。

**门槛**

| 门槛 | 当前状态 | 说明 |
| --- | --- | --- |
| SYSTEM write guard | 已由当前源码/角色绑定，历史矩阵支持 | 需当前运行包重放 |
| personal group sharing | PERSONAL 隔离、SYSTEM 共享读取已观察 | 未证明“群组”超出这两类作用域 |
| organization admin | 开放 | 源码只看到 systemadmin/superuser |
| 撤权与旧会话 | 开放 | 没有移除授权后的旧/新会话回执 |
| 跨租户 | 部分 | `system_tag` 有 guard，组织边界和 PSSysSFPub 根授权未闭合 |
| 物理副作用 | 开放 | 未执行写入；PSSysSFPub hooks 可能同步相关行 |
| PSSysSFPub native CRUD | 仅 source-only | 无当前非空读回、写拒绝和清理证据 |

可重复检查：

```sh
node --test scripts/tests/f06-config-policy-audit.test.mjs
node --test scripts/tests/plm-manual-reference.test.mjs
git -C scripts diff --check
```

未运行完整 scripts、浏览器、多角色实时 HTTP、数据库或 Docker 测试。
