// Dropout challenge: both signing attempts are computed by the WASM engine
// first, then the board replays those real results one protocol step at a time.
import { downloadJson, element, prefersReducedMotion } from './dom';
import type { Attempt, CryptoModule, Engine, Snapshot, Transcript } from './types';

type ChipState = 'idle' | 'committed' | 'sent' | 'withheld' | 'out';
type Verdict = 'pending' | 'rejected' | 'verified';
type Result = { first: Snapshot; fresh: Snapshot; withheld: Attempt; recovered: Attempt; transcript: Transcript };
type Options = { crypto: () => CryptoModule | null; labBusy: () => boolean };

const STEP_MS = 650;
const MESSAGE = 'Approve the community workshop';
const chipLabels: Record<ChipState, string> = {
  idle: 'Waiting', committed: 'Committed', sent: 'Share sent', withheld: 'Share withheld', out: 'Sitting out',
};
const verdictLabels: Record<Verdict, string> = { pending: 'Not run', rejected: 'Rejected', verified: 'Verified' };
const idleNotes = ['Run the experiment to see the coordinator’s verdict.', 'Alice and Bob try again without Carol.'];

function runExperiment(crypto: CryptoModule): Result {
  // A separate temporary group, so a prediction never resets the visitor's lab.
  let drill: Engine | undefined;
  try {
    drill = new crypto.Drill();
    const first: Snapshot = JSON.parse(drill.commit('[1,2,3]', MESSAGE));
    drill.sign();
    const withheld: Attempt = JSON.parse(drill.attempt('missing', ''));
    drill.reset_round();
    const fresh: Snapshot = JSON.parse(drill.commit('[1,2]', MESSAGE));
    drill.sign();
    const recovered: Attempt = JSON.parse(drill.attempt('honest', ''));
    if (withheld.aggregated || !recovered.valid || !recovered.transcript || first.group_key !== fresh.group_key) {
      throw new Error('Unexpected signing outcome. Run the experiment again.');
    }
    return { first, fresh, withheld, recovered, transcript: recovered.transcript };
  } finally {
    drill?.free();
  }
}

export function createChallenge({ crypto, labBusy }: Options) {
  const board = element('challenge-board');
  const status = element('challenge-status');
  const proof = element('challenge-proof');
  const buttons = [element<HTMLButtonElement>('predict-finish'), element<HTMLButtonElement>('predict-restart')];
  let transcript: Transcript | null = null;
  let playing = false;
  let timer = 0;

  const round = (index: number) => board.querySelector<HTMLElement>(`[data-round="${index}"]`)!;
  function setChips(index: number, states: ChipState[]) {
    round(index).querySelectorAll<HTMLElement>('[data-chip]').forEach((chip, i) => {
      chip.dataset.state = states[i];
      chip.querySelector('.chip-state')!.textContent = chipLabels[states[i]];
    });
  }
  function setVerdict(index: number, verdict: Verdict, note: string) {
    const node = round(index);
    node.dataset.verdict = verdict;
    node.querySelector('.round-verdict')!.textContent = verdictLabels[verdict];
    node.querySelector('.round-note')!.textContent = note;
  }
  function resetBoard() {
    setChips(1, ['idle', 'idle', 'idle']);
    setChips(2, ['idle', 'idle', 'out']);
    idleNotes.forEach((note, i) => setVerdict(i + 1, 'pending', note));
    proof.hidden = true;
  }
  function sync() {
    for (const button of buttons) {
      button.disabled = !crypto() || labBusy();
      // aria-disabled keeps keyboard focus on the chosen button during the replay.
      button.setAttribute('aria-disabled', String(playing));
    }
    element('challenge-retry').hidden = Boolean(crypto()) || labBusy();
    board.dataset.run = playing ? 'playing' : transcript ? 'done' : 'idle';
  }
  function replay(frames: Array<() => void>) {
    if (prefersReducedMotion()) {
      frames.forEach(frame => frame());
      return;
    }
    playing = true;
    let next = 0;
    const tick = () => {
      frames[next++]();
      if (next < frames.length) timer = window.setTimeout(tick, STEP_MS);
      else playing = false;
      sync();
    };
    tick();
  }
  function showResult(prediction: HTMLButtonElement, result: Result) {
    const correct = prediction.id === 'predict-restart';
    status.dataset.outcome = correct ? 'correct' : 'incorrect';
    status.textContent = `${correct ? 'Correct.' : 'Not this round.'} Alice and Bob’s shares were bound to all three commitments, so meeting the threshold was not enough. With fresh commitments for just their pair, the same group key produced a signature that verified.`;
    element('challenge-values').textContent = [
      `Group key, both rounds:   ${result.fresh.group_key}`,
      `Round 1 randomized key:   ${result.first.randomized_key}`,
      `Round 2 randomized key:   ${result.fresh.randomized_key}`,
      `Round 2 signature:        ${result.recovered.signature}`,
    ].join('\n');
    transcript = result.transcript;
    proof.hidden = false;
  }
  function run(prediction: HTMLButtonElement) {
    const module = crypto();
    if (!module || labBusy() || playing) return;
    window.clearTimeout(timer);
    transcript = null;
    resetBoard();
    for (const button of buttons) button.setAttribute('aria-pressed', String(button === prediction));
    delete status.dataset.outcome;
    let result: Result;
    try {
      result = runExperiment(module);
    } catch (error) {
      status.textContent = `Could not complete the challenge. ${error instanceof Error ? error.message : String(error)}`;
      sync();
      return;
    }
    status.textContent = 'Running both signing attempts on this device…';
    replay([
      () => setChips(1, ['committed', 'committed', 'committed']),
      () => setChips(1, ['sent', 'sent', 'withheld']),
      () => setVerdict(1, 'rejected', result.withheld.detail),
      () => setChips(2, ['committed', 'committed', 'out']),
      () => setChips(2, ['sent', 'sent', 'out']),
      () => { setVerdict(2, 'verified', result.recovered.detail); showResult(prediction, result); },
    ]);
    sync();
  }

  for (const button of buttons) button.addEventListener('click', () => run(button));
  element('challenge-export').addEventListener('click', () => {
    if (transcript) downloadJson(transcript, 'frost-drill-public-transcript.json');
  });
  resetBoard();
  return {
    sync,
    engineReady() { status.textContent = 'Make a prediction. Both signing attempts run on this device.'; },
    engineFailed() { status.textContent = 'The signing engine could not load. Retry to run the challenge.'; },
  };
}
