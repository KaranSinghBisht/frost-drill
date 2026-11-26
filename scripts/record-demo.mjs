// Records the walkthrough from a production preview (`npm run preview -- --port 4173`).
// Every click, signature and rejection is the real app; narration comes from
// ElevenLabs, and the pointer, captions and two cards are a recorder overlay.
import { chromium, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encode, startCapture } from './demo/capture.mjs';
import { narrateScene, narrationCredit } from './demo/narrate.mjs';
import { scenes } from './demo/script.mjs';
import { createStage } from './demo/stage.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
const raw = path.join(root, 'docs/demo/raw');
const base = process.env.DEMO_BASE_URL ?? 'http://127.0.0.1:4173';
const LEAD_IN = 0.5, SCENE_GAP = 0.45, TAIL = 1.3, SCALE = 1.5;
await mkdir(raw, { recursive: true });

async function loadKey() {
  if (process.env.ELEVENLABS_API_KEY) return;
  try {
    const match = (await readFile('.env.elevenlabs', 'utf8')).match(/^ELEVENLABS_API_KEY=(.+)$/m);
    if (match) process.env.ELEVENLABS_API_KEY = match[1].trim();
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}
const clock = seconds => {
  // Round to milliseconds first so a fraction can never print as ".1000".
  const ms = Math.round(seconds * 1000);
  const whole = Math.floor(ms / 1000);
  return `${String(Math.floor(whole / 3600)).padStart(2, '0')}:${String(Math.floor(whole / 60) % 60).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
};

await loadKey();
let cursor = LEAD_IN;
const plan = [];
for (const [index, scene] of scenes.entries()) {
  const voice = await narrateScene(scene, index, scenes, raw);
  plan.push({ ...scene, ...voice, start: cursor, lines: scene.lines.map((line, i) => ({ ...line, start: cursor + voice.lines[i].start, end: cursor + voice.lines[i].end })) });
  cursor += voice.duration + SCENE_GAP;
}
const total = cursor - SCENE_GAP + TAIL;
const cues = plan.flatMap(scene => scene.lines.map(line => ({ start: line.start, end: line.end + 0.25, text: line.show })));
console.log(`Narration ready: ${total.toFixed(1)} seconds across ${plan.length} scenes.`);

const browser = await chromium.launch({ args: [`--force-device-scale-factor=${SCALE}`] });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: SCALE, acceptDownloads: true });
await context.addInitScript({ path: 'scripts/demo/overlay.js' });
const page = await context.newPage();
const errors = [];
page.on('pageerror', error => errors.push(error.message));
await page.goto(base);
await page.evaluate(() => document.fonts.ready);
await expect(page.locator('#predict-finish')).toBeEnabled();
const stage = createStage(page, raw);
await stage.start();
const stop = await startCapture(context, page, path.join(raw, 'frames'));
await stage.wait(0.5);

const origin = Date.now() / 1000;
const until = async seconds => stage.wait(Math.max(0, origin + seconds - Date.now() / 1000));
let frames;
try {
  await page.evaluate(list => window.__demo.captions(list), cues);
  for (const scene of plan) {
    for (const line of scene.lines) {
      await until(line.start - 0.1);
      const late = Date.now() / 1000 - origin - line.start;
      if (late > 0.4) console.warn(`  "${line.show.slice(0, 40)}…" started ${late.toFixed(1)}s late.`);
      const began = Date.now();
      if (line.run) await line.run({ stage, page });
      if (process.env.DEMO_TIMING) console.log(`  ${(line.end - line.start).toFixed(1)}s spoken, ${((Date.now() - began) / 1000).toFixed(1)}s of action: ${line.show.slice(0, 44)}`);
    }
    console.log(`Captured: ${scene.chapter}`);
  }
  await until(total + 0.2);
  expect(errors).toEqual([]);
} finally {
  frames = await stop();
  await browser.close();
}

await encode({ frames, origin, total, audio: plan.map(scene => ({ file: scene.file, start: scene.start })), output: 'public/demo.mp4', dir: raw });
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', '2.5', '-i', 'public/demo.mp4', '-frames:v', '1', '-q:v', '3', 'public/demo-poster.jpg']);
await writeFile('public/demo.vtt', `WEBVTT\n\n${cues.map(cue => `${clock(cue.start)} --> ${clock(cue.end)}\n${cue.text}`).join('\n\n')}\n`);
await writeFile('docs/demo/timeline.json', JSON.stringify({
  duration: Number(total.toFixed(2)),
  narration: narrationCredit,
  footage: 'Real application build; assertions check every displayed outcome. Pointer, captions, terminal card and end card are a recorder overlay.',
  scenes: plan.map(scene => ({ chapter: scene.chapter, start: Number(scene.start.toFixed(2)), lines: scene.lines.map(line => ({ start: Number(line.start.toFixed(2)), end: Number(line.end.toFixed(2)), caption: line.show })) })),
}, null, 2) + '\n');
console.log(`Saved public/demo.mp4 (${total.toFixed(1)}s), demo.vtt, demo-poster.jpg and docs/demo/timeline.json.`);
