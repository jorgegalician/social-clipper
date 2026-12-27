#!/bin/bash
# Create the self-signed "Social Clipper" code signing certificate in the login Keychain. This is needed once.
# On another Mac, import the backup described in docs/releasing.md instead.
set -euo pipefail

name="Social Clipper"
keychain="$HOME/Library/Keychains/login.keychain-db"
if security find-certificate -c "$name" "$keychain" >/dev/null 2>&1; then
    echo "The login Keychain already has a '$name' certificate." >&2
    exit 1
fi

umask 077
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cat > "$work/certificate.cnf" <<CONFIG
[req]
distinguished_name = subject
x509_extensions = extensions
prompt = no
[subject]
CN = $name
[extensions]
basicConstraints = critical,CA:false
keyUsage = critical,digitalSignature
extendedKeyUsage = critical,codeSigning
CONFIG
# Homebrew's openssl writes a format that `security import` cannot read.
/usr/bin/openssl req -x509 -newkey rsa:2048 -nodes -days 7300 -config "$work/certificate.cnf" \
    -keyout "$work/key.pem" -out "$work/certificate.pem" 2>/dev/null
password="$(/usr/bin/openssl rand -hex 16)"
/usr/bin/openssl pkcs12 -export -inkey "$work/key.pem" -in "$work/certificate.pem" -name "$name" \
    -out "$work/identity.p12" -passout "pass:$password"
security import "$work/identity.p12" -k "$keychain" -P "$password" -T /usr/bin/codesign >/dev/null
hash="$(/usr/bin/openssl x509 -in "$work/certificate.pem" -noout -fingerprint -sha1 | cut -d= -f2 | tr -d :)"
echo "Created the '$name' certificate. Set certificate=$hash in scripts/signing.sh and back it up."
echo "macOS may ask once to let codesign use its key. Choose Always Allow."
