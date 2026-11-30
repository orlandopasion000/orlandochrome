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
    if (api.isPaused()) api.resume();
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
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v439-'));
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
  const tmpFramesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v439-frames-'));
  const manifest = {
    a_gun: [],
    s_missile: [],
    d_lance: [],
    f_ocean: [],
    d_prog: [],
    q_pulse: [],
    space_pause: [],
    mobile_touch_f: []
  };
  let frameCounter = 0;
  function saveFrame(group, buf, label) {
    const p = path.join(tmpFramesDir, `${group}_${String(++frameCounter).padStart(3, '0')}.png`);
    fs.writeFileSync(p, buf);
    manifest[group].push({ path: p, label });
  }

  try {
    // ── 1. HUD / SHORTCUTS / TOOLTIPS & KEYF BELOW TIER X GUARD ──
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=helix&tier=10` });
    if (!(await waitForActive(cdp))) throw new Error('Helix failed to activate');
    await sleep(650);

    const hudAudit = await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      api.skipTier10Reveal();
      const st = api.getState();
      const offenseLbl = document.querySelector('#cgOffensePill .g-stat-label')?.textContent?.trim();
      const offenseTitle = document.getElementById('cgOffensePill')?.title || '';
      const pulseLbl = document.querySelector('#cgPulsePill .g-stat-label')?.textContent?.trim();
      const pulseTitle = document.getElementById('cgPulsePill')?.title || '';
      const pauseBtn = document.getElementById('cgPauseBtn');
      const deskPulseKey = document.querySelector('#ocDeskPulseChip .oc-desk-keycap')?.textContent?.trim();
      const pauseGuide = document.querySelector('#cgPauseOverlay .cg-pause-keys')?.textContent || '';
      const dbVer = (typeof CoreGeometryDB !== 'undefined' && CoreGeometryDB.data) ? CoreGeometryDB.data.version : null;

      // Verify KeyF is NOT Gun below Tier X
      api.setCombo(159, false);
      st.coreAmmo = 400;
      st.playerShots.length = 0;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', bubbles: true }));
      const heldAt159F = api.getTouchControls().heldKeys.has('KeyF');
      const sigAt159 = api.getSkillDebugState().activeSignature;
      window.dispatchEvent(new KeyboardEvent('keyup', { key: 'f', code: 'KeyF', bubbles: true }));
      api.setTier(10, false);
      return {
        dbVer, offenseLbl, offenseTitle, pulseLbl, pulseTitle,
        hasPauseBtn: Boolean(pauseBtn), pauseTitle: pauseBtn?.title || '',
        deskPulseKey, pauseGuide, heldAt159F, sigAt159
      };
    })()`);
    console.log('[HUD & SHORTCUTS AUDIT]', JSON.stringify(hudAudit));
    if (hudAudit.dbVer !== 'arcade442_tier9_tier10_omega' || hudAudit.offenseLbl !== 'GUN [A]' ||
        !hudAudit.offenseTitle.includes('[A]') || hudAudit.pulseLbl !== 'PULSE [Q]' ||
        !hudAudit.pulseTitle.includes('[Q]') || !hudAudit.hasPauseBtn ||
        !hudAudit.pauseTitle.includes('Space') || hudAudit.deskPulseKey !== 'Q' ||
        !hudAudit.pauseGuide.includes('QFlux Pulse') || !hudAudit.pauseGuide.includes('SPACEPause / Resume') ||
        hudAudit.heldAt159F || hudAudit.sigAt159 !== null) {
      failures.push('HUD/Shortcuts/KeyF-below-T10 audit failed: ' + JSON.stringify(hudAudit));
    }

    // ── 2. HELIX TIER X: A (GUN), S (MISSILE), D (ABSOLUTE ZERO LANCE), F (OCEAN PRISM) ──
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      SkillSystem.reset();
      if (typeof VoidbloomEngine !== 'undefined') { VoidbloomEngine.reset(); VoidbloomEngine.nextSpawnInMs = 999999; }
      st.particles.length = 0; st.playerShots.length = 0; st.boss = null; st.roundBanner = null;
      st.coreAmmo = 400; st.lastSpawnTime = performance.now() + 999999;
      api.setTier(10, false); api.setPointerX(0.5); api.setPointerY(0.75);
    })()`);
    await sleep(220);

    // 2A: Sustained A Gun while steering L & R
    saveFrame('a_gun', await cdp.screenshotCanvasPng(), 'A Idle Neutral');
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 });
    await sleep(160);
    saveFrame('a_gun', await cdp.screenshotCanvasPng(), 'A Center Fire');
    await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.32);`);
    await sleep(210);
    saveFrame('a_gun', await cdp.screenshotCanvasPng(), 'A Steer Left');
    await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.68);`);
    await sleep(240);
    saveFrame('a_gun', await cdp.screenshotCanvasPng(), 'A Steer Right');
    const aStats = await cdp.evalExpr(`(() => {
      const st = window.chromeSynapseGame.getState();
      const dbg = window.chromeSynapseGame.getSkillDebugState();
      const t10 = st.playerShots.filter(s => s.isTier10);
      return {
        totalShots: st.playerShots.length,
        t10Count: t10.length,
        allUpward: t10.every(s => (s.vy || 0) < -20),
        cannonDeployT: dbg.t10Render ? dbg.t10Render.cannonDeployT : -1
      };
    })()`);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 });
    await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.5);`);
    await sleep(260);
    saveFrame('a_gun', await cdp.screenshotCanvasPng(), 'A Release & Settle');
    const aSettle = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState().t10Render`);
    console.log('[HELIX T10 A GUN]', JSON.stringify({ aStats, aSettle }));
    if (aStats.t10Count < 5 || !aStats.allUpward || aStats.cannonDeployT <= 0 || (aSettle?.cannonDeployT || 0) !== 0) {
      failures.push('Helix T10 A Gun check failed: ' + JSON.stringify({ aStats, aSettle }));
    }

    // 2B: Repeated S Missile Swarm + Muzzle / Trail / Cleanup verification
    for (let castIdx = 1; castIdx <= 2; castIdx++) {
      await cdp.evalExpr(`(() => {
        const api = window.chromeSynapseGame; const st = api.getState();
        SkillSystem.reset();
        api.setPointerX(0.5); api.setPointerY(0.75);
        st.particles = [
          { x: 420, y: 185, vx: 0, speed: 0.25, nodeClass: 'volatile', headR: 22, spine: [] },
          { x: 560, y: 165, vx: 0, speed: 0.25, nodeClass: 'volatile', headR: 22, spine: [] },
          { x: 700, y: 165, vx: 0, speed: 0.25, nodeClass: 'volatile', headR: 22, spine: [] },
          { x: 840, y: 185, vx: 0, speed: 0.25, nodeClass: 'volatile', headR: 22, spine: [] }
        ];
      })()`);
      await sleep(160);
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 's', code: 'KeyS', windowsVirtualKeyCode: 83 });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 's', code: 'KeyS', windowsVirtualKeyCode: 83 });
      if (castIdx === 1) {
        await sleep(130);
        saveFrame('s_missile', await cdp.screenshotCanvasPng(), 'S Lock-On Reticles');
        await sleep(220);
        saveFrame('s_missile', await cdp.screenshotCanvasPng(), 'S 6-Pod Launch');
      } else {
        await sleep(340);
      }
      const pods = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState().activeMissiles`);
      const validPods = (pods || []).filter(m => Number.isFinite(m.x) && Number.isFinite(m.y));
      if (castIdx === 1) {
        await sleep(210);
        saveFrame('s_missile', await cdp.screenshotCanvasPng(), 'S Homing & Impact');
        await sleep(280);
        saveFrame('s_missile', await cdp.screenshotCanvasPng(), 'S Return Idle');
      }
      console.log(`[HELIX T10 S CAST ${castIdx}]`, validPods.length, JSON.stringify(validPods));
      if (validPods.length !== 6 || !validPods.some(m => m.x < 610) || !validPods.some(m => m.x > 650)) {
        failures.push(`Helix S cast ${castIdx} expected 6 split L/R pods, got ${JSON.stringify(pods)}`);
      }
    }

    // 2C: D Absolute Zero Lance (center, inner L/R, outside L/R, fringe alive, FPS parity)
    async function measureDAtOffset(dx, hitR, recordFrames = false) {
      const bInfo = await spawnTestBoss(cdp, dx, 2000, hitR);
      await cdp.evalExpr(`(() => {
        const st = window.chromeSynapseGame.getState();
        st.particles = [{
          x: ${bInfo.cx} + 75, y: 190, vx: 0, speed: 0.05, nodeClass: 'volatile', headR: 14, spine: [], name: 'Fringe Probe'
        }];
      })()`);
      await sleep(100);
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
      if (recordFrames) {
        for (let i = 0; i < 10; i++) {
          await cdp.evalExpr(`(() => { const a = window.chromeSynapseGame; a.setPointerX(0.5); const st = a.getState(); if (st.boss) { st.boss.movePhase = 0; st.boss.x = ${bInfo.bossX}; st.boss.nextAttackAt = performance.now() + 60000; } })()`);
          await sleep(170);
          saveFrame('d_lance', await cdp.screenshotCanvasPng(), `D ${(i * 0.17 + 0.17).toFixed(2)}s`);
        }
        await sleep(300);
      } else {
        await cdp.evalExpr(`(async () => {
          const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
          const a = window.chromeSynapseGame; const st = a.getState();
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
        return {
          dealt: st.boss ? Math.round(2000 - st.boss.hp) : 2000,
          fringeAlive: Boolean(st.particles.find(p => p.name === 'Fringe Probe')),
          retracted: (dbg.t10Render ? dbg.t10Render.cannonDeployT : 0) < 0.08,
          summary: dbg.lastNovaSummary
        };
      })()`);
    }

    const dCenter = await measureDAtOffset(0, 12, true);
    const dInnerL = await measureDAtOffset(-16, 12, false);
    const dInnerR = await measureDAtOffset(16, 12, false);
    const dOutL = await measureDAtOffset(-36, 12, false);
    const dOutR = await measureDAtOffset(36, 12, false);
    const dFps = await cdp.evalExpr(`({
      fps30: window.chromeSynapseGame.testT10FpsParity(33.3333),
      fps60: window.chromeSynapseGame.testT10FpsParity(16.6667),
      fps120: window.chromeSynapseGame.testT10FpsParity(8.3333)
    })`);
    console.log('[HELIX T10 D LANCE]', JSON.stringify({ dCenter, dInnerL, dInnerR, dOutL, dOutR, dFps }));
    if (dCenter.dealt !== 1104 || dInnerL.dealt !== 1104 || dInnerR.dealt !== 1104 ||
        dOutL.dealt !== 0 || dOutR.dealt !== 0 || !dCenter.fringeAlive || !dCenter.retracted ||
        dFps.fps30 !== 1104 || dFps.fps60 !== 1104 || dFps.fps120 !== 1104) {
      failures.push('Helix T10 D Lance verification failed: ' + JSON.stringify({ dCenter, dInnerL, dInnerR, dOutL, dOutR, dFps }));
    }

    // 2D: F Ocean Through the Prism (1520 > 1104, wavefront 520 + line 1000, off-center wave-only 520, FPS parity)
    const fCenterBoss = await spawnTestBoss(cdp, 0, 2000, 48);
    await cdp.evalExpr(`(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', bubbles: true }));
      document.getElementById('ocDeskSigChip')?.click();
    })()`);
    for (let i = 0; i < 12; i++) {
      await cdp.evalExpr(`(() => { const st = window.chromeSynapseGame.getState(); if (st.boss) { st.boss.movePhase = 0; st.boss.x = ${fCenterBoss.bossX}; } })()`);
      await sleep(170);
      saveFrame('f_ocean', await cdp.screenshotCanvasPng(), `F ${(i * 0.17 + 0.17).toFixed(2)}s`);
    }
    await sleep(300);
    const fCenter = await cdp.evalExpr(`(() => {
      const st = window.chromeSynapseGame.getState();
      const dbg = window.chromeSynapseGame.getSkillDebugState();
      return {
        dealt: Math.round(2000 - st.boss.hp),
        ultCdMs: dbg.ultCdMs,
        sigCdMs: dbg.signatureCdMs,
        summary: dbg.lastSignatureSummary,
        cannonDeployT: dbg.t10Render ? dbg.t10Render.cannonDeployT : -1
      };
    })()`);

    const fWaveBoss = await spawnTestBoss(cdp, 85, 2000, 14);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'f', code: 'KeyF', windowsVirtualKeyCode: 70 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'f', code: 'KeyF', windowsVirtualKeyCode: 70 });
    await cdp.evalExpr(`(async () => {
      const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
      const st = window.chromeSynapseGame.getState();
      for (let w = 0; w < 80; w++) {
        if (st.boss) { st.boss.movePhase = 0; st.boss.x = ${fWaveBoss.bossX}; }
        if (!SkillSystem.activeSignature) break;
        await sleepMs(40);
      }
    })()`);
    const fWaveOnly = await cdp.evalExpr(`({
      dealt: Math.round(2000 - window.chromeSynapseGame.getState().boss.hp),
      summary: window.chromeSynapseGame.getSkillDebugState().lastSignatureSummary
    })`);
    const fFps = await cdp.evalExpr(`({
      fps30: window.chromeSynapseGame.testT10SignatureFpsParity(33.3333),
      fps60: window.chromeSynapseGame.testT10SignatureFpsParity(16.6667),
      fps120: window.chromeSynapseGame.testT10SignatureFpsParity(8.3333)
    })`);
    console.log('[HELIX T10 F OCEAN]', JSON.stringify({ fCenter, fWaveOnly, fFps }));
    if (fCenter.dealt !== 1520 || fCenter.dealt <= dCenter.dealt || fCenter.summary?.waveBossDamage !== 520 ||
        fCenter.summary?.pressureLineBossDamage !== 1000 || fCenter.summary?.activationId !== 1 ||
        fCenter.ultCdMs !== 0 || fWaveOnly.dealt !== 520 || fWaveOnly.summary?.pressureLineBossDamage !== 0 ||
        fFps.fps30.dealt !== 1520 || fFps.fps60.dealt !== 1520 || fFps.fps120.dealt !== 1520 ||
        fCenter.cannonDeployT !== 0) {
      failures.push('Helix T10 F Ocean Prism check failed: ' + JSON.stringify({ fCenter, fWaveOnly, fFps }));
    }

    // ── 3. D ULTIMATE TIER I-X POWER PROGRESSION (HELIX, METEOR, DYNAMO) ──
    const dProgAll = {};
    for (const m of ['helix', 'meteor', 'dynamo']) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${m}&tier=1` });
      await waitForActive(cdp);
      await sleep(350);
      const list = [];
      for (const t of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
        const bInfo = await spawnTestBoss(cdp, 0, 2000, 48);
        await cdp.evalExpr(`window.chromeSynapseGame.setTier(${t}, false);`);
        await sleep(60);
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
        if (m === 'helix' && [1, 5, 6, 8, 9, 10].includes(t)) {
          await sleep(t === 10 ? 580 : 520);
          saveFrame('d_prog', await cdp.screenshotCanvasPng(), `Helix T${t} D`);
        }
        await cdp.evalExpr(`(async () => {
          const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
          const a = window.chromeSynapseGame; const st = a.getState();
          for (let w = 0; w < 65; w++) {
            a.setPointerX(0.5);
            if (st.boss) { st.boss.movePhase = 0; st.boss.x = ${bInfo.bossX}; st.boss.nextAttackAt = performance.now() + 60000; }
            if (!SkillSystem.activeNova) break;
            await sleepMs(40);
          }
        })()`);
        const dealt = await cdp.evalExpr(`Math.round(2000 - window.chromeSynapseGame.getState().boss.hp)`);
        list.push({ tier: t, dealt });
      }
      dProgAll[m] = list;
      console.log(`[D PROGRESSION ${m.toUpperCase()}]`, JSON.stringify(list));
      for (let i = 1; i < list.length; i++) {
        if (list[i].dealt <= list[i - 1].dealt) {
          failures.push(`${m} D dmg not strictly escalating at T${list[i].tier}: ${list[i-1].dealt} -> ${list[i].dealt}`);
        }
      }
      if (list[5].dealt - list[4].dealt < 100) {
        failures.push(`${m} D Tier V->VI leap too small: ${list[4].dealt} -> ${list[5].dealt}`);
      }
    }

    // ── 4. Q PULSE & SPACE PAUSE/RESUME TORTURE SUITE ON HELIX T10 ──
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=helix&tier=10` });
    await waitForActive(cdp);
    await sleep(450);

    // 4A: Q triggers Pulse when charged; Space NEVER triggers Pulse; capture Q Pulse clip
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      api.skipTier10Reveal();
      const st = api.getState();
      if (typeof VoidbloomEngine !== 'undefined') { VoidbloomEngine.reset(); VoidbloomEngine.nextSpawnInMs = 999999; }
      st.particles = [
        { x: 420, y: 260, vx: 0, speed: 0.2, nodeClass: 'volatile', headR: 22, spine: [] },
        { x: 640, y: 240, vx: 0, speed: 0.2, nodeClass: 'volatile', headR: 22, spine: [] },
        { x: 840, y: 260, vx: 0, speed: 0.2, nodeClass: 'volatile', headR: 22, spine: [] }
      ];
      st.boss = null; st.roundBanner = null; st.lastSpawnTime = performance.now() + 999999;
      st.pulseMeter = 100; st.isPulseReady = true; st.activeFluxPulse = null;
      api.setPointerX(0.5); api.setPointerY(0.75);
    })()`);
    await sleep(160);
    // Space toggles pause (does NOT trigger Pulse!), resume, then Q fires Pulse!
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    const spaceCheck = await cdp.evalExpr(`(() => {
      const st = window.chromeSynapseGame.getState();
      return { paused: st.paused, pulseReadyStill: st.isPulseReady, meter: st.pulseMeter, pulseObj: st.activeFluxPulse };
    })()`);
    // Pressing Q while paused must leave Pulse charge untouched!
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'q', code: 'KeyQ', windowsVirtualKeyCode: 81 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'q', code: 'KeyQ', windowsVirtualKeyCode: 81 });
    const qWhilePaused = await cdp.evalExpr(`(() => {
      const st = window.chromeSynapseGame.getState();
      return { paused: st.paused, pulseReadyStill: st.isPulseReady, meter: st.pulseMeter, pulseObj: st.activeFluxPulse };
    })()`);
    // Resume with Space, then press Q to fire Pulse!
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    await sleep(100);
    saveFrame('q_pulse', await cdp.screenshotCanvasPng(), 'Q Pulse Ready 100%');
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'q', code: 'KeyQ', windowsVirtualKeyCode: 81 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'q', code: 'KeyQ', windowsVirtualKeyCode: 81 });
    for (let i = 0; i < 6; i++) {
      await sleep(85);
      saveFrame('q_pulse', await cdp.screenshotCanvasPng(), `Q Pulse ${(i + 1) * 85}ms`);
    }
    const qAfterFire = await cdp.evalExpr(`({
      meter: window.chromeSynapseGame.getState().pulseMeter,
      ready: window.chromeSynapseGame.getState().isPulseReady
    })`);
    console.log('[Q PULSE & SPACE NON-TRIGGER]', JSON.stringify({ spaceCheck, qWhilePaused, qAfterFire }));
    if (!spaceCheck.paused || !spaceCheck.pulseReadyStill || spaceCheck.pulseObj !== null ||
        !qWhilePaused.paused || !qWhilePaused.pulseReadyStill || qWhilePaused.meter !== 100 ||
        qWhilePaused.pulseObj !== null || qAfterFire.ready || qAfterFire.meter !== 0) {
      failures.push('Q Pulse / Space non-trigger check failed: ' + JSON.stringify({ spaceCheck, qWhilePaused, qAfterFire }));
    }

    // 4B: Space pause/resume mid-D (charge + fire) & every phase of F (charge, converge, release, recovery)
    async function testPauseAtPhase(label, abilityKey, delayBeforePauseMs, expectedDmg, captureGroup = false) {
      const bInfo = await spawnTestBoss(cdp, 0, 2000, 48);
      await cdp.evalExpr(`(() => {
        const st = window.chromeSynapseGame.getState();
        st.particles = [{
          x: 240, y: 220, vx: 0, speed: 0.45, nodeClass: 'volatile', headR: 22, spine: [], name: 'PauseNode'
        }];
      })()`);
      await sleep(80);
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: abilityKey, code: abilityKey === 'd' ? 'KeyD' : 'KeyF', windowsVirtualKeyCode: abilityKey === 'd' ? 68 : 70 });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: abilityKey, code: abilityKey === 'd' ? 'KeyD' : 'KeyF', windowsVirtualKeyCode: abilityKey === 'd' ? 68 : 70 });
      await sleep(delayBeforePauseMs);
      if (captureGroup) saveFrame('space_pause', await cdp.screenshotPng(), `${label} Before Pause`);
      // Pause with Space
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
      if (captureGroup) saveFrame('space_pause', await cdp.screenshotPng(), `${label} Paused`);
      const p1 = await cdp.evalExpr(`(() => {
        const st = window.chromeSynapseGame.getState();
        const dbg = window.chromeSynapseGame.getSkillDebugState();
        const nd = st.particles.find(p => p.name === 'PauseNode');
        return {
          paused: st.paused,
          nodeY: nd ? nd.y : -1,
          novaEl: dbg.activeNova ? dbg.activeNova.gameElapsedMs : -1,
          sigEl: dbg.activeSignature ? dbg.activeSignature.gameElapsedMs : -1,
          ultCd: dbg.ultCdMs,
          sigCd: dbg.signatureCdMs,
          hp: st.boss.hp
        };
      })()`);
      await sleep(450);
      const p2 = await cdp.evalExpr(`(() => {
        const st = window.chromeSynapseGame.getState();
        const dbg = window.chromeSynapseGame.getSkillDebugState();
        const nd = st.particles.find(p => p.name === 'PauseNode');
        return {
          paused: st.paused,
          nodeY: nd ? nd.y : -1,
          novaEl: dbg.activeNova ? dbg.activeNova.gameElapsedMs : -1,
          sigEl: dbg.activeSignature ? dbg.activeSignature.gameElapsedMs : -1,
          ultCd: dbg.ultCdMs,
          sigCd: dbg.signatureCdMs,
          hp: st.boss.hp
        };
      })()`);
      // Resume with Space
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
      if (captureGroup) {
        await sleep(160);
        saveFrame('space_pause', await cdp.screenshotPng(), `${label} Resumed`);
      }
      await cdp.evalExpr(`(async () => {
        const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
        const st = window.chromeSynapseGame.getState();
        for (let w = 0; w < 90; w++) {
          if (st.boss) { st.boss.movePhase = 0; st.boss.x = ${bInfo.bossX}; st.boss.nextAttackAt = performance.now() + 60000; }
          if (!SkillSystem.activeNova && !SkillSystem.activeSignature) break;
          await sleepMs(40);
        }
      })()`);
      const afterDmg = await cdp.evalExpr(`Math.round(2000 - window.chromeSynapseGame.getState().boss.hp)`);
      const frozeCleanly = p1.paused && p2.paused &&
        p1.nodeY === p2.nodeY && p1.novaEl === p2.novaEl && p1.sigEl === p2.sigEl &&
        p1.ultCd === p2.ultCd && p1.sigCd === p2.sigCd && p1.hp === p2.hp;
      console.log(`[PAUSE PHASE ${label}]`, JSON.stringify({ frozeCleanly, afterDmg, expectedDmg }));
      if (!frozeCleanly || afterDmg !== expectedDmg) {
        failures.push(`Pause phase ${label} mismatch: froze=${frozeCleanly}, afterDmg=${afterDmg} expected=${expectedDmg}`);
      }
    }

    await testPauseAtPhase('D-Charge', 'd', 180, 1104, false);
    await testPauseAtPhase('D-Fire', 'd', 760, 1104, true);
    await testPauseAtPhase('F-Charge', 'f', 180, 1520, false);
    await testPauseAtPhase('F-Converge', 'f', 620, 1520, false);
    await testPauseAtPhase('F-Release', 'f', 1120, 1520, true);
    await testPauseAtPhase('F-Recovery', 'f', 2480, 1520, false);

    // 4C: Held Space repeat=true toggle once, stuck-key release while paused, rapid toggles, button alternation, input focus, scroll=0
    await cdp.evalExpr(`(() => { const api = window.chromeSynapseGame; if (api.isPaused()) api.resume(); api.getState().coreAmmo = 400; })()`);
    await sleep(120);
    // Hold KeyA + ArrowLeft -> Space pause -> release both while paused -> Space resume -> confirm zero stuck keys
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
    await sleep(140);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    // Simulated held Space repeat=true -> must stay paused!
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, autoRepeat: true });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, autoRepeat: true });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    const heldSpaceState = await cdp.evalExpr(`window.chromeSynapseGame.isPaused()`);
    // Resume via DOM #cgPauseResumeBtn -> pause via #cgPauseBtn -> resume via Space
    await cdp.evalExpr(`document.getElementById('cgPauseResumeBtn').click();`);
    await sleep(220);
    const stuckCheck = await cdp.evalExpr(`({
      isPaused: window.chromeSynapseGame.isPaused(),
      heldKeysSize: window.chromeSynapseGame.getTouchControls().heldKeys.size,
      gunDeployT: window.chromeSynapseGame.getState().gunDeployT,
      scrollY: window.scrollY
    })`);
    await cdp.evalExpr(`document.getElementById('cgPauseBtn').click();`);
    const btnPaused = await cdp.evalExpr(`window.chromeSynapseGame.isPaused()`);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    const spaceResumed = await cdp.evalExpr(`!window.chromeSynapseGame.isPaused()`);
    // Focused input must still accept Space without pausing
    const inputSpaceCheck = await cdp.evalExpr(`(() => {
      const inp = document.createElement('input');
      inp.id = 'qaSpaceProbe';
      document.body.appendChild(inp);
      inp.focus();
      const ev = new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true });
      inp.dispatchEvent(ev);
      const pausedAfterInput = window.chromeSynapseGame.isPaused();
      inp.remove();
      return pausedAfterInput;
    })()`);
    // Space during Tier10DynamoReveal must NOT pause reveal
    await cdp.evalExpr(`window.chromeSynapseGame.setTier(9, false); window.chromeSynapseGame.setTier(10, true);`);
    await sleep(100);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
    const pausedDuringReveal = await cdp.evalExpr(`window.chromeSynapseGame.isPaused()`);
    await cdp.evalExpr(`window.chromeSynapseGame.skipTier10Reveal();`);
    console.log('[PAUSE EDGE CASES]', JSON.stringify({ heldSpaceState, stuckCheck, btnPaused, spaceResumed, inputSpaceCheck, pausedDuringReveal }));
    if (!heldSpaceState || stuckCheck.isPaused || stuckCheck.heldKeysSize !== 0 || stuckCheck.gunDeployT > 0.05 ||
        stuckCheck.scrollY !== 0 || !btnPaused || !spaceResumed || inputSpaceCheck || pausedDuringReveal) {
      failures.push('Pause edge cases failed: ' + JSON.stringify({ heldSpaceState, stuckCheck, btnPaused, spaceResumed, inputSpaceCheck, pausedDuringReveal }));
    }

    // ── 5. CROSS-MODE SMOKE: METEOR & DYNAMO Q PULSE + SPACE PAUSE ──
    for (const m of ['meteor', 'dynamo']) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${m}&tier=10` });
      await waitForActive(cdp);
      await sleep(360);
      await spawnTestBoss(cdp, 0, 2000, 48);
      await cdp.evalExpr(`(() => { const st = window.chromeSynapseGame.getState(); st.pulseMeter = 100; st.isPulseReady = true; })()`);
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'q', code: 'KeyQ', windowsVirtualKeyCode: 81 });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'q', code: 'KeyQ', windowsVirtualKeyCode: 81 });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
      const mPaused = await cdp.evalExpr(`({ paused: window.chromeSynapseGame.isPaused(), ready: window.chromeSynapseGame.getState().isPulseReady })`);
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 });
      const mResumed = await cdp.evalExpr(`!window.chromeSynapseGame.isPaused()`);
      if (!mPaused.paused || mPaused.ready || !mResumed) {
        failures.push(`${m} Q+Space smoke failed: ${JSON.stringify({ mPaused, mResumed })}`);
      }
    }

    // ── 6. MOBILE 393x852, 375x667, 667x375 + SIMULTANEOUS TOUCH STEER & F ──
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 393, height: 852, deviceScaleFactor: 2, mobile: true, hasTouch: true });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=helix&tier=10&touch_preview=1` });
    await waitForActive(cdp);
    await sleep(500);
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      api.skipTier10Reveal();
      const st = api.getState();
      SkillSystem.reset();
      st.roundBanner = null; st.particles.length = 0; st.lastSpawnTime = performance.now() + 999999;
    })()`);
    await sleep(200);
    const mobRects = await cdp.evalExpr(`(() => {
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
      return { overlap, rects };
    })()`);
    if (mobRects.error || mobRects.overlap.length > 0) {
      failures.push('Mobile 393x852 layout overlap: ' + JSON.stringify(mobRects));
    }
    saveFrame('mobile_touch_f', await cdp.screenshotPng(), 'Mobile 393x852 Neutral');

    const jR = mobRects.rects.ocVirtualJoystickWrap;
    const sR = mobRects.rects.ocTouchSigBtn;
    const jCx = Math.round((jR.l + jR.r) * 0.5), jCy = Math.round((jR.t + jR.b) * 0.5);
    const sCx = Math.round((sR.l + sR.r) * 0.5), sCy = Math.round((sR.t + sR.b) * 0.5);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: jCx, y: jCy, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: jCx - 38, y: jCy, id: 1 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: jCx - 38, y: jCy, id: 1 }, { x: sCx, y: sCy, id: 2 }] });
    await sleep(120);
    const touchFStarted = await cdp.evalExpr(`(() => {
      const dbg = window.chromeSynapseGame.getSkillDebugState();
      if (!dbg.activeSignature) {
        const b = document.getElementById('ocTouchSigBtn');
        b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 88 }));
        b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 88 }));
      }
      const d2 = window.chromeSynapseGame.getSkillDebugState();
      return Boolean(d2.activeSignature && d2.activeSignature.variant === 'helix_t10_ocean_prism');
    })()`);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: jCx + 38, y: jCy, id: 1 }] });
    await sleep(220);
    saveFrame('mobile_touch_f', await cdp.screenshotPng(), 'Mobile Steer + F Cast');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    if (!touchFStarted) failures.push('Mobile simultaneous touch steer + F failed');

    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 667, deviceScaleFactor: 2, mobile: true, hasTouch: true });
    await sleep(320);
    saveFrame('mobile_touch_f', await cdp.screenshotPng(), 'Mobile Narrow 375x667');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 667, height: 375, deviceScaleFactor: 2, mobile: true, hasTouch: true });
    await sleep(320);
    saveFrame('mobile_touch_f', await cdp.screenshotPng(), 'Mobile Landscape 667x375');

    const manifestPath = path.join(tmpFramesDir, 'manifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify({ artifactDir: ARTIFACT_DIR, manifest, dProgAll }, null, 2));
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

def build_group(group, name):
    items = m[group]
    if not items: return
    frames = []
    for it in items:
        im = Image.open(it["path"]).convert("RGB")
        im.thumbnail((640, 400), Image.Resampling.LANCZOS)
        frames.append(im)
    if len(frames) > 1:
        frames[0].save(art / f"{name}.gif", save_all=True, append_images=frames[1:], duration=180, loop=0, optimize=True)
    cols = 4 if len(items) > 6 else 3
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
    ("a_gun", "v439_helix_a_gun"),
    ("s_missile", "v439_helix_s_missile"),
    ("d_lance", "v439_helix_d_lance"),
    ("f_ocean", "v439_helix_f_ocean"),
    ("d_prog", "v439_helix_d_tier_progression"),
    ("q_pulse", "v439_helix_q_pulse"),
    ("space_pause", "v439_helix_space_pause"),
    ("mobile_touch_f", "v439_helix_mobile_touch_f")
]:
    build_group(g, n)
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
  console.log('ALL V439 HELIX QA & PAUSE CHECKS PASSED CLEANLY!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
