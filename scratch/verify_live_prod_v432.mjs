import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import { spawn } from 'node:child_process';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PROD_URL = 'https://orlandopasion000.github.io/orlandochrome/';

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => { const p = srv.address().port; srv.close(() => resolve(p)); });
    srv.on('error', reject);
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
    await new Promise((res, rej) => { this.ws.addEventListener('open', res, { once: true }); this.ws.addEventListener('error', rej, { once: true }); });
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

async function run() {
  const cdpPort = await getFreePort();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-prod-v432-'));
  const chrome = spawn(CHROME_PATH, [
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${userDataDir}`,
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=1280,800',
    PROD_URL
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
  if (!wsUrl) throw new Error('CDP connect failed');

  const cdp = new CDPClient(wsUrl);
  await cdp.connect();
  const consoleErrors = [];
  const pageErrors = [];
  cdp.on('Runtime.consoleAPICalled', (p) => { if (p.type === 'error') consoleErrors.push(JSON.stringify(p.args)); });
  cdp.on('Runtime.exceptionThrown', (p) => { pageErrors.push(JSON.stringify(p.exceptionDetails)); });
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  try {
    const failures = [];
    for (const mode of ['dynamo', 'helix', 'meteor']) {
      await cdp.send('Page.navigate', { url: `${PROD_URL}?arcade=${mode}&tier=8&cb=${Date.now()}` });
      for (let i = 0; i < 60; i++) {
        const ok = await cdp.evalExpr(`Boolean(window.chromeSynapseGame && window.chromeSynapseGame.getState().active && LayeredT4Assets.coreT9Body['${mode}']?.complete && LayeredT4Assets.coreT9Showcase['${mode}']?.complete && LayeredT4Assets.coreT8Body['${mode}']?.complete)`);
        if (ok) break;
        await sleep(150);
      }
      await sleep(350);

      const res = await cdp.evalExpr(`(() => {
        const api = window.chromeSynapseGame;
        const dbVer = (typeof CoreGeometryDB !== 'undefined' && CoreGeometryDB.data) ? CoreGeometryDB.data.version : null;
        api.setCombo(499, false);
        const t119 = api.getState().coreTier;
        api.setCombo(500, false);
        const t120 = api.getState().coreTier;
        api.setCombo(700, false);
        const t210 = api.getState().coreTier;
        const kinIdle = api.getKinematics().weaponVisualT;
        let t8HandsOk = true;
        if ('${mode}' === 'dynamo') {
          const cv8 = document.createElement('canvas'); cv8.width = 1024; cv8.height = 682;
          const ctx8 = cv8.getContext('2d'); ctx8.drawImage(LayeredT4Assets.coreT8Body.dynamo, 0, 0);
          const countHand = (x0) => {
            const d = ctx8.getImageData(x0, 175, 50, 50).data;
            let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 128) n++;
            return n;
          };
          t8HandsOk = (countHand(412) >= 700 && countHand(562) >= 700);
        }
        return {
          dbVer, t119, t120, t210, kinIdle, t8HandsOk,
          t9BodyW: LayeredT4Assets.coreT9Body['${mode}'].naturalWidth,
          t9ShowW: LayeredT4Assets.coreT9Showcase['${mode}'].naturalWidth,
          t9GunsW: LayeredT4Assets.coreT9Guns['${mode}'].naturalWidth
        };
      })()`);

      await cdp.evalExpr(`window.chromeSynapseGame.getState().coreAmmo = 999;`);
      await cdp.key('keyDown', 'KeyA', 'a', 65);
      await sleep(700);
      const fireVis = await cdp.evalExpr(`window.chromeSynapseGame.getKinematics().weaponVisualT`);
      await cdp.key('keyUp', 'KeyA', 'a', 65);
      await sleep(800);
      const relVis = await cdp.evalExpr(`window.chromeSynapseGame.getKinematics().weaponVisualT`);

      console.log(`[LIVE PROD ${mode.toUpperCase()}]`, JSON.stringify({ ...res, fireVis, relVis }));
      const expectedT210 = 10;
      if (res.dbVer !== 'arcade452_sovereign_final') failures.push(`${mode}: wrong live DB version=${res.dbVer}`);
      if (res.t119 !== 8 || res.t120 !== 9 || res.t210 !== expectedT210) failures.push(`${mode}: combo 119/120/210 failed (${res.t119}/${res.t120}/${res.t210})`);
      if (!res.t8HandsOk || !res.t9BodyW || !res.t9ShowW || !res.t9GunsW) failures.push(`${mode}: live assets invalid`);
      if (!(res.kinIdle < 0.05 && fireVis > 0.50 && relVis < 0.08)) failures.push(`${mode}: live spring failed idle=${res.kinIdle} fire=${fireVis} rel=${relVis}`);
    }
    if (consoleErrors.length) failures.push('Console errors: ' + consoleErrors.join(' | '));
    if (pageErrors.length) failures.push('Page errors: ' + pageErrors.join(' | '));
    console.log('[LIVE PROD SUMMARY]', JSON.stringify({ ok: failures.length === 0, failures }, null, 2));
    if (failures.length > 0) process.exitCode = 1;
  } finally {
    try { chrome.kill('SIGKILL'); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((e) => { console.error(e); process.exit(1); });
