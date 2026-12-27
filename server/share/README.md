# Short-link store, and the owner's projects

`File ▾ → Share link…` in the CAD packs the design into text (see `cad-share.js`). On
aerocat.tech the app also sends that text here and gets a 10-character id back, so the link is
`https://aerocat.tech/s/<id>`. Elsewhere, or when this store can't be reached, the app gives the
long self-contained link instead.

- `server.mjs`: the store (Node only, no packages). It also keeps the site owner's projects and
  their revisions (`revisions.mjs`, `/api/rev/`, see below). Keeps each design once, named by its SHA-256,
  and only text that unpacks to a Tube Amp CAD design. Limits: 96k characters a design, 100 MB in
  all (`MAX_TEXT`, `MAX_TOTAL`); past that the designs shared longest ago are deleted to make room
  (sharing one again makes it the newest); POSTs only from `ORIGINS`.
- `docker-compose.yml`: runs it on the Docker network `share`, no published port, read-only, with no system
  rights (`cap_drop`, `no-new-privileges`) and no way out of its network (see "How it is closed off").
- `nginx.conf`: the `/s/<id>` redirect, the `/api/share` proxy and a rate limit, to add to the
  site's nginx.

Install on the NUC (the site's compose lists `share` as an external network, so bring the store up
before recreating the site, and don't `docker compose down` it while the site is up):

```sh
mkdir -p ~/tubecad-share && cp server.mjs Dockerfile docker-compose.yml ~/tubecad-share/
cd ~/tubecad-share && mkdir -p data && sudo chown 1000:1000 data && docker compose up -d --build   # needs the keys folder, see below
docker network connect share aerocat_static_web     # or add the network in ~/aerocat/docker-compose.yml
# add nginx.conf's lines to ~/aerocat/nginx.conf, then: docker exec aerocat_static_web nginx -s reload
curl -s https://aerocat.tech/api/share/health
```

## Projects and revisions (owner only)

`File ▾ → Revisions…` in the CAD and the project manager (`projects.html`) keep each project's
revisions here, in `./revisions` (one folder a project: `project.json` and `<n>.json.gz`). Only the
site's owner gets in:

1. **Cloudflare Access** in front of `aerocat.tech/api/rev`: in Zero Trust → Access → Applications,
   edit the Freerouting application (its policy already admits only you) and add a public
   hostname `aerocat.tech` with path `api/rev`; or make a new self-hosted application for that path
   with the same policy.
2. **The store checks the Access token itself** (`access.mjs`): signed by the team's keys
   (`ACCESS_TEAM`, in `docker-compose.yml`), issued by the team, not expired. Optionally, in a
   `.env` file next to `docker-compose.yml`: `ACCESS_AUD=<the application's Audience tag>` and
   `ACCESS_EMAILS=<your e-mail>`. Without `ACCESS_TEAM` everyone is refused, and so is a token that
   names no e-mail (a service's). When Cloudflare's keys cannot be read, the ones read before serve
   for up to a day; without any, the store answers 503, not "sign in".
3. Changes (POST, PATCH, DELETE) only from pages on `ORIGINS`.

Space: links and revisions share `MAX_TOTAL` (100 MB). A new revision makes room by deleting the
oldest links; revisions are never deleted except by you. `MAX_REVISIONS` and `MAX_SHARES` cap each
part (both 100 MB by default, so revisions may take it all). The manager shows what is used.

Deleting a project or a revision moves it to the trash (it keeps its files and its room); the
trash is emptied after `TRASH_DAYS` (30) days, or by hand in the manager. `POST /api/rev/import`
takes a project as `/export` writes it (the manager's Import project…). A file that cannot be read is
named in the log and left where it is: a damaged revision answers "r2 cannot be read" and `/export`
gives the others, with its number in `missing`; a project whose `project.json` is damaged is left out
of the list.

## How it is closed off

The network `share` is an internal Docker network without an address of the NUC in it, holding the store and the
site's nginx only: from inside the store there is no internet, no home network (router, desktop), no NUC and no other
container but nginx. nginx still answers it, as it answers any visitor.

The store therefore cannot fetch Cloudflare's public sign-in keys itself. It reads them (`ACCESS_KEYS_FILE`) from
`~/aerocat/vault-keys/certs.json`, mounted to read only, which the site's `deploy.sh --vault-net` (from cron) fetches
hourly for the MöbiusCAD cloud vault: the same Cloudflare team. If that vault is ever switched off, something else has to
keep the file fresh, or signing in stops within weeks, when Cloudflare changes its keys; `ACCESS_KEYS_DIR` in `.env` names
another folder. Short links do not need the keys.

`update.sh` moves an older, open network over to this one (the store is away for a few seconds), and at the end tries
from inside the container to get out; it fails when it can.

## Backups

The NUC copies the store to the desktop: `~/scripts/tubecad-backup.sh` (from the NUC user's
crontab, 03:20 and 15:20 and after a reboot) writes `tubecad_<time>.tar.gz` and its SHA-256 to
`/mnt/Projects/tubecad-backup/snapshots/` (the desktop's Samba share `Projects`), only when
something changed, and checks that the share is really mounted first. The store's container
cannot see the share. Because the NUC can write to that share, the desktop's own crontab copies
every new archive (checked against its checksum) into `/media/pinkfloyd/Terra/Andrew/tubecad-backup-vault/`,
outside every share, and never deletes there. How to restore, also onto a new NUC:
`README-RESTORE.md` in the backup folder. One project alone can go back through the manager's
Import project… (its folder from an archive).

## Updating the NUC

```sh
curl -fsSL https://raw.githubusercontent.com/kothf/tube-amp-cad/main/server/share/update.sh | bash
```

It fetches the files from `main` into `~/tubecad-share`, makes `revisions/` (owned by uid 1000),
adds the `/api/rev/` block to `~/aerocat/nginx.conf` once (with a backup), rebuilds the container,
reloads nginx and checks both ends, and that the store cannot get out of its network.

Test: `node --test tests/share-server.test.mjs tests/rev-server.test.mjs tests/store-abuse.test.mjs`
(the last one is the store under attack and on bad days: forged tokens, odd addresses, ten writers at
once, a full disk, a crash in the middle of a write, damaged files). The pages on it:
`E2E_PARTS=16 node tests/e2e.mjs`. Never run a load or size test against the live store: past its limit
it deletes the oldest links.
