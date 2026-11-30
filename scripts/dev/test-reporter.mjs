// Reporter self-test: use an in-process fake server to verify the payloads are correct and that an absent server does not slow things down.
//   node scripts/dev/test-reporter.mjs

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { createReporter } from '../lib/reporter.mjs';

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

/** Fake server: record received payloads; start returns a fixed id */
async function fakeServer() {
  const calls = [];
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      if (req.url === '/api/health') {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"ok":true}');
        return;
      }
      if (req.url === '/api/tasks/external') {
        const body = JSON.parse(raw || '{}');
        calls.push(body);
        res.writeHead(body.op === 'start' ? 201 : 200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(body.op === 'start' ? { id: 't_fake_1' } : { ok: true }));
        return;
      }
      res.writeHead(404).end('{}');
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  return { server, port, calls, url: `http://127.0.0.1:${port}` };
}

await test('start / beat / done payload shapes are correct', async () => {
  const fake = await fakeServer();
  try {
    const reporter = await createReporter({ dir: '/nonexistent', enabled: true });
    // Specify the address directly, skipping server.json discovery
    const reporter2 = await createReporter({ dir: '/nonexistent' });
    // Point to the fake server via env var
    process.env.MOSS_SERVER = fake.url;
    const r = await createReporter({ dir: '/nonexistent' });
    const id = await r.start({ project: 'proj-x', page: 'p01', index: 1, title: 'Home', kind: 'render' });
    assert.equal(id, 't_fake_1');
    r.tick(42);
    await r.done({ versionId: 'v009', image: '/media/proj-x/x.png', seed: 123 });

    const start = fake.calls.find((c) => c.op === 'start');
    assert.equal(start.project, 'proj-x');
    assert.equal(start.page, 'p01');
    assert.equal(start.kind, 'render');
    const done = fake.calls.find((c) => c.op === 'done');
    assert.equal(done.id, 't_fake_1');
    assert.equal(done.versionId, 'v009');
    assert.equal(done.seed, 123);
    void reporter;
    void reporter2;
  } finally {
    delete process.env.MOSS_SERVER;
    await new Promise((resolve) => fake.server.close(resolve));
  }
});

await test('fail includes the reason', async () => {
  const fake = await fakeServer();
  process.env.MOSS_SERVER = fake.url;
  try {
    const r = await createReporter({ dir: '/nonexistent' });
    await r.start({ project: 'p', page: 'p01', kind: 'edit' });
    await r.fail(new Error('Cannot reach ComfyUI'));
    const failed = fake.calls.find((c) => c.op === 'fail');
    assert.equal(failed.id, 't_fake_1');
    assert.match(failed.error, /ComfyUI/);
  } finally {
    delete process.env.MOSS_SERVER;
    await new Promise((resolve) => fake.server.close(resolve));
  }
});

await test('server absent: immediately degrade to noop, no throw, no delay', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'moss-reporter-'));
  // Point to a port that is definitely not listening
  await writeFile(join(dir, 'server.json'), JSON.stringify({ url: 'http://127.0.0.1:9', port: 9 }), 'utf8');
  try {
    const started = Date.now();
    const r = await createReporter({ dir });
    const elapsed = Date.now() - started;
    assert.ok(elapsed < 1200, `health probe should not exceed 1.2s, got ${elapsed}ms`);
    const id = await r.start({ project: 'p', page: 'p01' });
    assert.equal(id, null);
    r.tick(10);
    await r.done({ versionId: 'v001' }); // should not throw
    await r.fail(new Error('x')); // should not throw
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

await test('find the address from data/server.json', async () => {
  const fake = await fakeServer();
  const dir = await mkdtemp(join(tmpdir(), 'moss-reporter-'));
  await writeFile(join(dir, 'server.json'), JSON.stringify({ url: fake.url, port: fake.port }), 'utf8');
  try {
    const r = await createReporter({ dir });
    const id = await r.start({ project: 'p', page: 'p02' });
    assert.equal(id, 't_fake_1');
  } finally {
    await rm(dir, { recursive: true, force: true });
    await new Promise((resolve) => fake.server.close(resolve));
  }
});

await test('missing directory does not crash (falls back to default when server.json is unreadable)', async () => {
  // A preview server may actually be running locally, so only assert 'no throw' rather than requiring a null id
  const r = await createReporter({ dir: '/definitely/not/here' });
  let id = 'unset';
  await r.start({ project: 'p', page: 'p01' }).then((value) => {
    id = value;
  });
  assert.ok(id === null || typeof id === 'string', 'either null or a task id, must not throw');
  await r.done({});
  await r.fail(new Error('x'));
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) process.exitCode = 1;
