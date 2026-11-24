import { test, expect, type Page } from '@playwright/test';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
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
  await writeFile('docs/example-public-transcript.json', text);
  expect(errors).toEqual([]);
});

for (const [mode, title] of [['missing', 'Missing share rejected.'], ['corrupt', 'Corrupted share rejected.'], ['message', 'Changed message rejected.']]) {
  test(`cryptographic ${mode} failure and recovery`, async ({ page }) => {
    await openLab(page);
    await sign(page);
    await page.locator('#failure-mode').selectOption(mode);
    await page.getByRole('button', { name: 'Run failure test' }).click();
    await expect(page.locator('#verdict-title')).toHaveText(title);
    await expect(page.getByRole('button', { name: 'Export public transcript' })).toBeDisabled();
    await page.getByRole('button', { name: 'Aggregate & verify' }).click();
    await expect(page.locator('#verdict-title')).toHaveText('Signature verified.');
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
