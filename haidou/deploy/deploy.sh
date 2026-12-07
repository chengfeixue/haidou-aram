#!/usr/bin/env bash
# 一条命令把本地 haidou 代码同步到阿里云 ECS。
# 用法：SERVER=root@1.2.3.4 ./deploy/deploy.sh
# 可选环境变量：
#   SSH_KEY=~/Downloads/haixiu.pem  私钥文件（不加就用 ssh 默认配置 / agent）
#   REMOTE_DIR=/var/www/haidou      服务器上的目录
#   FULL=1                          连 dist/data 里的数据快照一起覆盖（默认只传代码，数据留在服务器自更新）
#   SYNC=1                          传完立刻在服务器跑一次同步
#   RELOAD=1                        传完重载 nginx
set -euo pipefail

ROOT=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)

# 命令行传进来的值优先，其次读 deploy/deploy.env 里的默认值
CLI_SERVER=${SERVER:-}
CLI_KEY=${SSH_KEY:-}
CLI_DIR=${REMOTE_DIR:-}
if [[ -f "$ROOT/deploy/deploy.env" ]]; then
    # shellcheck disable=SC1091
    . "$ROOT/deploy/deploy.env"
fi
SERVER=${CLI_SERVER:-${SERVER:-}}
SSH_KEY=${CLI_KEY:-${SSH_KEY:-}}
REMOTE_DIR=${CLI_DIR:-${REMOTE_DIR:-/var/www/haidou}}

if [[ -z $SERVER ]]; then
    cat >&2 <<'USAGE'
用法：SERVER=root@<服务器公网IP> ./deploy/deploy.sh

示例：
  SERVER=root@47.100.1.2 ./deploy/deploy.sh
  SERVER=root@47.100.1.2 SSH_KEY=~/Downloads/key.pem RELOAD=1 ./deploy/deploy.sh
USAGE
    exit 2
fi

SSH_CMD=(ssh -o StrictHostKeyChecking=accept-new)
RSYNC_RSH='ssh -o StrictHostKeyChecking=accept-new'
if [[ -n $SSH_KEY ]]; then
    if [[ ! -f $SSH_KEY ]]; then
        echo "找不到私钥文件：$SSH_KEY" >&2
        exit 1
    fi
    SSH_CMD+=(-i "$SSH_KEY")
    RSYNC_RSH="ssh -i $SSH_KEY -o StrictHostKeyChecking=accept-new"
fi

remote() { "${SSH_CMD[@]}" "$SERVER" "$@"; }

echo "==> 目标 $SERVER:$REMOTE_DIR"
remote "mkdir -p '$REMOTE_DIR/dist/data'" || {
    echo "SSH 连不上或没权限。若用密钥登录，加上 SSH_KEY=/path/to/key.pem" >&2
    exit 1
}

if ! remote "command -v rsync >/dev/null"; then
    echo "==> 服务器缺少 rsync，尝试安装"
    remote "if command -v apt-get >/dev/null; then apt-get install -y -qq rsync; else dnf install -y -q rsync || yum install -y -q rsync; fi" \
        || { echo "安装 rsync 失败，请用 root 登录服务器手动安装后重试" >&2; exit 1; }
fi

RSYNC_OPTS=(-az --delete -e "$RSYNC_RSH"
    --exclude '.git' --exclude '.DS_Store' --exclude '__pycache__'
    --exclude '.sync.lock' --exclude 'sync.log' --exclude 'dist/downloads')
if [[ ${FULL:-0} != 1 ]]; then
    RSYNC_OPTS+=(--exclude 'dist/data')
fi

echo "==> 同步代码"
rsync "${RSYNC_OPTS[@]}" "$ROOT/" "$SERVER:$REMOTE_DIR/"

# 本地 rsync -a 会把本机 uid/gid 带到服务器（比如 501/games），这里统一归位：
# 代码归 root；dist/data 和锁文件保持原属主（通常是 haidou），否则定时同步会写不进去。
OWNER=$(remote "stat -c '%U:%G' '$REMOTE_DIR/dist/data' 2>/dev/null" || true)
[[ -z ${OWNER:-} ]] && OWNER=root:root
remote "chown -R root:root '$REMOTE_DIR' && chown -R '$OWNER' '$REMOTE_DIR/dist/data' '$REMOTE_DIR/.sync.lock' 2>/dev/null || true
chmod -R a+rX '$REMOTE_DIR'"

echo "==> 检查服务器环境"
remote "missing=''
for cmd in nginx curl; do command -v \$cmd >/dev/null || missing=\"\$missing \$cmd\"; done
if [ -n \"\${missing}\" ]; then echo \"缺少：\${missing}（请先执行 sudo bash $REMOTE_DIR/deploy/setup-server.sh）\"; else echo 'nginx 和 curl 就绪'; fi
if [ -x /usr/local/bin/haidou-sync ]; then echo \"同步器就绪：\$(/usr/local/bin/haidou-sync --check)\"; elif [ -f /etc/cron.d/haidou ]; then echo '定时同步已就绪（/etc/cron.d/haidou）'; else echo '同步器还没装（setup-server.sh 会生成 /usr/local/bin/haidou-sync）'; fi"

if [[ ${SYNC:-0} == 1 ]] || ! remote "test -s '$REMOTE_DIR/dist/data/status.json'"; then
    if remote "test -x /usr/local/bin/haidou-sync"; then
        echo "==> 服务器还没有数据，运行首次同步（可能需要一两分钟）"
        remote "/usr/local/bin/haidou-sync" || echo "同步失败，可稍后手动重跑：/usr/local/bin/haidou-sync"
    else
        echo "==> 服务器还没初始化，跳过首次同步（先跑 setup-server.sh）"
    fi
fi

if [[ ${RELOAD:-0} == 1 ]]; then
    echo "==> 同步 nginx 配置并重载"
    remote "cp '$REMOTE_DIR/deploy/haidou.nginx.conf' /etc/nginx/conf.d/haidou.conf && nginx -t && systemctl reload nginx"
fi

HOST=${SERVER#*@}
echo
if command -v curl >/dev/null; then
    CODE=$(curl -sS -m 8 -o /dev/null -w '%{http_code}' "http://$HOST/" 2>/dev/null || echo 000)
    if [[ $CODE == 200 ]]; then
        echo "自检通过：http://$HOST/ 返回 200"
    else
        echo "自检：http://$HOST/ 返回 $CODE（首次部署需先跑 deploy/setup-server.sh）" >&2
    fi
else
    echo "完成。访问 http://$HOST/"
fi
