# L01 数值显示单位

检查点：2026-12-02，America/New_York。L01/L02 仍为 PARTIAL。
基于 `plm-web@c0be3903494d1b60bf76f6f7c40cbc88556411cd` 与
`scripts@f4845a92e17876da7613d50a497f2b28953ea15c`，本轮未 commit/push。

## 手册要求

业务中英文与 Unicode 约束要求显示单位可本地化，同时保留字段代码、ID、
权限值、状态值、公式、数值与用户内容。源码存在或测试通过不能代替桌面/
移动端切换、刷新、深链接和真实导出验收；不据本轮关闭语言父项。

## 本地实现观察

扫描全部 3,162 个前端模型，发现 14 个视图中的 17 处 `unitName`：
客户人数 5 处（表单 1、表格列 2、表格行编辑项 2），工作项逾期天数 12 处
（含普通表格、树表格及两个甘特节点类型）。全部声明 `enableUnitName: true`。
权威 `plm/model` 的 33 个 JSON 中另有 39 处定义/展开引用：12 处“人”、
27 处“天”，其中 2 处属于移动端模型；该检查只是源定义观察。

实际消费者读取 form item 的 `model.unitName`、grid editor 的
`editItem.unitName`、grid column 的 `model.unitName` 及 tree/Gantt node column
的单位。NUMBER/TEXTBOX、表格展示/提示、树表格及表格导出直接拼接单位。
本地安装包指向 `ibiz-app-hub` 源码；消费者及 schema 文件只读，哈希留在私有证据。
消费者源码不是本轮已运行的 UI 或已下载导出文件。

`src/locale/model-locale.ts` 先按原逻辑复制/翻译元数据，再仅沿声明的模型集合
处理单位；未将 `unitName` 加入通用 `displayKeys`：

- 视图及布局面板的 `controls`。
- FORM 的 `deformPages` / `deformDetails` 中的 `FORMITEM`。
- GRID/TREEGRID 的 `degridColumns` 中的 `DEFGRIDCOLUMN`。
- GRID/TREEGRID 的 `degridEditItems`，要求存在有类型的 editor。
- GANTT 的 `detreeNodes` / `detreeNodeColumns` 中的字段列。

以上节点还必须有严格布尔值 `enableUnitName: true` 和非空 `appDEFieldId`。
单位使用专用精确映射：“人” -> `\u00a0people`，“天” -> `\u00a0days`；
非断行空格让原有直接拼接消费者产生 `12 people`、`3 days` 的分隔。
词典原有“人” -> `Person` 保持不变，未编辑 `en.json`。
新增单位遍历不进入 records、data、value、defaultValue、userParam 等业务载荷；
即使这些载荷模仿字段/视图结构，其单位仍保持原值。未知、自定义、已英文、
带空格或特殊字符的单位不按拼写猜测翻译。

生成模型没有改写；缓存的中文源模型仍保留原单位。已有
`business-label-locale-20261202.test.mjs` 的中文源模型断言保持有效且文件字节未变。

## 当前版本验收证据

私有目录：`.artifacts/l01-numeric-unit-20261202-r1/`；
脱敏回执：`../records/l01-numeric-unit-20261202.json`。
仅修改 adapter，新增单位测试及本轮独立文档/回执。源码精确差异为 adapter
68 行增加/6 行删除，新增测试 289 行；原始源码补丁为 `implementation.private.patch`。

新增 8 个测试覆盖所有 17 处真实单位、表单/列/行编辑、布局面板入口、天数/
人数、zh/en 变体、从新源模型重新本地化、重复英文处理、输入冻结/不变性、
未知单位、无效 schema/标志/字段绑定及伪装元数据的嵌套业务数据。
原生模型的非显示值、ID、字段代码、脚本和公式逐项保留。

```sh
node --max-old-space-size=256 --test --test-reporter=tap --test-concurrency=1 \
  tools/tests/numeric-unit-locale-20261202.test.mjs \
  tools/tests/business-label-locale-20261202.test.mjs \
  tools/tests/business-label-locale-20261129.test.mjs \
  tools/tests/business-label-locale-followup-20261126.test.mjs \
  tools/tests/interaction-locale-20261129.test.mjs \
  tools/tests/model-locale.test.mjs \
  tools/tests/layout-locale.test.mjs \
  tools/tests/l01-date-format-locale.test.mjs \
  tools/tests/application-title-locale.test.mjs
```

工作区上述测试 70/70 通过，含 adapter 严格类型检查。
私有导出基础提交的源码/既有测试，仅叠加本轮 adapter/新测试，60/60 通过；
工作区多出的 10 项来自既存未提交的 `model-locale.test.mjs`。
本轮 14 个原生模型、adapter、词典和新/旧任务测试在工作区与导出树哈希一致。

同一导出树改用旧 adapter，运行
`--test-name-pattern='^native customer form headcount units localize without editing the source form$'`，
恰有 1 项如预期失败，错误为中文“人”未转换成带分隔的英文单位，退出码 1。
随后只在私有树恢复新 adapter；工作区 adapter 没有回退。

增加布局入口断言时曾错误假定两个客户布局面板都内含 controls，得到
69/70 和 59/60；真实 pickup 视图的 controls 在视图根，默认面板中没有 controls。
已按真实结构修正测试断言，保留两份失败日志，最终 70/70 和 60/60 通过。
没有将失败回执标成通过。

`git diff --check` 与新增文件空白检查无诊断。Node 堆上限 256 MiB，
最终测试最大 RSS 为 348,908 KiB，低于每进程 512 MiB；未安装依赖或运行 JVM。
全部前端模型字节保持原值，前后指纹均为
`92e7442e78c5ffa7e9c0e35b9b9b3364952de5260b962be215a8a04eed602b7f`。

协调者核对了四个当前源码哈希、七份私有证据哈希，以及 70/70、60/60 和
单项旧 adapter 负控的原始 TAP 结论。未发现测试字节漂移，故未重复已有
测试。adapter 与新增测试已单独提交并 push 为 `plm-web@c602a27f`，其他脏
工作区未暂存，共享静态资源未发布。

| 输入/补丁 | SHA-256 |
| --- | --- |
| 旧 adapter | `2a48cc26f03c3b49c24af4efa7222cea3227604aa7b638ea3b3cd601ae4e7f7f` |
| 新 adapter | `b11d78731a45b62f7b0705e5d9557f0b2b0d261c7daa0cce91b84a534cb0ac7b` |
| 新单位测试 | `9ed3fe9b7def8f5befdba570c6a0a4a81b4a693752fb06080051984d033ed8b0` |
| 未修改词典 | `3a95d900172aab88dcc06a65ff309d09ccdf4c1c53e32d93192ad48dbfb4b0ae` |
| 未修改已交付 12 项测试 | `c175922e261149e619ec01b6be809fb5448b25c870fd01726e467ae5331beab5` |
| 精确源码补丁 | `de3b69eb921dccd43b28291a9868a45b1f3b3818edccd56d9e855aa91eae15fa` |

## 待决策/阻塞

未运行浏览器、全量构建、服务、数据库、Docker、授权或网络操作。
尚需绑定实际发布字节，验收桌面/移动界面、布局填充后的显示与提示、刷新/
切换/深链接、实际导出及英文单位宽度。静态单位映射未按数值处理英文单复数。
移动端权威模型的存在不证明移动应用已使用本 adapter 或已经验收。
本轮只补齐已观察的两种单位，不证明其他 L01/L02 文案、动态操作者、
插件、通知和嵌入 IDE 已完成。
