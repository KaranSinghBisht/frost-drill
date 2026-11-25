# Production deployment

- Public URL: https://frost-drill.vercel.app
- Deployed: November 25, 2026.
- Platform: Vercel, static Build Output API artifact.
- Project: `frost-drill` (`prj_7YtjyRWISnr2ptLsVoVphaYdTzqR`).
- Owner: Karan Singh Bisht's projects.
- Deployment: `dpl_7c4MWNg2va2ZGjEn5KfmfSHQ8BoX`, target production, READY.
- Inspector: https://vercel.com/karan-singh-bishts-projects-3b89b238/frost-drill/7c4MWNg2va2ZGjEn5KfmfSHQ8BoX

The validated local static build was uploaded directly. No GitHub repository was pushed or connected.
No Telegram or X message was sent. The source is a fresh local repository without a published commit.

## Verification

11 Rust tests and 20 browser tests pass locally. Browser checks include real WASM signing,
native-CLI transcript verification, all failure cases, route/session preservation, guided mode,
UTF-8 and file limits, offline operation after loading, responsive widths, measured connector alignment at desktop/tablet/phone widths, and Axe A/AA checks.

A fresh Chromium session on the production URL exercised both dropout predictions. The coordinator rejected the missing share. Alice and Bob signed after making fresh commitments under the same group key. A native Rust process verified the recovered transcript downloaded from that session.

The same production check accepted the bundled example, verified the downloaded transcript in the browser, and rejected an edit to its message. The guided lab also completed an independent signing round and rejected a withheld share. Chromium reported no page errors. The video loaded duration metadata at 76.84 seconds and 1600 × 900, the social preview loaded, and the WebAssembly MIME type and content security policy matched the build settings.

The automated accessibility checks cover the landing page, lab and field guide. The signing participants and trusted dealer run together in one browser process.

## Reproduce the artifact

```sh
npm ci
npm run build
npm run test
npm run package:vercel
```

For future releases, verify the intended Vercel team and project before deploying. The local
`.vercel/` link and any CLI-created `.env` files are ignored and are not part of the static artifact.
