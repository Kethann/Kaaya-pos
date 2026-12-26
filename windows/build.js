/* Builds CafePOS.exe from the Node on this computer (Node's "single executable application").
   Run once on a Windows computer with internet: node windows/build.js   (or npm run build-exe)
   Rebuild only when Node itself should be updated: backend/ and frontend/ are read from the folder, so code changes need no rebuild. */
'use strict';
const fs = require('node:fs'), path = require('node:path'), { execFileSync, execSync } = require('node:child_process');
if (process.platform !== 'win32') { console.error('Build the exe on Windows. On Linux or Mac, use ./start.sh instead.'); process.exit(1); }
const root = path.join(__dirname, '..'), work = path.join(root, 'build'), exe = path.join(root, 'CafePOS.exe');
const blob = path.join(work, 'sea-prep.blob'), cfg = path.join(work, 'sea-config.json');
fs.mkdirSync(work, { recursive: true });
fs.writeFileSync(cfg, JSON.stringify({ main: path.join(__dirname, 'launcher.js'), output: blob, disableExperimentalSEAWarning: true, useSnapshot: false, useCodeCache: false }, null, 2));
const step = t => console.log('\n> ' + t);
step('Packing the launcher'); execFileSync(process.execPath, ['--experimental-sea-config', cfg], { stdio: 'inherit' });
step('Copying Node ' + process.version); fs.rmSync(exe, { force: true }); fs.copyFileSync(process.execPath, exe);
step('Putting the launcher inside CafePOS.exe (downloads the postject tool the first time)');
execSync(`npx --yes postject@1.0.0-alpha.6 "${exe}" NODE_SEA_BLOB "${blob}" --sentinel-fuse NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2`, { stdio: 'inherit', cwd: root });
fs.rmSync(work, { recursive: true, force: true });
console.log(`\nDone: ${exe} (${Math.round(fs.statSync(exe).size / 1048576)} MB). Keep it in this folder and double-click it to start the POS.\n`);
