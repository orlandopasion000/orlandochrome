import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import net from 'node:net';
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
  async screenshot(outPath) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  }
  close() { try { this.ws.close(); } catch {} }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run() {
  const { server, port, httpErrors } = await startStaticServer();
  const cdpPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v421-'));
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--mute-audio',
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${userDataDir}`,
    'about:blank'
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 40; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page?.webSocketDebuggerUrl) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch {}
    await sleep(150);
  }
  if (!wsUrl) throw new Error('Chrome CDP did not start');

  const cdp = new CDPClient(wsUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 2, mobile: false });
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });

  const pageErrors = [];
  const failures = [];
  cdp.on('Runtime.exceptionThrown', (p) => pageErrors.push(p.exceptionDetails?.text || 'exception'));

  const realms = [
    { key: 'dynamo', goodOut: 'v421_friendly_good_nodes_dynamo.png', fireOut: 'v421_tier7_dynamo_cannon.png', kind: 'princess_cannon' },
    { key: 'helix',  goodOut: 'v421_friendly_good_nodes_helix.png',  fireOut: 'v421_tier7_helix_laser.png',  kind: 'unicorn_laser' },
    { key: 'meteor', goodOut: 'v421_friendly_good_nodes_meteor.png', fireOut: 'v421_tier7_meteor_fire.png',   kind: 'dragon_breath' }
  ];

  // 1. Friendly Good Nodes Gallery across Dynamo, Helix & Meteor (with Tier VII hovering below)
  for (const r of realms) {
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${r.key}&tier=7` });
    for (let t = 0; t < 50; t++) {
      const ready = await cdp.evalExpr(`Boolean(window.chromeSynapseGame && window.chromeSynapseGame.getState().active)`);
      if (ready) break;
      await sleep(120);
    }
    await sleep(650);

    const gDiag = await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      st.roundBanner = null;
      st.coreAmmo = 0;
      api.setTier(7, false);
      api.setPointerX(0.5);
      api.setPointerY(0.82);
      st.particles.length = 0;

      const items = [
        { cls: 'missiles',    x: 200, y: 185, r: 40 },
        { cls: 'supercharge', x: 420, y: 185, r: 40 },
        { cls: 'shield',      x: 640, y: 185, r: 42 },
        { cls: 'cluster',     x: 860, y: 185, r: 40 },
        { cls: 'catalyst',    x: 1080, y: 185, r: 40 },
        { cls: 'chronos',     x: 280, y: 375, r: 38 },
        { cls: 'singularity', x: 520, y: 375, r: 38 },
        { cls: 'standard',    x: 760, y: 375, r: 34 },
        { cls: 'standard',    x: 980, y: 375, r: 34 }
      ];
      items.forEach((it, idx) => {
        st.particles.push({
          type: '${r.key}', nodeClass: it.cls,
          x: it.x, y: it.y, vx: 0, speed: 0.04, headR: it.r, animPhase: idx * 0.4, spine: []
        });
      });
      return { tier: st.coreTier, title: document.getElementById('cgGameTitle')?.textContent || '', count: st.particles.length };
    })()`);
    await sleep(220);
    await cdp.screenshot(path.join(ARTIFACT_DIR, r.goodOut));
    console.log(`[CHECK FriendlyGoodNodes ${r.key}]`, JSON.stringify(gDiag));
    if (gDiag.tier !== 7) failures.push(`${r.key} FriendlyGoodNodes did not reach Tier 7`);
  }

  // 2. Tier VII Strict Idle Hiding + 0-Ammo Dry Hold + Central Super-Weapon Front-Wipe Verification
  const weaponResults = [];
  for (const r of realms) {
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${r.key}&tier=7` });
    for (let t = 0; t < 50; t++) {
      const ready = await cdp.evalExpr(`Boolean(window.chromeSynapseGame && window.chromeSynapseGame.getState().active)`);
      if (ready) break;
      await sleep(120);
    }
    await sleep(550);

    await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      st.roundBanner = null;
      api.setTier(7, false);
      api.setPointerX(0.5);
      api.setPointerY(0.76);
      st.particles.length = 0;
    })()`);
    await sleep(250);

    const idleSt = await cdp.evalExpr(`(() => {
      const s = window.chromeSynapseGame.getState();
      return { tier: s.coreTier, gunDeployT: s.gunDeployT || 0 };
    })()`);
    if (idleSt.tier !== 7 || idleSt.gunDeployT > 0.02) failures.push(`${r.key} T7 idle invalid: ${JSON.stringify(idleSt)}`);

    // Dry hold with 0 ammo -> weapon must remain hidden!
    await cdp.evalExpr(`window.chromeSynapseGame.getState().coreAmmo = 0;`);
    await cdp.key('keyDown', 'KeyA', 'a', 65);
    await sleep(220);
    const dryHoldT = await cdp.evalExpr(`window.chromeSynapseGame.getState().gunDeployT || 0`);
    await cdp.key('keyUp', 'KeyA', 'a', 65);
    await sleep(100);
    if (dryHoldT > 0.02) failures.push(`${r.key} T7 dry hold deployed weapon: ${dryHoldT}`);

    // Spawn 3 bad nodes directly in front + 1 side standard good node (must stay unharmed!)
    const preScore = await cdp.evalExpr(`(() => {
      const api = window.chromeSynapseGame;
      const st = api.getState();
      const kin = api.getKinematics();
      const cx = kin.lastX || 640;
      const cy = kin.lastY || 540;
      st.particles.length = 0;
      st.coreAmmo = 250;
      const baseSc = st.score;
      const badXs = [cx - 42, cx, cx + 42];
      badXs.forEach((bx, idx) => {
        st.particles.push({
          type: '${r.key}',
          nodeClass: idx === 1 ? 'corruptor_laser' : 'volatile',
          x: bx, y: Math.max(140, cy - 260 + idx * 35),
          vx: 0, speed: 0.05, headR: 28, shotHp: 3, animPhase: idx, spine: [],
          laserState: 'idle', laserSalvosLeft: 0, laserNextReady: performance.now() + 99999
        });
      });
      // Safe good node outside firing corridor
      st.particles.push({
        type: '${r.key}', nodeClass: 'standard', x: cx + 280, y: Math.max(180, cy - 220),
        vx: 0, speed: 0.05, headR: 32, animPhase: 0.5, spine: [], _safeMarker: true
      });
      return baseSc;
    })()`);

    await cdp.key('keyDown', 'KeyA', 'a', 65);
    await sleep(420);
    const fireSt = await cdp.evalExpr(`(() => {
      const s = window.chromeSynapseGame.getState();
      const badAlive = s.particles.filter(p => ['volatile','corruptor_laser'].includes(p.nodeClass)).length;
      const safeAlive = s.particles.filter(p => p._safeMarker).length;
      const t7Shots = s.playerShots.filter(sh => sh.isTier7 && sh.t7Kind === '${r.kind}').length;
      return {
        gunDeployT: s.gunDeployT || 0,
        shots: s.playerShots.length,
        t7Shots,
        badAlive,
        safeAlive,
        scoreDelta: s.score - ${preScore},
        ammo: s.coreAmmo
      };
    })()`);
    await cdp.screenshot(path.join(ARTIFACT_DIR, r.fireOut));
    await cdp.key('keyUp', 'KeyA', 'a', 65);

    let relT = 1;
    for (let w = 0; w < 20; w++) {
      await sleep(50);
      relT = await cdp.evalExpr(`window.chromeSynapseGame.getState().gunDeployT || 0`);
      if (relT <= 0.02) break;
    }

    const resObj = { realm: r.key, idleT: idleSt.gunDeployT, dryHoldT, ...fireSt, relT };
    weaponResults.push(resObj);
    console.log(`[CHECK Tier7 Weapon ${r.key}]`, JSON.stringify(resObj));
    if (fireSt.gunDeployT < 0.95 || fireSt.shots === 0 || relT > 0.02 || fireSt.safeAlive !== 1) {
      failures.push(`${r.key} Tier7 super-weapon check failed: ${JSON.stringify(resObj)}`);
    }
    if (fireSt.badAlive >= 3 && fireSt.scoreDelta <= 0) {
      failures.push(`${r.key} Tier7 super-weapon did not damage/destroy front bad nodes: ${JSON.stringify(resObj)}`);
    }
  }

  // 3. Verify Tier VI -> Tier VII Combo Ascension & HUD Tier Pill Cycling (I -> VII -> I)
  const progCheck = await cdp.evalExpr(`(async () => {
    const api = window.chromeSynapseGame;
    api.setCombo(64, false);
    const tBefore = api.getState().coreTier;
    api.addCombo(1, true);
    const tAfter = api.getState().coreTier;
    const pill = document.getElementById('cgTierPill');
    const txtBefore = document.getElementById('cgTierVal')?.textContent || '';
    pill.click();
    const tWrapped = api.getState().coreTier;
    const txtWrapped = document.getElementById('cgTierVal')?.textContent || '';
    return { tBefore, tAfter, txtBefore, tWrapped, txtWrapped };
  })()`);
  console.log('[CHECK Tier7 Progression]', JSON.stringify(progCheck));
  if (progCheck.tBefore !== 6 || progCheck.tAfter !== 7 || progCheck.txtBefore !== 'VII' || progCheck.tWrapped !== 1) {
    failures.push('Tier VI -> Tier VII progression or HUD cycle failed: ' + JSON.stringify(progCheck));
  }

  if (pageErrors.length) failures.push('Page errors: ' + pageErrors.join(' | '));
  if (httpErrors.length) failures.push('HTTP errors: ' + httpErrors.join(' | '));

  cdp.close();
  try { chrome.kill(); } catch {}
  server.close();
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}

  console.log('=== v421 SUMMARY ===');
  console.log('Failures:', failures.length);
  for (const f of failures) console.error('FAIL:', f);
  if (failures.length > 0) process.exit(1);
  console.log('ALL v421 FRIENDLY NODES & TIER VII CHECKS PASSED!');
}

run().catch((e) => { console.error(e); process.exit(1); });
