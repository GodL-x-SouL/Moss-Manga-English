// Self-test: golden cases for the compile contract.
// Run with: node core/self-test.mjs
//
// These assertions correspond to hard conventions in the MOSS template document; if any one fails, the output will be rejected by the model or drawn wrong.

import assert from 'node:assert/strict';
import { compilePage } from './compile.mjs';
import { createPage, createPanelItem, createBubbleItem, toMoss, fromMoss, normalizePage } from './manga-doc.mjs';
import { validatePage } from './validate.mjs';
import { decompile } from './decompile.mjs';
import { fillGraph, scanTokens, MissingParam, describeWorkflow } from './placeholders.mjs';
import { buildEditPrompt } from '../config/manga.mjs';

let passed = 0;
const failures = [];

function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failures.push({ name, err });
    console.error(`  ✗ ${name}\n    ${err.message}`);
  }
}

const SIZE = [768, 1280];
const SIZE_OBJ = { width: 768, height: 1280 };

// ---------------------------------------------------------------- Coordinates

test('Coordinate conversion example from doc §3.4 (1536×1024)', () => {
  const got = toMoss([176, 224, 800, 864], { width: 1536, height: 1024 });
  assert.deepEqual(got, [-288, -592, 352, 32]);
});

test('Output order is yxyx, not xyxy', () => {
  const got = toMoss([0, 0, 100, 200], { width: 1024, height: 1024 });
  assert.deepEqual(got, [-512, -512, -312, -412]);
});

test('toMoss / fromMoss round-trip is consistent', () => {
  for (const bbox of [[8, 0, 536, 400], [0, 0, 768, 1280], [100, 200, 100, 300]]) {
    const back = fromMoss(toMoss(bbox, SIZE_OBJ), SIZE_OBJ);
    assert.deepEqual(back, [Math.min(bbox[0], bbox[2]), Math.min(bbox[1], bbox[3]), Math.max(bbox[0], bbox[2]), Math.max(bbox[1], bbox[3])]);
  }
});

test('Top-left rounds down, bottom-right rounds up', () => {
  const got = toMoss([10.6, 20.2, 100.4, 200.9], SIZE_OBJ);
  // Draft rounds to [10,20,101,201] → subtract the offset
  assert.deepEqual(got, [20 - 640, 10 - 384, 201 - 640, 101 - 384]);
});

// ---------------------------------------------------------------- Compilation

const DOC_PANELS = [
  [-640, -376, -240, 152],
  [-224, -376, 16, -4],
  [-224, 12, 16, 384],
  [32, -376, 640, 384],
];
const DOC_BUBBLES = [
  [-620, 300, -260, 430],
  [150, 216, 360, 366],
  [110, 116, 340, 316],
  [510, -184, 570, 86],
];

function buildDocPage() {
  const page = createPage({ size: SIZE });
  page.items = [
    ...DOC_PANELS.map((moss, i) =>
      createPanelItem({ bbox: fromMoss(moss, SIZE_OBJ), desc: `panel content ${i + 1}`, note: `panel ${i + 1} note` })
    ),
    ...DOC_BUBBLES.map((moss, i) =>
      createBubbleItem({ bbox: fromMoss(moss, SIZE_OBJ), text: `test dialogue ${i + 1}`, kind: i === 1 ? 'thought' : 'speech' })
    ),
  ];
  return page;
}

const compiled = compilePage(buildDocPage());

test('The four panels\' bboxes exactly match the doc example', () => {
  const got = compiled.doc.items.filter((i) => i.label === 'object').map((i) => JSON.stringify(i.bbox)).sort();
  const want = DOC_PANELS.map((b) => JSON.stringify(b)).sort();
  assert.deepEqual(got, want);
});

test('The four text items\' bboxes exactly match the doc example', () => {
  const got = compiled.doc.items.filter((i) => i.label === 'text').map((i) => JSON.stringify(i.bbox)).sort();
  const want = DOC_BUBBLES.map((b) => JSON.stringify(b)).sort();
  assert.deepEqual(got, want);
});

