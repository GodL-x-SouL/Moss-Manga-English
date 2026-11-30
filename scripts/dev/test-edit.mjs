// Self-test for editing: no ComfyUI needed (upload/queue/fetch are verified on a real machine).
//   node scripts/dev/test-edit.mjs

import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { buildEditPrompt, describeMarks } from '../../config/manga.mjs';
import { checkWorkflow, saveWorkflow } from '../lib/workflow.mjs';
import { ensureConfig, writeConfig, readConfig } from '../lib/config.mjs';
import { ensureArchive, createProject, createPage, addVersion, getVersions, setCurrentVersion } from '../lib/archive.mjs';
import { sourceVersion, recommendedVersion, prepareEdit, fillEdit, buildEditValues } from '../lib/edit.mjs';

let passed = 0;
const failures = [];
async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failures.push({ name, err });
    console.error(`  ✗ ${name}\n    ${err.message}`);
  }
}

// ---------------------------------------------------------------- Prompts

await test('edit prompt wraps the request once with a "leave everything else unchanged" clause', () => {
  const got = buildEditPrompt({ request: 'Delete the tail of the speech bubble in the top-left.' });
  assert.ok(got.includes('top-left'), 'the request should appear in the prompt');
  assert.ok(got.includes('tail'), 'the request should appear in the prompt');
  assert.ok(got.length > 60, 'the wrapper should add a leave-everything-else-unchanged clause');
  assert.ok(!got.endsWith('..'));
});

await test('empty request returns empty string (caller reports the error)', () => {
  assert.equal(buildEditPrompt({ request: '   ' }), '');
  assert.equal(buildEditPrompt({}), '');
});

await test('marks say "only change the marked areas"', () => {
  const got = buildEditPrompt({ request: 'Delete the bubble tail', marks: [{ tool: 'rect', color: 'red' }] });
  assert.ok(got.includes('red'), 'the mark colour should appear in the prompt');
  assert.ok(/only|just/i.test(got), 'the prompt should say only the marked areas change');
});

await test('multiple and duplicate marks collapse into one phrase', () => {
  assert.equal(describeMarks([]), '');
  const got = describeMarks([
    { tool: 'rect', color: 'red' },
    { tool: 'brush', color: 'blue' },
    { tool: 'rect', color: 'red' },
  ]);
  assert.ok(got.includes('red'), 'red should be mentioned');
  assert.ok(got.includes('blue'), 'blue should be mentioned');
  assert.equal((got.match(/red/g) || []).length, 1, 'duplicate marks should be deduplicated');
  const plain = describeMarks([{ tool: 'ellipse', color: 'nope' }]);
  assert.ok(plain.length > 0, 'an unknown colour should still produce a mark descriptor');
});

// ---------------------------------------------------------------- Workflow detection

const EDIT_WF = JSON.stringify({
  1: { class_type: 'LoadImage', inputs: { image: '{{image}}' } },
  2: { class_type: 'PrimitiveStringMultiline', inputs: { value: '{{prompt}}' } },
  3: { class_type: 'KSampler', inputs: { seed: '{{seed}}' } },
});

const NO_SEED_WF = JSON.stringify({
  1: { class_type: 'LoadImage', inputs: { image: '{{image}}' } },
  2: { class_type: 'PrimitiveStringMultiline', inputs: { value: '{{prompt}}' } },
});

const RENDER_WF = JSON.stringify({
  1: { class_type: 'CLIPTextEncode', inputs: { text: '{{prompt}}' } },
  2: { class_type: 'EmptyLatentImage', inputs: { width: '{{width}}', height: '{{height}}' } },
});

await test('workflows with {{image}} are edit workflows and need prompt/image/seed', () => {
  const got = checkWorkflow(EDIT_WF);
  assert.equal(got.kind, 'edit');
  assert.equal(got.ok, true);
  assert.deepEqual(got.missing, []);
});

await test('an edit workflow without {{seed}} is not valid (a fixed seed makes consecutive edits blurry)', () => {
  const got = checkWorkflow(NO_SEED_WF);
  assert.equal(got.kind, 'edit');
  assert.equal(got.ok, false);
  assert.deepEqual(got.missing, ['seed']);
  assert.ok(got.warnings.some((w) => w.includes('blurry')));
});

