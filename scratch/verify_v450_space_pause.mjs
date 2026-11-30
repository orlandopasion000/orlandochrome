import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { spawn } from 'node:child_process';

const ROOT_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };

function startServer() {
  const srv = http.createServer((req, res) => {
    const u = (req.url || '/').split('?')[0];
    const fp = path.join(ROOT_DIR, u === '/' ? 'index.html' : u.slice(1));
    if (!fs.existsSync(fp) || fs.statSync(fp).isDirectory()) { res.statusCode = 404; res.end(); return; }
    res.setHeader('Content-Type', MIME[path.extname(fp)] || 'application/octet-stream');
    fs.createReadStream(fp).pipe(res);
  });
  return new Promise(r => srv.listen(0, '127.0.0.1', () => r({ srv, port: srv.address().port })));
}

async function run() {
  const { srv, port } = await startServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-space-'));
  const chrome = spawn(CHROME_PATH, ['--headless=new', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, 'about:blank']);
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    chrome.stderr.on('data', d => {
      buf += d.toString();
      const m = buf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) resolve(m[1]);
    });
    setTimeout(() => reject(new Error('timeout')), 10000);
  });
  const listRes = await fetch(wsUrl.replace('ws://', 'http://').replace(/\/devtools\/.*/, '/json/list'));
  const targets = await listRes.json();
  const ws = new WebSocket(targets[0].webSocketDebuggerUrl);
  await new Promise(r => ws.addEventListener('open', r));
  let seq = 1;
  const pending = new Map();
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(m.error) : p.res(m.result); }
  });
  const send = (method, params = {}) => new Promise((res, rej) => { const id = seq++; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
  const evalExpr = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.value;

  await send('Page.enable');
  await send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=dynamo&tier=1` });
  for (let i = 0; i < 60; i++) {
    if (await evalExpr(`Boolean(window.chromeSynapseGame?.getState()?.active)`)) break;
    await new Promise(r => setTimeout(r, 100));
  }
  await new Promise(r => setTimeout(r, 300));

  for (const btnId of ['cgMusicBtn', 'cgFullscreenBtn', 'ocDeskUltChip']) {
    await evalExpr(`document.getElementById('${btnId}')?.focus()`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    const p1 = await evalExpr(`window.chromeSynapseGame.getState().paused`);
    await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    const p2 = await evalExpr(`window.chromeSynapseGame.getState().paused`);
    console.log('SPACE_CHECK', btnId, { pausedOnFirst: p1, resumedOnSecond: !p2 });
    if (!p1 || p2) throw new Error(`Space failed when ${btnId} focused!`);
  }
  console.log('ALL_SPACE_PAUSE_CHECKS_PASS');
  ws.close(); chrome.kill(); srv.close();
}

run().catch(e => { console.error(e); process.exit(1); });
