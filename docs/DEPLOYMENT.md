# Production deployment

- Public URL: https://frost-drill.vercel.app
- Deployed: November 26, 2026.
- Platform: Vercel, static Build Output API artifact.
- Project: `frost-drill` (`prj_7YtjyRWISnr2ptLsVoVphaYdTzqR`).
- Owner: Karan Singh Bisht's projects.
- Deployment: `dpl_BekYuuYkuv8tuTx1HiV5m9Z1wHEG`, target production, READY.

The validated local static build was uploaded directly. No GitHub repository was pushed or connected.
No Telegram or X message was sent.

## Verification

11 Rust tests and 23 browser tests pass locally. Browser checks include real WASM signing,
native-CLI transcript verification, all failure cases and their recovery, the staged dropout replay
and its reduced-motion path, route/session preservation, guided mode, UTF-8 and file limits, offline
operation after loading, the in-page demo player, responsive widths, measured connector alignment at
desktop/tablet/phone widths, same-origin fonts, and Axe A/AA checks.

A fresh Chromium session on the production URL, at 1366 × 700 and 390 × 844, ran the dropout
challenge (round one rejected, round two verified), completed a signing round in the lab, and opened
the demo player, which reported a 92-second 1920 × 1080 video with a caption track. Chromium reported
no page errors, console errors or Content Security Policy violations. The served `demo.mp4` matches
the committed file byte for byte, and the WebAssembly engine is served as `application/wasm`.

An earlier build inlined one small font as a `data:` URI, which the production policy blocked. Asset
inlining is now disabled in `vite.config.ts` and a test guards it.

The signing participants and trusted dealer run together in one browser process.

## Reproduce the artifact

```sh
npm ci
npm run build
npm run test
npm run package:vercel
```

For future releases, verify the intended Vercel team and project before deploying. The local
`.vercel/` link and any CLI-created `.env` files are ignored and are not part of the static artifact.
