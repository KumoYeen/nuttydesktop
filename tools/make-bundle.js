// Packs core/ into updates/app-<version>.bundle and writes updates/latest.json.
// Usage: node tools/make-bundle.js [coreDir] [updatesDir] [notes]
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const core = path.resolve(process.argv[2] || 'core'), out = path.resolve(process.argv[3] || 'updates');
const notes = process.argv[4] || '';
const version = JSON.parse(fs.readFileSync(path.join(core, 'package.json'), 'utf8')).version;
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('core/package.json needs a version like 1.4.0');
const files = {};
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full);
    else files[path.relative(core, full).split(path.sep).join('/')] = fs.readFileSync(full).toString('base64');
  }
})(core);
const buf = zlib.gzipSync(Buffer.from(JSON.stringify({ version, files })), { level: 9 });
fs.mkdirSync(out, { recursive: true });
const name = `app-${version}.bundle`;
fs.writeFileSync(path.join(out, name), buf);
const manifest = { version, bundle: name, sha256: crypto.createHash('sha256').update(buf).digest('hex'), minBoot: 1, notes, date: new Date().toISOString().slice(0, 10) };
const prev = (() => { try { return JSON.parse(fs.readFileSync(path.join(out, 'latest.json'), 'utf8')); } catch { return null; } })();
if (prev && prev.page) manifest.page = prev.page;
fs.writeFileSync(path.join(out, 'latest.json'), JSON.stringify(manifest, null, 2) + '\n');
// keep only the newest few bundles in the folder
const old = fs.readdirSync(out).filter((f) => /^app-[\d.]+\.bundle$/.test(f) && f !== name).sort((a, b) => fs.statSync(path.join(out, b)).mtimeMs - fs.statSync(path.join(out, a)).mtimeMs);
for (const f of old.slice(2)) fs.unlinkSync(path.join(out, f));
console.log(`Packed ${Object.keys(files).length} files into ${name} (${buf.length} bytes)`);

// iOS: the app downloads only the shared page features, from a versioned folder so the files always match the manifest
const IOS_FILES = ['page/nd.js', 'page/nd.css', 'themes/spotify-style.css'];
const iosRoot = path.join(out, 'ios');
const iosDir = path.join(iosRoot, version);
fs.rmSync(iosDir, { recursive: true, force: true });
fs.mkdirSync(iosDir, { recursive: true });
const iosEntries = IOS_FILES.map((rel) => {
  let data = fs.readFileSync(path.join(core, rel));
  const flat = rel.split('/').pop();
  // the iOS app reports its own (App Store-style) version; tell the page which features version this is
  if (flat === 'nd.js') data = Buffer.concat([Buffer.from(`window.__ndFeat=${JSON.stringify(version)};\n`), data]);
  fs.writeFileSync(path.join(iosDir, flat), data);
  return { name: flat, path: `ios/${version}/${flat}`, sha256: crypto.createHash('sha256').update(data).digest('hex') };
});
fs.writeFileSync(path.join(out, 'ios.json'), JSON.stringify({ version, files: iosEntries, notes, date: manifest.date }, null, 2) + '\n');
const iosOld = fs.readdirSync(iosRoot).filter((d) => d !== version && /^\d+\.\d+\.\d+$/.test(d)).sort((a, b) => fs.statSync(path.join(iosRoot, b)).mtimeMs - fs.statSync(path.join(iosRoot, a)).mtimeMs);
for (const d of iosOld.slice(1)) fs.rmSync(path.join(iosRoot, d), { recursive: true, force: true });
console.log(`iOS features ${version}: ${iosEntries.map((e) => e.name).join(', ')}`);
