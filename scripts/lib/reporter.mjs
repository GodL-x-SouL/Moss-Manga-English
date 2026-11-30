// Reporter from the CLI to the preview server.
//
// Why it is needed: when an Agent renders via the CLI, the web UI used to only see a
// "done" task after versions.json landed, knowing nothing for the middle 30-40 seconds. The CLI now speaks up:
//   start → heartbeat → success/failure
//
// Three iron rules:
//   1. Best-effort: server down, port closed, timeout -- all silently skipped, **never slow down or break rendering**
//   2. Never write to stdout: `--json` output must stay clean
//   3. 400ms cap per request, serialized without piling up (dropped heartbeats do not affect correctness)

import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const TIMEOUT_MS = 400;
const BEAT_MS = 3000;

/** Find the preview server: data/server.json → default port → env var */
async function discover(dir) {
  const fromEnv = String(process.env.MOSS_SERVER || '').trim();
  if (fromEnv) return fromEnv.replace(/\/+$/, '');
  try {
    const file = join(dir, 'server.json');
    if (existsSync(file)) {
      const info = JSON.parse(await readFile(file, 'utf8'));
      if (info?.url) return String(info.url).replace(/\/+$/, '');
      if (info?.port) return `http://127.0.0.1:${info.port}`;
    }
  } catch {
    /* If unreadable, treat as absent */
  }
  return 'http://127.0.0.1:5123';
}

async function post(base, path, body) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json().catch(() => ({}));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * @param {object} options
 * @param {string} options.dir archive directory (used to find server.json)
 * @returns reporter: start / tick / done / fail / stop
 */
export async function createReporter({ dir, enabled = true } = {}) {
  if (!enabled) return noopReporter();

  const base = await discover(dir);
  // Probe first: if the server is down, degrade to noop immediately instead of waiting for a timeout on every render
  const reachable = await (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(`${base}/api/health`, { signal: controller.signal });
      return res.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  })();
  if (!reachable) return noopReporter();

  let id = null;
  let beatTimer = null;
  let lastBeat = 0;

  async function send(body) {
    const data = await post(base, '/api/tasks/external', body);
    return data;
  }

  function startBeating() {
    if (beatTimer) return;
    beatTimer = setInterval(() => {
      if (!id) return;
      void send({ op: 'beat', id });
    }, BEAT_MS);
    // Do not let this timer hold up process exit
    beatTimer.unref?.();
  }

  function stopBeating() {
    if (!beatTimer) return;
    clearInterval(beatTimer);
    beatTimer = null;
  }

  return {
    /** Start: get the task id assigned by the server (failure does not affect rendering) */
    async start(meta = {}) {
      try {
        const data = await send({ op: 'start', ...meta });
        id = data?.id || null;
        if (id) startBeating();
      } catch {
        id = null;
      }
      return id;
    },

    /** Heartbeat: include progress too (not shown in UI, useful for debugging) */
    tick(progress) {
      if (!id) return;
      const at = Date.now();
      if (at - lastBeat < BEAT_MS) return;
      lastBeat = at;
      void send({ op: 'beat', id, ...(Number.isFinite(progress) ? { progress } : {}) });
    },

    async done(patch = {}) {
      stopBeating();
      if (!id) return;
      await send({ op: 'done', id, ...patch });
      id = null;
    },

    async fail(error) {
      stopBeating();
      if (!id) return;
      await send({ op: 'fail', id, error: String(error?.message || error || 'failed') });
      id = null;
    },

    stop: stopBeating,
  };
}

function noopReporter() {
  return {
    async start() {
      return null;
    },
    tick() {},
    async done() {},
    async fail() {},
    stop() {},
  };
}
