# Artwork and asset provenance

The hero is a **concept illustration**, not a capture of signing or an on-chain transaction.
Alice and Bob's orange paths represent two active contributions; Carol's grey path represents
an inactive participant. The Zcash-marked medallion represents one signature in this Zcash lab.
Secret key shares are not being combined or transferred. Actual protocol results are shown only
in the interactive lab, where every verdict comes from Rust/WASM.

## Final artwork

- Runtime asset: `public/art/zcash-threshold.jpg` (1536 × 1024, JPEG).
- Original generated image: `docs/hero-art-original.png`.
- Design reference: `docs/design-reference-v3.png`; this is a mockup, not app footage.
- Method: built-in OpenAI image generation, November 24, 2026. The final image was converted
  to JPEG for delivery. It replaces the earlier unrelated ring sculpture.
- Official mark reference and the small unmodified footer mark: [Zcash Media Kit](https://z.cash/press/),
  [white SVG](https://z.cash/wp-content/uploads/2023/11/Brandmark-White.svg).
- Zcash marks belong to their respective owners. Their use identifies the ecosystem; it does not
  indicate that this independent educational project is an official Zcash product or is endorsed.
  Artwork incorporates a stylized interpretation of the mark; the footer uses the original asset.

### Final production prompt

> Edit this approved FROST Drill hero mockup into the FINAL PRODUCTION BACKGROUND IMAGE ASSET.
> Remove ALL website text, navigation, heading, buttons, captions, rules and other UI, leaving only
> the 3D artwork on a flat charcoal #111210 background. Preserve the exact style and semantic
> apparatus: exactly three small satin titanium participant pucks at upper right engraved A, B, C.
> A and B have orange illuminated ports with two independent orange cables leading into ONE larger
> circular Zcash medallion below, engraved with the recognizable vertically barred Zcash Z and a
> small signature flourish. C is visibly unlit with only a muted graphite grey cable. Retain the
> crisp machined satin metal, restrained warm orange accents and believable subtle shadows.
> Composition: LANDSCAPE 1536 by 1024. Left 43% of the image is completely empty charcoal #111210
> for live HTML typography; all art resides within x=700..1450 and y=160..860. Top and bottom have
> dark empty margins for responsive cropping. The three pucks are across the top of this right
> region, medallion centered below. Keep ALL three pucks, every cable and the entire large medallion
> visible inside these margins. Do not add extra props, abstract rings, money symbols, shield icons,
> padlocks, stars, floating debris, people, neon glow clouds, UI panels or borders. No text anywhere
> EXCEPT the engravings A B C and Zcash Z on the physical sculpture itself. The final image must be
> ready to use directly as the hero background behind real frontend HTML, not another screenshot.

## Other assets

Anton, Manrope Variable, and IBM Plex Mono are self-hosted through Fontsource. Their original
license files are in `public/licenses/`. UI connectors and the signature seal are code-native SVG.

The demo at `public/demo.mp4` records the production build with Playwright at 1920 × 1080. Every
signing and failure outcome is asserted before recording continues. The pointer, captions, the
terminal card and the end card are an overlay injected by the recorder (`scripts/demo/overlay.js`);
the application underneath is unmodified. The terminal card shows the real output of the native
`verify` CLI run against the transcript exported during that same recording.

Narration: ElevenLabs text-to-speech (stock voice "Brian", `eleven_multilingual_v2`). It is a
synthetic stock voice; no personal voice is cloned or imitated. Captions are published as
`public/demo.vtt`, and the timeline is in `docs/demo/timeline.json`. Reproduce with `ffmpeg`,
Chromium installed through Playwright, a production preview on port 4173 and an ElevenLabs API key
in `ELEVENLABS_API_KEY` (never committed; see `.env.example`):

```sh
npm run demo
```

Generated artwork and the mockup are never presented as footage of the working lab.
