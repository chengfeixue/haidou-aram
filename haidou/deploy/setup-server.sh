#!/usr/bin/env bash
# 在阿里云 ECS 上一次性完成初始化：装 nginx/python3/curl、放好站点配置、开定时同步。
# 用法（先在本地把项目传上去，见 deploy/README.md）：
#   sudo bash /srv/haidou/deploy/setup-server.sh
set -euo pipefail

SITE_DIR=${SITE_DIR:-/var/www/haidou}
CONF=/etc/nginx/conf.d/haidou.conf
HERE=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)

if [[ $(id -u) -ne 0 ]]; then
    echo "请用 root 运行：sudo bash $0" >&2
    exit 1
fi

echo "==> 安装依赖"
if command -v apt-get >/dev/null; then
    export DEBIAN_FRONTEND=noninteractive
    apt-get update -qq
    apt-get install -y -qq nginx python3 curl cron rsync
    systemctl enable --now cron 2>/dev/null || true
elif command -v dnf >/dev/null; then
    dnf install -y -q nginx python3 curl rsync cronie
    systemctl enable --now crond
elif command -v yum >/dev/null; then
    yum install -y -q nginx python3 curl rsync cronie
    systemctl enable --now crond
else
    echo "未能识别的包管理器，请手动安装 nginx、python3 和 curl" >&2
    exit 1
fi

# sync.py 需要 Python 3.9+。Alibaba Cloud Linux 3 自带 3.6，而 dnf 等系统组件依赖它，
# 不能替换 /usr/bin/python3，只能并行装一个高版本（官方源提供 3.8 和 3.11）。
pick_python() {
    for candidate in python3.12 python3.11 python3.10 python3.9 python3; do
        command -v "$candidate" >/dev/null || continue
        if "$candidate" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)' 2>/dev/null; then
            command -v "$candidate"
            return 0
        fi
    done
    return 1
}

PYTHON=$(pick_python || true)
if [[ -z ${PYTHON:-} ]]; then
    echo "==> 系统 python3 低于 3.9，安装并行的 Python 3.11"
    if command -v apt-get >/dev/null; then
        apt-get install -y -qq python3.11
    else
        dnf install -y -q python3.11 || yum install -y -q python3.11
    fi
    PYTHON=$(pick_python || true)
fi
if [[ -z ${PYTHON:-} ]]; then
    echo "找不到 Python 3.9+，请手动安装 python3.11 后重跑" >&2
    exit 1
fi
echo "==> 使用 ${PYTHON} $("$PYTHON" -c 'import sys; print(sys.version.split()[0])')"

echo "==> 准备目录"
mkdir -p "$SITE_DIR/dist/data"

if getenforce 2>/dev/null | grep -qi enforcing; then
    echo "==> SELinux 已启用，给站点目录打上 httpd 可读标签"
    chcon -R -t httpd_sys_content_t "$SITE_DIR/dist" || true
fi

echo "==> 安装 nginx 站点配置"
install -D -m 644 "$HERE/haidou.nginx.conf" "$CONF"
# 关掉发行版自带的默认站点，避免 80 端口抢同一个 server_name
if [[ -e /etc/nginx/sites-enabled/default ]]; then
    rm -f /etc/nginx/sites-enabled/default
fi
if [[ -e /etc/nginx/conf.d/default.conf && $(readlink -f "$CONF") != $(readlink -f /etc/nginx/conf.d/default.conf) ]]; then
    mv /etc/nginx/conf.d/default.conf /etc/nginx/conf.d/default.conf.disabled
fi
# RHEL 系（含 Alibaba Cloud Linux）的默认 server 直接写在 nginx.conf 里，监听 127.0.0.1:80，
# 会和站点的 listen 80 冲突，reload 报 "bind() to 0.0.0.0:80 failed (98: Address already in use)"。
# 这里把默认 server 挪到 8080，让它继续可用但不占 80。
if [[ -f /etc/nginx/nginx.conf ]] && grep -qE '^[[:space:]]*listen[[:space:]]+127\.0\.0\.1:80;' /etc/nginx/nginx.conf; then
    echo "==> 把 nginx 默认 server 从 127.0.0.1:80 挪到 8080"
    cp -a /etc/nginx/nginx.conf "/etc/nginx/nginx.conf.bak.$(date +%Y%m%d%H%M%S)"
    sed -i 's|^        listen       127\.0\.0\.1:80;|        listen       127.0.0.1:8080;|' /etc/nginx/nginx.conf
    sed -i 's|^        listen       \[::1\]:80;|        listen       [::1]:8080;|' /etc/nginx/nginx.conf
fi

echo "==> 打开防火墙（如果启用了 firewalld）"
if command -v firewall-cmd >/dev/null && systemctl is-active --quiet firewalld; then
    firewall-cmd --permanent --add-service=http >/dev/null
    firewall-cmd --permanent --add-service=https >/dev/null
    firewall-cmd --reload >/dev/null
fi

echo "==> 校验并启动 nginx"
nginx -t
systemctl enable --now nginx
systemctl reload nginx

echo "==> 配置每 30 分钟同步一次"
# 启动器放在 /usr/local/bin，不在 rsync 同步的目录里，部署时不会被 --delete 删掉
cat > /usr/local/bin/haidou-sync <<LAUNCHER
#!/bin/sh
if [ "\$1" = "--check" ]; then exec "$PYTHON" -V; fi
exec "$PYTHON" "$SITE_DIR/sync.py" "\$@"
LAUNCHER
chmod 755 /usr/local/bin/haidou-sync

cat > /etc/cron.d/haidou <<CRON
SHELL=/bin/bash
PATH=/usr/local/bin:/usr/bin:/bin
*/30 * * * * root /usr/local/bin/haidou-sync >> $SITE_DIR/sync.log 2>&1
CRON
chmod 644 /etc/cron.d/haidou

echo "==> 首次同步数据"
/usr/local/bin/haidou-sync || echo "首次同步失败，可稍后手动重跑：/usr/local/bin/haidou-sync"

echo
echo "完成。浏览器访问 http://<服务器公网IP>/"
echo "记得在阿里云控制台的安全组放行 80/443 端口。"
