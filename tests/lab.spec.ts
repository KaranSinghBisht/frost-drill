import { test, expect, type Page } from '@playwright/test';
import { readFile, mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

async function openLab(page: Page) {
  await page.goto('/#lab');
  await expect(page.getByRole('button', { name: 'Generate demo group', exact: true })).toBeEnabled();
}
async function sign(page: Page) {
  await page.getByRole('button', { name: 'Generate demo group', exact: true }).click();
  await page.getByRole('button', { name: 'Create nonce commitments' }).click();
  await page.getByRole('button', { name: 'Produce signature shares' }).click();
  await page.getByRole('button', { name: 'Aggregate & verify' }).click();
  await expect(page.locator('#verdict-title')).toHaveText('Signature verified.');
}

test('real WASM signing exports a transcript that the Rust CLI verifies', async ({ page }, info) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 1536, height: 1024 });
  await openLab(page);
  await mkdir('docs', { recursive: true });
  await page.screenshot({ path: 'docs/lab-desktop.png', fullPage: true });
  await sign(page);
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export public transcript' }).click();
  const download = await downloadEvent;
  const saved = info.outputPath('transcript.json');
  await download.saveAs(saved);
  const text = await readFile(saved, 'utf8');
  const transcript = JSON.parse(text);
  expect(transcript.signature).toHaveLength(128);
  expect(transcript.randomized_verifying_key).toHaveLength(64);
  expect(Object.keys(transcript)).not.toContain('signing_share');
  expect(Object.keys(transcript)).not.toContain('nonces');
  const command = ['run', '--quiet', '--manifest-path', 'crates/crypto/Cargo.toml', '--example', 'verify', '--', saved];
  const result = execFileSync('cargo', command, { encoding: 'utf8' });
  expect(JSON.parse(result).valid).toBe(true);
  await page.locator('#transcript-file').setInputFiles(saved);
  await expect(page.locator('#import-result')).toContainText('Signature valid');
  transcript.message += '!';
  await page.locator('#transcript-file').setInputFiles({ name: 'tampered.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(transcript)) });
  await expect(page.locator('#import-result')).toContainText('Signature rejected');
  await page.locator('#transcript-file').setInputFiles(saved);
  await expect(page.locator('#import-result')).toContainText('Signature valid');
  await page.screenshot({ path: 'docs/lab-verified.png', fullPage: true });
  expect(errors).toEqual([]);
});

for (const [mode, title, recovery] of [
  ['missing', 'Missing share rejected.', 'Aggregate with every share'],
  ['corrupt', 'Corrupted share rejected.', 'Aggregate the honest shares'],
  ['message', 'Changed message rejected.', 'Verify the original message'],
]) {
  test(`cryptographic ${mode} failure and recovery`, async ({ page }) => {
    await openLab(page);
    await sign(page);
    await page.locator('#failure-mode').selectOption(mode);
    await page.getByRole('button', { name: 'Run failure test' }).click();
    await expect(page.locator('#verdict-title')).toHaveText(title);
    await expect(page.getByRole('button', { name: 'Export public transcript' })).toBeDisabled();
    await page.getByRole('button', { name: recovery, exact: true }).click();
    await expect(page.locator('#verdict-title')).toHaveText('Signature verified.');
    await expect(page.locator('#primary')).toHaveText('Start a fresh round');
    await page.locator('#primary').click();
    await expect(page.locator('#primary')).toHaveText('Create nonce commitments');
    await expect(page.locator('#verdict')).toBeHidden();
  });
}

