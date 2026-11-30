import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import net from 'node:net';
import { spawn } from 'node:child_process';

const ROOT_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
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
  on(method, fn) { this.listeners.set(method, fn); }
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
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitReady(cdp, expectActive = true) {
  for (let i = 0; i < 60; i++) {
    const ok = await cdp.evalExpr(`Boolean(window.chromeSynapseGame && window.LayeredT4Assets && window.LayeredT4Assets.coreT9Body && (${!expectActive} || window.chromeSynapseGame.getState().active))`);
    if (ok) break;
    await sleep(100);
  }
  await cdp.evalExpr(`(async () => {
    const waitImg = (im) => im ? (im.complete ? Promise.resolve() : new Promise(r => { im.addEventListener('load', r, {once:true}); im.addEventListener('error', r, {once:true}); })) : Promise.resolve();
    const list = [];
    ['dynamo','helix','meteor'].forEach(m => {
      list.push(waitImg(LayeredT4Assets.coreT8Body[m]));
      list.push(waitImg(LayeredT4Assets.coreT8Showcase[m]));
      list.push(waitImg(LayeredT4Assets.coreT9Body[m]));
      list.push(waitImg(LayeredT4Assets.coreT9Guns[m]));
      list.push(waitImg(LayeredT4Assets.coreT9Showcase[m]));
    });
    await Promise.all(list);
  })()`);
  await sleep(350);
}

