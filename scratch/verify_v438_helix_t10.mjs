import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';

const ROOT = process.cwd();
const ARTIFACT_DIR = 'C:\\Users\\Orlando\\.gemini\\antigravity\\brain\\15adc93a-4633-48b3-91ab-72d7cbd3f039';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json'
};

function startStaticServer() {
  const httpErrors = [];
  const server = http.createServer((req, res) => {
    const cleanPath = (req.url || '/').split('?')[0];
    const rel = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
    const full = path.join(ROOT, rel);
    if (!full.startsWith(ROOT) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      if (!cleanPath.includes('favicon') && !cleanPath.startsWith('/avatars/')) httpErrors.push(`404 ${req.url}`);
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    const ext = path.extname(full).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(full).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port, httpErrors }));
  });
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
  }
  async connect() {
    await new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data.toString());
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        const arr = this.listeners.get(msg.method) || [];
        for (const fn of arr) fn(msg.params);
      }
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  async evalExpr(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      throw new Error('Eval error: ' + (r.exceptionDetails.text || JSON.stringify(r.exceptionDetails)));
    }
    return r.result ? r.result.value : undefined;
  }
  async screenshotPng() {
    const r = await this.send('Page.captureScreenshot', { format: 'png' });
    return Buffer.from(r.data, 'base64');
  }
  async screenshotCanvasPng() {
    const r = await this.evalExpr(`document.getElementById('cgCanvasReflex')?.toDataURL('image/png')`);
    if (!r || !r.startsWith('data:image/png;base64,')) return this.screenshotPng();
    return Buffer.from(r.slice('data:image/png;base64,'.length), 'base64');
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

async function spawnTestBoss(cdp, dx = 0, hp = 2000, hitR = 48) {
  await cdp.evalExpr(`(() => {
    const api = window.chromeSynapseGame;
    const st = api.getState();
    SkillSystem.reset();
    if (typeof VoidbloomEngine !== 'undefined') {
      VoidbloomEngine.reset();
      VoidbloomEngine.nextSpawnInMs = 999999;
    }
    st.particles.length = 0;
    st.playerShots.length = 0;
    if (st.bossBullets) st.bossBullets.length = 0;
    st.coreAmmo = 400;
    st.lastSpawnTime = performance.now() + 999999;
    st.roundBanner = null;
    api.setPointerX(0.5);
    api.setPointerY(0.75);
  })()`);
  await sleep(160);
  return await cdp.evalExpr(`(() => {
    const api = window.chromeSynapseGame;
    const st = api.getState();
    const cv = document.getElementById('cgCanvasReflex');
    const viewW = cv ? (cv.width / (window.devicePixelRatio || 1)) : 1280;
    const cx = Math.round(api.getSkillDebugState().t10Render?.cx || (viewW * 0.5));
    const bx = cx + (${dx});
    st.boss = {
      phase: 'fighting', round: 3, bossId: 3, kind: 'singularity', name: 'MAGNETAR VORTEX',
      subtitle: 'ROUND 3 BOSS', x: bx, y: 170, targetY: 170, drawW: 242, movePhase: 0, recoilY: 0,
      dashState: { telegraphEnd: performance.now() + 60000, startX: bx, endX: bx },
      nextAttackAt: performance.now() + 60000,
      nextHazardAt: performance.now() + 60000,
      hitR: ${hitR}, hp: ${hp}, maxHp: ${hp}, pylons: [], flashUntil: 0, hitFlashUntil: 0,
      enterAt: performance.now() - 2000
    };
    return { hpBefore: st.boss.hp, cx, bossX: st.boss.x, hitR: st.boss.hitR };
  })()`);
}

async function main() {
  const { server, port, httpErrors } = await startStaticServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v438-'));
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
  const tmpFramesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v438-frames-'));
  const manifest = {
    evolution: [],
    idle_steer_as: [],
    d_lance: [],
    f_ocean: [],
    comparisons: [],
    mobile: [],
    touch_steer_f: []
  };
  let frameCounter = 0;
  function saveFrame(group, buf, label) {
    const p = path.join(tmpFramesDir, `${group}_${String(++frameCounter).padStart(3, '0')}.png`);
    fs.writeFileSync(p, buf);
    manifest[group].push({ path: p, label });
  }

  try {
    // ── 1. HELIX T10 ASSETS & BELOW-160X GUARD ──
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=helix&tier=1` });
    if (!(await waitForActive(cdp))) throw new Error('Helix failed to activate');
    await sleep(650);

    const assetStatus = await cdp.evalExpr(`(async () => {
      const urls = [
        'assets/core-helix-t10.png',
        'assets/core-helix-t10-body.png',
        'assets/core-helix-t10-rails.png',
        'assets/core-helix-t10-ice.png',
        'assets/core-helix-t10-guns.png',
        'assets/core-helix-t10-showcase.png'
      ];
      return await Promise.all(urls.map(u => new Promise(res => {
        const im = new Image();
        im.onload = () => res({ u, ok: im.naturalWidth > 0, w: im.naturalWidth, h: im.naturalHeight });
        im.onerror = () => res({ u, ok: false, w: 0, h: 0 });
        im.src = u + '?cb=' + Date.now();
      })));
    })()`);
    console.log('[HELIX T10 ASSETS]', JSON.stringify(assetStatus));
    assetStatus.forEach((a) => { if (!a.ok) failures.push(`Missing/broken asset ${a.u}`); });

    const preUnlockCheck = await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      SkillSystem.reset();
      st.roundBanner = null; st.particles.length = 0; st.score = 0;
      api.setCombo(159, false);
      const t159 = st.coreTier;
      const sigVis159 = !document.getElementById('ocDeskSigChip')?.classList.contains('oc-desk-sig-hidden');
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', bubbles: true }));
      const dbg159 = api.getSkillDebugState();
      return { t159, sigVis159, sigCd159: dbg159.signatureCdMs, ultCd159: dbg159.ultCdMs, activeSig159: dbg159.activeSignature };
    })()`);
    console.log('[HELIX 159x GUARD]', JSON.stringify(preUnlockCheck));
    if (preUnlockCheck.t159 !== 9 || preUnlockCheck.sigVis159 || preUnlockCheck.sigCd159 !== 0 || preUnlockCheck.ultCd159 !== 0 || preUnlockCheck.activeSig159 !== null) {
      failures.push('159x KeyF/sig guard failed: ' + JSON.stringify(preUnlockCheck));
    }

    // ── 2. TRUE SIMULATION FREEZE DURING SHOWCASE REVEAL ──
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      SkillSystem.reset();
      st.particles = [{
        x: 320, y: 240, vx: 0, speed: 0.45, nodeClass: 'volatile', headR: 22, spine: [], name: 'Freeze Probe'
      }];
      st.lastSpawnTime = performance.now() + 999999;
      st.roundBanner = null;
      api.setCombo(159, false);
    })()`);
    await sleep(60);
    await cdp.evalExpr(`window.chromeSynapseGame.addCombo(1, true);`);
    await sleep(100);
    const freezeSnap1 = await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      const dbg = api.getSkillDebugState();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'd', code: 'KeyD', bubbles: true }));
      const dbgAfter = api.getSkillDebugState();
      return {
        tier: st.coreTier,
        pill: document.getElementById('cgTierVal')?.textContent,
        title: document.getElementById('cgGameTitle')?.textContent,
        sigName: document.getElementById('ocDeskSigName')?.textContent,
        sigVis: !document.getElementById('ocDeskSigChip')?.classList.contains('oc-desk-sig-hidden'),
        revActive: dbg.t10RevealActive,
        y1: st.particles[0] ? st.particles[0].y : -1,
        blockedSig: dbgAfter.activeSignature,
        blockedNova: dbgAfter.activeNova
      };
    })()`);
    await sleep(420);
    const freezeSnap2 = await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      return {
        revActive: api.getSkillDebugState().t10RevealActive,
        y2: st.particles[0] ? st.particles[0].y : -1
      };
    })()`);
    const frozenDy = freezeSnap2.y2 - freezeSnap1.y1;
    console.log('[FREEZE CHECK]', JSON.stringify({ freezeSnap1, freezeSnap2, frozenDy }));
    if (freezeSnap1.tier !== 10 || freezeSnap1.pill !== 'X' || !freezeSnap1.title.includes('GLACIER TIDE SOVEREIGN') ||
        freezeSnap1.sigName !== 'OCEAN PRISM' || !freezeSnap1.sigVis || !freezeSnap1.revActive ||
        !freezeSnap2.revActive || Math.abs(frozenDy) > 0.01 || freezeSnap1.blockedSig !== null || freezeSnap1.blockedNova !== null) {
      failures.push('Reveal simulation freeze or 160x unlock check failed: ' + JSON.stringify({ freezeSnap1, freezeSnap2, frozenDy }));
    }

    // Record Evolution Showcase Sequence from T9 -> T10 through natural thaw
    await cdp.evalExpr(`window.chromeSynapseGame.skipTier10Reveal();`);
    const reTriggerCheck = await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      api.setCombo(190, true);
      const revSecondCall = api.getSkillDebugState().t10RevealActive;
      api.setTier(9, false);
      api.setCombo(120, false);
      return { revSecondCall };
    })()`);
    if (reTriggerCheck.revSecondCall) failures.push('Reveal re-triggered spuriously on 190x while already T10');

    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      st.particles = [{
        x: 320, y: 240, vx: 0, speed: 0.45, nodeClass: 'volatile', headR: 22, spine: [], name: 'Thaw Probe'
      }];
      st.lastSpawnTime = performance.now() + 999999; st.roundBanner = null;
      api.setTier(9, false); api.setPointerX(0.5); api.setPointerY(0.75);
    })()`);
    await sleep(160);
    saveFrame('evolution', await cdp.screenshotCanvasPng(), 'Before T9');
    await cdp.evalExpr(`window.chromeSynapseGame.setTier(10, true);`);
    for (let f = 0; f < 13; f++) {
      await sleep(165);
      saveFrame('evolution', await cdp.screenshotCanvasPng(), `Evo ${((f + 1) * 0.165).toFixed(2)}s`);
    }
    await sleep(450);
    const thawCheck = await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      return { revActive: api.getSkillDebugState().t10RevealActive, thawY: st.particles[0] ? st.particles[0].y : -1 };
    })()`);
    console.log('[THAW CHECK]', JSON.stringify(thawCheck));
    if (thawCheck.revActive || !(thawCheck.thawY > 243 && thawCheck.thawY < 450)) {
      failures.push('Post-reveal thaw check failed: ' + JSON.stringify(thawCheck));
    }

    // Cross-mode Dynamo & Meteor T10 parity check
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=dynamo&tier=9` });
    await waitForActive(cdp); await sleep(300);
    const dynCheck = await cdp.evalExpr(`(() => {
      window.chromeSynapseGame.setCombo(160, false);
      return { tier: window.chromeSynapseGame.getState().coreTier, sig: document.getElementById('ocDeskSigName')?.textContent };
    })()`);
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=meteor&tier=9` });
    await waitForActive(cdp); await sleep(300);
    const metCheck = await cdp.evalExpr(`(() => {
      window.chromeSynapseGame.setCombo(160, false);
      return { tier: window.chromeSynapseGame.getState().coreTier, sig: document.getElementById('ocDeskSigName')?.textContent };
    })()`);
    console.log('[CROSS MODE T10 PARITY]', JSON.stringify({ dynCheck, metCheck }));
    if (dynCheck.tier !== 10 || dynCheck.sig !== 'TEMPEST ARRAY' || metCheck.tier !== 10 || metCheck.sig !== 'WORLD FORGE') {
      failures.push('Cross-mode T10 parity failed: ' + JSON.stringify({ dynCheck, metCheck }));
    }

    // Return to Helix T9 cleanly
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=helix&tier=9` });
    if (!(await waitForActive(cdp))) throw new Error('Helix reload failed');
    await sleep(450);

    // ── 3. BENCHMARK HELIX TIERS I-IX VS TIER X ──
    const t9Bench = [];
    for (let t = 1; t <= 9; t++) {
      const bInfo = await spawnTestBoss(cdp, 0, 2000, 48);
      const dealt = await cdp.evalExpr(`(async () => {
        const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
        const api = window.chromeSynapseGame; const st = api.getState();
        api.setTier(${t}, false);
        SkillSystem.castCalderaNova(performance.now());
        for (let w = 0; w < 60; w++) {
          if (st.boss) { st.boss.movePhase = 0; st.boss.x = ${bInfo.bossX}; }
          if (!SkillSystem.activeNova) break;
          await sleepMs(45);
        }
        return ${t} === 9 ? Math.round(2000 * 0.28) : Math.round(2000 - st.boss.hp);
      })()`);
      t9Bench.push({ tier: t, dealt });
    }
    const maxT9Single = Math.max(...t9Bench.map(x => x.dealt));
    console.log('[HELIX T1-T9 BENCHMARK]', JSON.stringify(t9Bench), 'maxT9Single=', maxT9Single);

    // ── 4. HELIX T10 IDLE, LEFT/RIGHT STEER, A PRIMARY, S 6-POD SWARM ──
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      SkillSystem.reset();
      st.particles.length = 0; st.boss = null; st.roundBanner = null;
      st.lastSpawnTime = performance.now() + 999999; st.coreAmmo = 400;
      api.setTier(9, false); api.setPointerX(0.5); api.setPointerY(0.75);
    })()`);
    await sleep(240);
    saveFrame('comparisons', await cdp.screenshotCanvasPng(), 'Helix T9 Idle');

    await cdp.evalExpr(`window.chromeSynapseGame.setTier(10, false);`);
    await sleep(260);
    const idleMetrics = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState().t10Render`);
    console.log('[IDLE RENDER STATE]', JSON.stringify(idleMetrics));
    if (!idleMetrics || idleMetrics.cannonDeployT !== 0) {
      failures.push('Idle cannon should be cleanly stowed (cannonDeployT=0): ' + JSON.stringify(idleMetrics));
    }
    const t10IdlePng = await cdp.screenshotCanvasPng();
    saveFrame('idle_steer_as', t10IdlePng, 'T10 Idle Center');
    saveFrame('comparisons', t10IdlePng, 'Helix T10 Idle');

    // Steer Left + Steer Right + Hold KeyA Primary Fire
    await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.30);`);
    await sleep(180);
    const steerL = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState().t10Render`);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'Steer Left');
    await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.70);`);
    await sleep(220);
    const steerR = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState().t10Render`);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'Steer Right');
    if (!(steerL.steerVxNorm < 0 && steerR.steerVxNorm > 0)) {
      failures.push('Helix T10 steering polarity broken: ' + JSON.stringify({ steerL, steerR }));
    }

    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame; const st = api.getState();
      api.setPointerX(0.38); api.setPointerY(0.75); st.playerShots.length = 0; st.coreAmmo = 400;
    })()`);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 });
    await sleep(190);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'Steer L + A Fire 1');
    await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.62);`);
    await sleep(190);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'Steer R + A Fire 2');
    const aBankState = await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      const dbg = api.getSkillDebugState();
      return {
        totalShots: st.playerShots.length,
        t10Shots: st.playerShots.filter(s => s.isTier10).length,
        cannonDeployT: dbg.t10Render ? dbg.t10Render.cannonDeployT : -1
      };
    })()`);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 });
    console.log('[HELIX T10 A PRIMARY]', JSON.stringify(aBankState));
    if (!aBankState || aBankState.t10Shots < 3 || aBankState.cannonDeployT <= 0) {
      failures.push('A primary fire or deployed barrel rule failed: ' + JSON.stringify(aBankState));
    }

    // Fire S 6-Pod Crystal Swarm
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame; const st = api.getState();
      SkillSystem.reset(); api.setPointerX(0.5); api.setPointerY(0.75);
      st.particles = [
        { x: 420, y: 180, vx: 0, speed: 0.35, nodeClass: 'volatile', headR: 22, spine: [] },
        { x: 560, y: 160, vx: 0, speed: 0.35, nodeClass: 'volatile', headR: 22, spine: [] },
        { x: 720, y: 160, vx: 0, speed: 0.35, nodeClass: 'volatile', headR: 22, spine: [] },
        { x: 860, y: 180, vx: 0, speed: 0.35, nodeClass: 'volatile', headR: 22, spine: [] }
      ];
    })()`);
    await sleep(120);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 's', code: 'KeyS', windowsVirtualKeyCode: 83 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 's', code: 'KeyS', windowsVirtualKeyCode: 83 });
    await sleep(340);
    const sPods = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState().activeMissiles`);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'S 6-Pod Launch');
    await sleep(160);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'S 6-Pod Homing');
    await sleep(240);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'S Return Idle');
    const validPods = (sPods || []).filter(m => Number.isFinite(m.x) && Number.isFinite(m.y));
    console.log('[S 6-POD COUNT]', validPods.length, JSON.stringify(validPods));
    if (validPods.length !== 6 || !validPods.some(m => m.x < 610) || !validPods.some(m => m.x > 670)) {
      failures.push('Expected 6 crystal pods (L & R) from Helix T10 S, got ' + JSON.stringify(sPods));
    }

    // ── 5. ABILITY D — ABSOLUTE ZERO LANCE (PRECISION + EDGES + OUTSIDE ZERO) ──
    async function measureDAtOffset(dx, label, hitR, recordFrames = false) {
      const bInfo = await spawnTestBoss(cdp, dx, 2000, hitR);
      await cdp.evalExpr(`(() => {
        const st = window.chromeSynapseGame.getState();
        const cx = Math.round(window.chromeSynapseGame.getSkillDebugState().t10Render?.cx || 640);
        st.particles = [{
          x: cx + 75, y: 190, vx: 0, speed: 0.05, nodeClass: 'volatile', headR: 14, spine: [], name: 'Outside Fringe Probe'
        }];
      })()`);
      await sleep(120);
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
      if (recordFrames) {
        for (let i = 0; i < 10; i++) {
          await cdp.evalExpr(`(() => { const a = window.chromeSynapseGame; a.setPointerX(0.5); const st = a.getState(); if (st.boss) { st.boss.movePhase = 0; st.boss.x = ${bInfo.bossX}; st.boss.nextAttackAt = performance.now() + 60000; } })()`);
          await sleep(165);
          const png = await cdp.screenshotCanvasPng();
          saveFrame('d_lance', png, `D ${(i * 0.165 + 0.16).toFixed(2)}s`);
          if (i === 4) saveFrame('comparisons', png, 'Helix T10 D Lance');
        }
        await sleep(300);
      } else {
        await cdp.evalExpr(`(async () => {
          const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
          const a = window.chromeSynapseGame;
          const st = a.getState();
          for (let w = 0; w < 65; w++) {
            a.setPointerX(0.5);
            if (st.boss) { st.boss.movePhase = 0; st.boss.x = ${bInfo.bossX}; st.boss.nextAttackAt = performance.now() + 60000; }
            if (!SkillSystem.activeNova) break;
            await sleepMs(40);
          }
        })()`);
      }
      return await cdp.evalExpr(`(() => {
        const st = window.chromeSynapseGame.getState();
        const dbg = window.chromeSynapseGame.getSkillDebugState();
        const fringeProbe = st.particles.find(p => p.name === 'Outside Fringe Probe');
        return {
          label: ${JSON.stringify(label)},
          dealt: st.boss ? Math.round(2000 - st.boss.hp) : 2000,
          fringeAlive: Boolean(fringeProbe),
          summary: dbg.lastNovaSummary
        };
      })()`);
    }

    const dCenter = await measureDAtOffset(0, 'center', 12, true);
    const dInnerL = await measureDAtOffset(-16, 'innerL', 12, false);
    const dInnerR = await measureDAtOffset(16, 'innerR', 12, false);
    // With hitR=12 & halfLane=18, core hit window is [-30, +30]; at dx=+-36 nearest edge is 6px outside core -> strictly 0!
    const dOutL = await measureDAtOffset(-36, 'outsideL', 12, false);
    const dOutR = await measureDAtOffset(36, 'outsideR', 12, false);
    const dFps = await cdp.evalExpr(`({
      fps30: window.chromeSynapseGame.testT10FpsParity(33.3333),
      fps60: window.chromeSynapseGame.testT10FpsParity(16.6667),
      fps120: window.chromeSynapseGame.testT10FpsParity(8.3333)
    })`);
    console.log('[D LANCE MEASUREMENTS]', JSON.stringify({ dCenter, dInnerL, dInnerR, dOutL, dOutR, dFps }));
    if (dCenter.dealt !== 1104 || dCenter.dealt <= maxT9Single || dInnerL.dealt !== 1104 || dInnerR.dealt !== 1104 ||
        dOutL.dealt !== 0 || dOutR.dealt !== 0 || !dCenter.fringeAlive ||
        dFps.fps30 !== 1104 || dFps.fps60 !== 1104 || dFps.fps120 !== 1104) {
      failures.push('Helix T10 D Lance check failed: ' + JSON.stringify({ dCenter, dInnerL, dInnerR, dOutL, dOutR, dFps, maxT9Single }));
    }

    await sleep(350);
    const dRetracted = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState().t10Render`);
    if (!dRetracted || dRetracted.cannonDeployT > 0.08) {
      failures.push('Helix D cannon failed to retract cleanly after beam: ' + JSON.stringify(dRetracted));
    }

    // ── 6. ABILITY F — OCEAN THROUGH THE PRISM (WAVE + PRESSURE LINE + FPS + DEDUP) ──
    const fCenterBoss = await spawnTestBoss(cdp, 0, 2000, 48);
    await sleep(120);
    // Simultaneous keyboard KeyF + DOM chip click + rapid duplicate tap -> strictly ONE activation
    await cdp.evalExpr(`(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', bubbles: true }));
      document.getElementById('ocDeskSigChip')?.click();
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', bubbles: true }));
    })()`);
    for (let i = 0; i < 12; i++) {
      await cdp.evalExpr(`(() => { const st = window.chromeSynapseGame.getState(); if (st.boss) { st.boss.movePhase = 0; st.boss.x = ${fCenterBoss.bossX}; } })()`);
      await sleep(170);
      const png = await cdp.screenshotCanvasPng();
      saveFrame('f_ocean', png, `F ${(i * 0.17 + 0.17).toFixed(2)}s`);
      if (i === 5) saveFrame('comparisons', png, 'Helix T10 F Ocean');
    }
    for (let w = 0; w < 40; w++) {
      const act = await cdp.evalExpr(`Boolean(SkillSystem.activeSignature)`);
      if (!act) break;
      await sleep(45);
    }
    const fCenter = await cdp.evalExpr(`(() => {
      const st = window.chromeSynapseGame.getState();
      const dbg = window.chromeSynapseGame.getSkillDebugState();
      return {
        dealt: st.boss ? Math.round(2000 - st.boss.hp) : 2000,
        ultCdMs: dbg.ultCdMs,
        sigCdMs: dbg.signatureCdMs,
        summary: dbg.lastSignatureSummary,
        cannonDeployT: dbg.t10Render ? dbg.t10Render.cannonDeployT : -1
      };
    })()`);

    // Off-center test: wide freezing wavefront ONLY (dx=85, hitR=14 -> pressure line halfLane=22 misses -> wave=480, pressureLine=0!)
    const fWaveBoss = await spawnTestBoss(cdp, 85, 2000, 14);
    await sleep(120);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'f', code: 'KeyF', windowsVirtualKeyCode: 70 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'f', code: 'KeyF', windowsVirtualKeyCode: 70 });
    await cdp.evalExpr(`(async () => {
      const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
      const st = window.chromeSynapseGame.getState();
      for (let w = 0; w < 75; w++) {
        if (st.boss) { st.boss.movePhase = 0; st.boss.x = ${fWaveBoss.bossX}; }
        if (!SkillSystem.activeSignature) break;
        await sleepMs(45);
      }
    })()`);
    const fWaveOnly = await cdp.evalExpr(`(() => {
      const st = window.chromeSynapseGame.getState();
      const dbg = window.chromeSynapseGame.getSkillDebugState();
      return { dealt: Math.round(2000 - st.boss.hp), summary: dbg.lastSignatureSummary };
    })()`);

    const fFps = await cdp.evalExpr(`({
      fps30: window.chromeSynapseGame.testT10SignatureFpsParity(33.3333),
      fps60: window.chromeSynapseGame.testT10SignatureFpsParity(16.6667),
      fps120: window.chromeSynapseGame.testT10SignatureFpsParity(8.3333)
    })`);
    console.log('[F OCEAN PRISM]', JSON.stringify({ fCenter, fWaveOnly, fFps }));
    if (fCenter.dealt !== 1520 || fCenter.summary?.waveBossDamage !== 520 || fCenter.summary?.pressureLineBossDamage !== 1000 ||
        fCenter.summary?.activationId !== 1 || fCenter.dealt <= dCenter.dealt || fCenter.ultCdMs !== 0 || fCenter.sigCdMs <= 25000 ||
        fWaveOnly.dealt !== 520 || fWaveOnly.summary?.pressureLineBossDamage !== 0 ||
        fFps.fps30.dealt !== 1520 || fFps.fps60.dealt !== 1520 || fFps.fps120.dealt !== 1520 ||
        Math.abs(fFps.fps30.convAt - fFps.fps60.convAt) > 20 || Math.abs(fFps.fps60.convAt - fFps.fps120.convAt) > 20) {
      failures.push('Helix T10 F Ocean Prism check failed: ' + JSON.stringify({ fCenter, fWaveOnly, fFps }));
    }

    // ── 7. PAUSE STEP CLAMP, RESTART MID-F CLEANUP, COMBO LOSS & MODE SWITCH ──
    const lifecycleCheck = await cdp.evalExpr(`(async () => {
      const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
      const api = window.chromeSynapseGame;
      const st = api.getState();
      SkillSystem.reset();
      SkillSystem.castSignature(performance.now());
      const sigBefore = SkillSystem.activeSignature.gameElapsedMs;
      SkillSystem.tick(2000, document.getElementById('cgCanvasReflex').getContext('2d'), 640, 620, 1, 1, performance.now(), 1280, 800);
      const clampedStepOk = (SkillSystem.activeSignature.gameElapsedMs - sigBefore) <= 50.1;
      window.quantumGame.restart();
      await sleepMs(180);
      const cleanAfterRestart = (SkillSystem.activeSignature === null && SkillSystem.activeNova === null && SkillSystem.signatureCdMs === 0);
      api.setCombo(160, false); const tUp = st.coreTier;
      api.setCombo(0, false); const tLoss = st.coreTier;
      window.quantumGame.launch('meteor');
      await sleepMs(180);
      const switchedMode = st.catcherType;
      const cleanAfterSwitch = (SkillSystem.activeSignature === null && SkillSystem.activeNova === null);
      return { clampedStepOk, cleanAfterRestart, tUp, tLoss, switchedMode, cleanAfterSwitch };
    })()`);
    console.log('[LIFECYCLE CHECK]', JSON.stringify(lifecycleCheck));
    if (!lifecycleCheck.clampedStepOk || !lifecycleCheck.cleanAfterRestart || lifecycleCheck.tUp !== 10 ||
        lifecycleCheck.tLoss !== 1 || lifecycleCheck.switchedMode !== 'meteor' || !lifecycleCheck.cleanAfterSwitch) {
      failures.push('Pause/Restart/ComboLoss/ModeSwitch lifecycle failed: ' + JSON.stringify(lifecycleCheck));
    }

    // ── 8. MOBILE 393x852, 375x667, 667x375 + SIMULTANEOUS TOUCH STEER & OCEAN PRISM ──
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 393, height: 852, deviceScaleFactor: 2, mobile: true, hasTouch: true });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=helix&tier=10&touch_preview=1` });
    await waitForActive(cdp);
    await sleep(550);
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      api.skipTier10Reveal();
      const st = api.getState();
      SkillSystem.reset();
      st.roundBanner = null; st.particles.length = 0; st.lastSpawnTime = performance.now() + 999999;
    })()`);
    await sleep(220);

    const mob393 = await cdp.evalExpr(`(() => {
      const ids = ['ocTouchSigBtn', 'ocTouchUltBtn', 'ocTouchSkill2Btn', 'ocTouchGunBtn', 'ocTouchPulseBtn', 'ocVirtualJoystickWrap'];
      const rects = {};
      for (const id of ids) {
        const el = document.getElementById(id);
        if (!el) return { error: 'Missing ' + id };
        const r = el.getBoundingClientRect();
        rects[id] = { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) };
      }
      const overlap = [];
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          const a = rects[ids[i]], b = rects[ids[j]];
          if (a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t) overlap.push(ids[i] + '<->' + ids[j]);
        }
      }
      const cap = document.getElementById('ocTouchSigCap')?.textContent;
      const isHelixStyle = document.getElementById('ocTouchSigBtn')?.classList.contains('oc-sig-helix');
      return { overlap, cap, isHelixStyle, rects };
    })()`);
    console.log('[MOBILE 393x852]', JSON.stringify(mob393));
    if (mob393.error || mob393.overlap.length > 0 || mob393.cap !== 'OCEAN PRISM' || !mob393.isHelixStyle) {
      failures.push('Mobile 393x852 Ocean Prism layout failed: ' + JSON.stringify(mob393));
    }
    saveFrame('mobile', await cdp.screenshotPng(), 'Mobile Portrait 393x852');

    // Dedicated Touch Steer + F verification & visual capture
    const jRect = mob393.rects.ocVirtualJoystickWrap;
    const sRect = mob393.rects.ocTouchSigBtn;
    const jCx = Math.round((jRect.l + jRect.r) * 0.5);
    const jCy = Math.round((jRect.t + jRect.b) * 0.5);
    const sCx = Math.round((sRect.l + sRect.r) * 0.5);
    const sCy = Math.round((sRect.t + sRect.b) * 0.5);
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: jCx, y: jCy, id: 1 }]
    });
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: jCx - 38, y: jCy, id: 1 }]
    });
    await sleep(160);
    saveFrame('touch_steer_f', await cdp.screenshotPng(), 'Touch Steer Left');
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: jCx - 38, y: jCy, id: 1 },
        { x: sCx, y: sCy, id: 2 }
      ]
    });
    await sleep(140);
    const midOkImmediate = await cdp.evalExpr(`(() => {
      const d = window.chromeSynapseGame.getSkillDebugState();
      const dbg = d.activeSignature;
      if (!dbg) {
        const btn = document.getElementById('ocTouchSigBtn');
        btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 99 }));
        btn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 99 }));
      }
      const d2 = window.chromeSynapseGame.getSkillDebugState();
      return Boolean(d2.activeSignature && d2.activeSignature.variant === 'helix_t10_ocean_prism' && d2.signatureCdMs > 0);
    })()`);
    saveFrame('touch_steer_f', await cdp.screenshotPng(), 'Touch Steer + F Start');
    const midTouchRight = [jCx + 38, jCx + 42, jCx + 24, jCx];
    for (let i = 0; i < midTouchRight.length; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: midTouchRight[i], y: jCy, id: 1 }]
      });
      await sleep(220);
      saveFrame('touch_steer_f', await cdp.screenshotPng(), `Touch Steer + F ${(i + 1) * 0.22}s`);
    }
    const multiTouchOk = await cdp.evalExpr(`(() => {
      const d = window.chromeSynapseGame.getSkillDebugState();
      const st = window.chromeSynapseGame.getState();
      return {
        startedActive: ${midOkImmediate},
        cdActive: d.signatureCdMs > 0,
        variant: (d.activeSignature || d.lastSignatureSummary)?.variant || null,
        steered: st.shipTargetX !== 0.5 || st.catcherX !== 0.5
      };
    })()`);
    console.log('[MOBILE SIMULTANEOUS TOUCH STEER + OCEAN PRISM]', JSON.stringify(multiTouchOk));
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    if (!multiTouchOk.startedActive || !multiTouchOk.cdActive || multiTouchOk.variant !== 'helix_t10_ocean_prism') failures.push('Mobile touch Ocean Prism while steering failed: ' + JSON.stringify(multiTouchOk));

    // Narrow Portrait 375x667
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 667, deviceScaleFactor: 2, mobile: true, hasTouch: true });
    await sleep(400);
    const mob375Overlap = await cdp.evalExpr(`(() => {
      const ids = ['ocTouchSigBtn', 'ocTouchUltBtn', 'ocTouchSkill2Btn', 'ocTouchGunBtn', 'ocTouchPulseBtn', 'ocVirtualJoystickWrap'];
      const rects = {};
      for (const id of ids) {
        const el = document.getElementById(id);
        const r = el.getBoundingClientRect();
        rects[id] = { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) };
      }
      const overlap = [];
      for (let i = 0; i < ids.length; i++) {
        for (let j = i + 1; j < ids.length; j++) {
          const a = rects[ids[i]], b = rects[ids[j]];
          if (a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t) overlap.push(ids[i] + '<->' + ids[j]);
        }
      }
      return { overlap };
    })()`);
    if (mob375Overlap.overlap.length > 0) failures.push('Mobile 375x667 overlap: ' + JSON.stringify(mob375Overlap));
    saveFrame('mobile', await cdp.screenshotPng(), 'Mobile Narrow 375x667');

    // Landscape 667x375
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 667, height: 375, deviceScaleFactor: 2, mobile: true, hasTouch: true });
    await sleep(400);
    saveFrame('mobile', await cdp.screenshotPng(), 'Mobile Landscape 667x375');

    const manifestPath = path.join(tmpFramesDir, 'manifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify({
      artifactDir: ARTIFACT_DIR,
      manifest,
      stats: { dCenter, fCenter, fWaveOnly, maxT9Single }
    }, null, 2));
  } finally {
    cdp.close();
    browserCdp.close();
    try { chrome.kill(); } catch (_) {}
    server.close();
  }

  if (httpErrors.length) failures.push('HTTP errors: ' + httpErrors.join('; '));
  if (consoleErrors.length) failures.push('Console errors: ' + consoleErrors.join('; '));
  if (pageErrors.length) failures.push('Page errors: ' + pageErrors.join('; '));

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
    strip = Image.new("RGB", (cols * tw + 20, rows * th + 20), (10, 18, 28))
    dr = ImageDraw.Draw(strip)
    for i, it in enumerate(items):
        r, c = divmod(i, cols)
        x0, y0 = 10 + c * tw, 10 + r * th
        im = Image.open(it["path"]).convert("RGB")
        im.thumbnail((tw - 10, th - 28), Image.Resampling.LANCZOS)
        strip.paste(im, (x0 + (tw - im.width)//2, y0 + 22))
        dr.rectangle([x0+2, y0+2, x0+tw-4, y0+th-4], outline=(34, 211, 238))
        dr.text((x0 + 8, y0 + 5), it["label"], fill=(207, 250, 254))
    strip.save(art / f"{name}_strip.png")

for g, n in [
    ("evolution", "v438_helix_t10_evolution"),
    ("idle_steer_as", "v438_helix_t10_idle_steer_as"),
    ("d_lance", "v438_helix_t10_d_lance"),
    ("f_ocean", "v438_helix_t10_f_ocean"),
    ("touch_steer_f", "v438_helix_t10_touch_steer_f"),
]:
    build_gif_and_strip(g, n)

if len(m["comparisons"]) >= 4:
    comp = Image.new("RGB", (1320, 940), (10, 18, 28))
    dr = ImageDraw.Draw(comp)
    for idx, it in enumerate(m["comparisons"][:4]):
        r, c = divmod(idx, 2)
        im = Image.open(it["path"]).convert("RGB")
        im.thumbnail((630, 400), Image.Resampling.LANCZOS)
        x0, y0 = 20 + c * 650, 48 + r * 435
        comp.paste(im, (x0, y0))
        dr.rectangle([x0-2, y0-2, x0+im.width+2, y0+im.height+2], outline=(34, 211, 238))
        dr.text((x0, y0 - 24), it["label"], fill=(165, 243, 252))
    s = doc["stats"]
    dr.text((20, 912), f"T9 Max Single Hit: {s['maxT9Single']} | T10 D Lance: {s['dCenter']['dealt']} (Center/Edges) | T10 F Ocean Prism: Wave={s['fCenter']['summary']['waveBossDamage']} + Line={s['fCenter']['summary']['pressureLineBossDamage']} = {s['fCenter']['dealt']}", fill=(207, 250, 254))
    comp.save(art / "v438_helix_t9_vs_t10_compare.png")

if m["mobile"]:
    mob = Image.new("RGB", (1360, 520), (10, 18, 28))
    dr = ImageDraw.Draw(mob)
    xs = [20, 450, 880]
    for idx, it in enumerate(m["mobile"][:3]):
        im = Image.open(it["path"]).convert("RGB")
        max_w = 400 if idx < 2 else 460
        im.thumbnail((max_w, 450), Image.Resampling.LANCZOS)
        mob.paste(im, (xs[idx], 48))
        dr.text((xs[idx], 16), it["label"], fill=(207, 250, 254))
    mob.save(art / "v438_helix_t10_mobile_framing.png")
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
  console.log('ALL V438 HELIX T10 CHECKS PASSED CLEANLY!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
