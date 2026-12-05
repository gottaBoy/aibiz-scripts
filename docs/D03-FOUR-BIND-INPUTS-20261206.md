# D03四个运行输入缺口的当前实测

检查点：2026-12-06，Asia/Tokyo；实际观察发生在2026-12-05 UTC。
这是四个指定宿主机bind输入的当前观察，不是D03或整栈发布验收。

## 手册要求

镜像锁不冻结挂载代码、JAR、模型、启动脚本及动态输入。
必须区分宿主输入、启动覆盖、容器已加载内容和实际HTTP字节；
保留原失败，不用旧36项加新4项拼成当前40项验收。

## 本地实现观察

原交付审计的40条运行输入中，36条在当时观测成功，4条因共用2GiB预算
耗尽而未测到。本次使用原有`measureRuntimePath`和目录固定助手，
只对这4条使用新的共享2GiB/150000-entry预算，每遍独立计数。
没有修改或扩张一次失败运行的预算。

只执行三个Docker只读命令：读取本地context，随后两次检查精确四个既有
容器的白名单字段。端点为`unix:///var/run/docker.sock`，实际socket为
`/run/docker.sock`；未接触远端、其他容器、Env或完整Config/HostConfig。
名字、compose项目/服务、运行状态、完整锁定镜像ID、bind来源/目的及只读
标志全部匹配，前后ID/启动时间/重启计数/挂载一致。

## 当前版本验收证据

| 服务/目的 | 宿主机来源 | 每遍文件字节 | 文件数 | 总entry |
| --- | --- | ---: | ---: | ---: |
| plmweb `/opt/aibiz/local-plugins` | `plm-web/public/plugins` | 535767182 | 17455 | 22098 |
| plmservice `/usr/local/bin/modeling-readiness.sh` | `scripts/modeling-readiness.sh` | 2346 | 1 | 1 |
| task `/usr/local/bin/task-entrypoint.sh` | `scripts/task-entrypoint.sh` | 7452 | 1 | 1 |
| modelingweb `/opt/aibiz/nginx-local.conf` | `modelingweb/nginx-local.conf` | 19434 | 1 | 1 |

每遍535796414文件字节、17458文件和22101entry，两遍合计1071592828输入
文件字节。完整相对路径、类型、mode/UID/GID、大小/SHA及成员集合均一致，
不只比较总数。插件树包括4643目录entry，不排除Git忽略文件。
四对清单各自逐字节一致；插件清单每份6288070字节。

| 证据 | SHA256 |
| --- | --- |
| 实测报告 | `1e242054a7be7776c92e9bb229e1375427cdf6a475f5bce8c6512eea028db2e8` |
| 机器结果 | `ce384b84f429caaf12bc047db21d940c8470fdac2e5ca94fae768e0a31c69ca5` |
| 结束复核 | `64620929a6ac7796044bb0c7a7b1dd11feead1caa2a64536e28d340587443c78` |
| 原四个预算失败摘要 | `0ca4f9acfddfc5dc9770c79ca2ab1527e00dfbe2bd437fac87b548277ec4648d` |

实测控制器17689.539ms、HWM169296KiB，低于原声明256MiB；
Node堆192MiB、外层90s/自身80s、每Docker命令10s及1MiB输出限制。
三命令均退出0，无信号、超界或重试。结束复核无Docker命令/源输入重读，
验证八份完整清单和原控制器、外层及三个CLI退出；复核进程也已退出。
协调者另核对三份回执、八份清单哈希及六个记录身份退出，没有重读535MiB输入。

## 待决策/阻塞

两遍匹配不是冻结、备份或原子快照。未验证容器内部/已加载/启动复制字节、
有效nginx配置、HTTP服务字节、构建来源等价、动态配置/卷/缓存或业务权限。
特别是PLM启动会复制dist并覆盖本地插件，宿主插件来源不能代替覆盖后内容。
没有共享显式写入、Docker生命周期、服务/网络/数据库/账号操作或父项关闭。
