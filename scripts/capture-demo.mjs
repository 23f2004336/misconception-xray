/**
 * Automated demo capture: drives the real app in headless Chrome and saves
 *   docs/screenshots/*.png   (sharp 2x screenshots for the README / submission)
 *   docs/demo.mp4            (with --video: a captioned walkthrough, needs ffmpeg)
 *
 * Uses a brand-new temporary browser profile, so it never touches anyone's
 * real browser data. No extra npm packages: Chrome DevTools Protocol over the
 * WebSocket built into Node 22.
 *
 * Usage:
 *   npm run build && node scripts/serve-subpath.mjs        (in another terminal)
 *   node scripts/capture-demo.mjs [--video] [--url http://localhost:4173/misconception-x-ray/]
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const args = process.argv.slice(2);
const VIDEO = args.includes('--video');
const URL_ARG = args.includes('--url') ? args[args.indexOf('--url') + 1] : 'http://localhost:4173/misconception-x-ray/';
const OUT = resolve('docs');
const SHOTS = join(OUT, 'screenshots');
mkdirSync(SHOTS, { recursive: true });

const CHROME = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].find((p) => p && existsSync(p));
if (!CHROME) throw new Error('No Chrome or Edge found. Set CHROME_PATH.');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Minimal CDP client
// ---------------------------------------------------------------------------

async function launch() {
  const profile = mkdtempSync(join(tmpdir(), 'mxr-capture-'));
  const port = 9300 + Math.floor(Math.random() * 500);
  const proc = spawn(CHROME, [
    '--headless=new',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--hide-scrollbars',
    '--mute-audio',
    '--window-size=1440,900',
    'about:blank',
  ]);
  for (let i = 0; i < 100; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      const targets = await res.json();
      const page = targets.find((t) => t.type === 'page');
      if (page) return { proc, profile, wsUrl: page.webSocketDebuggerUrl };
    } catch {}
    await sleep(100);
  }
  throw new Error('Chrome did not start.');
}

function connect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  const listeners = new Map();
  ws.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? reject(new Error(`${msg.error.message}`)) : resolve(msg.result);
    } else if (msg.method) {
      for (const fn of listeners.get(msg.method) ?? []) fn(msg.params);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const n = ++id;
      pending.set(n, { resolve, reject });
      ws.send(JSON.stringify({ id: n, method, params }));
    });
  const on = (method, fn) => listeners.set(method, [...(listeners.get(method) ?? []), fn]);
  return new Promise((res) => (ws.onopen = () => res({ send, on, close: () => ws.close() })));
}

// ---------------------------------------------------------------------------
// Page helpers
// ---------------------------------------------------------------------------

let cdp;

async function js(expression) {
  const r = await cdp.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(`Page error: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
  return r.result.value;
}

async function waitFor(expression, timeout = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    if (await js(`!!(${expression})`)) return;
    await sleep(100);
  }
  throw new Error(`Timed out waiting for: ${expression}`);
}

const clickButton = (text) =>
  js(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.offsetParent && b.textContent.trim().startsWith(${JSON.stringify(text)})); if (!b) throw new Error('No button: ' + ${JSON.stringify(text)}); b.click(); })()`);

const scrollToEl = (selector, offset = 90, smooth = true) =>
  js(`(() => { const el = ${selector}; if (!el) throw new Error('Not found: ${selector.replace(/'/g, '')}'); window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - ${offset}, behavior: '${smooth ? 'smooth' : 'instant'}' }); })()`);

async function typeKeys(text, delay = 90) {
  for (const ch of text) {
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', text: ch, key: ch, unmodifiedText: ch });
    await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch });
    await sleep(delay);
  }
}

async function pressEnter() {
  const k = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 };
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', ...k });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
}

async function shot(name, clipSelector) {
  const params = { format: 'png' };
  if (clipSelector) {
    const r = await js(`(() => { const r = (${clipSelector}).getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height }; })()`);
    const pad = 24;
    params.clip = { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: r.width + pad * 2, height: r.height + pad * 2, scale: 1 };
    params.captureBeyondViewport = true;
  }
  const { data } = await cdp.send('Page.captureScreenshot', params);
  writeFileSync(join(SHOTS, `${name}.png`), Buffer.from(data, 'base64'));
  console.log(`  saved docs/screenshots/${name}.png`);
}

async function viewport(width, height, scale = 2, mobile = false) {
  await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile });
}

/** A temporary caption bar for the video only (never part of the app). */
const caption = (text) =>
  js(`(() => {
    let el = document.getElementById('demo-caption');
    if (!el) {
      el = document.createElement('div');
      el.id = 'demo-caption';
      el.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:9999;max-width:86%;padding:12px 22px;border-radius:999px;background:rgba(13,21,48,.92);color:#fff;font:500 20px/1.35 "Inter Variable",system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.25);text-align:center;transition:opacity .3s';
      document.body.append(el);
    }
    el.style.opacity = ${text ? 1 : 0};
    if (${JSON.stringify(text)}) el.textContent = ${JSON.stringify(text)};
  })()`);

