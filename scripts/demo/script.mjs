// The walkthrough: what is said, what the caption shows, and what happens in
// the real app at the start of each line. `say` spells names the way they
// should be pronounced; `show` is the caption text.
import { expect } from '@playwright/test';

export const MESSAGE = 'Fund the Zcash India meetup';
const EDITED = 'Fund the Zcash Europe meetup';

export const scenes = [
  {
    chapter: 'What it is',
    lines: [
      { say: 'FROST lets a group share one Z-cash signing key. No single device can sign alone.', show: 'FROST lets a group share one Zcash signing key. No single device can sign alone.' },
      { say: 'FROST Drill lets you try it in your browser, with the same Red-Pallas signatures that Z-cash Orchard uses.', show: 'FROST Drill lets you try it in your browser, with the same RedPallas signatures Zcash Orchard uses.',
        run: async ({ stage, page }) => { await stage.point(page.getByRole('button', { name: 'Start a guided drill' }), { ms: 1100 }); } },
    ],
  },
  {
    chapter: 'The dropout question',
    lines: [
      { say: 'Start with a question. Alice, Bob and Carol all commit to a two-of-three signing round.', show: 'Start with a question. Alice, Bob and Carol all commit to a two-of-three signing round.',
        run: async ({ stage, page }) => { await stage.scrollTo(page.locator('#challenge'), { margin: 0, ms: 1500 }); await stage.point(page.locator('#challenge-board [data-round="1"] h3'), { ms: 900 }); } },
      { say: 'Then Carol withholds her share. Can Alice and Bob still finish?', show: 'Then Carol withholds her share. Can Alice and Bob still finish?',
        run: async ({ stage, page }) => { await stage.point(page.locator('#predict-finish'), { ms: 1300 }); await stage.wait(1.4); await stage.press(page.locator('#predict-finish')); } },
    ],
  },
  {
    chapter: 'The answer',
    lines: [
      { say: 'No. Their shares were bound to all three commitments, so the coordinator rejects the round.', show: 'No. Their shares were bound to all three commitments, so the coordinator rejects the round.',
        run: async ({ stage, page }) => { await stage.point(page.locator('#challenge-board [data-round="1"] .round-verdict'), { ms: 900 }); await expect(page.locator('#challenge-status')).toContainText('Not this round.'); } },
      { say: 'With fresh commitments from just the two of them, the same group key signs, and the signature verifies.', show: 'With fresh commitments from just the two of them, the same group key signs — and the signature verifies.',
        run: async ({ stage, page }) => {
          await stage.point(page.locator('#challenge-board [data-round="2"] .round-verdict'), { ms: 900 });
          await stage.wait(1.2);
          await stage.scrollTo(page.locator('#challenge-board'), { margin: 28, ms: 700 });
          await stage.press(page.getByText('Compare the public keys', { exact: true }));
          await expect(page.locator('#challenge-values')).toContainText('Round 2 randomized key');
        } },
    ],
  },
  {
    chapter: 'Set up your own round',
    lines: [
      { say: 'Now run your own round. A trusted dealer creates three temporary key shares.', show: 'Now run your own round. A trusted dealer creates three temporary key shares.',
        run: async ({ stage, page }) => {
          await stage.scrollTo(page.locator('.closing'), { margin: 120, ms: 800 });
          await stage.press(page.locator('#start-guided-bottom'), { ms: 500 });
          await stage.wait(0.3);
          await stage.scrollTo(page.locator('#drill-coach'), { margin: 16, ms: 700 });
          await stage.press(page.getByRole('button', { name: 'Generate demo group', exact: true }));
        } },
      { say: 'Pick who signs, then write the message they will approve.', show: 'Pick who signs, then write the message they will approve.',
        run: async ({ stage, page }) => {
          await stage.press(page.locator('[data-signer="2"] .monogram'));
          await stage.press(page.locator('[data-signer="3"] .monogram'));
          await stage.press(page.locator('#message'));
          await page.keyboard.press('ControlOrMeta+A');
          await page.keyboard.type(MESSAGE, { delay: 26 });
        } },
    ],
  },
  {
    chapter: 'Two rounds, one signature',
    lines: [
      { say: 'Round one. Each signer commits fresh, one-time nonces.', show: 'Round one. Each signer commits fresh, one-time nonces.',
        run: async ({ stage, page }) => { await stage.press(page.getByRole('button', { name: 'Create nonce commitments', exact: true })); } },
      { say: 'Round two. Each produces a signature share.', show: 'Round two. Each produces a signature share.',
        run: async ({ stage, page }) => { await stage.press(page.getByRole('button', { name: 'Produce signature shares', exact: true })); } },
      { say: 'The coordinator combines them into one ordinary Red-Pallas signature, and the standard verifier accepts it.', show: 'The coordinator combines them into one ordinary RedPallas signature, and the standard verifier accepts it.',
        run: async ({ stage, page }) => {
          await stage.wait(0.8);
          await stage.press(page.getByRole('button', { name: 'Aggregate & verify', exact: true }));
          await expect(page.locator('#verdict-title')).toHaveText('Signature verified.');
          await stage.wait(1.2);
          await stage.point(page.locator('#verdict-title'), { ms: 900 });
        } },
    ],
  },
  {
    chapter: 'Check it anywhere',
    lines: [
      { say: 'Export the public transcript: the message, the signature and the public key. No secrets.', show: 'Export the public transcript: the message, the signature and the public key. No secrets.',
        run: async ({ stage, page }) => {
          await stage.scrollTo(page.locator('#verify'), { margin: 24, ms: 1000 });
          await stage.exportTranscript(page.getByRole('button', { name: 'Export public transcript' }));
          await stage.chooseTranscript(page.locator('#transcript-file'));
          await expect(page.locator('#import-result')).toContainText('Signature valid');
          await stage.point(page.locator('#import-result'), { ms: 700 });
        } },
      { say: 'Here, the bundled Rust verifier confirms the same signature from the command line.', show: 'The bundled Rust verifier confirms the same signature from the command line.',
        run: async ({ stage }) => { await stage.showTerminal(); await stage.wait(3.5); await stage.hideCard(); } },
    ],
  },
  {
    chapter: 'Then break it',
    lines: [
      { say: 'Then break it. Corrupt one share, and aggregation fails.', show: 'Then break it. Corrupt one share, and aggregation fails.',
        run: async ({ stage, page }) => {
          await stage.scrollTo(page.locator('#failure-controls'), { margin: 150, ms: 900 });
          await stage.choose(page.locator('#failure-mode'), 'corrupt');
          await stage.press(page.getByRole('button', { name: 'Run failure test' }));
          await expect(page.locator('#verdict-title')).toHaveText('Corrupted share rejected.');
        } },
      { say: 'Change one word of the message, and verification fails.', show: 'Change one word of the message, and verification fails.',
        run: async ({ stage, page }) => {
          await stage.scrollTo(page.locator('#failure-controls'), { margin: 150, ms: 700 });
          await stage.choose(page.locator('#failure-mode'), 'message');
          await page.locator('#changed-message').fill(EDITED);
          await stage.press(page.getByRole('button', { name: 'Run failure test' }));
          await expect(page.locator('#verdict-title')).toHaveText('Changed message rejected.');
        } },
    ],
  },
  {
    chapter: 'Try it',
    lines: [
      { say: 'FROST Drill. Demo keys, real cryptography, no funds at risk.', show: 'FROST Drill. Demo keys, real cryptography, no funds at risk.',
        run: async ({ stage }) => { await stage.showOutro(); } },
      { say: 'Open source under the MIT license. Built for Z-cash India.', show: 'Open source under the MIT license. Built for Zcash India.' },
    ],
  },
];
