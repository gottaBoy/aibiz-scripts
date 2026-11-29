# D02 当前源码到运行字节绑定审计（2026-11-30）

本轮新增只读审计 `scripts/d02-current-byte-binding-audit.mjs`，复用
D01 当前交付回执、D03 的阶段分类思路、2026-11-13 image lock/retention
以及既有 served HTTP 回执。审计只读取文件和已留存运行观察；不执行构建、
Docker 生命周期、共享写入、数据库、HTTP 请求或依赖下载。退出码 `2` 表示
审计完成但 D02 仍阻塞。

**手册要求**

D02 的闭包必须逐组件证明
`current source -> current build bytes -> image -> current mount -> served HTTP bytes`。
源码存在、构建回执、保留镜像 ID、挂载目录指纹或 HTTP 200 各自只能证明一个
观察阶段。历史回执和旧 image lock 不能改写成当前发布；空响应或只有状态码的
HTTP 观察也不能作为字节闭包。

**本地实现观察**

工具读取 `.artifacts/delivery-closeout-20261129-current-byte/report.private.json`
并重新计算其文件 SHA-256，读取每个组件的保留 build receipt、image lock、
retention 和现有 HTTP receipt。每个阶段输出 `proved`、`missing` 或
`contradictory`，只在回执显式声明 `currentSourceBuild/currentByteBinding`，
镜像 ID与该当前回执交集，挂载指纹明确绑定当前 source，且 HTTP 具有非空响应
字节哈希和完整当前绑定时，才允许阶段通过。旧镜像仍匹配 lock 时只记录为
`retainedObservationOnly`，不会提升 D02。

输出不保留文件正文、环境变量、账号、容器原始 JSON 或绝对路径。公开投影仅
保留脱敏路径、大小、SHA-256、阶段状态和阻塞原因。工具不会覆盖已有记录。

**当前版本验收证据**

执行：

```sh
node scripts/d02-current-byte-binding-audit.mjs \
  --output scripts/records/d02-current-byte-binding-audit-20261130.json
node --test scripts/tests/d02-current-byte-binding-audit.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
git -C scripts diff --check
```

聚焦测试和 manual-reference 均通过。当前记录：

| 阶段 | proved | missing | contradictory |
| --- | ---: | ---: | ---: |
| source | 9 | 3 | 0 |
| build | 0 | 7 | 5 |
| image | 0 | 12 | 0 |
| mount | 0 | 10 | 2 |
| HTTP | 0 | 12 | 0 |

D02 状态为 `blocked`，12 个组件均没有完整当前字节链。UAA、modeling
backend、allinone、gateway 和 runtime-model 的保留 build receipt 与当前
source commit/fingerprint 矛盾；PLM backend、modeling frontend、AppHub、
modeling plugins、Task 等缺少当前 build 绑定。运行中的 12 个服务仍能匹配
旧 lock，但没有任何组件取得当前 build 到 image 的证明。modeling plugin 和
runtime-model 的挂载指向保留 migration artifact；其余挂载多数只有观察指纹，
没有当前 source 绑定。既有 PLM HTTP 回执含 PASS 状态，但没有把当前 source、
build 和 mount 绑定为非空 served-byte 哈希，因此 HTTP 阶段全部保持缺失。

| Evidence | SHA-256 |
| --- | --- |
| D02 审计记录 | `c8a82b5b9951899ee4547cb2a8b761761819384df2d1ffad02663a92a7237e4c` |
| D02 审计入口 | `0dd8adea0c501d9c8f89ba76bbf86f7cb8048c5601cd2f10daf5564774800fbb` |
| 聚焦测试 | `5bd1977d6af4ad5ae304e074f5d9f2ba66de811bda33849e0e66aae95a7e77b6` |
| manual-reference 测试 | `510a0e74d758c589510985f56c121801009e3b2ad77257ca3acbc986b2da58b0` |
| D01 delivery report | `692601c7d544ee816224f7a14ef43638c8ec4ec19d30927e39a06169bb399959` |
| image lock | `107fab3d0b09cc83a4b01266e5ab37ca1e2e49cd33611e271475fc7f0081f8ac` |
| image retention | `1fbdfae741005285522557aa9b14cee3e397174b6b6b79e624218067c28f5798` |

**待决策/阻塞**

仍需为每个组件生成明确的当前 source build receipt，记录完整输入和输出
指纹，绑定当前 image，再在受控运行环境中核对 mount 和实际 HTTP 非空响应
字节。需要补齐 frontend/plugin overlay、启动复制、命名卷、动态配置和
递归依赖/工具链输入；任何历史回执、旧镜像 ID、HTTP 200 或空数组都不能
关闭这些输入。
