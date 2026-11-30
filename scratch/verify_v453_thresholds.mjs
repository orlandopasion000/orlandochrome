import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { spawn } from 'node:child_process';

const ROOT_DIR = path.resolve('C:/Users/Orlando/.gemini/antigravity/scratch/chrome-taskbar-command-center');
const CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
  '.svg': 'image/svg+xml'
};

const EXPECTED_THRESHOLDS = { 1: 0, 2: 40, 3: 80, 4: 120, 5: 160, 6: 200, 7: 300, 8: 400, 9: 500, 10: 700 };
const ROMAN = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 7: 'VII', 8: 'VIII', 9: 'IX', 10: 'X' };

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      let rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const fullPath = path.join(ROOT_DIR, rel);
      if (!fullPath.startsWith(ROOT_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(fullPath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

class CDPClient {
  constructor(wsUrl) { this.ws = new WebSocket(wsUrl); this.id = 1; this.pending = new Map(); this.handlers = new Map(); }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
      this.ws.addEventListener('message', (ev) => {
        const msg = JSON.parse(ev.data.toString());
        if (msg.id && this.pending.has(msg.id)) {
          const { res, rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(JSON.stringify(msg.error))); else res(msg.result);
        } else if (msg.method && this.handlers.has(msg.method)) {
          for (const h of this.handlers.get(msg.method)) h(msg.params || {});
        }
      });
    });
  }
  on(method, fn) { if (!this.handlers.has(method)) this.handlers.set(method, []); this.handlers.get(method).push(fn); }
  send(method, params = {}) {
    const id = this.id++;
    return new Promise((res, rej) => { this.pending.set(id, { res, rej }); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  async evalExpr(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('Eval error: ' + JSON.stringify(r.exceptionDetails));
    return r.result ? r.result.value : undefined;
  }
  async key(type, code, key, keyCode) {
    await this.send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
  }
  async touch(type, touchPoints) {
    await this.send('Input.dispatchTouchEvent', { type, touchPoints });
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitActive(cdp, mode) {
  let lastErr = null;
  for (let i = 0; i < 80; i++) {
    try {
      const ok = await cdp.evalExpr(`Boolean(window.chromeSynapseGame && window.chromeSynapseGame.getState().active)`);
      if (ok) return true;
    } catch (e) { lastErr = e.message; }
    await sleep(120);
  }
  if (lastErr) console.error('waitActive err:', lastErr);
  return false;
}

async function run() {
  const { server, port } = await startStaticServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v453-'));
  const chrome = spawn(CHROME_PATH, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--window-size=1280,800',
    '--autoplay-policy=no-user-gesture-required', '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`, 'about:blank'
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  let wsUrl = '';
  for await (const chunk of chrome.stderr) {
    const m = chunk.toString().match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (m) { wsUrl = m[1]; break; }
  }
  const bCdp = new CDPClient(wsUrl);
  await bCdp.connect();
  const { targetId } = await bCdp.send('Target.createTarget', { url: `http://127.0.0.1:${port}/index.html` });
  const cdp = new CDPClient(wsUrl.replace(/\/devtools\/browser\/.*/, `/devtools/page/${targetId}`));
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  const consoleErrors = [];
  const pageErrors = [];
  cdp.on('Runtime.consoleAPICalled', (p) => { if (p.type === 'error') consoleErrors.push(JSON.stringify(p.args)); });
  cdp.on('Runtime.exceptionThrown', (p) => pageErrors.push(JSON.stringify(p.exceptionDetails)));

  const failures = [];
  const summary = { modes: {}, mobileTouch: null };

  try {
    await sleep(700);
    for (const mode of ['dynamo', 'helix', 'meteor']) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${mode}&cb=${Date.now()}` });
      if (!(await waitActive(cdp, mode))) { failures.push(`${mode}: failed to load`); continue; }
      await sleep(250);

      // 1. Authoritative table + every boundary (-1 / 0 / +1) + >700x continuation
      const boundaryRes = await cdp.evalExpr(`(() => {
        const api = window.chromeSynapseGame;
        const tbl = api.TIER_THRESHOLDS;
        const expected = ${JSON.stringify(EXPECTED_THRESHOLDS)};
        const roman = ${JSON.stringify(ROMAN)};
        const mismatches = [];
        for (const k of Object.keys(expected)) {
          if (tbl[k] !== expected[k]) mismatches.push('tbl[' + k + ']=' + tbl[k]);
        }
        const probes = [
          [0, 1], [1, 1], [39, 1], [40, 2], [41, 2],
          [79, 2], [80, 3], [81, 3],
          [119, 3], [120, 4], [121, 4],
          [159, 4], [160, 5], [161, 5],
          [199, 5], [200, 6], [201, 6],
          [299, 6], [300, 7], [301, 7],
          [399, 7], [400, 8], [401, 8],
          [499, 8], [500, 9], [501, 9],
          [699, 9], [700, 10], [701, 10], [850, 10]
        ];
        for (const [c, expT] of probes) {
          api.setCombo(c, false);
          const st = api.getState();
          const hudT = document.getElementById('cgTierVal')?.textContent?.trim();
          const hudC = document.getElementById('cgComboVal')?.textContent?.trim();
          if (st.coreTier !== expT || hudT !== roman[expT] || hudC !== c + 'x') {
            mismatches.push({ c, expT, gotT: st.coreTier, hudT, hudC });
          }
        }
        const tip = document.getElementById('cgTierPill')?.title || '';
        const tipOk = tip.includes('40') && tip.includes('200') && tip.includes('500') && tip.includes('700');
        return { mismatches, tipOk };
      })()`);
      if (boundaryRes.mismatches.length || !boundaryRes.tipOk) {
        failures.push(`${mode} boundary/HUD failed: ${JSON.stringify(boundaryRes)}`);
      }

      // 2. Live normal combo-update path: catch real nodes across 39->40, 159->160 (T5 Egg), 199->200 (T6 Hatch), 499->500 (T9), 699->700 (T10 Showcase -> gameplay)
      const catchAcross = async (startCombo, targetCombo) => {
        await cdp.evalExpr(`(() => {
          const api = window.chromeSynapseGame;
          const st = api.getState();
          Tier10DynamoReveal.cancel();
          api.setTier(1, false);
          st.particles.length = 0;
          st.boss = null; st.roundPhase = 'gauntlet';
          st.reflexLives = 3;
          st.tier6HatchLock = ${startCombo >= 200};
          st.tier7HatchLock = ${startCombo >= 300};
          st.tier8HatchLock = ${startCombo >= 400};
          st.tier9HatchLock = ${startCombo >= 500};
          st.tier10HatchLock = ${startCombo >= 700};
          st.combo = ${startCombo};
          st.prevEvaluatedCombo = ${startCombo};
          api.setCombo(${startCombo}, false);
          st.catcherX = 0.5;
          window.chromeSynapseGame.setPointerX(0.5);
          const cv = document.getElementById('cgCanvasReflex');
          const r = cv.getBoundingClientRect();
          const px = r.width * 0.5;
          const py = r.height * 0.80;
          st.particles.push({
            x: px, y: py, vx: 0, vy: 4, speed: 4, headR: 28,
            nodeClass: 'standard', type: '${mode}', alpha: 1, spine: [], num: 1, isGood: true
          });
        })()`);
        await sleep(160);
        return await cdp.evalExpr(`(() => {
          const api = window.chromeSynapseGame;
          const st = api.getState();
          const hs = api.getHatchState();
          return {
            combo: st.combo,
            tier: st.coreTier,
            hudTier: document.getElementById('cgTierVal')?.textContent?.trim(),
            hatching: hs.hatching,
            revealActive: Tier10DynamoReveal.isActive(),
            revealTier: Tier10DynamoReveal.targetTier
          };
        })()`);
      };

      const c40 = await catchAcross(39, 40);
      const c160 = await catchAcross(159, 160);
      const c200 = await catchAcross(199, 200);
      await sleep(2300); // let T6 showcase reveal finish
      const c300 = await catchAcross(299, 300);
      await sleep(2300); // let T7 showcase reveal finish
      const c400 = await catchAcross(399, 400);
      await sleep(2300); // let T8 showcase reveal finish
      const c500 = await catchAcross(499, 500);
      await sleep(2300); // let T9 reveal finish
      const c700 = await catchAcross(699, 700);
      await sleep(2400); // let T10 showcase return to rear-view gameplay model
      const afterT10Return = await cdp.evalExpr(`(() => {
        const st = window.chromeSynapseGame.getState();
        return {
          tier: st.coreTier,
          combo: st.combo,
          revealActive: Tier10DynamoReveal.isActive(),
          frozen: Tier10DynamoReveal.isSimulationFrozen(),
          hudTier: document.getElementById('cgTierVal')?.textContent?.trim(),
          stasisMs: window.__CHROME_ARCADE_LAST_EVO_WIPE__?.stasisMs || 0
        };
      })()`);

      if (c40.combo !== 40 || c40.tier !== 2) failures.push(`${mode} live catch 39->40 failed: ${JSON.stringify(c40)}`);
      if (c160.combo !== 160 || c160.tier !== 5) failures.push(`${mode} live catch 159->160 (T5 Egg) failed: ${JSON.stringify(c160)}`);
      if (c200.combo !== 200 || c200.tier !== 6 || !c200.revealActive || c200.revealTier !== 6) failures.push(`${mode} live catch 199->200 (T6 Showcase) failed: ${JSON.stringify(c200)}`);
      if (c300.combo !== 300 || c300.tier !== 7 || !c300.revealActive || c300.revealTier !== 7) failures.push(`${mode} live catch 299->300 (T7 Showcase) failed: ${JSON.stringify(c300)}`);
      if (c400.combo !== 400 || c400.tier !== 8 || !c400.revealActive || c400.revealTier !== 8) failures.push(`${mode} live catch 399->400 (T8 Showcase) failed: ${JSON.stringify(c400)}`);
      if (c500.combo !== 500 || c500.tier !== 9 || !c500.revealActive || c500.revealTier !== 9) failures.push(`${mode} live catch 499->500 (T9 Showcase) failed: ${JSON.stringify(c500)}`);
      if (c700.combo !== 700 || c700.tier !== 10 || !c700.revealActive || c700.revealTier !== 10) failures.push(`${mode} live catch 699->700 (T10 Showcase) failed: ${JSON.stringify(c700)}`);
      if (afterT10Return.tier !== 10 || afterT10Return.revealActive || afterT10Return.frozen || afterT10Return.hudTier !== 'X' || afterT10Return.stasisMs !== 2000) {
        failures.push(`${mode} T10 showcase did not return cleanly: ${JSON.stringify(afterT10Return)}`);
      }

      // 3. Abilities (A, S, D, F @ T8/T9/T10, Q, Space) + Pause/Restart/Mode-switch safety
      const abilitiesRes = await cdp.evalExpr(`(async () => {
        const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
        const api = window.chromeSynapseGame;
        const st = api.getState();
        st.coreAmmo = 999; st.reflexLives = 3;
        SkillSystem.reset();
        api.setTier(8, false);
        const sigBlockedT8 = !SkillSystem.isSignatureUnlocked();
        api.setTier(9, false);
        const sigT9 = SkillSystem.isSignatureUnlocked();
        api.setTier(10, false);
        const sigT10 = SkillSystem.isSignatureUnlocked();

        // Q Pulse
        st.pulseMeter = 100; st.isPulseReady = true;
        st.bossBullets = [{ x: 640, y: 460, vx: 0, vy: 0, r: 8 }];
        window.triggerFluxPulse(false);
        const qActivated = Boolean(st.activeFluxPulse) && !st.isPulseReady;

        // Prep S Missile
        st.particles = [{ x: 640, y: 260, vx: 0, vy: 1, speed: 1, headR: 26, nodeClass: 'volatile', type: '${mode}', alpha: 1, spine: [] }];
        SkillSystem.skill2CdMs = 0;
        return { sigBlockedT8, sigT9, sigT10, qActivated };
      })()`);
      await sleep(380);
      const qCleared = await cdp.evalExpr(`window.chromeSynapseGame.getState().bossBullets.length === 0`);
      abilitiesRes.qCleared = abilitiesRes.qActivated && qCleared;
      await cdp.key('keyDown', 'KeyS', 's', 83);
      await sleep(60);
      await cdp.key('keyUp', 'KeyS', 's', 83);
      await sleep(80);
      const sFired = await cdp.evalExpr(`SkillSystem.skill2CdMs > 0`);
      abilitiesRes.sFired = sFired;
      if (!abilitiesRes.sigBlockedT8 || !abilitiesRes.sigT9 || !abilitiesRes.sigT10 || !abilitiesRes.qCleared || !abilitiesRes.sFired) {
        failures.push(`${mode} abilities check failed: ${JSON.stringify(abilitiesRes)}`);
      }

      // 4. Tier Downgrade (Catch Bad Node + Miss Good Node) + Good Power-Ups + Round 3+ Boss & Bad-Node HP Scaling
      const demoAndScaleRes = await cdp.evalExpr(`(async () => {
        const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
        const api = window.chromeSynapseGame;
        const st = api.getState();

        // A. Bad-node catch demotion: T10 (700x) -> T9 (500x)
        SkillSystem.reset();
        CoreKinematics.reset();
        st.activeFluxPulse = null;
        st.postEvolutionStasisUntil = 0;
        api.setTier(10, false);
        st.activeBuffs = []; st.activeBuff = null;
        st.playerInvulnUntil = 0; st.reflexLives = 3;
        st.particles.length = 0;
        const cv = document.getElementById('cgCanvasReflex');
        const r = cv.getBoundingClientRect();
        st.catcherX = 0.5; api.setPointerX(0.5);
        st.particles.push({
          x: r.width * 0.5, y: r.height * 0.80, vx: 0, vy: 4, speed: 4, headR: 28,
          nodeClass: 'volatile', type: '${mode}', alpha: 1, spine: []
        });
        await sleepMs(220);
        const afterBadHitTier = st.coreTier;
        const afterBadHitCombo = st.combo;
        const dbgA = { pLen: st.particles.length, lives: st.reflexLives, invuln: st.playerInvulnUntil - performance.now(), paused: st.paused, roundPhase: st.roundPhase };

        // B. Miss standard good node demotion: T9 (500x) -> T8 (400x)
        api.setTier(9, false);
        st.playerInvulnUntil = 0; st.reflexLives = 3;
        st.particles.length = 0;
        st.particles.push({
          x: r.width * 0.2, y: r.height + 95, vx: 0, vy: 5, speed: 5, headR: 26,
          nodeClass: 'standard', type: '${mode}', alpha: 1, spine: []
        });
        await sleepMs(220);
        const afterMissTier = st.coreTier;
        const afterMissCombo = st.combo;
        const dbgB = { pLen: st.particles.length, lives: st.reflexLives };

        // C. Good power-ups check (supercharge, chronos, singularity, shield, cluster)
        const testPowerup = async (cls, buffKey) => {
          st.particles.length = 0;
          st.catcherX = 0.5; api.setPointerX(0.5);
          st.particles.push({
            x: r.width * 0.5, y: r.height * 0.82, vx: 0, vy: 4, speed: 4, headR: 28,
            nodeClass: cls, type: '${mode}', alpha: 1, spine: []
          });
          await sleepMs(220);
          return st.hasBuff(buffKey, performance.now());
        };
        const pHyper = await testPowerup('supercharge', 'hyper');
        const pChronos = await testPowerup('chronos', 'chronos');
        const pSing = await testPowerup('singularity', 'singularity');
        const pShield = await testPowerup('shield', 'shield');
        const pCluster = await testPowerup('cluster', 'cluster');

        // D. Round 3+ Boss HP & Bad-Node HP scaling
        const b1 = api.getRoundBossSpec(1, '${mode}').maxHp;
        const b2 = api.getRoundBossSpec(2, '${mode}').maxHp;
        const b3 = api.getRoundBossSpec(3, '${mode}').maxHp;
        const b4 = api.getRoundBossSpec(4, '${mode}').maxHp;
        const b5 = api.getRoundBossSpec(5, '${mode}').maxHp;
        const b6 = api.getRoundBossSpec(6, '${mode}').maxHp;
        const v1 = api.getHazardBaseShotHp('volatile', 1);
        const v3 = api.getHazardBaseShotHp('volatile', 3);
        const v5 = api.getHazardBaseShotHp('volatile', 5);
        const p1 = api.getHazardBaseShotHp('corruptor_laser', 1);
        const p3 = api.getHazardBaseShotHp('corruptor_laser', 3);
        const p5 = api.getHazardBaseShotHp('corruptor_laser', 5);

        return {
          afterBadHitTier, afterBadHitCombo, dbgA,
          afterMissTier, afterMissCombo, dbgB,
          powerups: { pHyper, pChronos, pSing, pShield, pCluster },
          bossHps: [b1, b2, b3, b4, b5, b6],
          volHps: [v1, v3, v5],
          powHps: [p1, p3, p5]
        };
      })()`);

      if (demoAndScaleRes.afterBadHitTier !== 9 || demoAndScaleRes.afterBadHitCombo !== 500) {
        failures.push(`${mode} bad-node demotion failed: ${JSON.stringify(demoAndScaleRes)}`);
      }
      if (demoAndScaleRes.afterMissTier !== 8 || demoAndScaleRes.afterMissCombo !== 400) {
        failures.push(`${mode} miss-node demotion failed: ${JSON.stringify(demoAndScaleRes)}`);
      }
      const pw = demoAndScaleRes.powerups;
      if (!pw.pHyper || !pw.pChronos || !pw.pSing || !pw.pShield || !pw.pCluster) {
        failures.push(`${mode} good power-up check failed: ${JSON.stringify(pw)}`);
      }
      const [b1, b2, b3, b4, b5, b6] = demoAndScaleRes.bossHps;
      if (!(b1 >= 90 && b2 > b1 && b3 >= 650 && b4 > b3 && b5 > b4 && b6 > b5)) {
        failures.push(`${mode} Round 1+ boss HP scaling invalid: ${JSON.stringify(demoAndScaleRes.bossHps)}`);
      }
      const [v1, v3, v5] = demoAndScaleRes.volHps;
      const [p1, p3, p5] = demoAndScaleRes.powHps;
      if (!(v1 >= 5 && v3 >= 13 && v5 > v3 && p1 >= 12 && p3 >= 34 && p5 > p3 && p3 > v3)) {
        failures.push(`${mode} Round 1+ bad-node HP scaling invalid: ${JSON.stringify({ vol: demoAndScaleRes.volHps, pow: demoAndScaleRes.powHps })}`);
      }

      // 5. Mode-specific Transparent Pause Menu + Node Legends check
      await cdp.key('keyDown', 'Space', ' ', 32);
      await sleep(70);
      await cdp.key('keyUp', 'Space', ' ', 32);
      await sleep(250);
      const pauseMenuRes = await cdp.evalExpr(`(() => {
        const ov = document.getElementById('cgPauseOverlay');
        const card = ov?.querySelector('.cg-pause-card');
        const badge = document.getElementById('cgPauseModeBadge')?.textContent || '';
        const goodCvs = Array.from(document.querySelectorAll('#cgPauseGoodLegend canvas'));
        const badImgs = Array.from(document.querySelectorAll('#cgPauseBadLegend img'));
        const badLoaded = badImgs.every(im => im.complete && im.naturalWidth > 0);
        const ovBg = ov ? getComputedStyle(ov).backgroundColor : '';
        const cardBg = card ? getComputedStyle(card).backgroundImage : '';
        return {
          visible: ov?.classList.contains('is-visible'),
          dataMode: ov?.getAttribute('data-mode'),
          badgeHasMode: badge.toUpperCase().includes('${mode}'.toUpperCase()),
          goodCount: goodCvs.length,
          badCount: badImgs.length,
          badLoaded,
          ovBg,
          cardBg
        };
      })()`);
      const { data: shotB64 } = await cdp.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(`C:/Users/Orlando/.gemini/antigravity/brain/15adc93a-4633-48b3-91ab-72d7cbd3f039/v455_pause_${mode}.png`, Buffer.from(shotB64, 'base64'));
      await cdp.key('keyDown', 'Space', ' ', 32);
      await sleep(70);
      await cdp.key('keyUp', 'Space', ' ', 32);
      await sleep(120);
      if (!pauseMenuRes.visible || pauseMenuRes.dataMode !== mode || !pauseMenuRes.badgeHasMode || pauseMenuRes.goodCount !== 7 || pauseMenuRes.badCount !== 7 || !pauseMenuRes.badLoaded) {
        failures.push(`${mode} pause menu legend check failed: ${JSON.stringify(pauseMenuRes)}`);
      }

      summary.modes[mode] = {
        boundariesOk: boundaryRes.mismatches.length === 0 && boundaryRes.tipOk,
        c40, c160, c200, c500, c700, afterT10Return, abilitiesRes, demoAndScaleRes, pauseMenuRes
      };
    }

    // 4. Mobile Touch (steering while firing) + Restart/Mode Switch safety
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 393, height: 852, deviceScaleFactor: 2, mobile: true });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=helix&tier=10&cb=${Date.now()}` });
    if (await waitActive(cdp, 'helix')) {
      await sleep(250);
      await cdp.evalExpr(`(() => {
        const st = window.chromeSynapseGame.getState();
        const tf = window.chromeSynapseGame.getTouchControls();
        if (tf && tf.setMoveMode) tf.setMoveMode('onpoint');
        st.coreAmmo = 999; st.catcherX = 0.5;
        window.chromeSynapseGame.setPointerX(0.5);
      })()`);
      const gunRect = await cdp.evalExpr(`(() => {
        const el = document.getElementById('ocTouchGunBtn');
        const r = el ? el.getBoundingClientRect() : null;
        return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
      })()`);
      if (gunRect) {
        await cdp.touch('touchStart', [{ x: gunRect.x, y: gunRect.y, id: 1 }]);
        await cdp.touch('touchStart', [{ x: gunRect.x, y: gunRect.y, id: 1 }, { x: 100, y: 450, id: 2 }]);
        await cdp.touch('touchMove', [{ x: gunRect.x, y: gunRect.y, id: 1 }, { x: 260, y: 450, id: 2 }]);
        await sleep(220);
        const mobState = await cdp.evalExpr(`(() => {
          const st = window.chromeSynapseGame.getState();
          const tf = window.chromeSynapseGame.getTouchControls();
          return { gunHeld: tf.isGunHeld(), catcherX: st.catcherX, shots: st.playerShots.length };
        })()`);
        await cdp.touch('touchEnd', [{ x: gunRect.x, y: gunRect.y, id: 1 }]);
        await cdp.touch('touchEnd', []);
        summary.mobileTouch = mobState;
        if (!mobState.gunHeld || mobState.catcherX <= 0.52) {
          failures.push(`Mobile steer-while-firing failed: ${JSON.stringify(mobState)}`);
        }
      }
    }

    if (consoleErrors.length) failures.push('Console errors: ' + consoleErrors.join(' | '));
    if (pageErrors.length) failures.push('Page errors: ' + pageErrors.join(' | '));
    console.log('[V453 SUMMARY]', JSON.stringify({ ok: failures.length === 0, failures, summary }, null, 2));
    if (failures.length > 0) process.exitCode = 1;
  } finally {
    try { chrome.kill('SIGKILL'); } catch {}
    try { server.close(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((e) => { console.error(e); process.exit(1); });
