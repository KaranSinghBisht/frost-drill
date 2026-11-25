import './style.css';
import exampleTranscript from '../docs/example-public-transcript.json?raw';
import { connectDiagram } from './diagram';

type Signer = { id: number; verifying_share: string; commitment: string | null; signature_share: string | null };
type Snapshot = { stage: number; group_key: string; randomized_key: string | null; signers: Signer[]; active_signers: number[]; message: string };
type Transcript = { format: string; version: number; suite: string; message: string; randomized_verifying_key: string; signature: string; signer_ids: number[]; threshold: number; total_signers: number; context: string };
type Attempt = { mode: string; aggregated: boolean; valid: boolean; signature: string | null; detail: string; transcript: Transcript | null };
type Verification = { valid: boolean; message: string; randomized_verifying_key: string; note: string };
type Engine = { snapshot(): string; commit(ids: string, message: string): string; sign(): string; attempt(mode: string, message: string): string; reset_round(): string; free(): void };
type CryptoModule = { default(): Promise<unknown>; Drill: new () => Engine; verify_transcript(input: string): string };

function element<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Missing interface element: ${id}`);
  return node as T;
}
const primary = element<HTMLButtonElement>('primary');
const message = element<HTMLTextAreaElement>('message');
const checkboxes = [...document.querySelectorAll<HTMLInputElement>('.selection input')];
const room = document.querySelector<HTMLElement>('.room')!;
const encoder = new TextEncoder();
const names = ['Alice', 'Bob', 'Carol'];
let crypto: CryptoModule | null = null;
let engine: Engine | null = null;
let snapshot: Snapshot | null = null;
let transcript: Transcript | null = null;
let verified = false;
let busy = false;
let logIndex = 0;
let loadAttempt = 0;
let importRevision = 0;
let guided = false;
let lastAttempt: Attempt | null = null;
let challengeTranscript: Transcript | null = null;
const predictionButtons = [
  element<HTMLButtonElement>('predict-finish'),
  element<HTMLButtonElement>('predict-restart'),
];
const TIMING = { copyFeedback: 1500 };

const lessons = [
  ['WHAT YOU’LL LEARN', 'A share is not a signature.', 'Two participants cooperate to create one ordinary signature. Neither secret share is sent to the coordinator.'],
  ['THE GROUP IS READY', 'Any two can form a quorum.', 'Alice + Bob, Alice + Carol, or Bob + Carol. Each pair can sign under the same group key. In this rehearsal, a trusted dealer creates all three shares.'],
  ['ROUND 1 · COMMITMENTS', 'Fresh nonces. Every time.', 'Each selected signer keeps fresh nonces secret and sends public commitments. The message and signing set are now fixed for this attempt.'],
  ['ROUND 2 · SIGNATURE SHARES', 'The secret stays with its signer.', 'Each participant combines their secret share, one-use nonces, and the signing package into a public signature share. The coordinator can now aggregate them.'],
  ['FINAL VERIFICATION', 'One ordinary RedPallas signature.', 'The ordinary RedDSA verifier accepted the signature. A fresh randomized verifying key was used for this round; the underlying group key stayed the same.'],
];

function log(text: string, kind = '') {
  const item = document.createElement('li');
  const index = document.createElement('span');
  index.className = 'log-index';
  index.textContent = String(++logIndex).padStart(2, '0');
  const value = document.createElement('span');
  value.textContent = text;
  item.className = kind ? `log-${kind}` : '';
  item.append(index, value);
  const list = element<HTMLOListElement>('log');
  list.append(item);
  if (list.children.length > 50) list.firstElementChild?.remove();
  list.scrollTop = list.scrollHeight;
}

function clearVerdict() {
  element('verdict').hidden = true;
  transcript = null;
  verified = false;
  lastAttempt = null;
}

function selectedIds() { return checkboxes.filter(input => input.checked).map(input => Number(input.value)); }

function render() {
  const stage = snapshot?.stage ?? 0;
  const ids = selectedIds();
  const activeStep = lastAttempt ? 4 : Math.max(stage, 1);
  room.dataset.stage = String(stage);
  room.dataset.verdict = lastAttempt ? (lastAttempt.valid ? 'valid' : 'rejected') : 'none';
  element('scene-title').textContent = lastAttempt && !lastAttempt.valid
    ? (lastAttempt.aggregated ? 'A different message. A failed check.' : 'The contribution check failed.')
    : ['Choose who signs.', 'One group. Three secret shares.', 'Fresh nonces committed.', 'Contributions are ready.', 'One signature. Verified.'][verified ? 4 : stage] ?? 'Start a fresh round.';
  element('wire-label').textContent = stage >= 3 ? 'SIGNATURE SHARES' : stage === 2 ? 'NONCE COMMITMENTS' : 'PUBLIC CONTRIBUTIONS';
  element('coordinator-title').textContent = verified ? 'One verified signature' : lastAttempt && !lastAttempt.valid ? 'Attempt rejected' : 'Coordinator';
  element('coordinator-note').textContent = verified ? 'An ordinary RedDSA verifier accepted this result.' : lastAttempt && !lastAttempt.valid ? (lastAttempt.aggregated ? 'The signature does not match the edited message.' : 'This signing set cannot produce an aggregate signature.') : 'Combines signature shares, not secret keys.';
  element('engine-state').textContent = crypto ? 'RedPallas engine ready' : busy ? 'Loading engine' : 'Engine unavailable';
  element('engine-state').classList.toggle('ready', Boolean(crypto));
  element('guided-toggle').setAttribute('aria-pressed', String(guided));
  element('drill-coach').hidden = !guided;
  element('coach-step').textContent = verified ? 'YOUR FIRST DRILL / COMPLETE' : `YOUR FIRST DRILL / ${String(Math.max(stage, 1)).padStart(2, '0')}`;
  const coaching = [
    ['First, form the group.', 'Generate temporary keys, then pick any two signers. No wallet or funds needed.'],
    ['Choose your quorum and intention.', 'Pick any two participants and enter a message. Create commitments to begin the first signing round.'],
    ['The commitments are in. Now contribute.', 'Each selected participant will create a signature share for this message. Their one-use nonces are consumed.'],
    ['Bring the contributions together.', 'Aggregate the shares. The ordinary RedDSA verifier will check whether they form a valid signature.'],
    ['You made a signature. Now test its limits.', 'Run a failure test, export the evidence, or start a fresh round with a different pair.'],
  ][verified ? 4 : Math.min(stage, 3)];
  element('coach-title').textContent = lastAttempt && !lastAttempt.valid ? 'The boundary held.' : coaching[0];
  element('coach-body').textContent = lastAttempt && !lastAttempt.valid ? 'The real cryptographic check rejected the altered attempt. Verify the original message again to recover, or try another failure.' : coaching[1];
  room.querySelectorAll<SVGPathElement>('[data-wire]').forEach(wire => {
    const id = Number(wire.dataset.wire);
    wire.classList.toggle('wire-active', stage >= 2 && Boolean(snapshot?.active_signers.includes(id)));
    wire.classList.toggle('wire-rejected', Boolean(lastAttempt && !lastAttempt.valid && (
      (lastAttempt.mode === 'missing' && id === snapshot?.active_signers.at(-1)) ||
      (lastAttempt.mode === 'corrupt' && id === snapshot?.active_signers[0])
    )));
  });
  document.querySelectorAll<HTMLElement>('.steps li').forEach((node, i) => {
    node.classList.toggle('complete', i + 1 < activeStep);
    if (i + 1 === activeStep) node.setAttribute('aria-current', 'step');
    else node.removeAttribute('aria-current');
  });
  checkboxes.forEach(input => {
    const id = Number(input.value);
    const card = input.closest<HTMLElement>('.signer')!;
    const signer = snapshot?.signers.find(signer => signer.id === id);
    const selected = input.checked;
    card.classList.toggle('selected', selected);
    card.classList.toggle('signed', Boolean(signer?.signature_share));
    card.classList.toggle('tampered', Boolean(lastAttempt?.mode === 'corrupt' && id === snapshot?.active_signers[0]));
    card.classList.toggle('withheld', Boolean(lastAttempt?.mode === 'missing' && id === snapshot?.active_signers.at(-1)));
    input.disabled = busy || stage > 1;
    card.querySelector('.signer-state')!.textContent = signer?.signature_share ? 'Share produced' : (selected ? (stage === 2 ? 'Committed' : 'Selected to sign') : 'Standing by');
    card.querySelector('.signer-detail')!.textContent = !snapshot ? 'Waiting for demo keys' : signer?.signature_share ? 'Nonces consumed' : signer?.commitment ? 'Nonce stays private' : 'Secret share in WASM';
    if (card.classList.contains('tampered')) card.querySelector('.signer-detail')!.textContent = 'Share replaced with zero';
    if (card.classList.contains('withheld')) card.querySelector('.signer-detail')!.textContent = 'Contribution withheld';
  });
  document.querySelectorAll<HTMLButtonElement>('[data-preview-signer]').forEach(button => {
    const selected = ids.includes(Number(button.dataset.previewSigner));
    button.setAttribute('aria-pressed', String(selected));
    button.querySelector('.preview-state')!.textContent = selected ? 'Selected' : 'Standing by';
    button.disabled = busy || stage > 1;
  });
  element('preview-quorum').textContent = stage > 1 ? 'Signing round locked. Use a fresh round to change the pair.' : ids.length >= 2 ? `${ids.length} of 3 selected. Your quorum is ready.` : 'Select at least two participants to form a quorum.';
  element<HTMLButtonElement>('copy-group').disabled = !snapshot;
  element('quorum-count').textContent = stage > 1 ? `${snapshot?.active_signers.length} signers in this round` : `${ids.length} selected / 2 required`;
  element('group-key').textContent = snapshot?.group_key ?? 'Generate a demo group to reveal its public key.';
  element('randomized-row').hidden = !snapshot?.randomized_key;
  element('randomized-key').textContent = snapshot?.randomized_key ?? '';
  const coordinatorStates = ['NOT STARTED', 'GROUP READY', 'COMMITMENTS IN', 'SHARES READY'];
  element('coordinator-state').textContent = lastAttempt
    ? (lastAttempt.valid ? 'VERIFIED' : 'REJECTED')
    : coordinatorStates[stage] ?? 'RESET REQUIRED';
  message.disabled = busy || stage > 1;
  message.setAttribute('aria-describedby', 'message-hint byte-count');
  const bytes = encoder.encode(message.value).length;
  element('byte-count').textContent = `${bytes} / 2048 bytes`;
  element('byte-count').style.color = bytes > 2048 ? 'var(--red)' : '';
  message.setAttribute('aria-invalid', String(bytes > 2048));
  const insufficient = stage <= 1 && ids.length < 2;
  const invalidMessage = stage <= 1 && (!message.value.trim() || bytes > 2048);
  primary.disabled = busy || !crypto || insufficient || invalidMessage;
  primary.textContent = busy ? 'Working locally…' : !crypto ? 'Cryptography unavailable' : [
    'Generate demo group', 'Create nonce commitments', 'Produce signature shares', 'Aggregate & verify',
  ][stage] ?? 'Start a fresh round';
  if (snapshot?.stage === 0) primary.textContent = 'Start a fresh round';
  if (lastAttempt) primary.textContent = 'Verify original message again';
  element('stage-help').textContent = insufficient ? 'Select at least two participants in the signing room.' : invalidMessage ? 'Enter a message from 1 to 2048 UTF-8 bytes.' : [
    'Start by generating three temporary key shares with a trusted dealer.',
    'Choose your quorum and message. Each selected signer will make fresh one-use nonce commitments.',
    'The message and signing set are fixed. Each signer will now produce a share and consume their nonces.',
    'Combine the shares, then check the result with the ordinary RedDSA verifier.',
  ][stage] ?? 'This round cannot be reused. Start a fresh signing round.';
  if (snapshot?.stage === 0) element('stage-help').textContent = 'This attempt ended. Start a fresh round to create new commitments.';
  element<HTMLButtonElement>('fresh-round').disabled = busy || !snapshot;
  element<HTMLButtonElement>('new-group').disabled = busy || !snapshot;
  element('failure-controls').hidden = stage !== 3;
  element<HTMLButtonElement>('run-failure').disabled = busy || stage !== 3;
  const corruptOption = document.querySelector<HTMLOptionElement>('#failure-mode option[value="corrupt"]')!;
  corruptOption.textContent = `Corrupt ${names[(snapshot?.active_signers[0] ?? 1) - 1]}’s signature share`;
  element<HTMLButtonElement>('export').disabled = !transcript || busy;
  element<HTMLInputElement>('transcript-file').disabled = !crypto || busy;
  element<HTMLButtonElement>('verify-example').disabled = !crypto || busy;
  for (const button of predictionButtons) button.disabled = !crypto || busy;
  element('challenge-retry').hidden = Boolean(crypto) || busy;
  const lesson = lessons[verified ? 4 : Math.min(stage, 3)];
  element('lesson-label').textContent = lesson[0];
  element('lesson-title').textContent = lesson[1];
  element('lesson-body').textContent = lesson[2];
  element('public-values').textContent = snapshot ? JSON.stringify(snapshot, null, 2) : 'Generate a demo group first.';
  element('lab').setAttribute('aria-busy', String(busy));
}

async function action(operation: () => void) {
  if (busy) return;
  busy = true;
  element('app-error').hidden = true;
  render();
  // Let the disabled state paint before synchronous WASM work.
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  try { operation(); }
  catch (error) {
    if (engine) snapshot = JSON.parse(engine.snapshot());
    const detail = error instanceof Error ? error.message : String(error);
    element('app-error').textContent = `${detail} You can start a fresh round to try again.`;
    element('app-error').hidden = false;
    log(detail, 'error');
  } finally { busy = false; render(); }
}

async function loadCrypto() {
  if (busy) return;
  busy = true;
  primary.textContent = 'Loading cryptography…';
  primary.disabled = true;
  element('retry-load').hidden = true;
  try {
    const modulePath = new URL(`${import.meta.env.BASE_URL}wasm/frost_drill_crypto.js?attempt=${loadAttempt++}`, document.baseURI).href;
    const module: CryptoModule = await import(/* @vite-ignore */ modulePath);
    await module.default();
    crypto = module;
    element('challenge-status').textContent = 'Choose a prediction to run both signing attempts locally.';
    element('log').replaceChildren();
    logIndex = 0;
    log('RedPallas WebAssembly ready. All signing happens on this device.');
    element('app-error').hidden = true;
  } catch {
    crypto = null;
    element('challenge-status').textContent = 'The signing engine could not load. Retry to run the challenge.';
    element('app-error').textContent = 'Could not load the cryptography engine. Retry loading or refresh this page. No signing operation has run.';
    element('app-error').hidden = false;
    element('retry-load').hidden = false;
    log('Cryptography engine did not load. No signing operation has run.', 'error');
  } finally { busy = false; render(); }
}

primary.addEventListener('click', () => action(() => {
  if (!crypto) return;
  if (!engine) {
    engine = new crypto.Drill();
    snapshot = JSON.parse(engine.snapshot());
    clearVerdict();
    log('Trusted dealer generated a temporary 2-of-3 group. Secret shares stay inside WASM.');
  } else if (snapshot?.stage === 1) {
    snapshot = JSON.parse(engine.commit(JSON.stringify(selectedIds()), message.value));
    clearVerdict();
    log(`${snapshot!.active_signers.map(id => names[id - 1]).join(' + ')} committed fresh nonces. Message and signing set locked.`);
    log('A fresh randomized verifying key was derived for this signing round.');
  } else if (snapshot?.stage === 2) {
    snapshot = JSON.parse(engine.sign());
    log(`${snapshot!.active_signers.length} signature shares produced. Secret nonces consumed exactly once.`);
  } else if (snapshot?.stage === 3) {
    showAttempt(JSON.parse(engine.attempt('honest', '')));
  } else {
    snapshot = JSON.parse(engine.reset_round());
    clearVerdict();
    log('Round reset. Fresh nonce commitments are required.');
  }
}));

function showAttempt(attempt: Attempt) {
  lastAttempt = attempt;
  const verdict = element('verdict');
  verdict.hidden = false;
  verdict.classList.toggle('rejected', !attempt.valid);
  element('verdict-title').textContent = attempt.valid ? 'Signature verified.' : attempt.aggregated ? 'Changed message rejected.' : attempt.mode === 'missing' ? 'Missing share rejected.' : 'Corrupted share rejected.';
  element('verdict-detail').textContent = attempt.detail;
  element('signature-bytes').textContent = attempt.signature ? `SIGNATURE / 64 BYTES\n${attempt.signature}` : 'No aggregate signature was produced.';
  transcript = attempt.transcript;
  verified = attempt.valid;
  log(attempt.valid ? 'Aggregate signature accepted by the ordinary RedDSA verifier.' : attempt.detail, attempt.valid ? 'success' : 'error');
}

element('fresh-round').addEventListener('click', () => action(() => {
  if (!engine) return;
  snapshot = JSON.parse(engine.reset_round());
  clearVerdict();
  log('Fresh round started. Group key retained; old commitments, shares, and randomizer discarded.');
}));
element('new-group').addEventListener('click', () => action(() => {
  if (!crypto) return;
  const next = new crypto.Drill();
  engine?.free();
  engine = next;
  snapshot = JSON.parse(engine.snapshot());
  clearVerdict();
  log('A new temporary group replaced the previous group. Its public key is different.');
}));
message.addEventListener('input', render);
checkboxes.forEach(input => input.addEventListener('change', render));
element('retry-load').addEventListener('click', loadCrypto);

const failureMode = element<HTMLSelectElement>('failure-mode');
failureMode.addEventListener('change', () => {
  element('changed-message-field').hidden = failureMode.value !== 'message';
  element('failure-explanation').textContent = {
    missing: 'Once a signing set is committed, dropping a share aborts that attempt. Start a fresh round with another pair.',
    corrupt: 'Replace one signature share with a zero scalar. The coordinator must reject it during aggregation.',
    message: 'Keep the signature but verify it against a different message. Even a one-character edit must fail.',
  }[failureMode.value] ?? '';
});
element('run-failure').addEventListener('click', () => action(() => {
  if (!engine) return;
  const altered = failureMode.value === 'message' ? element<HTMLTextAreaElement>('changed-message').value : '';
  if (failureMode.value === 'message' && altered === snapshot?.message) throw new Error('Change the message to test tampering.');
  showAttempt(JSON.parse(engine.attempt(failureMode.value, altered)));
}));

function downloadTranscript(transcript: Transcript) {
  const blob = new Blob([JSON.stringify(transcript, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'frost-drill-public-transcript.json';
  link.click();
  URL.revokeObjectURL(url);
}
element('export').addEventListener('click', () => {
  if (!transcript) return;
  downloadTranscript(transcript);
  log('Public transcript exported. It contains the message, signature, and public key; no secret shares or nonces.');
});

element<HTMLInputElement>('transcript-file').addEventListener('change', async event => {
  const input = event.currentTarget as HTMLInputElement;
  const file = input.files?.[0];
  if (!file || !crypto) return;
  input.value = '';
  await checkTranscript(async () => {
    if (file.size > 65536) throw new Error('File exceeds 64 KiB. Choose a smaller public transcript.');
    return file.text();
  });
});

async function checkTranscript(read: () => Promise<string>, source = 'file') {
  const verifier = crypto;
  if (!verifier) return;
  const revision = ++importRevision;
  const result = element('import-result');
  result.className = 'import-result';
  result.textContent = 'Verifying locally…';
  try {
    const text = await read();
    if (revision !== importRevision) return;
    const report: Verification = JSON.parse(verifier.verify_transcript(text));
    const label = source === 'example' ? 'Bundled example · ' : '';
    result.className = `import-result ${report.valid ? 'valid' : 'invalid'}`;
    const verdict = report.valid ? 'Signature valid for this message and key.' : 'Signature rejected: the message, key, or signature does not match.';
    result.textContent = `${label}${verdict}\n\nMessage: ${report.message}\nRandomized public key: ${report.randomized_verifying_key}`;
    log(`Checked the ${source} with the ordinary RedDSA verifier.`, report.valid ? 'success' : 'error');
  } catch (error) {
    if (revision !== importRevision) return;
    result.className = 'import-result invalid';
    result.textContent = `Could not verify this ${source}: ${error instanceof Error ? error.message : String(error)}`;
  }
}

element('verify-example').addEventListener('click', () => {
  void checkTranscript(async () => exampleTranscript, 'example');
});
element('challenge-retry').addEventListener('click', loadCrypto);
element('challenge-export').addEventListener('click', () => {
  if (challengeTranscript) downloadTranscript(challengeTranscript);
});

for (const button of predictionButtons) {
  button.addEventListener('click', () => runDropoutChallenge(button));
}

function runDropoutChallenge(prediction: HTMLButtonElement) {
  if (!crypto || busy) return;
  // This temporary group is separate so a prediction cannot reset the user's lab.
  let drill: Engine | undefined;
  const status = element('challenge-status');
  challengeTranscript = null;
  element('challenge-proof').hidden = true;
  for (const button of predictionButtons) {
    button.setAttribute('aria-pressed', String(button === prediction));
  }
  try {
    drill = new crypto.Drill();
    const message = 'Approve the community workshop';
    const first: Snapshot = JSON.parse(drill.commit('[1,2,3]', message));
    drill.sign();
    const withheld: Attempt = JSON.parse(drill.attempt('missing', ''));
    drill.reset_round();
    const fresh: Snapshot = JSON.parse(drill.commit('[1,2]', message));
    drill.sign();
    const recovered: Attempt = JSON.parse(drill.attempt('honest', ''));
    if (withheld.aggregated || !recovered.valid || !recovered.transcript || first.group_key !== fresh.group_key) {
      throw new Error('Unexpected signing outcome. Run the experiment again.');
    }
    challengeTranscript = recovered.transcript;
    const verdict = prediction.id === 'predict-restart' ? 'Correct.' : 'This round failed.';
    status.textContent = `${verdict} Alice and Bob’s shares were bound to all three commitments. With fresh commitments for just their pair, the same group produced a signature that verified.`;
    element('challenge-values').textContent = [
      'Round 1 · Alice, Bob and Carol committed',
      'Only Alice and Bob’s shares reached the coordinator.',
      withheld.detail,
      '',
      'Round 2 · Alice and Bob committed again',
      recovered.detail,
      '',
      `Group key for both rounds: ${fresh.group_key}`,
      `Round 1 randomized key: ${first.randomized_key}`,
      `Round 2 randomized key: ${fresh.randomized_key}`,
    ].join('\n');
    element('challenge-proof').hidden = false;
  } catch (error) {
    status.textContent = `Could not complete the challenge. ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    drill?.free();
  }
}

