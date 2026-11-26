# FROST Drill

**A hands-on lab for FROST threshold signatures on Zcash.** Three people share one signing key. Any two can sign. Run the whole protocol in your browser with the real RedPallas cryptography Zcash Orchard uses, then break it and watch exactly where it fails.

**[Try the dropout challenge](https://frost-drill.vercel.app/#challenge) · [Open the signing lab](https://frost-drill.vercel.app/#lab) · [Watch the 92-second demo](https://frost-drill.vercel.app/demo.mp4)**

Built for Zcash India’s **Build on Zcash** bounty, in the FROST and Education & Adoption directions. MIT licensed. No wallet, funds, account or node needed.

[![Watch the 92-second demo: FROST Drill running in a browser](public/demo-poster.jpg)](https://frost-drill.vercel.app/demo.mp4)

## Start with one question

Alice, Bob and Carol all commit to a 2-of-3 signing round. Then Carol withholds her share. The threshold is two, so can Alice and Bob still finish?

Make a prediction. The browser runs both attempts and replays them step by step: the coordinator rejects the first round, then the same group key signs after Alice and Bob make fresh commitments. Compare the keys from both rounds and download the signature that verified.

![The dropout challenge after both rounds have run](docs/challenge.png)

## Try it in a workshop

Give learners one minute to predict the outcome and study both rounds. Ask which public key stayed the same, which changed, and why meeting the threshold was not enough in the first attempt. Each prediction creates a temporary group and leaves any signing session already open in the lab untouched.

In the signing room, learners choose their own pair and message, walk through both FROST rounds and try a missing share, corrupted share or changed message. The standalone verifier accepts their export or checks a bundled signed example with one click. [Open the transcript verifier](https://frost-drill.vercel.app/#verify).

![The FROST Drill signing room](docs/lab-desktop.png)

## Who it is for

Zcash learners, wallet developers, and workshop facilitators who want to see the difference between secret key shares, public nonce commitments, signature shares, and an aggregate signature. Every result is computed with real Rust cryptography compiled to WebAssembly. There are no hardcoded success or failure verdicts.

## Try the experiment

1. **Generate a demo group.** A trusted dealer creates three temporary secret shares and a group public key with a threshold of two.
2. **Choose any two participants or all three.** Enter a message and create fresh nonce commitments. This fixes the message and the signing set for this attempt.
3. **Produce signature shares.** Each selected participant uses its secret share and one-use nonces. The nonces are consumed before the signing operation can be retried.
4. **Aggregate and verify.** FROST validates and combines the shares. The ordinary `reddsa::VerificationKey<orchard::SpendAuth>` verifier independently checks the resulting RedPallas signature.
5. **Test a failure.** Withhold a committed signer’s share, replace a share with a zero scalar, or change the message being verified. Aggregation or verification rejects the altered attempt.
6. **Try another pair.** Start a fresh round, switch signers, and sign again. The group key stays the same; commitments and the randomized verifying key change.
7. **Check outside the session.** Export the public transcript, then verify it in a fresh browser session or with the native Rust CLI.

An aborted attempt cannot silently switch to another pair: it needs a fresh signing round. No nonce reuse demonstration or private-key reconstruction is implemented.

## Run locally

Prerequisites: **Node.js 22.12+** (or a supported newer version), npm, and stable Rust installed through [Rustup](https://rustup.rs/). The first build downloads dependencies and the wasm-bindgen helper. No API keys, accounts, wallet connection, funds, or Zcash node are needed.

```sh
git clone https://github.com/KaranSinghBisht/frost-drill.git
cd frost-drill
rustup target add wasm32-unknown-unknown --toolchain stable
npm ci
npm run build
npm run dev
```

Open the URL Vite prints, usually `http://127.0.0.1:5173`. For the production build:

```sh
npm run preview
```

Serve `dist/` through any static HTTPS host. The relative Vite base supports a GitHub Pages project subdirectory. WebAssembly must be served as `application/wasm`; do not open `index.html` directly with `file://`. No server application or database is needed. Static hosting receives ordinary asset requests, including the visitor’s IP, but the app does not send it messages, keys, transcripts, or signing data. Once the engine has loaded, the lab works without a network connection. There is no service worker for offline reloads.

The build helper resolves Rustup’s stable compiler explicitly because some Macs also have Homebrew Rust on their PATH.

## Verify a browser export with Rust

```sh
cargo run --manifest-path crates/crypto/Cargo.toml --example verify -- /path/to/transcript.json
```

The CLI prints a JSON report and returns exit code `0` for a valid message/signature/key tuple, and a nonzero code for invalid signatures or malformed files. Try changing one character in `message` while retaining the signature. [An example public transcript](docs/example-public-transcript.json) is included for convenience; the app generates fresh keys for your own run.

### What a valid transcript proves

A valid signature matches the **included message and randomized public key**. A file can supply a different key and a signature made by that key, so compare the key through an independently trusted channel before attributing it to anyone. Signer IDs, threshold, and context are **unauthenticated annotations**. A transcript is neither proof of signer identity nor proof of a Zcash payment.

Exports contain the message, randomized public key, signature, and explanatory metadata. Secret signing shares, secret nonces, and randomizer seeds are not exported. Messages are visible in exported files.

## How it works

```mermaid
flowchart TD
  Dealer[Trusted dealer: temporary 2-of-3 group] --> A[Alice secret share]
  Dealer --> B[Bob secret share]
  Dealer --> C[Carol secret share]
  A --> R1[Selected signers create fresh nonce commitments]
  B --> R1
  C --> R1
  R1 --> Package[Coordinator fixes message and signing set]
  Package --> R2[Selected signers create signature shares]
  R2 --> Aggregate[FROST validates and aggregates shares]
  Aggregate --> Verify[Ordinary RedDSA verifier checks final signature]
  Verify --> Export[Public transcript: message + key + signature]
```

- **Cryptography:** Zcash Foundation `reddsa = 0.5.2` with the experimental `frost` feature, using `frost-core` / `frost-rerandomized` 3.0.0 and the RedPallas ciphersuite.
- **Re-randomization:** `RandomizedParams::new_from_commitments`, then `sign_with_randomizer_seed` and `aggregate`.
- **Browser boundary:** the Rust engine holds secret shares and nonces in WASM memory. JavaScript receives public snapshots. This boundary is an implementation separation, not protection against malicious code executing in the same browser.
- **Randomness:** OS randomness natively and browser Web Crypto via `getrandom` in WASM.
- **Frontend:** TypeScript, HTML, CSS, Vite; self-hosted Anton, Manrope, and IBM Plex Mono. No runtime UI framework, analytics, remote fonts, wallet extension, or remote API. Font licenses ship in `public/licenses/`.
- **Storage:** no localStorage, cookies, IndexedDB, or saved keys. Reloading loses the demo group. This does not promise secure erasure from browser or system memory.

The `reddsa` version is pinned because the 0.6 series no longer exposes the same FROST integration. ZIP 312 and the upstream FROST feature remain experimental; this app is not audited. Dependencies are reused through their published libraries; the application and its tests are new code.

## Mainnet or testnet?

**Neither.** This is a local signature-protocol rehearsal. RedPallas is used for Orchard spend authorization, but these arbitrary message signatures are not transactions. The app does not construct a PCZT, build a Zcash transaction, generate a zero-knowledge proof, request a wallet seed, connect to mainnet/testnet, or broadcast anything.

All three signers and the trusted dealer share one browser process. The app does **not** provide independent custody, distributed key generation, authenticated communication, a production coordinator, or a usable multisignature wallet. The coordinator role is modeled separately in code, but the application process holds all demo shares. Never use these keys to hold funds.

## Validation

```sh
npm run test:crypto
npx playwright install chromium
npm run build
npm run test:e2e
```

The Rust suite covers all signer pairs and all three signers; missing and corrupted shares; edited messages; invalid signer sets; UTF-8 byte limits; nonce reuse prevention; fresh-round key behavior; malformed transcripts; tampering; and the limit on authenticated metadata.

**11 Rust tests and 23 browser tests pass locally.** The browser suite exercises actual WASM signing,
downloaded transcript verification with the native CLI, failure/recovery paths, new signer pairs,
offline operation after loading, engine-load recovery, unsafe file input, guided mode, route state,
participant selection from the landing, the staged dropout replay and its reduced-motion path, dropout
recovery with an independent group, bundled example verification, the in-page demo player with captions,
fonts that stay same-origin for the production security policy,
and phone/tablet/desktop widths. Axe checks cover the landing,
lab, and field guide against WCAG A/AA rules; these automated checks do not replace a full accessibility
audit. Screenshots are saved under `docs/`.

## Package for Vercel

Build and test locally, then package the exact static output. This avoids requiring a Rust/WASM
toolchain inside Vercel's remote build environment:

```sh
npm run build
npm run test
npm run package:vercel
# Link your own Vercel project, then deploy the tested artifact:
vercel deploy --prebuilt --prod
```

The packaging script creates `.vercel/output/` using Vercel's Build Output API. It includes the
WebAssembly MIME override, immutable caching for hashed assets, and security headers with a CSP that
allows the same-origin WASM engine. No credentials or repository source files are packaged.

## Scope and next steps

The MVP’s contribution is a Zcash-specific, inspectable signing and failure rehearsal, with exported evidence verifiable through the ordinary RedDSA API. General FROST demos and the Foundation’s CLI already exist; this is not a new cryptographic protocol.

Next: independent participant contexts, authenticated message exchange, distributed key generation, and a carefully scoped PCZT/testnet workflow. Those require a different security model and are outside this submission.

## Sources and acknowledgments

- [ZF FROST Book](https://frost.zfnd.org/)
- [Zcash Foundation FROST tools](https://github.com/ZcashFoundation/frost-tools)
- [Pinned RedPallas implementation and example](https://github.com/ZcashFoundation/reddsa/tree/0.5.2/src/frost)
- [ZIP 312: FROST for Zcash](https://zips.z.cash/zip-0312)
- [Zcash protocol specification](https://zips.z.cash/protocol/protocol.pdf)
- [Existing general Ed25519 FROST educational demo](https://github.com/systemslibrarian/crypto-lab-frost-threshold), reviewed for differentiation; no code reused.

## The demo video

The [92-second demo](https://frost-drill.vercel.app/demo.mp4) is a recording of the production build, driven by a script. It shows the dropout challenge, a fresh signing round with a different pair, the exported transcript checked in the page and again by the native Rust CLI, then a corrupted share and an edited message being rejected. The recorder asserts each outcome before it continues, so nothing on screen is staged. The pointer, captions, terminal card and end card are an overlay added by the recorder; narration is an ElevenLabs synthetic voice. [Captions and timing](docs/demo/timeline.json).

To record it again you need `ffmpeg`, a production preview on port 4173, and an ElevenLabs key in `ELEVENLABS_API_KEY` (see `.env.example`). Narration is cached, so only reworded lines are generated again.

```sh
npm run build && npm run preview -- --port 4173 &
npm run demo
```

## Project layout

| Path | What it holds |
|---|---|
| `crates/crypto/` | Rust engine: dealer key generation, both FROST rounds, failure modes, transcript verification, and the `verify` CLI |
| `src/` | TypeScript UI: the signing lab (`main.ts`), dropout challenge (`challenge.ts`), demo player, styles |
| `tests/` | Playwright end-to-end and accessibility tests against the real WASM build |
| `scripts/` | WASM build helper, Vercel packaging, and the demo recorder (`record-demo.mjs`, `demo/`) |
| `docs/` | Screenshots, an example transcript, asset provenance and deployment notes |

## License

[MIT](LICENSE), by Karan Singh Bisht. Upstream dependencies retain their respective licenses. Zcash marks remain the property of their respective owners. See [asset provenance](docs/ASSETS.md) for the illustration, official mark, fonts, and demo production. Generated design references in `docs/` are mockups, not screenshots of the running app.