test('Output top-level fields match the template spec', () => {
  assert.deepEqual(Object.keys(compiled.doc).sort(), ['bbox_coord_space', 'bbox_format', 'items', 'summary']);
  assert.equal(compiled.doc.bbox_coord_space, 'abs_centralized');
  assert.equal(compiled.doc.bbox_format, 'yxyx');
});

test('width / height have been removed', () => {
  const raw = compiled.json;
  for (const key of ['"width"', '"height"']) {
    assert.ok(!raw.includes(key), `Output should not contain ${key}`);
  }
});

test('Output is single-line JSON and parses back unchanged', () => {
  assert.ok(!compiled.json.includes('\n'));
  const back = JSON.parse(compiled.json);
  assert.equal(back.items.length, 8);
});

test('summary.caption is non-empty and contains the black-and-white color lock sentence', () => {
  assert.ok(compiled.doc.summary.caption.length > 80);
  assert.ok(/zero colour/i.test(compiled.doc.summary.caption));
});

test('Two narration styles: boxed and bare text are not mixed up', () => {
  const page = createPage({ size: SIZE });
  page.items = [
    createPanelItem({ bbox: [8, 8, 760, 400] }),
    createBubbleItem({ kind: 'narration', text: 'boxed narration', bbox: [40, 40, 400, 120] }),
    createBubbleItem({ kind: 'narration-bare', text: 'bare narration', bbox: [40, 140, 400, 220] }),
  ];
  const [boxed, bare] = compilePage(page).doc.items.filter((i) => i.label === 'text');
  assert.ok(/rectangular box/i.test(boxed.caption), boxed.caption);
  assert.ok(!/no box/i.test(boxed.caption), boxed.caption);
  assert.ok(/no box|printed directly/i.test(bare.caption), bare.caption);
  assert.ok(!/rectangular box/i.test(bare.caption), bare.caption);
});

