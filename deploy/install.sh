#!/usr/bin/env bash
# DOWON 현장관리 — 무료 서버(오라클 클라우드 Always Free 등 우분투) 한 번에 설치
#
#   curl -fsSL https://raw.githubusercontent.com/<계정>/<저장소>/main/deploy/install.sh | sudo REPO=https://github.com/<계정>/<저장소>.git bash
#
# 구글 클라우드 「VM 만들기 → 고급 → 관리 → 자동화(시작 스크립트)」:
#   [ -f /opt/dowon-site/.installed ] || curl -fsSL https://raw.githubusercontent.com/<계정>/<저장소>/main/deploy/install.sh | REPO=https://github.com/<계정>/<저장소>.git bash
# 오라클 「인스턴스 생성 → 고급 옵션 → 초기화 스크립트(cloud-init)」에 붙여 넣어도 됩니다(SSH 접속 불필요):
#   #!/bin/bash
#   curl -fsSL https://raw.githubusercontent.com/<계정>/<저장소>/main/deploy/install.sh | REPO=https://github.com/<계정>/<저장소>.git bash
#
# 하는 일: Node.js 22 · Caddy(무료 https 자동) 설치 → 소스 받기 → 서비스 등록(재부팅해도 자동 시작)
#          → 방화벽 80/443 열기 → https://<서버IP>.sslip.io 주소로 바로 접속
# 다시 실행해도 안전합니다(이미 있으면 업데이트만). 기록·사진은 /var/lib/dowon 에 남고 지우지 않습니다.
set -euo pipefail

REPO="${REPO:-}"
BRANCH="${BRANCH:-main}"
APP=/opt/dowon-site
DATA=/var/lib/dowon
DOMAIN="${DOMAIN:-}"

say() { printf '\n\033[1;34m▶ %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m✗ %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "sudo 로 실행해 주세요 (예: curl ... | sudo REPO=... bash)"
command -v apt-get >/dev/null || die "우분투(또는 데비안) 서버에서 실행해 주세요."
export DEBIAN_FRONTEND=noninteractive
# 서버를 막 만든 직후(cloud-init)에는 자동 업데이트가 apt 를 잡고 있을 수 있어 기다린다
apt-get() { command apt-get -o DPkg::Lock::Timeout=600 "$@"; }

if [ -z "$REPO" ] && [ ! -d "$APP/.git" ]; then die "REPO=https://github.com/<계정>/<저장소>.git 를 앞에 붙여 실행해 주세요."; fi

say "1/7 기본 도구 설치"
apt-get update -y
apt-get install -y curl git ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https

say "2/7 Node.js 22 설치"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
node -e 'const [a,b]=process.versions.node.split(".").map(Number); if (a<22||(a===22&&b<13)) { console.error("Node 22.13 이상이 필요합니다: "+process.version); process.exit(1) }'

say "3/7 Caddy(무료 https) 설치"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

say "4/7 소스 받기"
id -u dowon >/dev/null 2>&1 || useradd --system --home "$DATA" --shell /usr/sbin/nologin dowon
if [ -d "$APP/.git" ]; then
  git -C "$APP" fetch --depth 1 origin "$BRANCH"
  git -C "$APP" reset --hard "origin/$BRANCH"
else
  git clone --depth 1 --branch "$BRANCH" "$REPO" "$APP"
fi
cd "$APP"
systemctl stop dowon 2>/dev/null || true   # 패키지 바꾸는 동안 멈춤
npm ci --omit=dev --no-audit --no-fund
mkdir -p "$DATA"
chown -R dowon:dowon "$DATA"

say "5/7 주소 정하기"
if [ -z "$DOMAIN" ]; then
  IP="$(curl -fsS --max-time 10 https://api.ipify.org || curl -fsS --max-time 10 https://ifconfig.me || true)"
  [ -n "$IP" ] || die "서버 공인 IP를 알아내지 못했습니다. DOMAIN=내도메인 을 붙여 다시 실행해 주세요."
  DOMAIN="${IP//./-}.sslip.io"   # 도메인을 사지 않아도 https 인증서를 받을 수 있는 무료 주소
fi
echo "주소: https://$DOMAIN"

say "6/7 서비스 등록 (재부팅해도 자동 시작)"
cat > /etc/systemd/system/dowon.service <<EOF
[Unit]
Description=DOWON 현장관리
After=network-online.target
Wants=network-online.target

[Service]
WorkingDirectory=$APP
ExecStart=$(command -v node) server/index.js
Environment=NODE_ENV=production PORT=3000 HOST=127.0.0.1 DATA_DIR=$DATA SECURE_COOKIE=1 TRUST_PROXY=loopback TZ=Asia/Seoul PUBLIC_URL=https://$DOMAIN
Restart=always
RestartSec=3
KillSignal=SIGTERM
TimeoutStopSec=20
User=dowon
NoNewPrivileges=true

[Install]
WantedBy=multi-user.target
EOF
cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
	encode zstd gzip
	request_body {
		max_size 30MB
	}
	reverse_proxy 127.0.0.1:3000
}
EOF
# 업데이트 명령: sudo dowon-update
cat > /usr/local/bin/dowon-update <<EOF
#!/usr/bin/env bash
set -euo pipefail
cd $APP
git fetch --depth 1 origin $BRANCH && git reset --hard origin/$BRANCH
# 패키지를 바꾸는 동안 앱이 옛 파일을 읽다가 멈추지 않게 잠깐 멈춘다 (10~20초)
systemctl stop dowon || true
npm ci --omit=dev --no-audit --no-fund
systemctl start dowon
echo "업데이트했습니다: https://$DOMAIN"
EOF
chmod +x /usr/local/bin/dowon-update

say "7/7 방화벽 80·443 열기"
# 오라클 우분투 이미지는 iptables 가 기본으로 막고 있다
# (구글 클라우드 데비안·우분투에는 iptables 가 없거나 막지 않으므로 있을 때만)
if command -v iptables >/dev/null; then
  for p in 80 443; do
    iptables -C INPUT -p tcp -m state --state NEW --dport "$p" -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p tcp -m state --state NEW --dport "$p" -j ACCEPT || true
  done
fi
if command -v netfilter-persistent >/dev/null; then netfilter-persistent save >/dev/null 2>&1 || true; fi
if command -v ufw >/dev/null && ufw status | grep -q active; then ufw allow 80/tcp; ufw allow 443/tcp; fi

systemctl daemon-reload
systemctl enable --now dowon
systemctl restart dowon
systemctl enable caddy >/dev/null 2>&1 || true
systemctl restart caddy

for i in $(seq 1 30); do curl -fsS http://127.0.0.1:3000/api/health >/dev/null 2>&1 && break; sleep 1; done
curl -fsS http://127.0.0.1:3000/api/health >/dev/null || die "앱이 시작되지 않았습니다: journalctl -u dowon -n 50 으로 확인해 주세요."

date > "$APP/.installed"   # 구글 클라우드 시작 스크립트가 재부팅 때마다 다시 설치하지 않게
printf '\n\033[1;32m✓ 설치 끝\033[0m\n'
echo "  주소:   https://$DOMAIN   (https 인증서는 처음 접속 때 1분쯤 걸릴 수 있습니다)"
echo "  처음 열면 「처음 설정」에서 마스터 계정을 만드세요."
echo "  기록·사진: $DATA  (6시간마다 자동 백업: $DATA/backups)"
echo "  업데이트: sudo dowon-update     상태: systemctl status dowon     기록: journalctl -u dowon -f"
