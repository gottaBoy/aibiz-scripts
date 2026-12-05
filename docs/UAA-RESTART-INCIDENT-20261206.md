# 当前UAA日志权限启动故障

检查点：2026-12-06，Asia/Tokyo。只读诊断，没有修复运行容器或触发重启。

## 手册要求

现有镜像/容器不重建、不pull；先验证真实故障和精确恢复输入。
Running=true、旧登录回执、源码测试均不能证明当前认证服务可用。
共享权限/配置修复须绑定原状态与恢复方案，不递归放宽权限或改业务数据。

## 本地实现观察

当前五账号只读复核在连接前检查实际运行元数据，三次均停止于HTTP之前。
最初的历史发布端口假设和随后host网络假设都与当前元数据不符；
前检按真实结果拒绝，未改路由、请求身份、服务配置或账号。

同一个UAA容器连续观察到restartCount760、767、769，启动时间随之变化；
NetworkMode为compose_agent_network，SERVER_PORT32666，
但无宿主机发布端口、网络EndpointID/IP为空。不是已验证的可用认证端点。

进一步对该精确容器只读inspect和最近10分钟/尾120行日志：
2026-12-05T20:43:02.859408023Z启动后的观察为
State.Status=restarting、Restarting=true、ExitCode=1、OOMKilled=false、
restartCount772。日志明确为Logback配置初始化失败，根因为：

```text
java.io.FileNotFoundException: logs/uaa-api.2026-12-06.0.log (Permission denied)
```

这是当前启动故障证据，不宣称已查明日志目录/文件的实际UID/GID、模式、
进程用户或为何变化。是否与日期切换有关尚未证明，未把它写成根因。

## 当前版本验收证据

| 证据 | SHA256 |
| --- | --- |
| 首次端口前检失败，HTTP0 | `92e0ca9fa837351774fc25fb944db141a2bb508e88ab38a140579c949b7e4b7d` |
| host网络假设拒绝，HTTP0 | `89e2da0441ed57bbc38090252b85a23fd524a3056dfab46a547fbc29725351d0` |
| 当前桥接endpoint为空，HTTP0 | `583f03d120b6edfd4738e7bf463e646c7b8fcc7b41e61b83f958af091de78513` |
| 精确UAA状态/私有有限日志诊断 | `91ae571f8fabbbe3f5b3b37d3ac5ebdea0e0a3f2d10fef3c0baa42f1a6094ad2` |

前三次各一个只读inspect、原始退出1，原控制器均退出，无HTTP/账号/业务操作。
诊断另两个只读命令退出0，保留17121日志字节于私有目录，未提交原日志。
诊断控制器PID2362539/start4628874、HWM51920KiB、最终children为空，
其后已确认退出。原生请求/角色验证仍未开始。

## 待决策/阻塞

已分派只读核对Config.User、WorkingDir、日志路径的类型/UID/GID/权限，
准备精确修复与恢复方案；当前没有执行权限变更、服务替换或生命周期操作。
修复后仍需验证稳定启动、真实网络端点、正常登录、五个当前原生self及实际
资源成员/权限，再继续业务生命周期、撤权及副作用验收。全部父项保持原状态。
