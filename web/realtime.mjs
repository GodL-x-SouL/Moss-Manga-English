// The one refresh coordinator: all "should we refetch?" decisions live here.
//
// Four sources, one pending flag, one flush:
//   1. task events (authoritative) -- completion carries a versionId; no filesystem dependency, fastest and most reliable
//   2. archive events -- Agent edits page JSON directly (rev/mtime comparison)
//   3. resync / reconnect -- server file watcher rebuilt or SSE dropped: full refetch
//   4. /api/revision polling -- fallback in case fs.watch misses events
//
// Why refreshes used to be flaky: once pending was blocked by dirty/saving, it only flushed on the next save;
// if the user stopped editing, it stayed stuck forever. Now there is also a 1-second retry timer.

import { api, useEffect, useRef } from './lib.mjs';
import { onArchive, onResync, onTask, useTasks } from './tasks.mjs';

const POLL_MS = 5000;
const RETRY_MS = 1000;
const RETRY_MAX = 30;
const DEBOUNCE_MS = 120;

/**
 * @param {object} options
 * @param {string} options.projectId
 * @param {string} options.pageId
 * @param {{current: any}} options.pageRef
 * @param {{current: boolean}} options.dirtyRef
 * @param {{current: boolean}} options.savingRef
 * @param {{current: number}} [options.mtimeRef]
 * @param {(id: string) => void} options.reloadPage
 * @param {(id: string) => void} options.reloadVersions
 * @param {() => void} [options.refreshProject]
 * @param {() => void} [options.refreshPages]
 * @returns {() => void} flushPending: call after saving
 */
export function useLivePage(options) {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const pending = useRef({ page: false, versions: false, project: false });
  const retry = useRef({ timer: null, left: 0 });
  const debounce = useRef(null);
  const { epoch } = useTasks();

  /** Actually refetch. Returns whether it succeeded (false when blocked by dirty/saving) */
  const flushNow = useRef(() => {
    const now = optionsRef.current;
    if (!now.pageId) return true;
    if (now.dirtyRef?.current || now.savingRef?.current) return false;

    const todo = pending.current;
    pending.current = { page: false, versions: false, project: false };
    if (todo.page) now.reloadPage?.(now.pageId);
    if (todo.versions) now.reloadVersions?.(now.pageId);
    if (todo.project) now.refreshProject?.();
    return true;
  }).current;

  const hasPending = () => pending.current.page || pending.current.versions || pending.current.project;

  /** Queue one refresh: if blocked, schedule a retry so it never gets stuck */
  const flushPending = useRef(() => {
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => {
      debounce.current = null;
      if (flushNow()) {
        retry.current.left = 0;
        if (retry.current.timer) {
          clearInterval(retry.current.timer);
          retry.current.timer = null;
        }
        return;
      }
      if (retry.current.timer) return;
      retry.current.timer = setInterval(() => {
        retry.current.left += 1;
        if (flushNow() || !hasPending() || retry.current.left >= RETRY_MAX) {
          clearInterval(retry.current.timer);
          retry.current.timer = null;
          retry.current.left = 0;
        }
      }, RETRY_MS);
    }, DEBOUNCE_MS);
  }).current;

  // ---- 1. Task events: on completion, fetch the version directly without waiting for the filesystem
  useEffect(() => {
    return onTask((task) => {
      if (task.project !== optionsRef.current.projectId) return;
      if (task.status === 'done' || task.status === 'error') {
        if (task.page === optionsRef.current.pageId) pending.current.versions = true;
        optionsRef.current.refreshPages?.();
        flushPending();
      }
    });
  }, [flushPending]);

  // ---- 2. Disk events
  useEffect(() => {
    return onArchive((change) => {
      const items = (change?.items || []).filter((item) => item.project === optionsRef.current.projectId);
      if (!items.length) return;

      const current = optionsRef.current.pageRef?.current;
      const pageHit = items.find((item) => item.kind === 'page' && item.page === current?.id);
      if (pageHit) {
        // rev covers writes via savePage; mtime covers direct JSON edits (rev unchanged)
        const newerRev = Number(pageHit.rev || 0) > Number(current?.rev || 0);
        const newerMtime = Number(pageHit.mtime || 0) > Number(optionsRef.current.mtimeRef?.current || 0);
        if (newerRev || newerMtime) pending.current.page = true;
      }
      if (items.some((item) => item.kind === 'versions' || item.kind === 'image')) pending.current.versions = true;
      if (items.some((item) => item.kind === 'project')) pending.current.project = true;

      optionsRef.current.refreshPages?.();
      flushPending();
    });
  }, [flushPending]);

  // ---- 3. Server requested a full refetch
  useEffect(() => {
    return onResync(() => {
      pending.current = { page: true, versions: true, project: true };
      flushPending();
    });
  }, [flushPending]);

  // ---- SSE reconnect (epoch changed): we may have missed everything while offline, so refetch all
  const seenEpoch = useRef(epoch);
  useEffect(() => {
    if (epoch === seenEpoch.current) return;
    seenEpoch.current = epoch;
    pending.current = { page: true, versions: true, project: true };
    optionsRef.current.refreshPages?.();
    flushPending();
  }, [epoch, flushPending]);

  // ---- 4. Fingerprint polling fallback
  useEffect(() => {
    let last = '';
    const check = async () => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      const data = await api(`/api/revision?project=${encodeURIComponent(optionsRef.current.projectId)}`).catch(() => null);
      if (!data?.stamp) return;
      if (!last) {
        last = data.stamp;
        return;
      }
      if (data.stamp === last) return;
      last = data.stamp;
      pending.current.page = true;
      pending.current.versions = true;
      flushPending();
    };
    const timer = setInterval(check, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') check();
    };
    document.addEventListener('visibilitychange', onVisible);
    check();
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [flushPending]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (debounce.current) clearTimeout(debounce.current);
      if (retry.current.timer) clearInterval(retry.current.timer);
    };
  }, []);

  return flushPending;
}
