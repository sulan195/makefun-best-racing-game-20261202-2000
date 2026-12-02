// Burst reshoot for TIDELINE GP (?shot=race|start|finish &seed=7).
// The staged frame drifts as the live loop continues, so capture a burst of
// frames per shot into /tmp/racing-burst/ and pick the staged moment by eye.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const GAME = join(ROOT, 'game');
const OUT = '/tmp/racing-burst';
const SHOTS = ['race', 'start', 'finish'];
const PORT = Number(process.argv[2] || '8127');
const CHROME = resolve(process.env.HOME, '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell');

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };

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

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function main() {
  await new Promise((r) => server.listen(PORT, '127.0.0.1', r));
  const debugPort = 9337;
  const chrome = spawn(CHROME, [
    '--headless', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
    `--remote-debugging-port=${debugPort}`, '--window-size=1280,800', 'about:blank',
  ], { stdio: 'ignore' });
  try {
    let targets = null;
    for (let i = 0; i < 50; i += 1) {
      try {
        const res = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
        targets = await res.json();
        break;
      } catch { await sleep(200); }
    }
    if (!targets) throw new Error('chrome DevTools endpoint never came up');
    const page = targets.find((t) => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolveWs, rejectWs) => { ws.onopen = resolveWs; ws.onerror = rejectWs; });
    let msgId = 0;
    const pending = new Map();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    };
    const send = (method, params) => new Promise((resolveSend) => {
      const id = ++msgId;
      pending.set(id, resolveSend);
      ws.send(JSON.stringify({ id, method, params: params || {} }));
    });
    await send('Page.enable');
    await send('Runtime.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    mkdirSync(OUT, { recursive: true });
    for (const shot of SHOTS) {
      await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html?shot=${shot}&seed=7` });
      await sleep(350);
      for (let i = 0; i < 10; i += 1) {
        const shotRes = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
        const data = shotRes.result?.data;
        if (!data) throw new Error(`capture failed for ${shot}`);
        writeFileSync(join(OUT, `${shot}-${i}.jpg`), Buffer.from(data, 'base64'));
        await sleep(200);
      }
      console.log(`${shot}: burst captured`);
    }
    ws.close();
  } finally {
    chrome.kill();
    server.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
