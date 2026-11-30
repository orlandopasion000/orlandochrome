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
      }
    });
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
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.text + ': ' + JSON.stringify(res.exceptionDetails.exception));
    return res.result ? res.result.value : undefined;
  }
  async screenshotCanvasPng() {
    const dataUrl = await this.evalExpr(`document.getElementById('cgCanvasReflex')?.toDataURL('image/png') || ''`);
    return Buffer.from(dataUrl.slice('data:image/png;base64,'.length), 'base64');
  }
  close() { try { this.ws.close(); } catch (_) {} }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { server, port } = await startStaticServer();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-audit-'));
  const tmpFrames = fs.mkdtempSync(path.join(os.tmpdir(), 'oc-audit-fr-'));
  const chrome = spawn(CHROME_PATH, [
    '--headless=new', '--disable-gpu', '--no-sandbox', '--window-size=1280,800',
    '--remote-debugging-port=0', `--user-data-dir=${userDataDir}`, 'about:blank'
  ], { stdio: ['ignore', 'pipe', 'pipe'] });

  let wsUrl = '';
  for await (const chunk of chrome.stderr) {
    const m = chunk.toString().match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (m) { wsUrl = m[1]; break; }
  }
  const browserCdp = new CDPClient(wsUrl);
  await browserCdp.connect();
  const { targetId } = await browserCdp.send('Target.createTarget', { url: `http://127.0.0.1:${port}/index.html` });
  const cdp = new CDPClient(wsUrl.replace(/\/devtools\/browser\/.*/, `/devtools/page/${targetId}`));
  await cdp.connect();
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  try {
    const manifest = { assetsDir: path.join(ROOT_DIR, 'assets'), artifactDir: ARTIFACT_DIR, games: {} };
    for (const mode of ['dynamo', 'helix', 'meteor']) {
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/index.html?arcade=${mode}&tier=1&cb=${Date.now()}` });
      for (let i = 0; i < 60; i++) {
        const ok = await cdp.evalExpr(`Boolean(window.chromeSynapseGame?.getState().active && LayeredT4Assets?.loaded?.coreT10Body?.['${mode}'] && LayeredT4Assets?.loaded?.coreT8Body?.['${mode}'])`);
        if (ok) break;
        await sleep(120);
      }
      manifest.games[mode] = [];
      for (let t = 1; t <= 10; t++) {
        await cdp.evalExpr(`(() => {
          const api = window.chromeSynapseGame; const st = api.getState();
          st.particles.length = 0; st.lastSpawnTime = performance.now() + 999999; st.roundBanner = null;
          api.setPointerX(0.5); api.setPointerY(0.62);
          api.setTier(${t}, false);
          CoreKinematics.continuousTier = ${t};
        })()`);
        await sleep(140);
        const png = await cdp.screenshotCanvasPng();
        const outP = path.join(tmpFrames, `${mode}_t${t}.png`);
        fs.writeFileSync(outP, png);
        manifest.games[mode].push({ tier: t, ingamePath: outP });
      }
    }

    const manP = path.join(tmpFrames, 'man.json');
    fs.writeFileSync(manP, JSON.stringify(manifest));
    const py = `
import json, os, sys
from PIL import Image, ImageDraw

m = json.load(open(sys.argv[1]))
assets = m['assetsDir']
out_dir = m['artifactDir']

def crop_player(path):
    im = Image.open(path).convert('RGB')
    w, h = im.size
    # crop center-bottom region around catcher (x=0.5, y=0.62)
    cx, cy = w // 2, int(h * 0.62)
    box = (max(0, cx - 260), max(0, cy - 175), min(w, cx + 260), min(h, cy + 175))
    cr = im.crop(box)
    cr.thumbnail((320, 220), Image.Resampling.LANCZOS)
    return cr

def load_showcase(mode, tier):
    if tier >= 6:
        p = os.path.join(assets, f'core-{mode}-t{tier}-showcase.png')
    else:
        p = os.path.join(assets, f'core-{mode}-t{tier}.png')
    if not os.path.exists(p):
        p = os.path.join(assets, f'core-{mode}-t{tier}.png')
    bg = Image.new('RGB', (320, 220), (8, 12, 24))
    if os.path.exists(p):
        im = Image.open(p).convert('RGBA')
        im.thumbnail((300, 200), Image.Resampling.LANCZOS)
        bg.paste(im, ((320 - im.width)//2, (220 - im.height)//2), im)
    return bg

# Build 1 sheet per game: 2 columns (Showcase | In-Game) x 10 rows? Better: 5 rows x 4 cols (T1..T5 left pair, T6..T10 right pair)
for mode in ['dynamo', 'helix', 'meteor']:
    sheet = Image.new('RGB', (320 * 4 + 30, 220 * 5 + 30), (6, 9, 18))
    d = ImageDraw.Draw(sheet)
    for idx, entry in enumerate(m['games'][mode]):
        t = entry['tier']
        col_grp = 0 if t <= 5 else 1
        row = (t - 1) % 5
        x0 = col_grp * (320 * 2 + 20)
        y0 = row * 224
        sc = load_showcase(mode, t)
        ig = crop_player(entry['ingamePath'])
        sheet.paste(sc, (x0, y0))
        sheet.paste(ig, (x0 + 320, y0))
        d.rectangle([x0 + 4, y0 + 4, x0 + 160, y0 + 24], fill=(10, 16, 36), outline=(56, 189, 248))
        d.text((x0 + 10, y0 + 8), f'{mode.upper()} T{t} SHOWCASE', fill=(240, 248, 255))
        d.rectangle([x0 + 324, y0 + 4, x0 + 480, y0 + 24], fill=(10, 16, 36), outline=(250, 204, 21))
        d.text((x0 + 330, y0 + 8), f'{mode.upper()} T{t} IN-GAME', fill=(254, 240, 138))
    sheet.save(os.path.join(out_dir, f'audit_all_tiers_{mode}_t1_t10.png'))
print('SAVED_ALL_3_SHEETS')
`;
    const pyP = path.join(tmpFrames, 'compose.py');
    fs.writeFileSync(pyP, py);
    execFileSync('python', [pyP, manP], { stdio: 'inherit' });
  } finally {
    cdp.close();
    browserCdp.close();
    chrome.kill('SIGKILL');
    server.close();
    await sleep(200);
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch (_) {}
    try { fs.rmSync(tmpFrames, { recursive: true, force: true }); } catch (_) {}
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
