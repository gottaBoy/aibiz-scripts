# K01 catalog/source/license 只读审计（2026-11-30）

本轮新增独立审计入口、定向测试和逐 catalog 脱敏回执。K01 保持
`PARTIAL-K01-CLOSURE-BLOCKED`，没有关闭顶层任务。文件日期使用宿主机
UTC+08:00 的 2026-11-30；回执时间保留实际 UTC，可能显示 2026-11-29。

## 手册要求

23 catalog 的源码真实性、安装 revision、递归依赖/许可和宿主前端闭合是独立
平台验收，不由 125 页 PLM 手册学习关闭。检查点为
`ALL-TASKS-20261111.md` 的 K01；来源目录保持
`MARKETPLACE-SOURCE-INVENTORY-20261103.json` 的原始 ID、URL 和状态。
目录的 installed/disabled/not-installed 状态不是安装提交或实际产物证明。

## 本地实现观察

`k01-catalog-source-audit.mjs` 不联网、不安装依赖、不写 Git、不使用 Docker、
数据库或共享服务。它复用固定目录读取器和精确 PF 引用解析器，验证原始目录
两次成功响应的全部 23 个身份、仓库和状态，再检查当前 checkout 元数据。
继承的 `GIT_*` 被移除，禁用可选锁、fsmonitor、hooks、交互凭据和 replace
objects；HEAD、tree、status、index、config 和选定文件在结束前重新核对。

为结束本轮并控制读取范围，本入口只检查已提交路径的存在性以及选定的
LICENSE/NOTICE、POM、package.json、生成配置和全部 PSSYSAPP 变体字节。
`presentTrackedPaths` 仅为路径存在性，不声称全部源文件都已按字节复验。
checkout 所有源字节、完整产物及当前服务字节均未扫描，相关字段明确为 false。
符号链接和选定文件与提交不一致不会计入匹配数。

Maven 使用实际 XML 解析器并拒绝 DOCTYPE，保留 parent、依赖坐标原始版本
表达式、上下文、exclusions、plugins 和 profile/activation 指纹；生成配置
绑定原始字节。逐 catalog 回执提供声明指纹及数量，不输出原始 XML、配置、
错误详情或请求内容。这些声明不是 effective graph、传递源码或递归许可。
模型中没有 PF 引用也不关闭宿主前端门。

11 月 26 日的源码恢复回执必须匹配已审 SHA-256：
`a58d2bfb66711dca4b8689147d73c6c098d541a46daf7ff48ed5500139360332`。
本轮仅重新读取其中选定源码与恢复目录的同名字节，并与回执 SHA-256 比较；
历史全树重建、源码包、上游 refs 和编译没有重执行。不会把历史 HTTPS
观察提升为当前上游认证，也不会把源码包当作原路径 checkout。

## 当前版本验收证据

本轮回执为 `../records/k01-catalog-source-audit-20261130.json`，包含实际 UTC、
scripts HEAD、实现哈希、输入哈希、逐 catalog revision/license/声明指纹和四类门。
实现输入和选定文件读后再次核对；工具与测试的精确哈希见回执 `files`。

| 观察范围 | 本轮结果 |
| --- | --- |
| 原始目录 | 两次 HTTP 200 的历史响应，逐项一致，共 23 项 |
| 当前 checkout 元数据 | 20 项；选定源码与各自精确本地提交匹配 |
| 仅 Git 对象 | 标准逻辑设计器 1 项；原工作树仍未 materialize |
| 原预期路径不可读 | 模型素材、增量同步 2 项；不是任意位置都无源码的证明 |
| 保留源码选定字节 | 逻辑设计器 11 文件、模型素材 9 文件；源码/恢复副本均匹配 |
| PF 引用 | 全部应用变体合并后 27 个不同的精确 name@version；实现闭合未验收 |
| 官方包资源 | 模型透视工具同一上游 revision 的两个本地版本，各重读 LICENSE 与 icon |
| 安装 revision 绑定 | 0 项；23 项全部保持 null，未从本地 HEAD 推断 |
| 四类门 / 顶层关闭 | 23 项均未通过；顶层关闭列表为空 |

逻辑设计器精确 revision 为
`0f82cebe561fadbe617d8b6d49e2a151d8b149ed`；模型素材保留源码为
`9b0ffe7abd675767a14881a3524fde0709b97437`。各自 LICENSE SHA-256 为
`c9d67b28c67d1364c934b0cd9012fb36afa781b1e603a9e6faaab52f32f4dde1`
和 `2a1ff0728c3564f2946715d89c3a079df44e2a3120f119b47017aea4a55302b9`。
这两项原始 MIT 声明未变，不代表法律审查或传递许可验收。

模型透视工具的两个 manifest 仍绑定同一源 revision
`d0ef3450691bf8833b51c40bd97001bd2e8aff6e`，每个声明 2,317 文件。
本轮仅验证收据、manifest 和 LICENSE/icon 资源，不声称重验全部 payload、
重执行原生解析器、原生安装或宿主前端。宿主 catalog/package.json 已绑定；
catalog 仍有两个无 upstreamProductId 的条目，未用标题猜测身份关系。

重复入口：

```sh
node scripts/k01-catalog-source-audit.mjs
node --test scripts/tests/k01-catalog-source-audit.test.mjs \
  scripts/tests/close-owned-marketplace-sources.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
git -C scripts diff --check
```

CLI 通过 stdout 输出脱敏报告，stderr 输出当前 catalog 阶段，正常完成但闭合
阻塞时退出 2。6 项新增负向/真实 Git 测试覆盖目录不一致、伪造验收字段、
Maven profile/exclusion/DOCTYPE、全部应用变体、环境覆盖、index 不变、
对象仓库、链接及缺失输入；配合既有 K01 来源恢复和手册契约运行。
最终定向运行 **22/22 通过，0 失败、0 跳过**，语法检查及 `git diff --check`
通过；未运行完整源码重扫、独立构建、浏览器或原生市场流程。
不运行可能拉起依赖服务的全量 scripts 测试。

## 待决策/阻塞

| 门 | 本轮保留的具体缺口 |
| --- | --- |
| source authenticity | 全部目录缺当前可接受的权威精确来源认证；增量同步仍只有 HTTP 目录来源，revision/LICENSE 未知 |
| installed revision | 缺原生安装事务、精确 revision、关系 ID 和当前产物字节绑定；disabled/not-installed 也不自动计为通过 |
| transitive dependency/license | 缺 Maven effective graph、PF/宿主/生成器递归源码与许可证/NOTICE；根 MIT 和缓存二进制不能代替 |
| host frontend | 缺精确 PF 实现、宿主源码/独立构建、发布/覆盖顺序和当前实际服务资源绑定 |

本工具的门是观察型拒绝门，当前不提供通过任意布尔值或外部 JSON 接受完整
K01 的接口。未知值、对象仓库和历史成功回执均不会自动晋升；补齐真实证据后
仍需单独审查接受条件。本轮未改既有 marketplace 脚本、任务总表或共享运行输入，
未提交原始私有证据。
