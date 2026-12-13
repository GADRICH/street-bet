#!/usr/bin/env bash
# One-time setup for a fresh Ubuntu 24.04 server. After cloning the repo to /opt/streetbet, run:
#   sudo bash /opt/streetbet/deploy/setup-server.sh
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "Run this with sudo."; exit 1; }
APP=/opt/streetbet
[ -d "$APP/deploy" ] || { echo "Clone the repo to $APP first."; exit 1; }

apt-get update -y
apt-get install -y nginx python3-venv python3-pip git sqlite3 curl certbot python3-certbot-nginx
if ! command -v node >/dev/null; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi
command -v aws >/dev/null || snap install aws-cli --classic   # used by the nightly backup

# 1 GB swap so the frontend build fits on a small instance
if [ ! -f /swapfile ]; then
  fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# a locked-down user for the API, and folders for data and the built site
id streetbet >/dev/null 2>&1 || useradd --system --home /var/lib/streetbet --shell /usr/sbin/nologin streetbet
mkdir -p /var/lib/streetbet /var/www/streetbet
chown streetbet:streetbet /var/lib/streetbet && chmod 750 /var/lib/streetbet

# settings file with a fresh random secret (only created once)
if [ ! -f /etc/streetbet.env ]; then
  cat > /etc/streetbet.env <<ENV
STREETBET_ENV=production
SECRET_KEY=$(python3 -c "import secrets; print(secrets.token_hex(32))")
DB_PATH=/var/lib/streetbet/streetbet.db
BEHIND_PROXY=1
BACKUP_BUCKET=CHANGE_ME
ENV
  chmod 600 /etc/streetbet.env
fi

cp "$APP/deploy/streetbet.service" /etc/systemd/system/streetbet.service
systemctl daemon-reload && systemctl enable streetbet

cp "$APP/deploy/nginx.conf" /etc/nginx/sites-available/streetbet
ln -sf /etc/nginx/sites-available/streetbet /etc/nginx/sites-enabled/streetbet
rm -f /etc/nginx/sites-enabled/default

cat > /etc/cron.d/streetbet-backup <<'CRON'
0 2 * * * root bash -c 'set -a; . /etc/streetbet.env; set +a; /opt/streetbet/deploy/backup.sh' >> /var/log/streetbet-backup.log 2>&1
CRON

echo
echo "Server ready. Next: edit /etc/streetbet.env (BACKUP_BUCKET), set your domain in /etc/nginx/sites-available/streetbet,"
echo "then run:  bash /opt/streetbet/deploy/deploy.sh"
