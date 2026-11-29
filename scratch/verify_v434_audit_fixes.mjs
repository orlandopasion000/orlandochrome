import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';

const ROOT_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const SCRATCH_DIR = path.join(ROOT_DIR, 'scratch');
const FRAMES_DIR = path.join(SCRATCH_DIR, 'v434_proof_frames');
const ARTIFACT_DIR = 'C:\\Users\\Orlando\\.gemini\\antigravity\\brain\\15adc93a-4633-48b3-91ab-72d7cbd3f039';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' };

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
  constructor(wsUrl) { this.ws = new WebSocket(wsUrl); this.nextId = 1; this.pending = new Map(); this.listeners = new Map(); }
  async connect() {
    await new Promise((res, rej) => { this.ws.addEventListener('open', res, { once: true }); this.ws.addEventListener('error', rej, { once: true }); });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        for (const cb of this.listeners.get(msg.method)) cb(msg.params);
      }
    });
  }
  on(method, cb) { if (!this.listeners.has(method)) this.listeners.set(method, []); this.listeners.get(method).push(cb); }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => { this.pending.set(id, { resolve, reject }); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  async evalExpr(expression) {
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) throw new Error('Eval error: ' + (res.exceptionDetails.text || JSON.stringify(res.exceptionDetails)));
    return res.result ? res.result.value : undefined;
  }
  async key(type, code, key, keyCode) { await this.send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode }); }
  async shotClip(outPath, clip) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png', clip });
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitLoaded(cdp, mode) {
  for (let i = 0; i < 80; i++) {
    const ready = await cdp.evalExpr(`Boolean(
      window.chromeSynapseGame && window.chromeSynapseGame.getState().active &&
      typeof LayeredT4Assets !== 'undefined' &&
      LayeredT4Assets.loaded.coreT6Body['${mode}'] && LayeredT4Assets.loaded.coreT7Body['${mode}'] &&
      LayeredT4Assets.loaded.coreT8Body['${mode}'] && LayeredT4Assets.loaded.coreT9Body['${mode}']
    )`);
    if (ready) break;
    await sleep(100);
  }
  await sleep(300);
}

