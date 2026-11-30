// ComfyUI client: only depends on HTTP + built-in WebSocket, no external packages.
//
// Endpoints used: /system_stats /object_info /prompt /history /view /interrupt /queue

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class ComfyError extends Error {
  constructor(message, { status = 0, details = null } = {}) {
    super(message);
    this.name = 'ComfyError';
    this.status = status;
    this.details = details;
  }
}

export class ComfyClient {
  constructor({ url = 'http://127.0.0.1:8188', token = '', timeoutMs = 180000 } = {}) {
    this.url = String(url || '').trim().replace(/\/+$/, '');
    this.token = token;
    this.timeoutMs = timeoutMs;
  }

  get base() {
    return this.url || 'http://127.0.0.1:8188';
  }

  headers(extra = {}) {
    const h = { ...extra };
    if (this.token) h.authorization = `Bearer ${this.token}`;
    return h;
  }

  async request(path, { method = 'GET', body, timeoutMs = 15000, raw = false } = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${this.base}${path}`, {
        method,
        headers: this.headers(body ? { 'content-type': 'application/json' } : {}),
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new ComfyError(`ComfyUI ${path} returned ${res.status}${detail ? `: ${detail.slice(0, 300)}` : ''}`, {
          status: res.status,
          details: detail,
        });
      }
      if (raw) return Buffer.from(await res.arrayBuffer());
      return await res.json();
    } catch (err) {
      if (err instanceof ComfyError) throw err;
      if (err.name === 'AbortError') throw new ComfyError(`ComfyUI request timed out: ${this.base}${path}`);
      throw new ComfyError(`Cannot reach ComfyUI (${this.base}): ${err.message}`);
    } finally {
      clearTimeout(timer);
    }
  }

  stats() {
    return this.request('/system_stats', { timeoutMs: 8000 });
  }

  objectInfo() {
    return this.request('/object_info', { timeoutMs: 30000 });
  }

  queue() {
    return this.request('/queue');
  }

  interrupt() {
    return this.request('/interrupt', { method: 'POST', body: {} });
  }

  /** Submit a graph, return prompt_id; node errors include raw details for debugging */
  async submit(graph) {
    const clientId = `manga_${Math.random().toString(36).slice(2, 10)}`;
    const data = await this.request('/prompt', { method: 'POST', body: { prompt: graph, client_id: clientId } });
    if (data.node_errors && Object.keys(data.node_errors).length) {
      const first = Object.values(data.node_errors)[0];
      const message = first?.errors?.[0]?.message || 'node validation failed';
      throw new ComfyError(`Workflow node error: ${message}`, { status: 400, details: data.node_errors });
    }
    if (!data.prompt_id) throw new ComfyError('ComfyUI did not return a prompt_id', { details: data });
    return { promptId: data.prompt_id, clientId, queueNumber: data.number };
  }

  history(promptId) {
    return this.request(`/history/${promptId}`, { timeoutMs: 15000 });
  }

  view({ filename, subfolder = '', type = 'output' }) {
    const qs = new URLSearchParams({ filename, subfolder, type });
    return this.request(`/view?${qs}`, { raw: true, timeoutMs: 60000 });
  }

  /**
   * Upload an image to ComfyUI's input directory and return the path LoadImage recognizes (subdirectories get a prefix).
   * Needed for editing: the edit workflow's reference image must first be in input.
   */
  async uploadImage(buffer, filename, { subfolder = 'moss', type = 'input', overwrite = true, timeoutMs = 60000 } = {}) {
    const form = new FormData();
    form.append('image', new Blob([buffer]), filename);
    form.append('overwrite', String(Boolean(overwrite)));
    if (subfolder) form.append('subfolder', subfolder);
    form.append('type', type);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${this.base}/upload/image`, {
        method: 'POST',
        headers: this.headers(),
        body: form,
        signal: controller.signal,
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        throw new ComfyError(`Failed to upload reference image (${res.status})${detail ? `: ${detail.slice(0, 200)}` : ''}`, { status: res.status });
      }
      const data = await res.json();
      const name = data?.name || filename;
      const sub = data?.subfolder ?? subfolder;
      return sub ? `${sub}/${name}` : name;
    } catch (err) {
      if (err instanceof ComfyError) throw err;
      if (err.name === 'AbortError') throw new ComfyError('Reference image upload timed out');
      throw new ComfyError(`Cannot reach ComfyUI (${this.base}): ${err.message}`);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Wait for results while watching progress. Progress uses WebSocket (silently degrades to pure polling on failure).
   */
  async run(graph, { onProgress = () => {}, onEvent = () => {}, timeoutMs = this.timeoutMs } = {}) {
    const { promptId } = await this.submit(graph);
    onEvent({ type: 'queued', promptId });
    const stop = this.watch(promptId, { onProgress, onEvent });
    const started = Date.now();
    try {
      while (Date.now() - started < timeoutMs) {
        await sleep(1000);
        const history = await this.history(promptId);
        const entry = history?.[promptId];
        if (!entry) continue;
        if (entry.status?.status_str === 'error') {
          const msg = entry.status?.messages?.find((m) => m[0] === 'execution_error')?.[1];
          throw new ComfyError(
            `Generation failed${msg?.exception_message ? `: ${msg.exception_message}` : ''}${msg?.node_type ? ` (node ${msg.node_type})` : ''}`,
            { details: entry.status }
          );
        }
        const images = collectImages(entry.outputs);
        if (!images.length) continue;
        onProgress({ value: 1, max: 1, node: null });
        return { promptId, images, entry, ms: Date.now() - started };
      }
      throw new ComfyError('Timed out waiting for generation result (you can increase the timeout in settings)');
    } finally {
      stop();
    }
  }

  /** Open a WebSocket to listen for progress; returns a close function. All errors are swallowed and never affect the main flow. */
  watch(promptId, { onProgress = () => {}, onEvent = () => {} } = {}) {
    if (typeof WebSocket !== 'function') return () => {};
    let socket;
    try {
      const wsBase = this.base.replace(/^http/i, 'ws');
      socket = new WebSocket(`${wsBase}/ws?clientId=watch_${promptId}`);
    } catch {
      return () => {};
    }
    socket.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (msg.data?.prompt_id && msg.data.prompt_id !== promptId) return;
      if (msg.type === 'progress') onProgress({ value: msg.data.value, max: msg.data.max, node: msg.data.node });
      else if (msg.type === 'executing' && msg.data?.node === null) onEvent({ type: 'executing-done' });
      else if (msg.type === 'execution_error') onEvent({ type: 'error', data: msg.data });
    });
    socket.addEventListener('error', () => {});
    return () => {
      try {
        socket.close();
      } catch {
        /* already closed */
      }
    };
  }
}

/** All image outputs in history.outputs */
export function collectImages(outputs = {}) {
  const out = [];
  for (const [nodeId, output] of Object.entries(outputs)) {
    for (const image of output?.images || []) {
      out.push({ nodeId, filename: image.filename, subfolder: image.subfolder || '', type: image.type || 'output' });
    }
  }
  return out;
}

export function comfyFromSettings(settings) {
  return new ComfyClient({
    url: settings?.comfy?.url,
    token: settings?.comfy?.token,
    timeoutMs: settings?.comfy?.timeoutMs || 180000,
  });
}

export { sleep };
