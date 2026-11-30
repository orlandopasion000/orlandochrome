import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';

const ROOT_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const SCRATCH_DIR = path.join(ROOT_DIR, 'scratch');
const FRAMES_DIR = path.join(SCRATCH_DIR, 'v432_audit_frames');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml'
};

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => { const p = srv.address().port; srv.close(() => resolve(p)); });
    srv.on('error', reject);
  });
}

function startStaticServer() {
  const server = http.createServer((req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0];
    const rel = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
    const filePath = path.resolve(ROOT_DIR, rel);
    if (!filePath.startsWith(ROOT_DIR)) { res.writeHead(403); res.end(); return; }
    fs.readFile(filePath, (err, data) => {
      if (err) { res.writeHead(404); res.end(); return; }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
  }
  async connect() {
    await new Promise((res, rej) => { this.ws.addEventListener('open', res, { once: true }); this.ws.addEventListener('error', rej, { once: true }); });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evalExpr(expression) {
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    return res.result ? res.result.value : undefined;
  }
  async key(type, code, key, keyCode) {
    await this.send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
  }
  async shotPlayerCrop(outPath) {
    const { data } = await this.send('Page.captureScreenshot', {
      format: 'png',
      clip: { x: 240, y: 260, width: 520, height: 390, scale: 1 }
    });
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function captureRow(cdp, port, mode, tier, tag) {
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${mode}&tier=${tier}` });
  for (let i = 0; i < 60; i++) {
    const ok = await cdp.evalExpr(`Boolean(window.chromeSynapseGame && window.chromeSynapseGame.getState().active && LayeredT4Assets.loaded.coreT8Body['${mode}'] && LayeredT4Assets.loaded.coreT9Body['${mode}'] && LayeredT4Assets.loaded.coreT8Guns['${mode}'] && LayeredT4Assets.loaded.coreT9Guns['${mode}'])`);
    if (ok) break;
    await sleep(100);
  }
  await sleep(320);
  await cdp.evalExpr(`(() => {
    const s = window.chromeSynapseGame.getState();
    s.roundBanner = null; s.particles.length = 0; s.coreAmmo = 999;
    s.lives = 99; s.playerInvulnUntil = performance.now() + 90000;
    window.chromeSynapseGame.setPointerX(0.5); window.chromeSynapseGame.setPointerY(0.75);
    window.chromeSynapseGame.setTier(${tier}, false);
    if (typeof Tier6HatchSystem !== 'undefined') Tier6HatchSystem.reset();
  })()`);
  await sleep(220);

  // 1. Idle (intact hands/head, retracted weapons)
  await cdp.shotPlayerCrop(path.join(FRAMES_DIR, `${tag}_0_idle.png`));

  // 2. Smart deploy mid-transition (~60ms into pressing KeyA)
  await cdp.key('keyDown', 'KeyA', 'a', 65);
  await sleep(55);
  await cdp.shotPlayerCrop(path.join(FRAMES_DIR, `${tag}_1_deploy.png`));

  // 3. Full active firing (~210ms)
  await sleep(165);
  await cdp.shotPlayerCrop(path.join(FRAMES_DIR, `${tag}_2_fire.png`));
  await cdp.key('keyUp', 'KeyA', 'a', 65);
}

async function run() {
  fs.rmSync(FRAMES_DIR, { recursive: true, force: true });
  fs.mkdirSync(FRAMES_DIR, { recursive: true });
  const { server, port } = await startStaticServer();
  const cdpPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v432-audit-'));
  const chrome = spawn(CHROME_PATH, [
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1000,680',
    `http://127.0.0.1:${port}/index.html`
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 50; i++) {
    try {
      const list = await fetch(`http://127.0.0.1:${cdpPort}/json/list`).then(r => r.json());
      const pg = list.find(t => t.type === 'page');
      if (pg) { wsUrl = pg.webSocketDebuggerUrl; break; }
    } catch {}
    await sleep(150);
  }
  const cdp = new CDPClient(wsUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1000, height: 680, deviceScaleFactor: 1, mobile: false });

  try {
    await captureRow(cdp, port, 'dynamo', 8, 'd8');
    await captureRow(cdp, port, 'dynamo', 9, 'd9');
    await captureRow(cdp, port, 'meteor', 9, 'm9');
    await captureRow(cdp, port, 'helix', 9, 'h9');
  } finally {
    try { chrome.kill('SIGKILL'); } catch {}
    try { server.close(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }

  const pyCode = `
import os
from PIL import Image, ImageDraw
root = r"${FRAMES_DIR}"
out = r"${path.join(SCRATCH_DIR, 'v432_smart_weapons_audit.png')}"
rows = [('D8 DYNAMO (HANDS INTACT)', 'd8'), ('D9 DYNAMO', 'd9'), ('M9 METEOR', 'm9'), ('H9 HELIX', 'h9')]
cw, ch = 360, 270
sheet = Image.new("RGB", (cw * 3, ch * len(rows) + 32), (10, 14, 24))
dr = ImageDraw.Draw(sheet)
for c, t in enumerate(["IDLE (NO WEAPON CUTS)", "SMART DEPLOY (SUMMON)", "ACTIVE FIRING (CHANNEL)"]):
    dr.text((c * cw + 14, 8), t, fill=(254, 240, 138))
for r, (label, tag) in enumerate(rows):
    y0 = 32 + r * ch
    for c, stage in enumerate(["0_idle", "1_deploy", "2_fire"]):
        im = Image.open(os.path.join(root, f"{tag}_{stage}.png")).convert("RGB").resize((cw - 12, ch - 24), Image.Resampling.LANCZOS)
        sheet.paste(im, (c * cw + 6, y0 + 20))
    dr.text((12, y0 + 4), label, fill=(125, 211, 252))
sheet.save(out)
print("Saved", out)
`;
  execFileSync('python', ['-c', pyCode], { stdio: 'inherit' });
}

run().catch((e) => { console.error(e); process.exit(1); });
