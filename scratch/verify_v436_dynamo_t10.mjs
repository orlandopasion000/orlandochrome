import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { spawn } from 'node:child_process';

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
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  on(method, cb) { this.listeners.set(method, cb); }
  async evalExpr(expression) {
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text + ': ' + JSON.stringify(res.exceptionDetails.exception));
    }
    return res.result ? res.result.value : undefined;
  }
  async screenshotPng(clip = null) {
    const opts = { format: 'png' };
    if (clip) opts.clip = { ...clip, scale: 1 };
    const { data } = await this.send('Page.captureScreenshot', opts);
    return Buffer.from(data, 'base64');
  }
  async screenshotCanvasPng() {
    const dataUrl = await this.evalExpr(`document.getElementById('cgReflexCanvas')?.toDataURL('image/png') || ''`);
    if (dataUrl && dataUrl.startsWith('data:image/png;base64,')) {
      return Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64');
    }
    return this.screenshotPng();
  }
  close() { try { this.ws.close(); } catch (_) {} }
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function waitForActive(cdp) {
  for (let i = 0; i < 60; i++) {
    const ready = await cdp.evalExpr(`Boolean(window.chromeSynapseGame && window.chromeSynapseGame.getState().active)`);
    if (ready) return true;
    await sleep(120);
  }
  return false;
}