await test('workflows without image are still validated as rendering', () => {
  const got = checkWorkflow(RENDER_WF);
  assert.equal(got.kind, 'render');
  assert.equal(got.ok, true);
});

// ---------------------------------------------------------------- Archive setup

const dir = await mkdtemp(join(tmpdir(), 'moss-edit-'));
const configDir = await mkdtemp(join(tmpdir(), 'moss-edit-config-'));

await ensureConfig(configDir);
await ensureArchive(dir);
const project = await createProject(dir, { name: 'Edit Book' });
const created = await createPage(dir, project.slug, { title: 'Page 1' });
const page = created.page;

await test('without versions sourceVersion returns null and prepareEdit reports clearly', async () => {
  const store = await getVersions(dir, project.slug);
  assert.equal(sourceVersion(store, page.id), null);
  const cfg = { edit: { name: 'edit.json' } };
  const got = await prepareEdit({ dir, configDir, project, page, config: cfg, opts: { prompt: 'Delete the tail' } });
  assert.equal(got.ok, false);
  assert.match(got.error, /no image yet/);
});

await addVersion(dir, project.slug, { page: page.id, pageIndex: 1, image: '/media/x/a.png', seed: 11, width: 768, height: 1280 });
await addVersion(dir, project.slug, { page: page.id, pageIndex: 1, image: '/media/x/b.png', seed: 22, width: 768, height: 1280 });

await test('without a configured workflow, explain how to configure it', async () => {
  const got = await prepareEdit({ dir, configDir, project, page, config: { edit: { name: '' } }, opts: { prompt: 'Delete the tail' } });
  assert.equal(got.ok, false);
  assert.match(got.error, /No edit workflow/);
});

await test('empty instruction is not submitted', async () => {
  const got = await prepareEdit({ dir, configDir, project, page, config: { edit: { name: 'edit.json' } }, opts: {} });
  assert.equal(got.ok, false);
  assert.match(got.error, /Describe what to change/);
});

await test('missing {{image}} names the missing placeholder', async () => {
  await saveWorkflow(configDir, JSON.stringify({ 9: { class_type: 'PrimitiveStringMultiline', inputs: { value: '{{prompt}}' } } }), 'bad.json');
  const got = await prepareEdit({ dir, configDir, project, page, config: { edit: { name: 'bad.json' } }, opts: { prompt: 'Delete the tail' } });
  assert.equal(got.ok, false);
  assert.match(got.error, /\{\{image\}\}/);
});

await test('missing {{seed}} is blocked at precheck, so it cannot run with a fixed seed', async () => {
  await saveWorkflow(configDir, NO_SEED_WF, 'noseed.json');
  const got = await prepareEdit({ dir, configDir, project, page, config: { edit: { name: 'noseed.json' } }, opts: { prompt: 'Delete the tail' } });
  assert.equal(got.ok, false);
  assert.match(got.error, /\{\{seed\}\}/);
  assert.match(got.error, /blurry/);
});

// ---------------------------------------------------------------- Assembly

await saveWorkflow(configDir, EDIT_WF, 'edit.json');

await test("by default use the page's latest version as reference and take the page size", async () => {
  const got = await prepareEdit({ dir, configDir, project, page, config: { edit: { name: 'edit.json' } }, opts: { prompt: 'Delete the tail' } });
  assert.equal(got.ok, true);
  assert.equal(got.base.seed, 22);
  assert.equal(got.values.width, page.size[0]);
  assert.equal(got.values.height, page.size[1]);
  assert.ok(got.prompt.includes('tail'));
});

await test('marks are carried into the prompt and recorded in the precheck result', async () => {
  const marks = [{ tool: 'ellipse', color: 'blue' }];
  const got = await prepareEdit({
    dir,
    configDir,
    project,
    page,
    config: { edit: { name: 'edit.json' } },
    opts: { prompt: 'Shorten her hand', marks },
  });
  assert.equal(got.ok, true);
  assert.deepEqual(got.marks, marks);
  assert.ok(got.prompt.includes('blue'));
});

