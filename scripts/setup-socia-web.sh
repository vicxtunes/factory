#!/usr/bin/env bash
# One-time server setup for socia.amingltd.com — the Socia web build, served as
# a static site by Nginx (SPA fallback), with a Let's Encrypt certificate.
#
# Run this ONCE, after the DNS A record (socia.amingltd.com -> 46.101.15.110)
# exists. Afterwards, publish new builds with Socia/scripts/deploy-web.sh.
#
#   scripts/setup-socia-web.sh
#
# Runs over `ssh aming`. Certificates renew with the others (certbot.timer).
set -euo pipefail

domain="socia.amingltd.com"
ip_expected="46.101.15.110"
app="socia-web"
site="/etc/nginx/sites-available/$app"
enabled="/etc/nginx/sites-enabled/$app"

ip="$(dig +short A "$domain" | tail -n1)"
if [[ "$ip" != "$ip_expected" ]]; then
  echo "$domain points to '${ip:-nothing}', not $ip_expected — add the DNS A record first (or wait for it to propagate)." >&2
  exit 1
fi

# 0. Somewhere to serve from (empty until the first deploy-web.sh run).
#    /var/www is world-traversable, so Nginx (www-data) can read the build —
#    no permission change to the owner-only /srv/aming tree.
ssh aming "mkdir -p /var/www/$app/releases"

# 1. Port 80 only, to answer Let's Encrypt's check and redirect to HTTPS.
ssh aming "cat > '$site' <<CONF
# Socia web (static Flutter build). setup-socia-web.sh / deploy-web.sh.
server {
    listen 80;
    listen [::]:80;
    server_name $domain;
    location /.well-known/acme-challenge/ { root /var/www/html; }
    location / { return 301 https://\\\$host\\\$request_uri; }
}
CONF
ln -sf '$site' '$enabled' && nginx -t && systemctl reload nginx"

# 2. The certificate (same certbot account as Aming's other domains).
ssh aming "certbot certonly --webroot -w /var/www/html -d '$domain' --non-interactive --keep-until-expiring"

# 3. HTTPS serving the static build, with SPA fallback to index.html.
ssh aming "cat >> '$site' <<CONF

server {
    listen 443 ssl http2;
    listen [::]:443 ssl http2;
    server_name $domain;
    ssl_certificate /etc/letsencrypt/live/$domain/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$domain/privkey.pem;
    access_log /var/log/nginx/aming.log aming;

    root /var/www/$app/current;
    index index.html;

    # Flutter web is a single-page app: unknown paths fall back to index.html.
    location / { try_files \\\$uri \\\$uri/ /index.html; }
}
CONF
nginx -t && systemctl reload nginx"

echo "$domain is set up. Now publish the build: Socia/scripts/deploy-web.sh"
