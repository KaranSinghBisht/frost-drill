import { defineConfig } from 'vite';

// Never inline assets as data: URIs. The production Content Security Policy
// allows fonts and images from this origin only, so an inlined font is blocked.
export default defineConfig({ base: './', build: { assetsInlineLimit: 0 } });
