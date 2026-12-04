import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { spawn } from 'node:child_process';

const ROOT_DIR = path.resolve('C:/Users/Orlando/.gemini/antigravity/scratch/chrome-taskbar-command-center');
const ARTIFACT_DIR = 'C:/Users/Orlando/.gemini/antigravity/brain/15adc93a-4633-48b3-91ab-72d7cbd3f039';
const CHROME_PATH = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.json': 'application/json',
  '.svg': 'image/svg+xml'
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const parsed = new URL(req.url || '/', 'http://127.0.0.1');
      const rel = parsed.pathname === '/' ? 'index.html' : parsed.pathname.replace(/^\/+/, '');
      const fullPath = path.join(ROOT_DIR, rel);
      if (!fullPath.startsWith(ROOT_DIR) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        res.writeHead(404); res.end('Not found'); return;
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
  send(method, params = {}, timeoutMs = 20000) {
    return new Promise((res, rej) => {
      const id = this.id++;
      const timer = setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          rej(new Error(`CDP timeout (${timeoutMs}ms) on ${method}`));
        }
      }, timeoutMs);
      this.pending.set(id, {
        res: (v) => { clearTimeout(timer); res(v); },
        rej: (e) => { clearTimeout(timer); rej(e); }
      });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async evalExpr(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('Eval error: ' + JSON.stringify(r.exceptionDetails));
    return r.result ? r.result.value : undefined;
  }
  async snap(outFile) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true }, 15000);
    fs.writeFileSync(path.join(ARTIFACT_DIR, outFile), Buffer.from(data, 'base64'));
  }
  close() { try { this.ws.close(); } catch (_) {} }
}

