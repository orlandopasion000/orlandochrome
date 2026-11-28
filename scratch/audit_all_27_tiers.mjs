import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';

const ROOT_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const SCRATCH_DIR = path.join(ROOT_DIR, 'scratch');
const FRAMES_DIR = path.join(SCRATCH_DIR, 'v433_audit_frames');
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
  async shotCrop(outPath) {
    const { data } = await this.send('Page.captureScreenshot', {
      format: 'png',
      clip: { x: 240, y: 150, width: 520, height: 460, scale: 1 }
    });
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run() {
  fs.rmSync(FRAMES_DIR, { recursive: true, force: true });
  fs.mkdirSync(FRAMES_DIR, { recursive: true });
  const { server, port } = await startStaticServer();
  const cdpPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v433-audit-'));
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

  const telemetry = {};

  try {
    for (const mode of ['dynamo', 'helix', 'meteor']) {
      telemetry[mode] = {};
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${mode}&tier=1` });
      for (let i = 0; i < 60; i++) {
        const ok = await cdp.evalExpr(`Boolean(window.chromeSynapseGame && window.chromeSynapseGame.getState().active && LayeredT4Assets.loaded.coreT9Body['${mode}'] && LayeredT4Assets.loaded.coreT8Body['${mode}'] && LayeredT4Assets.loaded.coreT7Body['${mode}'] && LayeredT4Assets.loaded.coreT6Body['${mode}'])`);
        if (ok) break;
        await sleep(100);
      }
      await sleep(300);

      for (let t = 1; t <= 9; t++) {
        await cdp.evalExpr(`(() => {
          const s = window.chromeSynapseGame.getState();
          s.roundBanner = null; s.particles.length = 0; s.playerShots.length = 0;
          s.coreAmmo = 999; s.lives = 99; s.playerInvulnUntil = performance.now() + 90000;
          if (typeof SkillSystem !== 'undefined') SkillSystem.reset();
          if (typeof Tier6HatchSystem !== 'undefined') Tier6HatchSystem.reset();
          window.chromeSynapseGame.setPointerX(0.5); window.chromeSynapseGame.setPointerY(0.72);
          window.chromeSynapseGame.setTier(${t}, false);
          CoreKinematics.continuousTier = ${t};
          CoreKinematics.weaponVisualT = 0;
          s.gunDeployT = 0;
        })()`);
        await sleep(260);
        const idleInfo = await cdp.evalExpr(`(() => {
          const s = window.chromeSynapseGame.getState();
          s.particles.length = 0; if (s.bossBullets) s.bossBullets.length = 0;
          return { tier: s.coreTier, gunDeployT: s.gunDeployT, weaponVisualT: Number((CoreKinematics.weaponVisualT || 0).toFixed(3)), shots: s.playerShots.length };
        })()`);
        await sleep(20);
        await cdp.shotCrop(path.join(FRAMES_DIR, `${mode}_t${t}_idle.png`));

        await cdp.key('keyDown', 'KeyA', 'a', 65);
        await sleep(280);
        const fireInfo = await cdp.evalExpr(`(() => {
          const s = window.chromeSynapseGame.getState();
          s.particles.length = 0; if (s.bossBullets) s.bossBullets.length = 0;
          const xs = s.playerShots.slice(0, 12).map(p => Math.round(p.x - 500));
          return { tier: s.coreTier, gunDeployT: s.gunDeployT, weaponVisualT: Number((CoreKinematics.weaponVisualT || 0).toFixed(3)), activeShots: s.playerShots.length, sampleOffsetsX: xs };
        })()`);
        await sleep(20);
        await cdp.shotCrop(path.join(FRAMES_DIR, `${mode}_t${t}_fire.png`));
        await cdp.key('keyUp', 'KeyA', 'a', 65);
        await sleep(260);

        telemetry[mode][`T${t}`] = { idle: idleInfo, fire: fireInfo };
      }
    }
  } finally {
    try { chrome.kill('SIGKILL'); } catch {}
    try { server.close(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }

  console.log('[AUDIT TELEMETRY]', JSON.stringify(telemetry));

  const pyCode = `
import os
from PIL import Image, ImageDraw
root = r"${FRAMES_DIR}"
scratch = r"${SCRATCH_DIR}"
cw, ch = 460, 408
for mode in ("dynamo", "helix", "meteor"):
    for group_name, tiers in [("t1_t5", [1,2,3,4,5]), ("t6_t9", [6,7,8,9])]:
        sheet = Image.new("RGB", (cw * 2, ch * len(tiers) + 36), (10, 14, 24))
        dr = ImageDraw.Draw(sheet)
        dr.text((16, 10), f"{mode.upper()} IDLE ({group_name.upper()})", fill=(254, 240, 138))
        dr.text((cw + 16, 10), f"{mode.upper()} FIRING ({group_name.upper()})", fill=(125, 211, 252))
        for r, t in enumerate(tiers):
            y0 = 36 + r * ch
            for c, st in enumerate(["idle", "fire"]):
                im = Image.open(os.path.join(root, f"{mode}_t{t}_{st}.png")).convert("RGB").resize((cw - 14, ch - 28), Image.Resampling.LANCZOS)
                sheet.paste(im, (c * cw + 7, y0 + 22))
            dr.text((12, y0 + 4), f"TIER {t} — IDLE", fill=(253, 224, 71))
            dr.text((cw + 12, y0 + 4), f"TIER {t} — FIRING", fill=(103, 232, 249))
        out = os.path.join(scratch, f"audit_v433_{mode}_{group_name}.png")
        sheet.save(out)
        print("Saved", out)
`;
  execFileSync('python', ['-c', pyCode], { stdio: 'inherit' });
}

run().catch((e) => { console.error(e); process.exit(1); });
