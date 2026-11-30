// Task queue self-test: no ComfyUI needed (runners are all fake).
//   node scripts/dev/test-tasks.mjs

import assert from 'node:assert/strict';

import { createTasks } from '../lib/tasks.mjs';

let passed = 0;
const failures = [];
const test = async (name, fn) => {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    failures.push({ name, err });
    console.error(`  ✗ ${name}\n    ${err.message}`);
  }
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

await test('run in enqueue order, concurrency is always 1', async () => {
  const seen = [];
  let live = 0;
  let peak = 0;
  const tasks = createTasks();
  const mk = (name) =>
    tasks.enqueue(
      tasks.add({ page: name, project: 'p' }),
      async () => {
        live += 1;
        peak = Math.max(peak, live);
        seen.push(name);
        await sleep(5);
        live -= 1;
        return { image: `/m/${name}.png`, versionId: `v_${name}` };
      }
    );
  mk('a');
  mk('b');
  mk('c');
  await sleep(60);
  assert.deepEqual(seen, ['a', 'b', 'c'], 'execution order must match enqueue order');
  assert.equal(peak, 1, 'only one task may run at a time');
  assert.equal(tasks.active(), 0);
  assert.ok(tasks.list().every((t) => t.status === 'done'));
});

await test('failures do not block later tasks; error reason is kept on the task', async () => {
  const tasks = createTasks();
  tasks.enqueue(tasks.add({ page: 'bad' }), async () => {
    throw new Error('workflow not configured');
  });
  tasks.enqueue(tasks.add({ page: 'good' }), async () => ({ versionId: 'v002' }));
  await sleep(40);
  const [good, bad] = tasks.list();
  assert.equal(good.status, 'done');
  assert.equal(bad.status, 'error');
  assert.match(bad.error, /workflow not configured/);
  assert.equal(tasks.active(), 0, 'queue must continue after a failure');
});

await test('queue position: the running one counts as ahead', async () => {
  const tasks = createTasks();
  const a = tasks.add({ page: 'a' });
  const b = tasks.add({ page: 'b' });
  const c = tasks.add({ page: 'c' });
  tasks.enqueue(a, () => sleep(30));
  tasks.enqueue(b, () => sleep(5));
  tasks.enqueue(c, () => sleep(5));
  await sleep(5);
  assert.equal(tasks.position(a), 0, 'the running one is not queued');
  assert.equal(tasks.position(b), 1);
  assert.equal(tasks.position(c), 2);
  await sleep(60);
});

await test('progress only writes changed fields; repeated updates do not emit events', async () => {
  const events = [];
  const tasks = createTasks({ emit: (type, task) => events.push({ type, task: { ...task } }) });
  const a = tasks.add({ page: 'a' });
  const before = events.length;
  tasks.update(a.id, { progress: 40 });
  tasks.update(a.id, { progress: 40 });
  tasks.update(a.id, { progress: 41 });
  assert.equal(events.length - before, 2, '40 emits once, then 41 emits once');
  tasks.update(a.id, { progress: 41, status: 'running' });
  assert.equal(events.at(-1).task.status, 'running');
});

await test('progress callback writes the value to the task (not shown in UI, but data must be there)', async () => {
  const tasks = createTasks();
  let task;
  tasks.enqueue((task = tasks.add({ page: 'a' })), async (_task, ctx) => {
    ctx.progress(30);
    ctx.progress(70);
    return { versionId: 'v003' };
  });
  await sleep(30);
  assert.equal(tasks.get(task.id).progress, 70);
});

await test('external tasks can be created as done and looked up by version id', async () => {
  const tasks = createTasks();
  tasks.add({
    page: 'p03',
    project: 'proj-x',
    source: 'agent',
    kind: 'render',
    status: 'done',
    versionId: 'v031',
    image: '/media/proj-x/v031.png',
  });
  const hit = tasks.byVersion('v031');
  assert.equal(hit.source, 'agent');
  assert.equal(hit.status, 'done');
  assert.equal(tasks.byVersion('nope'), null);
});

await test('recentlyTouched dedupes external versions', async () => {
  const tasks = createTasks();
  const t = tasks.add({ page: 'p01', project: 'proj-x' });
  tasks.update(t.id, { status: 'done', finishedAt: new Date().toISOString() });
  assert.equal(tasks.recentlyTouched('proj-x', 'p01'), true);
  assert.equal(tasks.recentlyTouched('proj-x', 'p02'), false);
  assert.equal(tasks.recentlyTouched('other', 'p01'), false);
  assert.equal(tasks.recentlyTouched('proj-x', 'p01', 0), false, 'a zero time window should not match');
});

