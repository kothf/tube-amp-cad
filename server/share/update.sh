#!/usr/bin/env bash
# Brings the store in ~/tubecad-share up to date from GitHub (main): the short links and, since
# 3.143.0, the owner's projects and revisions under /api/rev/. Adds the /api/rev/ block to the
# site's nginx once (with a backup), rebuilds the container and checks both ends. Safe to run again.
#   curl -fsSL https://raw.githubusercontent.com/kothf/tube-amp-cad/main/server/share/update.sh | bash
set -euo pipefail
SRC=${SRC:-https://raw.githubusercontent.com/kothf/tube-amp-cad/main/server/share}
DIR=${DIR:-$HOME/tubecad-share}
NGINX_CONF=${NGINX_CONF:-$HOME/aerocat/nginx.conf}
NGINX=${NGINX:-aerocat_static_web}

mkdir -p "$DIR" && cd "$DIR"
for f in server.mjs access.mjs revisions.mjs keys.mjs Dockerfile docker-compose.yml nginx.conf; do
  curl -fsSL "$SRC/$f" -o "$f.new" && mv "$f.new" "$f"
done
# the container runs as uid 1000; projects and revisions live in ./revisions, never deleted by the store
mkdir -p data revisions
if [ "$(stat -c %u revisions)" != 1000 ]; then sudo chown 1000:1000 revisions; fi

if ! grep -q 'location /api/rev/' "$NGINX_CONF"; then
  cp "$NGINX_CONF" "$NGINX_CONF.bak-$(date +%Y%m%d-%H%M%S)"
  # the block from nginx.conf, put in front of the /api/share location
  block=$(sed -n '/^location \/api\/rev\/ {/,/^}/p' nginx.conf | sed 's/^/        /')
  B="$block" awk '!done && /location = \/api\/share \{/ { print ENVIRON["B"]; print ""; done=1 } { print }' "$NGINX_CONF" > "$NGINX_CONF.new"
  grep -q 'location /api/rev/' "$NGINX_CONF.new" || { echo "could not find 'location = /api/share {' in $NGINX_CONF: add nginx.conf's /api/rev/ block by hand"; rm -f "$NGINX_CONF.new"; exit 1; }
  cat "$NGINX_CONF.new" > "$NGINX_CONF" && rm -f "$NGINX_CONF.new"   # same file (inode), so the container's bind mount sees it
  echo "added /api/rev/ to $NGINX_CONF"
fi

# since 3.181.0 an imported project or a release package can be larger than 6 MB
if grep -q 'location /api/rev/' "$NGINX_CONF" && awk '/location \/api\/rev\/ \{/{f=1} f&&/client_max_body_size 6m;/{found=1} f&&/}/{f=0} END{exit !found}' "$NGINX_CONF"; then
  cp "$NGINX_CONF" "$NGINX_CONF.bak-$(date +%Y%m%d-%H%M%S)"
  awk '/location \/api\/rev\/ \{/{f=1} f&&/client_max_body_size 6m;/{sub(/6m/,"48m")} f&&/}/{f=0} {print}' "$NGINX_CONF" > "$NGINX_CONF.new"
  cat "$NGINX_CONF.new" > "$NGINX_CONF" && rm -f "$NGINX_CONF.new"
  echo "/api/rev/ takes up to 48 MB now"
fi

docker compose build
# The store's network is closed (internal) since 2026-12-27. An open one from before is made anew, which takes
# nginx out of it for a moment; the rest of the site stays up. First see that Docker can make the new one.
joined() { docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$NGINX" | grep -qw -- "$1"; }
if docker network inspect share >/dev/null 2>&1 && [ "$(docker network inspect -f '{{.Internal}}' share)" != true ]; then
  docker network create --internal --subnet 10.213.78.0/28 -o com.docker.network.bridge.inhibit_ipv4=true tubecad_try >/dev/null \
    || { echo "Docker cannot make the closed network (is 10.213.78.0/28 in use?); nothing was changed, the old store keeps running"; exit 1; }
  docker network rm tubecad_try >/dev/null
  # whatever happens below, nginx goes back into the network and the store is started again
  trap 'docker compose up -d || true; joined share || docker network connect share "$NGINX" || true' EXIT
  if joined share; then docker network disconnect share "$NGINX"; fi
  docker compose down
  docker network rm share >/dev/null 2>&1 || true      # one made by hand is not taken down by compose
  echo "closing the store's network"
fi
docker compose up -d
joined share || docker network connect share "$NGINX"
trap - EXIT
docker exec "$NGINX" nginx -t </dev/null && docker exec "$NGINX" nginx -s reload </dev/null
sleep 3

# From inside the store, what somebody who broke into it would try: the internet, the router, the NUC. "Refused" counts as open.
router=$(ip -4 route show default 2>/dev/null | awk '{ print $3; exit }' || true)
targets="1.1.1.1:443 8.8.8.8:53"
for p in 53 80 443; do [ -z "$router" ] || targets+=" $router:$p"; done
for ip in $(hostname -I 2>/dev/null | tr ' ' '\n' | grep -v :); do for p in 22 80 443 445 8080 8096; do targets+=" $ip:$p"; done; done
open=$(docker exec tubecad_share node -e '
  const net = require("node:net");
  Promise.all(process.argv.slice(1).map(x => new Promise(r => { const [host, port] = x.split(":"), s = net.connect({ host, port: +port });
    const end = o => { s.destroy(); r(o ? x : ""); }; s.setTimeout(3000, () => end(false)); s.on("connect", () => end(true)).on("error", e => end(e.code === "ECONNREFUSED" || e.code === "ECONNRESET")); })))
    .then(a => console.log(a.filter(Boolean).join(" ")));' $targets </dev/null) || open="the test could not run"
echo "closed off: $([ -z "$open" ] && echo "yes, the store reaches neither the internet nor the home network" || echo "NO: $open")"
keys=no; for _ in 1 2 3 4 5 6 7 8 9 10; do if docker exec tubecad_share test -s /keys/certs.json </dev/null; then keys=yes; break; fi; sleep 1; done
echo "sign-in:    $([ $keys = yes ] && echo "Cloudflare's keys are there" || echo "NO KEYS, so nobody can sign in: see docker logs tubecad_keys")"
echo "links:      $(curl -fsS https://aerocat.tech/api/share/health)"
# without the Access login in front, the store itself refuses (401); with it, Cloudflare asks to sign in (302)
echo "revisions:  HTTP $(curl -s -o /dev/null -w '%{http_code}' https://aerocat.tech/api/rev/me) (302 = Cloudflare login in front, good; 401 = the store refuses, add the Access path)"
