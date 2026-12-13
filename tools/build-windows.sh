#!/usr/bin/env bash
# Builds the full Windows download (Electron + boot + core) as Nutty-Audiobooks-Windows.zip.
# Needs: node, unzip, zip, curl. Usage: tools/build-windows.sh [electron-version]
set -euo pipefail
cd "$(dirname "$0")/.."
EV="${1:-45.7.0}"
mkdir -p .cache dist
[ -f ".cache/electron-$EV-win.zip" ] || curl -sL -o ".cache/electron-$EV-win.zip" "https://github.com/electron/electron/releases/download/v$EV/electron-v$EV-win32-x64.zip"
rm -rf "dist/Nutty Audiobooks" && mkdir -p "dist/Nutty Audiobooks"
unzip -q ".cache/electron-$EV-win.zip" -d "dist/Nutty Audiobooks"
mv "dist/Nutty Audiobooks/electron.exe" "dist/Nutty Audiobooks/Nutty Audiobooks.exe"
rm -f "dist/Nutty Audiobooks/resources/default_app.asar"
mkdir -p "dist/Nutty Audiobooks/resources/app"
cp boot/boot.js boot/package.json "dist/Nutty Audiobooks/resources/app/"
cp -r core "dist/Nutty Audiobooks/resources/app/core"
cp "READ ME.txt" "dist/Nutty Audiobooks/"
[ -d node_modules/resedit ] || npm i --no-save resedit pe-library >/dev/null
node tools/seticon.js "dist/Nutty Audiobooks/Nutty Audiobooks.exe" core/assets/icon.ico
(cd dist && rm -f Nutty-Audiobooks-Windows.zip && zip -qr -9 Nutty-Audiobooks-Windows.zip "Nutty Audiobooks")
echo "Built dist/Nutty-Audiobooks-Windows.zip"
