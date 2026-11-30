import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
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

function startStaticServer() {
  const httpErrors = [];
  const server = http.createServer((req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0];
    const rel = cleanUrl === '/' ? 'index.html' : cleanUrl.replace(/^\/+/, '');
    const filePath = path.resolve(ROOT_DIR, rel);
    if (!filePath.startsWith(ROOT_DIR)) { res.writeHead(403); res.end(); return; }
    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404); res.end();
        if (!cleanUrl.includes('favicon') && !cleanUrl.startsWith('/avatars/')) httpErrors.push(`404 ${req.url}`);
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port, httpErrors }));
  });
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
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
      } else if (msg.method && this.listeners.has(msg.method)) {
        this.listeners.get(msg.method)(msg.params);
      }
    });
  }
  on(method, cb) { this.listeners.set(method, cb); }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evalExpr(expression) {
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text + ': ' + JSON.stringify(res.exceptionDetails.exception));
    }
    return res.result ? res.result.value : undefined;
  }
  async screenshotCanvasPng() {
    const dataUrl = await this.evalExpr(`document.getElementById('cgCanvasReflex')?.toDataURL('image/png') || ''`);
    if (dataUrl && dataUrl.startsWith('data:image/png;base64,')) {
      return Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64');
    }
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    return Buffer.from(data, 'base64');
  }
  async key(type, code, key, keyCode) {
    await this.send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
  }
  close() { try { this.ws.close(); } catch (_) {} }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForActive(cdp, mode) {
  for (let i = 0; i < 60; i++) {
    const ok = await cdp.evalExpr(`Boolean(window.chromeSynapseGame && window.chromeSynapseGame.getState().active && LayeredT4Assets?.loaded?.coreT10Body?.['${mode}'] && LayeredT4Assets?.loaded?.coreT9Body?.['${mode}'])`);
    if (ok) return true;
    await sleep(120);
  }
  return false;
}

