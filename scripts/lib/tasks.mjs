// Generation task table + queue.
//
// Why a separate file: clicking Generate in the web UI and rendering via the CLI both end up as "a page got a new version".
// The task table unifies both paths so the web UI has one place to see what is running, what finished, and what came out.
//
// This only manages state transitions and knows nothing about ComfyUI: actual execution is passed in via enqueue(task, runner).
// Concurrency is fixed at 1 -- ComfyUI is itself a queue; pushing two tasks at once only slows both down.

const MAX_TASKS = 200;

export function createTasks({ emit = () => {}, limit = MAX_TASKS } = {}) {
  /** oldest → newest */
  const items = [];
  /** Tasks waiting to run (the same objects as in items) */
  const waiting = [];
  let running = null;
  let seq = 0;
  // Event sequence: clients use it to detect missed events (the id counter has a different purpose)
  let eventSeq = 0;

  const now = () => new Date().toISOString();

  /** Only hand out copies, so callers cannot mutate internal state */
  const clone = (task) => ({ ...task });

  function notify(task) {
    eventSeq += 1;
    try {
      emit('task', { ...clone(task), seq: eventSeq });
    } catch {
      /* A failing subscriber should not break the task */
    }
  }

  /** When over the limit, drop the earliest-finished first; avoid touching queued/running ones */
  function trim() {
    while (items.length > limit) {
      const index = items.findIndex((t) => t.status === 'done' || t.status === 'error');
      if (index < 0) return;
      const [gone] = items.splice(index, 1);
      const w = waiting.findIndex((one) => one.task === gone);
      if (w >= 0) waiting.splice(w, 1);
    }
  }

  /**
   * Create a task. meta may include status / source / kind / versionId... (external tasks are created directly as done).
   * Returns the internal object; enqueue must use the same one.
   */
  function add(meta = {}) {
    seq += 1;
    const task = {
      id: `t_${Date.now().toString(36)}${seq.toString(36)}`,
      kind: 'render',
      source: 'web',
      status: 'queued',
      at: now(),
      ...meta,
    };
    items.push(task);
    trim();
    notify(task);
    return task;
  }

  /** Only write fields that actually changed, so high-frequency updates like progress do not flood */
  function update(id, patch = {}) {
    const task = items.find((one) => one.id === id);
    if (!task) return null;
    let changed = false;
    for (const [key, value] of Object.entries(patch)) {
      if (task[key] === value) continue;
      task[key] = value;
      changed = true;
    }
    if (changed) notify(task);
    return task;
  }

  /** How many are ahead: the running one counts as one, queued ones count in enqueue order */
  function position(task) {
    if (!task || task.status !== 'queued') return 0;
    const at = waiting.findIndex((one) => one.task === task);
    if (at < 0) return 0;
    return at + (running ? 1 : 0);
  }

  async function pump() {
    if (running) return;
    const next = waiting.shift();
    if (!next) return;
    running = next;
    const startedAt = now();
    update(next.task.id, { status: 'running', startedAt });
    try {
      const result = await next.runner(next.task, {
        progress: (value) => update(next.task.id, { progress: value }),
      });
      update(next.task.id, {
        status: 'done',
        finishedAt: now(),
        ms: startedAt ? Date.now() - new Date(startedAt).getTime() : undefined,
        ...(result || {}),
      });
    } catch (err) {
      update(next.task.id, {
        status: 'error',
        finishedAt: now(),
        ms: startedAt ? Date.now() - new Date(startedAt).getTime() : undefined,
        error: err?.message || String(err),
      });
    } finally {
      running = null;
      // Recursive pumping is safe: pump does not await itself
      pump();
    }
  }

  function enqueue(task, runner) {
    waiting.push({ task, runner });
    pump();
    return task;
  }

  // ---------------------------------------------------------------- External tasks
  // Agents / the CLI run ComfyUI themselves, but they "announce": start, heartbeat, finish.
  // This way the web UI sees "Generating..." during the 30-40 seconds of rendering, instead of adding a record only after the image lands.
  // Announcements are best-effort: if the server is down the CLI still renders, and the filesystem path serves as fallback.

  const HEARTBEAT_TIMEOUT = 30000;

  /** Start: repeated calls with the same externalId count as one (CLI may retry) */
  function announce(meta = {}) {
    if (meta.externalId) {
      const exists = items.find((one) => one.externalId === meta.externalId);
      if (exists) {
        update(exists.id, { lastSeen: now() });
        return clone(exists);
      }
    }
    const task = add({
      kind: 'render',
      source: 'agent',
      status: 'running',
      startedAt: now(),
      lastSeen: now(),
      ...meta,
    });
    return clone(task);
  }

  /** Heartbeat: only update lastSeen, nothing else (progress is not shown, kept for debugging) */
  function beat(id, patch = {}) {
    return update(id, { lastSeen: now(), ...patch });
  }

  function finish(id, patch = {}) {
    const task = items.find((one) => one.id === id);
    if (!task) return null;
    const startedAt = task.startedAt ? new Date(task.startedAt).getTime() : Date.now();
    return update(id, {
      status: 'done',
      finishedAt: now(),
      lastSeen: now(),
      ms: Date.now() - startedAt,
      progress: 100,
      ...patch,
    });
  }

  function fail(id, error) {
    return update(id, { status: 'error', finishedAt: now(), lastSeen: now(), error: String(error || 'failed') });
  }

  /** External task lost contact (CLI crashed / network dropped) → do not leave the panel stuck on "Generating..." */
  function sweep() {
    const edge = Date.now() - HEARTBEAT_TIMEOUT;
    let touched = 0;
    for (const task of items) {
      if (task.source !== 'agent' || task.status !== 'running') continue;
      const seen = task.lastSeen || task.startedAt;
      if (!seen) continue;
      if (new Date(seen).getTime() > edge) continue;
      update(task.id, {
        status: 'error',
        finishedAt: now(),
        error: 'External task lost contact (CLI may have been interrupted)',
      });
      touched += 1;
    }
    return touched;
  }

  return {
    add,
    update,
    enqueue,
    announce,
    beat,
    finish,
    fail,
    sweep,
    /** Latest event sequence (sent to clients in snapshots) */
    lastSeq: () => eventSeq,
    position,
    /** Find a task by the id generated externally */
    byExternalId: (externalId) => {
      if (!externalId) return null;
      const task = items.find((one) => one.externalId === externalId);
      return task ? clone(task) : null;
    },
    get: (id) => {
      const task = items.find((one) => one.id === id);
      return task ? clone(task) : null;
    },
    /** newest → oldest */
    list: (max = 50) => items.slice(-max).reverse().map(clone),
    active: () => items.filter((t) => t.status === 'queued' || t.status === 'running').length,
    /** Does this page have anything queued or running? */
    activeFor: (project, page) =>
      items.some((t) => t.project === project && t.page === page && (t.status === 'queued' || t.status === 'running')),
    /** Was this version produced by a task (used to dedupe external changes) */
    byVersion: (versionId) => {
      if (!versionId) return null;
      const task = items.find((t) => t.versionId === versionId);
      return task ? clone(task) : null;
    },
    /** Has any task touched this page in the last 15 seconds (for external attribution dedupe) */
    recentlyTouched: (project, page, withinMs = 15000) => {
      const edge = Date.now() - withinMs;
      return items.some((t) => {
        if (t.project !== project || t.page !== page) return false;
        const at = t.finishedAt || t.startedAt || t.at;
        return at ? new Date(at).getTime() > edge : false;
      });
    },
  };
}
