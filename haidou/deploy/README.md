# 自建服务器部署指南（Nginx + Cron）

本项目 H5 端是纯静态站点（约 3 MB），配合仅依赖标准库的 `sync.py`，只需一台普通 Linux 云服务器（Nginx + Python 3.9+ + Cron）即可运行，无需数据库或构建步骤。

## 从零部署到一台新机器

```sh
# 1. 本地推送代码（自动建目录、必要时装 rsync）
SERVER=root@<你的服务器IP> SSH_KEY=~/.ssh/your_key.pem ./deploy/deploy.sh

# 2. 服务器一次性初始化：nginx、Python 3.9+、站点配置、cron
ssh -i ~/.ssh/your_key.pem root@<你的服务器IP> 'bash /var/www/haidou/deploy/setup-server.sh'
```

> 请在云服务器安全组中放行 `80` / `443` 端口（入方向 `0.0.0.0/0`）。

## 日常更新

可将 `SERVER`、`SSH_KEY` 写入本机专用的 `deploy/deploy.env`（已加入 `.gitignore`，不会提交到仓库）：

```sh
cd haidou
./deploy/deploy.sh
```

常用环境变量：
- `SERVER`（必填）：`user@host`
- `SSH_KEY`：SSH 私钥路径（可选）
- `REMOTE_DIR`：远程目录，默认 `/var/www/haidou`
- `FULL=1`：连本地 `dist/data` 快照一起覆盖
- `SYNC=1`：部署后立即在服务器执行一次数据同步
- `RELOAD=1`：同步 `deploy/haidou.nginx.conf` 并重载 Nginx

## 可选：在 H5 站点直接托管 Windows 客户端安装包

默认情况下，H5 的「Windows 客户端」下载页会自动从 GitHub Releases 读取最新安装包。如果你想在自己的服务器提供国内加速直链，只需将构建好的 `.exe` 放入 `/var/www/haidou/dist/downloads/` 并新建 `downloads/latest.json`：

```json
{
  "version": "2.0.0",
  "publishedAt": "2026-12-03T12:00:00Z",
  "setupUrl": "downloads/Haidou-2.0.0-x64-Setup.exe",
  "setupName": "Haidou-2.0.0-x64-Setup.exe",
  "portableUrl": "downloads/Haidou-2.0.0-x64-Portable.exe",
  "portableName": "Haidou-2.0.0-x64-Portable.exe"
}
```

## 手动触发服务端数据同步

```sh
ssh -i ~/.ssh/your_key.pem root@<你的服务器IP> 'su -s /bin/sh -c "cd /var/www/haidou && python3.11 sync.py" haidou'
tail -n 20 /var/log/haidou/sync.log
```

`sync.py` 通过 `fcntl` 文件锁防并发冲突，下载失败时自动保留上一次成功快照。

## 域名与 HTTPS

1. 将域名 A 记录指向你的服务器公网 IP，并在 `deploy/haidou.nginx.conf` 中替换 `server_name`。
2. 推荐使用 Certbot 或云厂商免费 SSL 证书配置 HTTPS（`certbot --nginx -d your-domain.example.com --redirect`）。
