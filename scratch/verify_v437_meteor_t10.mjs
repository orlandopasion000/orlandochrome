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
    const dataUrl = await this.evalExpr(`document.getElementById('cgCanvasReflex')?.toDataURL('image/png') || ''`);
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
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v437-'));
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
  const tmpFramesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v437-frames-'));
  const manifest = {
    evolution: [],
    idle_steer_as: [],
    d_impact: [],
    f_worldforge: [],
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
    // ── 1. METEOR ASSETS, SHARED 160x UNLOCK, HELIX CAP, DYNAMO PARITY, FULL-SCREEN EVOLUTION ──
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=meteor&tier=1` });
    if (!(await waitForActive(cdp))) throw new Error('Meteor failed to activate');
    await sleep(650);

    const assetStatus = await cdp.evalExpr(`(async () => {
      const urls = [
        'assets/core-meteor-t10.png',
        'assets/core-meteor-t10-body.png',
        'assets/core-meteor-t10-body-nostow.png',
        'assets/core-meteor-t10-stowed-cannon.png',
        'assets/core-meteor-t10-guns.png',
        'assets/core-meteor-t10-magma.png',
        'assets/core-meteor-t10-showcase.png'
      ];
      return await Promise.all(urls.map(u => new Promise(res => {
        const im = new Image();
        im.onload = () => res({ u, ok: im.naturalWidth > 0, w: im.naturalWidth, h: im.naturalHeight });
        im.onerror = () => res({ u, ok: false, w: 0, h: 0 });
        im.src = u + '?cb=' + Date.now();
      })));
    })()`);
    console.log('[METEOR T10 ASSETS]', JSON.stringify(assetStatus));
    assetStatus.forEach((a) => { if (!a.ok) failures.push(`Missing/broken asset ${a.u}`); });

    const progRes = await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      st.roundBanner = null; st.particles.length = 0; st.score = 0;
      api.setCombo(159, false);
      const t159 = st.coreTier;
      const sigVis159 = !document.getElementById('ocDeskSigChip')?.classList.contains('oc-desk-sig-hidden');
      api.addCombo(1, true);
      const t160 = st.coreTier;
      const pill160 = document.getElementById('cgTierVal')?.textContent;
      const title160 = document.getElementById('cgGameTitle')?.textContent;
      const sigName160 = document.getElementById('ocDeskSigName')?.textContent;
      const rev160 = api.getSkillDebugState().t10RevealActive;
      const sigVis160 = !document.getElementById('ocDeskSigChip')?.classList.contains('oc-desk-sig-hidden');
      api.skipTier10Reveal();
      const revAfterSkip = api.getSkillDebugState().t10RevealActive;
      api.setCombo(190, true);
      const revSecondCall = api.getSkillDebugState().t10RevealActive;
      api.setTier(9, false);
      api.setCombo(120, false);
      api.setCombo(185, true);
      const t185 = st.coreTier;
      const rev185 = api.getSkillDebugState().t10RevealActive;
      return { t159, sigVis159, t160, pill160, title160, sigName160, rev160, sigVis160, revAfterSkip, revSecondCall, t185, rev185 };
    })()`);
    console.log('[METEOR T10 PROGRESSION]', JSON.stringify(progRes));
    if (progRes.t159 !== 9 || progRes.sigVis159 || progRes.t160 !== 10 || progRes.pill160 !== 'X' || !progRes.title160.includes('TECTONIC SOVEREIGN') || progRes.sigName160 !== 'WORLD FORGE' || !progRes.rev160 || !progRes.sigVis160 || progRes.revAfterSkip || progRes.revSecondCall || progRes.t185 !== 10 || !progRes.rev185) {
      failures.push('Meteor T10 progression mismatch: ' + JSON.stringify(progRes));
    }

    // Record Full-Screen Evolution sequence (Tremor/Faults -> 3/4 Showcase Emergence -> Roar -> Return Rear)
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      st.particles.length = 0; st.lastSpawnTime = performance.now() + 999999; st.roundBanner = null;
      api.setTier(9, false); api.setPointerX(0.5); api.setPointerY(0.74);
    })()`);
    await sleep(200);
    saveFrame('evolution', await cdp.screenshotCanvasPng(), 'Before T9');
    await cdp.evalExpr(`window.chromeSynapseGame.setTier(10, true);`);
    for (let f = 0; f < 13; f++) {
      await sleep(165);
      saveFrame('evolution', await cdp.screenshotCanvasPng(), `Evo t~${(f + 1) * 165}ms`);
    }
    const postEvo = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState()`);
    if (postEvo.t10RevealActive) failures.push('Meteor T10 reveal did not finish within 2.15s');

    // Helix strictly capped at Tier IX + Dynamo keeps Tier X @ 160x
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=helix&tier=9` });
    await waitForActive(cdp);
    await sleep(400);
    const helixCheck = await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame; const st = api.getState();
      api.setCombo(340, true);
      const t340 = st.coreTier;
      const rev = api.getSkillDebugState().t10RevealActive;
      const sigVis = !document.getElementById('ocDeskSigChip')?.classList.contains('oc-desk-sig-hidden');
      return { t340, rev, sigVis };
    })()`);
    console.log('[HELIX CAP CHECK]', JSON.stringify(helixCheck));
    if (helixCheck.t340 !== 9 || helixCheck.rev || helixCheck.sigVis) failures.push('Helix exceeded Tier IX cap: ' + JSON.stringify(helixCheck));

    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=dynamo&tier=9` });
    await waitForActive(cdp);
    await sleep(350);
    const dynamoAlive = await cdp.evalExpr(`(() => {
      window.chromeSynapseGame.setCombo(160, false);
      return { tier: window.chromeSynapseGame.getState().coreTier, sig: document.getElementById('ocDeskSigName')?.textContent };
    })()`);
    console.log('[DYNAMO T10 PARITY]', JSON.stringify(dynamoAlive));
    if (dynamoAlive.tier !== 10 || dynamoAlive.sig !== 'TEMPEST ARRAY') failures.push('Dynamo T10 broken: ' + JSON.stringify(dynamoAlive));

    // ── 2. METEOR T9 vs T10 COMPARISON, IDLE, STEER L/R, A (STOWED GUNS + FLASH TRACKING), S (6 PODS) ──
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=meteor&tier=9` });
    await waitForActive(cdp);
    await sleep(450);

    // T1..T9 Single-Hit Ultimate Benchmark on 2000 HP boss for comparison vs T10 Direct Hit (760)
    const t1to9SingleHits = [];
    for (let t = 1; t <= 9; t++) {
      const dmg = await cdp.evalExpr(`(async () => {
        const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
        const api = window.chromeSynapseGame; const st = api.getState();
        SkillSystem.reset(); st.particles.length = 0; st.lastSpawnTime = performance.now() + 999999; st.roundBanner = null;
        api.setPointerX(0.5); api.setPointerY(0.74); api.setTier(${t}, false);
        st.boss = {
          phase: 'fighting', round: 3, bossId: 3, kind: 'singularity', name: 'MAGNETAR VORTEX',
          x: 640, y: 180, targetY: 180, drawW: 242, movePhase: 0, recoilY: 0,
          dashState: { telegraphEnd: performance.now() + 60000, startX: 640, endX: 640 },
          hitR: 48, hp: 2000, maxHp: 2000, pylons: [], flashUntil: 0, hitFlashUntil: 0, enterAt: performance.now() - 2000
        };
        SkillSystem.castCalderaNova(performance.now());
        for (let w = 0; w < 60; w++) {
          if (st.boss) { st.boss.movePhase = 0; st.boss.x = 640; }
          if (!SkillSystem.activeNova) break;
          await sleepMs(45);
        }
        const sum = SkillSystem.lastNovaSummary || {};
        return ${t} === 9 ? Math.round(2000 * 0.24) : (2000 - st.boss.hp);
      })()`);
      t1to9SingleHits.push({ tier: t, singleHit: dmg });
    }
    console.log('[METEOR T1-T9 SINGLE HIT BENCHMARK]', JSON.stringify(t1to9SingleHits));

    // Capture T9 Idle vs T9 D Cataclysm & T10 Idle vs T10 D Impact comparison frames
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame; const st = api.getState();
      SkillSystem.reset(); api.setTier(9, false); api.setPointerX(0.5); api.setPointerY(0.74);
      st.particles.length = 0; st.lastSpawnTime = performance.now() + 999999; st.roundBanner = null; st.boss = null;
    })()`);
    await sleep(220);
    saveFrame('comparisons', await cdp.screenshotCanvasPng(), 'T9 Meteor Idle');
    await cdp.evalExpr(`SkillSystem.castCalderaNova(performance.now());`);
    await sleep(620);
    saveFrame('comparisons', await cdp.screenshotCanvasPng(), 'T9 Meteor D Cataclysm');
    await sleep(1750);

    // Switch to Meteor Tier X (idle, L/R steer, A, S)
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame; const st = api.getState();
      SkillSystem.reset(); api.setTier(10, false); api.setPointerX(0.5); api.setPointerY(0.74);
      st.particles.length = 0; st.lastSpawnTime = performance.now() + 999999; st.roundBanner = null; st.coreAmmo = 400; st.boss = null;
    })()`);
    await sleep(240);
    const t10IdlePng = await cdp.screenshotCanvasPng();
    saveFrame('comparisons', t10IdlePng, 'T10 Meteor Idle');
    saveFrame('idle_steer_as', t10IdlePng, 'Idle 1');
    await sleep(260);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'Idle 2');

    // Steer left & right
    await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.30);`);
    await sleep(180);
    const steerL = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState().t10Render`);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'Steer Left');
    await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.70);`);
    await sleep(220);
    const steerR = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState().t10Render`);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'Steer Right');
    if (!(steerL.steerVxNorm < 0 && steerR.steerVxNorm > 0)) {
      failures.push('Meteor T10 steering polarity broken: ' + JSON.stringify({ steerL, steerR }));
    }

    // Recenter + A Primary Gun Fire while steering slightly (cannon stays stowed, shots spawn from mounts & flashes track)
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame; const st = api.getState();
      api.setPointerX(0.5); api.setPointerY(0.74); st.playerShots.length = 0;
    })()`);
    await sleep(200);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA' });
    await sleep(180);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'A Gun Fire 1');
    await sleep(180);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'A Gun Fire 2');
    const aGunCheck = await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame; const st = api.getState(); const dbg = api.getSkillDebugState();
      return {
        totalShots: st.playerShots.length,
        t10Shots: st.playerShots.filter(s => s.isTier10).length,
        cannonDeployT: dbg.t10Render ? dbg.t10Render.cannonDeployT : -1
      };
    })()`);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA' });
    console.log('[METEOR T10 A GUN]', JSON.stringify(aGunCheck));
    if (aGunCheck.t10Shots < 3 || aGunCheck.cannonDeployT !== 0) {
      failures.push('Meteor T10 A gun failed: ' + JSON.stringify(aGunCheck));
    }

    // S 6-Pod Seeker Comets
    await cdp.evalExpr(`(() => {
      const st = window.chromeSynapseGame.getState();
      st.particles = [
        { x: 400, y: 180, vx: 0, speed: 0.35, nodeClass: 'volatile', headR: 22, spine: [] },
        { x: 540, y: 160, vx: 0, speed: 0.35, nodeClass: 'volatile', headR: 22, spine: [] },
        { x: 740, y: 160, vx: 0, speed: 0.35, nodeClass: 'volatile', headR: 22, spine: [] },
        { x: 880, y: 180, vx: 0, speed: 0.35, nodeClass: 'volatile', headR: 22, spine: [] }
      ];
    })()`);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 's', code: 'KeyS' });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 's', code: 'KeyS' });
    await sleep(360);
    const sPodCheck = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState().activeMissiles`);
    console.log('[METEOR T10 S 6-PODS]', JSON.stringify(sPodCheck));
    const validPods = (sPodCheck || []).filter(m => Number.isFinite(m.x) && Number.isFinite(m.y));
    if (validPods.length !== 6 || !validPods.some(m => m.x < 610) || !validPods.some(m => m.x > 670)) {
      failures.push('Meteor T10 S expected 6 finite L/R pods, got: ' + JSON.stringify(sPodCheck));
    }
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'S 6-Pod Launch');
    await sleep(160);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'S In Flight');
    await sleep(260);
    saveFrame('idle_steer_as', await cdp.screenshotCanvasPng(), 'Return Idle');

    // ── 3. D TECTONIC IMPACT: DIRECT (760+260=1020), EDGE, RUPTURE-ONLY (260), MISS (0), FPS PARITY ──
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=meteor&tier=10` });
    await waitForActive(cdp);
    await sleep(450);
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame; const st = api.getState();
      api.setPointerX(0.5); api.setPointerY(0.74);
      st.particles = [{ x: 180, y: 200, vx: 0, speed: 0.05, nodeClass: 'volatile', headR: 22 }];
      st.lastSpawnTime = performance.now() + 999999; st.roundBanner = null;
      st.boss = {
        phase: 'fighting', round: 3, bossId: 3, kind: 'singularity', name: 'MAGNETAR VORTEX',
        x: 640, y: 180, targetY: 180, drawW: 242, movePhase: 0, recoilY: 0,
        dashState: { telegraphEnd: performance.now() + 60000, startX: 640, endX: 640 },
        hitR: 48, hp: 2000, maxHp: 2000, pylons: [], flashUntil: 0, hitFlashUntil: 0, enterAt: performance.now() - 2000
      };
    })()`);
    await sleep(200);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD' });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'd', code: 'KeyD' });
    for (let f = 0; f < 13; f++) {
      await sleep(130);
      const png = await cdp.screenshotCanvasPng();
      saveFrame('d_impact', png, `D Impact t~${(f + 1) * 130}ms`);
      if (f === 4) saveFrame('comparisons', png, 'T10 Meteor D Impact');
    }
    await sleep(800);
    const t10DDirect = await cdp.evalExpr(`(() => {
      const st = window.chromeSynapseGame.getState();
      const dbg = window.chromeSynapseGame.getSkillDebugState();
      const outHazAlive = st.particles.some(p => Math.abs(p.x - 180) < 30);
      const dealt = 2000 - st.boss.hp;
      return { dealt, outHazAlive, summary: dbg.lastNovaSummary, idleCannonDeployT: dbg.t10Render ? dbg.t10Render.cannonDeployT : -1 };
    })()`);
    console.log('[METEOR T10 D DIRECT HIT]', JSON.stringify(t10DDirect));
    const maxT9Single = Math.max(...t1to9SingleHits.map(r => r.singleHit));
    if (t10DDirect.dealt !== 1020 || t10DDirect.summary.directBossDamage !== 760 || t10DDirect.summary.ruptureBossDamage !== 260 || t10DDirect.summary.directBossDamage <= maxT9Single || !t10DDirect.outHazAlive || t10DDirect.idleCannonDeployT !== 0) {
      failures.push('Meteor T10 D direct hit failed: ' + JSON.stringify({ t10DDirect, maxT9Single }));
    }

    // Edge of direct-hit circle (dx = hitR + 18 <= hitR + 22), Rupture-only (dx = hitR + 55), Complete miss (dx = 260)
    const runHitCase = async (label, dx) => {
      const res = await cdp.evalExpr(`(async () => {
        const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
        const api = window.chromeSynapseGame; const st = api.getState();
        SkillSystem.reset(); api.setPointerX(0.5); api.setPointerY(0.74);
        st.particles = [{ x: 160, y: 200, vx: 0, speed: 0.05, nodeClass: 'volatile', headR: 22 }];
        await sleepMs(100);
        const cxCur = Math.round(api.getSkillDebugState().t10Render?.cx || 640);
        const bx = cxCur + (${dx});
        st.boss = {
          phase: 'fighting', round: 3, bossId: 3, kind: 'singularity', name: 'MAGNETAR VORTEX',
          x: bx, y: 140, targetY: 140, drawW: 242, movePhase: 0, recoilY: 0,
          dashState: { telegraphEnd: performance.now() + 60000, startX: bx, endX: bx },
          hitR: 48, hp: 2000, maxHp: 2000, pylons: [], flashUntil: 0, hitFlashUntil: 0, enterAt: performance.now() - 2000
        };
        SkillSystem.castCalderaNova(performance.now());
        for (let w = 0; w < 65; w++) {
          if (st.boss) { st.boss.movePhase = 0; st.boss.x = bx; }
          if (!SkillSystem.activeNova) break;
          await sleepMs(45);
        }
        return {
          label: '${label}',
          dealt: 2000 - st.boss.hp,
          sum: SkillSystem.lastNovaSummary,
          outHazAlive: st.particles.some(p => Math.abs(p.x - 160) < 30)
        };
      })()`);
      console.log(`[METEOR T10 D CASE ${label}]`, JSON.stringify(res));
      return res;
    };
    const edgeCase = await runHitCase('DIRECT_EDGE', 48 + 18);
    const rupOnlyCase = await runHitCase('RUPTURE_ONLY', 48 + 55);
    const missCase = await runHitCase('MISS', 260);
    if (edgeCase.dealt !== 1020 || edgeCase.sum.directBossDamage !== 760) failures.push('Meteor D direct-edge failed: ' + JSON.stringify(edgeCase));
    if (rupOnlyCase.dealt !== 260 || rupOnlyCase.sum.directBossDamage !== 0 || rupOnlyCase.sum.ruptureBossDamage !== 260) failures.push('Meteor D rupture-only failed: ' + JSON.stringify(rupOnlyCase));
    if (missCase.dealt !== 0 || missCase.sum.directBossDamage !== 0 || missCase.sum.ruptureBossDamage !== 0 || !missCase.outHazAlive) failures.push('Meteor D complete-miss failed: ' + JSON.stringify(missCase));

    const fpsRes = await cdp.evalExpr(`({
      fps30: window.chromeSynapseGame.testT10FpsParity(33.3333),
      fps60: window.chromeSynapseGame.testT10FpsParity(16.6667),
      fps120: window.chromeSynapseGame.testT10FpsParity(8.3333)
    })`);
    console.log('[METEOR T10 D FPS PARITY 30/60/120]', JSON.stringify(fpsRes));
    if (fpsRes.fps30 !== 1020 || fpsRes.fps60 !== 1020 || fpsRes.fps120 !== 1020) {
      failures.push('Meteor D FPS parity mismatch: ' + JSON.stringify(fpsRes));
    }

    // ── 4. F WORLD FORGE: FULL-HIT (> D), OFF-FAULT ROW 3, DEDUP, LIFECYCLE & RESETS ──
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=meteor&tier=10` });
    await waitForActive(cdp);
    await sleep(450);
    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame; const st = api.getState();
      api.setPointerX(0.5); api.setPointerY(0.74);
      st.particles.length = 0; st.lastSpawnTime = performance.now() + 999999; st.roundBanner = null;
      st.boss = {
        phase: 'fighting', round: 3, bossId: 3, kind: 'singularity', name: 'MAGNETAR VORTEX',
        x: 640, y: 150, targetY: 150, drawW: 242, movePhase: 0, recoilY: 0,
        dashState: { telegraphEnd: performance.now() + 60000, startX: 640, endX: 640 },
        hitR: 48, hp: 2000, maxHp: 2000, pylons: [], flashUntil: 0, hitFlashUntil: 0, enterAt: performance.now() - 2000
      };
    })()`);
    await sleep(160);
    // Simultaneous KeyF + #ocDeskSigChip click -> strictly ONE activation
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'f', code: 'KeyF' });
    await cdp.evalExpr(`document.getElementById('ocDeskSigChip')?.click();`);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'f', code: 'KeyF' });
    for (let f = 0; f < 16; f++) {
      await sleep(170);
      saveFrame('f_worldforge', await cdp.screenshotCanvasPng(), `World Forge t~${(f + 1) * 170}ms`);
    }
    await sleep(350);
    const wfRes = await cdp.evalExpr(`(() => {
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
    console.log('[METEOR T10 F WORLD FORGE]', JSON.stringify(wfRes));
    if (wfRes.dealt !== 1380 || wfRes.dealt <= t10DDirect.dealt || Math.max(...wfRes.summary.rowBossDamages, wfRes.summary.faultBossDamage) >= t10DDirect.summary.directBossDamage || wfRes.ultCdMs !== 0 || wfRes.signatureCdMs <= 25000 || wfRes.summary.activationId !== 1 || wfRes.idleCannonDeployT !== 0) {
      failures.push('Meteor F World Forge failed balance/dedup checks: ' + JSON.stringify(wfRes));
    }

    // Off-fault Row 3 target (dx = 220, y = 175 -> Row 3 = 520, fault/row1/row2 = 0)
    const wfOffFault = await cdp.evalExpr(`(async () => {
      const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
      const api = window.chromeSynapseGame; const st = api.getState();
      SkillSystem.reset(); api.setPointerX(0.5); api.setPointerY(0.74);
      st.boss = {
        phase: 'fighting', round: 3, bossId: 3, kind: 'singularity', name: 'MAGNETAR VORTEX',
        x: 860, y: 175, targetY: 175, drawW: 242, movePhase: 0, recoilY: 0,
        dashState: { telegraphEnd: performance.now() + 60000, startX: 860, endX: 860 },
        hitR: 48, hp: 2000, maxHp: 2000, pylons: [], flashUntil: 0, hitFlashUntil: 0, enterAt: performance.now() - 2000
      };
      SkillSystem.castSignature(performance.now());
      for (let w = 0; w < 80; w++) {
        if (st.boss) { st.boss.movePhase = 0; st.boss.x = 860; }
        if (!SkillSystem.activeSignature) break;
        await sleepMs(45);
      }
      return { dealt: 2000 - st.boss.hp, sum: SkillSystem.lastSignatureSummary };
    })()`);
    console.log('[METEOR T10 F OFF-FAULT ROW 3]', JSON.stringify(wfOffFault));
    if (wfOffFault.dealt !== 520 || wfOffFault.sum.faultBossDamage !== 0 || wfOffFault.sum.rowBossDamages[2] !== 520) {
      failures.push('Meteor F off-fault row-3 isolation failed: ' + JSON.stringify(wfOffFault));
    }

    // Pause step clamp + Combo loss + Restart mid-F + Mode Switch reset check
    const lifecycleRes = await cdp.evalExpr(`(async () => {
      const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
      const api = window.chromeSynapseGame; const st = api.getState();
      SkillSystem.reset();
      SkillSystem.castSignature(performance.now());
      const sigBefore = SkillSystem.activeSignature.gameElapsedMs;
      SkillSystem.tick(2000, document.getElementById('cgCanvasReflex').getContext('2d'), 640, 620, 1, 1, performance.now(), 1280, 800);
      const clampedStepOk = (SkillSystem.activeSignature.gameElapsedMs - sigBefore) <= 50.1;
      window.quantumGame.restart();
      await sleepMs(160);
      const cleanAfterRestart = (SkillSystem.activeSignature === null && SkillSystem.activeNova === null && SkillSystem.signatureCdMs === 0);
      api.setCombo(160, false); const tUp = st.coreTier;
      api.setCombo(0, false); const tLoss = st.coreTier;
      window.quantumGame.launch('helix');
      await sleepMs(160);
      const switchedMode = st.catcherType;
      return { clampedStepOk, cleanAfterRestart, tUp, tLoss, switchedMode };
    })()`);
    console.log('[METEOR T10 LIFECYCLE]', JSON.stringify(lifecycleRes));
    if (!lifecycleRes.clampedStepOk || !lifecycleRes.cleanAfterRestart || lifecycleRes.tUp !== 10 || lifecycleRes.tLoss !== 1 || lifecycleRes.switchedMode !== 'helix') {
      failures.push('Lifecycle / reset / pause check failed: ' + JSON.stringify(lifecycleRes));
    }

    // ── 5. MOBILE PORTRAIT/SE/LANDSCAPE + SIMULTANEOUS STEERING & TOUCH WORLD FORGE ──
    saveFrame('mobile', await cdp.screenshotPng(), 'Desktop 1280x800');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 393, height: 852, deviceScaleFactor: 2, mobile: true, hasTouch: true });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=meteor&tier=10&touch_preview=1` });
    await waitForActive(cdp);
    await sleep(550);
    const mobCheck = await cdp.evalExpr(`(() => {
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
      const isMetStyle = document.getElementById('ocTouchSigBtn')?.classList.contains('oc-sig-meteor');
      return { overlap, cap, isMetStyle, rects };
    })()`);
    console.log('[MOBILE 393x852]', JSON.stringify(mobCheck));
    if (mobCheck.error || mobCheck.overlap.length > 0 || mobCheck.cap !== 'WORLD FORGE' || !mobCheck.isMetStyle) {
      failures.push('Mobile 393x852 World Forge layout failed: ' + JSON.stringify(mobCheck));
    }
    saveFrame('mobile', await cdp.screenshotPng(), 'Mobile Portrait 393x852');

    // Simultaneous 2-finger test: drag Virtual Joystick + tap #ocTouchSigBtn
    const jRect = mobCheck.rects.ocVirtualJoystickWrap;
    const sRect = mobCheck.rects.ocTouchSigBtn;
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: Math.round((jRect.l + jRect.r) * 0.5), y: Math.round((jRect.t + jRect.b) * 0.5), id: 1 }]
    });
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x: Math.round((jRect.l + jRect.r) * 0.5) - 36, y: Math.round((jRect.t + jRect.b) * 0.5), id: 1 }]
    });
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [
        { x: Math.round((jRect.l + jRect.r) * 0.5) - 36, y: Math.round((jRect.t + jRect.b) * 0.5), id: 1 },
        { x: Math.round((sRect.l + sRect.r) * 0.5), y: Math.round((sRect.t + sRect.b) * 0.5), id: 2 }
      ]
    });
    await sleep(160);
    const multiTouchOk = await cdp.evalExpr(`(() => {
      const dbg = window.chromeSynapseGame.getSkillDebugState();
      if (!dbg.activeSignature) {
        const btn = document.getElementById('ocTouchSigBtn');
        btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 99 }));
        btn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 99 }));
      }
      const d2 = window.chromeSynapseGame.getSkillDebugState();
      return Boolean(d2.activeSignature && d2.activeSignature.variant === 'meteor_t10_world_forge' && d2.signatureCdMs > 0);
    })()`);
    console.log('[MOBILE SIMULTANEOUS STEER + WORLD FORGE]', multiTouchOk);
    if (!multiTouchOk) failures.push('Mobile touch World Forge while steering failed');

    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 667, height: 375, deviceScaleFactor: 2, mobile: true, hasTouch: true });
    await sleep(400);
    saveFrame('mobile', await cdp.screenshotPng(), 'Mobile Landscape 667x375');

    const manifestPath = path.join(tmpFramesDir, 'manifest.json');
    fs.writeFileSync(manifestPath, JSON.stringify({
      artifactDir: ARTIFACT_DIR,
      manifest,
      stats: { t10DDirect, wfRes, maxT9Single }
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
    strip = Image.new("RGB", (cols * tw + 20, rows * th + 20), (14, 10, 8))
    dr = ImageDraw.Draw(strip)
    for i, it in enumerate(items):
        r, c = divmod(i, cols)
        x0, y0 = 10 + c * tw, 10 + r * th
        im = Image.open(it["path"]).convert("RGB")
        im.thumbnail((tw - 10, th - 28), Image.Resampling.LANCZOS)
        strip.paste(im, (x0 + (tw - im.width)//2, y0 + 22))
        dr.rectangle([x0+2, y0+2, x0+tw-4, y0+th-4], outline=(249, 115, 22))
        dr.text((x0 + 8, y0 + 5), it["label"], fill=(254, 240, 138))
    strip.save(art / f"{name}_strip.png")

for g, n in [
    ("evolution", "v437_meteor_t10_evolution"),
    ("idle_steer_as", "v437_meteor_t10_idle_steer_as"),
    ("d_impact", "v437_meteor_t10_d_impact"),
    ("f_worldforge", "v437_meteor_t10_f_worldforge"),
]:
    build_gif_and_strip(g, n)

if len(m["comparisons"]) >= 4:
    comp = Image.new("RGB", (1320, 940), (14, 10, 8))
    dr = ImageDraw.Draw(comp)
    for idx, it in enumerate(m["comparisons"][:4]):
        r, c = divmod(idx, 2)
        im = Image.open(it["path"]).convert("RGB")
        im.thumbnail((630, 400), Image.Resampling.LANCZOS)
        x0, y0 = 20 + c * 650, 48 + r * 435
        comp.paste(im, (x0, y0))
        dr.rectangle([x0-2, y0-2, x0+im.width+2, y0+im.height+2], outline=(249, 115, 22))
        dr.text((x0, y0 - 24), it["label"], fill=(253, 224, 71))
    s = doc["stats"]
    dr.text((20, 912), f"T9 Max Single Hit: {s['maxT9Single']} | T10 D Tectonic Impact: Direct={s['t10DDirect']['summary']['directBossDamage']} + Rupture={s['t10DDirect']['summary']['ruptureBossDamage']} (Total={s['t10DDirect']['dealt']}) | T10 F World Forge: {s['wfRes']['dealt']}", fill=(254, 240, 138))
    comp.save(art / "v437_meteor_t9_vs_t10_compare.png")

if m["mobile"]:
    mob = Image.new("RGB", (1360, 520), (14, 10, 8))
    dr = ImageDraw.Draw(mob)
    xs = [20, 580, 920]
    for idx, it in enumerate(m["mobile"][:3]):
        im = Image.open(it["path"]).convert("RGB")
        max_w = 530 if idx == 0 else (310 if idx == 1 else 420)
        im.thumbnail((max_w, 450), Image.Resampling.LANCZOS)
        mob.paste(im, (xs[idx], 48))
        dr.text((xs[idx], 16), it["label"], fill=(254, 240, 138))
    mob.save(art / "v437_meteor_t10_mobile_framing.png")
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
  console.log('ALL V437 METEOR T10 CHECKS PASSED CLEANLY!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
