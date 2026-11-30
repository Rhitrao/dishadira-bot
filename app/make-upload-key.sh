#!/usr/bin/env bash
# Ticket 63: makes the Google Play upload key ONCE and stores it in this repository's GitHub secrets, so the "Android app" workflow
# (target: release) can sign the Play bundle. Nothing secret is written into the repository or printed.
# Run it in a GitHub Codespace on this repository (Code → Codespaces → Create), in the terminal:  bash app/make-upload-key.sh
# It keeps a backup copy (the key file and its password) in ~/disha-dira-upload-key/ inside the Codespace: download that folder to your
# own computer, keep it somewhere safe and private, then delete the Codespace.
set -euo pipefail
REPO="${GITHUB_REPOSITORY:-Rhitrao/dishadira-bot}"
OUT="$HOME/disha-dira-upload-key"

command -v keytool >/dev/null || { echo "Java's keytool is missing. Use the default Codespace image, or install a JDK."; exit 1; }
if ! gh secret list -R "$REPO" >/dev/null 2>&1; then
  echo "GitHub needs you to sign in so this can save the secrets. Follow the prompts (choose: GitHub.com, HTTPS, login with a web browser)."
  unset GITHUB_TOKEN
  gh auth login -h github.com -w -s repo
fi
if gh secret list -R "$REPO" | grep -q '^ANDROID_KEYSTORE_B64'; then
  echo "An upload key is already saved in GitHub. Not making another (a new key would not match the one Play knows)."; exit 1
fi

mkdir -p "$OUT" && chmod 700 "$OUT"
PW="$(openssl rand -base64 33 | tr -dc 'A-Za-z0-9' | head -c 32)"
keytool -genkeypair -storetype PKCS12 -keystore "$OUT/upload.jks" -alias upload -keyalg RSA -keysize 4096 -validity 10000 \
  -storepass "$PW" -keypass "$PW" -dname "CN=Shantha Rao, O=Disha Dira, L=Bengaluru, ST=Karnataka, C=IN" >/dev/null 2>&1
printf 'Disha Dira Tarot - Google Play upload key\nFile: upload.jks\nAlias: upload\nPassword: %s\n' "$PW" > "$OUT/README-keep-private.txt"
chmod 600 "$OUT"/*

base64 -w0 "$OUT/upload.jks" | gh secret set ANDROID_KEYSTORE_B64 -R "$REPO"
printf '%s' "$PW" | gh secret set ANDROID_KEYSTORE_PASSWORD -R "$REPO"
printf 'upload' | gh secret set ANDROID_KEY_ALIAS -R "$REPO"
unset PW

echo
echo "Done. The upload key is saved in GitHub (Settings → Secrets and variables → Actions)."
echo "Now: in the Explorer on the left, right-click the folder $OUT → Download, keep it safe, then delete this Codespace."
echo "(If the folder is not shown, run:  code $OUT )"
