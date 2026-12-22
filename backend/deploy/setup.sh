#!/usr/bin/env bash
# THE BOX MADE READY, AND SHUT (2026-12-11) — run ON the box, as root, from a copy of this folder; safe to run again
# (every step looks before it writes; the settings file and its admin secret are never overwritten):
#
#   scp -r backend/deploy ubuntu@box:/tmp/btr && ssh ubuntu@box 'sudo DOMAIN=play.example.com bash /tmp/btr/setup.sh; rm -rf /tmp/btr'
#
# NOTHING STAYS ON THE BOX BUT WHAT RUNS (the user, 2026-12-11): the copy in /tmp is deleted by that line; no source,
# no documents, no clone of the repository — the binary, the ground's three files, the settings, the two btr- scripts.
#
#   DOMAIN=name          the box's name (its A record on this box): Caddy gets the certificate, 80 and 443 open.
#                        Unset: no Caddy, 80 and 443 stay shut — the server waits on the loopback for it.
#   DEPLOY_PUBKEY='ssh-ed25519 …'   the pipeline's key (GitHub's secret BOX_SSH_KEY is its private half): the `deploy`
#                        user answers to it and to nothing else, through btr-receive only.
#   SSH_LOCK=0           leave SSH's password logins as they are (default: keys only — refused if the admin has no key
#                        on the box yet, so it can't lock you out)
#   ADMIN_USER=ubuntu    who administers the box by SSH
#   SSH_PORT2=2222       SSH answers here as well as on 22: some networks (the user's WiFi, 2026-12-11) block 22 going out
#
# WHAT IS OPEN AFTERWARDS, and nothing else (ufw: everything in denied but these):
#   22, 2222/tcp  SSH — keys only, no root, only ADMIN_USER and deploy; fail2ban bans an address that keeps failing
#   80, 443/tcp  Caddy (with DOMAIN): the certificate's challenge and https / wss → the server on 127.0.0.1:5280
#   5290/udp   the poses (WebRTC data channel — src/udp.rs), straight to the server
# The server itself (5280) listens on the loopback only; the database is a file; nothing else listens.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "setup.sh: run it with sudo" >&2; exit 1; }
HERE=$(cd "$(dirname "$0")" && pwd)
DOMAIN=${DOMAIN:-}
DEPLOY_PUBKEY=${DEPLOY_PUBKEY:-}
SSH_LOCK=${SSH_LOCK:-1}
ADMIN_USER=${ADMIN_USER:-${SUDO_USER:-ubuntu}}
SSH_PORT2=${SSH_PORT2:-2222}
PUBLIC_IP=${PUBLIC_IP:-$(ip -4 route get 1.1.1.1 | awk '{for (i = 1; i < NF; i++) if ($i == "src") print $(i + 1)}')}
D=/srv/beyondtheridge
say() { printf '\n== %s\n' "$*"; }
export DEBIAN_FRONTEND=noninteractive

say "packages"
apt-get update -qq
apt-get install -y -qq ufw fail2ban unattended-upgrades curl ca-certificates >/dev/null

say "the firewall: everything in denied but SSH, the poses' UDP port$([ -n "$DOMAIN" ] && echo ', 80 and 443')"
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw limit 22/tcp comment 'ssh (6 tries in 30 s an address)' >/dev/null
ufw limit "$SSH_PORT2"/tcp comment 'ssh too — networks that block 22 (6 tries in 30 s an address)' >/dev/null
ufw allow 5290/udp comment 'the poses (WebRTC)' >/dev/null
if [ -n "$DOMAIN" ]; then
  ufw allow 80/tcp comment 'caddy: the certificate, → https' >/dev/null
  ufw allow 443/tcp comment 'caddy: https / wss' >/dev/null
fi
ufw --force enable >/dev/null

say "updates: the security ones install themselves"
cat >/etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
EOF
systemctl enable --now unattended-upgrades >/dev/null 2>&1 || true