async function run() {
  fs.rmSync(FRAMES_DIR, { recursive: true, force: true });
  fs.mkdirSync(FRAMES_DIR, { recursive: true });
  const { server, port } = await startStaticServer();
  const cdpPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v434-'));
  const chrome = spawn(CHROME_PATH, [
    `--remote-debugging-port=${cdpPort}`, `--user-data-dir=${userDataDir}`,
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--mute-audio', '--window-size=1200,720', 'about:blank'
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 50; i++) {
    try { const list = await fetch(`http://127.0.0.1:${cdpPort}/json/list`).then((r) => r.json()); const pg = list.find((t) => t.type === 'page'); if (pg?.webSocketDebuggerUrl) { wsUrl = pg.webSocketDebuggerUrl; break; } } catch {}
    await sleep(150);
  }
  if (!wsUrl) throw new Error('Chrome CDP failed');
  const cdp = new CDPClient(wsUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 720, deviceScaleFactor: 2, mobile: false });
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });

  const exceptions = [];
  const failures = [];
  cdp.on('Runtime.exceptionThrown', (p) => exceptions.push(p.exceptionDetails?.text || 'exception'));

  const report = { version: null, idleLoops: {}, stateTransitions: {}, steeringTests: {}, tier9Ultimates: {}, ultDamageBenchmark: {} };

  try {
    // 1. MULTI-LOOP IDLE STABILITY + POST-FIRE / EVO / PAUSE / RESTART TESTS (Helix, Meteor, Dynamo)
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=helix&tier=3` });
    await waitLoaded(cdp, 'helix');
    report.version = await cdp.evalExpr(`CoreGeometryDB.data ? CoreGeometryDB.data.version : null`);
    if (report.version !== 'arcade441_sovereign_overhaul') failures.push(`Wrong version: ${report.version}`);

    for (const [m, t] of [['helix', 3], ['meteor', 6], ['dynamo', 9]]) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${m}&tier=${t}` });
      await waitLoaded(cdp, m);
      await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); s.roundBanner = null; s.particles.length = 0; s.coreAmmo = 999; window.chromeSynapseGame.setTier(${t}, false); window.chromeSynapseGame.setPointerX(0.5); window.chromeSynapseGame.setPointerY(0.74); })()`);
      await sleep(250);
      const samples = [];
      for (let i = 0; i < 10; i++) {
        samples.push(await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); const k = window.chromeSynapseGame.getKinematics(); return { t: ${i * 300}, g: s.gunDeployT, w: Number((k.weaponVisualT || 0).toFixed(3)), b: Number((k.bodyBank || 0).toFixed(4)), sh: s.playerShots.length }; })()`));
        if (i < 9) await sleep(300);
      }
      const badIdle = samples.filter((x) => x.g !== 0 || x.w !== 0 || x.sh !== 0 || Math.abs(x.b) > 0.17);
      if (badIdle.length) failures.push(`${m} T${t} idle loop invalid: ${JSON.stringify(badIdle)}`);
      report.idleLoops[`${m}_T${t}`] = samples;
    }

    // Transitions on Dynamo: post-fire -> T5->T6 evo -> T8->T9 evo -> pause/resume -> restart
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=dynamo&tier=5` });
    await waitLoaded(cdp, 'dynamo');
    await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); s.roundBanner = null; s.coreAmmo = 999; s.particles.length = 0; window.chromeSynapseGame.setTier(5, false); })()`);
    await cdp.key('keyDown', 'KeyA', 'a', 65); await sleep(180); await cdp.key('keyUp', 'KeyA', 'a', 65); await sleep(340);
    const afterFire = await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); const k = window.chromeSynapseGame.getKinematics(); return { gunDeployT: s.gunDeployT, weaponVisualT: Number((k.weaponVisualT||0).toFixed(3)), bank: Number((k.bodyBank||0).toFixed(4)) }; })()`);
    if (afterFire.gunDeployT !== 0 || afterFire.weaponVisualT !== 0) failures.push(`afterFire not settled: ${JSON.stringify(afterFire)}`);

    await cdp.evalExpr(`window.chromeSynapseGame.setCombo(50, true)`);
    await sleep(1650); // full T5->T6 hatch + settle
    const afterEvo6 = await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); const k = window.chromeSynapseGame.getKinematics(); return { tier: s.coreTier, gunDeployT: s.gunDeployT, weaponVisualT: Number((k.weaponVisualT||0).toFixed(3)) }; })()`);
    if (afterEvo6.tier !== 6 || afterEvo6.gunDeployT !== 0) failures.push(`afterEvo6 invalid: ${JSON.stringify(afterEvo6)}`);

    await cdp.evalExpr(`window.chromeSynapseGame.setCombo(120, true)`);
    await sleep(1650);
    const afterEvo9 = await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); const k = window.chromeSynapseGame.getKinematics(); return { tier: s.coreTier, gunDeployT: s.gunDeployT, weaponVisualT: Number((k.weaponVisualT||0).toFixed(3)), bank: Number((k.bodyBank||0).toFixed(4)) }; })()`);
    if (afterEvo9.tier !== 9 || afterEvo9.gunDeployT !== 0 || Math.abs(afterEvo9.bank) > 0.17) failures.push(`afterEvo9 invalid: ${JSON.stringify(afterEvo9)}`);

    // Pause -> Resume via pause button -> Restart button / reopen
    await cdp.evalExpr(`(() => { document.getElementById('cgPauseBtn')?.click(); })()`);
    await sleep(180);
    await cdp.evalExpr(`(() => { document.getElementById('cgPauseBtn')?.click(); })()`);
    await sleep(220);
    const afterPause = await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); const k = window.chromeSynapseGame.getKinematics(); return { active: s.active, paused: s.paused, gunDeployT: s.gunDeployT, bank: Number((k.bodyBank||0).toFixed(4)) }; })()`);
    if (afterPause.gunDeployT !== 0 || Math.abs(afterPause.bank) > 0.17) failures.push(`afterPause invalid: ${JSON.stringify(afterPause)}`);

    await cdp.evalExpr(`(() => { window.chromeSynapseGame.open('dynamo'); })()`);
    await waitLoaded(cdp, 'dynamo');
    const afterRestart = await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); const k = window.chromeSynapseGame.getKinematics(); return { active: s.active, tier: s.coreTier, gunDeployT: s.gunDeployT, weaponVisualT: k.weaponVisualT, bank: k.bodyBank }; })()`);
    if (!afterRestart.active || afterRestart.tier !== 1 || afterRestart.gunDeployT !== 0) failures.push(`afterRestart invalid: ${JSON.stringify(afterRestart)}`);
    report.stateTransitions = { afterFire, afterEvo6, afterEvo9, afterPause, afterRestart };

    // 2. STEERING LEFT/RIGHT + SIMULTANEOUS PRIMARY FIRE + SETTLE VERIFICATION + SCREENSHOTS
    const steerCases = [
      { mode: 'helix', tier: 2, label: 'helix_t2' },
      { mode: 'meteor', tier: 3, label: 'meteor_t3' },
      { mode: 'dynamo', tier: 5, label: 'dynamo_t5' },
      { mode: 'helix', tier: 6, label: 'helix_t6' },
      { mode: 'helix', tier: 9, label: 'helix_t9' },
      { mode: 'meteor', tier: 9, label: 'meteor_t9' },
      { mode: 'dynamo', tier: 9, label: 'dynamo_t9' }
    ];
    for (const sc of steerCases) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${sc.mode}&tier=${sc.tier}` });
      await waitLoaded(cdp, sc.mode);
      await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); s.roundBanner = null; s.particles.length = 0; s.coreAmmo = 999; window.chromeSynapseGame.setTier(${sc.tier}, false); window.chromeSynapseGame.setPointerX(0.5); window.chromeSynapseGame.setPointerY(0.74); })()`);
      await sleep(220);

      // Steer Left + Fire (sample at peak mid-steer bank ~65ms)
      await cdp.key('keyDown', 'KeyA', 'a', 65);
      await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.18)`);
      await sleep(65);
      const leftSt = await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); const k = window.chromeSynapseGame.getKinematics(); const r = document.getElementById('cgCanvasReflex').getBoundingClientRect(); const cx = k.lastX || 600, cy = k.lastY || 490; s.particles.length = 0; return { bank: Number((k.bodyBank||0).toFixed(4)), shots: s.playerShots.length, clip: { x: Math.max(0, Math.round(r.left + cx - 220)), y: Math.max(0, Math.round(r.top + cy - 260)), width: 440, height: 380, scale: 1 } }; })()`);
      await cdp.shotClip(path.join(FRAMES_DIR, `${sc.label}_steerL.png`), leftSt.clip);

      // Steer Right + Fire (sample at peak mid-steer bank ~85ms across full swing)
      await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.84)`);
      await sleep(85);
      const rightSt = await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); const k = window.chromeSynapseGame.getKinematics(); const r = document.getElementById('cgCanvasReflex').getBoundingClientRect(); const cx = k.lastX || 600, cy = k.lastY || 490; s.particles.length = 0; return { bank: Number((k.bodyBank||0).toFixed(4)), shots: s.playerShots.length, clip: { x: Math.max(0, Math.round(r.left + cx - 220)), y: Math.max(0, Math.round(r.top + cy - 260)), width: 440, height: 380, scale: 1 } }; })()`);
      await cdp.shotClip(path.join(FRAMES_DIR, `${sc.label}_steerR.png`), rightSt.clip);

      // Stop at Center + Release Fire -> Settling
      await cdp.key('keyUp', 'KeyA', 'a', 65);
      await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.50)`);
      await sleep(500);
      const settleSt = await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); const k = window.chromeSynapseGame.getKinematics(); return { bank: Number((k.bodyBank||0).toFixed(4)), visT: Number((k.weaponVisualT||0).toFixed(3)), gunDeployT: s.gunDeployT }; })()`);

      if (!(leftSt.bank < -0.02)) failures.push(`${sc.label} left bank not negative: ${leftSt.bank}`);
      if (!(rightSt.bank > 0.02)) failures.push(`${sc.label} right bank not positive: ${rightSt.bank}`);
      if (Math.abs(settleSt.bank) > 0.015 || settleSt.gunDeployT !== 0) failures.push(`${sc.label} settle failed: ${JSON.stringify(settleSt)}`);
      report.steeringTests[sc.label] = { bankL: leftSt.bank, shotsL: leftSt.shots, bankR: rightSt.bank, shotsR: rightSt.shots, settle: settleSt };
    }

    // 3. TIER IX ULTIMATES (Steered + Dynamo Exact +385ms Orange Ignition Frame + Meteor Rupture + Helix Prism Lance)
    for (const m of ['meteor', 'helix', 'dynamo']) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${m}&tier=9` });
      await waitLoaded(cdp, m);
      await cdp.evalExpr(`(() => {
        const s = window.chromeSynapseGame.getState();
        const k = window.chromeSynapseGame.getKinematics();
        s.roundBanner = null; s.particles.length = 0; s.playerShots.length = 0;
        window.chromeSynapseGame.setTier(9, false);
        window.chromeSynapseGame.setPointerX(0.5); window.chromeSynapseGame.setPointerY(0.75);
        SkillSystem.ultCdMs = 0; SkillSystem.activeNova = null;
        const cx = k.lastX || 600;
        if (!s.boss || s.boss.phase !== 'fighting') RoundBossEngine.spawnBoss(1, performance.now(), 1200, 720, true);
        s.boss.movePhase = 0; s.boss.x = cx; s.boss.vx = 0; s.boss.y = 140; s.boss.maxHp = 2000; s.boss.hp = 2000; s.boss.phase = 'fighting';
        s.boss.nextAttackAt = performance.now() + 999999; s.boss.nextHazardAt = performance.now() + 999999; s.boss.armorBreakUntil = 0; s.boss.pylons = [];
      })()`);
      await sleep(180);
      if (m === 'helix') await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.32)`);
      if (m === 'dynamo') await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.68)`);
      await sleep(75);

      const clipUlt = await cdp.evalExpr(`(() => { const k = window.chromeSynapseGame.getKinematics(); const r = document.getElementById('cgCanvasReflex').getBoundingClientRect(); return { x: Math.max(0, Math.round(r.left + (k.lastX||600) - 230)), y: Math.max(0, Math.round(r.top + (k.lastY||490) - 420)), width: 460, height: 520, scale: 1 }; })()`);
      await cdp.key('keyDown', 'KeyD', 'd', 68); await sleep(16); await cdp.key('keyUp', 'KeyD', 'd', 68);

      if (m === 'dynamo') {
        await sleep(365); // ~385ms -> right at fireElapsed ~45ms orange ignition frame!
        const ignInfo = await cdp.evalExpr(`(() => {
          const d = window.chromeSynapseGame.getSkillDebugState();
          const cvs = document.getElementById('cgCanvasReflex');
          const r = cvs.getBoundingClientRect();
          const w = r.width, h = r.height;
          const nv = SkillSystem.activeNova;
          const u9 = CoreGeometryDB.computeCoreMetrics(w, h, 9, false, null).u;
          const k = window.chromeSynapseGame.getKinematics();
          const muz = CoreGeometryDB.getTier9Muzzles('dynamo', u9, nv.x, nv.y, (k.bodyBank||0)*0.50);
          return { debug: d, cmz: muz.center };
        })()`);
        await cdp.shotClip(path.join(FRAMES_DIR, `dynamo_t9_ult_ignition.png`), clipUlt);
        await sleep(440); // ~825ms -> sustained cyan laser peak
        const peakInfo = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState()`);
        await cdp.shotClip(path.join(FRAMES_DIR, `dynamo_t9_ult_peak.png`), clipUlt);
        await sleep(1250);
        const endInfo = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState()`);
        report.tier9Ultimates.dynamo = { ignition: ignInfo.debug, cmz: ignInfo.cmz, peak: peakInfo, summary: endInfo.lastNovaSummary };
      } else {
        await sleep(800);
        const peakInfo = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState()`);
        await cdp.shotClip(path.join(FRAMES_DIR, `${m}_t9_ult_peak.png`), clipUlt);
        await sleep(1250);
        const endInfo = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState()`);
        report.tier9Ultimates[m] = { peak: peakInfo, summary: endInfo.lastNovaSummary };
      }
    }

    // 4. TIER I-IX ULTIMATE DAMAGE BENCHMARK (Identical Target HP & Conditions per Mode)
    for (const m of ['meteor', 'helix', 'dynamo']) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${m}&tier=1` });
      await waitLoaded(cdp, m);
      report.ultDamageBenchmark[m] = [];
      for (let t = 1; t <= 9; t++) {
        await cdp.evalExpr(`(() => {
          const s = window.chromeSynapseGame.getState();
          const k = window.chromeSynapseGame.getKinematics();
          s.roundBanner = null; s.particles.length = 0; s.playerShots.length = 0;
          window.chromeSynapseGame.setPointerX(0.5); window.chromeSynapseGame.setPointerY(0.75);
          window.chromeSynapseGame.setTier(${t}, false);
          SkillSystem.reset();
          const cx = k.lastX || 600;
          if (!s.boss || s.boss.phase !== 'fighting') RoundBossEngine.spawnBoss(1, performance.now(), 1200, 720, true);
          s.boss.movePhase = 0; s.boss.x = cx; s.boss.vx = 0; s.boss.y = 140; s.boss.maxHp = 2000; s.boss.hp = 2000; s.boss.phase = 'fighting';
          s.boss.nextAttackAt = performance.now() + 999999; s.boss.nextHazardAt = performance.now() + 999999; s.boss.armorBreakUntil = 0; s.boss.pylons = [];
        })()`);
        await sleep(120);
        await cdp.key('keyDown', 'KeyD', 'd', 68); await sleep(16); await cdp.key('keyUp', 'KeyD', 'd', 68);
        for (let wStep = 0; wStep < 8; wStep++) {
          await sleep(t >= 9 ? 290 : 265);
          await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); const k = window.chromeSynapseGame.getKinematics(); if (s.boss && s.boss.phase === 'fighting') { s.boss.movePhase = 0; s.boss.x = k.lastX || 600; s.boss.vx = 0; } })()`);
        }
        const sum = await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); const l = window.chromeSynapseGame.getSkillDebugState().lastNovaSummary; return { tier: ${t}, bossDmg: l ? l.appliedBossDamage : -1, bossHpDelta: 2000 - (s.boss ? s.boss.hp : 2000), ticks: l ? l.ticksApplied : -1, calls: l ? l.damageApplyCalls : -1, variant: l ? l.ultVariant : null }; })()`);
        report.ultDamageBenchmark[m].push(sum);
      }
      const maxPrev = Math.max(...report.ultDamageBenchmark[m].slice(0, 8).map((x) => x.bossDmg));
      const t9Dmg = report.ultDamageBenchmark[m][8].bossDmg;
      if (!(t9Dmg > maxPrev)) failures.push(`${m} T9 Ult damage (${t9Dmg}) not strictly > earlier max (${maxPrev})`);
    }
  } finally {
    try { chrome.kill('SIGKILL'); } catch {}
    try { server.close(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }

  // Check warm orange ignition pixels on dynamo_t9_ult_ignition.png and build v434_audit_fixes_proof.png
  const pyOut = execFileSync('python', ['-c', `
