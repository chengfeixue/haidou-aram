# 部署到阿里云 ECS

项目是纯静态站点（约 3 MB），加一个只用标准库的 `sync.py`，所以部署就是
**一台 ECS + nginx + cron**，不需要 Docker、数据库或构建步骤。

当前线上环境（本次已部署完成）：

| 项 | 值 |
| --- | --- |
| 实例 | `iZuf67hjv5da6v7qct8xlfz`（华东2 上海，Alibaba Cloud Linux 3.2104，2C2G） |
| 公网 IP | `47.101.35.248` |
| 域名 | `yukuai3355.top`（`www` 未解析） |
| 站点目录 | `/var/www/haidou`，`dist` 由 rsync 覆盖，`dist/data` 由服务器自己更新 |
| 访问地址 | `http://47.101.35.248/`、`http://yukuai3355.top/` |
| 数据同步 | `/etc/cron.d/haidou`，每 30 分钟，以 `haidou` 用户跑 `python3.11 sync.py`，日志 `/var/log/haidou/sync.log` |

## 日常更新（只有一步）

连接信息已经写进 `deploy/deploy.env`（本机专用，已 gitignore），所以命令就是：

```sh
cd ~/Desktop/work/snow/haidou
./deploy/deploy.sh
```

它会做：rsync 同步代码 → 修正属主属权限 → 检查服务器环境 → 打印自检结果
（末尾那行 `自检通过：http://47.101.35.248/ 返回 200`）。

默认只同步代码，`dist/data` 不会被本地快照覆盖（服务器上的数据比本地新）。
改了 nginx 配置后加 `RELOAD=1`：

```sh
RELOAD=1 ./deploy/deploy.sh
```

换服务器或临时换目标时，命令行变量优先级高于 `deploy.env`：

```sh
SERVER=root@1.2.3.4 SSH_KEY=~/Downloads/new.pem ./deploy/deploy.sh
```

## 从零部署一台新机器

```sh
# 1. 本地推代码（自动建目录、必要时装 rsync）
SERVER=root@<公网IP> SSH_KEY=~/.ssh/haidou_deploy ./deploy/deploy.sh

# 2. 服务器一次性初始化：nginx、Python 3.9+、站点配置、cron
ssh -i ~/.ssh/haidou_deploy root@<公网IP> 'bash /var/www/haidou/deploy/setup-server.sh'
```

前提：ECS 安全组放行 80/443（入方向 `0.0.0.0/0`）。阿里云新建实例默认只开 22，
这是「部署完了打不开」最常见的原因。

## 脚本各自做什么

| 文件 | 在哪里跑 | 作用 |
| --- | --- | --- |
| `deploy.sh` | 本地 | `rsync` 同步代码，默认排除 `dist/data`；首次部署缺数据时自动跑一次同步 |
| `setup-server.sh` | 服务器 root | 装依赖（含 Python 3.9+）、写 `/etc/nginx/conf.d/haidou.conf`、处理默认站点占 80、SELinux 打标签、启用 nginx、生成 `/usr/local/bin/haidou-sync` 和 `/etc/cron.d/haidou` |
| `haidou.nginx.conf` | 服务器 | 站点配置：`root /var/www/haidou/dist`、`/data/` 不缓存、静态资源缓存 5 分钟、开 gzip |

`deploy.sh` 的环境变量：

- `SERVER`（必填）`user@host`
- `SSH_KEY` 私钥路径；不加就用 `ssh` 自己的配置或 agent
- `REMOTE_DIR`，默认 `/var/www/haidou`
- `FULL=1` 连本地 `dist/data` 快照一起覆盖
- `SYNC=1` 部署后立刻在服务器跑一次同步
- `RELOAD=1` 把仓库里的 `deploy/haidou.nginx.conf` 同步到服务器 `/etc/nginx/conf.d/` 后 `nginx -t && systemctl reload nginx`

## 数据更新

每 30 分钟由 cron 跑一次，手动触发：

```sh
ssh -i ~/.ssh/haidou_deploy root@47.101.35.248 'su -s /bin/sh -c "cd /var/www/haidou && python3.11 sync.py" haidou'
tail -n 20 /var/log/haidou/sync.log
```

`sync.py` 用 `fcntl` 加锁，cron 和手动同时跑不会冲突；下载失败会保留上一次成功快照，
前端继续显示旧数据并把状态标成「更新失败」，所以它挂了不会把站点弄坏。

> Alibaba Cloud Linux 3 自带 Python 3.6（`dnf` 依赖它，不能替换），所以额外装了
> `python3.11` 跑同步。`setup-server.sh` 会自动检测并安装，`/usr/local/bin/haidou-sync --check`
> 可以看它实际用的解释器。

## 踩过的坑

1. **默认 server 占着 80**：Alinux 的 `/etc/nginx/nginx.conf` 里自带
   `listen 127.0.0.1:80` 的默认 server，站点的 `listen 80` 会绑不上，
   `systemctl reload nginx` 看似成功，实际 error.log 里是
   `bind() to 0.0.0.0:80 failed (98: Address already in use)`，端口列表还是旧的。
   `setup-server.sh` 现在会把这个默认 server 挪到 8080（并备份原文件）。
2. **reload 不生效时先看 `ss -lntp`**：如果监听的还是旧地址，说明配置没被加载，
   别只看 `systemctl reload` 的返回码。
3. **密钥对私钥只下载一次**：阿里云创建密钥对时 `.pem` 只给一次，控制台不再提供下载。
   丢了就用「导入已有公钥」重新绑一把，或者用云助手「发送命令」把公钥追加到
   `/root/.ssh/authorized_keys`。

## 域名和 HTTPS

1. A 记录指向 `47.101.35.248`（`@` 已配好，`www` 需要再加一条）。
2. **中国大陆地域的 ECS 用域名提供 80/443 服务必须先完成 ICP 备案**，否则可能被阻断；
   备案没下来期间用 IP 访问即可。
3. 备案通过后配 HTTPS：阿里云「数字证书管理服务」有免费证书，下载 nginx 格式，
   在 `haidou.nginx.conf` 里加一个 `listen 443 ssl` 的 server 块即可；
   Ubuntu 环境也可以直接 `apt-get install certbot python3-certbot-nginx` 后
   `certbot --nginx -d yukuai3355.top --redirect`。Alinux 需要先装 EPEL 才能拿到 certbot。

## 常见问题

- **打不开**：安全组 80 → 服务器上 `ss -lntp | grep :80` → `curl -I http://127.0.0.1/`，
  三层逐层排查，能快速定位是网络、监听还是配置。
- **403 / 404**：确认 `dist/index.html` 在 `/var/www/haidou/dist/` 下且对 nginx 可读
  （deploy.sh 同步后会 `chmod -R a+rX`）。
- **同步一直失败**：看 `/var/log/haidou/sync.log`。服务器要能访问 `game.gtimg.cn`、
  `raw.communitydragon.org`、`raw.githubusercontent.com`、`ddragon.leagueoflegends.com`。
- **数据没更新但站点正常**：先看 `dist/data/status.json` 里的 `checkedAt` 和 `stats` 字段，
  前端就是按它显示状态的。
