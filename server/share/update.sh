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
for f in server.mjs access.mjs revisions.mjs Dockerfile docker-compose.yml nginx.conf; do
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

# the store has no way out to the internet: Cloudflare's sign-in keys come from a file the NUC keeps fresh (README.md)
KEYS=$(docker compose config | awk '$1 == "target:" && $2 == "/keys" { print src } $1 == "source:" { src = $2 }')
if ! grep -q '"kid"' "$KEYS/certs.json" 2>/dev/null || [ -z "$(find "$KEYS/certs.json" -mmin -120)" ]; then
  echo "no fresh Cloudflare keys in $KEYS/certs.json: nothing changed in Docker (see README.md, How it is closed off)"; exit 1
fi

docker compose build
# before the network was closed: it has to be made anew, which needs both containers out of it for a moment
if [ "$(docker network inspect -f '{{.Internal}}' share 2>/dev/null)" = false ]; then
  docker network disconnect share "$NGINX" 2>/dev/null || true
  docker compose down
fi
docker compose up -d
docker inspect -f '{{range $k, $v := .NetworkSettings.Networks}}{{$k}} {{end}}' "$NGINX" | grep -qw share || docker network connect share "$NGINX"
docker exec "$NGINX" nginx -t && docker exec "$NGINX" nginx -s reload
sleep 2
echo "links:     $(curl -fsS https://aerocat.tech/api/share/health)"
# without the Access login in front, the store itself refuses (401); with it, Cloudflare asks to sign in (302)
echo "revisions: HTTP $(curl -s -o /dev/null -w '%{http_code}' https://aerocat.tech/api/rev/me) (302 = Cloudflare login in front, good; 401 = the store refuses, add the Access path)"
# nothing may be reachable from inside the store: the internet, the router, any address of the NUC
targets="1.1.1.1:443 8.8.8.8:53"
router=$(ip -4 route show default | awk '{ print $3; exit }')
[ -z "$router" ] || targets+=" $router:80 $router:53"
for ip in $(hostname -I); do case $ip in *:*) ;; *) targets+=" $ip:22 $ip:80 $ip:443" ;; esac; done
# shellcheck disable=SC2086
out=$(docker exec tubecad_share node -e '
  const net = require("node:net");
  Promise.all(process.argv.slice(1).map(t => new Promise(r => {
    const [host, port] = t.split(":"), s = net.connect({ host, port: +port });
    const end = open => { s.destroy(); r(open ? t : ""); };
    s.setTimeout(3000, () => end(false)); s.on("connect", () => end(true)); s.on("error", e => end(e.code === "ECONNREFUSED"));
  }))).then(a => console.log(a.filter(Boolean).join(" ") || "closed"));' $targets)
echo "way out:   $out"
[ "$out" = closed ] || { echo "the store can get out of its network"; exit 1; }
