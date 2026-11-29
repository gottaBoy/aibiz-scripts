# 25 项缓存封包与 A01 前置修复

检查点：2026-11-29，America/New_York。接续
[R6](ALL25-PROGRESS-20261129-R6.md)。完整范围仍见
[25 项执行表](ALL25-EXECUTION-20261129.md)：PARTIAL 16、ACTIVE 3、
OPEN 4、BLOCKED 2，没有父项新增关单。

## 手册要求

精确候选须保持真实类路径、class 版本、非目标归档载荷及可核对回滚输入。
真实 HTTP 前置失败不能用身份头、测试替身或历史通过记录绕过。
旧审查锁与维护源码发生差异时先审结构差异，不能直接更新哈希放行。
本轮没有创建/重建 Docker、拉镜像、共享服务转换、共享数据库或缓存写入。

## 本地实现观察

### UAA 人员缓存候选

R6 暂缓的封包顺序问题已修复。r11 保留 r4 的全部 267 个依赖及其顺序，
只替换 packages 段索引 266 的 uaa-user 模块，缺失或重复目标即拒绝。
每个实际加载类的 JAR 来源均核对，同时核对预期 class SHA。
Java 8 原始重建 class 与运行包原类字节完全相同，没有非目标方法差异；
不是把 Java 17 class 直接放进原 Java 8 包。

协调端独立重算全部 267 个依赖哈希，逐项比对两条实际 JVM 类路径，
重新提取并比较原始/候选 module 的 180 个条目和私有 envelope 的 6 个条目：
只有 SysPersonServiceImpl.class 及其对应嵌套模块变化。原始模块回滚副本
与输入一致，旧 r10 回执保持不变。

原包/候选包各 10 个真实 native 方法场景符合 r4 对照；
DAO、身份/角色与缓存基础设施仍受控。该候选尚未替换共享包，真实 Redis、
物理禁用映射、目录/通知、重启与多节点仍未验收。envelope 是私有归档组合，
不是声称共享服务正在使用同名外包。

### A01 与 R05 输入

单场景宿主已修复的 `dc` 绑定，在完整 A01 多角色 runner 中仍遗漏。
现将同一 `ownedA01LoginBody` 放到已有 A01 共享模块，两个入口共用；
首次、续发及 parentless 登录均携带真实 actor 的 loginname/password/dc。
测试替身现在核对完整请求体，不能因仅核对密码而漏过中心丢失。

首次邻接回归 47 项中 35 通过、12 失败，均在 R05 ModelAPI 旧输入锁停止，
没有进入 HTTP。已核实维护提交
`ibizmodeling-standard@87e634326a39a303b253b3ff05659046961e7a9e`
的完整结构差异只有 `PSDevCenter.FetchDefault`：POST、READ、Default 数据集、
PSDevCenterFilterDTO 输入和 PSDevCenterDTO PAGE 输出。
移除这一声明后与旧 JSON 完全相同，PSModule 与 ModelObservation 未变。

据此更新 R05 的确切输入锁：

- 旧 SHA：`9d149f310a527954d003dc7eff669a9cb34cf85e9d6c6b7b7c67233f99684428`
- 当前 SHA：`fa82a0a59c315930448d998f14096cca5c9bb08d0047b5afd69919d2506328ba`

新增回归验证 R05 覆盖层完整保留该中心方法，以及额外权限变化在输出目录
创建前被拒绝。没有修改已封存的 R05 模型、回执或运行服务。

## 当前版本验收证据

| 范围 | 结果 |
| --- | --- |
| UAA 私有 r11 报告 | `8ffebcf4e3a5b84a8757a8d2216314b5188708f1b28411ffac17a4a210aef368` |
| 候选模块 | `b2dac947a3ffabc170d7fb8d6eb9c025c9fb63a56bcc062a8431d19dfe0d9102` |
| 私有候选 envelope | `4e546ee6816dd5285970bbada740d90ca2ef6b92a62c57dab7dfbca49b1bc6c3` |
| 封包工具回归 | 5/5，无跳过；实际包内原始/候选 native 场景共 20 个。 |
| A01/R05 六组定向回归 | 83/83，无跳过；包含原先 12 个输入锁失败的重验。 |
| 手册与空白检查 | 手册 10/10，无跳过；`git diff --check` 通过。 |

命令：

```sh
node --test scripts/tests/prepare-uaa-person-cache-candidate.test.mjs
node --test scripts/tests/owned-a01-root-http.test.mjs \
  scripts/tests/run-owned-host-a01.test.mjs \
  scripts/tests/run-owned-a01-root-http.test.mjs \
  scripts/tests/owned-a01-parentless-routes.test.mjs \
  scripts/tests/r05-owned-model.test.mjs \
  scripts/tests/r05-owned-model-overlay.test.mjs
```

测试中的模拟 HTTP 场景是 runner 的合同回归，不是六账号真实 HTTP 验收。
当前没有重跑八服务 A01 宿主；12 absent-root、36 typed-root 原生门槛保持开放。
原始包、配置和账号保持私有；更多边界见
[UAA 候选](UAA-PERSON-CACHE-CANDIDATE-20261129.md)、
[A01 跟进](A01-STARTUP-FOLLOWUP-20261125.md)和
[结构化记录](../records/aibiz-multiagent-progress-20261129-r7.json)。

## 待决策/阻塞

事务 completed guard 的封包/原生重验、受限管理员自有克隆迁移和真实 HTTP、
其余完整启动钩子的实际类选择/副作用/恢复审查继续由三个 worker 执行。
共享转换前仍需当前完整输入、独占窗口、恢复演练和明确操作授权。
当前目录与通知功能不因私有类调用通过而关单，全部 25 项完整验收继续保留。
