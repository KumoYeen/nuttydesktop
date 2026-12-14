# Nutty Audiobooks desktop (unofficial)

A personal desktop window for [nutty-audiobooks.app](https://nutty-audiobooks.app), with a Spotify-style title bar,
media keys, tray playback, Discord status, themes, and Discord-style automatic updates.
It loads the real site; it is not affiliated with Nutty Audiobooks.

## How updates work
- `boot/boot.js` is the small launcher inside the installed app. On start (and every few hours) it reads
  `updates/latest.json` from this repository, downloads the bundle it names, checks its SHA-256, and installs it into
  `%APPDATA%\Nutty Audiobooks\updates\<version>\`. The newest working version is started; a version that fails to
  start is skipped automatically.
- `core/` is the app itself. That's what updates replace.
- Live updates: while the app is open it checks every hour. If an update only changes page code (`core/page/`),
  themes, assets or the small windows (miniplayer, settings, themes manager), it is switched over in place and the
  book keeps playing. If it touches anything else (`main.js`, preloads, `discord.js`) it waits for a restart and shows
  "Update ready" in Nutty's notifications.

## Publishing an update
1. Change files in `core/` and bump `version` in `core/package.json`.
2. `node tools/make-bundle.js core updates "What changed"`
3. Commit and push. Open apps pick it up within the hour (or on their next start).

Builds: Windows `tools/build-windows.sh`; Mac `node tools/build-mac.mjs` (Apple Silicon + Intel; sign on the Mac with
`codesign --force --deep --sign - "Nutty Audiobooks.app"`). The same update feed serves both.

Changes to `boot/` or a new Electron version need a full download: run `tools/build-windows.sh`, attach the zip to a
GitHub release, and set `"minBoot"` in `updates/latest.json` above the old launcher's `BOOT_VERSION`.
