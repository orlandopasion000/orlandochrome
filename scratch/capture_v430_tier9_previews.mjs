import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';

const ROOT_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const SCRATCH_DIR = path.join(ROOT_DIR, 'scratch');
const FRAMES_DIR = path.join(SCRATCH_DIR, 'v430_gif_frames');
const ARTIFACT_DIR = 'C:\\Users\\Orlando\\.gemini\\antigravity\\brain\\15adc93a-4633-48b3-91ab-72d7cbd3f039';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json'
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
  async shotClip(outPath) {
    const { data } = await this.send('Page.captureScreenshot', {
      format: 'png',
      clip: { x: 180, y: 120, width: 640, height: 500, scale: 1 }
    });
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function captureMode(cdp, port, mode) {
  const outDir = path.join(FRAMES_DIR, mode);
  fs.mkdirSync(outDir, { recursive: true });
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${mode}&tier=8` });
  for (let i = 0; i < 60; i++) {
    const ok = await cdp.evalExpr(`Boolean(window.chromeSynapseGame && window.chromeSynapseGame.getState().active)`);
    if (ok) break;
    await sleep(100);
  }
  await sleep(420);
  await cdp.evalExpr(`(async () => {
    const s = window.chromeSynapseGame.getState();
    s.roundBanner = null; s.particles.length = 0; s.coreAmmo = 999;
    s.lives = 99; s.playerInvulnUntil = performance.now() + 90000;
    s.bossBullets.length = 0; s.bossBeams.length = 0; s.bossShockRings.length = 0;
    window.chromeSynapseGame.setPointerX(0.5); window.chromeSynapseGame.setPointerY(0.76);
    window.chromeSynapseGame.setTier(8, false);
    RoundBossEngine.spawnBoss(1, performance.now(), 1000, 680, true);
    s.boss.x = 500; s.boss.y = 175; s.boss.maxHp = 5000; s.boss.hp = 5000;
    s.boss.nextAttackAt = performance.now() + 90000; s.boss.nextHazardAt = performance.now() + 90000;
    window.__pinGifBoss = setInterval(() => {
      if (s.boss && s.boss.phase === 'fighting') {
        s.boss.nextAttackAt = performance.now() + 90000;
        s.boss.nextHazardAt = performance.now() + 90000;
      }
      s.lives = 99;
      s.playerInvulnUntil = performance.now() + 90000;
    }, 100);
  })()`);
  await sleep(320);

  let idx = 0;
  const grab = async (n, dt = 65) => {
    for (let i = 0; i < n; i++) {
      await cdp.shotClip(path.join(outDir, `f_${String(idx++).padStart(3, '0')}.png`));
      await sleep(dt);
    }
  };

  // Segment 1: Tier VIII Idle (4 frames)
  await grab(4, 70);
  // Segment 2: Playable Tier VIII -> Tier IX Transformation (18 frames)
  await cdp.evalExpr(`window.chromeSynapseGame.setTier(9, true);`);
  await grab(18, 78);
  // Segment 3: Tier IX Idle + Left/Right Steering (14 frames)
  await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.32);`);
  await grab(7, 65);
  await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.68);`);
  await grab(7, 65);
  // Segment 4: Primary Fire (8 frames)
  await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.5);`);
  await sleep(120);
  await cdp.key('keyDown', 'KeyA', 'a', 65);
  await grab(8, 65);
  await cdp.key('keyUp', 'KeyA', 'a', 65);
  // Segment 5: Full Ultimate Charge -> Fire -> Recovery (24 frames)
  await cdp.evalExpr(`SkillSystem.ultCdMs = 0; SkillSystem.castCalderaNova(performance.now());`);
  await grab(24, 85);
  await cdp.evalExpr(`clearInterval(window.__pinGifBoss);`);

  console.log(`Captured ${idx} frames for ${mode}`);
  return outDir;
}

async function run() {
  fs.rmSync(FRAMES_DIR, { recursive: true, force: true });
  fs.mkdirSync(FRAMES_DIR, { recursive: true });
  const { server, port } = await startStaticServer();
  const cdpPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-gif-'));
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
    for (const mode of ['meteor', 'helix', 'dynamo']) {
      await captureMode(cdp, port, mode);
    }
  } finally {
    chrome.kill('SIGKILL');
    server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }

  // Assemble multi-frame animated GIFs + inspect strip + verify non-zero frame diffs
  const pyCode = `
import os, glob, numpy as np
from PIL import Image, ImageDraw
frames_root = r"${FRAMES_DIR}"
scratch = r"${SCRATCH_DIR}"
artifact = r"${ARTIFACT_DIR}"
for mode in ("meteor", "helix", "dynamo"):
    files = sorted(glob.glob(os.path.join(frames_root, mode, "f_*.png")))
    assert len(files) >= 55, f"Too few frames for {mode}: {len(files)}"
    imgs = [Image.open(f).convert("RGB").resize((512, 400), Image.Resampling.LANCZOS) for f in files]
    diffs = []
    for i in range(1, len(imgs)):
        a = np.asarray(imgs[i - 1], dtype=np.int16)
        b = np.asarray(imgs[i], dtype=np.int16)
        diffs.append(float(np.abs(b - a).mean()))
    nonzero = sum(1 for d in diffs if d > 0.25)
    assert nonzero >= 40, f"Too few animated transitions in {mode}: {nonzero}"
    # Save palette-quantized multi-frame GIF to scratch & artifacts
    p_scr = os.path.join(scratch, f"v430_t9_{mode}_preview.gif")
    p_art = os.path.join(artifact, f"v430_t9_{mode}_preview.gif")
    imgs[0].save(p_scr, save_all=True, append_images=imgs[1:], duration=82, loop=0, optimize=True)
    imgs[0].save(p_art, save_all=True, append_images=imgs[1:], duration=82, loop=0, optimize=True)
    # Build 6-keyframe verification strip to inspect with read_file
    picks = [0, 10, 26, 38, 46, 56]
    strip = Image.new("RGB", (320 * len(picks), 260), (8, 12, 20))
    dr = ImageDraw.Draw(strip)
    for k, fi in enumerate(picks):
        im = imgs[min(fi, len(imgs) - 1)].resize((312, 240), Image.Resampling.LANCZOS)
        strip.paste(im, (k * 320 + 4, 16))
        dr.text((k * 320 + 10, 2), f"{mode.upper()} f{fi}", fill=(254, 240, 138))
    strip.save(os.path.join(scratch, f"v430_t9_{mode}_keystrip.png"))
    chk = Image.open(p_scr)
    print(f"GIF {mode}: frames={chk.n_frames}, nonzero_diffs={nonzero}/{len(diffs)}, mean_diff={np.mean(diffs):.2f}, bytes={os.path.getsize(p_scr)}")
`;
  execFileSync('python', ['-c', pyCode], { stdio: 'inherit' });
}

run().catch((e) => { console.error(e); process.exit(1); });
