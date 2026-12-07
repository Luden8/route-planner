#!/bin/sh
# Opens the application to phones on the same Wi-Fi, over HTTPS with a certificate of its own.
# Browsers give a page the phone's position only over HTTPS.
#
#   ./scripts/phone.sh              serves https://<address of this computer>:8765
#
# This makes the application reachable by everyone on the network (a login is still needed).
# Ctrl+C closes it. For drivers on mobile data it has to run on a server with a real domain.
set -e
cd "$(dirname "$0")/.."
IP=${IP:-$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)}
[ -n "$IP" ] || { echo "No network address found; give one: IP=192.168.1.5 $0"; exit 1; }
PORT=${PORT:-8765}
TLS=data/tls
mkdir -p "$TLS" && chmod 700 "$TLS"

# A certificate authority that may vouch for addresses of this local network only, so that
# trusting it on a phone cannot be used to pretend to be any web site.
NET="${IP%.*}.0"
if [ ! -f "$TLS/ca.pem" ] || [ "$(cat "$TLS/network" 2>/dev/null)" != "$NET" ]; then
  cat > "$TLS/ca.cnf" <<CNF
[req]
distinguished_name = dn
prompt = no
x509_extensions = ca
[dn]
CN = Route Planner local $NET
[ca]
basicConstraints = critical,CA:TRUE,pathlen:0
keyUsage = critical,keyCertSign,cRLSign
# Each kind of name has to be limited on its own: without the second line, any domain would
# still be accepted. Nothing can ever be inside ".invalid".
nameConstraints = critical,permitted;IP:$NET/255.255.255.0,permitted;DNS:nothing.invalid
CNF
  (umask 077 && openssl req -x509 -newkey rsa:2048 -nodes -days 365 -config "$TLS/ca.cnf" -keyout "$TLS/ca.key" -out "$TLS/ca.pem" 2>/dev/null)
  echo "$NET" > "$TLS/network"
  rm -f "$TLS/server.pem"
  echo "A new certificate authority was made: $PWD/$TLS/ca.pem"
fi
if [ ! -f "$TLS/server.pem" ] || [ "$(cat "$TLS/address" 2>/dev/null)" != "$IP" ]; then
  printf 'basicConstraints = CA:FALSE\nkeyUsage = digitalSignature,keyEncipherment\nextendedKeyUsage = serverAuth\nsubjectAltName = IP:%s\n' "$IP" > "$TLS/server.cnf"
  (umask 077 && openssl req -newkey rsa:2048 -nodes -subj "/CN=$IP" -keyout "$TLS/server.key" -out "$TLS/server.csr" 2>/dev/null)
  openssl x509 -req -in "$TLS/server.csr" -CA "$TLS/ca.pem" -CAkey "$TLS/ca.key" -CAcreateserial -days 365 -extfile "$TLS/server.cnf" -out "$TLS/server.pem" 2>/dev/null
  echo "$IP" > "$TLS/address"
fi

docker compose up -d --wait db
if [ -f data/ready ]; then docker compose --profile roads up -d roads; fi
if [ -f data/tiger-houston.tar.gz ]; then docker compose --profile geocoder up -d geocoder; fi
docker compose --profile solver up -d solver
(cd web && pnpm install --silent && pnpm build >/dev/null)

cat <<TEXT

On the phone, once:
  1. Send it $PWD/$TLS/ca.pem (AirDrop or mail) and install it.
     iPhone: Settings > General > VPN & Device Management, install; then
             Settings > General > About > Certificate Trust Settings, switch it on.
     Android: Settings > Security > Install a certificate > CA certificate.
  2. Open https://$IP:$PORT and log in with the driver's account.
Accounts are made on this computer at https://$IP:$PORT, Team > Accounts.
The first one is admin; its password is in $PWD/data/admin-password.txt.

TEXT
cd server
ADDR="${BIND:-0.0.0.0}:$PORT" WEB_DIR=../web/dist TLS_CERT="../$TLS/server.pem" TLS_KEY="../$TLS/server.key" exec go run ./cmd/api
