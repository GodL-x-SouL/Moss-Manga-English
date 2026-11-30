// Characters: project-level cast = base appearance + any number of variants (outfit / nude / age stage).
// Separate entry point from Project Settings; page character items store only ref + variant; appearance comes from here.
// ids are always auto-generated, never hand-entered -- they are just archive keys; users see names and notes.

import { html, api, apiPut, useState, useEffect, toast } from '../lib.mjs';

function nextId(list, prefix) {
  const used = new Set(list.map((char) => char.id));
  let n = 1;
  while (used.has(`${prefix}${n}`)) n += 1;
  return `${prefix}${n}`;
}

const cleanId = (raw) =>
  String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '');

export default function CharactersModal({ slug, open, onClose, onSaved }) {
  const [list, setList] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !slug) return;
    setList(null);
    api(`/api/projects/${slug}`)
      .then((project) => {
        setList(
          (project.characters || []).map((char) => ({
            ...char,
            variants: (char.variants || []).map((variant) => ({ ...variant })),
          })),
        );
      })
      .catch((err) => toast(err.message, 'bad'));
  }, [open, slug]);

  if (!open) return null;

  const rows = list || [];

  const patch = (index, next) =>
    setList((prev) => prev.map((char, i) => (i === index ? { ...char, ...next } : char)));

  const patchVariant = (index, vIndex, next) =>
    setList((prev) =>
      prev.map((char, i) =>
        i === index
          ? { ...char, variants: char.variants.map((v, j) => (j === vIndex ? { ...v, ...next } : v)) }
          : char,
      ),
    );

  const add = () =>
    setList((prev) => [...prev, { id: nextId(prev, 'char'), name: '', look: '', variants: [] }]);
  const remove = (index) => setList((prev) => prev.filter((_, i) => i !== index));

  const addVariant = (index) =>
    setList((prev) =>
      prev.map((char, i) =>
        i === index
          ? {
              ...char,
              variants: [
                ...(char.variants || []),
                { id: nextId(char.variants || [], 'v'), name: '', look: '', note: '' },
              ],
            }
          : char,
      ),
    );

  const removeVariant = (index, vIndex) =>
    setList((prev) =>
      prev.map((char, i) =>
        i === index ? { ...char, variants: char.variants.filter((_, j) => j !== vIndex) } : char,
      ),
    );

  async function save() {
    const cleaned = [];
    const seen = new Set();
    for (const char of rows) {
      const id = cleanId(char.id);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const entry = {
        id,
        name: String(char.name || '').trim() || id,
        look: String(char.look || '').trim(),
      };
      const note = String(char.note || '').trim();
      if (note) entry.note = note;
      const variants = [];
      const vSeen = new Set();
      for (const variant of char.variants || []) {
        const vId = cleanId(variant.id);
        const look = String(variant.look || '').trim();
        if (!vId || vSeen.has(vId) || !look) continue;
        vSeen.add(vId);
        const vNote = String(variant.note || '').trim();
        variants.push({
          id: vId,
          name: String(variant.name || '').trim() || vId,
          look,
          ...(vNote ? { note: vNote } : {}),
        });
      }
      if (variants.length) entry.variants = variants;
      cleaned.push(entry);
    }
    setBusy(true);
    try {
      const saved = await apiPut(`/api/projects/${slug}`, { characters: cleaned });
      onSaved?.(saved);
      toast('Characters saved');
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
        Characters
        <div class="spacer" style="flex:1"></div>
        <button class="btn sm ghost" onClick=${onClose}>Close</button>
      </header>
      <div class="body">
        <div class="modal-tip">
          Base appearance holds what never changes (face, eyes, hair, skin tone, body baseline); variants hold what changes (age stage, outfit, nudity, props). Pick the character first, then a variant. Use romaji for names - Chinese characters in prompts may be drawn into the image.
        </div>

        ${list === null
          ? html`<div class="hint">Loading...</div>`
          : rows.length
            ? html`<div class="cast-list">
                ${rows.map(
                  (char, i) => html`<section class="cast-card" key=${char.id + i}>
                    <header class="cast-head">
                      <span class="cast-id">${char.id}</span>
                      <input
                        class="input"
                        style="flex:1;min-width:0"
                        placeholder="CHARACTER ONE - SHION"
                        value=${char.name}
                        onInput=${(e) => patch(i, { name: e.currentTarget.value })}
                      />
                      <input
                        class="input"
                        style="max-width:190px"
                        placeholder="Notes (for yourself only)"
                        value=${char.note || ''}
                        onInput=${(e) => patch(i, { note: e.currentTarget.value })}
                      />
                      <button class="btn sm ghost" title="Delete character" onClick=${() => remove(i)}>Delete</button>
                    </header>

                    <div class="cast-body">
                      <div class="cast-block base">
                        <span class="cast-label">Base appearance - never changes</span>
                        <textarea
                          class="textarea"
                          style="min-height:56px"
                          placeholder="English: hairstyle, facial features, skin tone, body type"
                          value=${char.look}
                          onInput=${(e) => patch(i, { look: e.currentTarget.value })}
                        ></textarea>
                      </div>

                      <div class="cast-block variants">
                        <span class="cast-label">
                          Variants <span class="cast-id">${(char.variants || []).length}</span>
                        </span>
                        ${(char.variants || []).map(
                          (variant, j) => html`<div class="cast-variant" key=${variant.id + j}>
                            <div class="row" style="gap:6px;align-items:center">
                              <span class="cast-id">${variant.id}</span>
                              <input
                                class="input"
                                style="flex:1;min-width:0"
                                placeholder="NUDE 15"
                                value=${variant.name}
                                onInput=${(e) => patchVariant(i, j, { name: e.currentTarget.value })}
                              />
                              <input
                                class="input"
                                style="max-width:190px"
                                placeholder="Notes (for yourself only)"
                                value=${variant.note || ''}
                                onInput=${(e) => patchVariant(i, j, { note: e.currentTarget.value })}
                              />
                              <button class="btn sm ghost" title="Delete variant" onClick=${() => removeVariant(i, j)}>×</button>
                            </div>
                            <textarea
                              class="textarea"
                              style="min-height:44px"
                              placeholder="English: 15 years old, slim, medium breasts, completely naked"
                              value=${variant.look}
                              onInput=${(e) => patchVariant(i, j, { look: e.currentTarget.value })}
                            ></textarea>
                          </div>`,
                        )}
                        <div class="row">
                          <button class="btn sm ghost" onClick=${() => addVariant(i)}> + Variant</button>
                        </div>
                      </div>
                    </div>
                  </section>`,
                )}
              </div>`
            : html`<div class="hint">No characters yet. Define the cast here first, then you can select them on pages.</div>`}

        <div class="row">
          <button class="btn ghost" onClick=${add}> + Character</button>
        </div>
      </div>
      <footer>
        <button class="btn ghost" onClick=${onClose}>Cancel</button>
        <button class="btn inv" disabled=${busy || list === null} onClick=${save}>${busy ? 'Saving...' : 'Save'}</button>
      </footer>
    </div>
  </div>`;
}
