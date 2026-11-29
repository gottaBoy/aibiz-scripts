# 五处修复的 provider 候选

检查点：2026-11-29，America/New_York。此记录覆盖源码编译、候选归档和
打包后原生类的旧新行为对照，不表示共享服务已更新、实际 HTTP 已通过或父项关单。

## 手册要求

修复必须进入可核对字节的发布输入，保留模型/配置、编译器和依赖来源及回滚输入。
业务授权、持久化、正常 UI/API、双语和多角色读回仍须分别验收。
不拉镜像、不创建或重建容器、不覆盖历史回执、不操作共享服务生命周期。

## 本地实现观察

`prepare-plm-source-fixes-provider.mjs` 以已封存的仅配置候选为输入，沿原
`BOOT-INF/classpath.idx` 的 488 个依赖编译以下五处修复：

| 模块 | 修复 | 源码交付 |
| --- | --- | --- |
| ibiz-runtime | 映射 GET 保留所属目标的 missing-data/denial 分类 | `ibiz-service-hub@f80ac183` |
| ibiz-cloud-core | 网关异常保留原错误码 | `ibiz-service-hub@afb9bde9` |
| ibiz-cloud-core | 操作者两层缓存绑定实际 employee tenant/org | `ibiz-service-hub@f80ac183` |
| plm-core | FillSearchConds 委派原生 END，返回嵌套 DTO | 后端独立分支 `fix/dto-dispatch-20261129`，`d4af104b` |
| plm-core | GetCustomerScore 委派原生 END，返回已计算 DTO | 同一独立分支 `d4af104b` |

后端独立分支已 push，仅含两个已审文件，不携带主工作分支的其他本地提交。
客户评分修复另在当前工作分支提交为 `8f8a82d`；既有 `922a1ff` 的嵌套 DTO
修复及其他脏文件均保留。两处限定生成后修复工具的权威模型和完整源哈希检查通过。

沿用旧 class major：三个 Java 类为 55，两个 Groovy 类为 52。生成结果恰为
五个预期类，没有新增伴随类。使用既有归档工具逐层替换，拒绝签名归档、
未知或缺失目标、额外条目、class 版本变化和非目标内容变化。

新候选相对仅配置基线，恰好修改 3 个嵌套模块及其中 5 个类；
其余 575 个外层条目和每个模块中的非目标条目 payload 哈希保持。
`application-auto.yml` 保留基线的 scoped `installdata: "FALSE"`。
完整 13,725 模型、封存工具链、依赖、五处原源和原 provider 前后哈希不变。
两次归档得到相同候选字节；这是归档重放，不声称全组件独立源码重建。

没有执行 Docker 命令、共享重载、重启、数据库或账号写入。封存基线并非本轮
重新观察的共享运行状态，部署前必须重新核对真实服务输入。

## 当前版本验收证据

命令：

```sh
node scripts/prepare-plm-source-fixes-provider.mjs \
  --output .artifacts/plm-source-fixes-provider-<fresh-run>
node scripts/inspect-plm-packaged-source-fixes.mjs \
  --output .artifacts/plm-packaged-source-fixes-<fresh-run>
node --test scripts/tests/prepare-plm-source-fixes-provider.test.mjs \
  scripts/tests/plm-packaged-source-fixes.test.mjs \
  scripts/tests/repair-generated-customer-score-dispatch.test.mjs \
  scripts/tests/repair-generated-fill-search-conds-dispatch.test.mjs
```

第二个检查器绑定下表的确切已封存候选，用既有已审探针分别在原包依赖与
新候选解出的依赖上运行，保持真实 classpath 次序。不添加源码编译目录覆盖。
五个待修复类的加载来源均精确对应各自包内模块；五个类的资源字节核对也通过。

| 原生场景 | 候选结果与旧包负控 |
| --- | --- |
| 映射 GET，21 场景 | 原生 missing-data 404、明确拒绝 403，其余故障 500；旧包缺陷仍返回 500。来源/cause、实参数组、目标单次调用和映射控制保持。 |
| 独立 gateway denial | 旧包 500；候选 403。 |
| 操作者缓存，16 场景 | 候选全部符合期望；旧包仍有 10 个不符，覆盖 tenant/org、缺身份、刷新、reset 和交错线程。目录供应边界受控，不是实际人员目录验收。 |
| 客户评分，4 场景 | 空集/五档等级及两种分派路径，候选均进入 END 返回原 DTO；旧默认路径不返回。公式与输出字段未改变。 |
| 嵌套 DTO，1 场景 | 候选进入 END 返回原 DTO，原生反序列化、嵌套类型、Unicode 和显式 null 通过；旧包不返回。 |

上述 42 个场景均有旧/新包对照。没有完整业务 action 的数据集查询、
真实数据库、HTTP、账号授权或通知投递，不能扩充为业务验收。
相关 Node 回归 11/11 通过，包括实际封存结果及篡改/负控拒绝；`git diff --check`
通过。没有运行全量可能启动依赖的 scripts 测试。

| 私有产物 | SHA-256 |
| --- | --- |
| `.artifacts/plm-source-fixes-provider-20261129-r3/plm-provider.candidate.private.jar` | `8e6a635af635163635f79f293a3b521de48830f5a889e48272fb9b5817a92b94` |
| 同目录 `report.private.json` | `5e605b262c02be4c19bc90b1780bf5d1f26d56da1b89e05fc6edb1eeb134b06b` |
| `.artifacts/plm-packaged-source-fixes-20261129-r1/report.private.json` | `4b4eef08deca47589558c8afd0a0d50f1e0a4b9e996a6e83d3d11a3310c777f3` |

首次构建 r1 因检查器返回字段假定失败，r2 因封存 unzip 文件无执行位失败，
均保留失败回执且没有编译/发布成功声明。r3 在新私有目录复制工具并设置自有副本
权限，原封存输入未改。

## 待决策/阻塞

1. 此候选具体补齐五处源码至发布包的缺口，没有部署。共享 missing-key 500、
   评分空正文、嵌套缺失和上游目录缺项的历史真实回执保持原结果。
2. `FALSE` 不能禁用独立 utility 钩子。MCP 的自有真实持久化预演及其他启动
   钩子的实际写入和恢复范围仍需完成，不能凭旧包字节回滚推断数据已恢复。
3. 上游 UAA create/remove 缓存失效及受限管理员候选尚未集成到本包；它们
   属于不同服务输入，必须各自编译、绑定运行字节和验收。
4. 任何共享转换前重新核对完整模型、配置、挂载、候选和原服务字节，完成恢复
   演练、独占业务窗口及明确的受限操作授权。此工具没有部署或自动重启入口。
