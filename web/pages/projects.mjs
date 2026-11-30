// Project list page.

import { html, api, apiDelete, go, useState, useEffect, toast, CANVAS_PRESETS, canvasPresetValue } from '../lib.mjs';
import Select from '../components/select.mjs';

export default function ProjectsPage() {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: '', width: 1088, height: 1920, withSamplePage: true });
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const data = await api('/api/projects');
      setList(data.projects || []);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function create() {
    setBusy(true);
    try {
      const project = await api('/api/projects', {
        method: 'POST',
        body: { name: form.name.trim() || 'Untitled project', canvas: [form.width, form.height], withSamplePage: form.withSamplePage },
      });
      setCreating(false);
      setForm({ name: '', width: 1088, height: 1920, withSamplePage: true });
      go(`/p/${project.slug}`);
    } catch (err) {
      toast(err.message, 'bad');
    } finally {
      setBusy(false);
    }
  }

  async function remove(event, project) {
    event.stopPropagation();
    if (!confirm(`Delete project "${project.name}"? Its pages and history images will be deleted too.`)) return;
    try {
      await apiDelete(`/api/projects/${project.slug}`);
      toast('Deleted');
      load();
    } catch (err) {
      toast(err.message, 'bad');
    }
  }

  return html`<div class="page-scroll">
    <div class="container">
      <div class="section-title">
        <h1>Projects</h1>
        <span class="count">${list ? `${list.length} projects` : '...'}</span>
        <div class="spacer"></div>
        <button class="btn inv" onClick=${() => setCreating(true)}>New Project</button>
      </div>

      ${error ? html`<div class="banner warn"><span>${error}</span></div>` : null}

      ${list === null
        ? html`<div class="empty-state">Loading...</div>`
        : list.length === 0
          ? html`<div class="empty-state"><b>No projects yet</b>Create one, or have your Agent create it with the CLI.</div>`
          : html`<div class="grid-projects">
              ${list.map(
                (p) => html`<div class="card" key=${p.slug} onClick=${() => go(`/p/${p.slug}`)}>
                  <div class="cover">
                    ${p.cover ? html`<img src=${p.cover} alt="" loading="lazy" />` : html`<span class="empty">NO IMAGE</span>`}
                    ${p.covers && p.covers.length > 0
                      ? html`<div class="filmstrip">
                          ${p.covers.map((src) => html`<img src=${src} alt="" loading="lazy" />`)}
                        </div>`
                      : null}
                  </div>
                  <div class="meta">
                    <div class="name">${p.name}</div>
                    <div class="row">
                      <span class="sub">${p.pages} pages - ${p.images || 0} images</span>
                      <div class="spacer"></div>
                      <button class="btn sm ghost" onClick=${(e) => remove(e, p)}>Delete</button>
                    </div>
                  </div>
                </div>`
              )}
              <div class="card add" onClick=${() => setCreating(true)}> + New Project</div>
            </div>`}
    </div>

    ${creating
      ? html`<div class="modal-mask" onClick=${(e) => e.target === e.currentTarget && setCreating(false)}>
          <div class="modal">
            <header>New Project</header>
            <div class="body">
              <div class="field">
                <label>Project name</label>
                <input
                  class="input"
                  autofocus
                  value=${form.name}
                  placeholder="e.g. Convenience Store in the Rain"
                  onInput=${(e) => setForm({ ...form, name: e.currentTarget.value })}
                  onKeyDown=${(e) => e.key === 'Enter' && create()}
                />
              </div>
              <div class="field">
                <label>Resolution preset</label>
                <${Select}
                  value=${canvasPresetValue(form.width, form.height)}
                  options=${[...CANVAS_PRESETS, { value: 'custom', label: 'Custom size' }]}
                  onChange=${(v) => {
                    const p = CANVAS_PRESETS.find((x) => x.value === v);
                    if (p) setForm({ ...form, width: p.width, height: p.height });
                  }}
                />
              </div>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
                <div class="field">
                  <label>Canvas width (multiple of 16)</label>
                  <input class="input" type="number" step="16" value=${form.width} onInput=${(e) => setForm({ ...form, width: Number(e.currentTarget.value) || 1088 })} />
                </div>
                <div class="field">
                  <label>Canvas height (multiple of 16)</label>
                  <input class="input" type="number" step="16" value=${form.height} onInput=${(e) => setForm({ ...form, height: Number(e.currentTarget.value) || 1920 })} />
                </div>
              </div>
              <label class="chk">
                <input
                  type="checkbox"
                  checked=${form.withSamplePage}
                  onChange=${(e) => setForm({ ...form, withSamplePage: e.currentTarget.checked })}
                />
                Also create a sample page layout
              </label>
            </div>
            <footer>
              <button class="btn ghost" onClick=${() => setCreating(false)}>Cancel</button>
              <button class="btn inv" disabled=${busy} onClick=${create}>${busy ? 'Creating...' : 'Create'}</button>
            </footer>
          </div>
        </div>`
      : null}
  </div>`;
}
