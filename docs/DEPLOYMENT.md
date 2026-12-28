# Insent CRM — Hostinger VPS Deployment Guide

Target: Hostinger VPS (Ubuntu 22.04+, 4 vCPU / 8 GB RAM recommended), Docker-based.

## 1. Provision
```bash
ssh root@YOUR_VPS
apt update && apt upgrade -y
# firewall
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw --force enable
# docker
curl -fsSL https://get.docker.com | sh
# fail2ban + unattended upgrades
apt install -y fail2ban unattended-upgrades
```
Point DNS records at the VPS: `A` for `yourdomain.com` and `app. / api. / owner.` subdomains (replace with the real domain once provided by the owner).

## 2. Application
```bash
adduser --disabled-password insent && usermod -aG docker insent
su - insent
git clone <your-repo-url> insent-crm && cd insent-crm   # or scp the project
cp .env.example .env
```

## 3. Secrets — edit `.env`
```bash
# generate each:  openssl rand -hex 32
POSTGRES_PASSWORD=...   APP_DB_PASSWORD=...   OWNER_DB_PASSWORD=...   SYSTEM_DB_PASSWORD=...
JWT_ACCESS_SECRET=...   OWNER_JWT_ACCESS_SECRET=...
APP_ENCRYPTION_KEY=...  AUDIT_HASH_PEPPER=...
# domains
CORS_ORIGINS=https://app.yourdomain.com,https://yourdomain.com,https://owner.yourdomain.com
COOKIE_DOMAIN=.yourdomain.com
COOKIE_SECURE=true
OWNER_IP_ALLOWLIST=            # e.g. 197.35.10.4 or empty
# optional services (blocked until owner provides them):
# OWNER_NOTIFY_EMAIL=  SMTP_URL=  INSTAPAY_*=  AI_PROVIDER=none
```
Also update `docker/nginx/nginx.conf`: replace `yourdomain.com` with the real domain.

## 4. First boot
```bash
docker compose -f docker-compose.prod.yml up -d --build
# migrations + grants + RLS (idempotent)
bash scripts/migrate.sh
# subscription plans (safe, no demo data)
cd packages/db && npx tsx prisma/seed-plans.ts && cd ../..
```
Create the first owner account (one-off):
```bash
docker compose -f docker-compose.prod.yml exec postgres \
  psql -U insent_migrator -d insent -c \
  "INSERT INTO owner_users (id,email,\"fullName\",\"passwordHash\",status) \
   VALUES (gen_random_uuid(),'owner@yourdomain.com','Platform Owner','SET_ARGON2_HASH','ACTIVE');"
```
(`SET_ARGON2_HASH` can be produced with: `node -e "require('@node-rs/argon2').hash('YourStrong#Pass123').then(console.log)"` inside the api container.) On first login the console forces 2FA enrollment.

## 5. TLS certificates
```bash
docker run --rm -p 80:80 -v insent-crm_certbot-webroot:/var/www/certbot \
  certbot/certbot certonly --webroot -w /var/www/certbot \
  -d yourdomain.com -d app.yourdomain.com -d api.yourdomain.com -d owner.yourdomain.com \
  --email OWNER_EMAIL --agree-tos --no-eff-email
docker cp $(docker ps -qf name=certbot):/etc/lets/live/. ./docker/nginx/certs/   # or copy from /etc/letsencrypt on the host
# arrange as fullchain.pem + privkey.pem under docker/nginx/certs/, then:
docker compose -f docker-compose.prod.yml exec nginx nginx -s reload
```
Add a cron: `0 3 * * 1` certbot renew + nginx reload.

## 6. Operations
- **Health**: `curl https://api.yourdomain.com/v1/health` (docker healthchecks restart unhealthy services; `restart: unless-stopped` everywhere).
- **Logs**: `docker compose -f docker-compose.prod.yml logs -f api` (+ owner-api, nginx).
- **Backups**: automatic (backup service, daily 02:30 UTC, GPG if `BACKUP_GPG_RECIPIENT` set). Restore: `bash scripts/restore.sh backups/daily/<file>`.
- **Update**: `git pull && docker compose -f docker-compose.prod.yml up -d --build && bash scripts/migrate.sh`.
- **Scaling note**: single-node by default. When adding API replicas, switch the throttler to Redis storage and keep `insent_app` RLS semantics (they are per-connection safe).

## 7. Local development (no Docker for apps)
```bash
npm install
docker compose -f docker-compose.dev.yml up -d          # postgres + redis
cp .env.example .env   # local values (DATABASE_URL_* to localhost:5432, COOKIE_SECURE=false)
bash scripts/migrate.sh
cd packages/db && npx tsx prisma/seed-plans.ts && npx tsx prisma/seed.ts   # demo data (dev only)
npm run dev:api        # :4000
npm run dev:web        # :3000  (main app)
npm run dev:owner-api  # :4100  +  npm run dev:owner  :3001
npm run dev:site       # :3002
```
- Tests: `npm run test:shared` · `npm -w @insent/api run test:integration` · `npm -w @insent/owner-api run test:integration` (need a disposable test DB — see the runner scripts).
