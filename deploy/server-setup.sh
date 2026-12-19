#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu VPS for Rihla. Run as root:
#   bash server-setup.sh "<deploy user's public SSH key>"
# Idempotent: safe to run again.
set -euo pipefail
DEPLOY_PUBKEY="${1:?usage: server-setup.sh '<ssh public key for the deploy user>'}"
export DEBIAN_FRONTEND=noninteractive

echo "==> System updates"
apt-get update -q
apt-get -y -q -o Dpkg::Options::=--force-confold upgrade
apt-get -y -q install ca-certificates curl ufw fail2ban unattended-upgrades

echo "==> Docker"
if ! command -v docker >/dev/null; then
  # Docker's official repo; fall back to Ubuntu's own packages if this release isn't listed yet.
  curl -fsSL https://get.docker.com | sh || apt-get -y -q install docker.io docker-compose-v2
fi
systemctl enable --now docker
docker compose version

echo "==> Firewall (SSH, HTTP, HTTPS only)"
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw allow 443/udp
ufw --force enable

echo "==> Deploy user (used by GitHub Actions; can run docker, cannot sudo)"
id deploy >/dev/null 2>&1 || adduser --disabled-password --gecos "" deploy
usermod -aG docker deploy
install -d -m 700 -o deploy -g deploy /home/deploy/.ssh
touch /home/deploy/.ssh/authorized_keys
grep -qxF "$DEPLOY_PUBKEY" /home/deploy/.ssh/authorized_keys || echo "$DEPLOY_PUBKEY" >> /home/deploy/.ssh/authorized_keys
chown deploy:deploy /home/deploy/.ssh/authorized_keys
chmod 600 /home/deploy/.ssh/authorized_keys

echo "==> App folder"
install -d -m 750 -o deploy -g deploy /opt/rihla

echo "==> Automatic security updates and SSH brute-force protection"
systemctl enable --now unattended-upgrades fail2ban

echo "Done."
