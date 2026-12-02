// Poll-capture the finish results table for TIDELINE GP (?shot=finish &seed=7).
// The staged fast-forward outcome varies per run, so retry until the player
// (TIDE) finishes in a presentable position (top 3), then capture the table.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const GAME = join(ROOT, 'game');
const PORT = 8129;
const CHROME = resolve(process.env.HOME, '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

const server = createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  let pathname = decodeURIComponent(url.pathname);
  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = resolve(join(GAME, pathname.slice(1)));
  if (!file.startsWith(GAME)) { res.writeHead(403); res.end(); return; }
  try {
    const data = readFileSync(file);
    res.writeHead(200, { 'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    res.end(data);
  } catch { res.writeHead(404); res.end(); }
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const debugPort = 9339;
  const chrome = spawn(CHROME, ['--headless', '--disable-gpu', '--no-sandbox', '--hide-scrollbars', `--remote-debugging-port=${debugPort}`, '--window-size=1280,800', 'about:blank'], { stdio: 'ignore' });
  try {
    let targets = null;
    for (let i = 0; i < 50; i += 1) {
      try { targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json(); break; } catch { await sleep(200); }
    }
    const page = targets.find((t) => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res2, rej) => { ws.onopen = res2; ws.onerror = rej; });
    let msgId = 0;
    const pending = new Map();
    ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } };
    const send = (method, params) => new Promise((res2) => { const id = ++msgId; pending.set(id, res2); ws.send(JSON.stringify({ id, method, params: params || {} })); });
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    const posExpr = `(() => { const rows = [...document.querySelectorAll('tr')]; const row = rows.find((r) => r.innerText.includes('TIDE')); return row ? row.innerText.split('\\t')[0].trim() : ''; })()`;
    let done = false;
    for (let attempt = 1; attempt <= 4 && !done; attempt += 1) {
      await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html?shot=finish&seed=7` });
      let pos = '';
      for (let i = 0; i < 150; i += 1) {
        await sleep(500);
        const r = await send('Runtime.evaluate', { expression: posExpr, returnByValue: true });
        pos = r.result?.result?.value || '';
        if (pos) break;
      }
      console.log(`attempt ${attempt}: TIDE finished ${pos || '(no table)'}`);
      if (pos && parseInt(pos, 10) <= 3) {
        await sleep(400);
        const shotRes = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
        writeFileSync(join(ROOT, 'screenshots', '3-finish.jpg'), Buffer.from(shotRes.result.data, 'base64'));
        console.log('3-finish.jpg written');
        done = true;
      }
    }
    if (!done) console.log('no top-3 finish in 4 attempts; keeping previous capture');
    ws.close();
  } finally { chrome.kill(); server.close(); }
}
main().catch((e) => { console.error(e); process.exit(1); });