/** The detective question's maths, read from the rendered page. */
const questionLatex = () => js(`document.querySelector('[aria-label="Question"] [data-latex]')?.dataset.latex ?? ''`);

/** Answer x^{m}·x^{n} the way a student with the "multiply the powers" misconception would. */
function misconceptionAnswer(latex) {
  const exps = [...latex.matchAll(/\^\{?(\d+)\}?/g)].map((m) => Number(m[1]));
  if (!/\\cdot/.test(latex) || exps.length !== 2) throw new Error(`Unexpected question for this demo: ${latex}`);
  return `x^${exps[0] * exps[1]}`;
}

async function answerDetective(text, beforeSubmit) {
  await js(`document.querySelector('[aria-label="Question"] math-field').focus()`);
  await sleep(250);
  await typeKeys(text, 140);
  await sleep(500);
  if (beforeSubmit) await beforeSubmit();
  await pressEnter();
}

async function slider(to, stepDelay = 180) {
  await js(`(() => {
    const s = document.querySelector('article input[type=range]');
    s.scrollIntoView({ block: 'center', behavior: 'smooth' });
  })()`);
  await sleep(700);
  const from = await js(`Number(document.querySelector('article input[type=range]').value)`);
  const dir = Math.sign(to - from);
  for (let v = from; v !== to; v += dir) {
    await js(`(() => { const s = document.querySelector('article input[type=range]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(s, '${v + dir}'); s.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    await sleep(stepDelay);
  }
}

// ---------------------------------------------------------------------------
// Video recording via screencast frames + ffmpeg
// ---------------------------------------------------------------------------

const frames = [];
async function startRecording() {
  cdp.on('Page.screencastFrame', async (f) => {
    frames.push({ data: f.data, t: f.metadata.timestamp });
    await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId });
  });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1 });
}

async function stopRecording(file) {
  await cdp.send('Page.stopScreencast');
  const dir = mkdtempSync(join(tmpdir(), 'mxr-frames-'));
  const lines = [];
  frames.forEach((f, i) => {
    const name = join(dir, `f${String(i).padStart(5, '0')}.jpg`);
    writeFileSync(name, Buffer.from(f.data, 'base64'));
    const next = frames[i + 1]?.t ?? f.t + 2;
    lines.push(`file '${name.replace(/\\/g, '/')}'`, `duration ${Math.max(0.001, next - f.t).toFixed(3)}`);
  });
  lines.push(`file '${join(dir, `f${String(frames.length - 1).padStart(5, '0')}.jpg`).replace(/\\/g, '/')}'`);
  writeFileSync(join(dir, 'list.txt'), lines.join('\n'));
  const r = spawnSync('ffmpeg', ['-y', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'), '-vf', 'fps=30,scale=1920:-2:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-movflags', '+faststart', file], { stdio: 'inherit' });
  rmSync(dir, { recursive: true, force: true });
  if (r.status !== 0) throw new Error('ffmpeg failed');
  console.log(`  saved ${file} (${frames.length} frames)`);
}

// ---------------------------------------------------------------------------
// The walkthrough
// ---------------------------------------------------------------------------

async function run() {
  const { proc, profile, wsUrl } = await launch();
  try {
    cdp = await connect(wsUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    // Deterministic Detective questions: a seeded Math.random for this capture only.
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `(() => { let s = 20261210; Math.random = () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`,
    });

    if (VIDEO) await viewport(1280, 720, 1.5);
    else await viewport(1440, 900, 2);

    await cdp.send('Page.navigate', { url: URL_ARG });
    await waitFor(`document.querySelector('math-field') && document.fonts.status === 'loaded'`);
    await sleep(1200);
    if (VIDEO) await startRecording();

    // 1. Landing
    if (VIDEO) {
      await caption("Misconception X-Ray: don't just find the mistake. Understand the mind behind it.");
      await sleep(3500);
    } else await shot('01-landing');

    // 2. Step X-Ray on a two-mistake example
    if (VIDEO) await caption('Type a problem and your working, line by line, then X-Ray it.');
    await clickButton('Brackets & signs');
    await sleep(VIDEO ? 1500 : 300);
    await clickButton('X-Ray my working');
    await waitFor(`document.querySelector('article')`);
    await sleep(VIDEO ? 1600 : 900);
    await scrollToEl(`document.querySelector('section[aria-live]')`, 90, VIDEO);
    if (VIDEO) {
      await caption('It finds the exact step where the reasoning breaks…');
      await sleep(3200);
    } else {
      await sleep(400);
      await shot('02-xray-result');
    }

    await scrollToEl(`document.querySelector('article')`, 90, VIDEO);
    if (VIDEO) {
      await caption('…names the misconception, why it feels right, and how to fix it.');
      await sleep(4200);
    } else {
      await sleep(400);
      await shot('03-misconception-card', `document.querySelector('article')`);
    }

    // 3. Prove it
    if (VIDEO) {
      await caption('Prove it: drag the numbers. The two sides disagree…');
      await slider(5);
      await sleep(1200);
      await caption('…except at x = 0, a coincidence. That is why the mistake feels right.');
      await slider(0, 220);
      await sleep(3000);
    } else {
      await slider(5, 0);
      await sleep(300);
      await shot('04-prove-it', `document.querySelector('article input[type=range]').closest('.rounded-2xl')`);
    }

    // 4. Detective, from a Powers example
    await js(`window.scrollTo({ top: 0, behavior: 'instant' })`);
    if (VIDEO) await caption('Habit or one-off slip? The Diagnostic Detective investigates.');
    await clickButton('Powers');
    await sleep(VIDEO ? 900 : 200);
    await clickButton('X-Ray my working');
    await waitFor(`document.querySelector('article')`);
    await sleep(VIDEO ? 1500 : 600);
    await scrollToEl(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Test yourself'))`, 300, VIDEO);
    await sleep(VIDEO ? 1500 : 300);
    await clickButton('Was it a one-off?');
    await waitFor(`document.querySelector('[aria-label="Question"] [data-latex]')`);
    await sleep(VIDEO ? 1800 : 600);

    if (VIDEO) await caption('Each question is chosen so that different beliefs give different answers.');
    let q = await questionLatex();
    await answerDetective(misconceptionAnswer(q), async () => {
      if (VIDEO) {
        await caption('The case board shows how likely each explanation is. Every answer updates it.');
        await sleep(2500);
      } else await shot('05-detective-question');
    });
    await waitFor(`document.querySelector('[role=status]')`);
    await sleep(VIDEO ? 1500 : 900);
    // Usually one matching answer is enough here (the X-Ray step was the first clue); answer more if asked.
    for (let i = 0; i < 4 && (await js(`!!document.querySelector('[aria-label="Question"] [data-latex]')`)); i++) {
      q = await questionLatex();
      await answerDetective(misconceptionAnswer(q));
      await sleep(1200);
    }
    await waitFor(`[...document.querySelectorAll('p')].some(p => p.textContent.startsWith('Case closed'))`);
    await sleep(800);
    await js(`window.scrollTo({ top: 0, behavior: '${VIDEO ? 'smooth' : 'instant'}' })`);
    if (VIDEO) {
      await caption('Case closed, with the explanation and a numeric proof.');
      await sleep(3000);
      await scrollToEl(`document.querySelector('article')`, 90, true);
      await sleep(3000);
    } else {
      await sleep(500);
      await shot('06-detective-verdict');
    }

    // 5. Map
    await clickButton('See my map');
    await waitFor(`document.querySelector('svg[role=img]') || [...document.querySelectorAll('h2')].some(h => h.textContent === 'Work on these')`);
    await sleep(VIDEO ? 1200 : 600);
    if (VIDEO) {
      await caption('Everything builds your personal Misconception Map, stored only on your device.');
      await sleep(3000);
      await scrollToEl(`[...document.querySelectorAll('h2')].find(h => h.textContent === 'The map')`, 90, true);
      await sleep(3500);
      await caption('Free. Private. No sign-up. No AI service calls: every check is deterministic maths.');
      await js(`window.scrollTo({ top: 0, behavior: 'smooth' })`);
      await sleep(4000);
      await stopRecording(join(OUT, 'demo.mp4'));
    } else {
      await shot('07-map');
      await scrollToEl(`[...document.querySelectorAll('h2')].find(h => h.textContent === 'The map')`, 90, false);
      await sleep(400);
      await shot('08-map-topics');

      // 6. Phone size
      await viewport(390, 844, 3, true);
      await js(`document.querySelector('button[aria-label="Step X-Ray"]').click()`);
      await sleep(400);
      await scrollToEl(`document.querySelector('article')`, 80, false);
      await sleep(600);
      await shot('09-mobile-xray');
    }
  } finally {
    cdp?.close();
    proc.kill();
    await sleep(500);
    rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

run().catch((e) => {
  console.error(e);
  process.exit(1);
});
