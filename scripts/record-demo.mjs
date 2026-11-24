// Optional macOS demo recorder. Run a production preview on port 4173 first.
// Captures actual app interactions; captions and local synthetic narration are
// added outside the captured page. Nothing simulates cryptographic results.
import { chromium, expect } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
const raw = path.join(root, 'docs/demo/raw');
await mkdir(raw, { recursive: true });
const base = process.env.DEMO_BASE_URL ?? 'http://127.0.0.1:4173';
const scenes = [
  ['THE EXPERIMENT', 'Real Zcash cryptography. Temporary demo keys.', 'FROST Drill is a hands-on Zcash signing lab. Create a real two-of-three RedPallas signature, using the signature scheme used by Zcash Orchard. These are temporary demo keys.'],
  ['01 / SET THE QUORUM', 'Three participants. Any two can sign.', 'A trusted dealer creates three temporary secret shares. Alice and Bob are selected for this round. All three participants run inside this browser, so this is an educational rehearsal.'],
  ['02 / COMMIT', 'Fresh nonces. Public commitments.', 'The selected participants create fresh secret nonces and send public commitments. The message and signing set are now fixed. Secret shares and nonces remain inside the WebAssembly engine.'],
  ['03 / SIGN AND VERIFY', 'Two contributions become one verified signature.', 'Each participant produces a signature share. The coordinator combines them, and the ordinary Red D S A verifier checks the final signature. This result comes from real Rust cryptography.'],
  ['04 / CHANGE THE MESSAGE', 'The signature fails when the message changes.', 'Now change the message after signing. Verification rejects the altered message. The failure is a real cryptographic check, not a simulated warning.'],
  ['05 / WITHHOLD A SHARE', 'A committed signer cannot silently drop out.', 'Withhold one of the committed signature shares. Aggregation rejects the attempt. To use another pair, start a fresh round with fresh commitments.'],
  ['06 / TRY ANOTHER PAIR', 'Alice and Carol sign. The group key stays the same.', 'Start a new round and select Alice and Carol. This pair can sign too. The group public key stays the same, while nonce commitments and the randomized verifying key change.'],
  ['07 / EXPORT AND CHECK', 'A public transcript verifies independently.', 'Export the public transcript and load it into the verifier. It contains the message, public key, and signature, with no secret shares or nonces. A native Rust verifier is also included.'],
  ['BUILT ON ZCASH', 'Messages only. No transactions, custody, or funds.', 'This is a single-browser, trusted-dealer rehearsal. It signs messages, not Zcash transactions, and provides no distributed custody. The source is M I T licensed. Try the working demo at frost drill dot vercel dot app.'],
];
let total = 0;
for (const [index, scene] of scenes.entries()) {
  const audio = path.join(raw, `${index}.aiff`);
  execFileSync('say', ['-v', 'Samantha', '-r', '185', '-o', audio, scene[2]]);
  const length = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', audio], { encoding: 'utf8' }).trim());
  scene.push({ start: total, duration: length + 1.5, audio });
  total += length + 1.5;
}
console.log(`Prepared ${total.toFixed(1)} seconds of local synthetic narration.`);
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 810 }, reducedMotion: 'reduce', recordVideo: { dir: raw, size: { width: 1440, height: 810 } }, acceptDownloads: true });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
const start = performance.now();
const pause = async seconds => new Promise(resolve => setTimeout(resolve, seconds * 1000));
const click = async name => {
  const button = page.getByRole('button', { name, exact: true });
  await button.hover();
  await pause(.25);
  await button.click();
  await expect(page.locator('#lab')).toHaveAttribute('aria-busy', 'false');
};
const showRoom = () => page.locator('#lab').evaluate(node => node.scrollIntoView({ block: 'start', behavior: 'instant' }));
let group;
let exported;
const actions = [
  async () => { await page.goto(base); await page.evaluate(() => document.fonts.ready); },
  async () => { await page.getByRole('link', { name: 'Enter the lab', exact: true }).click(); await click('Generate demo group'); await expect(page.locator('#group-key')).toHaveText(/^[0-9a-f]{64}$/); group = await page.locator('#group-key').textContent(); await showRoom(); },
  async () => { await click('Create nonce commitments'); await showRoom(); },
  async () => { await click('Produce signature shares'); await pause(1); await click('Aggregate & verify'); await expect(page.locator('#verdict-title')).toHaveText('Signature verified.'); await page.locator('#verdict-title').scrollIntoViewIfNeeded(); },
  async () => { await page.locator('#failure-mode').selectOption('message'); await click('Run failure test'); await expect(page.locator('#verdict-title')).toHaveText('Changed message rejected.'); await page.locator('#verdict-title').scrollIntoViewIfNeeded(); },
  async () => { await page.locator('#failure-mode').selectOption('missing'); await click('Run failure test'); await expect(page.locator('#verdict-title')).toHaveText('Missing share rejected.'); await page.locator('#verdict-title').scrollIntoViewIfNeeded(); },
  async () => { await click('Fresh signing round'); await page.getByRole('checkbox', { name: 'Select Bob' }).uncheck(); await page.getByRole('checkbox', { name: 'Select Carol' }).check(); await showRoom(); await pause(2); await click('Create nonce commitments'); await click('Produce signature shares'); await click('Aggregate & verify'); await expect(page.locator('#group-key')).toHaveText(group); await expect(page.locator('#verdict-title')).toHaveText('Signature verified.'); await showRoom(); },
  async () => { const pending = page.waitForEvent('download'); await click('Export public transcript'); const download = await pending; exported = path.join(raw, 'demo-transcript.json'); await download.saveAs(exported); await pause(1); await page.locator('#transcript-file').setInputFiles(exported); await expect(page.locator('#import-result')).toContainText('Signature valid'); await page.locator('#verify').evaluate(node => node.scrollIntoView({ block: 'center', behavior: 'instant' })); },
  async () => { await page.getByRole('link', { name: 'Back to the observatory' }).click(); await page.evaluate(() => window.scrollTo(0, 0)); },
];
try {
  for (let index = 0; index < scenes.length; index++) {
    const timing = scenes[index][3];
    await actions[index]();
    console.log(`Captured scene ${index + 1}: ${scenes[index][0]}`);
    await pause(Math.max(0, timing.start + timing.duration - (performance.now() - start) / 1000));
  }
  expect(errors).toEqual([]);
} finally { await context.close(); }
const video = await page.video().path();
const font = (await readFile('node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2')).toString('base64');
const captions = await browser.newPage({ viewport: { width: 1600, height: 90 } });
for (const [index, scene] of scenes.entries()) {
  await captions.setContent(`<style>@font-face{font-family:Manrope;src:url(data:font/woff2;base64,${font})}*{box-sizing:border-box}body{margin:0;background:#111210;color:#eae7df;font-family:Manrope;display:flex;align-items:center;height:90px;padding:0 58px;gap:36px;border-top:1px solid #353a31}.chapter{color:#f27645;font-size:15px;letter-spacing:.06em;width:240px;flex:none}.caption{font-size:24px;font-weight:600}</style><span class="chapter">${scene[0]}</span><span class="caption">${scene[1]}</span>`);
  await captions.evaluate(() => document.fonts.ready);
  await captions.screenshot({ path: path.join(raw, `${index}.png`) });
}
await browser.close();
const args = ['-hide_banner', '-loglevel', 'warning', '-y', '-i', video];
for (let i = 0; i < scenes.length; i++) args.push('-i', path.join(raw, `${i}.png`));
for (const scene of scenes) args.push('-i', scene[3].audio);
const filters = ['[0:v]pad=1600:900:80:0:color=0x111210[v0]'];
for (const [i, scene] of scenes.entries()) filters.push(`[v${i}][${i + 1}:v]overlay=0:810:enable='between(t,${scene[3].start},${scene[3].start + scene[3].duration})'[v${i + 1}]`);
for (const [i, scene] of scenes.entries()) filters.push(`[${i + 1 + scenes.length}:a]adelay=${Math.round(scene[3].start * 1000)}:all=1[a${i}]`);
filters.push(`${scenes.map((_, i) => `[a${i}]`).join('')}amix=inputs=${scenes.length}:normalize=0,apad,atrim=duration=${total}[audio]`);
args.push('-filter_complex', filters.join(';'), '-map', `[v${scenes.length}]`, '-map', '[audio]', '-t', String(total), '-c:v', 'libx264', '-preset', 'fast', '-crf', '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', 'public/demo.mp4');
execFileSync('ffmpeg', args, { stdio: 'inherit' });
await writeFile('docs/demo/timeline.json', JSON.stringify({ duration: total, narration: 'Local macOS Samantha synthetic voice, 185 words per minute', footage: 'Real application; assertions verify every displayed outcome', scenes: scenes.map(([chapter, caption, narration, timing]) => ({ chapter, caption, narration, start: timing.start, duration: timing.duration })) }, null, 2) + '\n');
console.log('Saved public/demo.mp4 and docs/demo/timeline.json.');