say "fail2ban on SSH"
cat >/etc/fail2ban/jail.d/beyondtheridge.local <<'EOF'
[sshd]
enabled = true
port = 22,SSH_PORT2
backend = systemd
maxretry = 4
findtime = 10m
bantime = 1h
EOF
sed -i "s/SSH_PORT2/$SSH_PORT2/" /etc/fail2ban/jail.d/beyondtheridge.local
systemctl enable fail2ban >/dev/null 2>&1 || true
systemctl restart fail2ban

say "swap (2 GB, if the box has none)"
if [ "$(swapon --noheadings | wc -l)" = 0 ] && [ ! -e /swapfile ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
  echo 'vm.swappiness=10' >/etc/sysctl.d/60-beyondtheridge.conf && sysctl -q --system
fi
swapon --show || true

say "the server's user and folders (the binary and the maps root's — the server can write its data/ only)"
id beyondtheridge >/dev/null 2>&1 || useradd --system --home "$D" --shell /usr/sbin/nologin beyondtheridge
install -d -o root -g root -m 755 "$D" "$D/maps" "$D/maps/valley"
install -d -o beyondtheridge -g beyondtheridge -m 750 "$D/data" "$D/data/backups"

say "the settings (/etc/beyondtheridge.env)"
if [ ! -f /etc/beyondtheridge.env ]; then
  sed -e "s|^OVERHILL_ADMIN=.*|OVERHILL_ADMIN=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')|" \
    -e "s|^OVERHILL_UDP_PUBLIC=.*|OVERHILL_UDP_PUBLIC=$PUBLIC_IP:5290|" \
    "$HERE/beyondtheridge.env.example" >/etc/beyondtheridge.env
  echo "written: a new admin secret, the poses offered at $PUBLIC_IP:5290"
else
  echo "kept as it is"
fi
chown root:beyondtheridge /etc/beyondtheridge.env
chmod 640 /etc/beyondtheridge.env

say "the service"
install -m 644 "$HERE/beyondtheridge.service" /etc/systemd/system/beyondtheridge.service
systemctl daemon-reload
systemctl enable beyondtheridge >/dev/null 2>&1
if [ -x "$D/overhill-server" ]; then systemctl is-active beyondtheridge || systemctl start beyondtheridge; else echo "(no binary yet: the first deploy starts it)"; fi

say "the pipeline's door: the deploy user (no shell of its own — btr-receive, three words)"
install -m 755 -o root -g root "$HERE/btr-install" /usr/local/sbin/btr-install
install -m 755 -o root -g root "$HERE/btr-receive" /usr/local/bin/btr-receive
id deploy >/dev/null 2>&1 || useradd --create-home --shell /bin/bash deploy
passwd -l deploy >/dev/null
cat >/etc/sudoers.d/beyondtheridge-deploy.tmp <<'EOF'
deploy ALL=(root) NOPASSWD: /usr/local/sbin/btr-install server, /usr/local/sbin/btr-install maps
EOF
visudo -cf /etc/sudoers.d/beyondtheridge-deploy.tmp >/dev/null
chmod 440 /etc/sudoers.d/beyondtheridge-deploy.tmp
mv -f /etc/sudoers.d/beyondtheridge-deploy.tmp /etc/sudoers.d/beyondtheridge-deploy
install -d -o deploy -g deploy -m 700 /home/deploy/.ssh
if [ -n "$DEPLOY_PUBKEY" ]; then
  case "$DEPLOY_PUBKEY" in ssh-ed25519\ * | ssh-rsa\ * | ecdsa-sha2-*\ *) ;; *) echo "DEPLOY_PUBKEY is not a public key" >&2; exit 1 ;; esac
  printf 'command="/usr/local/bin/btr-receive",restrict %s\n' "$DEPLOY_PUBKEY" >/home/deploy/.ssh/authorized_keys
  chown deploy:deploy /home/deploy/.ssh/authorized_keys
  chmod 600 /home/deploy/.ssh/authorized_keys
  echo "the pipeline's key is in"
else
  echo "(no DEPLOY_PUBKEY given: the deploy user answers to nobody yet)"
fi

