#!/usr/bin/env bash
# Pre-deploy guard for the Bakaloriana web platform.
#
# Run this on the build directory right before committing/pushing a web build:
#
#     ./scripts/predeploy-check.sh .            # the site root you are about to push
#
# It fails (exit 1) when the build still carries a placeholder instead of the
# Firebase web API key. That exact mistake shipped on 2026-12-26: every auth
# call went out with "key=PUT_YOUR_FIREBASE_WEB_API_KEY_HERE", Firebase
# answered 400 API_KEY_INVALID, and the app showed «حصلت مشكلة (400)، جرب تاني»
# to every student trying to sign in.
set -uo pipefail

DIR="${1:-.}"
fail=0

if [ ! -d "$DIR" ]; then
  echo "FAIL: $DIR is not a directory" >&2
  exit 2
fi

say_fail() { printf 'FAIL: %s\n' "$1"; fail=1; }

# 1) Unreplaced placeholders anywhere in the generated JS/HTML/JSON.
for pattern in PUT_YOUR_FIREBASE_WEB_API_KEY_HERE PUT_YOUR_API_KEY YOUR_FIREBASE_API_KEY; do
  hits=$(grep -rl --binary-files=text -F "$pattern" "$DIR" \
           --include='*.js' --include='*.html' --include='*.json' 2>/dev/null || true)
  if [ -n "$hits" ]; then
    say_fail "placeholder $pattern still present in:"
    printf '%s\n' "$hits" | sed 's/^/        /'
  fi
done

# 2) Any remaining PUT_YOUR_* token in the bundle.
hits=$(grep -rl --binary-files=text -E 'PUT_YOUR_[A-Z_]+' "$DIR" \
         --include='*.js' --include='*.html' 2>/dev/null || true)
if [ -n "$hits" ]; then
  say_fail "unreplaced PUT_YOUR_* placeholder in:"
  printf '%s\n' "$hits" | sed 's/^/        /'
fi

# 3) The Firebase client key must actually be compiled in.
if ! grep -rq --binary-files=text -E 'AIza[0-9A-Za-z_-]{30,}' "$DIR" --include='*.js' 2>/dev/null; then
  say_fail "no Firebase API key (AIza...) found in any .js file — the build will not authenticate"
fi

# 4) Basic shape of the build.
for f in index.html main.dart.js version.json; do
  [ -f "$DIR/$f" ] || say_fail "missing $f"
done

if [ "$fail" -ne 0 ]; then
  echo
  echo "Build NOT safe to deploy. Rebuild with the Firebase web API key and re-run this check."
  exit 1
fi

echo "OK: $DIR looks deployable (Firebase key present, no placeholders)."
