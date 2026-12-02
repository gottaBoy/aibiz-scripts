# M04：原生 Modeling 五账号前置与双语拒绝修复

检查点：2026-12-02，America/Los_Angeles。M04 保持 OPEN，
B04 保持 PARTIAL，没有父项关闭。

## 手册要求

Data Model/Modeling IDE 是独立能力。PLM 资源中的普通、只读、对象管理员、
非成员和跨组织角色不等同于 Modeling developer、viewer 或中心管理员。
验收需要真实非空根、原生开发者/中心绑定、两根角色权限、双语和视口、
持久化及清理。原生普通账号登录成功不能替代这些门槛。

## 本地实现观察

新增 `probe-native-modeling-readonly-preflight.mjs` 复用五个既有账号及其
已绑定凭据哈希。它使用正常密码登录、原生组织选择及 appdata 身份，
只允许固定本地地址的 GET 和源模型已声明的 POST fetch。它不会发出业务
Create/Update/Delete、分配角色、SQL、重启或换身份重试。一个账号遇到
403/500 即停止，其他账号独立执行。原始失败响应和最多 300 行本轮
Modeling 服务日志仅保留在新建的私有目录中。

`GET http://127.0.0.1:32002/ibizmodeling/appdata` 是现有
`GatewayRestController.getAppData` 的 `/{systemid}/appdata` 入口，系统名
为 Compose 配置的 `ibizmodeling`，与既有 M02 authority runner 相同。
ModelDesign 的业务模型默认通过 Nginx 转发到
`/ibizmodeling/modelapi/`；本轮没有改路径或寻找返回 200 的替代路径。

共同故障发生在 `SystemAccessManagerBase.getPSDevUser`：
原生当前中心/登录名查询没有返回开发者，且没有相应 WXMP 能力，随后
抛出普通异常。Cloud `getAppData` 将其包装成 INTERNALERROR，最终成为 500。
这发生在尝试读取所选模型根之前，不是“尚未选择根”的错误。

最窄候选只把这个“未绑定开发者”的普通异常改为
`SystemRuntimeException(..., Errors.ACCESSDENY)`。消息沿用已有
`LocaleContextHolder` 模式：中文为“当前账号未绑定开发用户”，其他语言
使用英文。它保留原查询、身份和授权值，没有自动注册开发者或赋权。
真实响应处理器沿嵌套 typed cause 返回 403；存储或缓存故障仍为 500。

该源文件包含其他未提交缓存工作。原生测试分别编译当前工作区源码和
仅含这一行拒绝修复的干净 HEAD。后者不包含缓存重写。该单行修改及独占
Java 测试已提交为 `ibiz-service-hub@3b2ac601`；其余缓存工作保持未暂存。

## 当前版本验收证据

最终私有只读回执：
`.artifacts/native-modeling-readonly-preflight-20261202-r3/report.private.json`。

- 5/5 账号正常登录、原生组织/appdata 选择成功，组织和 person ID 匹配。
- 随后 5/5 Modeling appdata 均为 `500 SystemRuntimeException`，业务原因
  为“获取当前用户应用数据发生异常，无法获取当前用户绑定开发用户”。
- 每账号四个请求，共 20 次 HTTP；没有继续查询中心或模型根。
- 同轮有限日志保留了 `getPSDevUser:308 → onGetAppData:194 →
  Cloud getAppData:156/158 → GatewayRestController:45` 的原生调用栈。
- 当前运行、源码及私有凭据输入前后保持不变。正常读取可能产生审计/
  缓存副作用，本轮没有声称全数据库无变化。

独立正对照复用现有 `m02-current-authority-readonly.mjs`：
`.artifacts/m02-current-authority-20261202-preflight-control/report.private.json`。
正常配置账号在同一 Modeling appdata 地址返回 200、1,120 bytes，
只读系统信息也成功。该账号的 UAA 超管标志不是原生开发者/中心管理员
证明；精确开发者查询仍为零，普通 DevOps 拒绝仍被当前服务误报为 500。

候选原生 JVM 回执：
`.artifacts/modeling-bootstrap-denial-20261202-r6/report.private.json`。
当前工作区和已提交的干净 HEAD 各通过 8/8，共 16/16：
缺绑定双语 403、真实 PSDevUserDTO 读入后的字段与非管理员身份保留、
rootless appdata 保留、外层包装保持 typed denial、数据读取/缓存异常和
相同字样的普通异常仍为 500。测试调用真实维护类和响应处理器，但账号/
数据运行时是受控测试输入；它不是部署后的认证 HTTP 验收。
提交前的单行候选比较保留在 r4；当前 runner 兼容 HEAD 已含此修复，
遇到未知或重复拒绝语句仍会停止。该 runner 使用 `run-` 命名，避免普通
测试发现过程隐式启动需要私有依赖的原生验证。

```sh
node --test scripts/tests/probe-native-modeling-readonly-preflight.test.mjs \
  scripts/tests/plm-manual-reference.test.mjs
node scripts/probe-native-modeling-readonly-preflight.mjs \
  --output .artifacts/native-modeling-readonly-preflight-FRESH
node scripts/run-modeling-bootstrap-denial-native.mjs \
  .artifacts/modeling-bootstrap-denial-fresh
node scripts/m02-current-authority-readonly.mjs \
  .artifacts/m02-current-authority-FRESH
```

前两个轻量测试合计 17/17，原生测试 16/16；语法和 scoped
`git diff --check` 通过。回执和来源哈希见脱敏记录
`records/m04-native-bootstrap-preflight-20261202.json`。

## 待决策/阻塞

1. 候选未加载到共享 JVM；当前五账号 appdata 500 仍然存在。
2. 必须通过合法开发者注册/分配流程建立 Modeling 身份及中心/solution
   关联，不能把 PLM 只读成员改名为 Modeling viewer，也不能写 SQL 绕过。
3. typed 403 只修正拒绝语义，不证明 M01/M02/M04 的非空导航、原生 CRUD
   或 48 格角色矩阵。D02 服务字节闭合和受控发布/回滚也仍独立。
4. Data Model、Modeling IDE、MQTT 实时日志与断线恢复仍需各自端到端验收。

本轮未创建/重建 Docker、pull 镜像、重启/重载共享服务、写 SQL、
刷缓存或发布 MQTT 消息。私有原始响应、日志和凭据均不提交。
