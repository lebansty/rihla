---
name: deploy
description: Ship, watch, debug or roll back Rihla production (demo.rihlatrans.tech) — GitHub Actions CI/CD, GHCR image, Hostinger VPS with Docker Compose and Caddy. Use for "deploy", "is it live", CI failures, server logs, env/secret changes on the server, or rollback.
---

# Deploy and operate production

## How shipping works (pull-based)
Push to `main` → `.github/workflows/ci-cd.yml`:
1. **test**: Postgres service, `npm ci`, migrate, typecheck, lint, seed, unit tests, build, re-seed,
   then the Playwright demo script against `npm start`.
2. **image**: builds the `Dockerfile` (node:26-alpine, `GIT_SHA` build-arg) → `ghcr.io/lebansty/rihla:latest`
   and `:<sha>`.
3. **deploy**: does NOT touch the server. It polls `https://demo.rihlatrans.tech/api/health` (public, no site
   password) until `version` equals the commit sha, for up to 15 min.

The server does the rollout itself: `rihla-autodeploy.timer` (every minute) runs `/opt/rihla/autodeploy.sh` as
`deploy`, which `docker pull`s APP_IMAGE from `.env` and runs `docker compose up -d app` when the image changed.
The server is logged in to GHCR as `deploy` with a read:packages token (stored in `~deploy/.docker/config.json`).
**GitHub runners cannot SSH to this VPS**: Hostinger drops the connection, and the panel firewall is empty. Never
add SSH deploy steps back.

Pull requests run only `test`. Failed tests mean no new image, so nothing deploys. Before pushing, run `/verify`.
Commit and push only when the user asks; each push to main is a production deploy, live about 1 min after the image job.

## Watching a run (no `gh` CLI on this machine)
- Ask the user to check https://github.com/lebansty/rihla/actions, or paste the red annotations.
- `curl -s https://demo.rihlatrans.tech/api/health` shows the live commit.
- Server side: `ssh -i ~/.ssh/rihla_deploy_ci deploy@191.215.57.23 'journalctl -u rihla-autodeploy -n 30 --no-pager'`
  (SSH works from this PC; only GitHub's runners are blocked).

## Server layout (`/opt/rihla`, owned by `deploy`)
- `.env` (mode 600) — APP_URL, SESSION_SECRET, POSTGRES_PASSWORD, R2_*, SMS_PROVIDER + TWILIO_*, APP_IMAGE, … (never TEST_OTP_CODE)
- `Caddyfile` — `demo.rihlatrans.tech`, automatic HTTPS (Let's Encrypt), public (no basic_auth since 2026-12-22),
  `reverse_proxy app:3000 { flush_interval -1 }` (needed for SSE), noindex headers.
- `docker-compose.yml` and `autodeploy.sh` are NOT synced automatically. After changing the repo copies, copy them
  over with `scp -i ~/.ssh/rihla_deploy_ci <file> deploy@191.215.57.23:/opt/rihla/`. The systemd units are
  `/etc/systemd/system/rihla-autodeploy.{service,timer}` (root; sources in `deploy/`).
- Containers: `rihla-db-1` (postgres:16-alpine, volume `pgdata`), `rihla-app-1`, `rihla-caddy-1`.

SSH keys on the dev PC: `~/.ssh/rihla_deploy_ci` → `deploy` (docker group, no sudo);
`~/.ssh/rihla_vps` → `root` (use only for OS-level work; one-time setup script: `deploy/server-setup.sh`).
The old GitHub secrets (VPS_HOST, VPS_USER, VPS_SSH_KEY, VPS_KNOWN_HOSTS) are no longer used.

## Common operations
```bash
S="ssh -i ~/.ssh/rihla_deploy_ci deploy@191.215.57.23"
$S 'cd /opt/rihla && docker compose logs app --tail 80'          # app logs
$S 'cd /opt/rihla && docker compose restart app'                  # restart
$S 'cd /opt/rihla && docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile'   # after Caddyfile edit
$S "sed -E 's/=.*/=…/' /opt/rihla/.env"                            # list env NAMES only, never values
```
- **Change an env value:** edit with `sed -i` over SSH without echoing the value, then
  `docker compose up -d app` (a restart doesn't re-read `env_file`). Never print secrets.
- **Caddyfile is a single-file bind mount.** `sed -i` / editors that replace the file create a new inode the
  container never sees, so `caddy reload` says "config is unchanged". Write in place (`cat new > Caddyfile`) and
  reload, or `docker compose restart caddy`. Always check the hash is 60 chars before writing: an empty hash
  crash-loops Caddy and takes the whole site down.
- **Live smoke test:** `curl -s -o /dev/null -w '%{http_code}' https://demo.rihlatrans.tech/login` → 200.
  Never run the e2e or `npm run seed` against live: the live DB holds real users only (seeding refuses in production).

## Rollback
Preferred: `git revert <bad sha>` and push (a full pipeline run, about 8 min).
Fast: set `APP_IMAGE=ghcr.io/lebansty/rihla:<good sha>` in `/opt/rihla/.env`; within a minute the timer pulls and
starts it, and it stays pinned. Set it back to `:latest` to resume auto-deploys. Migrations don't roll back: if the
bad deploy included a migration, write a forward fix.

## CI gotchas already hit
- Unit tests need seeded data → the seed step runs before `npm test`.
- GitHub → VPS SSH times out (Hostinger filtering), which is why deploys are pull-based.
- Races show on CI but not locally (P2002 inside a transaction → 25P02). See `/money-flow`.
- "Node.js 20 is deprecated" warnings from actions are harmless.
