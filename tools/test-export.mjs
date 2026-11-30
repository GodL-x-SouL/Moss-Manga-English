// Structural self-test for PDF assembly: no browser needed; run the vendored jsPDF in Node,
// check the page count, direct image embedding, the encryption dictionary, and that the image bytes are actually encrypted.
//   node tools/test-export.mjs

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildPdfJs, pagesInRange } from '../web/components/export.mjs';

// A 1x1 JPEG, enough to check DCTDecode embedding and that encryption takes effect
const jpegDataUrl =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==';
const jpegBytes = Buffer.from(jpegDataUrl.split(',')[1], 'base64');
// Take a small slice from the middle of the image as a fingerprint; after encryption it should not appear verbatim
const jpegFingerprint = jpegBytes.subarray(20, 60);

/** Run the UMD bundle as CommonJS in Node (in the browser it is a <script> attached directly to window.jspdf) */
async function loadJsPdf() {
  const code = await readFile(new URL('../web/vendor/jspdf.umd.min.js', import.meta.url), 'utf8');
  const mod = { exports: {} };
  new Function('module', 'exports', 'globalThis', code)(mod, mod.exports, globalThis);
  const ctor = mod.exports.jsPDF || globalThis.jspdf?.jsPDF;
  assert.equal(typeof ctor, 'function', 'jsPDF should load from the vendored bundle');
  return ctor;
}

const jsPDF = await loadJsPdf();
const images = [
  { data: jpegDataUrl, width: 768, height: 1280 },
  { data: jpegDataUrl, width: 768, height: 1280 },
];

// ---------------------------------------------------------------- Unencrypted
const plain = buildPdfJs(jsPDF, images, { title: 'Test Chapter' });
const plainText = Buffer.from(plain).toString('latin1');

assert.ok(plainText.startsWith('%PDF-'), 'PDF header');
assert.ok(plainText.trimEnd().endsWith('%%EOF'), 'PDF trailer');
assert.match(plainText, /\/Count\s+2/, 'correct page count');
assert.match(plainText, /\/Filter\s*\/DCTDecode/, 'image is directly embedded JPEG, not re-encoded');
assert.match(plainText, /\/MediaBox\s*\[\s*0\s+0\s+768\.?\s+1280\.?\s*\]/, 'page size matches the source image');
assert.ok(!plainText.includes('/Encrypt'), 'no Encrypt dictionary without a password');
assert.ok(Buffer.from(plain).includes(jpegFingerprint), 'image bytes appear verbatim in the PDF');

console.log(`PDF self-test passed: ${images.length} pages, ${plain.length} bytes, unencrypted`);

// ---------------------------------------------------------------- Encrypted
const locked = buildPdfJs(jsPDF, images, { title: 'Test Chapter', password: 'hunter2' });
const lockedText = Buffer.from(locked).toString('latin1');

assert.match(lockedText, /\/Encrypt\s+\d+\s+0\s+R/, 'Encrypt dictionary reference present');
assert.match(lockedText, /\/Filter\s*\/Standard/, 'standard security handler');
assert.match(lockedText, /\/V\s+1/, 'V 1 (RC4)');
assert.match(lockedText, /\/R\s+2/, 'R 2');
assert.match(lockedText, /\/Count\s+2/, 'encryption does not change page count');
assert.ok(!Buffer.from(locked).includes(jpegFingerprint), 'image bytes are encrypted, no longer plaintext');

assert.throws(() => buildPdfJs(jsPDF, images, { password: 'pässwörd' }), /letters/, 'non-ASCII passwords must be rejected early');
assert.throws(() => buildPdfJs(jsPDF, [], {}), /No pages to export/);

console.log(`PDF encryption self-test passed: ${locked.length} bytes, /Filter /Standard /V 1 /R 2`);

// ---------------------------------------------------------------- Export range
const bookPages = [1, 2, 3, 4, 5, 6, 7, 8].map((index) => ({ index, image: `/media/x/p${index}.png` }));
const pick = (from, to) => pagesInRange(bookPages, from, to).map((p) => p.index);

assert.deepEqual(pick(1, 8), [1, 2, 3, 4, 5, 6, 7, 8], 'whole book');
assert.deepEqual(pick(3, 5), [3, 4, 5], 'middle slice (both ends inclusive)');
assert.deepEqual(pick(5, 3), [3, 4, 5], 'reversed range is auto-corrected');
assert.deepEqual(pick(7, 7), [7], 'single page');
assert.deepEqual(pick(4, 99), [4, 5, 6, 7, 8], 'end beyond the last page is clamped');
assert.deepEqual(pick(0, 2), [1, 2], 'start below the first page starts from page one');
assert.deepEqual(pagesInRange([], 1, 3), [], 'empty list');

const withHoles = [{ index: 1, image: 'a' }, { index: 2 }, { index: 3, image: 'c' }];
assert.deepEqual(
  pagesInRange(withHoles, 1, 3).map((p) => p.index),
  [1, 2, 3],
  'pages without images stay in range; downstream skips them'
);

console.log(`Export-range self-test passed: ${bookPages.length}-page book, range 3-5 yields 3 pages`);