test('new signer pair uses fresh commitments while retaining the group key', async ({ page }) => {
  await openLab(page);
  await sign(page);
  const group = await page.locator('#group-key').textContent();
  const randomized = await page.locator('#randomized-key').textContent();
  await page.getByRole('button', { name: 'Fresh signing round' }).click();
  await page.getByRole('checkbox', { name: 'Select Bob' }).uncheck();
  await page.getByRole('checkbox', { name: 'Select Carol' }).check();
  await page.getByRole('button', { name: 'Create nonce commitments' }).click();
  await expect(page.locator('#group-key')).toHaveText(group!);
  await expect(page.locator('#randomized-key')).not.toHaveText(randomized!);
  await expect(page.locator('#message')).toBeDisabled();
  await expect(page.getByRole('checkbox', { name: 'Select Carol' })).toBeDisabled();
  await page.getByRole('button', { name: 'Produce signature shares' }).click();
  await page.getByRole('button', { name: 'Aggregate & verify' }).click();
  await expect(page.locator('#verdict-title')).toHaveText('Signature verified.');
});

test('signing works without a network after the engine has loaded', async ({ page, context }) => {
  await openLab(page);
  await context.setOffline(true);
  await sign(page);
});

test('unavailable WASM has a recovery path', async ({ page }) => {
  await page.route('**/*.wasm', route => route.abort());
  await page.goto('/#lab');
  await expect(page.locator('#app-error')).toContainText('Could not load');
  await expect(page.getByRole('button', { name: 'Retry loading' })).toBeVisible();
  await page.unroute('**/*.wasm');
  await page.getByRole('button', { name: 'Retry loading' }).click();
  await expect(page.getByRole('button', { name: 'Generate demo group', exact: true })).toBeEnabled();
});

test('UTF-8 limits and quorum constraints prevent invalid attempts', async ({ page }) => {
  await openLab(page);
  await page.getByRole('checkbox', { name: 'Select Bob' }).uncheck();
  await expect(page.locator('#primary')).toBeDisabled();
  await expect(page.locator('#stage-help')).toContainText('at least two');
  await page.getByRole('checkbox', { name: 'Select Bob' }).check();
  await page.locator('#message').fill('🛡'.repeat(700));
  await expect(page.locator('#primary')).toBeDisabled();
  await expect(page.locator('#byte-count')).toHaveText('2800 / 2048 bytes');
  await page.locator('#message').fill('नमस्ते Zcash');
  await sign(page);
});

test('hostile and oversized transcript input is rendered safely', async ({ page }) => {
  await openLab(page);
  await page.locator('#transcript-file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('<img src=x onerror=alert(1)>') });
  await expect(page.locator('#import-result')).toContainText('Could not verify');
  await expect(page.locator('#import-result img')).toHaveCount(0);
  await page.locator('#transcript-file').setInputFiles({ name: 'large.json', mimeType: 'application/json', buffer: Buffer.alloc(65537) });
  await expect(page.locator('#import-result')).toContainText('exceeds 64 KiB');
});

test('mobile layout and keyboard-accessible guide', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openLab(page);
  await page.getByRole('button', { name: 'Field guide' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await sign(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: 'docs/lab-mobile.png', fullPage: true });
});

test('dropout predictions run offline and leave an in-progress lab intact', async ({ page, context }, info) => {
  await openLab(page);
  await page.getByRole('button', { name: 'Generate demo group', exact: true }).click();
  await page.getByRole('button', { name: 'Create nonce commitments' }).click();
  await expect(page.locator('#randomized-key')).toHaveText(/^[a-f0-9]{64}$/);
  const group = (await page.locator('#group-key').textContent())!;
  const roundKey = (await page.locator('#randomized-key').textContent())!;
  await context.setOffline(true);
  await page.getByRole('link', { name: 'Back to the observatory' }).click();
  await page.getByRole('link', { name: 'Try the dropout challenge' }).click();
  const board = page.locator('#challenge-board');
  await expect(board.locator('[data-round="1"]')).toHaveAttribute('data-verdict', 'pending');
  await page.locator('#predict-finish').click();
  await expect(page.locator('#predict-restart')).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('#predict-finish')).toBeFocused();
  await expect(page.locator('#challenge-status')).toContainText('Not this round.');
  await expect(board.locator('[data-round="1"]')).toHaveAttribute('data-verdict', 'rejected');
  await expect(board.locator('[data-round="1"] [data-chip="3"]')).toHaveAttribute('data-state', 'withheld');
  await expect(board.locator('[data-round="1"] .round-note')).toContainText('FROST aggregation rejected');
  await expect(board.locator('[data-round="2"]')).toHaveAttribute('data-verdict', 'verified');
  await page.locator('#predict-restart').click();
  await expect(page.locator('#challenge-status')).toContainText('Correct.');
  await page.getByText('Compare the public keys', { exact: true }).click();
  const evidence = await page.locator('#challenge-values').innerText();
  const keys = [...evidence.matchAll(/(?:Group key, both rounds|Round [12] randomized key):\s+([a-f0-9]{64})/g)].map(match => match[1]);
  expect(new Set(keys).size).toBe(3);
  expect(keys).not.toContain(group);
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download the fresh round’s transcript' }).click();
  const saved = info.outputPath('recovery.json');
  await (await pending).saveAs(saved);
  const recovery = JSON.parse(await readFile(saved, 'utf8'));
  expect(recovery.randomized_verifying_key).toBe(keys[2]);
  expect(recovery.signer_ids).toEqual([1, 2]);
  await page.getByRole('link', { name: 'Enter the lab' }).click();
  await expect(page.locator('#group-key')).toHaveText(group);
  await expect(page.locator('#randomized-key')).toHaveText(roundKey);
  await page.getByRole('button', { name: 'Produce signature shares' }).click();
  await page.getByRole('button', { name: 'Aggregate & verify' }).click();
  await expect(page.locator('#verdict-title')).toHaveText('Signature verified.');
  await page.locator('#transcript-file').setInputFiles(saved);
  await expect(page.locator('#import-result')).toContainText('Signature valid');
});

