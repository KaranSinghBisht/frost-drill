import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('diagram connections stay attached to their nodes across viewport and state changes', async ({ page }) => {
  async function connectionError(lab: boolean) {
    return page.evaluate((lab) => {
      const svg = document.querySelector<SVGSVGElement>(lab ? '.wiring svg' : '.preview-wires')!;
      const sources = [...document.querySelectorAll<HTMLElement>(lab ? '.signer' : '[data-preview-signer]')];
      const target = document.querySelector(lab ? '.seal-orbit' : '.preview-seal')!.getBoundingClientRect();
      const errors = [...svg.querySelectorAll('path')].map((path, index) => {
        if (!path.getAttribute('d')) return Infinity;
        const source = sources[index].getBoundingClientRect();
        const matrix = path.getScreenCTM()!;
        const start = path.getPointAtLength(0).matrixTransform(matrix);
        const end = path.getPointAtLength(path.getTotalLength()).matrixTransform(matrix);
        return Math.max(
          Math.abs(start.x - source.left - source.width / 2),
          Math.abs(start.y - source.bottom),
          Math.abs(end.x - target.left - target.width / 2),
          Math.abs(end.y - target.top),
        );
      });
      return Math.max(...errors);
    }, lab);
  }
  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/#protocol');
    await page.reload();
    await page.evaluate(() => document.fonts.ready);
    await expect.poll(() => connectionError(false)).toBeLessThan(1.5);
    await page.getByRole('link', { name: 'Take this pair into the lab' }).click();
    await expect.poll(() => connectionError(true)).toBeLessThan(1.5);
    await page.getByRole('button', { name: 'Generate demo group', exact: true }).click();
    await page.getByRole('button', { name: 'Create nonce commitments' }).click();
    await expect.poll(() => connectionError(true)).toBeLessThan(1.5);
  }
});

test('landing leads into a guided real signature and explains an actual failed check', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('#headline')).toContainText('FROST');
  await expect(page.locator('.hero-art')).toBeVisible();
  await page.screenshot({ path: 'docs/landing-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.screenshot({ path: 'docs/landing-hero.png' });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('button', { name: 'Start a guided drill' }).click();
  await expect(page).toHaveURL(/#lab$/);
  await expect(page.locator('#drill-coach')).toBeVisible();
  await page.getByRole('button', { name: 'Generate demo group', exact: true }).click();
  await expect(page.locator('#coach-title')).toHaveText('Choose your quorum and intention.');
  await page.getByRole('button', { name: 'Create nonce commitments' }).click();
  await expect(page.locator('[data-wire="1"]')).toHaveClass(/wire-active/);
  await expect(page.locator('[data-wire="3"]')).not.toHaveClass(/wire-active/);
  await page.getByRole('button', { name: 'Produce signature shares' }).click();
  await page.getByRole('button', { name: 'Aggregate & verify' }).click();
  await expect(page.locator('.room')).toHaveAttribute('data-verdict', 'valid');
  await page.locator('#failure-mode').selectOption('corrupt');
  await page.getByRole('button', { name: 'Run failure test' }).click();
  await expect(page.locator('#coach-title')).toHaveText('The boundary held.');
  await expect(page.locator('[data-signer="1"]')).toHaveClass(/tampered/);
  await expect(page.locator('[data-wire="1"]')).toHaveClass(/wire-rejected/);
  await page.screenshot({ path: 'docs/lab-rejected.png', fullPage: true });
  await page.getByRole('link', { name: 'Back to the observatory' }).click();
  await page.getByRole('link', { name: 'Enter the lab' }).click();
  await expect(page.locator('.room')).toHaveAttribute('data-verdict', 'rejected');
  expect(errors).toEqual([]);
});

test('landing quorum selection carries into the signing lab', async ({ page }) => {
  await page.goto('/#protocol');
  await page.locator('[data-preview-signer="2"]').click();
  await page.locator('[data-preview-signer="3"]').click();
  await expect(page.locator('#preview-quorum')).toHaveText('2 of 3 selected. Your quorum is ready.');
  await page.getByRole('link', { name: 'Take this pair into the lab' }).click();
  await expect(page.getByRole('checkbox', { name: 'Select Bob' })).not.toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'Select Carol' })).toBeChecked();
  await page.getByRole('button', { name: 'Generate demo group', exact: true }).click();
  await page.getByRole('button', { name: 'Create nonce commitments' }).click();
  await expect(page.locator('[data-wire="2"]')).not.toHaveClass(/wire-active/);
  await expect(page.locator('[data-wire="3"]')).toHaveClass(/wire-active/);
});

for (const width of [360, 768, 1440]) {
  test(`landing and lab remain usable at ${width}px with reduced motion`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await expect(page.locator('.hero-art')).toHaveCSS('animation-name', 'none');
    if (width === 360) await page.screenshot({ path: 'docs/landing-mobile.png', fullPage: true });
    await page.getByRole('link', { name: 'Enter the lab' }).click();
    await expect(page.locator('#lab-title')).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 768) await page.screenshot({ path: 'docs/lab-tablet.png', fullPage: true });
  });
}

test('landing, lab, and field guide pass automated accessibility checks', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => document.fonts.ready);
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
  await page.getByRole('link', { name: 'Enter the lab' }).click();
  await expect(page.getByRole('button', { name: 'Generate demo group', exact: true })).toBeEnabled();
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
  await page.getByRole('button', { name: 'Field guide' }).click();
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
});

test('built styles keep every font same-origin for the production security policy', async ({ page }) => {
  await page.goto('/');
  const sheets = await page.locator('link[rel="stylesheet"]').evaluateAll(links => links.map(link => (link as HTMLLinkElement).href));
  expect(sheets.length).toBeGreaterThan(0);
  for (const sheet of sheets) {
    expect(await (await page.request.get(sheet)).text()).not.toContain('data:font');
  }
});
