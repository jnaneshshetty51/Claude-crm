# Deploying to production

A single small server running Docker is enough for an internal team. You'll have: **Caddy** (HTTPS, automatic certificates)
→ the **web app** → **PostgreSQL**, plus the optional **WhatsApp worker**. Only ports 80 and 443 are open to the internet.

## What you need before starting
| Need | Notes |
| --- | --- |
| **A Linux server** | Ubuntu 22.04/24.04, 2 vCPU / 4 GB RAM / 40 GB disk is plenty for a team of dozens. Any provider (AWS Lightsail, DigitalOcean, Hetzner, GCP, Azure…). Prefer an Indian region if your team is in India. |
| **A domain name** | e.g. `crm.yourcompany.com`, with a DNS **A record** pointing at the server's public IP. |
| **An SMTP account** *(optional)* | Only to send email from inside the CRM (Gmail/Workspace app password, Zoho, Amazon SES, SendGrid, Brevo…). Without it reps use "Open in mail app". |
| **A phone per WhatsApp rep** *(optional)* | Only for the linked-WhatsApp feature (see docs/OPERATIONS.md for the caveats). |
| **Somewhere for off-server backups** | Another disk/bucket you can copy the nightly dump to. |

No other external API is required. (Optional later: an uptime monitor on `/api/health`, error tracking such as Sentry.)

## 1. Prepare the server (10 minutes)
```bash
# as a sudo user on a fresh Ubuntu server
sudo apt-get update && sudo apt-get -y upgrade
sudo apt-get install -y ca-certificates curl git ufw unattended-upgrades fail2ban
curl -fsSL https://get.docker.com | sudo sh && sudo usermod -aG docker $USER   # then log out and back in
sudo ufw default deny incoming && sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw --force enable
```
Use **SSH keys only** (disable password login in `/etc/ssh/sshd_config`: `PasswordAuthentication no`).

## 2. Get the code and configure
```bash
git clone https://github.com/jnaneshshetty51/Claude-crm.git && cd Claude-crm
git checkout claude/eloquent-hopper-ty9hu9      # or main once you've merged
cp .env.example .env && chmod 600 .env
openssl rand -base64 33     # → SESSION_SECRET
openssl rand -base64 24     # → POSTGRES_PASSWORD
nano .env                   # set DOMAIN, SESSION_SECRET, POSTGRES_PASSWORD, SMTP_* if you have them
```
`.env` is never committed to git. Keep a copy of it in your password manager.

## 3. Start it
```bash
docker compose up -d --build
docker compose ps                     # everything should be "running"/"healthy"
docker compose logs -f app            # "Ready" = good; it refuses to start if the configuration is unsafe
```
The first start applies the database migrations automatically and Caddy obtains the HTTPS certificate (needs ports 80/443 reachable and DNS pointing at the server).

## 4. Create the first administrator
```bash
docker compose exec app npm run admin:create -- "Your Name" you@yourcompany.com "a-strong-temporary-password" "+919876543210"
```
Open `https://your-domain`, sign in, choose your own password. Then go to **Users & access** to add your team and shape their roles,
**Settings** for lead sources and the default country code, and **Templates** for WhatsApp/email messages.
(The demo seed refuses to run in production, so no demo accounts exist.)

## 5. Verify it's really safe and healthy
```bash
node scripts/smoke.mjs https://your-domain      # run from any machine with Node 20+
```
It checks health, HTTPS redirect, HSTS, the Content-Security-Policy, and that nothing is readable without signing in.

## 6. Backups (do this on day one)
```bash
chmod +x scripts/backup.sh
# nightly at 02:00, keep 14 dumps:
( crontab -l 2>/dev/null; echo '0 2 * * * cd ~/Claude-crm && docker compose exec -T db pg_dump -U crm --format=custom crm > ~/backups/crm-$(date +\%Y\%m\%d).dump' ) | crontab -
mkdir -p ~/backups
```
Copy `~/backups` **off the server** (e.g. `rclone`/`rsync` to a bucket or another machine). Also keep the `wa-auth` Docker volume if you use WhatsApp.
**Test a restore once:** `docker compose exec -T db pg_restore -U crm --clean --if-exists -d crm < ~/backups/crm-YYYYMMDD.dump`.

## 7. Updating later
```bash
cd ~/Claude-crm && git pull && docker compose up -d --build     # migrations run automatically; take a backup first
```

## Day-two checklist
- Uptime monitor on `https://your-domain/api/health` (UptimeRobot, Better Stack…) with an alert to your phone.
- Disk space alert (the database and logs grow). Logs rotate automatically (10 MB × 5 files per service).
- Keep the OS patched (`unattended-upgrades` is on) and rebuild the images monthly to pick up base-image fixes.
- Review **Users & access → Access review** and the **Audit log** regularly; deactivate leavers the day they leave.
- Rotate `SESSION_SECRET` only if you suspect compromise — it signs everyone out.

## Troubleshooting
| Symptom | Likely cause |
| --- | --- |
| `app` exits immediately | The startup check refused an unsafe config — read `docker compose logs app` (weak/missing `SESSION_SECRET`, missing `DATABASE_URL`). |
| No HTTPS certificate | DNS doesn't point at the server yet, or ports 80/443 are blocked by a cloud firewall/security group. |
| Can sign in but actions fail with "Invalid Server Actions request" | `DOMAIN` doesn't match the address you're browsing. |
| Sign-in throttling seems per-everyone | `TRUST_PROXY` must be `1` (it is in the compose file) and the app must sit behind Caddy. |
| Email never sends | Check `SMTP_*`; the Admin dashboard shows whether SMTP is configured; some providers need an app password. |
| WhatsApp page says the service is offline | `docker compose ps whatsapp` / `logs whatsapp`. |