import json, os
from PIL import Image, ImageDraw, ImageFont
import numpy as np

fdir = r"${FRAMES_DIR}"
outp = r"${ARTIFACT_DIR}\\v434_audit_fixes_proof.png"

ign = np.array(Image.open(os.path.join(fdir, "dynamo_t9_ult_ignition.png")).convert("RGB"))
# Center beam area near muzzle
roi = ign[200:750, 250:680, :]
orange_mask = (roi[:,:,0] > 200) & (roi[:,:,1] > 95) & (roi[:,:,1] < 210) & (roi[:,:,2] < 120)
orange_px = int(np.sum(orange_mask))
print("ORANGE_IGN_PX:", orange_px)

panels = [
  ("HELIX T2 STEER L", "helix_t2_steerL.png"),
  ("HELIX T2 STEER R", "helix_t2_steerR.png"),
  ("METEOR T3 STEER L", "meteor_t3_steerL.png"),
  ("DYNAMO T5 STEER R", "dynamo_t5_steerR.png"),
  ("HELIX T6 STEER L", "helix_t6_steerL.png"),
  ("HELIX T9 STEER L", "helix_t9_steerL.png"),
  ("METEOR T9 STEER R", "meteor_t9_steerR.png"),
  ("DYNAMO T9 STEER L", "dynamo_t9_steerL.png"),
  ("METEOR T9 ULT RUPTURE", "meteor_t9_ult_peak.png"),
  ("HELIX T9 STEERED PRISM", "helix_t9_ult_peak.png"),
  ("DYNAMO T9 ORANGE IGN (+385ms)", "dynamo_t9_ult_ignition.png"),
  ("DYNAMO T9 CYAN LASER (+825ms)", "dynamo_t9_ult_peak.png"),
]
cw, ch = 360, 340
cols, rows = 4, 3
sh = Image.new("RGB", (cw * cols, ch * rows + 40), (10, 14, 24))
dr = ImageDraw.Draw(sh)
font = ImageFont.load_default()
dr.text((12, 12), "ORLANDOCHROME arcade435_approval_gate — STEERING, BANK-LOCKED TURRETS & TIER IX ULTIMATE PROOF", fill=(103, 232, 249), font=font)
for idx, (lbl, fn) in enumerate(panels):
    r, c = divmod(idx, cols)
    x0, y0 = c * cw, 40 + r * ch
    im = Image.open(os.path.join(fdir, fn)).convert("RGB").resize((cw, ch), Image.Resampling.LANCZOS)
    sh.paste(im, (x0, y0))
    dr.rectangle((x0, y0, x0+cw-1, y0+ch-1), outline=(51, 65, 85))
    dr.rectangle((x0+2, y0+2, x0+cw-2, y0+20), fill=(10, 14, 24))
    dr.text((x0+8, y0+5), lbl, fill=(253, 224, 71), font=font)
