# D01/D02 当前源码到运行字节只读审计（2026-11-29）

本轮审查 12 个最低范围组件的当前 source、保留 build receipt、旧 image lock、
当前 bind 输入和已有 served/HTTP 回执。审计只读、离线且有界；没有
Docker create/recreate/pull/start/restart，没有数据库、cache、config 或共享
发布写入，也没有 stage、commit、push。退出码 `2` 表示审计完成但 D01/D02
仍有缺口，不表示发布通过。

## 手册要求

D01 要求完整组件源码、递归依赖、生成输入、编译器和工具链来源及可重复构建。
D02 要求 source -> build -> archive/image -> current mount -> served/HTTP 的逐项
字节绑定。旧镜像 ID、文件存在、HTTP 200、静态资源回执或已通过的局部构建
不能互相替代，也不能把旧锁重新标为当前发布。

## 本地实现观察

工具 `d01-d02-current-byte-audit.mjs` 读取既有
`audit-existing-delivery-closure` 私有回执，重新核对当前 Git HEAD/status，
按组件读取保留 receipt 的 SHA-256，读取旧 Compose image lock/retention，
汇总 40 个 bind 使用点，并用只读 Docker inspect 对照容器名称、镜像 ID、服务
和 configuration hash。挂载目录的逐文件双遍测量沿用既有回执；本轮没有再次
读取超过预算的插件目录。

每个阶段独立标为 `proved`、`missing` 或 `contradictory`。`image=proved` 只
表示当前容器仍匹配 2026-11-13 的保留锁；每个此类行同时带
`retainedObservationOnly` 和 `acceptedAsCurrentRelease=false`。完整报告和
HTTP 原始正文仍留在私有 `.artifacts/`，提交记录只保留白名单字段、文件哈希和
阻塞原因。

## 当前版本验收证据

执行入口：

```sh
node scripts/audit-existing-delivery-closure.mjs \
  --live-docker \
  --output .artifacts/delivery-closeout-20261129-current-byte

node scripts/d01-d02-current-byte-audit.mjs \
  --source-audit .artifacts/delivery-closeout-20261129-current-byte/report.private.json \
  --live-docker \
  --output scripts/records/d01-d02-current-byte-audit-20261129.json
```

前置源码/运行审计退出码为 `2`；本工具退出码为 `2`。两次 Docker 只读快照
均为 12 个 shared runtime，名称、服务、镜像 ID 和 configuration hash 未漂移。
既有回执测得 40 个 bind 使用点，其中 39 个可读、1 个
`plm-web/public/plugins` 因共享预算阻塞。当前 HTTP 等价链没有扩展为写操作。

| Evidence | SHA-256 |
| --- | --- |
| 源码/运行私有回执 `report.private.json` | `692601c7d544ee816224f7a14ef43638c8ec4ec19d30927e39a06169bb399959` |
| 当前审计记录 | `b32680d8fc625b9440b862032cc42fb896bf3734731fe36ccb7776912b6adfa1` |
| 当前审计入口 | `8852a9ab911649e73a90acd6e157fcc93f7cc61f81b39bea68c3f0ecad996e04` |
| 聚焦测试 | `93aa4022a6d9108265db10bf3075d410898c658680b0a70709e9ef83e7694a4d` |
| 旧 Compose image lock | `107fab3d0b09cc83a4b01266e5ab37ca1e2e49cd33611e271475fc7f0081f8ac` |
| image retention | `1fbdfae741005285522557aa9b14cee3e397174b6b6b79e624218067c28f5798` |
| served/plugin 工具 | `8c67431924e5b1ced0186ca443722369aefb6c9b98f3325b462e6a4a8869ee68` |

阶段分类如下；`contradictory` 表示已有证据明确指向另一个输入，`missing`
表示未取得该阶段的当前绑定。

| Component | Source | Build | Image | Mount | HTTP | Chain |
| --- | --- | --- | --- | --- | --- | --- |
| uaa-standalone | proved | contradictory | proved | missing | missing | contradictory |
| task | missing | proved | proved | missing | missing | missing |
| modeling-backend | proved | contradictory | missing | missing | missing | contradictory |
| plm-backend | proved | missing | missing | missing | missing | missing |
| allinone | proved | contradictory | proved | missing | missing | contradictory |
| gateway | proved | contradictory | proved | missing | missing | contradictory |
| plm-frontend | missing | missing | proved | missing | proved | missing |
| modeling-frontend | proved | missing | proved | proved | missing | missing |
| app-framework | missing | missing | proved | missing | missing | missing |
| modeling-plugins | proved | missing | missing | contradictory | missing | contradictory |
| runtime-model | proved | proved | proved | contradictory | missing | contradictory |
| native-cli | proved | proved | missing | missing | missing | missing |