await test('after switching versions, editing uses the currently adopted version', async () => {
  const store = await getVersions(dir, project.slug);
  const first = store.items.find((v) => v.seed === 11);
  await setCurrentVersion(dir, project.slug, page.id, first.id);
  const picked = sourceVersion(await getVersions(dir, project.slug), page.id);
  assert.equal(picked.seed, 11);
});

await test('when the current version is an edit, start from it (no forced fallback to the render)', async () => {
  const store = await getVersions(dir, project.slug);
  const render = store.items.find((v) => v.seed === 11);
  const edit = await addVersion(dir, project.slug, {
    page: page.id,
    pageIndex: 1,
    image: '/media/x/e1.png',
    kind: 'edit',
    base: render.id,
    editPrompt: 'Delete the tail',
  });
  await setCurrentVersion(dir, project.slug, page.id, edit.id);
  const picked = sourceVersion(await getVersions(dir, project.slug), page.id);
  assert.equal(picked.id, edit.id);
  // but the recommended version is still the render; the UI hints accordingly
  const recommend = recommendedVersion(await getVersions(dir, project.slug), page.id);
  assert.equal(recommend.id, render.id);
});

await test('when the base chain is broken, the recommended version falls back to a render; editing still uses the current one', async () => {
  const store = await getVersions(dir, project.slug);
  const orphan = await addVersion(dir, project.slug, {
    page: page.id,
    pageIndex: 1,
    image: '/media/x/e2.png',
    kind: 'edit',
    base: 'v999',
    editPrompt: 'A badly edited version',
  });
  await setCurrentVersion(dir, project.slug, page.id, orphan.id);
  const store2 = await getVersions(dir, project.slug);
  assert.equal(sourceVersion(store2, page.id).id, orphan.id);
  const recommend = recommendedVersion(store2, page.id);
  assert.equal(recommend.kind, 'render');
  assert.ok([store.items.find((v) => v.seed === 11).id, store.items.find((v) => v.seed === 22).id].includes(recommend.id));
});

await test('when a page has only edits, it can still be edited (the recommended version is itself)', async () => {
  const lonely = await createPage(dir, project.slug, { title: 'Only edits' });
  const only = await addVersion(dir, project.slug, {
    page: lonely.page.id,
    pageIndex: lonely.page.index,
    image: '/media/x/only-edit.png',
    kind: 'edit',
    base: 'v999',
    editPrompt: 'No original image',
  });
  const got = await prepareEdit({
    dir,
    configDir,
    project,
    page: lonely.page,
    config: { edit: { name: 'edit.json' } },
    opts: { prompt: 'Delete the tail' },
  });
  assert.equal(got.ok, true);
  assert.equal(got.base.id, only.id);
  assert.equal(recommendedVersion(await getVersions(dir, project.slug), lonely.page.id).id, only.id);
});

await test('fillEdit writes the reference image into LoadImage image', () => {
  const prepared = { raw: EDIT_WF, values: { prompt: 'p', image: '', width: 768, height: 1280, seed: 7 } };
  const graph = fillEdit(prepared, 'moss/abc.png');
  assert.equal(graph['1'].inputs.image, 'moss/abc.png');
  assert.equal(graph['2'].inputs.value, 'p');
});

await test('config.edit round-trips', async () => {
  await writeConfig(configDir, { edit: { name: 'edit.json' } });
  const cfg = await readConfig(configDir);
  assert.equal(cfg.edit.name, 'edit.json');
  assert.equal(cfg.workflow.name, '');
});

await test('project params override global params in buildEditValues', () => {
  const values = buildEditValues({
    page,
    config: { params: { steps: 30, cfg: 1 } },
    project: { params: { steps: 12 } },
    prompt: 'p',
    image: 'x.png',
    seed: 5,
  });
  assert.equal(values.steps, 12);
  assert.equal(values.cfg, 1);
  assert.equal(values.seed, 5);
});

// ---------------------------------------------------------------- Summary

await rm(dir, { recursive: true, force: true });
await rm(configDir, { recursive: true, force: true });

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  for (const { name, err } of failures) console.error(`- ${name}: ${err.stack || err.message}`);
  process.exitCode = 1;
}
