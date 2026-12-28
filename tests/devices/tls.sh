#!/usr/bin/env bash
# A certificate of its own for 127.0.0.1 and localhost, for one run of the device checks: tls.sh <new folder>
set -euo pipefail
umask 077
mkdir -p "$1"
cd "$1"
printf '%s\n' '[req]' 'distinguished_name=dn' 'prompt=no' '[dn]' 'CN=OR device checks' '[ca]' 'basicConstraints=critical,CA:TRUE' \
  'keyUsage=critical,keyCertSign' 'subjectKeyIdentifier=hash' '[leaf]' 'basicConstraints=CA:FALSE' 'extendedKeyUsage=serverAuth' \
  'subjectAltName=IP:127.0.0.1,DNS:localhost' > ext.cnf
openssl req -x509 -newkey rsa:2048 -nodes -sha256 -days 2 -config ext.cnf -extensions ca -keyout ca.key -out ca.crt 2> /dev/null
openssl req -newkey rsa:2048 -nodes -sha256 -config ext.cnf -subj '/CN=localhost' -keyout leaf.key -out leaf.csr 2> /dev/null
openssl x509 -req -sha256 -days 2 -in leaf.csr -CA ca.crt -CAkey ca.key -CAcreateserial -extfile ext.cnf -extensions leaf -out leaf.crt 2> /dev/null