sh.save(outp, optimize=True)
print("SAVED_PROOF_SHEET:", outp)
`], { encoding: 'utf8' });

  console.log(pyOut);
  const mOrange = pyOut.match(/ORANGE_IGN_PX:\s*(\d+)/);
  const orangePx = mOrange ? Number(mOrange[1]) : 0;
  report.tier9Ultimates.dynamo.orangeIgnitionPixels = orangePx;
  if (orangePx < 25) failures.push(`Dynamo T9 Ult orange ignition accent too weak/missing (${orangePx} px)`);
  if (exceptions.length > 0) failures.push(`Exceptions: ${exceptions.join('; ')}`);

  report.ok = failures.length === 0;
  report.failures = failures;
  fs.writeFileSync(path.join(SCRATCH_DIR, 'v434_audit_fixes_report.json'), JSON.stringify(report, null, 2));
  console.log('[V434 BENCHMARK]', JSON.stringify(report.ultDamageBenchmark));
  console.log('[V434 STATE TRANSITIONS]', JSON.stringify(report.stateTransitions));
  console.log('[V434 STEERING]', JSON.stringify(report.steeringTests));
  console.log('[V434 SUMMARY]', JSON.stringify({ ok: report.ok, failures: report.failures, orangePx }));
  if (!report.ok) process.exit(1);
}

run().catch((err) => { console.error('[V434 FATAL]', err); process.exit(1); });
