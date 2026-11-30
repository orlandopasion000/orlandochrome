import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';

const ROOT_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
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
    srv.listen(0, '127.0.0.1', () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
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
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
  }
  async connect() {
    await new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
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
    if (res.exceptionDetails) throw new Error('Eval error: ' + JSON.stringify(res.exceptionDetails));
    return res.result ? res.result.value : undefined;
  }
  async key(type, code, key, keyCode) {
    await this.send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
  }
  async screenshotBuf() {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    return Buffer.from(data, 'base64');
  }
  close() { try { this.ws.close(); } catch {} }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run() {
  const { server, port } = await startStaticServer();
  const cdpPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v429-motion-'));
  const framesDir = path.join(ROOT_DIR, 'scratch', 't9_motion_frames');
  fs.mkdirSync(framesDir, { recursive: true });

  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--mute-audio',
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${userDataDir}`,
    'about:blank'
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 40; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
    await sleep(150);
  }
  if (!wsUrl) throw new Error('Chrome CDP did not start');

  const cdp = new CDPClient(wsUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });

  const realms = ['dynamo', 'helix', 'meteor'];
  for (const r of realms) {
    const rFrames = path.join(framesDir, r);
    fs.rmSync(rFrames, { recursive: true, force: true });
    fs.mkdirSync(rFrames, { recursive: true });

    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${r}&tier=9` });
    for (let t = 0; t < 50; t++) {
      const ready = await cdp.evalExpr(`Boolean(window.chromeSynapseGame && window.chromeSynapseGame.getState().active)`);
      if (ready) break;
      await sleep(120);
    }
    await sleep(600);

    // Setup clean stage & lock Tier IX against random wave drops during preview
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      st.roundBanner = null;
      st.reflexLives = 5;
      st.coreAmmo = 400;
      st.playerInvulnUntil = performance.now() + 60000;
      api.setTier(9, false);
      api.setPointerX(0.5);
      api.setPointerY(0.76);
      st.particles.length = 0;
    })()`);
    await sleep(220);

    let frameIdx = 0;
    const snap = async (tag = null) => {
      const buf = await cdp.screenshotBuf();
      fs.writeFileSync(path.join(rFrames, `f_${String(frameIdx++).padStart(3, '0')}.png`), buf);
      if (tag) fs.writeFileSync(path.join(ARTIFACT_DIR, `v429_t9_${r}_${tag}.png`), buf);
    };

    // Phase 1: Idle hover (5 frames) -> weapons strictly hidden
    for (let i = 0; i < 5; i++) {
      await cdp.evalExpr(`(() => { const st = window.chromeSynapseGame.getState(); st.particles.length = 0; st.playerInvulnUntil = performance.now() + 60000; if (st.coreTier !== 9) window.chromeSynapseGame.setTier(9, false); })()`);
      await snap(i === 2 ? 'idle' : null);
      await sleep(75);
    }

    // Phase 2: Agile lateral weave (left -> right -> center, 14 frames) highlighting banking & realm feel trails
    const sweepPts = [0.42, 0.30, 0.20, 0.18, 0.24, 0.36, 0.50, 0.64, 0.78, 0.82, 0.74, 0.62, 0.52, 0.50];
    for (let i = 0; i < sweepPts.length; i++) {
      await cdp.evalExpr(`(() => {
        const api = window.chromeSynapseGame;
        const st = api.getState();
        st.particles.length = 0;
        st.playerInvulnUntil = performance.now() + 60000;
        if (st.coreTier !== 9) api.setTier(9, false);
        api.setPointerX(${sweepPts[i]});
      })()`);
      await sleep(65);
      await snap(i === 8 ? 'move' : null);
    }

    // Spawn clean hazard targets ahead BEFORE unleashing Tier IX ultimate cannons!
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      st.particles.length = 0;
      st.coreAmmo = 400;
      st.playerInvulnUntil = performance.now() + 60000;
      api.setTier(9, false);
      const xs = [460, 560, 640, 720, 820];
      xs.forEach((bx, idx) => {
        st.particles.push({
          type: '${r}',
          nodeClass: idx === 2 ? 'corruptor_laser' : 'volatile',
          x: bx, y: 185 + (idx % 2) * 55,
          vx: 0, speed: 0.04, headR: 30, shotHp: 6, animPhase: idx, spine: [],
          laserState: 'idle', laserSalvosLeft: 0, laserNextReady: performance.now() + 99999
        });
      });
    })()`);

    // Phase 3: Instant Tier IX deploy + strafe-fire (14 frames)
    await cdp.key('keyDown', 'KeyA', 'a', 65);
    const fireSweep = [0.50, 0.48, 0.44, 0.41, 0.42, 0.46, 0.50, 0.55, 0.59, 0.57, 0.53, 0.50, 0.50, 0.50];
    for (let i = 0; i < fireSweep.length; i++) {
      await cdp.evalExpr(`(() => {
        const api = window.chromeSynapseGame;
        const st = api.getState();
        st.playerInvulnUntil = performance.now() + 60000;
        if (st.coreTier !== 9) api.setTier(9, false);
        api.setPointerX(${fireSweep[i]});
      })()`);
      await sleep(75);
      await snap(i === 5 ? 'fire' : null);
    }
    const checkFireTier = await cdp.evalExpr(`window.chromeSynapseGame.getState().coreTier`);
    if (checkFireTier !== 9) throw new Error(`Expected coreTier === 9 during fire capture, got ${checkFireTier}`);
    await cdp.key('keyUp', 'KeyA', 'a', 65);

    // Phase 4: Smooth retraction back to idle silhouette (6 frames)
    for (let i = 0; i < 6; i++) {
      await sleep(75);
      await snap();
    }
    console.log(`[CAPTURED MOTION] ${r}: ${frameIdx} frames`);
  }

  cdp.close();
  try { chrome.kill(); } catch {}
  server.close();
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}

  // Compile smooth looping GIFs via Python/Pillow into ARTIFACT_DIR
  const pyCompile = `
import glob, os
from PIL import Image
frames_root = r"${framesDir.replace(/\\/g, '\\\\')}"
out_dir = r"${ARTIFACT_DIR.replace(/\\/g, '\\\\')}"
for r in ["dynamo", "helix", "meteor"]:
    paths = sorted(glob.glob(os.path.join(frames_root, r, "f_*.png")))
    imgs = []
    for p in paths:
        im = Image.open(p).convert("RGB").resize((800, 450), Image.Resampling.LANCZOS)
        imgs.append(im.quantize(colors=192, method=Image.Quantize.FASTOCTREE, dither=Image.Dither.NONE))
    gif_path = os.path.join(out_dir, f"v429_t9_{r}_motion.gif")
    imgs[0].save(gif_path, save_all=True, append_images=imgs[1:], duration=85, loop=0, optimize=True)
    print("COMPILED GIF ->", gif_path, "frames:", len(imgs), "bytes:", os.path.getsize(gif_path))
`;
  execFileSync('python', ['-c', pyCompile], { stdio: 'inherit' });
}

run().catch((e) => { console.error(e); process.exit(1); });
