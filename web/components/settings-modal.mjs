// Global settings modal: ComfyUI + workflows + parameter forms generated from placeholders.
// No hard-coded names like steps/cfg/lora -- whatever placeholders the workflow has, that is what gets rendered.

import { html, api, apiPut, useState, useEffect, toast } from '../lib.mjs';

/** These are always filled by code, not shown in the form */
const AUTO = ['prompt', 'width', 'height', 'seed', 'image'];

/** The edit workflow only needs three placeholders: image + prompt + seed (a fixed seed makes successive edits blurry) */
const EDIT_NEEDS = ['prompt', 'image', 'seed'];

export default function SettingsModal({ open, config, onClose, onSaved }) {
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState('');
  const [status, setStatus] = useState(null);
  const [workflows, setWorkflows] = useState([]);
  const [wf, setWf] = useState({ raw: '', params: [], ok: false, missing: [] });
  const [wfEdit, setWfEdit] = useState({ params: [], missing: [] });

  useEffect(() => {
    if (!open || !config) return;
    setForm(JSON.parse(JSON.stringify(config)));
    setStatus(null);
  }, [open, config]);

  useEffect(() => {
    if (!open) return;
    api('/api/workflows')
      .then((data) => setWorkflows(data.workflows || []))
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const name = form?.workflow?.name;
    if (!name) {
      setWf({ raw: '', params: [], ok: false, missing: [] });
      return;
    }
    api(`/api/workflows/${encodeURIComponent(name)}`)
      .then((data) => {
        const params = data.params || [];
        setWf({ raw: data.raw || '', params, ok: Boolean(data.ok), missing: data.missing || [] });
        setForm((prev) => {
          if (!prev) return prev;
          const next = { ...prev, params: { ...(prev.params || {}) } };
          for (const p of params) {
            if (p.hasDefault && next.params[p.name] === undefined) next.params[p.name] = p.defaultValue;
          }
          return next;
        });
      })
      .catch(() => setWf({ raw: '', params: [], ok: false, missing: [] }));
  }, [open, form?.workflow?.name]);

  // Edit workflow: only checks {{prompt}} and {{image}}; its param form is not used
  useEffect(() => {
    if (!open) return;
    const name = form?.edit?.name;
    if (!name) {
      setWfEdit({ params: [], missing: [] });
      return;
    }
    api(`/api/workflows/${encodeURIComponent(name)}`)
      .then((data) => {
        const names = new Set((data.params || []).map((p) => p.name));
        setWfEdit({ params: data.params || [], missing: EDIT_NEEDS.filter((key) => !names.has(key)) });
      })
      .catch(() => setWfEdit({ params: [], missing: EDIT_NEEDS, error: 'Could not load this workflow' }));
  }, [open, form?.edit?.name]);

  if (!open || !form) return null;

  const patchComfy = (patch) => setForm({ ...form, comfy: { ...form.comfy, ...patch } });
  const setParam = (name, value) =>
    setForm((prev) => {
      const next = { ...prev, params: { ...prev.params } };
      if (value === undefined) delete next.params[name];
      else next.params[name] = value;
      return next;
    });

  const editable = (wf.params || []).filter((p) => !AUTO.includes(p.name));
  const autoParams = (wf.params || []).filter((p) => AUTO.includes(p.name));
  const valueOf = (p) => (form.params && form.params[p.name] !== undefined ? form.params[p.name] : '');

  async function testComfy() {
    setBusy('comfy');
    setStatus(null);
    try {
      const res = await api('/api/comfy/models');
      setStatus(res.ok ? { ok: true, message: 'Connected' } : { ok: false, message: res.message || 'Cannot connect' });
    } catch (err) {
      setStatus({ ok: false, message: err.message });
    } finally {
      setBusy('');
    }
  }

  async function save() {
    setBusy('save');
    try {
      const saved = await apiPut('/api/config', {
        comfy: form.comfy,
        workflow: form.workflow,
        edit: form.edit,
        params: form.params || {},
      });
      onSaved?.(saved);
      toast('Saved');
      onClose?.();
    } catch (err) {
      toast(err.message, 'bad');
    } finally {
      setBusy('');
    }
  }

  async function saveWorkflow() {
    setBusy('wf');
    try {
      const res = await apiPut(`/api/workflows/${encodeURIComponent(form.workflow.name || 'default.json')}`, { raw: wf.raw });
      setForm({ ...form, workflow: { ...form.workflow, name: res.name } });
      const savedCfg = await apiPut('/api/config', { workflow: { name: res.name } });
      onSaved?.(savedCfg);
      toast(`Saved ${res.name} (${res.params?.length || 0} placeholders)`);
    } catch (err) {
      toast(err.message, 'bad');
    } finally {
      setBusy('');
    }
  }

  return html`<div class="modal-mask" onClick=${(e) => e.target === e.currentTarget && onClose?.()}>
    <div class="modal wide">
      <header>
        Settings
        <div class="spacer" style="flex:1"></div>
        <button class="btn sm ghost" onClick=${onClose}>Close</button>
      </header>
      <div class="body">
        <section class="panel-box">
          <header>ComfyUI</header>
          <div class="body">
            <div class="row2">
              <div class="field">
                <label>Service URL</label>
                <input class="input" value=${form.comfy.url} placeholder="http://127.0.0.1:8188" onInput=${(e) => patchComfy({ url: e.currentTarget.value })} />
              </div>
              <div class="field">
                <label>Per-image timeout (ms)</label>
                <input class="input" type="number" value=${form.comfy.timeoutMs} onInput=${(e) => patchComfy({ timeoutMs: Number(e.currentTarget.value) || 180000 })} />
              </div>
            </div>
            <div class="row">
              <button class="btn" disabled=${busy === 'comfy'} onClick=${testComfy}>${busy === 'comfy' ? 'Testing...' : 'Test Connection'}</button>
              ${status ? html`<div class="status ${status.ok ? 'ok' : 'bad'}">${status.ok ? 'OK' : 'FAIL'} · ${status.message}</div>` : null}
            </div>
          </div>
        </section>

        <section class="panel-box">
          <header>
            Generation workflow (MOSS)
            ${form.workflow.name ? html`<span class="tag">${form.workflow.name}</span>` : html`<span class="tag" style="background:var(--danger);color:#fff">Not set</span>`}
          </header>
          <div class="body">
            <div class="row">
              <select
                class="select grow"
                value=${form.workflow.name || ''}
                onChange=${(e) => setForm({ ...form, workflow: { ...form.workflow, name: e.currentTarget.value } })}
              >
                <option value="">(none selected)</option>
                ${workflows.map((w) => html`<option value=${w.name}>${w.name}${w.ok ? '' : '(missing placeholders)'}</option>`)}
              </select>
            </div>
            ${wf.missing?.length ? html`<div class="status bad">Missing placeholders: ${wf.missing.map((m) => `{{${m}}}`).join(', ')}</div>` : null}
            <div class="row wrap">
              ${(wf.params || []).map((p) => html`<span class="chip ghost">{{${p.name}}}</span>`)}
              ${(wf.params || []).length ? null : html`<span class="hint">No placeholders yet.</span>`}
            </div>
            <details>
              <summary class="hint" style="cursor:pointer">View / replace workflow JSON (usually edited by the Agent)</summary>
              <textarea
                class="textarea"
                style="min-height:140px;margin-top:8px;font-family:var(--mono);font-size:11px"
                value=${wf.raw}
                placeholder="Paste ComfyUI 'Export (API)' JSON; expose a param as {{name:default}}"
                onInput=${(e) => setWf({ ...wf, raw: e.currentTarget.value })}
              ></textarea>
              <div class="row">
                <div class="spacer"></div>
                <button class="btn" disabled=${busy === 'wf'} onClick=${saveWorkflow}>${busy === 'wf' ? 'Saving...' : 'Save Workflow'}</button>
              </div>
            </details>
          </div>
        </section>

        <section class="panel-box">
          <header>
            Edit workflow (image editing)
            ${form.edit?.name ? html`<span class="tag">${form.edit.name}</span>` : html`<span class="tag">No edit workflow</span>`}
          </header>
          <div class="body">
            <div class="row">
              <select
                class="select grow"
                value=${form.edit?.name || ''}
                onChange=${(e) => setForm({ ...form, edit: { ...(form.edit || {}), name: e.currentTarget.value } })}
              >
                <option value="">(no edit workflow)</option>
                ${workflows.map((w) => html`<option value=${w.name}>${w.name}</option>`)}
              </select>
            </div>
            ${wfEdit.missing?.length
              ? html`<div class="status bad">
                  Missing placeholders: ${wfEdit.missing.map((m) => `{{${m}}}`).join(', ')}. The edit workflow must replace three spots: set LoadImage's image to
                  {{image}}, the prompt node to {{prompt}}, and KSampler's seed to {{seed}} (a fixed seed makes successive edits blurry).
                </div>`
              : null}
            <div class="row wrap">
              ${(wfEdit.params || []).map((p) => html`<span class="chip ghost">{{${p.name}}}</span>`)}
            </div>
            <div class="hint">Editing uses the page's current version as reference and saves the result as a new version; size, steps, and model all come from the workflow.</div>
          </div>
        </section>

        <section class="panel-box">
          <header>Workflow parameters</header>
          <div class="body">
            ${editable.length
              ? html`<div class="param-grid">
                  ${editable.map(
                    (p) => html`<div class="field" key=${p.name}>
                      <label>${p.name} <span class="mono">{{${p.name}}}</span></label>
                      <input
                        class="input"
                        type=${p.type === 'number' ? 'number' : 'text'}
                        value=${valueOf(p)}
                        placeholder=${p.hasDefault ? `Default: ${p.defaultValue}` : 'No default; required'}
                        onInput=${(e) => {
                          const raw = e.currentTarget.value;
                          if (raw === '') return setParam(p.name, undefined);
                          if (p.type === 'number') return setParam(p.name, Number(raw));
                          if (p.type === 'boolean') return setParam(p.name, raw === 'true');
                          return setParam(p.name, raw);
                        }}
                      />
                    </div>`
                  )}
                </div>`
              : html`<span class="hint">${form.workflow.name ? 'This workflow has no parameters to fill.' : 'Select a workflow first.'}</span>`}
            ${autoParams.length
              ? html`<div class="row wrap">
                  <span class="hint">Auto-filled by code:</span>
                  ${autoParams.map((p) => html`<span class="chip ghost">{{${p.name}}}</span>`)}
                </div>`
              : null}
          </div>
        </section>

        <div class="hint mono">Archive: ${config?.archive || ''}</div>
      </div>
      <footer>
        <button class="btn ghost" onClick=${onClose}>Cancel</button>
        <button class="btn inv" disabled=${busy === 'save'} onClick=${save}>${busy === 'save' ? 'Saving...' : 'Save'}</button>
      </footer>
    </div>
  </div>`;
}
