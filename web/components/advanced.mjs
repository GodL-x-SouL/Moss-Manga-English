// Collapsible "Advanced" section in the right panel.
// Which fields are advanced is decided by config/manga.mjs (advanced: true); this module knows no field names:
// meta / caption / tags / palette are grouped here so the right panel shows only "what to draw" by default.

import { html, useState } from '../lib.mjs';

/** Split into [common fields, advanced fields], preserving original order */
export function splitFields(fields = []) {
  return [fields.filter((field) => !field.advanced), fields.filter((field) => field.advanced)];
}

/** A value counts as "filled": check array length, or whether a string is only whitespace */
function hasValue(value) {
  if (value === undefined || value === null) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'string') return value.trim() !== '';
  return true;
}

/** How many advanced fields are filled -- a badge hints there is more when collapsed */
export function countFilled(fields, source) {
  return fields.filter((field) => hasValue(source?.[field.key])).length;
}

/**
 * Collapsible: closed by default; opens automatically when this page/item already has advanced values, so nothing is hidden.
 * open is state-controlled, so editing text does not pop it open again after the user closes it.
 * Pass key (page id / item id): switching objects reevaluates open state from that object's own values.
 */
export default function AdvancedBox({ fields = [], source, children }) {
  const filled = countFilled(fields, source);
  const [open, setOpen] = useState(filled > 0);

  return html`<details
    class="adv"
    open=${open}
    onToggle=${(e) => {
      const next = e.currentTarget.open;
      if (next !== open) setOpen(next);
    }}
  >
    <summary>
      <span class="tri"></span>
      <span>Advanced</span>
      <span class="adv-note">Native MOSS Layout JSON params</span>
      ${filled ? html`<span class="adv-badge">${filled} filled</span>` : null}
    </summary>
    <div class="adv-body">${children}</div>
  </details>`;
}