test('standalone verifier checks the signed example and replaces its verdict on upload', async ({ page }) => {
  await page.goto('/#verify');
  const example = JSON.parse(await readFile('docs/example-public-transcript.json', 'utf8'));
  await page.getByRole('button', { name: 'Verify a signed example' }).click();
  const result = page.locator('#import-result');
  await expect(result).toContainText('Bundled example · Signature valid');
  await expect(result).toContainText(example.randomized_verifying_key);
  example.message += '!';
  await page.locator('#transcript-file').setInputFiles({
    name: 'edited.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(example)),
  });
  await expect(result).toContainText('Signature rejected');
  await expect(result).not.toContainText('Bundled example');
});

test('dropout challenge can recover from an engine load failure at its own entry point', async ({ page }) => {
  await page.route('**/*.wasm', route => route.abort());
  await page.goto('/#challenge');
  await expect(page.locator('#predict-restart')).toBeDisabled();
  await expect(page.locator('#challenge-status')).toContainText('could not load');
  await page.unroute('**/*.wasm');
  await page.getByRole('button', { name: 'Retry loading the engine' }).click();
  await page.locator('#predict-restart').click();
  await expect(page.locator('#challenge-status')).toContainText('Correct.');
});

test('reduced motion shows the dropout result without a staged replay', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#challenge');
  await page.locator('#predict-restart').click();
  await expect(page.locator('#challenge-board')).toHaveAttribute('data-run', 'done', { timeout: 250 });
  await expect(page.locator('#challenge-status')).toHaveAttribute('data-outcome', 'correct');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.locator('#challenge').screenshot({ path: 'docs/challenge.png' });
});

test('walkthrough opens in place with captions and stops when closed', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Watch the demo' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'FROST Drill, start to finish' });
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  const video = page.locator('#walkthrough-video');
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.textTracks[0]?.kind)).toBe('captions');
  for (const file of ['demo.mp4', 'demo.vtt', 'demo-poster.jpg']) {
    expect((await page.request.head(`/${file}`)).ok(), file).toBe(true);
  }
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.paused)).toBe(true);
});
