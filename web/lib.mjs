// Frontend shared layer: Preact + htm + a minimal fetch wrapper and SSE client.
// No state library on purpose: shared data is held by the page root and passed down as props.

import { h, render } from 'preact';
import { useState, useEffect, useRef, useCallback, useMemo } from 'preact/hooks';
import htm from 'htm';

export const html = htm.bind(h);
export { h, render, useState, useEffect, useRef, useCallback, useMemo };

export const cls = (...parts) => parts.filter(Boolean).join(' ');

/** Canvas presets shared by the New Project and Project Settings forms. */
export const CANVAS_PRESETS = [
    { value: '1088x1920', label: 'Full HD portrait - 1088x1920', width: 1088, height: 1920 },
    { value: '1920x1088', label: 'Full HD landscape - 1920x1088', width: 1920, height: 1088 },
    { value: '1152x1920', label: 'HD portrait - 1152x1920', width: 1152, height: 1920 },
    { value: '1440x2560', label: 'QHD portrait - 1440x2560', width: 1440, height: 2560 },
    { value: '1536x2560', label: 'High portrait - 1536x2560', width: 1536, height: 2560 },
    { value: '768x1280', label: 'Standard portrait - 768x1280', width: 768, height: 1280 },
];
export function canvasPresetValue(width, height) {
    return CANVAS_PRESETS.find((p) => p.width === Number(width) && p.height === Number(height))?.value || 'custom';
}

/** Unified API call: throws an error with the server message on non-2xx */
export async function api(path, { method = 'GET', body, headers } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'content-type': 'application/json', ...headers } : headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const apiGet = (path) => api(path);
export const apiPost = (path, body) => api(path, { method: 'POST', body });
export const apiPut = (path, body) => api(path, { method: 'PUT', body });
export const apiDelete = (path) => api(path, { method: 'DELETE' });

/**
 * POST a message and invoke a callback for each SSE event.
 * Uses fetch instead of EventSource because we need POST + a body.
 */
export async function streamPost(path, body, onEvent, signal) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  });
  if (!res.ok || !res.body) {
    const text = await res.text().catch(() => '');
    let message = `Request failed (${res.status})`;
    try {
      message = JSON.parse(text).error || message;
    } catch {
      /* Non-JSON response */
    }
    throw new Error(message);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx = buffer.indexOf('\n\n');
    while (idx >= 0) {
      const chunk = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const event = { type: 'message', data: null };
      for (const line of chunk.split('\n')) {
        if (line.startsWith('event:')) event.type = line.slice(6).trim();
        else if (line.startsWith('data:')) {
          const raw = line.slice(5).trim();
          try {
            event.data = JSON.parse(raw);
          } catch {
            event.data = raw;
          }
        }
      }
      if (event.type !== 'message' || event.data !== null) onEvent(event);
      idx = buffer.indexOf('\n\n');
    }
  }
}

/** Hash routes: #/projects, #/p/<projectId>/p/<pageId>, #/settings */export function parseRoute(hash = window.location.hash) {
  const path = (hash || '').replace(/^#/, '') || '/';
  const parts = path.split('/').filter(Boolean);
  if (!parts.length) return { name: 'projects', params: {} };
  if (parts[0] === 'settings') return { name: 'settings', params: {} };
  if (parts[0] === 'projects') return { name: 'projects', params: {} };
  if (parts[0] === 'p' && parts[1]) {
    return { name: 'editor', params: { projectId: parts[1], pageId: parts[3] || '' } };
  }
  return { name: 'projects', params: {} };
}

export function go(path) {
  window.location.hash = path.startsWith('#') ? path : `#${path}`;
}

export function useRoute() {
  const [route, setRoute] = useState(() => parseRoute());
  useEffect(() => {
    const onChange = () => setRoute(parseRoute());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export function useLoad(loader, deps = []) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    loader()
      .then((data) => alive && setState({ data, error: '', loading: false }))
      .catch((err) => alive && setState({ data: null, error: err.message, loading: false }));
    return () => {
      alive = false;
    };
  }, [...deps, tick]);
  return { ...state, reload: () => setTick((t) => t + 1) };
}

/** Debounce input */
export function useDebounced(value, delay = 400) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ---------------------------------------------------------------- Minimal global state
// Only holds a little cross-page data (e.g. what the top bar shows); business data stays with each page.

export const app = { settings: null, project: null, page: null };
const appListeners = new Set();

export function setApp(patch) {
  Object.assign(app, patch);
  for (const fn of appListeners) fn(app);
}

export function useApp() {
  const [, force] = useState(0);
  useEffect(() => {
    const fn = () => force((n) => n + 1);
    appListeners.add(fn);
    return () => appListeners.delete(fn);
  }, []);
  return app;
}

// ---------------------------------------------------------------- Global toasts

const toastItems = [];
const toastListeners = new Set();

export function toast(message, kind = '') {
  const item = { id: `${Date.now()}${Math.random()}`, message, kind };
  toastItems.push(item);
  for (const fn of toastListeners) fn([...toastItems]);
  setTimeout(
    () => {
      const idx = toastItems.indexOf(item);
      if (idx >= 0) toastItems.splice(idx, 1);
      for (const fn of toastListeners) fn([...toastItems]);
    },
    kind === 'bad' ? 6000 : 3500
  );
  return item.id;
}

export function useToasts() {
  const [items, setItems] = useState([...toastItems]);
  useEffect(() => {
    toastListeners.add(setItems);
    return () => toastListeners.delete(setItems);
  }, []);
  return items;
}
