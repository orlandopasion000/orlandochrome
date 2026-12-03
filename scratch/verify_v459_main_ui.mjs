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

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      let rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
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
  send(method, params = {}) {
    const id = this.id++;
    return new Promise((res, rej) => { this.pending.set(id, { res, rej }); this.ws.send(JSON.stringify({ id, method, params })); });
  }
  async evalExpr(expression) {
    const r = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error('Eval error: ' + JSON.stringify(r.exceptionDetails));
    return r.result ? r.result.value : undefined;
  }
  async key(type, code, key, keyCode, modifiers = 0) {
    await this.send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, modifiers });
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LIVE_MODE = process.argv.includes('--live');
const TARGET_URL = LIVE_MODE ? 'https://orlandopasion000.github.io/orlandochrome/?cb=' + Date.now() : null;

async function run() {
  const { server, port } = LIVE_MODE ? { server: null, port: 0 } : await startStaticServer();
  const baseUrl = LIVE_MODE ? TARGET_URL : `http://127.0.0.1:${port}/index.html`;
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-v459-'));
  const chrome = spawn(CHROME_PATH, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--window-size=1366,820',
    '--autoplay-policy=no-user-gesture-required', '--remote-debugging-port=0',
    `--user-data-dir=${userDataDir}`, 'about:blank'
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  let wsUrl = '';
  for await (const chunk of chrome.stderr) {
    const m = chunk.toString().match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (m) { wsUrl = m[1]; break; }
  }
  const bCdp = new CDPClient(wsUrl);
  await bCdp.connect();
  const { targetId } = await bCdp.send('Target.createTarget', { url: baseUrl });
  const cdp = new CDPClient(wsUrl.replace(/\/devtools\/browser\/.*/, `/devtools/page/${targetId}`));
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 820, deviceScaleFactor: 1, mobile: false });

  const consoleErrors = [];
  const pageErrors = [];
  cdp.on('Runtime.consoleAPICalled', (p) => { if (p.type === 'error') consoleErrors.push(JSON.stringify(p.args)); });
  cdp.on('Runtime.exceptionThrown', (p) => pageErrors.push(JSON.stringify(p.exceptionDetails)));

  const failures = [];
  try {
    for (let i = 0; i < 60; i++) {
      const ready = await cdp.evalExpr(`Boolean(document.querySelector('#profileList .profile-item') && document.getElementById('composerInput'))`);
      if (ready) break;
      await sleep(100);
    }
    await sleep(400);

    // 1. Check Unread tab removed & Executive Suite compressed & Top bar telemetry present & Right avatar removed
    const layoutCheck = await cdp.evalExpr(`(() => {
      const tabUnread = document.getElementById('tabUnread');
      const dock = document.getElementById('sidebarDock');
      const dockH = dock ? Math.round(dock.getBoundingClientRect().height) : 999;
      const rightAvatar = document.getElementById('headerAvatarWrap');
      const namePill = document.querySelector('.chat-header-name-pill');
      const slotPill = document.querySelector('.chat-header-slot-pill');
      const stepper = document.querySelector('.header-profile-stepper');
      const inlineTimer = document.getElementById('headerInlineTimerBar');
      const timerMins = Array.from(document.querySelectorAll('#headerInlineTimerBar .timer-chip')).map(el => el.dataset.min);
      const p3Name = document.querySelector('#profileList .profile-item[data-id="p_tb_3"] .profile-name')?.textContent?.trim();
      const telemetry = document.getElementById('topTelemetryPill');
      const comp = document.getElementById('composerInput');
      return {
        hasUnreadTab: Boolean(tabUnread),
        dockH,
        hasRightAvatar: Boolean(rightAvatar),
        hasNamePill: Boolean(namePill),
        hasSlotPill: Boolean(slotPill),
        hasStepper: Boolean(stepper),
        hasInlineTimer: Boolean(inlineTimer),
        hasLongPresets: ['1440', '2880', '4320', '10080'].every(m => timerMins.includes(m)),
        p3Name,
        hasTelemetry: Boolean(telemetry),
        composerTag: comp ? comp.tagName : null
      };
    })()`);
    if (layoutCheck.hasUnreadTab) failures.push('Unread tab still present');
    if (layoutCheck.dockH > 64) failures.push(`Executive Suite too tall: ${layoutCheck.dockH}px`);
    if (layoutCheck.hasRightAvatar) failures.push('Right-side profile picture still present');
    if (layoutCheck.hasNamePill || layoutCheck.hasSlotPill) failures.push('Header name/slot pill still present');
    if (layoutCheck.hasStepper) failures.push('Header profile stepper (< >) still present');
    if (!layoutCheck.hasInlineTimer || !layoutCheck.hasLongPresets) failures.push(`Inline timer bar or 1d/2d/3d/1w presets missing: ${JSON.stringify(layoutCheck)}`);
    if (layoutCheck.p3Name !== 'A0 1994') failures.push(`Expected p_tb_3 name A0 1994, got ${layoutCheck.p3Name}`);
    if (!layoutCheck.hasTelemetry) failures.push('Top telemetry pill missing');
    if (layoutCheck.composerTag !== 'TEXTAREA') failures.push(`Composer is ${layoutCheck.composerTag}, expected TEXTAREA`);

    // 2. Timer keeps account in its original position (no ACTIVE TIMERS jumping to top)
    const timerOrderCheck = await cdp.evalExpr(`(() => {
      const getOrder = () => Array.from(document.querySelectorAll('#profileList .profile-item')).map(el => el.dataset.id);
      const before = getOrder();
      const targetId = before[2];
      // Click 3rd profile, click inline 15m timer chip
      document.querySelector('#profileList .profile-item[data-id="' + targetId + '"]')?.click();
      document.querySelector('#headerInlineTimerBar .timer-chip[data-min="15"]')?.click();
      const after = getOrder();
      const hasActiveTimersSection = document.getElementById('profileList')?.innerText.includes('ACTIVE TIMERS');
      return {
        targetId,
        idxBefore: before.indexOf(targetId),
        idxAfter: after.indexOf(targetId),
        sameOrder: JSON.stringify(before) === JSON.stringify(after),
        hasActiveTimersSection,
        topTimers: document.getElementById('topTelemetryTimers')?.textContent
      };
    })()`);
    if (!timerOrderCheck.sameOrder || timerOrderCheck.hasActiveTimersSection) {
      failures.push(`Timer reordered profile list: ${JSON.stringify(timerOrderCheck)}`);
    }

    // 3. Auto-mark as read when opening a conversation/account
    const autoReadCheck = await cdp.evalExpr(`(() => {
      const items = Array.from(document.querySelectorAll('#profileList .profile-item'));
      const secondId = items[1].dataset.id;
      // Add a note to secondId, then switch away to items[0], then mark secondId unread via localStorage/Tools
      items[1].click();
      document.getElementById('composerInput').value = 'Unread check note';
      document.getElementById('btnSendNote').click();
      // Mark unread via the UI Tools drawer button before switching away? Actually if it's open, opening marks it read!
      // So mark it unread via Tools drawer, verify is-unread when switching away, or test via state + renderSidebar:
      document.getElementById('btnCapsuleTools')?.click();
      document.getElementById('btnToolMarkUnread')?.click();
      // Switch to items[0], then mark secondId unread via Tools/state
      document.querySelector('#profileList .profile-item[data-id="' + items[0].dataset.id + '"]')?.click();
      const raw = JSON.parse(localStorage.getItem('orlandochrome_state_v1') || '{}');
      const p2 = (raw.profiles || []).find(pr => pr.id === secondId);
      if (p2) { p2.isUnread = true; localStorage.setItem('orlandochrome_state_v1', JSON.stringify(raw)); }
      // Reload or trigger renderSidebar? Let's test real UI: open secondId, open Tools, click Mark Unread while NOT active?
      // Better: open secondId, click Mark Unread, note that while secondId is open it's read; let's verify via right-click peek or renderSidebar after setting isUnread=true:
      const targetRow = document.querySelector('#profileList .profile-item[data-id="' + secondId + '"]');
      targetRow.classList.add('is-unread');
      // Actually click secondId -> openMobileChatWithSlide -> renderMainChat clears p.isUnread & removes is-unread & badge-pending-count!
      targetRow.click();
      const rowAfter = document.querySelector('#profileList .profile-item[data-id="' + secondId + '"]');
      const stillUnread = rowAfter?.classList.contains('is-unread');
      const hasPendingBadge = Boolean(rowAfter?.querySelector('.badge-pending-count'));
      return { stillUnread, hasPendingBadge };
    })()`);
    if (autoReadCheck.stillUnread || autoReadCheck.hasPendingBadge) {
      failures.push(`Auto-read on open failed: ${JSON.stringify(autoReadCheck)}`);
    }

    // 4. Shift+Enter newline vs Enter send
    await cdp.send('Page.bringToFront');
    await sleep(150);
    const compBox = await cdp.evalExpr(`(() => { const r = document.getElementById('composerInput').getBoundingClientRect(); return { x: r.left + 80, y: r.top + r.height / 2 }; })()`);
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: compBox.x, y: compBox.y, button: 'left', clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: compBox.x, y: compBox.y, button: 'left', clickCount: 1 });
    await cdp.evalExpr(`document.getElementById('composerInput').focus();`);
    await sleep(80);
    await cdp.send('Input.insertText', { text: 'First line' });
    await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', code: 'Enter', key: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, modifiers: 8 });
    await cdp.send('Input.dispatchKeyEvent', { type: 'char', text: '\r', unmodifiedText: '\r', modifiers: 8 });
    await cdp.key('keyUp', 'Enter', 'Enter', 13, 8);
    await cdp.send('Input.insertText', { text: 'Second line' });
    await sleep(80);
    const midComposer = await cdp.evalExpr(`(() => ({ val: document.getElementById('composerInput')?.value, notesCount: document.querySelectorAll('#notesStream .note-text').length }))()`);
    await cdp.key('keyDown', 'Enter', 'Enter', 13, 0);
    await cdp.key('keyUp', 'Enter', 'Enter', 13, 0);
    await sleep(120);
    const afterSend = await cdp.evalExpr(`(() => {
      const notes = Array.from(document.querySelectorAll('#notesStream .note-text'));
      const last = notes[notes.length - 1];
      return {
        valAfterSend: document.getElementById('composerInput')?.value,
        lastHtml: last ? last.innerHTML : '',
        notesCount: notes.length
      };
    })()`);
    if (!midComposer.val.includes('\n') || !afterSend.lastHtml.includes('<br>') || afterSend.valAfterSend !== '') {
      failures.push(`Shift+Enter check failed: ${JSON.stringify({ midComposer, afterSend })}`);
    }

    const { data: shotB64 } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(ARTIFACT_DIR, 'v459_main_desktop.png'), Buffer.from(shotB64, 'base64'));

    if (consoleErrors.length) failures.push('Console errors: ' + consoleErrors.join(' | '));
    if (pageErrors.length) failures.push('Page errors: ' + pageErrors.join(' | '));
    console.log('[V459 MAIN UI SUMMARY]', JSON.stringify({ ok: failures.length === 0, failures, layoutCheck, timerOrderCheck, autoReadCheck, midComposer, afterSend }, null, 2));
    if (failures.length > 0) process.exitCode = 1;
  } finally {
    try { chrome.kill('SIGKILL'); } catch {}
    try { if (server) server.close(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

run().catch((e) => { console.error(e); process.exit(1); });
