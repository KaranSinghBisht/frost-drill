// Directs the recorded browser: pointer movement, smooth scrolling, and the
// export / verify steps that touch the filesystem and the Rust CLI.
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const VERIFY = ['run', '--quiet', '--manifest-path', 'crates/crypto/Cargo.toml', '--example', 'verify', '--'];
const escapeHtml = text => text.replace(/[&<>]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[char]));

export function createStage(page, rawDir) {
  const pointer = { x: 900, y: 420 };
  const exported = path.join(rawDir, 'frost-drill-public-transcript.json');
  let verification;

  const wait = seconds => new Promise(resolve => setTimeout(resolve, seconds * 1000));
  async function glide(x, y, ms = 650) {
    const from = { ...pointer };
    const began = performance.now();
    // Time-based, so slow protocol round trips drop frames instead of adding delay.
    for (let t = 0; t < 1;) {
      t = Math.min(1, (performance.now() - began) / ms);
      const eased = t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      pointer.x = from.x + (x - from.x) * eased;
      pointer.y = from.y + (y - from.y) * eased;
      await page.mouse.move(pointer.x, pointer.y);
    }
  }
  async function scrollTo(locator, { margin = 24, ms = 900 } = {}) {
    const top = await locator.evaluate(node => node.getBoundingClientRect().top + window.scrollY);
    await page.evaluate(([y, duration]) => window.__demo.scrollTo(y, duration), [top - margin, ms]);
  }
  async function point(locator, { ms = 650 } = {}) {
    let box = await locator.boundingBox();
    if (!box) throw new Error('Cannot point at a hidden element.');
    const viewport = page.viewportSize();
    const center = box.y + box.height / 2;
    // Keep targets clear of the caption bar at the bottom of the frame.
    if (center < 70 || center > viewport.height - 125) {
      const top = await locator.evaluate(node => node.getBoundingClientRect().top + window.scrollY);
      await page.evaluate(([y, duration]) => window.__demo.scrollTo(y, duration), [top - viewport.height * .4, 700]);
      box = await locator.boundingBox();
    }
    await glide(box.x + Math.min(box.width / 2, 260), box.y + box.height / 2, ms);
  }
  async function click() {
    await wait(0.18);
    await page.mouse.down();
    await wait(0.07);
    await page.mouse.up();
  }
  async function press(locator, options) {
    await point(locator, options);
    await click();
    await page.waitForFunction(() => document.getElementById('lab')?.getAttribute('aria-busy') !== 'true');
  }

  return {
    wait, glide, scrollTo, point, press,
    async start() {
      await page.evaluate(() => window.__demo.install());
      await page.mouse.move(pointer.x, pointer.y);
    },
    async choose(locator, value) {
      await point(locator);
      await wait(0.25);
      await locator.selectOption(value);
      await wait(0.35);
    },
    async exportTranscript(locator) {
      const download = page.waitForEvent('download');
      await press(locator);
      await (await download).saveAs(exported);
      // Verify the very file this session produced, outside the browser.
      verification = run('cargo', [...VERIFY, exported]);
    },
    async chooseTranscript(locator) {
      const chooser = page.waitForEvent('filechooser');
      await point(locator);
      await click();
      await (await chooser).setFiles(exported);
    },
    async showTerminal() {
      if (!verification) throw new Error('Export a transcript before showing the CLI check.');
      const { stdout } = await verification;
      const report = JSON.parse(stdout);
      if (!report.valid) throw new Error('The Rust CLI rejected the exported transcript.');
      const command = `cargo ${[...VERIFY, path.basename(exported)].join(' ')}`;
      const output = JSON.stringify({ valid: report.valid, message: report.message, randomized_verifying_key: report.randomized_verifying_key }, null, 2);
      await page.evaluate(html => window.__demo.card(html), `<div class="demo-terminal"><header><i></i><i></i><i></i><span>Native Rust verifier · outside the browser</span></header><pre><span class="prompt">$</span> ${escapeHtml(command)}\n<span class="ok">${escapeHtml(output)}</span>\n<span class="prompt">$</span> echo $?\n<span class="ok">0</span>  <span class="dim"># the ordinary RedDSA verifier accepted the signature</span></pre></div>`);
      return report;
    },
    async showOutro() {
      await page.evaluate(html => window.__demo.card(html), '<div class="demo-outro"><h1>FROST DRILL<em>.</em></h1><p>Trust is a group effort.</p><ul><li>frost-drill.vercel.app</li><li>github.com/KaranSinghBisht/frost-drill</li></ul><small>MIT licensed · Built for Zcash India’s Build on Zcash bounty</small></div>');
    },
    async hideCard() { await page.evaluate(() => window.__demo.card(null)); },
  };
}
