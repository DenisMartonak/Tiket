#!/usr/bin/env bash
# Builds dist/betting-game.apk, ready to install.
#   scripts/build-apk.sh          the real thing
#   scripts/build-apk.sh --test   allows a local or placeholder server, writes betting-game-test.apk
set -euo pipefail
cd "$(dirname "$0")/.."

home="${BETTING_GAME_HOME:-$HOME/.local/share/betting-game}"
export JAVA_HOME="${BETTING_GAME_JDK:-$home/jdk}"
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
keystore="$home/release.keystore"
password="$home/release.password"
out=dist/betting-game.apk
test_build=false
[ "${1:-}" = "--test" ] && test_build=true && out=dist/betting-game-test.apk

[ -x "$JAVA_HOME/bin/javac" ] || { echo "No JDK in $JAVA_HOME. See the README." >&2; exit 1; }
url=$(sed -n 's/^EXPO_PUBLIC_SUPABASE_URL=//p' app/.env 2>/dev/null || true)
key=$(sed -n 's/^EXPO_PUBLIC_SUPABASE_KEY=//p' app/.env 2>/dev/null || true)
if ! $test_build; then
  case "$url" in https://*) ;; *) echo "app/.env must hold the https address of your Supabase project, not '$url'." >&2; exit 1 ;; esac
  [ -f app/google-services.json ] || echo "Note: app/google-services.json is missing, so this APK will have no notifications." >&2
fi
# The app may hold only the public key. Anything else would let users change points.
case "$key" in
  sb_publishable_*) ;;
  eyJ*) node -e 'const p=JSON.parse(Buffer.from(process.argv[1].split(".")[1],"base64url"));if(p.role!=="anon"){console.error("EXPO_PUBLIC_SUPABASE_KEY is not the public key.");process.exit(1)}' "$key" ;;
  *) echo "EXPO_PUBLIC_SUPABASE_KEY in app/.env must be the publishable (anon) key." >&2; exit 1 ;;
esac

# Every update must be signed with the same key, or phones refuse to install it.
if [ ! -f "$keystore" ]; then
  [ -z "${CI:-}" ] || { echo "No signing key in $home." >&2; exit 1; }
  mkdir -p "$home"
  (umask 077; openssl rand -hex 24 > "$password")
  "$JAVA_HOME/bin/keytool" -genkeypair -keystore "$keystore" -storetype PKCS12 -alias release -keyalg RSA -keysize 4096 \
    -validity 10000 -dname "CN=Betting Game" -storepass:file "$password"
  chmod 600 "$keystore"
  echo "Created a signing key in $home. Back up release.keystore and release.password."
fi

(cd app && npx expo prebuild --platform android --clean --no-install)
# Real phones only (no emulators), on a few cores: compiling on all of them needs over 10 GB of memory.
(cd app/android && taskset -c "${BETTING_GAME_CORES:-0-2}" ./gradlew --no-daemon --max-workers=2 \
  -PreactNativeArchitectures=armeabi-v7a,arm64-v8a assembleRelease)

mkdir -p dist
tools=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1)
"$tools/apksigner" sign --ks "$keystore" --ks-key-alias release --ks-pass "file:$password" \
  --out "$out" app/android/app/build/outputs/apk/release/app-release.apk
"$tools/apksigner" verify "$out"
rm -f "$out.idsig"
echo "Done: $(pwd)/$out"
