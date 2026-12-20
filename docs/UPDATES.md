# Updating OpenWard on the ward server

New versions reach the hospital as finished images. Nobody edits code on the server. The ward server fetches each release itself at night, tries it on a copy of the database first, and keeps it only if it answers. If it doesn't, the previous version comes back. Nothing the nurses wrote is lost on any of these paths.

## How an update goes

`docker/update.sh` runs every night (or when someone runs it):

1. **Fetch.** It pulls `OPENWARD_UPDATE_IMAGE` (for example `ghcr.io/zafiiovskiy/openward:stable`). If that is the version already running, it stops there.
2. **Copy.** It makes a consistent copy of the live database in `data/updates/before-<version>-<time>.db` while OpenWard keeps running.
3. **Trial.** The new version upgrades a *second* copy and stops. If the upgrade fails, nothing has changed and the ward is still on the old version.
4. **Switch.** It starts the new version on the live database and waits up to 3 minutes for `/api/health` to answer with the new version. The ward is offline for the few seconds the switch takes. The app says so at the top and carries on by itself.
5. **Go back if needed.** If the new version doesn't answer, the previous version starts again **on the same database**. This works because migrations only add (see below). Everything written in the meantime stays.
6. **Last resort.** If the previous version doesn't answer either, it puts back the copy from step 2. The database it replaces is moved, not deleted, to `data/updates/failed-<time>/`.

It keeps the last 5 copies. They hold patients' data and stay on the server, inside `data/`, like the database itself.

## Turning it on

In `.env` (see `docker/server.env.example`):

```
OPENWARD_UPDATE_IMAGE=ghcr.io/zafiiovskiy/openward:stable
OPENWARD_UPDATE_TIME=04:00
```

then, once:

```bash
cd ~/openward
git pull   # brings docker/update.sh and the docker-compose.yml that uses openward:current
sudo docker/update.sh --install
```

This adds the systemd timer `openward-update.timer`. Check it with `systemctl list-timers openward-update.timer`. To turn it off, run `sudo systemctl disable --now openward-update.timer`.

## By hand

```bash
docker/update.sh --check                                   # is an update waiting?
sudo docker/update.sh                                      # update now
sudo docker/update.sh ghcr.io/zafiiovskiy/openward:1.4.2   # go to one release (also back to an older one)
```

What happened last is in `data/updates/status`, one line: `updated`, `failed` (the trial upgrade failed; nothing changed), `rolled-back` (back on the previous version, data kept), `restored` (back on the copy from before the update) or `down`, then the version and the time. The full story is in `data/updates/update.log` and `journalctl -u openward-update`.

An installation built from source (`docker compose up -d --build`) keeps working as before; the build becomes `openward:current`.

## If an update fails

- **`failed` or `rolled-back`:** the ward is working on the previous version. Read `update.log`, fix the release, publish a new one. Nothing to do on the server.
- **`restored`:** the ward is working on the copy from before the update. Anything written between the update and the failure is in `data/updates/failed-<time>/openward.db`. Usually that's nothing, because the new version never answered. If something is there, copy it over by hand before the next update.
- **`down`:** OpenWard is not answering. On the server, `docker compose logs openward` says why. Put back a copy by hand: `docker compose stop openward`, move `data/openward.db*` aside, copy a `data/updates/before-*.db` to `data/openward.db`, then `docker compose up -d`. Or start a known good release with `sudo docker/update.sh <image>`.

## Publishing a release

1. Bump `version` in `package.json` and commit.
2. Tag it and push: `git tag v1.4.2 && git push origin v1.4.2`.
3. `.github/workflows/release.yml` runs the checks, builds the image with the version inside, and pushes `ghcr.io/<owner>/openward:1.4.2` and `:stable`.
4. The first time only: on GitHub, open the package's settings and make it public, so ward servers can pull it without a password.

Ward servers following `:stable` take it the next night. To try a release on one ward first, point that ward at the exact version and move `:stable` later.

### Migrations that can be rolled back

The updater relies on one rule: **the previous release still runs on the upgraded database.** So:

- Migrations only add: new tables, new columns, new indexes. Never drop or rename.
- A new column is nullable or has a default, so the previous release can still insert rows without it.
- Don't change what an existing value means. Add a new field instead.

The API follows the same rule for apps and scripts: `/api/health` gives `api`, the contract's version (`API_VERSION` in `server/services/health.ts`), and within it changes only add: new routes, new fields in replies, new optional input. Removing or renaming anything, or changing what a field means, is a new version (see [CLIENTS.md](CLIENTS.md)).

When OpenWard starts on a database that is newer than itself, it says so in the log and runs on it unchanged (`migrate()` in `server/db/client.ts`). `/api/health` shows the running version and the database's last migration.

## Remote access for support

Updates don't need anyone to log in. You need access only to look at a problem: logs, a stuck server. The hospital controls that access:

- **A private network, not an open port.** Install [Tailscale](https://tailscale.com) on the server: `curl -fsSL https://tailscale.com/install.sh | sh`. The hospital's IT owns the Tailscale account and shares only this machine with the developer's device. The connection goes out from the server, so the hospital's firewall stays closed.
- **Off by default.** The hospital's administrator runs `sudo tailscale up` when support is needed and `sudo tailscale down` afterwards. The Tailscale admin console logs who connected and when.
- **Least access.** Use a separate account for support (`openward-support`) with an SSH key, not a password. Docker access is as good as root, so for routine work give it only what it needs through sudo, for example `sudo docker/update.sh` and `sudo journalctl -u openward-update`.
- **A written agreement first.** Remote access can show patients' data, so the hospital and the developer sign a data processing agreement (in Ukraine, under the Law on Personal Data Protection: health data is a special category). It says what may be accessed, when, how it is logged, and what happens to any copy. Settle it before the first installation, not after the first bug.