say "SSH on 22 and $SSH_PORT2"
# (a Port line replaces the default 22, so both are named; Ubuntu's ssh.socket takes its ports from this at daemon-reload)
printf 'Port 22\nPort %s\n' "$SSH_PORT2" >/etc/ssh/sshd_config.d/01-beyondtheridge-ports.conf
if sshd -t; then
  systemctl daemon-reload
  if systemctl is-enabled --quiet ssh.socket 2>/dev/null; then systemctl restart ssh.socket; else systemctl restart ssh; fi
else
  rm -f /etc/ssh/sshd_config.d/01-beyondtheridge-ports.conf
  echo "sshd refused the second port — SSH on 22 only" >&2
fi

say "SSH: keys only, no root"
if [ "$SSH_LOCK" = 1 ]; then
  keys="$(getent passwd "$ADMIN_USER" | cut -d: -f6)/.ssh/authorized_keys"
  if [ -s "$keys" ] && grep -qE '^(ssh-|ecdsa-|sk-)' "$keys"; then
    # (00-: sshd takes the FIRST value it reads, and cloud-init's 50- file may say passwords are fine)
    cat >/etc/ssh/sshd_config.d/00-beyondtheridge.conf <<EOF
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
PermitRootLogin no
PermitEmptyPasswords no
AllowUsers $ADMIN_USER deploy
MaxAuthTries 3
LoginGraceTime 20
X11Forwarding no
AllowAgentForwarding no
EOF
    if sshd -t; then
      systemctl reload ssh 2>/dev/null || systemctl restart ssh
      sshd -T 2>/dev/null | grep -E '^(passwordauthentication|permitrootlogin|kbdinteractiveauthentication|allowusers) ' || true
    else
      rm -f /etc/ssh/sshd_config.d/00-beyondtheridge.conf
      echo "sshd refused the settings — taken out again, SSH as it was" >&2
    fi
  else
    echo "NOT DONE: $ADMIN_USER has no key in $keys — add one, sign in with it, then run this again" >&2
  fi
else
  echo "(SSH_LOCK=0: left as it is)"
fi

if [ -n "$DOMAIN" ]; then
  say "Caddy for $DOMAIN (https / wss → 127.0.0.1:5280)"
  # (Caddy's own repository: Ubuntu's package — 2.6.2 on 26.04 — is older than the Caddyfile's `stream_timeout`, 2.7)
  if [ ! -f /etc/apt/sources.list.d/caddy-stable.list ]; then
    apt-get install -y -qq gnupg debian-keyring debian-archive-keyring apt-transport-https >/dev/null
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' >/etc/apt/sources.list.d/caddy-stable.list
    chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg /etc/apt/sources.list.d/caddy-stable.list
    apt-get update -qq
  fi
  apt-get install -y -qq caddy >/dev/null
  caddy version
  install -d -o caddy -g caddy /var/log/caddy
  sed "s|play\.example\.com|$DOMAIN|" "$HERE/Caddyfile" >/etc/caddy/Caddyfile.new
  # (`adapt`, not `validate`: as root that one would open the log file itself, and Caddy's own user could not write it)
  if caddy adapt --adapter caddyfile --config /etc/caddy/Caddyfile.new >/dev/null 2>&1; then
    mv -f /etc/caddy/Caddyfile.new /etc/caddy/Caddyfile
    # (started again whatever ends it: the package's own unit has no Restart= — the door shut till someone looked)
    install -d /etc/systemd/system/caddy.service.d
    printf '[Unit]\nStartLimitIntervalSec=0\n[Service]\nRestart=always\nRestartSec=2\n' >/etc/systemd/system/caddy.service.d/restart.conf
    systemctl daemon-reload
    systemctl enable caddy >/dev/null 2>&1
    systemctl reload caddy 2>/dev/null || systemctl restart caddy
  else
    caddy adapt --adapter caddyfile --config /etc/caddy/Caddyfile.new >/dev/null || true
    echo "the Caddyfile does not parse — Caddy left as it was" >&2
  fi
else
  say "no DOMAIN: no Caddy, 80 and 443 shut"
fi

say "WHAT LISTENS, and what the firewall lets in"
ss -tulpnH | awk '{print $1, $5, $7}' | sort -u
ufw status verbose