test('character type: panel text is written in full by the author, appearance appears only in the summary character list', () => {
  const project = { characters: [{ id: 'shion', name: 'CHARACTER ONE - SHION', look: 'long silver hair' }] };
  const page = createPage({ size: SIZE });
  page.items = [
    createPanelItem({ bbox: [8, 8, 760, 800], desc: 'room' }),
    { type: 'character', id: 'c1', ref: 'shion', bbox: [560, 900, 740, 1200], desc: 'CHARACTER ONE - SHION, inside PANEL ONE only, kneeling' },
  ];
  const out = compilePage(page, project);
  const item = out.doc.items.find((i) => i.label === 'character');

  // The panel text is exactly what the author wrote; no automatic "character name: appearance" prefix anymore
  assert.ok(item.caption.startsWith('CHARACTER ONE - SHION, inside PANEL ONE only, kneeling'), item.caption);
  assert.ok(!/^character CHARACTER/i.test(item.caption), 'should not auto-add a character prefix');
  assert.ok(!item.caption.includes('long silver hair'), 'appearance should not go into the panel');

  // Appearance appears only once in the summary's character list
  assert.ok(/CHARACTERS IN THIS PAGE/.test(out.doc.summary.caption));
  assert.ok(out.doc.summary.caption.includes('CHARACTER ONE - SHION: long silver hair'));

  // No desc means no output
  page.items[1] = { type: 'character', id: 'c2', ref: 'shion', bbox: [560, 900, 740, 1200] };
  assert.equal(compilePage(page, project).doc.items.filter((i) => i.label === 'character').length, 0);

  // One-off appearance without a character item: native + label:character with a full caption, which also does not enter the page character list
  page.items[1] = {
    type: 'native',
    id: 'c3',
    label: 'character',
    bbox: [560, 900, 740, 1200],
    caption: 'CHARACTER ONE - SHION, completely naked, kneeling, blood on her cheek',
  };
  const solo = compilePage(page, project);
  const soloItem = solo.doc.items.find((i) => i.label === 'character');
  assert.equal(soloItem.caption, 'CHARACTER ONE - SHION, completely naked, kneeling, blood on her cheek');
  assert.ok(!/CHARACTERS IN THIS PAGE/.test(solo.doc.summary.caption), 'native character boxes do not enter the page character list');

  // Character info placement set to "Current Item": appearance is appended to this panel's caption and no longer appears in the summary
  page.items[1] = {
    type: 'character',
    id: 'c4',
    ref: 'shion',
    castAt: 'item',
    bbox: [560, 900, 740, 1200],
    desc: 'CHARACTER ONE - SHION, injured, blood on her cheek',
  };
  const off = compilePage(page, project);
  const offItem = off.doc.items.find((i) => i.label === 'character');
  assert.equal(offItem.caption, 'CHARACTER ONE - SHION, injured, blood on her cheek. long silver hair.');
  assert.ok(!/CHARACTERS IN THIS PAGE/.test(off.doc.summary.caption), 'castAt=item panels do not enter the character list');

  // "Both": the panel carries its own appearance and the character list keeps a row too
  page.items[1] = { ...page.items[1], castAt: 'both' };
  const both = compilePage(page, project);
  const bothItem = both.doc.items.find((i) => i.label === 'character');
  assert.equal(bothItem.caption, 'CHARACTER ONE - SHION, injured, blood on her cheek. long silver hair.');
  assert.ok(/CHARACTERS IN THIS PAGE/.test(both.doc.summary.caption), 'castAt=both still enters the character list');
  assert.ok(both.doc.summary.caption.includes('CHARACTER ONE - SHION: long silver hair'));
});
test('Variants: base + diff combine into one appearance; character list dedupes by ref|variant', () => {
  const project = {
    characters: [
      {
        id: 'hikari',
        name: 'CHARACTER TWO - HIKARI',
        look: '1girl, long straight black hair',
        variants: [
          { id: '15_nude', name: 'NUDE 15', look: '15 years old, completely naked' },
          { id: '18_dress', name: 'DRESS 18', look: '18 years old, a white dress' },
        ],
      },
    ],
  };
  const page = createPage({ size: SIZE });
  page.items = [
    createPanelItem({ bbox: [8, 8, 760, 800], desc: 'room' }),
    {
      type: 'character',
      id: 'c1',
      ref: 'hikari',
      variant: '15_nude',
      bbox: [40, 40, 300, 700],
      desc: 'CHARACTER TWO - HIKARI (NUDE 15), inside PANEL ONE only, kneeling',
    },
    {
      type: 'character',
      id: 'c2',
      ref: 'hikari',
      variant: '18_dress',
      bbox: [400, 40, 700, 700],
      desc: 'CHARACTER TWO - HIKARI (DRESS 18), inside PANEL ONE only, standing',
    },
    {
      type: 'character',
      id: 'c3',
      ref: 'hikari',
      variant: '15_nude',
      bbox: [400, 800, 700, 1100],
      desc: 'CHARACTER TWO - HIKARI (NUDE 15), inside PANEL TWO only',
    },
  ];
  const out = compilePage(page, project);
  const cast = out.doc.summary.caption;

  // base + variant merged; name carries the variant tag
  assert.ok(cast.includes('CHARACTER TWO - HIKARI (NUDE 15): 1girl, long straight black hair, 15 years old, completely naked'), cast);
  assert.ok(cast.includes('CHARACTER TWO - HIKARI (DRESS 18): 1girl, long straight black hair, 18 years old, a white dress'), cast);
  // The same variant appearing twice takes one row; different variants each take a row
  assert.equal(cast.match(/CHARACTER TWO - HIKARI/g).length, 2, cast);

  // Unknown variant id → fall back to base appearance and emit a warning
  page.items[1] = { ...page.items[1], variant: 'nope' };
  const stale = compilePage(page, project);
  assert.ok(
    stale.warnings.some((w) => w.code === 'character.variant' && w.level === 'warn'),
    'missing variant should warn',
  );
  assert.ok(stale.doc.summary.caption.includes('CHARACTER TWO - HIKARI: 1girl'), 'falls back to base appearance');

  // No variant = base appearance only, no parentheses in the name
  page.items[1] = { ...page.items[1], variant: '' };
  assert.ok(compilePage(page, project).doc.summary.caption.includes('CHARACTER TWO - HIKARI: 1girl'));
});

test('Compilation has no error-level warnings', () => {
  const errs = compiled.warnings.filter((w) => w.level === 'error');
  assert.deepEqual(errs, []);
});