function buildVisualOutputs(tmpDir, manifestData) {
  const manifestPath = path.join(tmpDir, 'v441_manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifestData));
  const pyScript = `
import json, sys
from PIL import Image, ImageDraw

m = json.load(open(sys.argv[1]))

def annotate(path, label, size=(640, 400)):
    im = Image.open(path).convert('RGB')
    im.thumbnail(size, Image.Resampling.LANCZOS)
    d = ImageDraw.Draw(im)
    d.rectangle([8, 8, min(size[0]-8, 18 + len(label)*7), 32], fill=(6, 12, 28), outline=(72, 168, 240))
    d.text((14, 14), label, fill=(232, 248, 255))
    return im

# 1. Per-game T9 vs T10 Ultimates GIF
for mode, frames in m['ultGifs'].items():
    imgs = [annotate(f['path'], f['label'], (640, 400)) for f in frames]
    if imgs:
        imgs[0].save(m['artifactDir'] + f'/v441_{mode}_t9_vs_t10_ultimates.gif', save_all=True, append_images=imgs[1:], duration=200, loop=0)

# 2. All Ultimates T9 vs T10 Comparison Grid (3 rows x 3 cols)
u_tiles = [annotate(t['path'], t['label'], (480, 300)) for t in m['ultGrid']]
if u_tiles:
    w, h = u_tiles[0].size
    grid = Image.new('RGB', (3 * w, 3 * h), (6, 10, 22))
    for i, im in enumerate(u_tiles[:9]):
        grid.paste(im, ((i % 3) * w, (i // 3) * h))
    grid.save(m['artifactDir'] + '/v441_all_ultimates_t9_t10_comparison.png')

# 3. Models, Guns (T6/T9/T10), Node Visibility & Q-Pulse Grid (3 cols x 4 rows)
m_tiles = [annotate(t['path'], t['label'], (480, 300)) for t in m['modelGrid']]
if m_tiles:
    w, h = m_tiles[0].size
    rows = (len(m_tiles) + 2) // 3
    grid2 = Image.new('RGB', (3 * w, rows * h), (6, 10, 22))
    for i, im in enumerate(m_tiles):
        grid2.paste(im, ((i % 3) * w, (i // 3) * h))
    grid2.save(m['artifactDir'] + '/v441_models_guns_t6_t9_t10_qpulse.png')

# 4. Models & Guns Animated Showcase GIF
s_imgs = [annotate(f['path'], f['label'], (640, 400)) for f in m['showcaseGif']]
if s_imgs:
    s_imgs[0].save(m['artifactDir'] + '/v441_models_guns_showcase.gif', save_all=True, append_images=s_imgs[1:], duration=240, loop=0)
`;
  const pyPath = path.join(tmpDir, 'render_v441.py');
  fs.writeFileSync(pyPath, pyScript);
  execFileSync('python', [pyPath, manifestPath], { stdio: 'inherit' });
}

async function main() {
  const { server, port, httpErrors } = await startStaticServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v441-'));
  const tmpFramesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v441-frames-'));
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--window-size=1280,800',
    '--autoplay-policy=no-user-gesture-required',
    '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`,
    'about:blank'
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  let wsUrl = null;
  chrome.stderr.on('data', (d) => {
    const m = d.toString().match(/DevTools listening on (ws:\/\/[^\r\n]+)/);
    if (m) wsUrl = m[1];
  });
  for (let i = 0; i < 60 && !wsUrl; i++) await sleep(100);
  if (!wsUrl) throw new Error('Chrome failed to start');

  const browserCdp = new CDPClient(wsUrl);
  await browserCdp.connect();
  const { targetId } = await browserCdp.send('Target.createTarget', { url: 'about:blank' });
  const cdp = new CDPClient(wsUrl.replace(/\/devtools\/browser\/.*/, `/devtools/page/${targetId}`));
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  const consoleErrors = [];
  const pageErrors = [];
  cdp.on('Runtime.consoleAPICalled', (p) => { if (p.type === 'error') consoleErrors.push(p.args.map(a => a.value || a.description).join(' ')); });
  cdp.on('Runtime.exceptionThrown', (p) => { pageErrors.push(p.exceptionDetails.text || JSON.stringify(p.exceptionDetails)); });

  const failures = [];
  const report = {};
  const ultGifs = { dynamo: [], helix: [], meteor: [] };
  const ultGrid = [];
  const modelGrid = [];
  const showcaseGif = [];
  let frameSeq = 0;

  const snap = async (label) => {
    const p = path.join(tmpFramesDir, `v441_${String(++frameSeq).padStart(3, '0')}.png`);
    fs.writeFileSync(p, await cdp.screenshotCanvasPng());
    return { path: p, label };
  };

  try {
    const expectedD9 = { dynamo: 1120, helix: 1120, meteor: 1140 };
    const expectedD10 = { dynamo: 1496, helix: 1496, meteor: 1520 };
    const expectedF10 = { dynamo: 1800, helix: 1800, meteor: 1860 };

    for (const mode of ['dynamo', 'helix', 'meteor']) {
      console.log(`[V441] Starting mode=${mode}...`);
      // ── PART 1: TIER V vs TIER VI GUN EVOLUTION + TIER VI AWAKENING STREAM ──
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${mode}&tier=5&cb=${Date.now()}` });
      if (!(await waitForActive(cdp, mode))) throw new Error(`Failed loading ${mode} T5`);
      await sleep(320);

      const benchTier = async (tierVal) => {
        await cdp.evalExpr(`(() => {
          const api = window.chromeSynapseGame; const st = api.getState();
          const targetC = { 5: 28, 6: 35, 7: 65, 9: 120, 10: 160 }[${tierVal}] || 0;
          st.combo = targetC;
          st.coreTier = ${tierVal};
          CoreKinematics.continuousTier = ${tierVal};
          st.particles.length = 0; st.lastSpawnTime = performance.now() + 999999; st.roundBanner = null;
          st.coreAmmo = 500; st.playerShots.length = 0; st.shotCounter = 0; st.lastShotTime = 0;
          api.setPointerX(0.5); api.setPointerY(0.76);
          st.boss = {
            phase: 'fighting', round: 3, bossId: 3, kind: 'singularity', name: 'BENCH',
            x: 640, y: 150, targetY: 150, drawW: 242, movePhase: 0, recoilY: 0,
            dashState: { telegraphEnd: performance.now() + 60000, startX: 640, endX: 640 },
            hitR: 92, hp: 5000, maxHp: 5000, pylons: [], telegraphs: [], flashUntil: 0, hitFlashUntil: 0,
            enterAt: performance.now() - 2000, enraged: false, finalEclipse: false, spiralAngle: 0,
            nextAttackAt: performance.now() + 999999
          };
          st.roundPhase = 'boss';
        })()`);
        await cdp.key('keyDown', 'KeyA', 'a', 65);
        for (let w = 0; w < 60; w++) {
          if ((await cdp.evalExpr(`window.chromeSynapseGame.getState().shotCounter`)) >= 5) break;
          await sleep(25);
        }
        await cdp.key('keyUp', 'KeyA', 'a', 65);
        for (let w = 0; w < 35; w++) {
          if ((await cdp.evalExpr(`window.chromeSynapseGame.getState().playerShots.length`)) === 0) break;
          await sleep(30);
        }
        return await cdp.evalExpr(`(() => { const st = window.chromeSynapseGame.getState(); const d = 5000 - st.boss.hp; return { tier: ${tierVal}, dmg: d, shots: st.shotCounter, perShot: Number((d / Math.max(1, st.shotCounter)).toFixed(2)) }; })()`);
      };

      const t5Bench = await benchTier(5);
      const t6Bench = await benchTier(6);
      // Capture Tier 6 live firing frame
      await cdp.evalExpr(`(() => { const st = window.chromeSynapseGame.getState(); st.boss = null; st.roundPhase = 'gauntlet'; st.coreAmmo = 500; })()`);
      await cdp.key('keyDown', 'KeyA', 'a', 65);
      await sleep(160);
      const t6FireSnap = await snap(`${mode.toUpperCase()} T6 Awakening [A]`);
      modelGrid.push(t6FireSnap);
      showcaseGif.push(t6FireSnap);
      await cdp.key('keyUp', 'KeyA', 'a', 65);
      await sleep(220);

      // ── PART 2: TIER IX IDLE + [A] FIRE + [D] ULTIMATE + POST-ULTIMATE TIER PRESERVATION ──
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${mode}&tier=9&cb=${Date.now()}` });
      if (!(await waitForActive(cdp, mode))) throw new Error(`Failed loading ${mode} T9`);
      await sleep(500);
      await cdp.evalExpr(`(() => {
        const api = window.chromeSynapseGame; const st = api.getState();
        st.particles.length = 0; st.lastSpawnTime = performance.now() + 999999; st.roundBanner = null;
        st.coreAmmo = 500; st.playerShots.length = 0; st.shotCounter = 0;
        api.setPointerX(0.5); api.setPointerY(0.75);
      })()`);
      await sleep(180);
      const t9IdleSnap = await snap(`${mode.toUpperCase()} T9 Idle`);
      if (mode === 'helix') {
        modelGrid.push(t9IdleSnap);
        showcaseGif.push(t9IdleSnap);
      }

      await cdp.key('keyDown', 'KeyA', 'a', 65);
      await sleep(200);
      const t9FireSnap = await snap(`${mode.toUpperCase()} T9 [A] Fire`);
      if (mode === 'helix') {
        modelGrid.push(t9FireSnap);
        showcaseGif.push(t9FireSnap);
      }
      await cdp.key('keyUp', 'KeyA', 'a', 65);
      await sleep(260);

      // Tier IX [D] Ultimate + Capture T9 Ult GIF frames
      await cdp.evalExpr(`(() => {
        const st = window.chromeSynapseGame.getState();
        SkillSystem.ultCdMs = 0; SkillSystem.activeNova = null; st.playerShots.length = 0;
        st.boss = {
          phase: 'fighting', round: 3, bossId: 3, kind: 'singularity', name: 'T9_BENCH',
          x: 640, y: 150, targetY: 150, drawW: 242, movePhase: 0, recoilY: 0,
          dashState: { telegraphEnd: performance.now() + 60000, startX: 640, endX: 640 },
          hitR: 60, hp: 2000, maxHp: 2000, pylons: [], telegraphs: [], flashUntil: 0, hitFlashUntil: 0,
          enterAt: performance.now() - 2000, enraged: false, finalEclipse: false, spiralAngle: 0,
          nextAttackAt: performance.now() + 999999
        };
        st.roundPhase = 'boss';
      })()`);
      await cdp.key('keyDown', 'KeyD', 'd', 68);
      await sleep(40);
      await cdp.key('keyUp', 'KeyD', 'd', 68);
      let pickedT9Grid = null;
      for (let k = 0; k < 13; k++) {
        await sleep(180);
        const f = await snap(`${mode.toUpperCase()} T9 [D] Ult f${k + 1}`);
        ultGifs[mode].push(f);
        if (k === 5) pickedT9Grid = await snap(`${mode.toUpperCase()} T9 [D] Peak`);
      }
      await sleep(260);
      const t9UltRes = await cdp.evalExpr(`(() => ({
        dealt: 2000 - window.chromeSynapseGame.getState().boss.hp,
        tier: window.chromeSynapseGame.getState().coreTier,
        lives: window.chromeSynapseGame.getState().reflexLives
      }))()`);
      ultGrid.push(pickedT9Grid);

      // ── PART 3: TIER X IDLE + [A] BALANCED/FIERY/VISIBLE NODES + [D] + [F] + TIER RETENTION + [Q] PULSE ──
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${mode}&tier=10&cb=${Date.now()}` });
      if (!(await waitForActive(cdp, mode))) throw new Error(`Failed loading ${mode} T10`);
      await sleep(550);
      await cdp.evalExpr(`(() => {
        const api = window.chromeSynapseGame; const st = api.getState();
        st.particles.length = 0; st.lastSpawnTime = performance.now() + 999999; st.roundBanner = null;
        st.coreAmmo = 600; st.playerShots.length = 0; st.shotCounter = 0;
        api.setPointerX(0.5); api.setPointerY(0.75);
      })()`);
      await sleep(220);

      const t10Idle = await cdp.evalExpr(`(() => {
        const st = window.chromeSynapseGame.getState();
        const dbg = window.chromeSynapseGame.getSkillDebugState();
        return { dbVer: CoreGeometryDB?.data?.version || null, tier: st.coreTier, t10Render: dbg.t10Render };
      })()`);
      const t10IdleSnap = await snap(`${mode.toUpperCase()} T10 Idle`);
      modelGrid.push(t10IdleSnap);
      showcaseGif.push(t10IdleSnap);

      // T10 [A] Fire + Node Visibility Test (good node + hazard node directly in corridor!)
      await cdp.evalExpr(`(() => {
        const st = window.chromeSynapseGame.getState();
        st.playerShots.length = 0; st.shotCounter = 0; st.lastShotTime = 0;
        st.particles = [
          { x: 640, y: 240, speed: 0.4, headR: 30, nodeClass: 'standard', type: '${mode}', alpha: 1, spine: [], id: 9101 },
          { x: 568, y: 275, speed: 0.4, headR: 28, nodeClass: 'shield', type: '${mode}', alpha: 1, spine: [], id: 9102 },
          { x: 712, y: 275, speed: 0.4, headR: 30, nodeClass: 'volatile', shotHp: 5, type: '${mode}', alpha: 1, spine: [], id: 9103 }
        ];
      })()`);
      await cdp.key('keyDown', 'KeyA', 'a', 65);
      await sleep(230);
      const t10FireSnap = await snap(`${mode.toUpperCase()} T10 [A] + Visible Nodes`);
      modelGrid.push(t10FireSnap);
      showcaseGif.push(t10FireSnap);
      const aLiveStats = await cdp.evalExpr(`(() => {
        const st = window.chromeSynapseGame.getState();
        const dbg = window.chromeSynapseGame.getSkillDebugState();
        const goodStillAlive = st.particles.some(p => p.id === 9101) && st.particles.some(p => p.id === 9102);
        const xs = st.playerShots.map(s => Math.round(s.x));
        return {
          shotCount: st.playerShots.length,
          goodStillAlive,
          minX: xs.length ? Math.min(...xs) : 0,
          maxX: xs.length ? Math.max(...xs) : 0,
          hasLeft: st.playerShots.some(s => s.x < 610),
          hasCenter: st.playerShots.some(s => Math.abs(s.x - 640) <= 24),
          hasRight: st.playerShots.some(s => s.x > 670),
          cannonDeployT: dbg.t10Render ? dbg.t10Render.cannonDeployT : -1
        };
      })()`);
      await cdp.key('keyUp', 'KeyA', 'a', 65);
      await sleep(450);
      const aRetract = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState().t10Render`);

      // Tier X [D] Ultimate + Stress Tier-Preservation Check (spawn hazard above player AND standard node falling off bottom during Ult!)
      await cdp.evalExpr(`(() => {
        const st = window.chromeSynapseGame.getState();
        SkillSystem.ultCdMs = 0; SkillSystem.activeNova = null; st.playerShots.length = 0;
        st.particles = [
          { x: 640, y: 540, speed: 0.5, headR: 30, nodeClass: 'volatile', shotHp: 5, type: '${mode}', alpha: 1, spine: [] },
          { x: 300, y: 860, speed: 8.0, headR: 28, nodeClass: 'standard', type: '${mode}', alpha: 1, spine: [] }
        ];
        st.boss = {
          phase: 'fighting', round: 4, bossId: 4, kind: 'singularity', name: 'T10_BENCH',
          x: 640, y: 150, targetY: 150, drawW: 242, movePhase: 0, recoilY: 0,
          dashState: { telegraphEnd: performance.now() + 60000, startX: 640, endX: 640 },
          hitR: 60, hp: 2000, maxHp: 2000, pylons: [], telegraphs: [], flashUntil: 0, hitFlashUntil: 0,
          enterAt: performance.now() - 2000, isFinal: true, enraged: false, finalEclipse: false, spiralAngle: 0,
          nextAttackAt: performance.now() + 999999
        };
        st.roundPhase = 'boss';
      })()`);
      await cdp.key('keyDown', 'KeyD', 'd', 68);
      await sleep(40);
      await cdp.key('keyUp', 'KeyD', 'd', 68);
      let pickedD10Grid = null;
      for (let k = 0; k < 14; k++) {
        await sleep(180);
        const f = await snap(`${mode.toUpperCase()} T10 [D] Ult f${k + 1}`);
        ultGifs[mode].push(f);
        if (k === 5) pickedD10Grid = await snap(`${mode.toUpperCase()} T10 [D] Peak`);
      }
      for (let w = 0; w < 25; w++) {
        const done = await cdp.evalExpr(`!SkillSystem.activeNova && (window.chromeSynapseGame.getSkillDebugState().t10Render?.cannonDeployT ?? 0) === 0`);
        if (done) break;
        await sleep(120);
      }
      const t10DUltRes = await cdp.evalExpr(`(() => ({
        dealt: 2000 - window.chromeSynapseGame.getState().boss.hp,
        tier: window.chromeSynapseGame.getState().coreTier,
        combo: window.chromeSynapseGame.getState().combo,
        lives: window.chromeSynapseGame.getState().reflexLives,
        activeNova: Boolean(SkillSystem.activeNova),
        idleCannon: window.chromeSynapseGame.getSkillDebugState().t10Render?.cannonDeployT ?? -1
      }))()`);
      ultGrid.push(pickedD10Grid);

      // Tier X [F] Signature + Tier Preservation Check
      await cdp.evalExpr(`(() => {
        const st = window.chromeSynapseGame.getState();
        SkillSystem.signatureCdMs = 0; SkillSystem.activeSignature = null; st.playerShots.length = 0;
        st.boss.hp = 2000; st.boss.maxHp = 2000; st.boss.x = 640; st.boss.y = 150;
        st.particles = [
          { x: 640, y: 600, speed: 0.5, headR: 30, nodeClass: 'volatile', shotHp: 5, type: '${mode}', alpha: 1, spine: [] },
          { x: 300, y: 860, speed: 8.0, headR: 28, nodeClass: 'standard', type: '${mode}', alpha: 1, spine: [] }
        ];
      })()`);
      await cdp.key('keyDown', 'KeyF', 'f', 70);
      await sleep(40);
      await cdp.key('keyUp', 'KeyF', 'f', 70);
      let pickedF10Grid = null;
      for (let k = 0; k < 16; k++) {
        await sleep(185);
        const f = await snap(`${mode.toUpperCase()} T10 [F] Sig f${k + 1}`);
        ultGifs[mode].push(f);
        if (k === 7) pickedF10Grid = await snap(`${mode.toUpperCase()} T10 [F] Peak`);
      }
      for (let w = 0; w < 25; w++) {
        const done = await cdp.evalExpr(`!SkillSystem.activeSignature && (window.chromeSynapseGame.getSkillDebugState().t10Render?.cannonDeployT ?? 0) === 0`);
        if (done) break;
        await sleep(120);
      }
      const t10FRes = await cdp.evalExpr(`(() => ({
        dealt: 2000 - window.chromeSynapseGame.getState().boss.hp,
        tier: window.chromeSynapseGame.getState().coreTier,
        combo: window.chromeSynapseGame.getState().combo,
        lives: window.chromeSynapseGame.getState().reflexLives,
        activeSig: Boolean(SkillSystem.activeSignature),
        idleCannon: window.chromeSynapseGame.getSkillDebugState().t10Render?.cannonDeployT ?? -1
      }))()`);
      ultGrid.push(pickedF10Grid);

      // [Q] Flux Pulse capture
      await cdp.evalExpr(`(() => {
        const st = window.chromeSynapseGame.getState();
        st.pulseMeter = 100; st.isPulseReady = true;
        st.particles = [
          { x: 540, y: 380, speed: 0.4, headR: 28, nodeClass: 'volatile', type: '${mode}', alpha: 1, spine: [] },
          { x: 740, y: 380, speed: 0.4, headR: 28, nodeClass: 'standard', type: '${mode}', alpha: 1, spine: [] }
        ];
      })()`);
      await cdp.key('keyDown', 'KeyQ', 'q', 81);
      await sleep(140);
      await cdp.key('keyUp', 'KeyQ', 'q', 81);
      const qSnap = await snap(`${mode.toUpperCase()} [Q] Flux Pulse`);
      if (mode !== 'helix') {
        modelGrid.push(qSnap);
      }
      showcaseGif.push(qSnap);
      await sleep(320);

      // Assertions
      if (t6Bench.perShot <= t5Bench.perShot) failures.push(`${mode} T6 perShot (${t6Bench.perShot}) <= T5 (${t5Bench.perShot})`);
      if (t10Idle.dbVer !== 'arcade443_helix_meteor_omega') failures.push(`${mode} wrong dbVer: ${t10Idle.dbVer}`);
      if (!t10Idle.t10Render || t10Idle.t10Render.cannonDeployT !== 0 || t10Idle.t10Render.gunDeployT !== 0) failures.push(`${mode} T10 not clean idle: ${JSON.stringify(t10Idle.t10Render)}`);
      if (!aLiveStats.goodStillAlive) failures.push(`${mode} T10 [A] beam harmed good nodes!`);
      if (aLiveStats.cannonDeployT <= 0) failures.push(`${mode} T10 [A] cannon failed to deploy`);
      if (mode === 'dynamo' && (!aLiveStats.hasLeft || !aLiveStats.hasCenter || !aLiveStats.hasRight)) {
        failures.push(`Dynamo T10 [A] not balanced Left+Middle+Right: ${JSON.stringify(aLiveStats)}`);
      }
      if (!aRetract || aRetract.cannonDeployT !== 0 || aRetract.gunDeployT !== 0) failures.push(`${mode} T10 post-A failed to retract cleanly`);
      if (t9UltRes.dealt !== expectedD9[mode] || t9UltRes.tier !== 9) failures.push(`${mode} T9 [D] mismatch: ${JSON.stringify(t9UltRes)}`);
      if (t10DUltRes.dealt !== expectedD10[mode] || t10DUltRes.tier !== 10 || t10DUltRes.lives !== 3 || t10DUltRes.idleCannon !== 0) {
        failures.push(`${mode} T10 [D] mismatch or tier drop: ${JSON.stringify(t10DUltRes)}`);
      }
      if (t10FRes.dealt !== expectedF10[mode] || t10FRes.dealt <= t10DUltRes.dealt || t10FRes.tier !== 10 || t10FRes.lives !== 3 || t10FRes.idleCannon !== 0) {
        failures.push(`${mode} T10 [F] mismatch or tier drop: ${JSON.stringify(t10FRes)}`);
      }

      report[mode] = { t5Bench, t6Bench, aLiveStats, t9UltRes, t10DUltRes, t10FRes };
      console.log(`[V441 DONE ${mode}]`, JSON.stringify(report[mode]));
    }

    buildVisualOutputs(tmpFramesDir, { artifactDir: ARTIFACT_DIR, ultGifs, ultGrid, modelGrid, showcaseGif });

    if (consoleErrors.length) failures.push('Console errors: ' + consoleErrors.join(' | '));
    if (pageErrors.length) failures.push('Page errors: ' + pageErrors.join(' | '));
    if (httpErrors.length) failures.push('HTTP errors: ' + httpErrors.join(' | '));

    console.log('[V441 REPORT]', JSON.stringify(report, null, 2));
    if (failures.length) {
      console.error('[V441 FAILURES]\n' + failures.join('\n'));
      process.exitCode = 1;
    } else {
      console.log('ALL_V441_CHECKS_PASS');
    }
  } finally {
    cdp.close();
    browserCdp.close();
    chrome.kill('SIGKILL');
    server.close();
    await sleep(250);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_) {}
    try { fs.rmSync(tmpFramesDir, { recursive: true, force: true }); } catch (_) {}
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
