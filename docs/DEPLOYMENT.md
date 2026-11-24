# Production deployment

- Public URL: https://frost-drill.vercel.app
- Deployed: November 24, 2026.
- Platform: Vercel, static Build Output API artifact.
- Project: `frost-drill` (`prj_7YtjyRWISnr2ptLsVoVphaYdTzqR`).
- Owner: Karan Singh Bisht's projects.
- Deployment: `dpl_4j84Vyfz89pmeyKkZwJ1Tcv1cyGB`, target production, READY.
- Inspector: https://vercel.com/karan-singh-bishts-projects-3b89b238/frost-drill/4j84Vyfz89pmeyKkZwJ1Tcv1cyGB

The validated local static build was uploaded directly. No GitHub repository was pushed or connected.
No Telegram or X message was sent. The source is a fresh local repository without a published commit.

## Verification

11 Rust tests and 17 browser tests pass locally. Browser checks include real WASM signing,
native-CLI transcript verification, all failure cases, route/session preservation, guided mode,
UTF-8 and file limits, offline operation after loading, responsive widths, measured connector alignment at desktop/tablet/phone widths, and Axe A/AA checks.

A fresh unauthenticated browser against the production URL additionally verified:

- Landing responds 200 and loads the engine.
- The Zcash 2-of-3 hero illustration loads; decorative stars and the three-pronged emblem are removed.
- Both diagrams stay connected at desktop, tablet, and phone widths.
- Guided 2-of-3 signing produces `Signature verified.`.
- Withholding a signature share produces `Missing share rejected.`.
- No browser page errors occurred.
- The updated social preview and 1:47 real-app walkthrough respond 200.
- The demo streams as H.264/AAC at 1600 × 900 with browser-readable duration metadata.
- A transcript exported from the production app verifies through the native Rust CLI.
- WASM is served as `application/wasm` and CSP permits same-origin WASM compilation.

Automated accessibility checks are not a complete manual accessibility audit. The application
remains a single-browser trusted-dealer message-signing rehearsal, not a wallet or payment system.

## Reproduce the artifact

```sh
npm ci
npm run build
npm run test
npm run package:vercel
```

For future releases, verify the intended Vercel team and project before deploying. The local
`.vercel/` link and any CLI-created `.env` files are ignored and are not part of the static artifact.