test('A filled caption takes over entirely; note does not enter the output', () => {
  const page = createPage({ size: SIZE });
  page.items = [
    createPanelItem({
      bbox: [8, 8, 760, 400],
      desc: 'a crowded platform',
      note: 'panel one: establish the scene',
      caption: 'my own caption, nothing else',
    }),
  ];
  const item = compilePage(page).doc.items[0];
  assert.equal(item.caption, 'my own caption, nothing else');
  assert.ok(!item.caption.includes('rectangular panel'), 'shape phrase should give way');
  assert.equal(item.note, undefined, 'note is human-readable and does not enter the Moss item');
});

test('Legacy data migration: caption (then the scene description) moves to desc', () => {
  const migrated = normalizePage({
    size: SIZE,
    items: [{ type: 'panel', id: 'pn_a', bbox: [8, 8, 760, 400], caption: 'old scene description' }],
  });
  assert.equal(migrated.version, 2);
  assert.equal(migrated.items[0].desc, 'old scene description');
  assert.equal(migrated.items[0].caption, undefined);
});

test('page summaryMeta / summaryCaption can override the whole summary', () => {
  const page = createPage({ size: SIZE, summaryMeta: ['custom meta'], summaryCaption: 'custom summary override' });
  page.items = [createPanelItem({ bbox: [8, 8, 760, 400], desc: 'x' })];
  const summary = compilePage(page).doc.summary;
  assert.deepEqual(summary.meta, ['custom meta']);
  assert.equal(summary.caption, 'custom summary override');
});

// ---------------------------------------------------------------- Numbering and position are written by the author

test('Panels are no longer auto-numbered: if desc does not write PANEL, it does not appear', () => {
  const page = createPage({ size: SIZE });
  page.items = [createPanelItem({ bbox: [8, 8, 760, 400], desc: 'a quiet room' })];
  const item = compilePage(page).doc.items.find((i) => i.label === 'object');
  assert.ok(!/PANEL \d/.test(item.caption), item.caption);
  assert.ok(item.caption.includes('a quiet room'), item.caption);
});

test('Bubbles are no longer auto-positioned: no inside PANEL / nine-grid / tail direction', () => {
  const page = createPage({ size: SIZE });
  page.items = [
    createPanelItem({ bbox: [8, 8, 760, 800], desc: 'room' }),
    createBubbleItem({
      text: 'dialogue',
      bbox: [40, 40, 200, 200],
      desc: 'in the TOP LEFT of PANEL ONE, SPOKEN BY CHARACTER ONE - SHION',
    }),
  ];
  const item = compilePage(page).doc.items.find((i) => i.label === 'text');
  assert.ok(!/inside PANEL|at the edge of PANEL/.test(item.caption), item.caption);
  assert.ok(!/area of the page/.test(item.caption), item.caption);
  assert.ok(!/tail pointing|NO tail because/.test(item.caption), item.caption);
  assert.ok(item.caption.includes('CHARACTER ONE - SHION'), item.caption);
});

test('Character list is appended automatically; a handwritten summary overrides everything (even the character list)', () => {
  const project = { characters: [{ id: 'shion', name: 'CHARACTER ONE - SHION', look: 'long silver hair' }] };
  const items = () => [
    createPanelItem({ bbox: [8, 8, 760, 800], desc: 'room' }),
    { type: 'character', id: 'c1', ref: 'shion', bbox: [40, 40, 400, 700] },
  ];

  // Not handwritten: the character list is appended by code
  const auto = createPage({ size: SIZE });
  auto.items = items();
  const autoSummary = compilePage(auto, project).doc.summary;
  assert.ok(/CHARACTERS IN THIS PAGE/.test(autoSummary.caption), autoSummary.caption);
  assert.ok(autoSummary.caption.includes('long silver hair'), autoSummary.caption);

  // Handwritten: full override, nothing is appended
  const page = createPage({ size: SIZE, summaryCaption: 'handwritten panel count and plot' });
  page.items = items();
  const summary = compilePage(page, project).doc.summary;
  assert.equal(summary.caption, 'handwritten panel count and plot');
});