await test('activeFor only covers queued and running', async () => {
  const tasks = createTasks();
  const t = tasks.add({ page: 'p01', project: 'proj-x' });
  assert.equal(tasks.activeFor('proj-x', 'p01'), true);
  tasks.update(t.id, { status: 'done' });
  assert.equal(tasks.activeFor('proj-x', 'p01'), false);
});

await test('list is newest-first; over the limit, drop finished ones first', async () => {
  const tasks = createTasks({ limit: 3 });
  tasks.add({ page: 'a' });
  const b = tasks.add({ page: 'b' });
  tasks.update(b.id, { status: 'done' });
  tasks.add({ page: 'c' });
  tasks.add({ page: 'd' });
  const list = tasks.list();
  assert.ok(list.length <= 3, `over the limit should trim, got ${list.length}`);
  assert.equal(list[0].page, 'd');
  assert.ok(!list.some((t) => t.page === 'b'), 'the earliest-finished one is trimmed');
});

await test('external task: announce → beat → finish end to end', async () => {
  const events = [];
  const tasks = createTasks({ emit: (type, task) => events.push(task) });
  const task = tasks.announce({
    externalId: 'cli-1',
    project: 'proj-x',
    page: 'p02',
    index: 2,
    title: 'Page 2',
    kind: 'render',
  });
  assert.equal(task.source, 'agent');
  assert.equal(task.status, 'running');
  assert.equal(tasks.active(), 1, 'running should count as active');

  tasks.beat(task.id);
  tasks.finish(task.id, { versionId: 'v010', image: '/media/proj-x/x.png' });
  const done = tasks.get(task.id);
  assert.equal(done.status, 'done');
  assert.equal(done.versionId, 'v010');
  assert.equal(tasks.active(), 0);

  // an announced version can be claimed by byVersion so the fs fallback does not add a duplicate
  assert.equal(tasks.byVersion('v010').id, task.id);
  assert.ok(events.some((e) => e.status === 'running'));
  assert.ok(events.some((e) => e.status === 'done'));
});

await test('external task: same externalId creates only one (CLI retries do not duplicate)', async () => {
  const tasks = createTasks();
  const a = tasks.announce({ externalId: 'same', project: 'p', page: 'p01' });
  const b = tasks.announce({ externalId: 'same', project: 'p', page: 'p01' });
  assert.equal(a.id, b.id);
  assert.equal(tasks.list().length, 1);
});

await test('external task failures carry a reason', async () => {
  const tasks = createTasks();
  const task = tasks.announce({ externalId: 'cli-2', project: 'p', page: 'p01' });
  tasks.fail(task.id, 'Cannot reach ComfyUI');
  const after = tasks.get(task.id);
  assert.equal(after.status, 'error');
  assert.match(after.error, /ComfyUI/);
});

await test('sweep: external tasks with stale heartbeats are marked failed; web tasks are unaffected', async () => {
  const tasks = createTasks();
  const dead = tasks.announce({ externalId: 'dead', project: 'p', page: 'p01' });
  const web = tasks.add({ project: 'p', page: 'p02' }); // a queued web task
  // Turn lastSeen back 60 seconds
  tasks.update(dead.id, { lastSeen: new Date(Date.now() - 60000).toISOString() });
  const touched = tasks.sweep();
  assert.equal(touched, 1);
  assert.equal(tasks.get(dead.id).status, 'error');
  assert.match(tasks.get(dead.id).error, /lost contact/);
  assert.equal(tasks.get(web.id).status, 'queued', 'web tasks should not be swept');
});

await test('sweep: tasks still heartbeating are left alone', async () => {
  const tasks = createTasks();
  const task = tasks.announce({ externalId: 'alive', project: 'p', page: 'p01' });
  tasks.beat(task.id);
  assert.equal(tasks.sweep(), 0);
  assert.equal(tasks.get(task.id).status, 'running');
});

await test('events carry an incrementing seq so clients can detect missed events', async () => {
  const seen = [];
  const tasks = createTasks({ emit: (type, task) => seen.push(task.seq) });
  tasks.add({ page: 'a' });
  tasks.add({ page: 'b' });
  const c = tasks.add({ page: 'c' });
  tasks.update(c.id, { status: 'done' });
  assert.deepEqual(seen, [1, 2, 3, 4]);
  assert.equal(tasks.lastSeq(), 4);
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exitCode = 1;
