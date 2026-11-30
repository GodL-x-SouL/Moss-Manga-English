// Self-test for update checking: spin up a fake remote locally, fully offline, without touching GitHub.
// Covers: same version / new version available / older remote / 404 / not JSON / no version / unreachable / timeout / cache / skip.
//   node tools/test-update.mjs

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { checkUpdate, describeUpdate, compareVersions, parseVersion } from '../scripts/lib/update.mjs';

// ---------------------------------------------------------------- Fake remote
let hits = 0;
const server = createServer((req, res) => {
  hits += 1;
  const send = (code, body, type = 'application/json') => {
    res.writeHead(code, { 'content-type': type });
    res.end(body);
  };
  if (req.url === '/pkg-same') return send(200, JSON.stringify({ name: 'moss', version: '2.0.0' }));
  if (req.url === '/pkg-newer') return send(200, JSON.stringify({ name: 'moss', version: '2.1.0' }));
  if (req.url === '/pkg-patch') return send(200, JSON.stringify({ name: 'moss', version: '2.0.1' }));
  if (req.url === '/pkg-older') return send(200, JSON.stringify({ name: 'moss', version: '1.9.9' }));
  if (req.url === '/pkg-bad') return send(200, 'not json at all', 'text/plain');
  if (req.url === '/pkg-noversion') return send(200, JSON.stringify({ name: 'moss' }));
  if (req.url === '/slow') return; // deliberately never replies, to test timeout
  return send(404, '{"error":"Not Found"}');
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const tmp = await mkdtemp(join(tmpdir(), 'moss-update-test-'));
const url = (name) => `${base}/${name}`;
const cache = (name) => join(tmp, `cache-${name}`); // separate cache per case so they do not overwrite each other

try {
  // ---------------------------------------------------------------- Version comparison
  assert.deepEqual(parseVersion('2.1.0'), [2, 1, 0], 'parse version');
  assert.deepEqual(parseVersion('v1.2.3'), [1, 2, 3], 'allow v prefix');
  assert.equal(parseVersion('abc'), null, 'not a version');
  assert.equal(compareVersions('2.1.0', '2.0.0'), 1, '2.1.0 > 2.0.0');
  assert.equal(compareVersions('2.0.0', '2.0.0'), 0, 'equal');
  assert.equal(compareVersions('1.9.9', '2.0.0'), -1, '1.9.9 < 2.0.0');
  assert.equal(compareVersions('2.0.10', '2.0.9'), 1, 'compare numerically, not as strings');

  // ---------------------------------------------------------------- Same version
  const same = await checkUpdate({ url: url('pkg-same'), current: '2.0.0', cacheDir: cache('same'), fresh: true });
  assert.equal(same.state, 'ok');
  assert.equal(same.hasUpdate, false, 'same version should not report an update');
  assert.equal(same.latest, '2.0.0');
  assert.equal(describeUpdate(same, { version: '2.0.0' }).join(''), 'Version: 2.0.0 · Up to date');

  // ---------------------------------------------------------------- New version available
  const newer = await checkUpdate({ url: url('pkg-newer'), current: '2.0.0', cacheDir: cache('newer'), fresh: true });
  assert.equal(newer.state, 'ok');
  assert.equal(newer.hasUpdate, true, '2.1.0 is newer than 2.0.0');
  assert.equal(newer.latest, '2.1.0');
  const line = describeUpdate(newer, { version: '2.0.0' }).join('');
  assert.match(line, /new version \(2\.1\.0\)/, 'should report the remote version');
  assert.match(line, /ask the user/, 'should prompt to ask the user');
  assert.equal(describeUpdate(newer).length, 1, 'one line only, no extra chatter');

  const patch = await checkUpdate({ url: url('pkg-patch'), current: '2.0.0', cacheDir: cache('patch'), fresh: true });
  assert.equal(patch.hasUpdate, true, 'a patch version also counts as an update');

  // ---------------------------------------------------------------- Older remote
  const older = await checkUpdate({ url: url('pkg-older'), current: '2.0.0', cacheDir: cache('older'), fresh: true });
  assert.equal(older.hasUpdate, false, 'an older remote is not an update');

  // ---------------------------------------------------------------- Various failures
  const missing = await checkUpdate({ url: `${base}/nope`, current: '2.0.0', cacheDir: cache('404'), fresh: true });
  assert.equal(missing.state, 'http');
  assert.equal(missing.status, 404);
  assert.match(describeUpdate(missing, { version: '2.0.0' }).join(''), /unavailable \(HTTP 404\)/);

  const bad = await checkUpdate({ url: url('pkg-bad'), current: '2.0.0', cacheDir: cache('bad'), fresh: true });
  assert.equal(bad.state, 'http', 'non-JSON should not throw');
  assert.match(describeUpdate(bad, { version: '2.0.0' }).join(''), /unavailable/);

  const noVersion = await checkUpdate({ url: url('pkg-noversion'), current: '2.0.0', cacheDir: cache('nover'), fresh: true });
  assert.equal(noVersion.state, 'http');
  assert.match(describeUpdate(noVersion, { version: '2.0.0' }).join(''), /no usable version/);

  const dead = await checkUpdate({ url: 'http://127.0.0.1:9/pkg.json', current: '2.0.0', cacheDir: cache('dead'), fresh: true });
  assert.equal(dead.state, 'offline', 'unreachable should degrade, not throw');
  assert.match(describeUpdate(dead, { version: '2.0.0' }).join(''), /Update: unavailable/);

  const slow = await checkUpdate({ url: url('slow'), current: '2.0.0', cacheDir: cache('slow'), fresh: true, timeoutMs: 400 });
  assert.equal(slow.state, 'offline', 'timeout should degrade');
  assert.match(describeUpdate(slow, { version: '2.0.0' }).join(''), /timed out/);

  // ---------------------------------------------------------------- Multiple candidate URLs
  const fallback = await checkUpdate({
    url: [`${base}/nope`, url('pkg-newer')],
    current: '2.0.0',
    cacheDir: cache('fallback'),
    fresh: true,
  });
  assert.equal(fallback.hasUpdate, true, 'after a 404 on the first URL, try the next');
  assert.equal(fallback.via, url('pkg-newer'), 'record which URL succeeded');

  const allDead = await checkUpdate({
    url: [`${base}/nope`, 'http://127.0.0.1:9/x.json'],
    current: '2.0.0',
    cacheDir: cache('alldead'),
    fresh: true,
  });
  assert.notEqual(allDead.state, 'ok', 'no crash even if all URLs fail');

  // ---------------------------------------------------------------- Cache
  const before = hits;
  const cached = await checkUpdate({ url: url('pkg-newer'), current: '2.0.0', cacheDir: cache('newer') });
  assert.equal(cached.cached, true, 'second call should use cache');
  assert.equal(hits, before, 'no request should be sent on a cache hit');
  assert.equal(cached.hasUpdate, true, 'cached result should be consistent');
  assert.match(describeUpdate(cached, { version: '2.0.0' }).join(''), /minutes ago/);

  // ---------------------------------------------------------------- Skip
  const skipped = await checkUpdate({ url: url('pkg-newer'), current: '2.0.0', skip: true });
  assert.equal(skipped.state, 'skipped');
  assert.equal(describeUpdate(skipped, { version: '2.0.0' }).join(''), 'Version: 2.0.0 · Update: skipped (--no-update)');

  console.log(`Update-check self-test passed: ${hits} local requests, fully offline`);
} finally {
  server.closeAllConnections?.();
  await new Promise((resolve) => server.close(resolve));
  await rm(tmp, { recursive: true, force: true }).catch(() => {});
}
