#!/bin/sh
# Publishes the app in this folder as "Mecoster Test", a separate app to try on phones.
# It holds only the built app: code and songs.json, never audio.
set -eu
cd "$(dirname "$0")/.."

repo=mecoster-test
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

npm run typecheck
npm test
git clone --quiet "$(git remote get-url origin | sed "s/music-timeline/$repo/")" "$work/repo"
APP_BASE="/$repo/" APP_NAME="Mecoster Test" npx vite build app --outDir "$work/build" --emptyOutDir

if find "$work/build" -type f | grep -iE '\.(m4a|mp3|wav|flac|aac|ogg|aiff?|zip)$'; then
  echo "Audio must never be published." >&2
  exit 1
fi

cd "$work/repo"
git checkout --quiet -B main
git rm -rq --ignore-unmatch .
cp -R "$work/build/." .
touch .nojekyll
git add -A
if git diff --cached --quiet; then
  echo "The test app is already up to date."
  exit 0
fi
git -c user.name="$(git -C "$OLDPWD" config user.name)" -c user.email="$(git -C "$OLDPWD" config user.email)" \
  commit --quiet -m "Test version from $(git -C "$OLDPWD" rev-parse --short HEAD)"
git push --quiet origin main
echo "Published. In about a minute: https://manuelmfelix.github.io/$repo/"
