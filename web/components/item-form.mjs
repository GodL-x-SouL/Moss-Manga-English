// Item properties form: generated entirely from config/manga.mjs field declarations; no field names are hard-coded here.
// Add a new type/field and the matching control appears automatically. Fields marked advanced go into "Advanced".

import { html, cls } from '../lib.mjs';
import { fieldsOf, itemType, optionsOf, fieldHint } from '../../config/manga.mjs';
import AdvancedBox, { splitFields } from './advanced.mjs';

const TYPE_LABEL = (key) => itemType(key)?.label || key;

/** Control for one field: shared by page and item properties; type decides the appearance */
export function Field({ field, value, onChange, characters, item }) {
  const label = html`<label>${field.label}${field.required ? html`<span class="req">*</span>` : null}</label>`;
  // Dynamic options (characters, variants) need the current item and the project's character list
  const ctx = { item, characters: characters || [] };

  if (field.type === 'bool') {
    // Unset booleans use the field's default (horizontal on by default; flags like solo off by default)
    const on = value === undefined ? (field.default ?? true) : value !== false;
    return html`<div class="field">
      ${label}
      <label class="row" style="gap:6px;align-items:center">
        <input type="checkbox" checked=${on} onChange=${(e) => onChange(e.currentTarget.checked)} />
        <span class="hint">${on ? 'On' : 'Off'}</span>
      </label>
    </div>`;
  }

  if (field.type === 'enum') {
    const options = optionsOf(field, ctx);
    const hint = fieldHint(field, ctx);
    return html`<div class="field">
      ${label}
      <select
        class="select"
        value=${value ?? field.default ?? ''}
        onChange=${(e) => onChange(e.currentTarget.value === '' ? undefined : e.currentTarget.value)}
      >
        ${options.map((option) => html`<option value=${option.value}>${option.label}</option>`)}
        <option value="">X Clear</option>
      </select>
      ${hint ? html`<span class="hint">${hint}</span>` : null}
    </div>`;
  }

  if (field.type === 'number') {
    return html`<div class="field">
      ${label}
      <input class="input" type="number" value=${value ?? ''} onInput=${(e) => onChange(e.currentTarget.value === '' ? undefined : Number(e.currentTarget.value))} />
    </div>`;
  }

  if (field.type === 'longtext') {
    return html`<div class="field">
      ${label}
      <textarea class="textarea" style="min-height:96px" value=${value ?? ''} onInput=${(e) => onChange(e.currentTarget.value)}></textarea>
    </div>`;
  }

  if (field.type === 'tags') {
    return html`<div class="field">
      ${label}
      <input
        class="input"
        value=${(value || []).join(' ')}
        placeholder="3-6 short English words"
        onInput=${(e) => onChange(e.currentTarget.value.split(/[\s,]+/).filter(Boolean))}
      />
    </div>`;
  }

  if (field.type === 'palette') {
    const list = value || [];
    return html`<div class="field">
      ${label}
      <div class="row wrap">
        ${list.map(
          (hex, i) => html`<span class="swatch" key=${hex + i}>
            <input
              type="color"
              value=${hex}
              onInput=${(e) => {
                const next = [...list];
                next[i] = e.currentTarget.value.toUpperCase();
                onChange(next);
              }}
            />
            <button class="swatch-x" onClick=${() => onChange(list.filter((_, j) => j !== i))}>×</button>
          </span>`
        )}
        ${list.length < 5 ? html`<button class="chip" onClick=${() => onChange([...list, '#000000'])}> + Color</button>` : null}
      </div>
    </div>`;
  }

  return html`<div class="field">
    ${label}
    <input class="input" value=${value ?? ''} onInput=${(e) => onChange(e.currentTarget.value)} />
  </div>`;
}

/** A single item: fields come from the registry and are all shown (no visibility filtering in the right panel); advanced fields are collapsed */
export default function ItemForm({ item, patchItem, removeItem, onBack, onCopy, characters }) {
  const [basicFields, advancedFields] = splitFields(fieldsOf(item.type));
  // When changing character, also switch to its first variant, otherwise you get a character with no age or outfit
  const changeField = (field, value) => {
    if (field.key !== 'ref') return patchItem(item.id, { [field.key]: value });
    const owner = (characters || []).find((char) => char.id === value);
    const first = Array.isArray(owner?.variants) ? owner.variants[0]?.id : '';
    return patchItem(item.id, { ref: value, variant: first || '' });
  };
  const renderField = (field) => html`<${Field}
    key=${field.key}
    field=${field}
    item=${item}
    value=${item[field.key]}
    characters=${characters}
    onChange=${(v) => changeField(field, v)}
  />`;

  return html`<div class="col">
    <div class="row">
      <button class="btn sm ghost" onClick=${onBack}> Back</button>
      <span class="tag">${TYPE_LABEL(item.type)}</span>
      <div class="spacer"></div>
      <button class="btn sm ghost" onClick=${onCopy}>Copy</button>
      <button class="btn sm ghost" onClick=${() => removeItem(item.id)}>Delete</button>
    </div>

    <div class="field">
      <label>Coordinates x1 / y1 / x2 / y2</label>
      <div class="row">
        ${item.bbox.map(
          (v, i) => html`<input
            class="input"
            type="number"
            style="width:25%"
            value=${Math.round(v)}
            onInput=${(e) => {
              const bbox = [...item.bbox];
              bbox[i] = Number(e.currentTarget.value);
              patchItem(item.id, { bbox });
            }}
          />
        `)}
      </div>
    </div>

    ${basicFields.map(renderField)}

    ${advancedFields.length
      ? html`<${AdvancedBox} key=${item.id} fields=${advancedFields} source=${item}>
          ${advancedFields.map(renderField)}
        </${AdvancedBox}>`
      : null}
  </div>`;
}