async function run() {
  const { server, port, httpErrors } = await startStaticServer();
  const cdpPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v431-'));
  const chrome = spawn(CHROME_PATH, [
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1280,800',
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
  if (!wsUrl) throw new Error('Failed to connect to CDP');

  const cdp = new CDPClient(wsUrl);
  await cdp.connect();
  const consoleErrors = [];
  const pageErrors = [];
  cdp.on('Runtime.consoleAPICalled', (p) => { if (p.type === 'error') consoleErrors.push(JSON.stringify(p.args)); });
  cdp.on('Runtime.exceptionThrown', (p) => { pageErrors.push(JSON.stringify(p.exceptionDetails)); });
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  const failures = [];
  const modes = ['meteor', 'helix', 'dynamo'];
  const report = { assets: {}, framing: {}, playthrough: {}, ultBenchmark: {}, edgeCases: {} };

  try {
    // 1. ASSET & SHOWCASE & HITBOX & FRAMING AUDIT
    await waitReady(cdp, false);
    const assetAudit = await cdp.evalExpr(`(() => {
      const modes = ['meteor', 'helix', 'dynamo'];
      const out = {};
      modes.forEach(m => {
        const b9 = LayeredT4Assets.coreT9Body[m];
        const g9 = LayeredT4Assets.coreT9Guns[m];
        const s9 = LayeredT4Assets.coreT9Showcase[m];
        const b8 = LayeredT4Assets.coreT8Body[m];
        // Render showcase onto test canvas to confirm it draws clean non-blank showcase
        const sc = document.createElement('canvas'); sc.width = 266; sc.height = 176;
        const scOk = QuantumRenderer.drawCharacterShowcase(sc.getContext('2d'), m, 133, 92, 240, 150, 1000, 9);
        const m8D = CoreGeometryDB.computeCoreMetrics(1280, 800, 8, false, null);
        const m9D = CoreGeometryDB.computeCoreMetrics(1280, 800, 9, false, null);
        const m9M = CoreGeometryDB.computeCoreMetrics(390, 844, 9, true, null);
        const l9D = CoreGeometryDB.getTier9DrawLayout(m, m9D.u, 1280);
        const l9M = CoreGeometryDB.getTier9DrawLayout(m, m9M.u, 390);
        out[m] = {
          bodyW: b9 ? b9.naturalWidth : 0, bodyH: b9 ? b9.naturalHeight : 0,
          gunsW: g9 ? g9.naturalWidth : 0, gunsH: g9 ? g9.naturalHeight : 0,
          showW: s9 ? s9.naturalWidth : 0, showH: s9 ? s9.naturalHeight : 0,
          t8BodyW: b8 ? b8.naturalWidth : 0,
          showcaseRendered: scOk,
          hitboxRadiusT8: Number((m8D.catcherRadius || m8D.u * 40).toFixed(2)),
          hitboxRadiusT9: Number((m9D.catcherRadius || m9D.u * 40).toFixed(2)),
          desktopDrawW: Number(l9D.drawW.toFixed(1)),
          mobileDrawW: Number(l9M.drawW.toFixed(1)),
          mobileFitsPlayArea: l9M.drawW <= 390 * 0.92
        };
      });
      return out;
    })()`);
    report.assets = assetAudit;
    console.log('[ASSET & FRAMING AUDIT]', JSON.stringify(assetAudit));
    for (const m of modes) {
      const a = assetAudit[m];
      if (!a.bodyW || !a.gunsW || !a.showW || !a.t8BodyW || !a.showcaseRendered) {
        failures.push(`Asset/showcase check failed for ${m}: ` + JSON.stringify(a));
      }
      if (!a.mobileFitsPlayArea) {
        failures.push(`Mobile framing exceeded 92% width for ${m}: drawW=${a.mobileDrawW}`);
      }
    }

    // 2. FULL MODE PLAYTHROUGH: 120x unlock, idle body+wings visible / guns hidden, L/R steer + muzzle tracking, primary, missiles, Ult phases
    for (const mode of modes) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${mode}&tier=8` });
      await waitReady(cdp, true);

      const playRes = await cdp.evalExpr(`(async () => {
        const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
        const api = window.chromeSynapseGame;
        const s = api.getState();
        SkillSystem.reset();
        s.lives = 99; s.playerInvulnUntil = performance.now() + 60000; s.coreAmmo = 999;
        if (!s.boss || s.boss.phase !== 'fighting') RoundBossEngine.spawnBoss(1, performance.now(), 1280, 800, true);
        s.boss.x = 640; s.boss.y = 140; s.boss.vx = 0; s.boss.maxHp = 2000; s.boss.hp = 2000; s.boss.phase = 'fighting';
        s.boss.nextAttackAt = performance.now() + 999999; s.boss.nextHazardAt = performance.now() + 999999;

        // Unlock at 120x combo and stay Tier IX cleanly above 200x for Helix (or 155x for Dynamo/Meteor before 160x T10 unlock)
        const probeCombo = 155;
        api.setCombo(119, false);
        const tierBefore120 = api.getState().coreTier;
        api.setCombo(120, false);
        const tierAt120 = api.getState().coreTier;
        api.setCombo(probeCombo, false);
        const tierAtProbe = api.getState().coreTier;
        await sleepMs(120);
        const idleRender = api.getSkillDebugState().t9Render;
        const idleWeaponVis = window.chromeSynapseGame.getKinematics().weaponVisualT;

        // Tier VIII Dynamo hands & clean separation check
        let t8HandsOk = true;
        if ('${mode}' === 'dynamo') {
          const b8 = LayeredT4Assets.coreT8Body.dynamo;
          const cv8 = document.createElement('canvas'); cv8.width = 1024; cv8.height = 682;
          const ctx8 = cv8.getContext('2d');
          ctx8.drawImage(b8, 0, 0);
          const countHand = (x0) => {
            const d = ctx8.getImageData(x0, 175, 50, 50).data;
            let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 128) n++;
            return n;
          };
          const pocketD = ctx8.getImageData(430, 140, 164, 60).data;
          let blk = 0;
          for (let i = 0; i < pocketD.length; i += 4) {
            if (pocketD[i+3] > 200 && pocketD[i] < 10 && pocketD[i+1] < 10 && pocketD[i+2] < 10) blk++;
          }
          t8HandsOk = (countHand(412) >= 700 && countHand(562) >= 700 && blk < 60);
        }

        // Steer left and right, check vxNorm & center muzzle world position
        api.setPointerX(0.22);
        await sleepMs(160);
        const leftRender = api.getSkillDebugState().t9Render;
        const mzsL = CoreGeometryDB.getTier9Muzzles('${mode}', CoreGeometryDB.computeCoreMetrics(1280, 800, 9, false, null).u, leftRender.cx, leftRender.cy, leftRender.bank);

        api.setPointerX(0.78);
        await sleepMs(180);
        const rightRender = api.getSkillDebugState().t9Render;
        const mzsR = CoreGeometryDB.getTier9Muzzles('${mode}', CoreGeometryDB.computeCoreMetrics(1280, 800, 9, false, null).u, rightRender.cx, rightRender.cy, rightRender.bank);

        api.setPointerX(0.5);
        await sleepMs(180);

        return { tierBefore120, tierAt120, tierAtProbe, probeCombo, idleWeaponVis, t8HandsOk, idleRender, leftRender, rightRender, mzsL: mzsL.center, mzsR: mzsR.center };
      })()`);

      // Trigger primary fire (KeyA), verify smooth weaponVisualT deploy -> release retract
      await cdp.key('keyDown', 'KeyA', 'a', 65);
      await sleep(340);
      const fireShotsCount = await cdp.evalExpr(`window.chromeSynapseGame.getState().playerShots.filter(x => x.isTier9).length`);
      const fireWeaponVis = await cdp.evalExpr(`window.chromeSynapseGame.getKinematics().weaponVisualT`);
      await cdp.key('keyUp', 'KeyA', 'a', 65);
      await sleep(450);
      const relWeaponVis = await cdp.evalExpr(`window.chromeSynapseGame.getKinematics().weaponVisualT`);

      await cdp.key('keyDown', 'KeyS', 's', 83);
      await sleep(50);
      await cdp.key('keyUp', 'KeyS', 's', 83);
      await sleep(360);
      const activeMissiles = await cdp.evalExpr(`SkillSystem.missilePool.filter(m => m.active).length`);

      // Cast Ultimate & observe charge -> fire -> recovery -> null summary
      const ultPhases = await cdp.evalExpr(`(async () => {
        const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
        const s = window.chromeSynapseGame.getState();
        SkillSystem.ultCdMs = 0; SkillSystem.activeNova = null;
        s.boss.movePhase = 0; s.boss.x = 640; s.boss.y = 140; s.boss.maxHp = 2000; s.boss.hp = 2000;
        const castRes = SkillSystem.castCalderaNova(performance.now());
        await sleepMs(120);
        const duringCharge = window.chromeSynapseGame.getSkillDebugState().activeNova;
        await sleepMs(450);
        const duringFire = window.chromeSynapseGame.getSkillDebugState().activeNova;
        await sleepMs(1400);
        const duringRec = window.chromeSynapseGame.getSkillDebugState().activeNova;
        for (let w = 0; w < 30; w++) {
          if (!SkillSystem.activeNova) break;
          await sleepMs(60);
        }
        const summary = window.chromeSynapseGame.getSkillDebugState().lastNovaSummary;
        return { castRes, duringCharge, duringFire, duringRec, summary };
      })()`);

      report.playthrough[mode] = { playRes, fireShotsCount, activeMissiles, ultPhases };
      console.log(`[PLAYTHROUGH ${mode.toUpperCase()}]`, JSON.stringify({
        tBefore: playRes.tierBefore120, tAt120: playRes.tierAt120,
        idleGun: playRes.idleRender?.gunDeployAlpha,
        vxL: playRes.leftRender?.steerVxNorm, vxR: playRes.rightRender?.steerVxNorm,
        muzLx: Math.round(playRes.mzsL?.x || 0), muzRx: Math.round(playRes.mzsR?.x || 0),
        fireShotsCount,
        summary: ultPhases.summary
      }));

      if (playRes.tierBefore120 !== 8 || playRes.tierAt120 !== 9 || playRes.tierAtProbe !== 9) failures.push(`${mode}: expected T8->T9 at 120x and stay T9 at ${playRes.probeCombo}x (got ${playRes.tierAtProbe})`);
      if (!playRes.t8HandsOk) failures.push(`${mode}: T8 Dynamo hands/pocket check failed`);
      if (!(playRes.idleWeaponVis < 0.05 && fireWeaponVis > 0.50 && relWeaponVis < 0.08)) failures.push(`${mode}: smooth weaponVisualT spring failed: idle=${playRes.idleWeaponVis} fire=${fireWeaponVis} rel=${relWeaponVis}`);
      if (!playRes.idleRender || playRes.idleRender.gunDeployAlpha !== 0) failures.push(`${mode}: idle guns not hidden`);
      if (!(playRes.leftRender.steerVxNorm < 0 && playRes.rightRender.steerVxNorm > 0)) failures.push(`${mode}: steering vxNorm invalid`);
      if (!(playRes.mzsL.x < 640 && playRes.mzsR.x > 640)) failures.push(`${mode}: muzzles did not track L/R steering`);
      if (fireShotsCount <= 0) failures.push(`${mode}: primary Tier 9 shots not spawned`);
      if (!ultPhases.duringCharge || ultPhases.duringCharge.ultPhase !== 'charge') failures.push(`${mode}: Ult did not enter charge phase`);
      if (!ultPhases.summary || ultPhases.summary.appliedBossDamage <= 0) failures.push(`${mode}: Ult summary missing damage`);
      if (mode === 'meteor' && (!ultPhases.summary.directBossHitApplied || !ultPhases.summary.ruptureBossHitApplied || ultPhases.summary.damageApplyCalls !== 2)) {
        failures.push(`meteor: expected 2 distinct events (direct+rupture), got ${JSON.stringify(ultPhases.summary)}`);
      }
      if ((mode === 'helix' || mode === 'dynamo') && ultPhases.summary.ticksApplied !== 8) {
        failures.push(`${mode}: expected 8 fixed-interval ticks, got ${ultPhases.summary.ticksApplied}`);
      }
    }

    // 3. T1-T9 x 3 MODES ULTIMATE BENCHMARK UNDER IDENTICAL CONDITIONS (maxHp = 1000, centered boss)
    for (const mode of modes) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${mode}&tier=1` });
      await waitReady(cdp, true);

      const rows = [];
      for (let t = 1; t <= 9; t++) {
        const res = await cdp.evalExpr(`(async () => {
          const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
          const api = window.chromeSynapseGame;
          const s = api.getState();
          SkillSystem.reset();
          s.playerShots.length = 0;
          s.bossBullets.length = 0; s.bossBeams.length = 0; s.bossShockRings.length = 0;
          s.lives = 99; s.playerInvulnUntil = performance.now() + 60000;
          s.roundBanner = null; s.particles.length = 0; s.coreAmmo = 999;
          api.setPointerX(0.5); api.setPointerY(0.75);
          api.setTier(${t}, false);
          if (!s.boss || s.boss.phase !== 'fighting') RoundBossEngine.spawnBoss(1, performance.now(), 1280, 800, true);
          s.boss.movePhase = 0; s.boss.x = 640; s.boss.y = 160; s.boss.vx = 0;
          s.boss.maxHp = 1000; s.boss.hp = 1000; s.boss.phase = 'fighting';
          s.boss.nextAttackAt = performance.now() + 999999; s.boss.nextHazardAt = performance.now() + 999999;
          s.boss.armorBreakUntil = 0; s.boss.pylons = [];
          await sleepMs(80);
          SkillSystem.ultCdMs = 0; SkillSystem.activeNova = null;
          SkillSystem.castCalderaNova(performance.now());
          for (let w = 0; w < 60; w++) {
            if (s.boss && s.boss.phase === 'fighting') { s.boss.movePhase = 0; s.boss.x = 640; s.boss.vx = 0; }
            if (!SkillSystem.activeNova) break;
            await sleepMs(45);
          }
          const sum = SkillSystem.lastNovaSummary || {};
          return {
            tier: ${t},
            bossDmg: Number((1000 - s.boss.hp).toFixed(1)),
            calls: sum.damageApplyCalls || 0,
            ticks: sum.ticksApplied || 0
          };
        })()`);
        rows.push(res);
      }
      report.ultBenchmark[mode] = rows;
      console.log(`[T1-T9 ULT BENCHMARK ${mode.toUpperCase()}]`, JSON.stringify(rows));
      for (let i = 1; i < rows.length; i++) {
        if (rows[i].bossDmg <= rows[i - 1].bossDmg) {
          failures.push(`${mode} Ult dmg not strictly increasing T${i}->T${i + 1}: ${rows[i - 1].bossDmg} vs ${rows[i].bossDmg}`);
        }
      }
      const t9Row = rows[8];
      if (mode === 'meteor' && (t9Row.bossDmg !== 570 || t9Row.calls !== 2)) {
        failures.push(`meteor T9 expected 570 dmg / 2 calls, got ${JSON.stringify(t9Row)}`);
      }
      const expT9Dmg = mode === 'dynamo' ? 620 : 564;
      if ((mode === 'helix' || mode === 'dynamo') && (t9Row.bossDmg !== expT9Dmg || t9Row.ticks !== 8)) {
        failures.push(`${mode} T9 expected ${expT9Dmg} dmg / 8 ticks, got ${JSON.stringify(t9Row)}`);
      }
    }

    // 4. PAUSE / RESTART / TRY AGAIN / COMBO LOSS / T8 LOAD / MODE SWITCHES
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=dynamo&tier=9` });
    await waitReady(cdp, true);

    const stateRes = await cdp.evalExpr(`(async () => {
      const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
      const api = window.chromeSynapseGame;
      const s = api.getState();

      // Pause / visibility freeze test during active Helix beam (dt=0 while paused -> ticks must NOT advance!)
      window.quantumGame.launch('helix');
      await sleepMs(220);
      api.setTier(9, false);
      SkillSystem.ultCdMs = 0; SkillSystem.castCalderaNova(performance.now());
      await sleepMs(480);
      const beforePause = { ...api.getSkillDebugState().activeNova };
      // Simulate tab-hidden pause for 400ms via SkillSystem.tick with document.hidden mocked or game inactive -> wait using SkillSystem delta guard
      const nvRef = SkillSystem.activeNova;
      const eBefore = nvRef ? nvRef.gameElapsedMs : 0;
      const tBefore = nvRef ? nvRef.ticksApplied : 0;
      // Calling SkillSystem.tick with clamped 50ms even if wall clock jumped 2000ms cannot jump more than 50ms
      SkillSystem.tick(2000, document.getElementById('cgCanvasReflex').getContext('2d'), 640, 620, 1, 1, performance.now(), 1280, 800);
      const eAfterJump = nvRef ? nvRef.gameElapsedMs : 0;
      const maxSingleStepOk = (eAfterJump - eBefore) <= 50.1;

      // Combo loss & Tier 8 sprite preservation
      SkillSystem.reset();
      api.setCombo(90, false);
      const tier8Check = api.getState().coreTier;
      const t8BodyLoaded = Boolean(LayeredT4Assets.loaded.coreT8Body.helix && LayeredT4Assets.coreT8Body.helix.naturalWidth > 0);
      api.setCombo(0, false);
      const afterComboLoss = api.getState().coreTier;

      // Restart mid-Ult -> verify zero stale activeNova or lastNovaSummary or cooldowns
      SkillSystem.ultCdMs = 0; SkillSystem.castCalderaNova(performance.now());
      await sleepMs(120);
      window.quantumGame.restart();
      await sleepMs(160);
      const afterRestartDbg = api.getSkillDebugState();

      // Try Again via genuine Game Over -> #cgBtnStartAction
      api.setTier(9, false);
      SkillSystem.ultCdMs = 0; SkillSystem.castCalderaNova(performance.now());
      await sleepMs(100);
      s.reflexLives = 1; s.coreTier = 1; s.playerInvulnUntil = 0;
      if (state && state.activeBuff) state.activeBuff = null;
      RoundBossEngine._onPlayerHitByBoss(640, 600, performance.now());
      await sleepMs(150);
      const goNova = api.getSkillDebugState().activeNova;
      const goActive = api.getState().active;
      const tryAgainBtn = document.getElementById('cgBtnStartAction');
      if (tryAgainBtn) tryAgainBtn.click();
      await sleepMs(220);
      const afterTryAgainDbg = api.getSkillDebugState();

      // Mode switch check
      window.quantumGame.launch('meteor');
      await sleepMs(200);
      const mAfter = api.getState().catcherType;

      return {
        beforePauseTicks: beforePause.ticksApplied,
        maxSingleStepOk,
        tier8Check,
        t8BodyLoaded,
        afterComboLoss,
        afterRestartNova: afterRestartDbg.activeNova,
        afterRestartSum: afterRestartDbg.lastNovaSummary,
        goNova,
        goActive,
        afterTryAgainNova: afterTryAgainDbg.activeNova,
        afterTryAgainSum: afterTryAgainDbg.lastNovaSummary,
        afterTryAgainCd: afterTryAgainDbg.ultCdMs,
        mAfter,
        activeAfterAll: api.getState().active
      };
    })()`);
    report.edgeCases = stateRes;
    console.log('[STATE & EDGE CASES]', JSON.stringify(stateRes));
    if (!stateRes.maxSingleStepOk || stateRes.tier8Check !== 8 || !stateRes.t8BodyLoaded || stateRes.afterComboLoss !== 1 || stateRes.afterRestartNova !== null || stateRes.afterRestartSum !== null || stateRes.goNova !== null || stateRes.goActive !== false || stateRes.afterTryAgainNova !== null || stateRes.afterTryAgainSum !== null || stateRes.afterTryAgainCd !== 0 || stateRes.mAfter !== 'meteor' || !stateRes.activeAfterAll) {
      failures.push('State/reset edge case failed: ' + JSON.stringify(stateRes));
    }

    if (consoleErrors.length) failures.push('Console errors: ' + consoleErrors.join(' | '));
    if (pageErrors.length) failures.push('Page errors: ' + pageErrors.join(' | '));
    if (httpErrors.length) failures.push('HTTP 404s: ' + httpErrors.join(' | '));

    console.log('[SUMMARY]', JSON.stringify({ ok: failures.length === 0, failures }, null, 2));
    if (failures.length > 0) process.exitCode = 1;
  } finally {
    try { chrome.kill('SIGKILL'); } catch {}
    try { server.close(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((e) => { console.error(e); process.exit(1); });
