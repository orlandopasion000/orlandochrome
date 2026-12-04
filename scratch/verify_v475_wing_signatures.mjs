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
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v475-sig-'));
  const debugPort = 9455 + Math.floor(Math.random() * 40);
  const chrome = spawn(CHROME_PATH, [
    '--headless=new',
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${userDataDir}`,
    '--window-size=1280,720',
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
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

  const consoleErrors = [];
  const pageErrors = [];
  cdp.on('Runtime.consoleAPICalled', (p) => {
    if (p.type === 'error') consoleErrors.push(p.args.map((a) => a.value || a.description).join(' '));
  });
  cdp.on('Runtime.exceptionThrown', (p) => {
    pageErrors.push(p.exceptionDetails?.text || JSON.stringify(p.exceptionDetails));
  });

  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html` });
  await sleep(1500);

  const cases = [
    { name: 'dynamo', openArg: 'realm',  tier: 9,  bossRound: 15, snapMs: 1280, file: 'v475_sig_t9_dynamo.png' },
    { name: 'dynamo', openArg: 'realm',  tier: 10, bossRound: 20, snapMs: 1560, file: 'v475_sig_t10_dynamo.png' },
    { name: 'helix',  openArg: 'helix',  tier: 9,  bossRound: 14, snapMs: 920,  file: 'v475_sig_t9_helix.png' },
    { name: 'helix',  openArg: 'helix',  tier: 10, bossRound: 18, snapMs: 1250, file: 'v475_sig_t10_helix.png' },
    { name: 'meteor', openArg: 'meteor', tier: 9,  bossRound: 13, snapMs: 1220, file: 'v475_sig_t9_meteor.png' },
    { name: 'meteor', openArg: 'meteor', tier: 10, bossRound: 17, snapMs: 1450, file: 'v475_sig_t10_meteor.png' }
  ];

  const report = [];
  for (const c of cases) {
    await cdp.evalExpr(`(() => {
      try { window.ReflexArcade.close(); } catch (_) {}
      window.ReflexArcade.open('${c.openArg}');
      window.ReflexArcade.setTier(${c.tier}, false);
      const st = window.ReflexArcade.getState();
      st.coreAmmo = 999;
      st.catcherX = 0.50;
      st.catcherY = 0.80;
      st.roundBanner = null;
      window.ReflexArcade.spawnBossForRound(${c.bossRound}, true);
      if (st.boss) {
        st.boss.x = 220;
        st.boss.y = 185;
        st.boss.phase = 'fighting';
        st.boss.maxHp = 50000;
        st.boss.hp = 50000;
      }
      const pts = [
        [90, 120], [180, 380], [340, 220], [640, 180], [640, 420],
        [920, 200], [1080, 360], [1190, 140], [260, 520], [1020, 500]
      ];
      for (const [hx, hy] of pts) {
        st.particles.push({ x: hx, y: hy, vx: 0, vy: 1, headR: 26, nodeClass: 'volatile', shotHp: 6 });
      }
      window.SkillSystem.signatureCdMs = 0;
      window.SkillSystem.activeSignature = null;
      window.SkillSystem._lastSigCastWallAt = 0;
      window.SkillSystem.castSignature(performance.now());
    })()`);

    await sleep(c.snapMs);
    await cdp.snap(c.file);

    // Wait remaining time for signature to complete so we capture full total damage
    await sleep(Math.max(400, 3050 - c.snapMs));
    const res = await cdp.evalExpr(`(() => {
      const st = window.ReflexArcade.getState();
      const remHaz = st.particles.filter(p => p && p.nodeClass === 'volatile').length;
      const summary = window.SkillSystem.lastSignatureSummary || {};
      const bossHpAfter = st.boss ? Math.round(st.boss.hp) : 0;
      return {
        variant: summary.variant || null,
        appliedBossDamage: summary.appliedBossDamage || 0,
        bossDmgPctOf50k: Math.round(((summary.appliedBossDamage || 0) / 50000) * 100),
        appliedPylonHits: summary.appliedPylonHits || 0,
        remHazards: remHaz,
        bossHpAfter
      };
    })()`);
    report.push({ realm: c.name, tier: c.tier, ...res });
  }

  // Also test Helix T10 Signature FPS Parity (60fps vs 30fps)
  const parity = await cdp.evalExpr(`(() => {
    window.ReflexArcade.open('helix');
    window.ReflexArcade.setTier(10, false);
    if (!window.chromeSynapseGame || !window.chromeSynapseGame.testT10SignatureFpsParity) return null;
    const r60 = window.chromeSynapseGame.testT10SignatureFpsParity(16.67);
    const r30 = window.chromeSynapseGame.testT10SignatureFpsParity(33.34);
    return { r60, r30, match: Boolean(r60 && r30 && r60.dealt === r30.dealt) };
  })()`);

  console.log('[WING SIGNATURE REPORT]', JSON.stringify(report, null, 2));
  console.log('[HELIX T10 SIG FPS PARITY]', JSON.stringify(parity));
  console.log('[CONSOLE ERRORS]', consoleErrors.length, consoleErrors);
  console.log('[PAGE ERRORS]', pageErrors.length, pageErrors);

  cdp.close();
  chrome.kill();
  server.close();
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_) {}
}

run().catch((err) => { console.error(err); process.exit(1); });
