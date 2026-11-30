import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';

const ROOT_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const SCRATCH_DIR = path.join(ROOT_DIR, 'scratch');
const FRAMES_DIR = path.join(SCRATCH_DIR, 'v435_frames');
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
    if (res.exceptionDetails) {
      const desc = (res.exceptionDetails.exception && res.exceptionDetails.exception.description) || res.exceptionDetails.text || JSON.stringify(res.exceptionDetails);
      throw new Error('Eval error: ' + desc);
    }
    return res.result ? res.result.value : undefined;
  }
  async key(type, code, key, keyCode) { await this.send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode }); }
  async shot(outPath, clip = null) {
    const params = clip ? { format: 'png', clip } : { format: 'png' };
    const { data } = await this.send('Page.captureScreenshot', params);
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
  await sleep(280);
}

async function run() {
  fs.rmSync(FRAMES_DIR, { recursive: true, force: true });
  fs.mkdirSync(FRAMES_DIR, { recursive: true });
  const { server, port } = await startStaticServer();
  const cdpPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v435-'));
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
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });

  const exceptions = [];
  const failures = [];
  cdp.on('Runtime.exceptionThrown', (p) => exceptions.push(p.exceptionDetails?.text || 'exception'));

  const report = { version: null, stressMatrix: {}, framingAudit: {}, variableFps: {}, closeUpClips: {} };

  try {
    // ═══════════════════════════════════════════════════════════════════════
    // 1. INPUT & INTERRUPTION STRESS MATRIX (Helix, Meteor, Dynamo)
    // ═══════════════════════════════════════════════════════════════════════
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    for (const mode of ['helix', 'meteor', 'dynamo']) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${mode}&tier=9` });
      await waitLoaded(cdp, mode);
      if (!report.version) report.version = await cdp.evalExpr(`CoreGeometryDB.data ? CoreGeometryDB.data.version : null`);

      await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); s.roundBanner = null; s.coreAmmo = 999; s.particles.length = 0; window.chromeSynapseGame.setTier(9, false); })()`);

      // A. Short tap (35ms)
      await cdp.key('keyDown', 'KeyA', 'a', 65); await sleep(35); await cdp.key('keyUp', 'KeyA', 'a', 65); await sleep(420);
      const shortTap = await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); const k = window.chromeSynapseGame.getKinematics(); return { g: s.gunDeployT, w: Number((k.weaponVisualT||0).toFixed(3)) }; })()`);
      if (shortTap.g !== 0 || shortTap.w !== 0) failures.push(`${mode} shortTap stuck: ${JSON.stringify(shortTap)}`);

      // B. Sustained hold (450ms)
      await cdp.key('keyDown', 'KeyA', 'a', 65); await sleep(450);
      const sustainedHold = await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); const k = window.chromeSynapseGame.getKinematics(); return { g: s.gunDeployT, w: Number((k.weaponVisualT||0).toFixed(3)), shots: s.playerShots.length }; })()`);
      await cdp.key('keyUp', 'KeyA', 'a', 65); await sleep(450);
      const sustainedRel = await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); const k = window.chromeSynapseGame.getKinematics(); return { g: s.gunDeployT, w: Number((k.weaponVisualT||0).toFixed(3)) }; })()`);
      if (sustainedHold.g !== 1 || sustainedHold.w !== 1 || sustainedRel.g !== 0 || sustainedRel.w !== 0) failures.push(`${mode} sustained invalid: ${JSON.stringify({ sustainedHold, sustainedRel })}`);

      // C. Rapid repeated inputs (6x KeyA taps, 4x KeyS, 4x KeyD)
      for (let i = 0; i < 6; i++) { await cdp.key('keyDown', 'KeyA', 'a', 65); await sleep(30); await cdp.key('keyUp', 'KeyA', 'a', 65); await sleep(30); }
      await sleep(280);
      await cdp.evalExpr(`SkillSystem.skill2CdMs = 0; SkillSystem.ultCdMs = 0;`);
      for (let i = 0; i < 4; i++) { await cdp.key('keyDown', 'KeyS', 's', 83); await sleep(10); await cdp.key('keyUp', 'KeyS', 's', 83); await sleep(10); }
      for (let i = 0; i < 4; i++) { await cdp.key('keyDown', 'KeyD', 'd', 68); await sleep(10); await cdp.key('keyUp', 'KeyD', 'd', 68); await sleep(10); }
      // Immediately pause via tab visibilitychange while still inside chargeMs (<340ms)!
      const pausedPhase = await cdp.evalExpr(`(() => {
        Object.defineProperty(document, '__auditHidden', { configurable: true, writable: true, value: true });
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => document.__auditHidden });
        document.dispatchEvent(new Event('visibilitychange'));
        const nv = SkillSystem.activeNova;
        return { hidden: document.hidden, id: nv ? nv.activationId : -1, phase: nv ? nv.ultPhase : null, e0: nv ? Math.round(nv.gameElapsedMs || 0) : -1, t0: nv ? (nv.ticksApplied || 0) : -1 };
      })()`);
      await sleep(220);
      const whilePaused = await cdp.evalExpr(`(() => {
        const nv = SkillSystem.activeNova;
        document.__auditHidden = false;
        document.dispatchEvent(new Event('visibilitychange'));
        return { e1: nv ? Math.round(nv.gameElapsedMs || 0) : -1, t1: nv ? (nv.ticksApplied || 0) : -1 };
      })()`);
      await sleep(2350);
      const afterPauseUlt = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState()`);
      const expUltTicks = mode === 'meteor' ? 1 : 8;
      if (!pausedPhase.hidden || pausedPhase.id < 1 || pausedPhase.phase !== 'charge' || whilePaused.e1 !== pausedPhase.e0 || whilePaused.t1 !== pausedPhase.t0 || !afterPauseUlt.lastNovaSummary || afterPauseUlt.lastNovaSummary.activationId !== pausedPhase.id || afterPauseUlt.lastNovaSummary.ticksApplied !== expUltTicks) {
        failures.push(`${mode} rapid/pause charge failed: ${JSON.stringify({ pausedPhase, whilePaused, afterPauseUlt })}`);
      }

      // D. Combo loss during Ult charge -> cancels interrupted higher-tier charge!
      await cdp.evalExpr(`SkillSystem.ultCdMs = 0; window.chromeSynapseGame.setTier(9, false);`);
      await cdp.key('keyDown', 'KeyD', 'd', 68); await sleep(15); await cdp.key('keyUp', 'KeyD', 'd', 68);
      await sleep(120);
      await cdp.evalExpr(`window.chromeSynapseGame.setCombo(0, false);`);
      await sleep(100);
      const afterComboDrop = await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); const k = window.chromeSynapseGame.getKinematics(); return { tier: s.coreTier, nova: SkillSystem.activeNova, gunDeployT: s.gunDeployT, visT: Number((k.weaponVisualT||0).toFixed(3)) }; })()`);
      if (afterComboDrop.tier !== 1 || afterComboDrop.nova !== null) failures.push(`${mode} combo drop during charge did not cancel: ${JSON.stringify(afterComboDrop)}`);

      // E. Evolving mid-attack (T5->T6 and T8->T9 while firing)
      await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); s.particles.length = 0; s.playerInvulnUntil = performance.now() + 120000; s.coreAmmo = 999; window.chromeSynapseGame.setTier(5, false); })()`);
      await cdp.key('keyDown', 'KeyA', 'a', 65);
      await sleep(90);
      await cdp.evalExpr(`(() => { window.chromeSynapseGame.getState().particles.length = 0; window.chromeSynapseGame.setCombo(200, true); })()`); // T5->T6 mid-fire
      await sleep(1550);
      await cdp.evalExpr(`(() => { window.chromeSynapseGame.getState().particles.length = 0; window.chromeSynapseGame.setCombo(500, true); })()`); // T8->T9 mid-fire
      await sleep(2400);
      await cdp.key('keyUp', 'KeyA', 'a', 65);
      await sleep(450);
      const afterMidEvo = await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); const k = window.chromeSynapseGame.getKinematics(); return { tier: s.coreTier, gunDeployT: s.gunDeployT, visT: Number((k.weaponVisualT||0).toFixed(3)) }; })()`);
      if (afterMidEvo.tier !== 9 || afterMidEvo.gunDeployT !== 0 || afterMidEvo.visT !== 0) failures.push(`${mode} mid-attack evo recovery failed: ${JSON.stringify(afterMidEvo)}`);

      // F. Game Over + Try Again + Mode Switch Leak Check
      await cdp.evalExpr(`SkillSystem.ultCdMs = 0; window.chromeSynapseGame.setTier(9, false);`);
      await cdp.key('keyDown', 'KeyD', 'd', 68); await sleep(15); await cdp.key('keyUp', 'KeyD', 'd', 68);
      await sleep(120);
      await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); s.reflexLives = 1; s.playerInvulnUntil = 0; RoundBossEngine._onPlayerHitByBoss(640, 500, performance.now()); })()`);
      await sleep(150);
      const goState = await cdp.evalExpr(`(() => ({ active: window.chromeSynapseGame.getState().active, nova: SkillSystem.activeNova }))()`);
      await cdp.evalExpr(`document.getElementById('cgBtnStartAction')?.click()`);
      await sleep(220);
      const afterTryAgain = await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); const k = window.chromeSynapseGame.getKinematics(); return { active: s.active, tier: s.coreTier, nova: SkillSystem.activeNova, sum: SkillSystem.lastNovaSummary, cd: SkillSystem.ultCdMs, s2cd: SkillSystem.skill2CdMs, ghosts: k.t9Feel.ghosts.length, embers: k.t9Feel.embers.length, shots: s.playerShots.length }; })()`);
      if (goState.active || goState.nova !== null || !afterTryAgain.active || afterTryAgain.tier !== 1 || afterTryAgain.nova !== null || afterTryAgain.sum !== null || afterTryAgain.cd !== 0 || afterTryAgain.shots !== 0) {
        failures.push(`${mode} Game Over / Try Again leak: ${JSON.stringify({ goState, afterTryAgain })}`);
      }

      const nextMode = mode === 'helix' ? 'meteor' : (mode === 'meteor' ? 'dynamo' : 'helix');
      await cdp.evalExpr(`window.chromeSynapseGame.setTier(9, false); SkillSystem.ultCdMs = 0;`);
      await cdp.key('keyDown', 'KeyA', 'a', 65); await sleep(60);
      await cdp.evalExpr(`window.chromeSynapseGame.open('${nextMode}')`);
      await sleep(220);
      const afterSwitch = await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); const k = window.chromeSynapseGame.getKinematics(); return { catcherType: s.catcherType, tier: s.coreTier, gunDeployT: s.gunDeployT, visT: Number((k.weaponVisualT||0).toFixed(3)), nova: SkillSystem.activeNova, shots: s.playerShots.length, flames: (RoundBossEngine._t7DragonFlames||[]).length }; })()`);
      if (afterSwitch.catcherType !== nextMode || afterSwitch.tier !== 1 || afterSwitch.gunDeployT !== 0 || afterSwitch.visT !== 0 || afterSwitch.nova !== null || afterSwitch.shots !== 0 || afterSwitch.flames !== 0) {
        failures.push(`${mode} -> ${nextMode} switch leak: ${JSON.stringify(afterSwitch)}`);
      }
      report.stressMatrix[mode] = { shortTap, sustainedHold, sustainedRel, pausedPhase, whilePaused, afterPauseUltTicks: afterPauseUlt.lastNovaSummary?.ticksApplied, afterComboDrop, afterMidEvo, afterTryAgain, afterSwitch };
    }

    // ═══════════════════════════════════════════════════════════════════════
    // 2. DESKTOP + MOBILE PORTRAIT + MOBILE LANDSCAPE FRAMING & HUD CHECK
    // ═══════════════════════════════════════════════════════════════════════
    const viewports = [
      { key: 'desktop_1280x720', w: 1280, h: 720, mob: false },
      { key: 'mobile_393x852', w: 393, h: 852, mob: true },
      { key: 'mobile_844x390', w: 844, h: 390, mob: true }
    ];
    for (const vp of viewports) {
      report.framingAudit[vp.key] = {};
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: vp.w, height: vp.h, deviceScaleFactor: 1, mobile: vp.mob });
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: vp.mob });
      for (const m of ['helix', 'meteor', 'dynamo']) {
        await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${m}&tier=9` });
        await waitLoaded(cdp, m);
        await cdp.evalExpr(`(() => { const s = window.chromeSynapseGame.getState(); s.roundBanner = null; s.particles.length = 0; window.chromeSynapseGame.setTier(9, false); })()`);
        await sleep(220);
        const fInfo = await cdp.evalExpr(`(() => {
          const r = document.getElementById('cgCanvasReflex').getBoundingClientRect();
          const u9 = CoreGeometryDB.computeCoreMetrics(r.width, r.height, 9, ${vp.mob}, null).u;
          const lay9 = CoreGeometryDB.getTier9DrawLayout('${m}', u9, r.width);
          const m8 = CoreGeometryDB.computeCoreMetrics(r.width, r.height, 8, ${vp.mob}, null);
          const m9 = CoreGeometryDB.computeCoreMetrics(r.width, r.height, 9, ${vp.mob}, null);
          const overlap = (a, b) => !(a.right <= b.left || a.left >= b.right || a.bottom <= b.top || a.top >= b.bottom);
          const hudEls = ['cgTierPill', 'ocTouchJoystick', 'ocTouchFireCluster'].map((id) => {
            const el = document.getElementById(id);
            if (!el) return null;
            const rc = el.getBoundingClientRect();
            return rc.width > 0 ? { id, left: Math.round(rc.left), top: Math.round(rc.top), right: Math.round(rc.right), bottom: Math.round(rc.bottom) } : null;
          }).filter(Boolean);
          const pairsOverlap = [];
          for (let i = 0; i < hudEls.length; i++) for (let j = i + 1; j < hudEls.length; j++) if (overlap(hudEls[i], hudEls[j])) pairsOverlap.push([hudEls[i].id, hudEls[j].id]);
          return {
            canvasW: Math.round(r.width), canvasH: Math.round(r.height),
            t9DrawW: Number(lay9.drawW.toFixed(1)), fitsWidth: lay9.drawW <= r.width + 1,
            hitboxT8: Number((m8.catcherRadius || m8.u * 40).toFixed(2)),
            hitboxT9: Number((m9.catcherRadius || m9.u * 40).toFixed(2)),
            hudOverlaps: pairsOverlap
          };
        })()`);
        if (!fInfo.fitsWidth || fInfo.hudOverlaps.length > 0 || fInfo.hitboxT8 !== fInfo.hitboxT9) {
          failures.push(`${vp.key} ${m} framing issue: ${JSON.stringify(fInfo)}`);
        }
        report.framingAudit[vp.key][m] = fInfo;
        await cdp.shot(path.join(FRAMES_DIR, `frame_${vp.key}_${m}.png`));
      }
    }

    // ═══════════════════════════════════════════════════════════════════════
    // 3. VARIABLE FRAME-RATE AUDIT (30fps, 60fps, 120fps)
    // ═══════════════════════════════════════════════════════════════════════
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 720, deviceScaleFactor: 2, mobile: false });
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    for (const m of ['helix', 'meteor', 'dynamo']) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${m}&tier=9` });
      await waitLoaded(cdp, m);
      const fpsRes = await cdp.evalExpr(`(() => {
        const s = window.chromeSynapseGame.getState();
        const k = window.chromeSynapseGame.getKinematics();
        const out = {};
        for (const [label, stepDt] of [['30fps', 33.333], ['60fps', 16.667], ['120fps', 8.333]]) {
          SkillSystem.reset();
          k.reset();
          s.roundBanner = null;
          window.chromeSynapseGame.setTier(9, false);
          if (!s.boss || s.boss.phase !== 'fighting') RoundBossEngine.spawnBoss(1, performance.now(), 1200, 720, true);
          s.boss.movePhase = 0; s.boss.x = 582; s.boss.vx = 0; s.boss.y = 140; s.boss.maxHp = 2000; s.boss.hp = 2000; s.boss.phase = 'fighting';
          s.boss.nextAttackAt = performance.now() + 999999; s.boss.nextHazardAt = performance.now() + 999999; s.boss.armorBreakUntil = 0; s.boss.pylons = [];
          s.catcherX = 0.5;
          SkillSystem.castCalderaNova(performance.now());
          const nv = SkillSystem.activeNova;
          nv.x = 582; nv._beamX = 582;
          let tNow = nv.startAt;
          let steps = 0;
          while (SkillSystem.activeNova === nv && steps < 400) {
            steps++;
            tNow += stepDt;
            nv.gameElapsedMs += stepDt;
            if (nv.gameElapsedMs >= (nv.durationMs || 2180)) {
              SkillSystem._applyNovaStrikeIfDue(nv, tNow, stepDt);
              SkillSystem.activeNova = null;
              break;
            }
            SkillSystem._applyNovaStrikeIfDue(nv, tNow, stepDt);
          }
          // Measure return-to-idle time (weaponVisualT: 1.0 -> 0.0)
          k.weaponVisualT = 1.0;
          k._wasWeaponTargetActive = false;
          s.gunDeployT = 0;
          s.tier6Skill2CastUntil = 0;
          let retractMs = 0;
          const dtUnits = stepDt / 16.67;
          while (k.weaponVisualT > 0.001 && retractMs < 500) {
            retractMs += stepDt;
            k.update(582, 490, dtUnits, tNow + retractMs, 9, '${m}', []);
          }
          out[label] = { bossDmg: 2000 - s.boss.hp, ticks: nv.ticksApplied || (nv.bossHitApplied ? 1 : 0), calls: nv.damageApplyCalls, retractMs: Number(retractMs.toFixed(1)) };
        }
        return out;
      })()`);
      report.variableFps[m] = fpsRes;
      const expectedDmg = m === 'meteor' ? 1140 : (m === 'dynamo' ? 1320 : 1220);
      const expectedTicks = m === 'meteor' ? 1 : 8;
      for (const fpsKey of ['30fps', '60fps', '120fps']) {
        const fr = fpsRes[fpsKey];
        if (fr.bossDmg !== expectedDmg || fr.ticks !== expectedTicks || fr.retractMs < 170 || fr.retractMs > 240) {
          failures.push(`${m} ${fpsKey} frame-rate drift: ${JSON.stringify(fr)}`);
        }
      }
    }

    // ═══════════════════════════════════════════════════════════════════════
    // 4. GENUINE 24-FRAME CLOSE-UP GIF RECORDINGS FOR EACH TIER IX WEAPON
    //    (Idle loop 0..3 -> Deploy+Steer Fire 4..11 -> Retract+Return Idle 12..17 -> Ult Charge+Ign+Peak 18..23)
    // ═══════════════════════════════════════════════════════════════════════
    for (const m of ['helix', 'meteor', 'dynamo']) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${m}&tier=9` });
      await waitLoaded(cdp, m);
      await cdp.evalExpr(`(() => {
        const s = window.chromeSynapseGame.getState();
        s.roundBanner = null; s.particles.length = 0; s.playerShots.length = 0; s.coreAmmo = 999;
        window.chromeSynapseGame.setTier(9, false);
        window.chromeSynapseGame.setPointerX(0.5); window.chromeSynapseGame.setPointerY(0.75);
      })()`);
      await sleep(240);

      for (let f = 0; f < 24; f++) {
        if (f === 4) {
          await cdp.key('keyDown', 'KeyA', 'a', 65);
        } else if (f === 6) {
          await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.32)`);
        } else if (f === 9) {
          await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.66)`);
        } else if (f === 11) {
          await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.50)`);
        } else if (f === 12) {
          await cdp.key('keyUp', 'KeyA', 'a', 65);
        } else if (f === 18) {
          await cdp.evalExpr(`SkillSystem.ultCdMs = 0; window.chromeSynapseGame.getState().particles.length = 0;`);
          await cdp.key('keyDown', 'KeyD', 'd', 68);
          await sleep(14);
          await cdp.key('keyUp', 'KeyD', 'd', 68);
        }

        const fMeta = await cdp.evalExpr(`(() => {
          const s = window.chromeSynapseGame.getState();
          const k = window.chromeSynapseGame.getKinematics();
          const r = document.getElementById('cgCanvasReflex').getBoundingClientRect();
          const cx = k.lastX || 582, cy = k.lastY || 495;
          s.particles.length = 0;
          return {
            cx: Math.round(cx),
            g: s.gunDeployT,
            vis: Number((k.weaponVisualT||0).toFixed(2)),
            ult: SkillSystem.activeNova ? SkillSystem.activeNova.ultPhase : 'none',
            clip: { x: Math.max(0, Math.round(r.left + cx - 190)), y: Math.max(0, Math.round(r.top + cy - 230)), width: 380, height: 320, scale: 1 }
          };
        })()`);
        await cdp.shot(path.join(FRAMES_DIR, `t9_cu_${m}_${String(f).padStart(2, '0')}.png`), fMeta.clip);
        await sleep(f >= 18 && f < 22 ? 95 : 55);
      }
      report.closeUpClips[m] = {
        gif: `v435_${m}_t9_closeup.gif`,
        strip: `v435_${m}_t9_closeup_strip.png`,
        frames: 24
      };
    }
  } finally {
    try { chrome.kill('SIGKILL'); } catch {}
    try { server.close(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }

  // Encode 3 animated GIFs + 3 close-up keyframe strips + desktop/mobile framing sheet
  execFileSync('python', ['-c', `
import os
from PIL import Image, ImageDraw, ImageFont

fdir = r"${FRAMES_DIR}"
adir = r"${ARTIFACT_DIR}"
font = ImageFont.load_default()

for m in ('helix', 'meteor', 'dynamo'):
    frames = []
    for f in range(24):
        im = Image.open(os.path.join(fdir, f"t9_cu_{m}_{f:02d}.png")).convert("RGB").resize((540, 455), Image.Resampling.LANCZOS)
        dr = ImageDraw.Draw(im)
        phase = "IDLE" if f < 4 else ("STEER FIRE" if f < 12 else ("RETRACT -> IDLE" if f < 18 else "ULTIMATE"))
        dr.rectangle((6, 6, 230, 26), fill=(10, 14, 24))
        dr.text((10, 10), f"{m.upper()} T9 f{f:02d} [{phase}]", fill=(103, 232, 249), font=font)
        frames.append(im)
    gif_path = os.path.join(adir, f"v435_{m}_t9_closeup.gif")
    frames[0].save(gif_path, save_all=True, append_images=frames[1:], duration=110, loop=0, optimize=True)

    # 8-frame keystrip: f00 Idle, f05 FireL, f08 FireR, f11 PreRel, f13 Retract, f16 SettledIdle, f20 UltIgn, f23 UltPeak
    picks = [(0, "IDLE 0ms"), (5, "FIRE STEER L"), (8, "FIRE STEER R"), (11, "FIRE END"), (13, "RETRACT"), (16, "IDLE SETTLED"), (20, "ULT IGNITION"), (23, "ULT PEAK")]
    cw, ch = 360, 304
    sh = Image.new("RGB", (cw * 4, ch * 2 + 36), (10, 14, 24))
    drs = ImageDraw.Draw(sh)
    drs.text((12, 10), f"{m.upper()} TIER IX CLOSE-UP RECORDING (IDLE -> STEERED FIRE -> RETRACT -> ULTIMATE)", fill=(253, 224, 71), font=font)
    for idx, (fi, lbl) in enumerate(picks):
        r, c = divmod(idx, 4)
        x0, y0 = c * cw, 36 + r * ch
        cim = Image.open(os.path.join(fdir, f"t9_cu_{m}_{fi:02d}.png")).convert("RGB").resize((cw, ch), Image.Resampling.LANCZOS)
        sh.paste(cim, (x0, y0))
        drs.rectangle((x0, y0, x0+cw-1, y0+ch-1), outline=(51, 65, 85))
        drs.rectangle((x0+2, y0+2, x0+cw-2, y0+20), fill=(10, 14, 24))
        drs.text((x0+8, y0+5), f"f{fi:02d} {lbl}", fill=(103, 232, 249), font=font)
    sh.save(os.path.join(adir, f"v435_{m}_t9_closeup_strip.png"), optimize=True)

# Framing sheet (3 viewports x 3 modes)
vps = [("DESKTOP 1280x720", "desktop_1280x720", 360, 202), ("MOBILE PORT 393x852", "mobile_393x852", 180, 390), ("MOBILE LAND 844x390", "mobile_844x390", 360, 166)]
fw, fh = 360, 260
fsh = Image.new("RGB", (fw * 3, fh * 3 + 36), (10, 14, 24))
fdr = ImageDraw.Draw(fsh)
fdr.text((12, 10), "TIER IX DESKTOP & MOBILE PLAY AREA FRAMING + HUD CLEARANCE (HELIX / METEOR / DYNAMO)", fill=(103, 232, 249), font=font)
for ri, (vlbl, vkey, rw, rh) in enumerate(vps):
    for ci, m in enumerate(('helix', 'meteor', 'dynamo')):
        x0, y0 = ci * fw, 36 + ri * fh
        fdr.rectangle((x0, y0, x0+fw-1, y0+fh-1), fill=(10, 14, 24), outline=(51, 65, 85))
        im = Image.open(os.path.join(fdir, f"frame_{vkey}_{m}.png")).convert("RGB")
        scale = min((fw - 8) / im.width, (fh - 28) / im.height)
        imr = im.resize((int(im.width * scale), int(im.height * scale)), Image.Resampling.LANCZOS)
        fsh.paste(imr, (x0 + (fw - imr.width) // 2, y0 + 24 + (fh - 26 - imr.height) // 2))
        fdr.rectangle((x0+2, y0+2, x0+fw-2, y0+20), fill=(15, 23, 42))
        fdr.text((x0+8, y0+5), f"{vlbl} · {m.upper()}", fill=(253, 224, 71), font=font)
fsh.save(os.path.join(adir, "v435_desktop_mobile_framing.png"), optimize=True)
print("GIFS_AND_FRAMING_SAVED")
`], { encoding: 'utf8' });

  if (exceptions.length > 0) failures.push(`Exceptions: ${exceptions.join('; ')}`);
  report.ok = failures.length === 0;
  report.failures = failures;
  fs.writeFileSync(path.join(SCRATCH_DIR, 'v435_approval_gate_report.json'), JSON.stringify(report, null, 2));
  console.log('[V435 VARIABLE FPS]', JSON.stringify(report.variableFps));
  console.log('[V435 FRAMING]', JSON.stringify(report.framingAudit));
  console.log('[V435 SUMMARY]', JSON.stringify({ ok: report.ok, failures: report.failures, version: report.version }));
  if (!report.ok) process.exit(1);
}

run().catch((err) => { console.error('[V435 FATAL]', err); process.exit(1); });