async function run() {
  const { server, port } = await startStaticServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v473-qa-'));
  const debugPort = 9410 + Math.floor(Math.random() * 40);
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    '--window-size=1920,1080',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--autoplay-policy=no-user-gesture-required',
    'about:blank'
  ], { stdio: 'ignore' });

  let wsUrl = null;
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
      if (page) { wsUrl = page.webSocketDebuggerUrl; break; }
    } catch (_) {}
    await sleep(150);
  }
  if (!wsUrl) throw new Error('Chrome CDP did not start');

  const cdp = new CDPClient(wsUrl);
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');

  const consoleErrors = [];
  const pageErrors = [];
  cdp.on('Runtime.consoleAPICalled', (p) => {
    if (p.type === 'error') consoleErrors.push(p.args.map((a) => a.value || a.description).join(' '));
  });
  cdp.on('Runtime.exceptionThrown', (p) => {
    pageErrors.push(p.exceptionDetails?.text || JSON.stringify(p.exceptionDetails));
  });

  // === PART 1: GAME OVER OVERLAY RESPONSIVE + EASY-CLOSE TESTS ===
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?test_gameover=1` });
  await sleep(1500);

  async function triggerGameOver() {
    await cdp.evalExpr(`(() => {
      try { window.ReflexArcade.close(); } catch (_) {}
      window.ReflexArcade.open('realm');
      const st = window.ReflexArcade.getState();
      if (st) st._testedGameOver = false;
    })()`);
    // Wait for ?test_gameover=1 timer (~950ms) to open Game Over overlay
    for (let i = 0; i < 30; i++) {
      const visible = await cdp.evalExpr(`(() => {
        const ov = document.getElementById('cgScreenOverlay');
        return Boolean(ov && getComputedStyle(ov).display === 'flex');
      })()`);
      if (visible) break;
      await sleep(120);
    }
    await sleep(320);
  }

  await triggerGameOver();

  const viewports = [
    { name: 'desktop', width: 1920, height: 1080, mobile: false, file: 'v473_go_desktop.png' },
    { name: 'laptop', width: 1280, height: 720, mobile: false, file: 'v473_go_laptop.png' },
    { name: 'mobile_portrait', width: 393, height: 852, mobile: true, file: 'v473_go_mobile_portrait.png' },
    { name: 'mobile_landscape', width: 844, height: 390, mobile: true, file: 'v473_go_mobile_landscape.png' }
  ];

  const goReport = [];
  for (const vp of viewports) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile
    });
    await cdp.evalExpr(`window.dispatchEvent(new Event('resize'));`);
    await sleep(250);
    const metrics = await cdp.evalExpr(`(() => {
      const ov = document.getElementById('cgScreenOverlay');
      const card = document.getElementById('cgScreenCard');
      const xBtn = document.getElementById('cgScreenCloseBtn');
      const cta = document.getElementById('cgBtnStartAction');
      const inp = document.getElementById('cgGoCallsignInput');
      const ovR = ov.getBoundingClientRect();
      const cR = card.getBoundingClientRect();
      const xR = xBtn.getBoundingClientRect();
      const ctaR = cta.getBoundingClientRect();
      const inpR = inp.getBoundingClientRect();
      return {
        vw: window.innerWidth, vh: window.innerHeight,
        ovRect: { top: Math.round(ovR.top), bottom: Math.round(ovR.bottom), h: Math.round(ovR.height) },
        cardRect: { left: Math.round(cR.left), top: Math.round(cR.top), right: Math.round(cR.right), bottom: Math.round(cR.bottom), w: Math.round(cR.width), h: Math.round(cR.height) },
        cardScrollH: card.scrollHeight, cardClientH: card.clientHeight,
        cardScrollW: card.scrollWidth, cardClientW: card.clientWidth,
        xBtnVisible: xR.width >= 24 && xR.height >= 24 && xR.top >= ovR.top - 2 && xR.right <= window.innerWidth + 2,
        ctaInCard: ctaR.height >= 30 && ctaR.bottom <= cR.bottom + 2,
        inpInCard: inpR.height >= 20 && inpR.right <= cR.right + 2,
        fitsHeightNoScroll: card.scrollHeight <= card.clientHeight + 4,
        noHorizOverflow: card.scrollWidth <= card.clientWidth + 4
      };
    })()`);
    await cdp.snap(vp.file);
    goReport.push({ vp: vp.name, ...metrics });
  }
  console.log('[GAME OVER VIEWPORT REPORT]', JSON.stringify(goReport, null, 2));

  // Functional Close & Callsign Input Tests at Laptop 1280x720
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await sleep(150);

  // Test 1: Typing 'R' and 'Z' in callsign input does NOT restart or leave Game Over, and Save works!
  const callsignRes = await cdp.evalExpr(`(() => {
    const inp = document.getElementById('cgGoCallsignInput');
    const saveBtn = document.getElementById('cgGoSaveScoreBtn');
    inp.focus();
    inp.value = 'ORLANDO Z';
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', code: 'KeyR', bubbles: true }));
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', bubbles: true }));
    const stillGameOver = document.getElementById('cgScreenOverlay').style.display === 'flex';
    saveBtn.click();
    const statusTxt = document.getElementById('cgGoSaveStatus').textContent;
    inp.blur();
    return { stillGameOver, statusTxt, btnTxt: saveBtn.textContent };
  })()`);
  console.log('[CALLSIGN INPUT TEST]', JSON.stringify(callsignRes));

  // Test 2: Click top-right X button (#cgScreenCloseBtn) closes Game Over & Modal cleanly
  const closeXRes = await cdp.evalExpr(`(() => {
    document.getElementById('cgScreenCloseBtn').click();
    const modal = document.getElementById('chromeGameModal');
    const ov = document.getElementById('cgScreenOverlay');
    return { modalActive: modal.classList.contains('active'), modalDisplay: modal.style.display, ovDisplay: ov.style.display };
  })()`);
  console.log('[CLOSE X TEST]', JSON.stringify(closeXRes));

  // Test 3: Re-trigger Game Over -> Click Backdrop outside #cgScreenCard closes cleanly!
  await triggerGameOver();
  const backdropRes = await cdp.evalExpr(`(() => {
    const ov = document.getElementById('cgScreenOverlay');
    const ovR = ov.getBoundingClientRect();
    const elAtCorner = document.elementFromPoint(ovR.left + 8, ovR.top + 8);
    elAtCorner.click();
    const modal = document.getElementById('chromeGameModal');
    return { hitId: elAtCorner ? elAtCorner.id : null, modalActive: modal.classList.contains('active'), modalDisplay: modal.style.display };
  })()`);
  console.log('[BACKDROP CLICK TEST]', JSON.stringify(backdropRes));

  // Test 4: Re-trigger Game Over -> Press Escape closes cleanly!
  await triggerGameOver();
  const escRes = await cdp.evalExpr(`(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true }));
    const modal = document.getElementById('chromeGameModal');
    return { modalActive: modal.classList.contains('active'), modalDisplay: modal.style.display };
  })()`);
  console.log('[ESCAPE CLOSE TEST]', JSON.stringify(escRes));

  // === PART 2: TIER X OMEGA WEAPON FIRING & FULL-ARENA ULTIMATE DESTRUCTION QA ===
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });
  await sleep(1400);

  const realms = [
    { name: 'dynamo', openArg: 'realm', bossRound: 20 },
    { name: 'helix', openArg: 'helix', bossRound: 18 },
    { name: 'meteor', openArg: 'meteor', bossRound: 17 }
  ];

  const t10Report = [];
  for (const r of realms) {
    await cdp.evalExpr(`(() => {
      try { window.ReflexArcade.close(); } catch (_) {}
      window.ReflexArcade.open('${r.openArg}');
      window.ReflexArcade.setTier(10, false);
      const st = window.ReflexArcade.getState();
      st.coreAmmo = 999;
      st.catcherX = 0.50;
      st.catcherY = 0.84;
      window.ReflexArcade.spawnBossForRound(${r.bossRound}, true);
      if (st.boss) {
        st.boss.x = 640;
        st.boss.y = 175;
        st.boss.phase = 'fighting';
      }
      // Hold primary weapon firing [A]
      st.pointerFiring = true;
    })()`);
    await sleep(550);
    const weaponMetrics = await cdp.evalExpr(`(() => {
      const st = window.ReflexArcade.getState();
      return {
        tier: st.coreTier,
        shotsCount: st.playerShots ? st.playerShots.length : 0,
        minShotX: st.playerShots && st.playerShots.length ? Math.round(Math.min(...st.playerShots.map(s => s.x))) : 0,
        maxShotX: st.playerShots && st.playerShots.length ? Math.round(Math.max(...st.playerShots.map(s => s.x))) : 0,
        bossHpAfterFire: st.boss ? Math.round(st.boss.hp) : -1,
        bossMaxHp: st.boss ? Math.round(st.boss.maxHp) : -1
      };
    })()`);
    await cdp.snap(`v473_t10_weapon_${r.name}.png`);

    // Now place boss FAR LEFT EDGE (x = 180) + scatter hazards across ALL 4 quadrants, stop gun, fire [D] Ultimate!
    const ultPre = await cdp.evalExpr(`(() => {
      const st = window.ReflexArcade.getState();
      st.pointerFiring = false;
      st.playerShots.length = 0;
      window.ReflexArcade.spawnBossForRound(${r.bossRound}, true);
      st.boss.x = 180;
      st.boss.y = 185;
      st.boss.phase = 'fighting';
      st.boss.vx = 0;
      const preHp = st.boss.hp;
      // Scatter 10 hostile hazards across far-left, center, far-right, top & bottom!
      const pts = [
        [90, 120], [180, 380], [340, 220], [640, 180], [640, 420],
        [920, 200], [1080, 360], [1190, 140], [260, 520], [1020, 500]
      ];
      for (const [hx, hy] of pts) {
        st.particles.push({ x: hx, y: hy, vx: 0, vy: 1, headR: 26, nodeClass: 'volatile', shotHp: 6 });
      }
      window.SkillSystem.ultCdMs = 0;
      window.SkillSystem.activeNova = null;
      const castRes = window.SkillSystem.castCalderaNova(performance.now());
      return { preHp, castRes };
    })()`);
    // Wait ~950ms into peak apocalypse visual climax, snap, then wait till end of ult
    await sleep(950);
    await cdp.snap(`v473_t10_ult_${r.name}.png`);
    const ultMid = await cdp.evalExpr(`(() => {
      const st = window.ReflexArcade.getState();
      const nv = window.SkillSystem.activeNova;
      const remHaz = st.particles.filter(p => p && p.nodeClass === 'volatile').length;
      const curHp = st.boss ? Math.round(st.boss.hp) : 0;
      const maxHp = st.boss ? Math.round(st.boss.maxHp) : 0;
      return {
        remHazards: remHaz,
        bossHpMid: curHp,
        bossMaxHp: maxHp,
        bossDmgPctMid: maxHp > 0 ? Math.round(((maxHp - curHp) / maxHp) * 100) : 0,
        appliedBossDamage: nv ? nv.appliedBossDamage : -1,
        ticksApplied: nv ? nv.ticksApplied : -1
      };
    })()`);

    // Check FPS parity (60fps vs 30fps)
    const parity = await cdp.evalExpr(`(() => {
      if (!window.chromeSynapseGame || !window.chromeSynapseGame.testT10FpsParity) return null;
      const d60 = window.chromeSynapseGame.testT10FpsParity(16.67);
      const d30 = window.chromeSynapseGame.testT10FpsParity(33.34);
      return { d60, d30, match: d60 === d30 };
    })()`);

    t10Report.push({ realm: r.name, weaponMetrics, ultPreHp: ultPre.preHp, ultMid, parity });
  }
  console.log('[TIER X OMEGA REPORT]', JSON.stringify(t10Report, null, 2));
  console.log('[CONSOLE ERRORS]', consoleErrors.length, consoleErrors);
  console.log('[PAGE ERRORS]', pageErrors.length, pageErrors);

  cdp.close();
  chrome.kill();
  server.close();
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_) {}
}

run().catch((err) => { console.error(err); process.exit(1); });
