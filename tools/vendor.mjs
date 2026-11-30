// Fetch front-end dependencies locally so it also works offline.
//   node tools/vendor.mjs
// preact / preact-hooks / htm: fetch the pure ESM builds from unpkg, and rewrite the bare module name
// "preact" in hooks to a relative path in the same directory, so they share a single preact instance.
// jsPDF: fetch the self-contained UMD bundle (its ESM build imports @babel/runtime / fflate / fast-png,
// which cannot work without a bundler); the page lazy-loads it with <script> when needed.

import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const OUT = resolve(process.cwd(), 'web', 'vendor');

const FILES = [
  {
    url: 'https://unpkg.com/preact@10.25.4/dist/preact.module.js',
    out: 'preact.mjs',
    rewrite: [],
  },
  {
    url: 'https://unpkg.com/preact@10.25.4/hooks/dist/hooks.module.js',
    out: 'preact-hooks.mjs',
    rewrite: [[/from\s*["']preact["']/g, 'from "./preact.mjs"']],
  },
  {
    url: 'https://unpkg.com/htm@3.1.1/dist/htm.module.js',
    out: 'htm.mjs',
    rewrite: [],
  },
  {
    // Only loaded when exporting PDF; 410KB does not affect first paint
    url: 'https://unpkg.com/jspdf@4.2.1/dist/jspdf.umd.min.js',
    out: 'jspdf.umd.min.js',
    // The .map was not vendored; leaving it only causes a 404 in the console
    rewrite: [[/^\/\/# sourceMappingURL=.*$/gm, '']],
  },
];

async function main() {
  await mkdir(OUT, { recursive: true });
  for (const file of FILES) {
    const res = await fetch(file.url);
    if (!res.ok) throw new Error(`${file.url} returned ${res.status}`);
    let code = await res.text();
    for (const [pattern, replacement] of file.rewrite) code = code.replace(pattern, replacement);
    await writeFile(join(OUT, file.out), code, 'utf8');
    console.log(`✓ ${file.out}  ${(code.length / 1024).toFixed(1)} KB`);
  }
  console.log(`\nWrote to ${OUT}`);
  console.log('After restarting the server it automatically uses the local dependencies (the index.html importmap is injected by the server).');
}

main().catch((err) => {
  console.error('Fetch failed:', err.message);
  process.exit(1);
});
