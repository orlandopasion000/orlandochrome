import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import net from 'node:net';
import { spawn } from 'node:child_process';

const ROOT_DIR = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const SCRATCH_DIR = path.join(ROOT_DIR, 'scratch');
const FRAMES_DIR = path.join(SCRATCH_DIR, 'audit27_frames');
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml'
};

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
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }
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
  on(method, cb) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(cb);
  }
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
      throw new Error('Eval error: ' + (res.exceptionDetails.text || JSON.stringify(res.exceptionDetails)));
    }
    return res.result ? res.result.value : undefined;
  }
  async key(type, code, key, keyCode) {
    await this.send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
  }
  async shotClip(outPath, clip) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png', clip });
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run() {
  const args = process.argv.slice(2);
  let targetModes = ['helix', 'meteor', 'dynamo'];
  const mIdx = args.indexOf('--mode');
  if (mIdx !== -1 && args[mIdx + 1]) targetModes = [args[mIdx + 1]];

  fs.mkdirSync(FRAMES_DIR, { recursive: true });
  const { server, port } = await startStaticServer();
  const cdpPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-audit27-'));
  const chrome = spawn(CHROME_PATH, [
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--mute-audio',
    '--window-size=1200,720',
    'about:blank'
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 50; i++) {
    try {
      const list = await fetch(`http://127.0.0.1:${cdpPort}/json/list`).then((r) => r.json());
      const pg = list.find((t) => t.type === 'page');
      if (pg?.webSocketDebuggerUrl) { wsUrl = pg.webSocketDebuggerUrl; break; }
    } catch {}
    await sleep(150);
  }
  if (!wsUrl) throw new Error('Chrome CDP failed to start');

  const cdp = new CDPClient(wsUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 720, deviceScaleFactor: 2, mobile: false });
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });

  const exceptions = [];
  cdp.on('Runtime.exceptionThrown', (p) => exceptions.push(p.exceptionDetails?.text || 'runtime_exception'));

  const outJsonPath = path.join(SCRATCH_DIR, 'audit_27_multiframe_telemetry.json');
  const results = {
    meta: {
      capturedAt: new Date().toISOString(),
      viewportCss: { width: 1200, height: 720, dpr: 2 },
      devControl: 'window.chromeSynapseGame.setTier(t, false)',
      tierXIncluded: false
    },
    exceptions: [],
    modes: {}
  };

  try {
    for (const mode of targetModes) {
      results.modes[mode] = {};
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${mode}&tier=1` });
      for (let i = 0; i < 80; i++) {
        const ready = await cdp.evalExpr(`Boolean(
          window.chromeSynapseGame &&
          window.chromeSynapseGame.getState().active &&
          typeof LayeredT4Assets !== 'undefined' &&
          LayeredT4Assets.loaded.coreBaseT5['${mode}'] &&
          LayeredT4Assets.loaded.coreT6Body['${mode}'] && LayeredT4Assets.loaded.coreT6Guns['${mode}'] && LayeredT4Assets.loaded.coreT6Showcase['${mode}'] &&
          LayeredT4Assets.loaded.coreT7Body['${mode}'] && LayeredT4Assets.loaded.coreT7Guns['${mode}'] && LayeredT4Assets.loaded.coreT7Showcase['${mode}'] &&
          LayeredT4Assets.loaded.coreT8Body['${mode}'] && LayeredT4Assets.loaded.coreT8Guns['${mode}'] && LayeredT4Assets.loaded.coreT8Showcase['${mode}'] &&
          LayeredT4Assets.loaded.coreT9Body['${mode}'] && LayeredT4Assets.loaded.coreT9Guns['${mode}'] && LayeredT4Assets.loaded.coreT9Showcase['${mode}']
        )`);
        if (ready) break;
        await sleep(120);
      }
      await sleep(400);

      for (let t = 1; t <= 9; t++) {
        // 1. Enter tier cleanly and read metadata, HUD, active runtime asset, and geometry
        const setupInfo = await cdp.evalExpr(`(() => {
          const api = window.chromeSynapseGame;
          const s = api.getState();
          const k = api.getKinematics();
          const cvs = document.getElementById('cgCanvasReflex');
          const rect = cvs.getBoundingClientRect();
          s.roundBanner = null;
          s.particles.length = 0;
          s.playerShots.length = 0;
          if (s.bossBullets) s.bossBullets.length = 0;
          if (s.bossHitSparks) s.bossHitSparks.length = 0;
          s.coreAmmo = 999;
          s.lives = 99;
          s.playerInvulnUntil = performance.now() + 120000;
          if (typeof SkillSystem !== 'undefined') SkillSystem.reset();
          if (typeof Tier6HatchSystem !== 'undefined') Tier6HatchSystem.reset();
          api.setPointerX(0.5);
          api.setPointerY(0.74);
          api.setTier(${t}, false);
          k.continuousTier = ${t};
          k.weaponVisualT = 0;
          k.vx = 0;
          k.bodyBank = 0;
          s.gunDeployT = 0;
          if (typeof TouchFireControls !== 'undefined') TouchFireControls.clearHeldKeys();
          return { rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height } };
        })()`);
        await sleep(280);

        const metaInfo = await cdp.evalExpr(`(() => {
          const api = window.chromeSynapseGame;
          const s = api.getState();
          const k = api.getKinematics();
          const cvs = document.getElementById('cgCanvasReflex');
          const rect = cvs.getBoundingClientRect();
          const w = Math.max(320, rect.width || 1100);
          const h = Math.max(240, rect.height || 660);
          const cx = Number((k.lastX || w * 0.5).toFixed(2));
          const cy = Number((k.lastY || h * 0.74).toFixed(2));
          const m = '${mode}';
          const tier = ${t};
          const metrics = CoreGeometryDB.computeCoreMetrics(w, h, tier, w < 600, null);
          const u = metrics.u;
          const crownY = (m === 'dynamo') ? (-86 * u) : (-69 * u);
          const wingX = (tier === 2) ? (58 * u) : (tier === 3 ? (84 * u) : (tier === 4 ? (108 * u) : (126 * u)));
          const wingY = -58 * u;
          let expectedMuzzles = [];
          if (tier === 1) expectedMuzzles = [{ name: 'center', x: cx, y: cy + crownY - 14 * u }];
          else if (tier === 2) expectedMuzzles = [
            { name: 'left', x: cx - wingX, y: cy + wingY - 12 * u },
            { name: 'right', x: cx + wingX, y: cy + wingY - 12 * u }
          ];
          else if (tier === 3 || tier === 4) expectedMuzzles = [
            { name: 'center', x: cx, y: cy + crownY - 14 * u },
            { name: 'left', x: cx - wingX, y: cy + wingY - 12 * u },
            { name: 'right', x: cx + wingX, y: cy + wingY - 12 * u }
          ];
          else if (tier === 5) expectedMuzzles = [
            { name: 'centerL', x: cx - 16 * u, y: cy + crownY - 14 * u },
            { name: 'centerR', x: cx + 16 * u, y: cy + crownY - 14 * u },
            { name: 'left', x: cx - wingX, y: cy + wingY - 12 * u },
            { name: 'right', x: cx + wingX, y: cy + wingY - 12 * u }
          ];
          else if (tier === 6) {
            const gz = CoreGeometryDB.getTier6Muzzles(m, u, cx, cy, 0);
            expectedMuzzles = [{ name: 'left', ...gz.left }, { name: 'right', ...gz.right }];
          } else if (tier === 7) {
            const gz = CoreGeometryDB.getTier7Muzzles(m, u, cx, cy, 0);
            expectedMuzzles = [{ name: 'center', ...gz.center }, { name: 'left', ...gz.left }, { name: 'right', ...gz.right }];
          } else if (tier === 8) {
            const gz = CoreGeometryDB.getTier8Muzzles(m, u, cx, cy, 0);
            expectedMuzzles = [{ name: 'center', ...gz.center }, { name: 'left', ...gz.left }, { name: 'right', ...gz.right }];
          } else {
            const gz = CoreGeometryDB.getTier9Muzzles(m, u, cx, cy, 0);
            expectedMuzzles = [{ name: 'center', ...gz.center }, { name: 'left', ...gz.left }, { name: 'right', ...gz.right }];
          }

          const imgMeta = (img) => img ? { src: img.src.replace(/^http:\\/\\/[^/]+\\//, ''), w: img.naturalWidth, h: img.naturalHeight, ok: img.complete && img.naturalWidth > 0 } : null;
          let activeAssets = {};
          if (tier <= 4) {
            activeAssets.core = imgMeta(LayeredT4Assets.coreTierSprites[m][tier]);
            if (tier >= 2) activeAssets.wingR = imgMeta(LayeredT4Assets.wingRightTiers[m][tier]);
            if (m !== 'meteor') activeAssets.bezelT5 = imgMeta(LayeredT4Assets.bezelT5[m]);
          } else if (tier === 5) {
            activeAssets.core = imgMeta(LayeredT4Assets.coreBaseT5[m]);
            activeAssets.wingR = imgMeta(LayeredT4Assets.wingRightTiers[m][5]);
            if (m !== 'meteor') activeAssets.bezelT5 = imgMeta(LayeredT4Assets.bezelT5[m]);
          } else {
            const cap = String(tier);
            activeAssets.body = imgMeta(LayeredT4Assets['coreT' + cap + 'Body'][m]);
            activeAssets.guns = imgMeta(LayeredT4Assets['coreT' + cap + 'Guns'][m]);
            activeAssets.showcase = imgMeta(LayeredT4Assets['coreT' + cap + 'Showcase'][m]);
            activeAssets.rearFullRef = 'assets/core-' + m + '-t' + cap + '.png';
          }

          const pill = document.getElementById('cgTierPill');
          const comboEl = document.getElementById('cgComboCount');
          const clipX = Math.max(0, Math.round(rect.left + cx - 260));
          const clipY = Math.max(0, Math.round(rect.top + cy - 350));
          return {
            dbVersion: (typeof CoreGeometryDB !== 'undefined' && CoreGeometryDB.data) ? CoreGeometryDB.data.version : null,
            hudTierText: pill ? pill.textContent.trim() : null,
            hudComboText: comboEl ? comboEl.textContent.trim() : null,
            stateTier: s.coreTier,
            stateCombo: s.combo,
            canvasRect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
            cx, cy, u: Number(u.toFixed(4)),
            clip: { x: clipX, y: clipY, width: 520, height: 470, scale: 1 },
            playerInCropCss: { x: Number((rect.left + cx - clipX).toFixed(2)), y: Number((rect.top + cy - clipY).toFixed(2)) },
            muzzlesInCropCss: expectedMuzzles.map((mz) => ({
              name: mz.name,
              x: Number((rect.left + mz.x - clipX).toFixed(2)),
              y: Number((rect.top + mz.y - clipY).toFixed(2)),
              worldX: Number(mz.x.toFixed(2)),
              worldY: Number(mz.y.toFixed(2))
            })),
            expectedMuzzlesWorld: expectedMuzzles,
            activeAssets
          };
        })()`);

        const clip = metaInfo.clip;
        const prefix = `${mode}_t${t}`;

        // 2. IDLE SEQUENCE (4 frames across 900ms)
        const idleFrames = [];
        for (let fi = 0; fi < 4; fi++) {
          if (fi > 0) await sleep(300);
          const fTelemetry = await cdp.evalExpr(`(() => {
            const s = window.chromeSynapseGame.getState();
            const k = window.chromeSynapseGame.getKinematics();
            s.particles.length = 0;
            if (s.bossBullets) s.bossBullets.length = 0;
            return {
              tOffsetMs: ${fi * 300},
              gunDeployT: Number((s.gunDeployT || 0).toFixed(3)),
              weaponVisualT: Number((k.weaponVisualT || 0).toFixed(3)),
              bodyBank: Number((k.bodyBank || 0).toFixed(4)),
              tipY: Number((k.tipY || 0).toFixed(3)),
              shots: s.playerShots.length,
              t9Render: k._lastT9RenderState ? { ...k._lastT9RenderState } : null
            };
          })()`);
          await sleep(16);
          const fname = `${prefix}_idle_${fi}.png`;
          await cdp.shotClip(path.join(FRAMES_DIR, fname), clip);
          idleFrames.push({ file: fname, ...fTelemetry });
        }

        // 3. PRIMARY-FIRE COMPLETE SEQUENCE (KeyA: deploy 40ms -> muzzle 125ms -> impact 280ms -> retract +70ms -> recovered +290ms)
        const prePrimary = await cdp.evalExpr(`(() => {
          const api = window.chromeSynapseGame;
          const s = api.getState();
          const k = api.getKinematics();
          const cx = k.lastX || 600;
          const cy = k.lastY || 490;
          s.particles.length = 0;
          s.playerShots.length = 0;
          if (s.bossBullets) s.bossBullets.length = 0;
          if (s.bossHitSparks) s.bossHitSparks.length = 0;
          s.coreAmmo = 999;
          s.lastShotTime = 0;
          const baseScore = s.score || 0;
          [cx - 65, cx, cx + 65].forEach((tx, idx) => {
            s.particles.push({
              type: '${mode}',
              nodeClass: 'volatile',
              x: tx,
              y: Math.max(95, cy - 225),
              vx: 0,
              speed: 0.02,
              headR: 28,
              shotHp: 3,
              animPhase: idx,
              spine: [],
              _auditTarget: true
            });
          });
          return { baseScore, targetY: Math.max(95, cy - 225) };
        })()`);

        const primaryFrames = {};
        await cdp.key('keyDown', 'KeyA', 'a', 65);
        await sleep(40);
        primaryFrames.deploy = await cdp.evalExpr(`(() => {
          const s = window.chromeSynapseGame.getState();
          const k = window.chromeSynapseGame.getKinematics();
          return { gunDeployT: Number((s.gunDeployT || 0).toFixed(3)), weaponVisualT: Number((k.weaponVisualT || 0).toFixed(3)), shots: s.playerShots.length };
        })()`);
        await cdp.shotClip(path.join(FRAMES_DIR, `${prefix}_fire_1_deploy.png`), clip);

        await sleep(85); // ~125ms total
        primaryFrames.muzzle = await cdp.evalExpr(`(() => {
          const s = window.chromeSynapseGame.getState();
          const k = window.chromeSynapseGame.getKinematics();
          const mzs = ${JSON.stringify(metaInfo.expectedMuzzlesWorld)};
          const shots = s.playerShots.map((sh) => {
            let best = null;
            for (const mz of mzs) {
              const d = Math.hypot(sh.x - mz.x, sh.y - mz.y);
              if (!best || d < best.dist) best = { muzzle: mz.name, dx: Number((sh.x - mz.x).toFixed(1)), dy: Number((sh.y - mz.y).toFixed(1)), dist: Number(d.toFixed(1)) };
            }
            return {
              x: Number(sh.x.toFixed(1)), y: Number(sh.y.toFixed(1)),
              vx: Number((sh.vx || 0).toFixed(2)), vy: Number((sh.vy || 0).toFixed(2)),
              isTier7: Boolean(sh.isTier7), isTier8: Boolean(sh.isTier8),
              isTier9: Boolean(sh.isTier9), isTier9Side: Boolean(sh.isTier9Side),
              kind: sh.t9Kind || sh.t9SideKind || (sh.isTier8 ? 't8' : (sh.isTier7 ? 't7' : 'std')),
              nearestMuzzle: best
            };
          });
          return {
            gunDeployT: Number((s.gunDeployT || 0).toFixed(3)),
            weaponVisualT: Number((k.weaponVisualT || 0).toFixed(3)),
            recoilY: k.t9Feel ? Number((k.t9Feel.recoilY || 0).toFixed(2)) : 0,
            gunRecoil: (typeof SkillSystem !== 'undefined') ? Number((SkillSystem.gunRecoil || 0).toFixed(3)) : 0,
            shotsCount: shots.length,
            shotsSample: shots.slice(0, 14)
          };
        })()`);
        await cdp.shotClip(path.join(FRAMES_DIR, `${prefix}_fire_2_muzzle.png`), clip);

        await sleep(155); // ~280ms total
        primaryFrames.impact = await cdp.evalExpr(`(() => {
          const s = window.chromeSynapseGame.getState();
          const k = window.chromeSynapseGame.getKinematics();
          return {
            scoreDelta: (s.score || 0) - ${prePrimary.baseScore},
            targetsRemaining: s.particles.filter((p) => p._auditTarget).length,
            sparksCount: s.bossHitSparks ? s.bossHitSparks.length : 0,
            activeShots: s.playerShots.length,
            weaponVisualT: Number((k.weaponVisualT || 0).toFixed(3))
          };
        })()`);
        await cdp.shotClip(path.join(FRAMES_DIR, `${prefix}_fire_3_impact.png`), clip);

        await cdp.key('keyUp', 'KeyA', 'a', 65);
        await sleep(70);
        primaryFrames.retract = await cdp.evalExpr(`(() => {
          const s = window.chromeSynapseGame.getState();
          const k = window.chromeSynapseGame.getKinematics();
          return {
            gunDeployT: Number((s.gunDeployT || 0).toFixed(3)),
            weaponVisualT: Number((k.weaponVisualT || 0).toFixed(3)),
            activeShots: s.playerShots.length
          };
        })()`);
        await cdp.shotClip(path.join(FRAMES_DIR, `${prefix}_fire_4_retract.png`), clip);

        await sleep(220); // ~290ms after release
        primaryFrames.recovered = await cdp.evalExpr(`(() => {
          const s = window.chromeSynapseGame.getState();
          const k = window.chromeSynapseGame.getKinematics();
          return {
            gunDeployT: Number((s.gunDeployT || 0).toFixed(3)),
            weaponVisualT: Number((k.weaponVisualT || 0).toFixed(3)),
            activeShots: s.playerShots.length
          };
        })()`);
        await cdp.shotClip(path.join(FRAMES_DIR, `${prefix}_fire_5_recovered.png`), clip);

        // 4. ADDITIONAL FIRING MODE #1: MISSILES / SEEKER COMETS (KeyS)
        const preS2 = await cdp.evalExpr(`(() => {
          const api = window.chromeSynapseGame;
          const s = api.getState();
          const k = api.getKinematics();
          const cx = k.lastX || 600;
          const cy = k.lastY || 490;
          s.particles.length = 0;
          s.playerShots.length = 0;
          if (s.bossBullets) s.bossBullets.length = 0;
          if (typeof SkillSystem !== 'undefined') {
            SkillSystem.skill2CdMs = 0;
            SkillSystem.pendingVolleys.length = 0;
            SkillSystem.missilePool.forEach((m) => { m.active = false; });
          }
          const baseScore = s.score || 0;
          [cx - 90, cx + 90].forEach((tx, idx) => {
            s.particles.push({
              type: '${mode}', nodeClass: 'volatile', x: tx, y: Math.max(95, cy - 235),
              vx: 0, speed: 0.02, headR: 28, shotHp: 2, animPhase: idx, spine: [], _auditS2: true
            });
          });
          return { baseScore };
        })()`);

        await cdp.key('keyDown', 'KeyS', 's', 83);
        await sleep(20);
        await cdp.key('keyUp', 'KeyS', 's', 83);
        await sleep(340); // lockOnMs = 300ms -> launch frame
        const s2Launch = await cdp.evalExpr(`(() => {
          const s = window.chromeSynapseGame.getState();
          const k = window.chromeSynapseGame.getKinematics();
          const activeMs = (typeof SkillSystem !== 'undefined') ? SkillSystem.missilePool.filter((m) => m.active) : [];
          return {
            weaponVisualT: Number((k.weaponVisualT || 0).toFixed(3)),
            tier6Skill2DeployActive: Boolean(s.tier6Skill2CastUntil && performance.now() < s.tier6Skill2CastUntil),
            activeMissiles: activeMs.length,
            missilesSample: activeMs.slice(0, 8).map((m) => ({ x: Number(m.x.toFixed(1)), y: Number(m.y.toFixed(1)), mode: m.mode, dmg: m.dmg }))
          };
        })()`);
        await cdp.shotClip(path.join(FRAMES_DIR, `${prefix}_s2_1_launch.png`), clip);

        await sleep(360);
        const s2Impact = await cdp.evalExpr(`(() => {
          const s = window.chromeSynapseGame.getState();
          const activeMs = (typeof SkillSystem !== 'undefined') ? SkillSystem.missilePool.filter((m) => m.active).length : 0;
          return {
            scoreDelta: (s.score || 0) - ${preS2.baseScore},
            targetsRemaining: s.particles.filter((p) => p._auditS2).length,
            activeMissiles: activeMs
          };
        })()`);
        await cdp.shotClip(path.join(FRAMES_DIR, `${prefix}_s2_2_impact.png`), clip);

        // 5. ADDITIONAL FIRING MODE #2: ULTIMATE (KeyD)
        const preUlt = await cdp.evalExpr(`(() => {
          const api = window.chromeSynapseGame;
          const s = api.getState();
          const k = api.getKinematics();
          const cx = k.lastX || 600;
          const cy = k.lastY || 490;
          s.particles.length = 0;
          s.playerShots.length = 0;
          if (s.bossBullets) s.bossBullets.length = 0;
          if (typeof SkillSystem !== 'undefined') {
            SkillSystem.ultCdMs = 0;
            SkillSystem.activeNova = null;
          }
          const baseScore = s.score || 0;
          [cx - 80, cx, cx + 80].forEach((tx, idx) => {
            s.particles.push({
              type: '${mode}', nodeClass: idx === 1 ? 'corruptor_laser' : 'volatile',
              x: tx, y: Math.max(95, cy - 230),
              vx: 0, speed: 0.02, headR: 28, shotHp: 3, animPhase: idx, spine: [], _auditUlt: true,
              laserState: 'idle', laserSalvosLeft: 0, laserNextReady: performance.now() + 99999
            });
          });
          return { baseScore };
        })()`);

        await cdp.key('keyDown', 'KeyD', 'd', 68);
        await sleep(20);
        await cdp.key('keyUp', 'KeyD', 'd', 68);

        const chargeWait = t <= 5 ? 110 : 200;
        const peakWait = t >= 9 ? 620 : (t <= 5 ? 560 : 500);
        const recWait = t >= 9 ? 1280 : (t <= 5 ? 950 : 1280);

        await sleep(chargeWait);
        const ultCharge = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState()`);
        await cdp.shotClip(path.join(FRAMES_DIR, `${prefix}_ult_1_charge.png`), clip);

        await sleep(peakWait);
        const ultPeak = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState()`);
        await cdp.shotClip(path.join(FRAMES_DIR, `${prefix}_ult_2_peak.png`), clip);

        await sleep(recWait);
        const ultRecovery = await cdp.evalExpr(`(() => {
          const s = window.chromeSynapseGame.getState();
          return {
            debug: window.chromeSynapseGame.getSkillDebugState(),
            scoreDelta: (s.score || 0) - ${preUlt.baseScore},
            targetsRemaining: s.particles.filter((p) => p._auditUlt).length
          };
        })()`);
        await cdp.shotClip(path.join(FRAMES_DIR, `${prefix}_ult_3_recovery.png`), clip);

        results.modes[mode][`T${t}`] = {
          meta: metaInfo,
          idle: idleFrames,
          primary: primaryFrames,
          missiles: { launch: s2Launch, impact: s2Impact },
          ultimate: { charge: ultCharge, peak: ultPeak, recovery: ultRecovery }
        };
        console.log(`[CAPTURED] ${mode.toUpperCase()} T${t} | HUD="${metaInfo.hudTierText}" | idle0=${idleFrames[0].gunDeployT}/${idleFrames[0].weaponVisualT} | fireShots=${primaryFrames.muzzle.shotsCount} | s2=${s2Launch.activeMissiles} | ult=${ultPeak.activeNova ? ultPeak.activeNova.ultVariant + ':' + ultPeak.activeNova.ultPhase : 'null'}`);
      }
    }
  } finally {
    results.exceptions = exceptions;
    try { chrome.kill('SIGKILL'); } catch {}
    try { server.close(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }

  fs.writeFileSync(outJsonPath, JSON.stringify(results, null, 2));
  console.log('[AUDIT27 COMPLETE] Telemetry ->', outJsonPath, 'Exceptions:', exceptions.length);
  if (exceptions.length > 0) process.exitCode = 1;
}

run().catch((err) => {
  console.error('[AUDIT27 FATAL]', err);
  process.exit(1);
});
