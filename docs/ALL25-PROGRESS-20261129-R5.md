# 25 项自有数据库恢复进展

检查点：2026-11-29，America/New_York。接续
[R4](ALL25-PROGRESS-20261129-R4.md)，完整剩余范围仍见
[25 项执行表](ALL25-EXECUTION-20261129.md)。PARTIAL 16、ACTIVE 3、
OPEN 4、BLOCKED 2，无父项新增关单。

## 手册要求

继续使用已跑通的本地基线。真实写入、事务、完整恢复和清理必须有当前证据；
不能把受控基础设施、完整原生服务管线、HTTP 和整栈恢复混为一项通过。
不新建/重建 Docker、不拉镜像、不覆盖旧回执或共享持久化资源。

## 本地实现观察

MCP 自有持久化演练已经从内存替身推进到真实 MySQL。只读复制现有 aibiz
MySQL 5.7.41 二进制及必要库，在私有宿主进程、独立网络/挂载/PID 命名空间、
Unix socket 和自有 datadir 中运行。硬内存为 512 MiB，磁盘预算低于 1 GiB；
没有创建 Docker、共享 schema 或外部依赖。

未修改的模型插件通过原生 DTO/create/sysUpdate/rawRemove、
`SysDBPersistentAdapter`、GUID 生成和真实 Spring JDBC 事务进行写入；
参数绑定 JDBC 仍是受控基础设施边界。完整 DBDataService、行为前后置管线、
生产事务入口、授权和外部同步另验，不以真实 SQL 代替全部行为。

后续 worker 使用独占新增文件继续原生管线，已完成的三个文件和 r8 封存输入
保持不变。其他两个 worker 继续人员缓存和受限管理员的真实 Java 编译/执行。

## 当前版本验收证据

详见[MCP 自有持久化演练](PLM-MCP-OWNED-PERSISTENCE-20261129.md)：

- 旧/default、候选/FALSE 各 23 场景，共 46 个；实际 DML 后异常回滚、
  提交后异常保留、卸载吞错及重试、原生 GUID、NULL 和 Unicode 均有数据库读回。
- 恢复按完整 23 列 expected-after、捕获 ID、唯一选择及引用条件执行；
  新建行用原生 rawRemove，已有行用原生 sysUpdate 恢复完整列。
  并发改行/已有引用/重复恢复条件不符时拒绝，不按 tag 删除或覆盖已改行。
- cgroup 内存峰值 352,804,864 bytes，运行数据 55,646,159 bytes。
  自有 MySQL 正常退出、unit 无 MainPID，datadir/socket 和复制二进制清理；
  协调端再次实际核对 unit inactive、MainPID=0、自有 runtime 目录为空。
- 真实回执定向测试 5/5，零跳过。协调端复核 77 个封存文件哈希、私有权限、
  脚本/测试源码哈希，报告 SHA：
  `f7d695b9fafd14cdba2f56ec3b8bcf8880aacb5544a1bff86727a42e2fc54fc1`。
- 共享 MySQL 生命周期和配置前后保持，未写共享数据；旧失败/通过回执独立保留。
  串行冲突测试不证明共享并发恢复的原子性，仍需独占业务窗口。

## 待决策/阻塞

1. 当前模型声明 3 个数据库体系、15 个模块（其中一个 EXTENSION）、84 个消息
   模板、1 个 BI 体系、3 个 utility；引用、大数据和搜索体系声明为空。
   这些是模型范围，不是已实例化运行对象或完整启动通过数。
2. 数据库安装有全局 `isUpdateDBSchema()` 门；BI 基类独立
   `bUpdateSchema` 默认为 true，从自身配置覆盖，并可在安装时进入
   `updateSchema(cube)`。已读基类 `onUpdateSchema` 为空，但实际选中
   的运行类/插件和配置仍须核对。此发现不证明 BI 已写库，也不能据全局
   `updatedbschema=false` 就关闭全部 schema 相关门槛。
3. 组合候选在完整启动前仍需所有独立钩子的来源、可达行为和条件恢复审查；
   目前没有共享 reload/restart 授权或发布动作。
4. 其余 F/M/A/B/L/D/K/O 的完整角色、HTTP、双语、原生 IDE/MQTT、
   断网市场、全组件重建、整栈恢复和共享发布门槛均继续保留，
   不由 MCP 的 46 个局部场景关闭。
