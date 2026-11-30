import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';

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
  on(method, cb) { this.listeners.set(method, cb); }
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
      throw new Error(res.exceptionDetails.text + ': ' + JSON.stringify(res.exceptionDetails.exception));
    }
    return res.result ? res.result.value : undefined;
  }
  async screenshotCanvasPng() {
    const dataUrl = await this.evalExpr(`document.getElementById('cgCanvasReflex')?.toDataURL('image/png') || ''`);
    if (dataUrl && dataUrl.startsWith('data:image/png;base64,')) {
      return Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64');
    }
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    return Buffer.from(data, 'base64');
  }
  async key(type, code, key, keyCode) {
    await this.send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode });
  }
  close() { try { this.ws.close(); } catch (_) {} }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForActive(cdp, mode) {
  for (let i = 0; i < 60; i++) {
    const ok = await cdp.evalExpr(`Boolean(window.chromeSynapseGame && window.chromeSynapseGame.getState().active && LayeredT4Assets?.loaded?.coreT10Body?.['${mode}'] && LayeredT4Assets?.loaded?.coreT9Body?.['${mode}'] && LayeredT4Assets?.loaded?.coreT9Showcase?.['${mode}'] && LayeredT4Assets?.loaded?.coreT10Showcase?.['${mode}'])`);
    if (ok) return true;
    await sleep(120);
  }
  return false;
}