async function main() {
  const { server, port, httpErrors } = await startStaticServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v436-'));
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
  const stderrChunks = [];
  chrome.stderr.on('data', (d) => {
    const s = d.toString();
    stderrChunks.push(s);
    const m = s.match(/DevTools listening on (ws:\/\/[^\r\n]+)/);
    if (m) wsUrl = m[1];
  });
  for (let i = 0; i < 60 && !wsUrl; i++) await sleep(100);
  if (!wsUrl) throw new Error('Chrome failed to start: ' + stderrChunks.join(''));

  const browserCdp = new CDPClient(wsUrl);
  await browserCdp.connect();
  const { targetId } = await browserCdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browserCdp.send('Target.attachToTarget', { targetId, flatten: true });
  const pageWs = wsUrl.replace(/\/devtools\/browser\/.*/, `/devtools/page/${targetId}`);
  const cdp = new CDPClient(pageWs);
  await cdp.connect();

  const consoleErrors = [];
  const pageErrors = [];
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  cdp.on('Runtime.consoleAPICalled', (p) => {
    if (p.type === 'error') consoleErrors.push(p.args.map(a => a.value || a.description).join(' '));
  });
  cdp.on('Runtime.exceptionThrown', (p) => {
    pageErrors.push(p.exceptionDetails.text || JSON.stringify(p.exceptionDetails));
  });

  const failures = [];
  const tmpFramesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v436-frames-'));
  const manifest = {
    evolution: [],
    idle_steer_as: [],
    d_laser: [],
    f_signature: [],
    comparisons: [],
    mobile: []
  };
  let frameCounter = 0;
  function saveFrame(group, buf, label) {
    const p = path.join(tmpFramesDir, `${group}_${String(++frameCounter).padStart(3, '0')}.png`);
    fs.writeFileSync(p, buf);
    manifest[group].push({ path: p, label });
  }

  try {
    // ── 1. CHECK PROGRESSION, HELIX/METEOR CAPS, AND REVEAL TIMING ──
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=dynamo&tier=1` });
    if (!(await waitForActive(cdp))) throw new Error('Dynamo failed to activate');
    await sleep(650);

    // Asset readiness check for all 8 T10 assets
    const assetStatus = await cdp.evalExpr(`(async () => {
      const imgs = Array.from(document.images).map(i => ({ src: i.src, w: i.naturalWidth }));
      const urls = [
        'assets/core-dynamo-t10.png',
        'assets/core-dynamo-t10-body.png',
        'assets/core-dynamo-t10-body-nostow.png',
        'assets/core-dynamo-t10-stowed-cannon.png',
        'assets/core-dynamo-t10-scepter.png',
        'assets/core-dynamo-t10-guns.png',
        'assets/core-dynamo-t10-prism.png',
        'assets/core-dynamo-t10-showcase.png'
      ];
      const checks = await Promise.all(urls.map(u => new Promise(res => {
        const im = new Image();
        im.onload = () => res({ u, ok: im.naturalWidth > 0, w: im.naturalWidth, h: im.naturalHeight });
        im.onerror = () => res({ u, ok: false, w: 0, h: 0 });
        im.src = u + '?cb=' + Date.now();
      })));
      return checks;
    })()`);
    console.log('[T10 ASSET CHECK]', JSON.stringify(assetStatus));
    assetStatus.forEach((a) => { if (!a.ok) failures.push(`Missing/broken asset ${a.u}`); });

    // Combo progression: 159 -> T9, 160 -> T10 + Tier10DynamoReveal once; jump 120->185 triggers once
    const progRes = await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      st.roundBanner = null;
      st.particles.length = 0;
      st.score = 0;
      api.setCombo(159, false);
      const t159 = st.coreTier;
      const sigVis159 = !document.getElementById('ocDeskSigChip')?.classList.contains('oc-desk-sig-hidden');
      api.addCombo(1, true);
      const t160 = st.coreTier;
      const pill160 = document.getElementById('cgTierVal')?.textContent;
      const rev160 = api.getSkillDebugState().t10RevealActive;
      const sigVis160 = !document.getElementById('ocDeskSigChip')?.classList.contains('oc-desk-sig-hidden');
      // Calling setCombo(190) again should NOT restart reveal since lock is set
      api.skipTier10Reveal();
      const revAfterSkip = api.getSkillDebugState().t10RevealActive;
      api.setCombo(190, true);
      const revSecondCall = api.getSkillDebugState().t10RevealActive;
      // Jump 120 -> 185 from fresh T9
      api.setTier(9, false);
      api.setCombo(120, false);
      api.setCombo(185, true);
      const t185 = st.coreTier;
      const rev185 = api.getSkillDebugState().t10RevealActive;
      return { t159, sigVis159, t160, pill160, rev160, sigVis160, revAfterSkip, revSecondCall, t185, rev185 };
    })()`);
    console.log('[DYNAMO T10 PROGRESSION]', JSON.stringify(progRes));
    if (progRes.t159 !== 9 || progRes.sigVis159 || progRes.t160 !== 10 || progRes.pill160 !== 'X' || !progRes.rev160 || !progRes.sigVis160 || progRes.revAfterSkip || progRes.revSecondCall || progRes.t185 !== 10 || !progRes.rev185) {
      failures.push('Dynamo T10 progression mismatch: ' + JSON.stringify(progRes));
    }

    // Record real Evolution sequence (12 frames from t9 -> t10)
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      st.particles.length = 0;
      st.lastSpawnTime = performance.now() + 999999;
      st.roundBanner = null;
      api.setTier(9, false);
      api.setPointerX(0.5);
      api.setPointerY(0.74);
    })()`);
    await sleep(200);
    saveFrame('evolution', await cdp.screenshotCanvasPng(), 'Before T9');
    await cdp.evalExpr(`window.chromeSynapseGame.setTier(10, true);`);
    for (let f = 0; f < 13; f++) {
      await sleep(165);
      saveFrame('evolution', await cdp.screenshotCanvasPng(), `Evo t~${(f + 1) * 165}ms`);
    }
    const postEvo = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState()`);
    console.log('[POST EVO STATE]', JSON.stringify({ t10RevealActive: postEvo.t10RevealActive, t10Render: postEvo.t10Render }));
    if (postEvo.t10RevealActive) failures.push('Tier10DynamoReveal did not finish within 2.15s');

    // Helix now unlocks Tier X @ 160x too (clean parity check)
    for (const other of ['helix']) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${other}&tier=9` });
      if (!(await waitForActive(cdp))) throw new Error(`${other} failed to activate`);
      await sleep(450);
      const otherCheck = await cdp.evalExpr(`(() => {
        const api = window.chromeSynapseGame;
        const st = api.getState();
        st.coreAmmo = 40;
        api.setCombo(340, true);
        const t340 = st.coreTier;
        const rev = api.getSkillDebugState().t10RevealActive;
        const sigVis = !document.getElementById('ocDeskSigChip')?.classList.contains('oc-desk-sig-hidden');
        document.getElementById('cgTierPill')?.click();
        const wrapped = st.coreTier;
        api.setTier(9, false);
        return { t340, rev, sigVis, wrapped };
      })()`);
      console.log(`[T10 PARITY CHECK ${other}]`, JSON.stringify(otherCheck));
      if (otherCheck.t340 !== 10 || !otherCheck.rev || !otherCheck.sigVis || otherCheck.wrapped !== 1) {
        failures.push(`${other} Tier X parity or wrap failed: ${JSON.stringify(otherCheck)}`);
      }
    }

    // ── 2. RETURN TO DYNAMO T10: HITBOX PARITY, IDLE, STEER, A (SCEPTER), S (6 PODS) ──
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=dynamo&tier=9` });
    if (!(await waitForActive(cdp))) throw new Error('Dynamo T9->T10 reload failed');
    await sleep(500);
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      st.particles.length = 0; st.roundBanner = null; st.coreAmmo = 400;
      api.setPointerX(0.5); api.setPointerY(0.74);
    })()`);
    await sleep(250);

    // Measure Tier 9 vs Tier 10 hitbox + D laser comparison! (Freeze background wave spawns + give boss full fields so patrol stays centered!)
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      st.particles.length = 0; st.lastSpawnTime = performance.now() + 999999; st.roundBanner = null;
      api.setPointerX(0.5); api.setPointerY(0.74);
      st.boss = {
        phase: 'fighting', round: 3, bossId: 3, kind: 'singularity', name: 'MAGNETAR VORTEX', subtitle: 'ROUND 3 BOSS',
        x: 640, y: 180, targetY: 180, drawW: 242, movePhase: 0, recoilY: 0,
        dashState: { telegraphEnd: performance.now() + 60000, startX: 640, endX: 640 },
        hitR: 48, hp: 2000, maxHp: 2000, pylons: [], flashUntil: 0, hitFlashUntil: 0, enterAt: performance.now() - 2000
      };
    })()`);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD' });
    await sleep(620);
    saveFrame('comparisons', await cdp.screenshotCanvasPng(), 'T9 D Laser');
    await sleep(1650);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'd', code: 'KeyD' });
    const t9LaserSummary = await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const dbg = api.getSkillDebugState();
      const st = api.getState();
      const dealt = 2000 - st.boss.hp;
      st.boss = null;
      return { dealt, summary: dbg.lastNovaSummary };
    })()`);
    console.log('[T9 D LASER BASELINE]', JSON.stringify(t9LaserSummary));

    // Switch cleanly to Tier 10 without reveal and hold standard spawns during visual sequence capture
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      api.setTier(10, false);
      st.particles.length = 0; st.lastSpawnTime = performance.now() + 999999; st.roundBanner = null; st.coreAmmo = 400;
      st.boss = null;
    })()`);
    await sleep(250);

    // Idle frames
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'Idle 1');
    await sleep(260);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'Idle 2');
    // Steer left
    await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.32);`);
    await sleep(180);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'Steer Left');
    // Steer right
    await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.68);`);
    await sleep(240);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'Steer Right');
    // Recenter + A Gun hold (scepter bolts, cannon stays stowed)
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      api.setPointerX(0.5); api.setPointerY(0.74);
      st.playerShots.length = 0;
    })()`);
    await sleep(240);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA' });
    await sleep(180);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'A Gun Scepter 1');
    await sleep(180);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'A Gun Scepter 2');
    const aGunCheck = await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      const dbg = api.getSkillDebugState();
      const centerShots = st.playerShots.filter(s => s.t9Kind === 'astral_singularity_beam');
      const leftShots = st.playerShots.filter(s => s.isTier9Side && s.x < 610);
      const rightShots = st.playerShots.filter(s => s.isTier9Side && s.x > 670);
      return {
        shotCount: st.playerShots.length,
        centerCount: centerShots.length,
        leftCount: leftShots.length,
        rightCount: rightShots.length,
        cannonDeployT: dbg.t10Render ? dbg.t10Render.cannonDeployT : -1,
        scepterKickT: dbg.t10Render ? dbg.t10Render.scepterKickT : -1,
        centerX: centerShots[0] ? Math.round(centerShots[0].x) : 0
      };
    })()`);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA' });
    console.log('[T10 A BALANCED TRI-CANNON CHECK]', JSON.stringify(aGunCheck));
    if (aGunCheck.centerCount < 1 || aGunCheck.leftCount < 1 || aGunCheck.rightCount < 1 || aGunCheck.cannonDeployT <= 0 || Math.abs(aGunCheck.centerX - 640) > 24) {
      failures.push('T10 A gun failed balanced Middle+Left+Right rail rule: ' + JSON.stringify(aGunCheck));
    }

    // S Missiles from 6 wing pods (valid speed field on targets + verify 6 finite coordinates across left & right pods)
    await cdp.evalExpr(`(() => {
      const st = window.chromeSynapseGame.getState();
      st.particles = [
        { x: 420, y: 180, vx: 0, speed: 0.35, nodeClass: 'volatile', headR: 22, spine: [] },
        { x: 540, y: 160, vx: 0, speed: 0.35, nodeClass: 'volatile', headR: 22, spine: [] },
        { x: 740, y: 160, vx: 0, speed: 0.35, nodeClass: 'volatile', headR: 22, spine: [] },
        { x: 860, y: 180, vx: 0, speed: 0.35, nodeClass: 'volatile', headR: 22, spine: [] }
      ];
    })()`);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 's', code: 'KeyS' });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 's', code: 'KeyS' });
    await sleep(360);
    const sPodCheck = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState().activeMissiles`);
    console.log('[T10 S 6-POD MISSILES]', JSON.stringify(sPodCheck));
    const validPods = (sPodCheck || []).filter(m => Number.isFinite(m.x) && Number.isFinite(m.y));
    const hasLeft = validPods.some(m => m.x < 620);
    const hasRight = validPods.some(m => m.x > 660);
    if (validPods.length !== 6 || !hasLeft || !hasRight) {
      failures.push('T10 S expected 6 finite pod missiles split L/R, got: ' + JSON.stringify(sPodCheck));
    }
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'S 6-Pod Launch');
    await sleep(160);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'S In Flight');
    await sleep(260);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'Return Idle');

    // ── 3. TIER X D LASER: INSIDE vs EDGE vs OUTSIDE (0 DMG), + FPS PARITY ──
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=dynamo&tier=10` });
    await waitForActive(cdp);
    await sleep(450);
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      st.lastSpawnTime = performance.now() + 999999; st.roundBanner = null; st.coreAmmo = 400;
      if (typeof VoidbloomEngine !== 'undefined') { VoidbloomEngine.reset(); VoidbloomEngine.nextSpawnInMs = 999999; }
      api.setPointerX(0.5); api.setPointerY(0.74);
      st.particles = [{ x: 180, y: 200, vx: 0, vy: 0.05, nodeClass: 'volatile', headR: 22 }];
      st.boss = {
        phase: 'fighting', round: 3, bossId: 3, kind: 'singularity', name: 'MAGNETAR VORTEX',
        x: 640, y: 180, targetY: 180, drawW: 242, movePhase: 0, recoilY: 0,
        dashState: { telegraphEnd: performance.now() + 60000, startX: 640, endX: 640 },
        nextAttackAt: performance.now() + 60000, nextHazardAt: performance.now() + 60000,
        hitR: 48, hp: 2000, maxHp: 2000, pylons: [], flashUntil: 0, hitFlashUntil: 0, enterAt: performance.now() - 2000
      };
    })()`);
    await sleep(220);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD' });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'd', code: 'KeyD' });
    for (let f = 0; f < 13; f++) {
      await sleep(130);
      const png = await cdp.screenshotCanvasPng();
      saveFrame('d_laser', png, `D Laser t~${(f + 1) * 130}ms`);
      if (f === 3) saveFrame('comparisons', png, 'T10 D Laser');
    }
    await sleep(700);
    const t10DInside = await cdp.evalExpr(`(() => {
      const st = window.chromeSynapseGame.getState();
      const dbg = window.chromeSynapseGame.getSkillDebugState();
      const outHazAlive = st.particles.some(p => Math.abs(p.x - 180) < 30);
      const dealt = 2000 - st.boss.hp;
      return { dealt, outHazAlive, summary: dbg.lastNovaSummary, idleCannonDeployT: dbg.t10Render ? dbg.t10Render.cannonDeployT : -1 };
    })()`);
    console.log('[T10 D INSIDE + OUTSIDE HAZ]', JSON.stringify(t10DInside));
    if (t10DInside.dealt !== 1104 || !t10DInside.outHazAlive || t10DInside.idleCannonDeployT !== 0) {
      failures.push('T10 D inside/outside hazard/recovery failed: ' + JSON.stringify(t10DInside));
    }

    // Outside-lane Boss test (must take strictly 0!) + Edge grazing test (must hit!)
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=dynamo&tier=10` });
    await waitForActive(cdp);
    await sleep(450);
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      api.setPointerX(0.5); api.setPointerY(0.74);
      st.particles.length = 0; st.lastSpawnTime = performance.now() + 999999; st.roundBanner = null;
      st.boss = {
        phase: 'fighting', round: 3, bossId: 3, kind: 'singularity', name: 'MAGNETAR VORTEX',
        x: 920, y: 180, targetY: 180, drawW: 242, movePhase: 0, recoilY: 0,
        dashState: { telegraphEnd: performance.now() + 60000, startX: 920, endX: 920 },
        hitR: 48, hp: 2000, maxHp: 2000, pylons: [], flashUntil: 0, hitFlashUntil: 0, enterAt: performance.now() - 2000
      };
    })()`);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD' });
    await sleep(2650);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'd', code: 'KeyD' });
    const outDmg = await cdp.evalExpr(`2000 - window.chromeSynapseGame.getState().boss.hp`);
    console.log('[T10 D OUTSIDE BOSS DMG]', outDmg);
    if (outDmg !== 0) failures.push(`T10 D dealt ${outDmg} damage outside narrow laser lane (expected 0)`);

    // Edge grazing hit test (player center ~621..640; boss edge hits [cx-24..cx+24] -> full 1008!)
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=dynamo&tier=10` });
    await waitForActive(cdp);
    await sleep(450);
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      api.setPointerX(0.5); api.setPointerY(0.74);
      st.particles.length = 0; st.lastSpawnTime = performance.now() + 999999; st.roundBanner = null;
      const cxCur = Math.round(api.getSkillDebugState().t10Render?.cx || 640);
      const gx = cxCur + 48 + 18;
      st.boss = {
        phase: 'fighting', round: 3, bossId: 3, kind: 'singularity', name: 'MAGNETAR VORTEX',
        x: gx, y: 180, targetY: 180, drawW: 242, movePhase: 0, recoilY: 0,
        dashState: { telegraphEnd: performance.now() + 60000, startX: gx, endX: gx },
        hitR: 48, hp: 2000, maxHp: 2000, pylons: [], flashUntil: 0, hitFlashUntil: 0, enterAt: performance.now() - 2000
      };
    })()`);
    await sleep(160);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD' });
    await sleep(2650);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'd', code: 'KeyD' });
    const edgeDmg = await cdp.evalExpr(`2000 - window.chromeSynapseGame.getState().boss.hp`);
    console.log('[T10 D EDGE GRAZING DMG]', edgeDmg);
    if (edgeDmg !== 1104) failures.push(`T10 D edge grazing dealt ${edgeDmg} (expected 1104)`);

    // 30 / 60 / 120 FPS fixed-dt parity test on Tier X Dynamo Rail Laser
    const fpsRes = await cdp.evalExpr(`({
      fps30: window.chromeSynapseGame.testT10FpsParity(33.3333),
      fps60: window.chromeSynapseGame.testT10FpsParity(16.6667),
      fps120: window.chromeSynapseGame.testT10FpsParity(8.3333)
    })`);
    console.log('[T10 D FPS PARITY 30/60/120]', JSON.stringify(fpsRes));
    if (fpsRes.fps30 !== 1104 || fpsRes.fps60 !== 1104 || fpsRes.fps120 !== 1104) {
      failures.push('T10 D FPS parity mismatch: ' + JSON.stringify(fpsRes));
    }

    // ── 4. TIER X F SIGNATURE (TEMPEST ARRAY) + COOLDOWN SEPARATION + DEDUPLICATION ──
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=dynamo&tier=10` });
    await waitForActive(cdp);
    await sleep(450);
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      api.setPointerX(0.5); api.setPointerY(0.74);
      st.particles.length = 0; st.lastSpawnTime = performance.now() + 999999; st.roundBanner = null;
      st.boss = {
        phase: 'fighting', round: 3, bossId: 3, kind: 'singularity', name: 'MAGNETAR VORTEX',
        x: 640, y: 170, targetY: 170, drawW: 242, movePhase: 0, recoilY: 0,
        dashState: { telegraphEnd: performance.now() + 60000, startX: 640, endX: 640 },
        hitR: 48, hp: 2000, maxHp: 2000, pylons: [], flashUntil: 0, hitFlashUntil: 0, enterAt: performance.now() - 2000
      };
    })()`);
    await sleep(160);
    // Simultaneous KeyF + #ocDeskSigChip.click() while KeyF released immediately after tap -> strictly ONE activation!
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'f', code: 'KeyF' });
    await cdp.evalExpr(`document.getElementById('ocDeskSigChip')?.click();`);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'f', code: 'KeyF' });
    for (let f = 0; f < 14; f++) {
      await sleep(125);
      saveFrame('f_signature', await cdp.screenshotCanvasPng(), `F Sig t~${(f + 1) * 125}ms`);
    }
    await sleep(600);
    const sigRes = await cdp.evalExpr(`(() => {
      const st = window.chromeSynapseGame.getState();
      const dbg = window.chromeSynapseGame.getSkillDebugState();
      return {
        dealt: 2000 - st.boss.hp,
        summary: dbg.lastSignatureSummary,
        ultCdMs: dbg.ultCdMs,
        signatureCdMs: dbg.signatureCdMs,
        activeSignature: dbg.activeSignature,
        idleCannonDeployT: dbg.t10Render ? dbg.t10Render.cannonDeployT : -1
      };
    })()`);
    console.log('[T10 F SIGNATURE RESULT]', JSON.stringify(sigRes));
    if (sigRes.dealt !== 1480 || sigRes.dealt <= t10DInside.dealt || sigRes.ultCdMs !== 0 || sigRes.signatureCdMs <= 25000 || sigRes.activeSignature !== null || sigRes.summary.activationId !== 1 || sigRes.idleCannonDeployT !== 0) {
      failures.push('T10 F Signature failed balance/cooldown/dedup checks: ' + JSON.stringify(sigRes));
    }

    // ── 5. DESKTOP + MOBILE FRAMING & TOUCH CLUSTER NON-OVERLAP ──
    saveFrame('mobile', await cdp.screenshotPng(), 'Desktop 1280x800');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 393, height: 852, deviceScaleFactor: 2, mobile: true, hasTouch: true });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=dynamo&tier=10&touch_preview=1` });
    await waitForActive(cdp);
    await sleep(600);
    const mobPortCheck = await cdp.evalExpr(`(() => {
      const ids = ['ocTouchSigBtn', 'ocTouchUltBtn', 'ocTouchSkill2Btn', 'ocTouchGunBtn', 'ocTouchPulseBtn', 'ocVirtualJoystickWrap'];
      const rects = {};
      for (const id of ids) {
        const el = document.getElementById(id);
        if (!el) return { error: 'Missing ' + id };
        const r = el.getBoundingClientRect();
        rects[id] = { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) };
      }
      const overlap = [];
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          const a = rects[ids[i]], b = rects[ids[j]];
          if (a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t) overlap.push(ids[i] + '<->' + ids[j]);
        }
      }
      return { rects, overlap };
    })()`);
    console.log('[MOBILE PORTRAIT 393x852]', JSON.stringify(mobPortCheck));
    if (mobPortCheck.error || mobPortCheck.overlap.length > 0) {
      failures.push('Mobile portrait touch layout error/overlap: ' + JSON.stringify(mobPortCheck));
    }
    saveFrame('mobile', await cdp.screenshotPng(), 'Mobile Portrait 393x852');

    // Mobile SE 375x667 non-overlap + touch #ocTouchSigBtn tap test
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 667, deviceScaleFactor: 2, mobile: true, hasTouch: true });
    await sleep(450);
    const mobSeCheck = await cdp.evalExpr(`(() => {
      const ids = ['ocTouchSigBtn', 'ocTouchUltBtn', 'ocTouchSkill2Btn', 'ocTouchGunBtn', 'ocTouchPulseBtn', 'ocVirtualJoystickWrap'];
      const rects = {};
      for (const id of ids) {
        const r = document.getElementById(id).getBoundingClientRect();
        rects[id] = { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) };
      }
      const overlap = [];
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          const a = rects[ids[i]], b = rects[ids[j]];
          if (a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t) overlap.push(ids[i] + '<->' + ids[j]);
        }
      }
      const sigBtn = document.getElementById('ocTouchSigBtn');
      const rectS = sigBtn.getBoundingClientRect();
      return { overlap, sigCenter: { x: Math.round((rectS.left + rectS.right) * 0.5), y: Math.round((rectS.top + rectS.bottom) * 0.5) } };
    })()`);
    console.log('[MOBILE SE 375x667]', JSON.stringify(mobSeCheck));
    if (mobSeCheck.overlap.length > 0) failures.push('Mobile 375x667 touch overlap: ' + JSON.stringify(mobSeCheck));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: mobSeCheck.sigCenter.x, y: mobSeCheck.sigCenter.y, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(160);
    const mobTouchSig = await cdp.evalExpr(`(() => {
      // Fallback pointer event check if synthetic touch didn't synthesize pointerdown in headless
      const api = window.chromeSynapseGame;
      let dbg = api.getSkillDebugState();
      if (!dbg.activeSignature) {
        const btn = document.getElementById('ocTouchSigBtn');
        btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 99, clientX: 200, clientY: 500 }));
        btn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 99 }));
        dbg = api.getSkillDebugState();
      }
      return Boolean(dbg.activeSignature && dbg.signatureCdMs > 0);
    })()`);
    console.log('[MOBILE TOUCH SIG ACTIVATED]', mobTouchSig);
    if (!mobTouchSig) failures.push('#ocTouchSigBtn touch activation failed');

    // Landscape 667x375
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 667, height: 375, deviceScaleFactor: 2, mobile: true, hasTouch: true });
    await sleep(450);
    const mobLandCheck = await cdp.evalExpr(`(() => {
      const ids = ['ocTouchSigBtn', 'ocTouchUltBtn', 'ocTouchSkill2Btn', 'ocTouchGunBtn', 'ocTouchPulseBtn', 'ocVirtualJoystickWrap'];
      const rects = {};
      for (const id of ids) {
        const r = document.getElementById(id).getBoundingClientRect();
        rects[id] = { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) };
      }
      const overlap = [];
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          const a = rects[ids[i]], b = rects[ids[j]];
          if (a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t) overlap.push(ids[i] + '<->' + ids[j]);
        }
      }
      return { overlap, rects };
    })()`);
    console.log('[MOBILE LANDSCAPE 667x375]', JSON.stringify(mobLandCheck));
    if (mobLandCheck.overlap.length > 0) {
      failures.push('Mobile landscape touch overlap: ' + JSON.stringify(mobLandCheck));
    }
    saveFrame('mobile', await cdp.screenshotPng(), 'Mobile Landscape 667x375');

    // Write manifest for Python GIF/Keystrip compositor
    const manifestPath = path.join(tmpFramesDir, 'manifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify({
      artifactDir: ARTIFACT_DIR,
      manifest,
      stats: { t9LaserSummary, t10DInside, sigRes }
    }, null, 2));

    console.log('[RENDER MANIFEST]', manifestPath);
  } finally {
    cdp.close();
    browserCdp.close();
    try { chrome.kill(); } catch (_) {}
    server.close();
  }

  if (httpErrors.length) failures.push('HTTP errors: ' + httpErrors.join('; '));
  if (consoleErrors.length) failures.push('Console errors: ' + consoleErrors.join('; '));
  if (pageErrors.length) failures.push('Page errors: ' + pageErrors.join('; '));

  // Build GIFs, Keystrips & Comparison sheets cleanly via Pillow
  const pyOut = await new Promise((resolve, reject) => {
    const py = spawn('python', ['-c', `
import json
from pathlib import Path
from PIL import Image, ImageDraw

with open(r"${tmpFramesDir}\\manifest.json", "r", encoding="utf-8") as f:
    doc = json.load(f)
art = Path(doc["artifactDir"])
m = doc["manifest"]

def build_gif_and_strip(group, name):
    items = m[group]
    if not items: return
    frames = []
    for it in items:
        im = Image.open(it["path"]).convert("RGB")
        im.thumbnail((640, 400), Image.Resampling.LANCZOS)
        frames.append(im)
    frames[0].save(art / f"{name}.gif", save_all=True, append_images=frames[1:], duration=170, loop=0, optimize=True)
    cols = 4
    rows = (len(frames) + cols - 1) // cols
    tw, th = 360, 240
    strip = Image.new("RGB", (cols * tw + 20, rows * th + 20), (8, 12, 22))
    dr = ImageDraw.Draw(strip)
    for i, it in enumerate(items):
        r, c = divmod(i, cols)
        x0, y0 = 10 + c * tw, 10 + r * th
        im = Image.open(it["path"]).convert("RGB")
        im.thumbnail((tw - 10, th - 28), Image.Resampling.LANCZOS)
        strip.paste(im, (x0 + (tw - im.width)//2, y0 + 22))
        dr.rectangle([x0+2, y0+2, x0+tw-4, y0+th-4], outline=(56, 189, 248))
        dr.text((x0 + 8, y0 + 5), it["label"], fill=(224, 242, 254))
    strip.save(art / f"{name}_strip.png")

for g, n in [
    ("evolution", "v436_dynamo_t10_evolution"),
    ("idle_steer_as", "v436_dynamo_t10_idle_steer_as"),
    ("d_laser", "v436_dynamo_t10_d_laser"),
    ("f_signature", "v436_dynamo_t10_f_signature"),
]:
    build_gif_and_strip(g, n)

# Build Tier IX vs Tier X Laser Comparison Sheet
if len(m["comparisons"]) >= 2:
    comp = Image.new("RGB", (1320, 560), (8, 12, 22))
    dr = ImageDraw.Draw(comp)
    for idx, it in enumerate(m["comparisons"][:2]):
        im = Image.open(it["path"]).convert("RGB")
        im.thumbnail((630, 440), Image.Resampling.LANCZOS)
        x0 = 20 + idx * 650
        comp.paste(im, (x0, 55))
        dr.rectangle([x0-2, 53, x0+im.width+2, 55+im.height+2], outline=(56, 189, 248))
        dr.text((x0, 18), it["label"], fill=(253, 224, 71))
    s = doc["stats"]
    dr.text((20, 515), f"T9 D Laser: dmg={s['t9LaserSummary']['dealt']} | T10 D Laser: dmg={s['t10DInside']['dealt']} (halfLane=24px) | T10 F Tempest: dmg={s['sigRes']['dealt']}", fill=(165, 243, 252))
    comp.save(art / "v436_dynamo_t9_vs_t10_laser.png")

# Build Desktop + Mobile Framing Sheet
if m["mobile"]:
    mob = Image.new("RGB", (1360, 520), (8, 12, 22))
    dr = ImageDraw.Draw(mob)
    xs = [20, 580, 920]
    for idx, it in enumerate(m["mobile"][:3]):
        im = Image.open(it["path"]).convert("RGB")
        max_w = 530 if idx == 0 else (310 if idx == 1 else 420)
        im.thumbnail((max_w, 450), Image.Resampling.LANCZOS)
        mob.paste(im, (xs[idx], 48))
        dr.text((xs[idx], 16), it["label"], fill=(224, 242, 254))
    mob.save(art / "v436_dynamo_t10_mobile_framing.png")
print("MEDIA_COMPOSED_OK")
`], { stdio: 'pipe' });
    let out = '';
    py.stdout.on('data', d => out += d.toString());
    py.stderr.on('data', d => out += d.toString());
    py.on('close', (code) => code === 0 ? resolve(out) : reject(new Error(out)));
  });
  console.log(pyOut.trim());

  if (failures.length) {
    console.error('[FAILURES]\n' + failures.join('\n'));
    process.exit(1);
  }
  console.log('ALL V436 DYNAMO T10 CHECKS PASSED CLEANLY!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