当前来源指纹和 Git 状态绑定在记录的 `components[].stages.source` 中。关键观察：

- `ibiz-service-hub` 当前 revision 为
  `e2c37b7f7cbf0e239931aab6c3fb6a7009c39dea`，dirty，status hash
  `9aa149e9a99110dfa274bf11ba34c19544d327f2e76d79407a892f0eb3fa2e3d`；
  保留 backend receipt 指向 `5ffc8077ebb4c4192f43245d0f5ce5201b91008f`，
  所以 modeling-backend、allinone、gateway 的 build 阶段矛盾。
- `plm/backend` 当前 revision 为
  `8f8a82dc6b8f94033d6128d60856fa64b7f91e34`，dirty，status hash
  `05a4e3b564d294ac8f09a899512d5317f1893d5038c2902f5820156834336915`；
  没有当前 build receipt，plmservice 是无 source provenance 的本地镜像。
- `plm-web` 当前 dirty 且达到 512 MiB 输入预算；其 dist 可测，但
  `public/plugins` 目录未完成测量，既有 HTTP 四格没有把当前 dirty source
  绑定为新构建。
- `modelingweb` 当前 dirty；modeling 前端 dist 的 bind 指纹为
  `0fe9dfc658346b8a7d8065ce151f53fa22d289a4be7a7c4723bfde78ba7dce10`，
  native plugin bind 指向保留的
  `.artifacts/native-model-migration/current-source-20261107-r7/plugins`，
  不是当前 `local-plugins` source。runtime-model 保留 build 虽经独立复验，
  仍没有当前 source -> mount -> HTTP 链。
- UAA 是维护源码，没有 Git revision；当前维护输入指纹为
  `0193ffcc91abdc899d2ee909fc0d303d330402fe859a89ed8ccdfeb9d9514cff`，
  保留 runtime receipt 的 source fingerprint 不同，因此标为矛盾。
- AppHub r10 七包双构建回执仍是封存的“source built twice, not published”；
  当前审计没有把它改写成当前 app-framework -> image -> HTTP 证明。
- Task 和 native-cli 的保留 build receipt 分别绑定
  `2798cec3af49f778b0c72d40f4815d262611d8fa` 与
  `2277d0680777d5d147d912fecab779a6747807eb`，但 Task 当前清单预算耗尽，
  native-cli 没有运行 image/mount/HTTP 入口。

已有 `current-native-api-documentation-20261127-r7` 的 PLM 四格 HTTP 资源回执
均为 `PASS-CURRENT-NATIVE-CELL`，因此 plm-frontend 的 HTTP 阶段记录为
`proved`；它们的 source/build/current mount 全链仍未闭合，不能提升 D02。
runtime-model 的浏览器回执声明 `fixed-fixture-passed-not-native-accepted`，
保留为缺证。

## 待决策/阻塞

### D01

12 个 source 行均有当前观察，但 Task、PLM frontend、AppHub 受输入预算或
生成物范围限制；plm-backend、modeling-frontend、modeling-plugins 没有当前
完整 build receipt；backend 旧 receipt 与当前 revision 矛盾；UAA receipt 与
当前维护指纹矛盾。所有组件仍缺递归第三方依赖、生成输入、编译器/Node/JDK
工具链源码和干净主机重放，所以 D01 继续 blocked。

### D02

8 个运行服务仍匹配旧 image lock，不能被当成新发布。`plm-web/public/plugins`
测量阻塞；modeling plugin/runtime mount 指向 2026-11-07 保留迁移产物；本轮
没有为 12 组件取得当前 source-to-artifact-to-image-to-mount-to-HTTP 的完整
逐字节等价。D02 继续 blocked。

下一步需要新的当前源码构建和独立产物校验，然后在自有隔离运行环境中绑定对应
image、mount、静态/插件 HTTP 字节；不得覆盖本记录或把旧 image lock、历史
HTTP 回执改写为新发布证据。