function buildVisualOutputs(tmpDir, manifestData) {
  const manifestPath = path.join(tmpDir, 'v442_manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifestData));
  const pyScript = `
import json, sys
from PIL import Image, ImageDraw

m = json.load(open(sys.argv[1]))

def annotate(path, label, size=(540, 340)):
    im = Image.open(path).convert('RGB')
    im.thumbnail(size, Image.Resampling.LANCZOS)
    d = ImageDraw.Draw(im)
    d.rectangle([8, 8, min(size[0]-8, 18 + len(label)*7), 32], fill=(6, 12, 28), outline=(72, 168, 240))
    d.text((14, 14), label, fill=(232, 248, 255))
    return im

# 1. Ultimates & Signatures Comparison Grid (3 rows x 4 cols: T9 D, T9 F, T10 D, T10 F)
tiles = [annotate(t['path'], t['label'], (460, 290)) for t in m['ultSigGrid']]
if tiles:
    w, h = tiles[0].size
    rows = (len(tiles) + 3) // 4
    grid = Image.new('RGB', (4 * w, rows * h), (6, 10, 22))
    for i, im in enumerate(tiles):
        grid.paste(im, ((i % 4) * w, (i // 4) * h))
    grid.save(m['artifactDir'] + '/v442_tier9_tier10_ult_sig_compare.png')

# 2. Tier IX & Tier X Evolution Entrances Grid (3 cols x 2 rows)
ev_tiles = [annotate(t['path'], t['label'], (460, 290)) for t in m['evoGrid']]
if ev_tiles:
    w, h = ev_tiles[0].size
    rows = (len(ev_tiles) + 2) // 3
    grid2 = Image.new('RGB', (3 * w, rows * h), (6, 10, 22))
    for i, im in enumerate(ev_tiles):
        grid2.paste(im, ((i % 3) * w, (i // 3) * h))
    grid2.save(m['artifactDir'] + '/v442_tier9_tier10_entrances.png')
`;
  const pyPath = path.join(tmpDir, 'render_v442.py');
  fs.writeFileSync(pyPath, pyScript);
  execFileSync('python', [pyPath, manifestPath], { stdio: 'inherit' });
}

async function main() {
  const { server, port, httpErrors } = await startStaticServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v442-'));
  const tmpFramesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v442-frames-'));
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

  let wsUrl = '';
  for await (const chunk of chrome.stderr) {
    const m = chunk.toString().match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (m) { wsUrl = m[1]; break; }
  }
  const browserCdp = new CDPClient(wsUrl);
  await browserCdp.connect();
  const { targetId } = await browserCdp.send('Target.createTarget', { url: `http://127.0.0.1:${port}/index.html` });
  const targets = await browserCdp.send('Target.getTargets');
  const tInfo = targets.targetInfos.find(t => t.targetId === targetId);
  const cdp = new CDPClient(tInfo.url ? wsUrl.replace(/\/devtools\/browser\/.*/, `/devtools/page/${targetId}`) : wsUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  const consoleErrors = [];
  const pageErrors = [];
  cdp.on('Runtime.consoleAPICalled', (p) => { if (p.type === 'error') consoleErrors.push(JSON.stringify(p.args)); });
  cdp.on('Runtime.exceptionThrown', (p) => pageErrors.push(JSON.stringify(p.exceptionDetails)));

  const failures = [];
  const report = {};
  const ultSigGrid = [];
  const evoGrid = [];
  let frameSeq = 0;

  async function snap(label) {
    const png = await cdp.screenshotCanvasPng();
    const outPath = path.join(tmpFramesDir, `frame_${String(++frameSeq).padStart(4, '0')}.png`);
    fs.writeFileSync(outPath, png);
    return { path: outPath, label };
  }

  try {
    await sleep(900);
    const modes = ['dynamo', 'helix', 'meteor'];
    const expectedD8 = { dynamo: 660, helix: 660, meteor: 660 };
    const expectedD9 = { dynamo: 1320, helix: 1220, meteor: 1140 };
    const expectedF9 = { dynamo: 1440, helix: 1440, meteor: 1480 };
    const expectedD10 = { dynamo: 1808, helix: 1808, meteor: 1800 };
    const expectedF10 = { dynamo: 2000, helix: 2000, meteor: 2000 };

    for (const mode of modes) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${mode}&cb=${Date.now()}` });
      const ok = await waitForActive(cdp, mode);
      if (!ok) { failures.push(`${mode}: failed to become active`); continue; }
      await sleep(350);

      // 1. Check Controls & Pause Overlay UI (once on dynamo)
      if (mode === 'dynamo') {
        await cdp.key('keyDown', 'Space', ' ', 32);
        await sleep(80);
        await cdp.key('keyUp', 'Space', ' ', 32);
        await sleep(120);
        const pauseInfo = await cdp.evalExpr(`(() => {
          const st = window.chromeSynapseGame.getState();
          const ov = document.getElementById('cgPauseOverlay');
          const keysTxt = ov?.innerText || '';
          return {
            paused: Boolean(st.paused),
            visible: ov?.classList.contains('is-visible'),
            hasZ: keysTxt.includes('Z') && keysTxt.toLowerCase().includes('fullscreen'),
            hasF: keysTxt.includes('IX') && keysTxt.includes('Signature'),
            hasSpace: keysTxt.includes('SPACE')
          };
        })()`);
        if (!pauseInfo.paused || !pauseInfo.visible || !pauseInfo.hasZ || !pauseInfo.hasF || !pauseInfo.hasSpace) {
          failures.push(`Pause overlay / Space mismatch: ${JSON.stringify(pauseInfo)}`);
        }
        await cdp.key('keyDown', 'Space', ' ', 32);
        await sleep(80);
        await cdp.key('keyUp', 'Space', ' ', 32);
        await sleep(120);
        const resumed = await cdp.evalExpr(`!window.chromeSynapseGame.getState().paused`);
        if (!resumed) failures.push('Space failed to resume from pause');

        // KeyZ fullscreen hook + Escape guard when fullscreenElement is set
        const zFsCheck = await cdp.evalExpr(`(() => {
          window.__v442FsCalls = { req: 0, exit: 0 };
          let mockFsEl = null;
          const origReq = document.documentElement.requestFullscreen;
          const origExit = document.exitFullscreen;
          Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => mockFsEl });
          document.documentElement.requestFullscreen = () => { window.__v442FsCalls.req++; mockFsEl = document.documentElement; return Promise.resolve(); };
          document.exitFullscreen = () => { window.__v442FsCalls.exit++; mockFsEl = null; document.dispatchEvent(new Event('fullscreenchange')); return Promise.resolve(); };
          window.__v442GetMockFs = () => Boolean(mockFsEl);
          window.__v442RestoreFs = () => {
            delete document.fullscreenElement;
            document.documentElement.requestFullscreen = origReq;
            document.exitFullscreen = origExit;
          };
          return true;
        })()`);
        await cdp.key('keyDown', 'KeyZ', 'z', 90);
        await sleep(80);
        await cdp.key('keyUp', 'KeyZ', 'z', 90);
        const afterZ1 = await cdp.evalExpr(`({ calls: window.__v442FsCalls, fs: window.__v442GetMockFs(), active: window.chromeSynapseGame.getState().active })`);
        await cdp.key('keyDown', 'Escape', 'Escape', 27);
        await sleep(80);
        await cdp.key('keyUp', 'Escape', 'Escape', 27);
        const afterEsc = await cdp.evalExpr(`({ calls: window.__v442FsCalls, fs: window.__v442GetMockFs(), active: window.chromeSynapseGame.getState().active })`);
        await cdp.key('keyDown', 'KeyZ', 'z', 90);
        await sleep(80);
        await cdp.key('keyUp', 'KeyZ', 'z', 90);
        await cdp.key('keyDown', 'KeyZ', 'z', 90);
        await sleep(80);
        await cdp.key('keyUp', 'KeyZ', 'z', 90);
        const afterZToggle = await cdp.evalExpr(`(() => {
          const r = { calls: window.__v442FsCalls, fs: window.__v442GetMockFs(), active: window.chromeSynapseGame.getState().active };
          window.__v442RestoreFs();
          return r;
        })()`);
        if (afterZ1.calls.req !== 1 || !afterZ1.fs || afterEsc.calls.exit !== 1 || afterEsc.fs || !afterEsc.active || afterZToggle.calls.req !== 2 || afterZToggle.calls.exit !== 2 || afterZToggle.fs) {
          failures.push(`Z / Esc Fullscreen failed: ${JSON.stringify({ afterZ1, afterEsc, afterZToggle })}`);
        }
      }

      // 2. [F] Unlock Verification: Tier 8 hidden -> Tier 9 unlocked -> Tier 10 unlocked
      const sigUnlockCheck = await cdp.evalExpr(`(() => {
        const tf = window.chromeSynapseGame.getTouchControls();
        window.chromeSynapseGame.setTier(8, false);
        SkillSystem.reset(); tf.syncSkillCooldownUI();
        const u8 = SkillSystem.isSignatureUnlocked();
        const chipHidden8 = document.getElementById('ocDeskSigChip')?.classList.contains('oc-desk-sig-hidden');
        window.chromeSynapseGame.setTier(9, false);
        tf._cachedVisualTier = null; tf.syncSkillCooldownUI();
        const u9 = SkillSystem.isSignatureUnlocked();
        const chipHidden9 = document.getElementById('ocDeskSigChip')?.classList.contains('oc-desk-sig-hidden');
        const label9 = document.getElementById('ocDeskSigName')?.textContent || '';
        window.chromeSynapseGame.setTier(10, false);
        tf._cachedVisualTier = null; tf.syncSkillCooldownUI();
        const u10 = SkillSystem.isSignatureUnlocked();
        const label10 = document.getElementById('ocDeskSigName')?.textContent || '';
        return { u8, chipHidden8, u9, chipHidden9, label9, u10, label10 };
      })()`);
      if (sigUnlockCheck.u8 || !sigUnlockCheck.chipHidden8 || !sigUnlockCheck.u9 || sigUnlockCheck.chipHidden9 || !sigUnlockCheck.u10) {
        failures.push(`${mode} [F] unlock check failed: ${JSON.stringify(sigUnlockCheck)}`);
      }

      // 3. Tier IX & Tier X Evolution Entrances + Bad-Node Wipe + Boss Damage + 1.6s Stasis
      const testEvoEntrance = async (targetTier) => {
        const prevC = targetTier === 9 ? 499 : 699;
        const nextC = targetTier === 9 ? 500 : 700;
        await cdp.evalExpr(`(() => {
          const st = window.chromeSynapseGame.getState();
          Tier10DynamoReveal.cancel();
          st.postEvolutionStasisUntil = 0;
          st.combo = ${prevC}; st.prevEvaluatedCombo = ${prevC}; st.coreTier = ${targetTier - 1};
          st.tier9HatchLock = false; st.tier10HatchLock = false;
          st.roundPhase = 'boss';
          RoundBossEngine.spawnBoss(3, performance.now(), 1280, 800, true);
          st.boss.phase = 'fighting';
          st.boss.hp = 2000; st.boss.maxHp = 2000;
          st.boss.x = 640; st.boss.movePhase = 0.4;
          st.bossBullets = [{ x: 400, y: 300, vx: 0, vy: 2, r: 8 }];
          st.particles = [
            { x: 300, y: 260, speed: 0.4, headR: 28, nodeClass: 'volatile', type: '${mode}', alpha: 1, spine: [] },
            { x: 500, y: 240, speed: 0.4, headR: 28, nodeClass: 'hyper_comet', type: '${mode}', alpha: 1, spine: [] },
            { x: 760, y: 220, speed: 0.4, headR: 26, nodeClass: 'standard', type: '${mode}', alpha: 1, spine: [] }
          ];
          VoidbloomEngine.spawnDirect(880, 260, 2.0, 1280, 800);
          st.combo = ${nextC};
        })()`);
        await sleep(650);
        const midInfo = await cdp.evalExpr(`(() => {
          const st = window.chromeSynapseGame.getState();
          return {
            revActive: Tier10DynamoReveal.isActive(),
            revTier: Tier10DynamoReveal.targetTier,
            frozen: Tier10DynamoReveal.isSimulationFrozen(),
            particlesLen: st.particles.length,
            bulletsLen: st.bossBullets.length,
            vbLen: VoidbloomEngine.nodes.length,
            bossHp: st.boss.hp,
            wipe: window.__CHROME_ARCADE_LAST_EVO_WIPE__
          };
        })()`);
        evoGrid.push(await snap(`${mode.toUpperCase()} T${targetTier} Showcase Entrance`));
        // Wait for reveal to finish (max 2.3s)
        for (let k = 0; k < 25; k++) {
          const still = await cdp.evalExpr(`Tier10DynamoReveal.isActive()`);
          if (!still) break;
          await sleep(100);
        }
        // Now immediately inside post-evolution 1.65s stasis window!
        const stasisStart = await cdp.evalExpr(`(() => {
          const st = window.chromeSynapseGame.getState();
          st.roundPhase = 'gauntlet';
          return { bx: st.boss.x, spawned: st.totalNodesSpawned, pLen: st.particles.length, bLen: st.bossBullets.length, stasisRem: (st.postEvolutionStasisUntil || 0) - performance.now() };
        })()`);
        await sleep(850);
        const stasisMid = await cdp.evalExpr(`(() => {
          const st = window.chromeSynapseGame.getState();
          return { bx: st.boss.x, spawned: st.totalNodesSpawned, pLen: st.particles.length, bLen: st.bossBullets.length };
        })()`);
        // Restore boss/clean state
        await cdp.evalExpr(`(() => { const st = window.chromeSynapseGame.getState(); st.postEvolutionStasisUntil = 0; })()`);
        return { midInfo, stasisStart, stasisMid };
      };

      const evo9 = await testEvoEntrance(9);
      const evo10 = await testEvoEntrance(10);
      if (!evo9.midInfo.revActive || evo9.midInfo.revTier !== 9 || !evo9.midInfo.frozen || evo9.midInfo.particlesLen !== 0 || evo9.midInfo.bulletsLen !== 0 || evo9.midInfo.vbLen !== 0 || evo9.midInfo.bossHp !== 1760) {
        failures.push(`${mode} T9 evo wipe/dmg failed: ${JSON.stringify(evo9.midInfo)}`);
      }
      if (Math.abs(evo9.stasisMid.bx - evo9.stasisStart.bx) > 0.01 || evo9.stasisMid.spawned !== evo9.stasisStart.spawned || evo9.stasisMid.bLen !== 0) {
        failures.push(`${mode} T9 post-evo stasis failed: ${JSON.stringify({ s: evo9.stasisStart, m: evo9.stasisMid })}`);
      }
      if (!evo10.midInfo.revActive || evo10.midInfo.revTier !== 10 || !evo10.midInfo.frozen || evo10.midInfo.particlesLen !== 0 || evo10.midInfo.bulletsLen !== 0 || evo10.midInfo.vbLen !== 0 || evo10.midInfo.bossHp !== 1640) {
        failures.push(`${mode} T10 evo wipe/dmg failed: ${JSON.stringify(evo10.midInfo)}`);
      }
      if (Math.abs(evo10.stasisMid.bx - evo10.stasisStart.bx) > 0.01 || evo10.stasisMid.spawned !== evo10.stasisStart.spawned || evo10.stasisMid.bLen !== 0) {
        failures.push(`${mode} T10 post-evo stasis failed: ${JSON.stringify({ s: evo10.stasisStart, m: evo10.stasisMid })}`);
      }

      // 4. Measure Tier 8 [D], Tier 9 [D], Tier 9 [F], Tier 10 [D], Tier 10 [F]
      const measureAbility = async (tier, keyCode, keyChar, kc, captureTag) => {
        await cdp.evalExpr(`(() => {
          const st = window.chromeSynapseGame.getState();
          Tier10DynamoReveal.cancel();
          st.postEvolutionStasisUntil = 0;
          st.combo = ${tier === 10 ? 700 : (tier === 9 ? 500 : 400)};
          st.prevEvaluatedCombo = st.combo;
          st.coreTier = ${tier};
          st.tier8HatchLock = true; st.tier9HatchLock = ${tier >= 9}; st.tier10HatchLock = ${tier >= 10};
          CoreKinematics.continuousTier = ${tier};
          st.reflexLives = 3;
          st.catcherX = 0.5;
          SkillSystem.reset();
          st.roundPhase = 'boss';
          st.boss = {
            phase: 'fighting', round: 3, bossId: 3, kind: 'singularity', name: 'V442_BENCH',
            x: 640, y: 175, targetY: 175, drawW: 242, movePhase: 0, recoilY: 0,
            dashState: { telegraphEnd: performance.now() + 60000, startX: 640, endX: 640 },
            hitR: 60, hp: 2000, maxHp: 2000, pylons: [], telegraphs: [], flashUntil: 0, hitFlashUntil: 0,
            enterAt: performance.now() - 2000, enraged: false, finalEclipse: false, spiralAngle: 0,
            nextAttackAt: performance.now() + 99999, nextHazardAt: performance.now() + 99999, nextSupplyAt: performance.now() + 99999
          };
        })()`);
        await sleep(80);
        await cdp.key('keyDown', keyCode, keyChar, kc);
        await sleep(70);
        await cdp.key('keyUp', keyCode, keyChar, kc);
        let shot = null;
        const capAt = (keyCode === 'KeyD') ? (mode === 'meteor' ? 560 : 720) : 1280;
        await sleep(capAt);
        if (captureTag) {
          shot = await snap(captureTag);
        }
        await sleep(2250);
        const res = await cdp.evalExpr(`(() => {
          const st = window.chromeSynapseGame.getState();
          return {
            tier: st.coreTier,
            hp: st.boss.hp,
            dealt: 2000 - st.boss.hp,
            novaSum: SkillSystem.lastNovaSummary,
            sigSum: SkillSystem.lastSignatureSummary
          };
        })()`);
        return { res, shot };
      };

      const d8 = await measureAbility(8, 'KeyD', 'd', 68, null);
      const d9 = await measureAbility(9, 'KeyD', 'd', 68, `${mode.toUpperCase()} T9 [D] Ult`);
      const f9 = await measureAbility(9, 'KeyF', 'f', 70, `${mode.toUpperCase()} T9 [F] Sig`);
      const d10 = await measureAbility(10, 'KeyD', 'd', 68, `${mode.toUpperCase()} T10 [D] Ult`);
      const f10 = await measureAbility(10, 'KeyF', 'f', 70, `${mode.toUpperCase()} T10 [F] Sig`);
      ultSigGrid.push(d9.shot, f9.shot, d10.shot, f10.shot);

      if (d8.res.dealt !== expectedD8[mode]) failures.push(`${mode} T8 D=${d8.res.dealt} != ${expectedD8[mode]}`);
      if (d9.res.dealt !== expectedD9[mode]) failures.push(`${mode} T9 D=${d9.res.dealt} != ${expectedD9[mode]}`);
      if (f9.res.dealt !== expectedF9[mode]) failures.push(`${mode} T9 F=${f9.res.dealt} != ${expectedF9[mode]}`);
      if (d10.res.dealt !== expectedD10[mode]) failures.push(`${mode} T10 D=${d10.res.dealt} != ${expectedD10[mode]}`);
      if (f10.res.dealt !== expectedF10[mode]) failures.push(`${mode} T10 F=${f10.res.dealt} != ${expectedF10[mode]}`);
      if (!(d8.res.dealt < d9.res.dealt && d9.res.dealt < f9.res.dealt && f9.res.dealt < d10.res.dealt && d10.res.dealt < f10.res.dealt)) {
        failures.push(`${mode} monotonicity broken: D8=${d8.res.dealt}, D9=${d9.res.dealt}, F9=${f9.res.dealt}, D10=${d10.res.dealt}, F10=${f10.res.dealt}`);
      }

      // 5. Moving Boss Reliability Check for Dynamo/Helix Tier X [D] (never weak when boss moves!)
      if (mode === 'dynamo' || mode === 'helix') {
        await cdp.evalExpr(`(() => {
          const st = window.chromeSynapseGame.getState();
          st.combo = 700; st.prevEvaluatedCombo = 700; st.coreTier = 10; st.catcherX = 0.5;
          SkillSystem.reset();
          RoundBossEngine.spawnBoss(3, performance.now(), 1280, 800, true);
          st.boss.phase = 'fighting'; st.boss.hp = 2000; st.boss.maxHp = 2000;
          st.boss.x = 640; st.boss.movePhase = 0; // moving horizontally during laser!
        })()`);
        await sleep(60);
        await cdp.key('keyDown', 'KeyD', 'd', 68);
        await sleep(70);
        await cdp.key('keyUp', 'KeyD', 'd', 68);
        await sleep(2550);
        const movDealt = await cdp.evalExpr(`2000 - window.chromeSynapseGame.getState().boss.hp`);
        if (movDealt < 700) failures.push(`${mode} T10 [D] moving boss too weak: ${movDealt}`);
        report[mode] = { d8: d8.res.dealt, d9: d9.res.dealt, f9: f9.res.dealt, d10: d10.res.dealt, f10: f10.res.dealt, movDealt };
      } else {
        report[mode] = { d8: d8.res.dealt, d9: d9.res.dealt, f9: f9.res.dealt, d10: d10.res.dealt, f10: f10.res.dealt };
      }
      console.log(`[V442 ${mode.toUpperCase()}]`, JSON.stringify(report[mode]));
    }

    buildVisualOutputs(tmpFramesDir, { artifactDir: ARTIFACT_DIR, ultSigGrid, evoGrid });

    if (consoleErrors.length) failures.push('Console errors: ' + consoleErrors.join(' | '));
    if (pageErrors.length) failures.push('Page errors: ' + pageErrors.join(' | '));
    if (httpErrors.length) failures.push('HTTP errors: ' + httpErrors.join(' | '));

    console.log('[V442 REPORT]', JSON.stringify(report, null, 2));
    if (failures.length) {
      console.error('[V442 FAILURES]\n' + failures.join('\n'));
      process.exitCode = 1;
    } else {
      console.log('ALL_V442_OMEGA_CHECKS_PASS');
    }
  } finally {
    cdp.close();
    browserCdp.close();
    chrome.kill('SIGKILL');
    server.close();
    await sleep(250);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_) {}
    try { fs.rmSync(tmpFramesDir, { recursive: true, force: true }); } catch (_) {}
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
