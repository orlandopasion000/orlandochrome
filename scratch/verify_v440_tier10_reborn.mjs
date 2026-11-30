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
    const ok = await cdp.evalExpr(`Boolean(window.chromeSynapseGame && window.chromeSynapseGame.getState().active && LayeredT4Assets?.loaded?.coreT10Body?.['${mode}'])`);
    if (ok) return true;
    await sleep(120);
  }
  return false;
}

function buildGifAndStrip(tmpDir, mode, frames) {
  const manifestPath = path.join(tmpDir, `${mode}_manifest.json`);
  const gifOut = path.join(ARTIFACT_DIR, `v440_${mode}_complete.gif`);
  const stripOut = path.join(ARTIFACT_DIR, `v440_${mode}_complete_strip.png`);
  fs.writeFileSync(manifestPath, JSON.stringify({ frames, gifOut, stripOut }));
  const pyScript = `
import json, sys
from PIL import Image, ImageDraw
m = json.load(open(sys.argv[1]))
frames = m['frames']
imgs = []
for f in frames:
    im = Image.open(f['path']).convert('RGB')
    im.thumbnail((720, 450), Image.Resampling.LANCZOS)
    d = ImageDraw.Draw(im)
    d.rectangle([8, 8, 290, 34], fill=(8, 14, 34))
    d.text((16, 15), f['label'], fill=(230, 248, 255))
    imgs.append(im)
if imgs:
    imgs[0].save(m['gifOut'], save_all=True, append_images=imgs[1:], duration=240, loop=0)
# 6 representative keyframes in 2x3 grid
picks = []
if len(frames) >= 6:
    idxs = [0, int(len(frames)*0.22), int(len(frames)*0.40), int(len(frames)*0.56), int(len(frames)*0.78), len(frames)-1]
    picks = [imgs[i] for i in idxs]
else:
    picks = imgs
w, h = picks[0].size
cols = 3
rows = (len(picks) + cols - 1) // cols
grid = Image.new('RGB', (cols * w, rows * h), (6, 10, 22))
for i, im in enumerate(picks):
    grid.paste(im, ((i % cols) * w, (i // cols) * h))
grid.save(m['stripOut'])
`;
  const pyPath = path.join(tmpDir, `render_${mode}.py`);
  fs.writeFileSync(pyPath, pyScript);
  execFileSync('python', [pyPath, manifestPath], { stdio: 'inherit' });
}

