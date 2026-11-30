// Right panel: page properties. Fields come from PAGE in config/manga.mjs; adding a field needs no change here.
// "Characters on this page" checks add/remove character items directly -- one source of truth, no second list.
// Fields marked advanced (summary.meta / summary.caption) live under "Advanced".
// Controls share item-form's Field with the item form, so tags / palette are not rendered as text boxes.

import { html, toast } from '../lib.mjs';
import { PAGE, itemType } from '../../config/manga.mjs';
import { createItem } from '../../core/manga-doc.mjs';
import { Field } from './item-form.mjs';
import AdvancedBox, { splitFields } from './advanced.mjs';

export default function PagePanel({ page, mutate, setSelection, characters = [] }) {
  const countOf = (id) => page.items.filter((it) => it.type === 'character' && it.ref === id).length;
  const [basicFields, advancedFields] = splitFields(PAGE);
  const renderField = (field) => html`<${Field}
    key=${field.key}
    field=${field}
    value=${page[field.key]}
    onChange=${(v) => mutate({ [field.key]: v })}
  />`;

  function toggleCharacter(id, on) {
    const before = countOf(id);
    mutate((cur) => {
      const items = cur.items || [];
      if (on) {
        const n = items.filter((it) => it.type === 'character').length;
        const bbox = [40 + (n % 4) * 36, 900 + (n % 3) * 28, 300 + (n % 4) * 36, 1240 + (n % 3) * 28];
        // Checking one also picks its first variant, so you don't render a bare base-appearance shell
        const owner = characters.find((char) => char.id === id);
        const first = Array.isArray(owner?.variants) ? owner.variants[0]?.id : '';
        return { ...cur, items: [...items, createItem('character', { ref: id, variant: first || '', bbox })] };
      }
      return {
        ...cur,
        items: items.filter((it) => !(it.type === 'character' && it.ref === id)),
      };
    });
    // If a character appears several times on a page, unchecking removes all -- say how many were removed
    if (!on && before > 1) {
      const name = characters.find((char) => char.id === id)?.name || id;
      toast(`Removed ${name} from ${before} place(s) on this page; Ctrl+Z to undo`);
    }
  }

  return html`<div class="col">
    ${basicFields.map(renderField)}

    ${advancedFields.length
      ? html`<${AdvancedBox} key=${page.id} fields=${advancedFields} source=${page}>
          ${advancedFields.map(renderField)}
        </${AdvancedBox}>`
      : null}

    <div class="divider"></div>
    <span class="label">Characters on this page</span>
    ${characters.length
      ? html`<div class="col" style="gap:3px">
          ${characters.map((char) => {
            const n = countOf(char.id);
            return html`<label class="rowitem" key=${char.id} style="cursor:pointer">
              <input
                type="checkbox"
                checked=${n > 0}
                onChange=${(e) => toggleCharacter(char.id, e.currentTarget.checked)}
              />
              <span class="grow ellipsis">${char.name}</span>
              <span class="mono small">${n > 1 ? `×${n}` : char.id}</span>
            </label>`;
          })}
        </div>`
      : html`<span class="hint">No characters yet -- add them via "Characters" in the top bar.</span>`}

    <div class="divider"></div>
    <span class="label">Content on this page (click to edit)</span>
    <div class="col" style="gap:3px">
      ${page.items.length
        ? page.items.map(
            (it, i) => html`<div class="rowitem" onClick=${() => setSelection({ kind: it.type, id: it.id })}>
              <span class="mono small">${itemType(it.type)?.label || it.type}${it.type === 'panel' ? i + 1 : ''}</span>
              <span class="grow ellipsis">${(it.text || it.caption || it.ref || '(empty)').slice(0, 40)}</span>
            </div>`
          )
        : html`<span class="hint">No content yet -- use the button at the bottom right of the canvas to add one.</span>`}
    </div>
  </div>`;
}
