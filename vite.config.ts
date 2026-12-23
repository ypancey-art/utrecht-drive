import { defineConfig, type Plugin } from 'vite';

// Content Security Policy for the published game (not the dev server, which injects its own
// scripts). Only our own files, plus the two multiplayer relays. 'wasm-unsafe-eval' lets the
// physics engine (Rapier) and the mesh decoder start their WebAssembly.
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  // blob:/data: — the 3D model loader fetches embedded textures through blob: URLs.
  "connect-src 'self' blob: data: wss://broker.hivemq.com:8884 wss://broker.emqx.io:8084",
  "img-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "style-src 'self' 'unsafe-inline'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const csp = (): Plugin => ({
  name: 'csp',
  apply: 'build',
  transformIndexHtml: (html) => html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
});

// The physics engine's npm package carries its WebAssembly as text inside the JavaScript (a third
// bigger, and it can only be unpacked and compiled once everything is in). In the published game it
// is a separate file, which the browser compiles while it is still downloading.
const rapierWasm = (): Plugin => ({
  name: 'rapier-wasm',
  apply: 'build',
  transform(code, id) {
    if (!/@dimforge\/rapier3d-compat\/.*rapier\.mjs$/.test(id)) return;
    const inlined = /[\w$]+\.toByteArray\("([A-Za-z0-9+/=]{100000,})"\)\.buffer/;
    const found = inlined.exec(code);
    if (!found) throw new Error('rapier-wasm: the package looks different now, check this plugin');
    const ref = this.emitFile({ type: 'asset', name: 'rapier.wasm', source: Buffer.from(found[1], 'base64') });
    return { code: code.replace(inlined, `import.meta.ROLLUP_FILE_URL_${ref}`), map: null };
  },
});

// Relative base so the build works both locally and on GitHub Pages (/utrecht-drive/).
export default defineConfig({
  base: './',
  build: {
    chunkSizeWarningLimit: 6000,
    rollupOptions: {
      output: {
        // Libraries in their own files: they rarely change, so browsers keep them cached
        // across game updates (only the game's own code is downloaded again).
        manualChunks: (id: string) => (id.includes('@dimforge/rapier') ? 'rapier' : id.includes('node_modules/three') ? 'three' : undefined),
      },
    },
  },
  plugins: [csp(), rapierWasm()],
});
