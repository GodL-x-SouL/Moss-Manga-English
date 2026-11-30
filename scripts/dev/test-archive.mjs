// Self-test for the archive and diff: no ComfyUI needed.
//   node scripts/dev/test-archive.mjs

import assert from 'node:assert/strict';
import { mkdtemp, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const exists = async (file) => {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
};

import { diffPage } from '../lib/diff.mjs';
import {
  ensureArchive,
  createProject,
  createPage,
  getPage,
  savePage,
  listPages,
  changes,
  ack,
  readJournal,
  readState,
} from '../lib/archive.mjs';
import { ensureConfig, readConfig, writeConfig } from '../lib/config.mjs';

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

// ---------------------------------------------------------------- Pure functions

await test('diff detects bbox changes', () => {
  const before = { items: [{ type: 'panel', id: 'a', bbox: [8, 8, 760, 400], caption: 'x' }] };
  const after = { items: [{ type: 'panel', id: 'a', bbox: [8, 8, 760, 424], caption: 'x' }] };
  const ops = diffPage(before, after);
  assert.equal(ops.length, 1);
  assert.equal(ops[0].op, 'bbox');
  assert.deepEqual(ops[0].to, [8, 8, 760, 424]);
});

await test('diff detects text changes and add/remove', () => {
  const before = {
    items: [
      { type: 'panel', id: 'a', bbox: [0, 0, 10, 10] },
      { type: 'bubble', id: 'b', text: 'old', bbox: [0, 0, 10, 10] },
    ],
  };
  const after = {
    items: [
      { type: 'panel', id: 'a', bbox: [0, 0, 10, 10] },
      { type: 'panel', id: 'c', bbox: [0, 20, 10, 30] },
    ],
  };
  const ops = diffPage(before, after);
  assert.ok(ops.some((o) => o.op === 'add' && o.id === 'c'));
  assert.ok(ops.some((o) => o.op === 'remove' && o.id === 'b'));
});

await test('no changes produce no operations', () => {
  const page = { items: [{ type: 'panel', id: 'a', bbox: [0, 0, 10, 10] }] };
  assert.deepEqual(diffPage(page, JSON.parse(JSON.stringify(page))), []);
});

// ---------------------------------------------------------------- Archive

const dir = await mkdtemp(join(tmpdir(), 'moss-test-'));
const configDir = await mkdtemp(join(tmpdir(), 'moss-config-'));

await test('config root and archive are two separate trees', async () => {
  await ensureConfig(configDir);
  await ensureArchive(dir);
  const config = await readConfig(configDir);
  assert.equal(config.version, 4);
  assert.ok(config.comfy.url.startsWith('http'));
  const state = await readState(dir);
  assert.equal(state.rev, 0);
  // The archive should not contain config.json
  assert.equal(await exists(join(dir, 'config.json')), false);
});

await test('create project / create page / rev increments', async () => {
  const project = await createProject(dir, { name: 'Test Book' });
  assert.equal(project.slug, 'test-book');
  const created = await createPage(dir, project.slug, { title: 'Page 1' });
  assert.equal(created.page.id, 'p01');
  assert.equal(created.page.index, 1);
  assert.ok(created.rev > 0);
  const pages = await listPages(dir, project.slug);
  assert.equal(pages.length, 1);
});

await test('saving a page records a journal entry and advances rev', async () => {
  const project = { slug: 'test-book' };
  const page = await getPage(dir, project.slug, 'p01');
  const before = (await readState(dir)).rev;
  const saved = await savePage(dir, project.slug, { ...page, title: 'Changed title' }, { actor: 'test' });
  assert.equal(saved.rev, before + 1);
  assert.ok(saved.ops.some((o) => o.op === 'page' && o.field === 'title'));
  const journal = await readJournal(dir);
  assert.equal(journal.slice(-1)[0].actor, 'test');
});

await test('no changes do not advance rev', async () => {
  const page = await getPage(dir, 'test-book', 'p01');
  const before = (await readState(dir)).rev;
  const saved = await savePage(dir, 'test-book', page);
  assert.equal(saved.rev, before);
  assert.deepEqual(saved.ops, []);
});

await test('changes group by page and clear after ack', async () => {
  await ack(dir);
  const page = await getPage(dir, 'test-book', 'p01');
  await savePage(dir, 'test-book', { ...page, note: 'Added a note' });
  const diff = await changes(dir);
  assert.equal(diff.pages.length, 1);
  assert.equal(diff.pages[0].page, 'p01');
  assert.ok(diff.pages[0].ops.length >= 1);
  await ack(dir);
  const after = await changes(dir);
  assert.equal(after.pages.length, 0);
});

await test('config writes deep-merge without dropping other keys', async () => {
  const saved = await writeConfig(configDir, { defaults: { ckpt: 'x.safetensors' } });
  assert.equal(saved.defaults.ckpt, 'x.safetensors');
  // Generation params now all live in params; defaults only holds page-level defaults
  assert.deepEqual(saved.defaults.canvas, [1088, 1920]);
  assert.equal(typeof saved.params, 'object');
  assert.equal(typeof saved.comfy.url, 'string');
});

// ---------------------------------------------------------------- Summary

await rm(dir, { recursive: true, force: true });
await rm(configDir, { recursive: true, force: true });

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) {
  for (const { name, err } of failures) console.error(`- ${name}: ${err.stack || err.message}`);
  process.exitCode = 1;
}
