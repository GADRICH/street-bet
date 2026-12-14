#!/usr/bin/env bash
# Pull the latest code, rebuild, restart. Run as the normal (ubuntu) user:  bash /opt/streetbet/deploy/deploy.sh
set -euo pipefail
cd /opt/streetbet
git pull --ff-only

[ -d backend/venv ] || python3 -m venv backend/venv
backend/venv/bin/pip install -q -r backend/requirements.txt

cd frontend
if [ -f package-lock.json ]; then npm ci; else npm install; fi
npm run build
cd ..

sudo rm -rf /var/www/streetbet/*
sudo cp -r frontend/dist/* /var/www/streetbet/
sudo systemctl restart streetbet
sudo nginx -t && sudo systemctl reload nginx

sleep 2
curl -fsS http://127.0.0.1:8000/api/health && echo && echo "Deployed."