const guide = element<HTMLDialogElement>('guide');
for (const id of ['guide-open', 'guide-inline']) element(id).addEventListener('click', () => guide.showModal());
element('guide-close').addEventListener('click', () => guide.close());
guide.addEventListener('click', event => {
  if (event.target !== guide) return;
  const rect = guide.getBoundingClientRect();
  if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) guide.close();
});

function setRoute(focus = true) {
  const hash = window.location.hash;
  const inLab = hash === '#lab' || hash === '#verify';
  document.body.dataset.view = inLab ? 'lab' : 'landing';
  element('landing-view').hidden = inLab;
  element('lab-view').hidden = !inLab;
  document.title = inLab ? 'The signing room — FROST Drill' : 'FROST Drill — Trust is a group effort.';
  requestAnimationFrame(() => {
    if (hash === '#verify') {
      element('verify').scrollIntoView({ behavior: 'instant' });
    } else if (hash === '#challenge') {
      element('challenge').scrollIntoView({ behavior: 'instant' });
      if (focus) element('challenge-title').focus({ preventScroll: true });
    } else if (hash === '#protocol') {
      element('protocol').scrollIntoView({ behavior: 'instant' });
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' });
      if (inLab && focus) element('lab-title').focus({ preventScroll: true });
    }
  });
}
window.addEventListener('hashchange', () => setRoute());
for (const id of ['start-guided', 'start-guided-bottom']) {
  element(id).addEventListener('click', () => {
    guided = true;
    window.location.hash = 'lab';
    setRoute();
    render();
  });
}
element('guided-toggle').addEventListener('click', () => { guided = !guided; render(); });
element('coach-close').addEventListener('click', () => {
  guided = false;
  render();
  element('guided-toggle').focus();
});
document.querySelectorAll<HTMLButtonElement>('[data-preview-signer]').forEach(button => {
  button.addEventListener('click', () => {
    if (busy || (snapshot?.stage ?? 0) > 1) return;
    const input = checkboxes.find(input => input.value === button.dataset.previewSigner)!;
    input.checked = !input.checked;
    render();
  });
});
for (const [buttonId, keyId] of [['copy-group', 'group-key'], ['copy-randomized', 'randomized-key']]) {
  const button = element<HTMLButtonElement>(buttonId);
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(element(keyId).textContent ?? '');
      button.textContent = 'Copied';
    } catch {
      button.textContent = 'Select text';
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(element(keyId));
      selection?.removeAllRanges(); selection?.addRange(range);
    }
    window.setTimeout(() => { button.textContent = 'Copy'; }, TIMING.copyFeedback);
  });
}

connectDiagram(
  document.querySelector<SVGSVGElement>('.preview-wires')!,
  [...document.querySelectorAll<HTMLButtonElement>('[data-preview-signer]')],
  document.querySelector<HTMLElement>('.preview-seal')!,
);
connectDiagram(
  document.querySelector<SVGSVGElement>('.wiring svg')!,
  [...document.querySelectorAll<HTMLElement>('.signer')],
  document.querySelector<SVGCircleElement>('.seal-orbit')!,
);
setRoute(false);
render();
void loadCrypto();
