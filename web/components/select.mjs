// Custom dropdown styled with the studio theme instead of the browser-native select.
import { html, cls, useEffect, useRef, useState } from '../lib.mjs';

export default function Select({ value, options = [], onChange, class: className = '', disabled = false, placeholder = 'Select...' }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e) => {
      if (root.current && !root.current.contains(e.target)) setOpen(false);
    };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  const current = options.find((o) => String(o.value) === String(value));

  return html`<div class=${cls('custom-select', className)} ref=${root}>
    <button
      type="button"
      class="custom-select-trigger"
      disabled=${disabled}
      aria-haspopup="listbox"
      aria-expanded=${open}
      onClick=${() => setOpen((v) => !v)}
    >
      <span class="ellipsis">${current?.label ?? placeholder}</span><span class="caret">▾</span>
    </button>
    ${open
      ? html`<div class="custom-select-list" role="listbox">
          ${options.map((o) => html`<button
            type="button"
            role="option"
            aria-selected=${String(o.value) === String(value)}
            class=${cls('custom-select-option', String(o.value) === String(value) && 'on')}
            onClick=${() => { onChange?.(o.value); setOpen(false); }}
          >${o.label}</button>`)}
        </div>`
      : null}
  </div>`;
}