async function main() {
  const { server, port, httpErrors } = await startStaticServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v440-'));
  const tmpFramesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v440-frames-'));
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
  chrome.stderr.on('data', (d) => {
    const m = d.toString().match(/DevTools listening on (ws:\/\/[^\r\n]+)/);
    if (m) wsUrl = m[1];
  });
  for (let i = 0; i < 60 && !wsUrl; i++) await sleep(100);
  if (!wsUrl) throw new Error('Chrome failed to start');

  const browserCdp = new CDPClient(wsUrl);
  await browserCdp.connect();
  const { targetId } = await browserCdp.send('Target.createTarget', { url: 'about:blank' });
  const cdp = new CDPClient(wsUrl.replace(/\/devtools\/browser\/.*/, `/devtools/page/${targetId}`));
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  const consoleErrors = [];
  const pageErrors = [];
  cdp.on('Runtime.consoleAPICalled', (p) => { if (p.type === 'error') consoleErrors.push(p.args.map(a => a.value || a.description).join(' ')); });
  cdp.on('Runtime.exceptionThrown', (p) => { pageErrors.push(p.exceptionDetails.text || JSON.stringify(p.exceptionDetails)); });

  const failures = [];
  const report = {};

  try {
    const expectedD = { dynamo: 1808, helix: 1808, meteor: 1800 };
    const expectedF = { dynamo: 2000, helix: 2000, meteor: 2000 };

    for (const mode of ['dynamo', 'helix', 'meteor']) {
      const clipFrames = [];
      let fIdx = 0;
      const cap = async (label) => {
        const p = path.join(tmpFramesDir, `${mode}_${String(++fIdx).padStart(3, '0')}.png`);
        fs.writeFileSync(p, await cdp.screenshotCanvasPng());
        clipFrames.push({ path: p, label });
      };

      // Step 1: Tier IX comparison A shot
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${mode}&tier=9&cb=${Date.now()}` });
      if (!(await waitForActive(cdp, mode))) throw new Error(`Failed loading ${mode}`);
      await sleep(550);
      await cdp.evalExpr(`(() => {
        const api = window.chromeSynapseGame; const st = api.getState();
        st.particles.length = 0; st.lastSpawnTime = performance.now() + 999999; st.roundBanner = null;
        st.coreAmmo = 500; st.playerShots.length = 0;
        api.setPointerX(0.5); api.setPointerY(0.76);
        st.boss = {
          phase: 'fighting', round: 3, bossId: 3, kind: 'singularity', name: 'BENCHMARK CORE',
          x: 640, y: 150, targetY: 150, drawW: 242, movePhase: 0, recoilY: 0,
          dashState: { telegraphEnd: performance.now() + 60000, startX: 640, endX: 640 },
          hitR: 48, hp: 5000, maxHp: 5000, pylons: [], flashUntil: 0, hitFlashUntil: 0, enterAt: performance.now() - 2000
        };
      })()`);
      await sleep(160);
      await cdp.evalExpr(`window.chromeSynapseGame.getState().shotCounter = 0;`);
      await cdp.key('keyDown', 'KeyA', 'a', 65);
      for (let w = 0; w < 60; w++) {
        if ((await cdp.evalExpr(`window.chromeSynapseGame.getState().shotCounter`)) >= 6) break;
        await sleep(30);
      }
      await cap(`${mode.toUpperCase()} Tier IX [A] Fire`);
      for (let w = 0; w < 30; w++) {
        if ((await cdp.evalExpr(`window.chromeSynapseGame.getState().shotCounter`)) >= 8) break;
        await sleep(30);
      }
      await cdp.key('keyUp', 'KeyA', 'a', 65);
      for (let w = 0; w < 35; w++) {
        if ((await cdp.evalExpr(`window.chromeSynapseGame.getState().playerShots.length`)) === 0) break;
        await sleep(40);
      }
      const t9GunInfo = await cdp.evalExpr(`(() => { const st = window.chromeSynapseGame.getState(); const dmg = 5000 - st.boss.hp; return { dmg, shots: st.shotCounter, perShot: Number((dmg / Math.max(1, st.shotCounter)).toFixed(2)), ammo: st.coreAmmo, gunDeployT: st.gunDeployT }; })()`);
      const t9GunDmg = t9GunInfo.dmg;

      // Step 2: Transition to Tier X Idle
      await cdp.evalExpr(`(() => {
        const api = window.chromeSynapseGame; const st = api.getState();
        SkillSystem.reset();
        api.setTier(10, false);
        st.coreAmmo = 500; st.playerShots.length = 0; st.shotCounter = 0;
        api.setPointerX(0.5); api.setPointerY(0.76);
        st.boss.hp = 2000; st.boss.maxHp = 2000; st.boss.x = 640;
      })()`);
      for (let w = 0; w < 30; w++) {
        const r = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState().t10Render`);
        if (r && r.cannonDeployT === 0 && r.gunDeployT === 0) break;
        await sleep(50);
      }
      const idleCheck = await cdp.evalExpr(`(() => {
        const dbg = window.chromeSynapseGame.getSkillDebugState();
        const dbVer = CoreGeometryDB?.data?.version || null;
        const ultReady = document.getElementById('ocDeskUltChip')?.classList.contains('is-ready');
        const sigReady = document.getElementById('ocDeskSigChip')?.classList.contains('is-ready');
        return { dbVer, t10Render: dbg.t10Render, ultReady, sigReady, sigCd: dbg.signatureCdMs, ultCd: dbg.ultCdMs };
      })()`);
      await cap(`${mode.toUpperCase()} Tier X Clean Idle`);
      if (idleCheck.dbVer !== 'arcade452_sovereign_final') failures.push(`${mode} DB version mismatch: ${idleCheck.dbVer}`);
      if (!idleCheck.t10Render || idleCheck.t10Render.cannonDeployT !== 0 || idleCheck.t10Render.gunDeployT !== 0) {
        failures.push(`${mode} idle weapon leak: ${JSON.stringify(idleCheck.t10Render)}`);
      }
      if (!idleCheck.ultReady || !idleCheck.sigReady) failures.push(`${mode} HUD ready flags missing: ${JSON.stringify(idleCheck)}`);

      // Step 3: Fair equal-volley Tier X [A] benchmark + super-beam capture, then Steer + [S] Missiles + retract
      await cdp.evalExpr(`(() => {
        const st = window.chromeSynapseGame.getState();
        st.coreAmmo = 500; st.playerShots.length = 0; st.shotCounter = 0;
        st.boss.hp = 5000; st.boss.maxHp = 5000; st.boss.x = 640;
      })()`);
      await cdp.key('keyDown', 'KeyA', 'a', 65);
      for (let w = 0; w < 60; w++) {
        if ((await cdp.evalExpr(`window.chromeSynapseGame.getState().shotCounter`)) >= 6) break;
        await sleep(30);
      }
      await cap(`${mode.toUpperCase()} Tier X [A] Fire`);
      for (let w = 0; w < 30; w++) {
        if ((await cdp.evalExpr(`window.chromeSynapseGame.getState().shotCounter`)) >= 8) break;
        await sleep(30);
      }
      await cdp.key('keyUp', 'KeyA', 'a', 65);
      for (let w = 0; w < 35; w++) {
        if ((await cdp.evalExpr(`window.chromeSynapseGame.getState().playerShots.length`)) === 0) break;
        await sleep(40);
      }
      const t10GunInfo = await cdp.evalExpr(`(() => { const st = window.chromeSynapseGame.getState(); const dmg = 5000 - st.boss.hp; return { dmg, shots: st.shotCounter, perShot: Number((dmg / Math.max(1, st.shotCounter)).toFixed(2)), ammo: st.coreAmmo, gunDeployT: st.gunDeployT, phase: st.roundPhase }; })()`);
      const t10GunDmg = t10GunInfo.dmg;
      console.log(`[GUN BENCH ${mode}] T9=${JSON.stringify(t9GunInfo)} T10=${JSON.stringify(t10GunInfo)}`);
      await cdp.key('keyDown', 'KeyA', 'a', 65);
      await cdp.key('keyDown', 'ArrowLeft', 'ArrowLeft', 37);
      await sleep(220);
      const aActiveLeft = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState().t10Render`);
      await cdp.key('keyUp', 'ArrowLeft', 'ArrowLeft', 37);
      await cdp.key('keyDown', 'KeyS', 's', 83);
      await sleep(140);
      await cdp.key('keyUp', 'KeyS', 's', 83);
      await cap(`${mode.toUpperCase()} Tier X [A] + [S] Missiles`);
      await cdp.key('keyUp', 'KeyA', 'a', 65);
      for (let w = 0; w < 30; w++) {
        const r = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState().t10Render`);
        if (r && r.gunDeployT === 0 && r.cannonDeployT === 0) break;
        await sleep(50);
      }
      const postARetract = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState().t10Render`);
      if (t10GunDmg <= t9GunDmg || (t10GunDmg / Math.max(1, t10GunInfo.shots)) <= (t9GunDmg / Math.max(1, t9GunInfo.shots))) {
        failures.push(`${mode} T10 A dmg (${JSON.stringify(t10GunInfo)}) did not beat T9 (${JSON.stringify(t9GunInfo)})`);
      }
      if (postARetract.gunDeployT !== 0 || postARetract.cannonDeployT !== 0) {
        failures.push(`${mode} A retract incomplete: ${JSON.stringify(postARetract)}`);
      }

      // Step 4: D Ultimate (with Pause/Resume check mid-D!)
      await cdp.evalExpr(`(() => {
        const api = window.chromeSynapseGame; const st = api.getState();
        SkillSystem.reset();
        api.setPointerX(0.5); api.setPointerY(0.76);
        st.particles.length = 0; st.playerShots.length = 0; st.boss.hp = 2000; st.boss.maxHp = 2000; st.boss.x = 640; st.boss.y = 150;
        st.particles.push({ x: 640, y: 310, vx: 0, vy: 0, headR: 18, nodeClass: 'malware', _id: 'inLane' });
        st.particles.push({ x: 220, y: 310, vx: 0, vy: 0, headR: 18, nodeClass: 'malware', _id: 'offLane' });
      })()`);
      await sleep(80);
      await cdp.key('keyDown', 'KeyD', 'd', 68);
      await cdp.key('keyUp', 'KeyD', 'd', 68);
      await sleep(240);
      await cap(`${mode.toUpperCase()} Tier X [D] Charge`);
      // Test Space Pause/Resume mid-D!
      await cdp.key('keyDown', 'Space', ' ', 32);
      await cdp.key('keyUp', 'Space', ' ', 32);
      const pausedD = await cdp.evalExpr(`(() => ({ paused: window.chromeSynapseGame.getState().paused, e: SkillSystem.activeNova?.gameElapsedMs }))()`);
      await sleep(260);
      const pausedD2 = await cdp.evalExpr(`SkillSystem.activeNova?.gameElapsedMs`);
      await cdp.key('keyDown', 'Space', ' ', 32);
      await cdp.key('keyUp', 'Space', ' ', 32);
      if (!pausedD.paused || Math.abs(pausedD2 - pausedD.e) > 1) {
        failures.push(`${mode} Space pause failed mid-D: ${JSON.stringify({ pausedD, pausedD2 })}`);
      }
      for (let dw = 0; dw < 40; dw++) {
        const elD = await cdp.evalExpr(`SkillSystem.activeNova?.gameElapsedMs || 0`);
        if (elD >= 680) break;
        await sleep(50);
      }
      await cap(`${mode.toUpperCase()} Tier X [D] Strike`);
      for (let w = 0; w < 60; w++) {
        if (!(await cdp.evalExpr(`Boolean(SkillSystem.activeNova)`))) break;
        await sleep(100);
      }
      const dRes = await cdp.evalExpr(`(() => {
        const st = window.chromeSynapseGame.getState();
        const dbg = window.chromeSynapseGame.getSkillDebugState();
        const offSurvived = st.particles.some(p => p._id === 'offLane');
        return { dealt: 2000 - st.boss.hp, offSurvived, summary: dbg.lastNovaSummary };
      })()`);
      if (dRes.dealt !== expectedD[mode] || !dRes.offSurvived) {
        failures.push(`${mode} D Ultimate check failed: ${JSON.stringify(dRes)} (expected ${expectedD[mode]})`);
      }

      // Step 5: F Tier X Signature (simultaneous KeyF + #ocDeskSigChip dedup check + full hit damage)
      await cdp.evalExpr(`(() => {
        const api = window.chromeSynapseGame; const st = api.getState();
        SkillSystem.reset();
        api.setPointerX(0.5); api.setPointerY(0.76);
        st.particles.length = 0; st.playerShots.length = 0; st.boss.hp = 2000; st.boss.maxHp = 2000; st.boss.x = 640; st.boss.y = 150;
      })()`);
      await sleep(80);
      await cdp.key('keyDown', 'KeyF', 'f', 70);
      await cdp.evalExpr(`document.getElementById('ocDeskSigChip')?.click();`);
      await cdp.key('keyUp', 'KeyF', 'f', 70);
      await sleep(420);
      await cap(`${mode.toUpperCase()} Tier X [F] Phase 1`);
      for (let fw = 0; fw < 45; fw++) {
        const elF = await cdp.evalExpr(`SkillSystem.activeSignature?.gameElapsedMs || 0`);
        if (elF >= 1040) break;
        await sleep(50);
      }
      const hudActiveDuringF = await cdp.evalExpr(`({ ultAct: document.getElementById('ocDeskUltChip')?.classList.contains('is-active'), sigAct: document.getElementById('ocDeskSigChip')?.classList.contains('is-active'), sigTxt: document.getElementById('ocDeskSigStatus')?.textContent })`);
      await cap(`${mode.toUpperCase()} Tier X [F] Phase 2/Convergence`);
      await sleep(620);
      await cap(`${mode.toUpperCase()} Tier X [F] Climax`);
      for (let w = 0; w < 80; w++) {
        if (!(await cdp.evalExpr(`Boolean(SkillSystem.activeSignature)`))) break;
        await sleep(100);
      }
      await cdp.evalExpr(`window.chromeSynapseGame.setPointerX(0.5);`);
      for (let w = 0; w < 25; w++) {
        const r = await cdp.evalExpr(`window.chromeSynapseGame.getSkillDebugState().t10Render`);
        if (r && r.cannonDeployT === 0 && r.gunDeployT === 0) break;
        await sleep(50);
      }
      const fRes = await cdp.evalExpr(`(() => {
        const st = window.chromeSynapseGame.getState();
        const dbg = window.chromeSynapseGame.getSkillDebugState();
        return {
          dealt: 2000 - st.boss.hp,
          summary: dbg.lastSignatureSummary,
          render: dbg.t10Render,
          hudActiveDuringF: ${JSON.stringify({})}
        };
      })()`);
      await cap(`${mode.toUpperCase()} Return to Clean Idle`);

      if (fRes.dealt !== expectedF[mode] || fRes.dealt <= dRes.dealt) {
        failures.push(`${mode} F Signature damage failed: ${JSON.stringify(fRes)} vs D=${dRes.dealt}`);
      }
      if (!hudActiveDuringF.sigAct || hudActiveDuringF.sigTxt !== 'ACTIVE' || hudActiveDuringF.ultAct) {
        failures.push(`${mode} HUD D/F distinction failed during F: ${JSON.stringify(hudActiveDuringF)}`);
      }
      if (!fRes.render || fRes.render.cannonDeployT !== 0 || fRes.render.gunDeployT !== 0) {
        failures.push(`${mode} post-F return idle not clean: ${JSON.stringify(fRes.render)}`);
      }
      if (mode === 'dynamo' && (!fRes.summary.leftSweepAligned || !fRes.summary.rightSweepAligned || fRes.summary.mirroredLanesCount !== 6)) {
        failures.push(`Dynamo Tempest Array mirror metadata missing: ${JSON.stringify(fRes.summary)}`);
      }
      if (mode === 'meteor' && (fRes.summary.faultBossDamage !== 960 || JSON.stringify(fRes.summary.rowBossDamages) !== '[380,380,380]')) {
        failures.push(`Meteor World Forge breakdown mismatch: ${JSON.stringify(fRes.summary)}`);
      }

      // Check interrupt / combo-loss / restart / 30-120fps D invariance
      const edgeCheck = await cdp.evalExpr(`(async () => {
        const api = window.chromeSynapseGame; const st = api.getState();
        const fpsResults = {};
        for (const stepMs of [33.33, 16.67, 8.33]) {
          SkillSystem.reset();
          api.setTier(10, false);
          api.setPointerX(0.5); api.setPointerY(0.76);
          st.boss.phase = 'fighting'; st.boss.hp = 2000; st.boss.maxHp = 2000; st.boss.x = 640; st.boss.y = 150;
          SkillSystem.castCalderaNova(performance.now());
          const dctx = document.getElementById('cgCanvasReflex').getContext('2d');
          for (let el = 0; el < 2600 && SkillSystem.activeNova; el += stepMs) {
            SkillSystem.tick(stepMs, dctx, 640, 608, 1, stepMs / 16.67, performance.now(), 1280, 800);
          }
          fpsResults[Math.round(1000 / stepMs)] = 2000 - st.boss.hp;
        }
        SkillSystem.reset();
        SkillSystem.castSignature(performance.now());
        api.setCombo(0, false);
        const afterDropSig = SkillSystem.activeSignature;
        SkillSystem.reset();
        api.setTier(10, false);
        SkillSystem.castSignature(performance.now());
        window.quantumGame.restart();
        await new Promise(r => setTimeout(r, 140));
        const afterRestart = {
          sig: SkillSystem.activeSignature,
          nova: SkillSystem.activeNova,
          gunDeployT: st.gunDeployT,
          t10Render: api.getSkillDebugState().t10Render
        };
        return { fpsResults, afterDropSig, afterRestart };
      })()`);
      if (Object.values(edgeCheck.fpsResults).some(v => v !== expectedD[mode])) {
        failures.push(`${mode} 30/60/120 FPS D invariance failed: ${JSON.stringify(edgeCheck.fpsResults)}`);
      }
      if (edgeCheck.afterDropSig !== null || edgeCheck.afterRestart.sig !== null || edgeCheck.afterRestart.nova !== null || edgeCheck.afterRestart.gunDeployT !== 0) {
        failures.push(`${mode} combo drop/restart cleanup failed: ${JSON.stringify(edgeCheck)}`);
      }

      buildGifAndStrip(tmpFramesDir, mode, clipFrames);
      report[mode] = {
        t9GunDmg,
        t10GunDmg,
        dDamage: dRes.dealt,
        dSummary: dRes.summary,
        fDamage: fRes.dealt,
        fSummary: fRes.summary,
        aLeftState: aActiveLeft,
        idleCheck: idleCheck.t10Render
      };
    }

    // Mobile 393x852 #ocTouchSigBtn parity & non-overlap across all 3 realms
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 393, height: 852, deviceScaleFactor: 2, mobile: true, hasTouch: true });
    for (const mode of ['dynamo', 'helix', 'meteor']) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${mode}&tier=10&touch_preview=1&cb=${Date.now()}` });
      await waitForActive(cdp, mode);
      await sleep(350);
      const mobLayout = await cdp.evalExpr(`(() => {
        const sigBtn = document.getElementById('ocTouchSigBtn');
        const ultBtn = document.getElementById('ocTouchUltBtn');
        const ids = ['ocTouchSigBtn', 'ocTouchUltBtn', 'ocTouchSkill2Btn', 'ocTouchGunBtn', 'ocTouchPulseBtn', 'ocVirtualJoystickWrap'];
        const rects = ids.map(id => ({ id, r: document.getElementById(id)?.getBoundingClientRect() }));
        let overlap = false;
        for (let i = 0; i < rects.length; i++) {
          for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i].r, b = rects[j].r;
            if (a && b && a.left < b.right && a.r !== undefined && a.right > b.left && a.top < b.bottom && a.bottom > b.top) overlap = true;
            if (a && b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top) overlap = true;
          }
        }
        const sr = sigBtn?.getBoundingClientRect();
        return {
          overlap,
          ultReady: ultBtn?.classList.contains('is-ready'),
          sigCx: sr ? Math.round((sr.left + sr.right) * 0.5) : 0,
          sigCy: sr ? Math.round((sr.top + sr.bottom) * 0.5) : 0
        };
      })()`);
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: mobLayout.sigCx, y: mobLayout.sigCy, id: 7 }]
      });
      await sleep(80);
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: []
      });
      await sleep(80);
      const mob = await cdp.evalExpr(`({
        sigActive: Boolean(SkillSystem.activeSignature),
        sigVariant: SkillSystem.activeSignature?.variant || null
      })`);
      if (mobLayout.overlap || !mob.sigActive || !mobLayout.ultReady) {
        failures.push(`Mobile ${mode} touch parity failed: ${JSON.stringify({ mobLayout, mob })}`);
      }
    }

    if (consoleErrors.length) failures.push('Console errors: ' + consoleErrors.join(' | '));
    if (pageErrors.length) failures.push('Page errors: ' + pageErrors.join(' | '));
    if (httpErrors.length) failures.push('HTTP errors: ' + httpErrors.join(' | '));

    console.log('[V440 REPORT]', JSON.stringify(report, null, 2));
    if (failures.length) {
      console.error('[V440 FAILURES]\n' + failures.join('\n'));
      process.exitCode = 1;
    } else {
      console.log('ALL_V440_CHECKS_PASS');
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
