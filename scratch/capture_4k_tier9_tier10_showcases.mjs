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
  '.json': 'application/json',
  '.svg': 'image/svg+xml'
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const parsed = new URL(req.url || '/', 'http://127.0.0.1');
      if (req.method === 'POST' && parsed.pathname === '/save') {
        const fname = path.basename(parsed.searchParams.get('file') || 'out.png');
        const target = path.join(ARTIFACT_DIR, fname);
        const chunks = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', () => {
          fs.writeFileSync(target, Buffer.concat(chunks));
          res.writeHead(200, { 'Content-Type': 'text/plain' });
          res.end('OK');
        });
        return;
      }
      const urlPath = parsed.pathname;
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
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
  close() { try { this.ws.close(); } catch (_) {} }
}

async function run() {
  const { server, port } = await startStaticServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-4k-capture-'));
  const debugPort = 9344 + Math.floor(Math.random() * 40);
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
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width: 1920,
    height: 1080,
    deviceScaleFactor: 1,
    mobile: false
  });

  const consoleErrors = [];
  const pageErrors = [];
  cdp.on('Runtime.consoleAPICalled', (p) => {
    if (p.type === 'error') consoleErrors.push(p.args.map((a) => a.value || a.description).join(' '));
  });
  cdp.on('Runtime.exceptionThrown', (p) => {
    pageErrors.push(p.exceptionDetails?.text || JSON.stringify(p.exceptionDetails));
  });

  const url = `http://127.0.0.1:${port}/index.html`;
  await cdp.send('Page.navigate', { url });
  await sleep(1800);

  // Force true 4K canvas DPR (1920x1080 * 2 = 3840x2160 native pixels!)
  await cdp.evalExpr(`window.__OC_FORCE_4K_DPR__ = 2;`);

  // Verify all 20 improved boss sprites loaded cleanly!
  const bossLoadCheck = await cdp.evalExpr(`(async () => {
    const specs = window.ReflexArcade.getAllBossSpecs('dynamo');
    const results = [];
    for (const sp of specs) {
      const ok = await new Promise((resolve) => {
        const im = new Image();
        im.onload = () => resolve({ id: sp.bossId, w: im.naturalWidth, h: im.naturalHeight, ok: im.naturalWidth > 0 });
        im.onerror = () => resolve({ id: sp.bossId, w: 0, h: 0, ok: false });
        im.src = sp.spriteFile;
      });
      results.push(ok);
    }
    return { count: results.length, allOk: results.every(r => r.ok), failed: results.filter(r => !r.ok) };
  })()`);
  console.log('[BOSS LOAD CHECK]', JSON.stringify(bossLoadCheck));

  const showcases = [
    { game: 'dynamo', arc: 'realm',  tier: 9,  bossRound: 14, ultDelayMs: 680 },
    { game: 'dynamo', arc: 'realm',  tier: 10, bossRound: 20, ultDelayMs: 720 },
    { game: 'helix',  arc: 'helix',  tier: 9,  bossRound: 15, ultDelayMs: 680 },
    { game: 'helix',  arc: 'helix',  tier: 10, bossRound: 18, ultDelayMs: 720 },
    { game: 'meteor', arc: 'meteor', tier: 9,  bossRound: 10, ultDelayMs: 620 },
    { game: 'meteor', arc: 'meteor', tier: 10, bossRound: 13, ultDelayMs: 560 }
  ];

  async function capturePng4K(outFile, hudOutFile, label) {
    await cdp.evalExpr(`(() => { const st = window.ReflexArcade.getState(); if (st) st.globalScreenShake = 0; window.__OC_CAPTURE_FREEZE__ = true; })()`);
    await sleep(120);
    const fname = path.basename(outFile);
    console.log(`[STEP] Capturing native 4K canvas + HUD for ${label}...`);
    const sz = await cdp.evalExpr(`(async () => {
      const c = document.getElementById('cgCanvasReflex');
      const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
      const resp = await fetch('/save?file=' + encodeURIComponent('${fname}'), { method: 'POST', body: blob });
      return { w: c.width, h: c.height, bytes: blob.size, status: resp.status };
    })()`);
    const { data: hudB64 } = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true }, 15000);
    fs.writeFileSync(hudOutFile, Buffer.from(hudB64, 'base64'));
    console.log(`[OK] Saved 4K canvas ${fname}:`, JSON.stringify(sz));
    await cdp.evalExpr(`window.__OC_CAPTURE_FREEZE__ = false;`);
  }

  const captured = [];
  for (const sc of showcases) {
    console.log(`[STEP] Opening ${sc.game} T${sc.tier}...`);
    await cdp.evalExpr(`(() => {
      try { window.ReflexArcade.close(); } catch (_) {}
      window.__OC_FORCE_4K_DPR__ = 2;
      window.ReflexArcade.open('${sc.arc}');
      window.dispatchEvent(new Event('resize'));
    })()`);
    await sleep(500);

    // Click Start/Play button if start overlay is showing
    await cdp.evalExpr(`(() => {
      const ov = document.getElementById('cgScreenOverlay');
      if (ov && getComputedStyle(ov).display !== 'none') {
        const btn = document.getElementById('cgStartBtn') || ov.querySelector('button');
        if (btn) btn.click();
      }
    })()`);
    await sleep(500);

    // Configure exact Tier, center player, spawn upgraded 4K boss, refill ammo/ult
    const info = await cdp.evalExpr(`(() => {
      window.__OC_FORCE_4K_DPR__ = 2;
      window.dispatchEvent(new Event('resize'));
      window.ReflexArcade.setTier(${sc.tier}, false);
      if (window.chromeSynapseGame && window.chromeSynapseGame.skipTier10Reveal) {
        window.chromeSynapseGame.skipTier10Reveal();
      }
      const st = window.ReflexArcade.getState();
      st.catcherX = 0.50;
      st.catcherY = 0.78;
      st.gunAmmo = 999;
      st.score = ${sc.tier === 10 ? 185400 : 94200};
      st.shields = 3;
      st.postEvolutionStasisUntil = 0;
      const boss = window.ReflexArcade.spawnBossForRound(${sc.bossRound}, true);
      if (boss) {
        boss.phase = 'fighting';
        boss.x = 1920 * 0.50;
        boss.y = 215;
        boss.targetY = 215;
        boss.hp = Math.max(boss.hp, 60000);
        boss.maxHp = Math.max(boss.maxHp, 60000);
      }
      return {
        canvasW: document.getElementById('cgCanvasReflex')?.width,
        canvasH: document.getElementById('cgCanvasReflex')?.height,
        tier: st.coreTier,
        bossName: boss ? boss.name : null
      };
    })()`);
    console.log(`[STEP] Ready ${sc.game} T${sc.tier}:`, JSON.stringify(info));
    await sleep(300);

    // 1. Capture Improved Weapon Firing [A] at native 4K
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 });
    await sleep(540);
    const wepFile = path.join(ARTIFACT_DIR, `raw_4k_${sc.game}_t${sc.tier}_weapon_canvas.png`);
    const wepHud = path.join(ARTIFACT_DIR, `raw_4k_${sc.game}_t${sc.tier}_weapon_hud.png`);
    await capturePng4K(wepFile, wepHud, `weapon ${sc.game} T${sc.tier}`);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65 });
    await sleep(220);

    // Re-center boss right before Ultimate so the Supernova Pillar hits cleanly!
    await cdp.evalExpr(`(() => {
      const st = window.ReflexArcade.getState();
      st.catcherX = 0.50;
      st.gunAmmo = 999;
      if (st.boss) {
        st.boss.x = 1920 * 0.50;
        st.boss.y = 215;
        st.boss.targetY = 215;
        st.boss.hp = Math.max(st.boss.hp, 60000);
      }
    })()`);
    await sleep(80);

    // 2. Trigger pure Ultimate [D] -> poll until peak 'fire' phase -> capture peak Supernova Ultimate at native 4K
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
    await sleep(80);
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'd', code: 'KeyD', windowsVirtualKeyCode: 68 });
    let novaStat = null;
    const targetAfterCharge = (sc.game === 'meteor') ? 190 : 320;
    for (let wi = 0; wi < 80; wi++) {
      novaStat = await cdp.evalExpr(`window.ReflexArcade.getNovaStatus()`);
      if (novaStat && novaStat.phase === 'fire' && novaStat.elapsed >= novaStat.chargeMs + targetAfterCharge) break;
      await sleep(70);
    }
    console.log(`[STEP] Peak Ultimate phase for ${sc.game} T${sc.tier}:`, JSON.stringify(novaStat));
    const ultFile = path.join(ARTIFACT_DIR, `raw_4k_${sc.game}_t${sc.tier}_ultimate_canvas.png`);
    const ultHud = path.join(ARTIFACT_DIR, `raw_4k_${sc.game}_t${sc.tier}_ultimate_hud.png`);
    await capturePng4K(ultFile, ultHud, `ultimate ${sc.game} T${sc.tier}`);
    await sleep(180);

    captured.push({ game: sc.game, tier: sc.tier, bossRound: sc.bossRound, wepFile, ultFile });
    console.log(`[CAPTURED 4K] ${sc.game.toUpperCase()} T${sc.tier} (vs R${sc.bossRound} boss)`);
  }

  console.log('[SUMMARY]', JSON.stringify({
    ok: bossLoadCheck.allOk && consoleErrors.length === 0 && pageErrors.length === 0,
    bossCount: bossLoadCheck.count,
    capturedCount: captured.length,
    consoleErrors,
    pageErrors
  }, null, 2));

  cdp.close();
  chrome.kill();
  server.close();
  try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_) {}
  if (!bossLoadCheck.allOk || consoleErrors.length > 0 || pageErrors.length > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
