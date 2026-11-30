// Project settings: defaults for new pages + project-level workflow params (blank = follow global).
// The param list is also generated from workflow placeholders; no specific names are hard-coded.

import { html, api, apiPut, useState, useEffect, toast, CANVAS_PRESETS, canvasPresetValue } from '../lib.mjs';
import { pageField, optionsOf } from '../../config/manga.mjs';
import Select from './select.mjs';

const AUTO = ['prompt', 'width', 'height', 'seed', 'image'];

export default function ProjectSettings({ slug, open, onClose, onSaved, onOpenGlobal }) {
  const STYLES = optionsOf(pageField('style'));
  const [form, setForm] = useState(null);
  const [globalParams, setGlobalParams] = useState({});
  const [params, setParams] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !slug) return;
    Promise.all([api(`/api/projects/${slug}`), api('/api/config')])
      .then(async ([p, cfg]) => {
        setGlobalParams(cfg.params || {});
        setForm({
          name: p.name,
          style: (p.defaults || {}).style || 'mono',
          vertical: (p.defaults || {}).vertical !== false,
          canvas: p.canvas || [1088, 1920],
          params: { ...(p.params || {}) },
        });
        const name = cfg.workflow?.name;
        if (name) {
          const wf = await api(`/api/workflows/${encodeURIComponent(name)}`);
          setParams((wf.params || []).filter((x) => !AUTO.includes(x.name)));
        }
      })
      .catch((err) => toast(err.message, 'bad'));
  }, [open, slug]);

  if (!open || !form) return null;

  const setParam = (name, value) =>
    setForm((prev) => {
      const next = { ...prev, params: { ...prev.params } };
      if (value === undefined) delete next.params[name];
      else next.params[name] = value;
      return next;
    });

  async function save() {
    setBusy(true);
    try {
      const saved = await apiPut(`/api/projects/${slug}`, {
        name: form.name,
        canvas: form.canvas,
        defaults: { style: form.style, vertical: form.vertical },
        params: form.params,
      });
      onSaved?.(saved);
      toast('Saved');
      onClose?.();
    } catch (err) {
      toast(err.message, 'bad');
    } finally {
      setBusy(false);
    }
  }

  return html`<div class="modal-mask" onClick=${(e) => e.target === e.currentTarget && onClose?.()}>
    <div class="modal wide">
      <header>
        Project Settings
        <div class="spacer" style="flex:1"></div>
        <button class="btn sm ghost" onClick=${onClose}>Close</button>
      </header>
      <div class="body">
        <div class="field">
          <label>Project name</label>
          <input class="input" value=${form.name} onInput=${(e) => setForm({ ...form, name: e.currentTarget.value })} />
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="field">
            <label>Default art style</label>
            <${Select} value=${form.style} options=${STYLES} onChange=${(v) => setForm({ ...form, style: v })} />
          </div>
        </div>

        <div class="field">
          <label>Default text layout</label>
          <div class="row">
            <button class=${`chip ${form.vertical ? 'on' : 'ghost'}`} onClick=${() => setForm({ ...form, vertical: true })}>All vertical</button>
            <button class=${`chip ${form.vertical ? 'ghost' : 'on'}`} onClick=${() => setForm({ ...form, vertical: false })}>All horizontal</button>
          </div>
        </div>

        <div class="field">
          <label>Resolution preset</label>
          <${Select}
            value=${canvasPresetValue(form.canvas[0], form.canvas[1])}
            options=${[...CANVAS_PRESETS, { value: 'custom', label: 'Custom size' }]}
            onChange=${(v) => {
              const p = CANVAS_PRESETS.find((x) => x.value === v);
              if (p) setForm({ ...form, canvas: [p.width, p.height] });
            }}
          />
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          <div class="field">
            <label>Canvas width (multiple of 16)</label>
            <input class="input" type="number" step="16" value=${form.canvas[0]} onInput=${(e) => setForm({ ...form, canvas: [Number(e.currentTarget.value) || 1088, form.canvas[1]] })} />
          </div>
          <div class="field">
            <label>Canvas height (multiple of 16)</label>
            <input class="input" type="number" step="16" value=${form.canvas[1]} onInput=${(e) => setForm({ ...form, canvas: [form.canvas[0], Number(e.currentTarget.value) || 1920] })} />
          </div>
        </div>
        <span class="hint">Only affects pages created from now on; existing page sizes are unchanged.</span>

        <div class="divider"></div>
        <span class="label">Project-level workflow parameters (blank = follow global)</span>
        ${params.length
          ? html`<div class="param-grid">
              ${params.map((p) => {
                const own = form.params[p.name];
                const fallback = globalParams[p.name] ?? (p.hasDefault ? p.defaultValue : '');
                return html`<div class="field" key=${p.name}>
                  <label>${p.name} <span class="mono">{{${p.name}}}</span></label>
                  <input
                    class="input"
                    type=${p.type === 'number' ? 'number' : 'text'}
                    value=${own !== undefined ? own : ''}
                    placeholder=${fallback === '' || fallback === undefined ? 'Not set' : `Global: ${fallback}`}
                    onInput=${(e) => {
                      const raw = e.currentTarget.value;
                      if (raw === '') return setParam(p.name, undefined);
                      if (p.type === 'number') return setParam(p.name, Number(raw));
                      if (p.type === 'boolean') return setParam(p.name, raw === 'true');
                      return setParam(p.name, raw);
                    }}
                  />
                </div>`;
              })}
            </div>`
          : html`<span class="hint">The current workflow has no parameters to fill.</span>`}

        <div class="divider"></div>
        <div class="row">
          <span class="hint">The workflow itself is global; this only overrides parameter values.</span>
          <div class="spacer"></div>
          <button class="btn ghost" onClick=${onOpenGlobal}>Open Global Settings</button>
        </div>
      </div>
      <footer>
        <button class="btn ghost" onClick=${onClose}>Cancel</button>
        <button class="btn inv" disabled=${busy} onClick=${save}>${busy ? 'Saving...' : 'Save'}</button>
      </footer>
    </div>
  </div>`;
}
