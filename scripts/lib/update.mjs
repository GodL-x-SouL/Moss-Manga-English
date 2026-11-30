// Check whether the remote repo's package.json has a higher version.
//
// Answer one question only: is there a new version?
// No git, no commit comparison, no workspace changes -- the update itself is left to humans and agents (AGENTS.md "8. Updating").
//
// URLs try gh-proxy first, then fall back to direct: raw.githubusercontent.com can 404/timeout on some networks,
// the proxy prefix just forwards the request once; the content is still the package.json on GitHub (the repo is public).

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const RAW = 'https://raw.githubusercontent.com/Lotus0614/moss-manga-studio/main/package.json';
const DEFAULT_URLS = [`https://gh-proxy.com/${RAW}`, RAW];
const TTL_MS = 30 * 60 * 1000; // after one check, do not hit the network again for half an hour
const OFFLINE_TTL_MS = 5 * 60 * 1000; // if unreachable, cache only 5 minutes so it does not stall every time
const TIMEOUT_MS = 6000; // total budget across all candidate URLs

/** "2.1.0" → [2, 1, 0]; return null if it does not look like a version */
export function parseVersion(text) {
  const match = String(text || '').trim().match(/^v?(\d+)\.(\d+)\.(\d+)/);
  return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

/** a > b returns 1, equal 0, a < b returns -1; null if either is not a version */
export function compareVersions(a, b) {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (!left || !right) return null;
  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  }
  return 0;
}

async function readCache(file) {
  try {
    const raw = JSON.parse(await readFile(file, 'utf8'));
    if (!raw || typeof raw !== 'object' || !raw.data || typeof raw.at !== 'number') return null;
    return raw;
  } catch {
    return null;
  }
}

/** Fetch package.json from one URL; on failure do not throw, return { ok:false, state, error } so the next URL can be tried */
async function fetchPackage(url, timeoutMs) {
  let res;
  try {
    res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { accept: 'application/json', 'user-agent': 'moss-manga' },
    });
  } catch (err) {
    const timeout = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    return { ok: false, state: 'offline', error: timeout ? 'timed out' : err?.message || 'unreachable', url };
  }
  if (!res.ok) return { ok: false, state: 'http', status: res.status, error: `HTTP ${res.status}`, url };
  try {
    return { ok: true, data: await res.json(), url };
  } catch {
    return { ok: false, state: 'http', status: res.status, error: 'response was not JSON', url };
  }
}

/**
 * Try candidate URLs one by one; the first to yield a usable version provides the result.
 *
 * @param {object} opts
 * @param {string|string[]} [opts.url]  remote package.json URL(s), tried in order
 * @param {string} [opts.current]       local version
 * @param {boolean} [opts.skip]         true = skip the check (--no-update)
 * @param {boolean} [opts.fresh]        true = ignore the cache (--fresh)
 * @param {number} [opts.ttlMs]         cache TTL
 * @param {number} [opts.timeoutMs]     total budget across all candidate URLs
 * @param {string} [opts.root]          repo root (cache goes in <root>/.cache)
 * @param {string} [opts.cacheDir]      cache directory
 */
export async function checkUpdate({
  url,
  current = '',
  skip = false,
  fresh = false,
  ttlMs = TTL_MS,
  timeoutMs = TIMEOUT_MS,
  root,
  cacheDir,
} = {}) {
  const targets = (Array.isArray(url) ? url : url ? [url] : []).filter(Boolean);
  const list = targets.length ? targets : DEFAULT_URLS;
  const key = list.join('|');

  if (skip) return { state: 'skipped', current, url: list[0] };

  const cacheFile = root || cacheDir ? join(cacheDir || join(root, '.cache'), 'update-check.json') : '';

  if (cacheFile && !fresh) {
    const cached = await readCache(cacheFile);
    const ttl = cached?.data?.state === 'offline' ? OFFLINE_TTL_MS : ttlMs;
    if (cached && cached.key === key && Date.now() - cached.at < ttl) {
      return { ...cached.data, cached: true, checkedAt: cached.at };
    }
  }

  const remember = async (data) => {
    const payload = { ...data, current };
    if (cacheFile) {
      try {
        await mkdir(dirname(cacheFile), { recursive: true });
        await writeFile(
          cacheFile,
          `${JSON.stringify({ at: Date.now(), key, data: payload }, null, 2)}\n`,
          'utf8'
        );
      } catch {
        /* Failure to write the cache does not affect the result */
      }
    }
    return payload;
  };

  const deadline = Date.now() + timeoutMs;
  let last = { state: 'offline', error: 'no usable URLs', url: list[0] };

  for (const target of list) {
    const left = deadline - Date.now();
    if (left <= 0) break;
    const attempt = await fetchPackage(target, Math.max(300, left));
    if (!attempt.ok) {
      last = attempt;
      continue; // This URL failed, try the next (if the proxy is down there is still the direct connection)
    }
    const latest = typeof attempt.data?.version === 'string' ? attempt.data.version : '';
    if (!parseVersion(latest)) {
      last = { state: 'http', status: 200, error: 'remote package.json has no usable version', url: target };
      continue;
    }
    const cmp = compareVersions(latest, current);
    return remember({
      state: 'ok',
      latest,
      hasUpdate: cmp === 1,
      via: target,
      ...(cmp === null ? { error: `cannot read the local version (${current || 'empty'})` } : {}),
    });
  }

  return remember({ state: last.state, status: last.status, error: last.error, via: last.url });
}

/** Human-readable text for `doctor`: one line with version + update status. */
export function describeUpdate(update, { version = '' } = {}) {
  const current = update?.current || version || '?';
  const line = `Version: ${current}`;
  const cached =
    update?.cached && update.checkedAt
      ? `(${Math.max(1, Math.round((Date.now() - update.checkedAt) / 60000))} minutes ago)`
      : '';

  if (!update || update.state === 'skipped') return [`${line} · Update: skipped (--no-update)`];
  if (update.state === 'offline' || update.state === 'http') {
    return [`${line} · Update: unavailable (${update.error || 'unreachable'})`];
  }
  if (update.hasUpdate) {
    return [`${line} · ⚠ A new version (${update.latest}) is available! Recommended: ask the user first whether to update${cached}`];
  }
  if (update.error) return [`${line} · Update: skipped (${update.error})`];
  return [`${line} · Up to date${cached}`];
}