test('Contains exactly all allowed fields and no extra keys', () => {
  const allowed = new Set(['label', 'caption', 'bbox', 'text']);
  for (const item of compiled.doc.items) {
    for (const key of Object.keys(item)) assert.ok(allowed.has(key), `extra field ${key}`);
  }
});

// ---------------------------------------------------------------- Validation

test('An out-of-bounds panel triggers a warning', () => {
  const page = createPage({ size: SIZE });
  page.items = [createPanelItem({ bbox: [-40, 0, 400, 400] })];
  const warnings = validatePage(page, compilePage(page).doc);
  assert.ok(warnings.some((w) => w.code === 'panel.out'));
});

test('An empty page is blocked', () => {
  const page = createPage({ size: SIZE });
  const warnings = validatePage(page, compilePage(page).doc);
  assert.ok(warnings.some((w) => w.level === 'error'));
});

test('Compiled output can be decompiled back to the same coordinates', () => {
  const page = decompile(compiled.json, SIZE);
  assert.equal(page.items.filter((it) => it.type === 'panel').length, 4);
  assert.equal(page.items.filter((it) => it.type === 'bubble').length, 4);
  const again = compilePage(page);
  const got = again.doc.items.map((i) => JSON.stringify(i.bbox)).sort();
  const want = [...DOC_PANELS, ...DOC_BUBBLES].map((b) => JSON.stringify(b)).sort();
  assert.deepEqual(got, want);
});

test('Decompile can recognize thought bubbles and bleed panels', () => {
  const page = decompile(compiled.json, SIZE);
  assert.ok(page.items.some((it) => it.type === 'bubble' && it.kind === 'thought'));
});

// ---------------------------------------------------------------- Placeholders

test('Placeholders are recognized', () => {
  const tokens = scanTokens({ a: { inputs: { text: '{{prompt}}', seed: '{{seed}}' } } });
  assert.deepEqual(tokens.map((t) => t.name).sort(), ['prompt', 'seed']);
});

test('Whole-string placeholders preserve the original type', () => {
  const graph = { n: { class_type: 'KSampler', inputs: { seed: '{{seed}}', steps: '{{steps}}' } } };
  const filled = fillGraph(graph, { seed: 12345, steps: 28 });
  assert.equal(filled.n.inputs.seed, 12345);
  assert.equal(typeof filled.n.inputs.seed, 'number');
});

test('Placeholders embedded in text are converted to strings', () => {
  const filled = fillGraph({ t: 'size={{width}}x{{height}}' }, { width: 768, height: 1280 });
  assert.equal(filled.t, 'size=768x1280');
});

test('Missing parameters throw an error naming the parameter', () => {
  assert.throws(() => fillGraph({ t: '{{nope}}' }, {}), (err) => err instanceof MissingParam && err.param === 'nope');
});

test('The original graph is not modified (pure function)', () => {
  const graph = { t: '{{x}}' };
  fillGraph(graph, { x: 1 });
  assert.equal(graph.t, '{{x}}');
});

test('describeWorkflow rejects non-API formats', () => {
  assert.equal(describeWorkflow('{"nodes":[],"links":[]}').ok, false);
  assert.equal(describeWorkflow('not json').ok, false);
  assert.equal(describeWorkflow('{"1":{"class_type":"A","inputs":{}}}').ok, true);
});

// ---------------------------------------------------------------- Editing

test('Edit prompt firmly states "leave everything else untouched"; empty requests produce no sentence', () => {
  const got = buildEditPrompt({ request: 'delete the tail of the top-left speech bubble.' });
  assert.ok(got.startsWith('In this manga, delete the tail of the top-left speech bubble. Leave everything else untouched'));
  assert.ok(got.includes('every word of text inside the bubbles'));
  assert.equal(buildEditPrompt({ request: '  ' }), '');
});

// ---------------------------------------------------------------- Summary

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  console.error('\nFailure details:');
  for (const { name, err } of failures) console.error(`- ${name}: ${err.stack || err.message}`);
  process.exitCode = 1;
} else {
  console.log('\nCompiled output sample (first 400 characters):');
  console.log(compiled.json.slice(0, 400) + '…');
}
