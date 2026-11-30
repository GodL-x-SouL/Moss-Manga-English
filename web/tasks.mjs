// Task store (global singleton): one SSE connection to /api/stream, shared site-wide.
//
// Why a separate module: generation state used to live in the editor (gen / busyGen / jobsRef),
// it was lost on navigation and could not be shown elsewhere. The server is the single source of truth; this is just a mirror:
//   - On open, GET /api/tasks once for a snapshot
//   - Then update incrementally via SSE task events
//   - After a successful reconnect, fetch again to avoid missing events
//
// archive events (disk changes) are not handled here, just forwarded to subscribers:
// Whether to refresh a page depends on the editor's rev, not on a guess by the store.

import { api, useEffect, useState } from './lib.mjs';

const MAX_TASKS = 80;
const DOCK_KEY = 'moss.taskDock';

const state = {
  tasks: [],
  active: 0,
  open: false,
  collapsed: readCollapsed(),
  connected: false,
  hidden: new Set(),
};

const listeners = new Set();
const archiveListeners = new Set();
const taskListeners = new Set();
const resyncListeners = new Set();

/** Increments on every (re)connect: the coordinator sees the change and does a full refetch */
let epoch = 0;

function readCollapsed() {
  try {
    return localStorage.getItem(DOCK_KEY) === '1';
  } catch {
    return false;
  }
}

function writeCollapsed(value) {
  try {
    localStorage.setItem(DOCK_KEY, value ? '1' : '0');
  } catch {
    /* If saving fails, apply for this session only */
  }
}

function snapshot() {
  return {
    tasks: state.tasks.filter((task) => !state.hidden.has(task.id)),
    active: state.active,
    open: state.open,
    collapsed: state.collapsed,
    connected: state.connected,
    epoch,
  };
}

function publish() {
  const next = snapshot();
  for (const fn of listeners) fn(next);
}

function recount() {
  state.active = state.tasks.filter((t) => t.status === 'queued' || t.status === 'running').length;
}

function parse(event) {
  try {
    return JSON.parse(event.data);
  } catch {
    return null;
  }
}

/** Merge by id; new tasks go to the front */
function merge(task) {
  if (!task?.id) return;
  const index = state.tasks.findIndex((one) => one.id === task.id);
  if (index >= 0) state.tasks[index] = { ...state.tasks[index], ...task };
  else state.tasks.unshift(task);
  if (state.tasks.length > MAX_TASKS) state.tasks.length = MAX_TASKS;
  recount();
}

let source = null;
let started = false;

export async function refreshTasks() {
  const data = await api('/api/tasks?limit=80').catch(() => null);
  if (!data?.tasks) return;
  state.tasks = data.tasks;
  recount();
  publish();
}

/** Idempotent: repeated calls keep a single connection */
export function connectTasks() {
  if (started) return;
  started = true;
  refreshTasks();
  openSource();
  // Heartbeat: avoid showing stale state forever while SSE is down
  setInterval(() => {
    if (!state.connected) refreshTasks();
  }, 10000);
}

let reconnectTimer = null;

function openSource() {
  source = new EventSource('/api/stream');
  source.addEventListener('snapshot', (event) => {
    const data = parse(event);
    if (!data?.tasks) return;
    state.tasks = data.tasks;
    recount();
    publish();
  });
  source.addEventListener('task', (event) => {
    const task = parse(event);
    if (!task) return;
    merge(task);
    publish();
    // The coordinator (web/realtime.mjs) uses this to refresh the page on task completion, without waiting for the filesystem
    for (const fn of taskListeners) fn(task);
  });
  source.addEventListener('archive', (event) => {
    const change = parse(event);
    if (!change) return;
    for (const fn of archiveListeners) fn(change);
  });
  source.addEventListener('resync', (event) => {
    const info = parse(event) || {};
    epoch += 1;
    publish();
    for (const fn of resyncListeners) fn(info);
  });
  source.onopen = () => {
    const reconnected = !state.connected;
    state.connected = true;
    if (reconnected) epoch += 1;
    publish();
    // Fetch a snapshot after (re)connecting so tasks completed while offline are not missed
    if (reconnected) refreshTasks();
  };
  source.onerror = () => {
    if (state.connected) {
      state.connected = false;
      publish();
    }
    // After a server restart, EventSource can stay CLOSED and never reconnect: rebuild it
    if (source && source.readyState === EventSource.CLOSED) {
      if (reconnectTimer) return;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        openSource();
      }, 2000);
    }
  };
}

/** After submitting, insert locally without waiting for SSE */
export function trackTask(task) {
  if (!task?.id) return;
  merge(task);
  publish();
}

export function setDockOpen(open) {
  state.open = Boolean(open);
  if (state.open) state.collapsed = false;
  publish();
}

export function openDock() {
  state.open = true;
  state.collapsed = false;
  publish();
}

export function toggleDock() {
  state.open = !state.open;
  if (state.open) state.collapsed = false;
  publish();
}

export function setDockCollapsed(collapsed) {
  state.collapsed = Boolean(collapsed);
  state.open = !state.collapsed;
  writeCollapsed(state.collapsed);
  publish();
}

/** Clear finished: remove from the UI only, do not touch the archive */
export function clearFinished() {
  for (const task of state.tasks) {
    if (task.status === 'done' || task.status === 'error') state.hidden.add(task.id);
  }
  publish();
}

/** Subscribe to disk changes (archive events); returns an unsubscribe function */
export function onArchive(fn) {
  archiveListeners.add(fn);
  return () => archiveListeners.delete(fn);
}

/** Subscribe to task transitions (task events): used to refresh the page when rendering finishes */
export function onTask(fn) {
  taskListeners.add(fn);
  return () => taskListeners.delete(fn);
}

/** Server requested a full refetch (e.g. file watcher was rebuilt) */
export function onResync(fn) {
  resyncListeners.add(fn);
  return () => resyncListeners.delete(fn);
}

export function useTasks() {
  const [snap, setSnap] = useState(snapshot);
  useEffect(() => {
    const fn = (next) => setSnap(next);
    listeners.add(fn);
    fn(snapshot());
    return () => listeners.delete(fn);
  }, []);
  return snap;
}

/** Latest task for a page: active first, otherwise the most recent */
export function useTaskForPage(pageId) {
  const { tasks } = useTasks();
  if (!pageId) return null;
  const mine = tasks.filter((task) => task.page === pageId);
  return mine.find((t) => t.status === 'queued' || t.status === 'running') || mine[0] || null;
}

/** How many tasks are ahead of this one (the running one counts as one) */
export function queueAhead(tasks, task) {
  if (!task || task.status !== 'queued') return 0;
  const queued = tasks
    .filter((one) => one.status === 'queued')
    .sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
  const at = queued.findIndex((one) => one.id === task.id);
  const running = tasks.some((one) => one.status === 'running') ? 1 : 0;
  return Math.max(0, at) + running;
}
