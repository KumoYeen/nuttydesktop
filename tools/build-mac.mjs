// Builds the Mac apps (Apple Silicon + Intel) into dist-mac/. Run: npm i --no-save @electron/packager && node tools/build-mac.mjs
// Sign on the Mac afterwards (or with your own Developer ID): codesign --force --deep --sign - "Nutty Audiobooks.app"
import { packager } from '@electron/packager';
import fs from 'fs'; import path from 'path';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const stage = path.join(root, '.cache', 'mac-stage');
fs.rmSync(stage, { recursive: true, force: true }); fs.mkdirSync(stage, { recursive: true });
fs.cpSync(path.join(root, 'core'), path.join(stage, 'core'), { recursive: true });
fs.copyFileSync(path.join(root, 'boot', 'boot.js'), path.join(stage, 'boot.js'));
const version = JSON.parse(fs.readFileSync(path.join(root, 'core', 'package.json'), 'utf8')).version;
fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify({ name: 'nutty-audiobooks-desktop', productName: 'Nutty Audiobooks', version, main: 'boot.js', private: true }));
const out = await packager({
  dir: stage, name: 'Nutty Audiobooks', executableName: 'Nutty Audiobooks', platform: 'darwin', arch: ['arm64', 'x64'],
  electronVersion: process.env.ELECTRON_VERSION || '45.7.0', icon: path.join(root, 'core', 'assets', 'icon.icns'),
  appBundleId: 'app.nutty-audiobooks.desktop', appCategoryType: 'public.app-category.entertainment',
  appVersion: version, buildVersion: version, darwinDarkModeSupport: true, asar: false, prune: false, overwrite: true,
  out: path.join(root, 'dist-mac'),
});
console.log(out.join('\n'));
