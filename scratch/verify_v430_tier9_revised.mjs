import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import net from 'node:net';
import { spawn } from 'node:child_process';

const ROOT_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const SCRATCH_DIR = path.join(ROOT_DIR, 'scratch');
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

async function waitReady(cdp) {
  for (let i = 0; i < 60; i++) {
    const ok = await cdp.evalExpr(`Boolean(window.chromeSynapseGame && window.chromeSynapseGame.getState().active && window.LayeredT4Assets && window.LayeredT4Assets.coreT9Body)`);
    if (ok) break;
    await sleep(100);
  }
  await cdp.evalExpr(`(async () => {
    const waitImg = (im) => im ? (im.complete ? Promise.resolve() : new Promise(r => { im.addEventListener('load', r, {once:true}); im.addEventListener('error', r, {once:true}); })) : Promise.resolve();
    const list = [];
    ['dynamo','helix','meteor'].forEach(m => {
      list.push(waitImg(LayeredT4Assets.coreT8Body[m]));
      list.push(waitImg(LayeredT4Assets.coreT9Body[m]));
      list.push(waitImg(LayeredT4Assets.coreT9Guns[m]));
    });
    await Promise.all(list);
  })()`);
  await sleep(420);
}

async function run() {
  const { server, port, httpErrors } = await startStaticServer();
  const cdpPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v430-'));
  const chrome = spawn(CHROME_PATH, [
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1280,820',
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
  const resultsSummary = { silhouetteGameplayScale: {}, playthrough: {}, benchmark: {}, antiDoubleHit: {}, edgeCases: {} };

  try {
    // 1. GAMEPLAY-SCALE SILHOUETTE CHECK (WEAPONS HIDDEN) + FULL MODE PLAYTHROUGH + ANTI-DOUBLE-HIT
    for (const mode of modes) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${mode}&tier=8` });
      await waitReady(cdp);

      // 1A. Offscreen Gameplay-Scale Silhouette Delta (Idle T8 vs Idle v430 T9 with NO weapons rendered!)
      const silCheck = await cdp.evalExpr(`(() => {
        const b8 = LayeredT4Assets.coreT8Body['${mode}'];
        const b9 = LayeredT4Assets.coreT9Body['${mode}'];
        const gw = 260, gh = 174;
        const c8 = document.createElement('canvas'); c8.width = gw; c8.height = gh;
        const c9 = document.createElement('canvas'); c9.width = gw; c9.height = gh;
        c8.getContext('2d').drawImage(b8, 0, 0, gw, gh);
        c9.getContext('2d').drawImage(b9, 0, 0, gw, gh);
        const d8 = c8.getContext('2d').getImageData(0, 0, gw, gh).data;
        const d9 = c9.getContext('2d').getImageData(0, 0, gw, gh).data;
        const zoneDelta = (y0, y1, x0 = 0, x1 = gw) => {
          let u = 0, inter = 0;
          for (let y = y0; y < y1; y++) {
            for (let x = x0; x < x1; x++) {
              const i = (y * gw + x) * 4 + 3;
              const o8 = d8[i] > 35, o9 = d9[i] > 35;
              if (o8 || o9) u++;
              if (o8 && o9) inter++;
            }
          }
          return u ? Number(((1 - inter / u) * 100).toFixed(1)) : 0;
        };
        const s = window.chromeSynapseGame.getState();
        return {
          gunDeployTIdle: s.gunDeployT || 0,
          headPct: zoneDelta(0, 54),
          torsoPct: zoneDelta(54, 108),
          lowerPct: zoneDelta(108, gh),
          wingsPct: Math.max(zoneDelta(0, gh, 0, 92), zoneDelta(0, gh, gw - 92, gw))
        };
      })()`);
      resultsSummary.silhouetteGameplayScale[mode] = silCheck;
      console.log(`[SILHOUETTE ${mode}]`, JSON.stringify(silCheck));
      if (silCheck.gunDeployTIdle !== 0 || silCheck.headPct < 30 || silCheck.lowerPct < 20 || silCheck.wingsPct < 20) {
        failures.push(`${mode} silhouette at gameplay scale too close or guns visible: ${JSON.stringify(silCheck)}`);
      }

      // 1B. Unlock Tier IX at 120x Combo + Inspect Playable Compression->Morph->Settle
      await cdp.evalExpr(`(() => {
        const api = window.chromeSynapseGame;
        const s = api.getState();
        s.roundBanner = null;
        s.particles.length = 0;
        s.coreAmmo = 800;
        api.setPointerX(0.5);
        api.setPointerY(0.70);
        api.setCombo(119, false);
      })()`);
      await sleep(160);
      await cdp.evalExpr(`window.chromeSynapseGame.addCombo(1, true);`);
      await sleep(220);
      const midTransform1 = await cdp.evalExpr(`window.chromeSynapseGame.getHatchState()`);
      await sleep(500);
      const midTransform2 = await cdp.evalExpr(`window.chromeSynapseGame.getHatchState()`);
      await sleep(1050);
      const settled = await cdp.evalExpr(`window.chromeSynapseGame.getHatchState()`);
      console.log(`[TRANSFORM ${mode}] p1=${midTransform1.hatching}(egg=${midTransform1.hasEggSnapshot}) p2=${midTransform2.hatching} settledTier=${settled.tier}`);
      if (!midTransform1.hatching || midTransform1.targetTier !== 9 || midTransform1.hasEggSnapshot || settled.hatching || settled.tier !== 9) {
        failures.push(`${mode} Tier IX unlock transform failed: p1=${JSON.stringify(midTransform1)} settled=${JSON.stringify(settled)}`);
      }

      // 1C. Left/Right Steering + Muzzle Tracking + Primary Fire + Seeker Missiles
      await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.24);`);
      await sleep(240);
      const steerL = await cdp.evalExpr(`(() => {
        const dbg = window.chromeSynapseGame.getSkillDebugState();
        const canvas = document.querySelector('canvas');
        const mzs = CoreGeometryDB.getTier9Muzzles('${mode}', 1.0, dbg.t9Render.cx, dbg.t9Render.cy, dbg.t9Render.bank);
        return { render: dbg.t9Render, mzs, cw: canvas ? canvas.width : 1280 };
      })()`);
      await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.76);`);
      await sleep(260);
      const steerR = await cdp.evalExpr(`(() => {
        const dbg = window.chromeSynapseGame.getSkillDebugState();
        const mzs = CoreGeometryDB.getTier9Muzzles('${mode}', 1.0, dbg.t9Render.cx, dbg.t9Render.cy, dbg.t9Render.bank);
        return { render: dbg.t9Render, mzs };
      })()`);
      console.log(`[STEER MUZZLES ${mode}] cxL=${steerL.render.cx} mzLx=${Math.round(steerL.mzs.center.x)} vxL=${steerL.render.steerVxNorm} | cxR=${steerR.render.cx} mzRx=${Math.round(steerR.mzs.center.x)} vxR=${steerR.render.steerVxNorm}`);
      if (steerR.render.cx - steerL.render.cx < 200 || steerR.mzs.center.x - steerL.mzs.center.x < 200) {
        failures.push(`${mode} steering / muzzle follow failed`);
      }

      // Primary fire + Seeker missile launch against live boss
      await cdp.evalExpr(`(() => {
        const w = 1280, h = 800;
        RoundBossEngine.spawnBoss(1, performance.now(), w, h, true);
        const s = window.chromeSynapseGame.getState();
        s.boss.maxHp = 800; s.boss.hp = 800;
        s.coreAmmo = 900;
        window.chromeSynapseGame.setPointerX(0.5);
      })()`);
      await sleep(160);
      await cdp.key('keyDown', 'KeyA', 'a', 65);
      await sleep(320);
      await cdp.key('keyDown', 'KeyS', 's', 83);
      await sleep(60);
      await cdp.key('keyUp', 'KeyS', 's', 83);
      await cdp.key('keyUp', 'KeyA', 'a', 65);
      await sleep(550);
      const postFireHp = await cdp.evalExpr(`window.chromeSynapseGame.getState().boss.hp`);
      if (postFireHp >= 800) {
        failures.push(`${mode} T9 primary/missile dealt no boss damage: hp=${postFireHp}`);
      }

      // 1D. Ultimate Charge -> Fire -> Recovery + Live Steering Follow + STRICT Anti-Double-Hit Guard
      const antiDouble = await cdp.evalExpr(`(async () => {
        const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
        const s = window.chromeSynapseGame.getState();
        SkillSystem.reset();
        s.playerShots.length = 0;
        s.boss.maxHp = 1000; s.boss.hp = 1000; s.boss.phase = 'fighting';
        s.boss.armorBreakUntil = 0; s.boss.pylons = [];
        s.particles.length = 0;
        for (let k = 0; k < 4; k++) {
          s.particles.push({
            type: '${mode}', nodeClass: 'corruptor_laser',
            x: 420 + k * 120, y: 260, vx: 0, speed: 0.05, headR: 26, shotHp: 3, animPhase: k, spine: []
          });
        }
        window.chromeSynapseGame.setPointerX(0.28);
        await sleepMs(180);
        SkillSystem.castCalderaNova(performance.now());

        const phaseSeen = new Set();
        let dmgCallsMax = 0;
        let chargePhaseBossHp = -1;
        let novaXLeft = null, novaXRight = null;
        for (let f = 0; f < 56; f++) {
          if (f === 12) window.chromeSynapseGame.setPointerX(0.72);
          const dbg = window.chromeSynapseGame.getSkillDebugState();
          const stNow = window.chromeSynapseGame.getState();
          if (dbg.activeNova) {
            phaseSeen.add(dbg.activeNova.ultPhase);
            dmgCallsMax = Math.max(dmgCallsMax, dbg.activeNova.damageApplyCalls);
            if (dbg.activeNova.ultPhase === 'charge') chargePhaseBossHp = stNow.boss.hp;
            if (f === 4) novaXLeft = dbg.activeNova.x;
            if (f === 28) novaXRight = dbg.activeNova.x;
          }
          await sleepMs(42);
        }
        const finalDbg = window.chromeSynapseGame.getSkillDebugState();
        const postBossHp = window.chromeSynapseGame.getState().boss.hp;
        const summary = finalDbg.lastNovaSummary || {};
        return {
          phases: Array.from(phaseSeen),
          dmgCallsMax,
          summaryCalls: summary.damageApplyCalls,
          appliedBossDamage: summary.appliedBossDamage,
          actualBossLoss: Math.round(1000 - postBossHp),
          chargePhaseBossHp,
          novaXLeft,
          novaXRight
        };
      })()`);
      resultsSummary.antiDoubleHit[mode] = antiDouble;
      console.log(`[ULT & ANTI-DOUBLE-HIT ${mode}]`, JSON.stringify(antiDouble));
      if (!antiDouble.phases.includes('charge') || !antiDouble.phases.includes('fire') || !antiDouble.phases.includes('recovery')) {
        failures.push(`${mode} missing Ult charge/fire/recovery phase: ${JSON.stringify(antiDouble.phases)}`);
      }
      if (antiDouble.dmgCallsMax !== 1 || antiDouble.summaryCalls !== 1 || antiDouble.actualBossLoss !== antiDouble.appliedBossDamage || antiDouble.chargePhaseBossHp !== 1000) {
        failures.push(`${mode} Anti-Double-Hit or Charge Gate violated: ${JSON.stringify(antiDouble)}`);
      }
      if (!antiDouble.novaXRight || !antiDouble.novaXLeft || (antiDouble.novaXRight - antiDouble.novaXLeft) < 180) {
        failures.push(`${mode} Ult beam did not follow live steering: L=${antiDouble.novaXLeft} R=${antiDouble.novaXRight}`);
      }
    }

    // 2. 27-RUN CROSS-TIER OBSERVED DAMAGE BENCHMARK (Tiers 1..9 x 3 Modes)
    for (const mode of modes) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${mode}&tier=1` });
      await waitReady(cdp);
      const benchRows = [];
      for (let t = 1; t <= 9; t++) {
        // (A) Ultimate Observed Boss Damage (MaxHP = 500, isolated cleanly)
        const ultObserved = await cdp.evalExpr(`(async () => {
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
          s.boss.x = 640; s.boss.y = 160; s.boss.vx = 0; s.boss.maxHp = 500; s.boss.hp = 500; s.boss.phase = 'fighting';
          s.boss.nextAttackAt = performance.now() + 999999; s.boss.nextHazardAt = performance.now() + 999999;
          s.boss.armorBreakUntil = 0; s.boss.pylons = [];
          await sleepMs(60);
          SkillSystem.ultCdMs = 0; SkillSystem.activeNova = null;
          SkillSystem.castCalderaNova(performance.now());
          await sleepMs(460);
          return Number((500 - s.boss.hp).toFixed(1));
        })()`);

        // (B) Primary Fire (600ms) + 1 Full Seeker Volley Observed Boss Damage (MaxHP = 2500 so nothing caps at 0)
        await cdp.evalExpr(`(() => {
          const s = window.chromeSynapseGame.getState();
          SkillSystem.reset();
          s.playerShots.length = 0;
          s.bossBullets.length = 0; s.bossBeams.length = 0; s.bossShockRings.length = 0;
          s.lives = 99; s.playerInvulnUntil = performance.now() + 60000;
          window.chromeSynapseGame.setTier(${t}, false);
          s.boss.movePhase = 0; s.boss.x = 640; s.boss.y = 160; s.boss.vx = 0; s.boss.maxHp = 2500; s.boss.hp = 2500; s.boss.phase = 'fighting';
          s.boss.nextAttackAt = performance.now() + 999999; s.boss.nextHazardAt = performance.now() + 999999;
          s.boss.armorBreakUntil = 0; s.boss.pylons = []; s.coreAmmo = 999;
          window.chromeSynapseGame.setPointerX(0.5);
          window.__pinBoss = setInterval(() => {
            if (s.boss && s.boss.phase === 'fighting') {
              s.boss.movePhase = 0; s.boss.x = 640; s.boss.y = 160; s.boss.vx = 0;
              window.chromeSynapseGame.setPointerX(s.boss.x / 1280);
            }
          }, 16);
        })()`);
        await sleep(140);
        await cdp.key('keyDown', 'KeyA', 'a', 65);
        await sleep(500);
        await cdp.key('keyDown', 'KeyS', 's', 83);
        await sleep(50);
        await cdp.key('keyUp', 'KeyS', 's', 83);
        await cdp.key('keyUp', 'KeyA', 'a', 65);
        await sleep(1050);
        const weaponObserved = await cdp.evalExpr(`(() => {
          clearInterval(window.__pinBoss);
          return Number((2500 - window.chromeSynapseGame.getState().boss.hp).toFixed(1));
        })()`);
        const totalObserved = Number((ultObserved + weaponObserved).toFixed(1));
        benchRows.push({ tier: t, ultDmg: ultObserved, weaponDmg: weaponObserved, totalDmg: totalObserved });
      }
      resultsSummary.benchmark[mode] = benchRows;
      console.log(`[27-RUN BENCHMARK ${mode.toUpperCase()}]`, JSON.stringify(benchRows));
      const t8 = benchRows[7], t9 = benchRows[8];
      for (let i = 1; i < benchRows.length; i++) {
        if (benchRows[i].ultDmg <= benchRows[i - 1].ultDmg) {
          failures.push(`${mode} Ult damage not strictly increasing T${i}->T${i + 1}: ${benchRows[i - 1].ultDmg} vs ${benchRows[i].ultDmg}`);
        }
      }
      if (t9.totalDmg <= t8.totalDmg) {
        failures.push(`${mode} T9 total damage not strictly strongest vs T8: T8=${t8.totalDmg} T9=${t9.totalDmg}`);
      }
    }

    // 3. EDGE CASES: Combo Loss Downgrade, Restart Mid-Transform, Mode Switching, Desktop + Mobile Framing
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=dynamo&tier=9` });
    await waitReady(cdp);

    const edgeRes = await cdp.evalExpr(`(async () => {
      const sleepMs = (ms) => new Promise(r => setTimeout(r, ms));
      const api = window.chromeSynapseGame;
      api.setCombo(120, false);
      const tAt120 = api.getState().coreTier;
      api.setCombo(0, false);
      const tAfterDrop = api.getState().coreTier;

      // Restart mid-transformation
      api.setTier(8, false);
      api.setTier(9, true);
      await sleepMs(220);
      const midHatchBefore = api.getHatchState();
      window.quantumGame.restart();
      await sleepMs(120);
      const afterRestartHatch = api.getHatchState();
      const afterRestartUlt = api.getSkillDebugState().activeNova;
      const afterRestartActive = api.getState().active;

      // Mode switching
      window.quantumGame.launch('helix');
      await sleepMs(250);
      const mHelix = api.getState().catcherType;
      window.quantumGame.launch('meteor');
      await sleepMs(250);
      const mMeteor = api.getState().catcherType;

      return { tAt120, tAfterDrop, midHatchBefore, afterRestartHatch, afterRestartUlt, afterRestartActive, mHelix, mMeteor };
    })()`);
    resultsSummary.edgeCases = edgeRes;
    console.log('[EDGE CASES]', JSON.stringify(edgeRes));
    if (edgeRes.tAt120 !== 9 || edgeRes.tAfterDrop !== 1 || !edgeRes.midHatchBefore.hatching || edgeRes.afterRestartHatch.hatching || edgeRes.afterRestartUlt !== null || !edgeRes.afterRestartActive || edgeRes.mHelix !== 'helix' || edgeRes.mMeteor !== 'meteor') {
      failures.push('Edge case failed: ' + JSON.stringify(edgeRes));
    }

    // Desktop & Mobile framing check
    for (const vp of [{ name: 'desktop', w: 1280, h: 800, mob: false }, { name: 'mobile', w: 390, h: 844, mob: true }]) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: vp.w, height: vp.h, deviceScaleFactor: vp.mob ? 2 : 1, mobile: vp.mob });
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=meteor&tier=9` });
      await waitReady(cdp);
      const frame = await cdp.evalExpr(`(() => {
        const s = window.chromeSynapseGame.getState();
        const dbg = window.chromeSynapseGame.getSkillDebugState();
        return {
          cw: window.innerWidth,
          ch: window.innerHeight,
          scrollOverflowX: document.documentElement.scrollWidth > window.innerWidth,
          cx: dbg.t9Render ? dbg.t9Render.cx : Math.round(s.catcherX * window.innerWidth),
          cy: dbg.t9Render ? dbg.t9Render.cy : Math.round(s.catcherY * window.innerHeight)
        };
      })()`);
      console.log(`[FRAMING ${vp.name}]`, JSON.stringify(frame));
      if (frame.scrollOverflowX || frame.cx < 40 || frame.cx > vp.w - 40 || frame.cy < 100 || frame.cy > vp.h - 20) {
        failures.push(`${vp.name} framing invalid: ${JSON.stringify(frame)}`);
      }
    }

  } finally {
    chrome.kill('SIGKILL');
    server.close();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }

  fs.writeFileSync(path.join(SCRATCH_DIR, 'v430_benchmark_results.json'), JSON.stringify(resultsSummary, null, 2));
  if (httpErrors.length) failures.push('HTTP 404s: ' + httpErrors.join('; '));
  if (consoleErrors.length) failures.push('Console errors: ' + consoleErrors.join('; '));
  if (pageErrors.length) failures.push('Page errors: ' + pageErrors.join('; '));

  if (failures.length) {
    console.error('FAILED:', failures);
    process.exit(1);
  }
  console.log('ALL v430 REVISED TIER IX VERIFICATIONS PASSED!');
}

run().catch((e) => { console.error(e); process.exit(1); });
