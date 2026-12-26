/* CafePOS.exe: starts the POS on the counter computer without installing Node, and opens it in the browser.
   The exe carries Node inside it and runs backend/ and frontend/ from its own folder, so keep it in the cafe-pos folder.
     CafePOS.exe                 start the POS
     CafePOS.exe --demo          start with sample orders
     CafePOS.exe --cloud-check   check the online copy settings (docs/ONLINE.md)
     CafePOS.exe --no-browser    start without opening the browser */
'use strict';
const path = require('node:path'), fs = require('node:fs'), { createRequire } = require('node:module'), { spawn, spawnSync } = require('node:child_process');
let isSea = false; try { isSea = require('node:sea').isSea(); } catch { /* older Node: not an exe */ }
const DIR = isSea ? path.dirname(process.execPath) : path.join(__dirname, '..');
const PORT = Number(process.env.PORT || 4300), has = f => process.argv.includes(f);

// The built-in database prints an "experimental" note on every start. It is not a problem: hide only that note.
process.removeAllListeners('warning');
process.on('warning', w => { if (w.name !== 'ExperimentalWarning') console.warn(`${w.name}: ${w.message}`); });

const hold = () => { if (process.stdin.isTTY || isSea) spawnSync('cmd.exe', ['/c', 'pause'], { stdio: 'inherit' }); };
process.on('exit', code => { if (code) { console.log('\n  The POS stopped because of the problem above.'); hold(); } });
const openBrowser = () => { if (process.platform === 'win32') spawn('rundll32.exe', ['url.dll,FileProtocolHandler', `http://localhost:${PORT}`], { detached: true, stdio: 'ignore' }).unref(); };
const answers = () => fetch(`http://127.0.0.1:${PORT}/api/menu`, { signal: AbortSignal.timeout(1500) }).then(r => r.ok, () => false);

async function main() {
  process.title = 'Cafe POS: keep this window open';
  if (![path.join('backend', 'server.js'), path.join('backend', 'cloud.js'), path.join('frontend', 'index.html')].every(f => fs.existsSync(path.join(DIR, f)))) {
    console.log(`\n  CafePOS.exe must stay in the cafe-pos folder, next to the backend and frontend folders.\n  It is now in: ${DIR}\n`); process.exitCode = 1; return;
  }
  const load = createRequire(path.join(DIR, 'backend', 'server.js'));
  if (has('--cloud-check')) { await load('./cloud.js').check(process.env.POS_DATA || path.join(DIR, 'data')); hold(); return; }
  if (await answers()) { console.log(`\n  The POS is already running. Opening it in the browser.\n`); if (!has('--no-browser')) openBrowser(); await new Promise(r => setTimeout(r, 2500)); return; }
  load('./server.js');
  if (has('--no-browser')) return;
  for (let i = 0; i < 100; i++) { if (await answers()) return openBrowser(); await new Promise(r => setTimeout(r, 200)); }
}
main().catch(e => { console.error(e); process.exitCode = 1; });
