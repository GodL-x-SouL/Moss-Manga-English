// Left workbench: three tabs -- Prompt / History / Changes. Display only; data comes from the editor.
// The workbench is a tall narrow sidebar, so everything stacks vertically; no side-by-side columns.

import { html, cls, formatTime, toast } from '../lib.mjs';

export function PromptPanel({ compiled, warnings }) {
  return html`<div class="col" style="gap:14px">
    <div class="col" style="gap:6px;min-width:0">
      <div class="row">
        <span class="mono small muted">${compiled?.stats?.items || 0} items - ${compiled?.stats?.bytes || 0} bytes</span>
        <div class="spacer"></div>
        <button class="btn sm ghost" onClick=${() => {
          navigator.clipboard?.writeText(compiled?.json || '');
          toast('Copied');
        }}>Copy JSON</button>
      </div>
      <div class="prompt-box">${compiled?.json || '(compile failed)'}</div>
    </div>
    <div class="col" id="validation-panel" style="gap:6px;min-width:0;scroll-margin-top:12px">
      <span class="mono small muted">Validation</span>
      ${warnings.length
        ? html`<ul class="warn-list">
            ${warnings.map(
              (w) => html`<li class=${w.level}>
                <span class="code">${w.code}</span>
                <span>${w.message}</span>
              </li>`
            )}
          </ul>`
        : html`<span class="hint">No issues found.</span>`}
    </div>
  </div>`;
}

export function HistoryPanel({ versions, current, onPick }) {
  const list = [...versions].reverse();
  const activeId = current || list[0]?.id;
  if (!list.length) return html`<div class="hint">This page has no rendered image yet. Click "Generate" at the top right.</div>`;
  return html`<div class="history-strip">
    ${list.map((v) => {
      const on = v.id === activeId;
      return html`<div
        class=${cls('version', on && 'on')}
        key=${v.id}
        title=${on ? `Currently using ${v.id}` : `Click to use this version (${v.id}${v.kind === 'edit' ? ', edited' : ''})`}
        onClick=${() => onPick(v.id)}
      >
        ${v.kind === 'edit'
          ? html`<span class="kind-badge" title=${`Based on ${v.base || '?'}: ${v.editPrompt || ''}`}>Edit</span>`
          : null}
        <img src=${v.image} alt="" loading="lazy" title=${v.kind === 'edit' ? `Edited: ${v.editPrompt || ''}` : 'Rendered'} onClick=${() => onPick(v.id)} />
        <div class="vmeta">
          <b>${v.id}</b>${formatTime(v.at).slice(5)}
        </div>
      </div>`;
    })}
  </div>`;
}

export function ChangesPanel({ changes, onReload, onAck }) {
  if (!changes) return html`<div class="hint">Loading... <button class="btn sm ghost" onClick=${onReload}>Refresh</button></div>`;
  if (!changes.pages.length) {
    return html`<div class="row">
      <span class="hint">No changes since rev ${changes.since} (current rev ${changes.to}).</span>
      <div class="spacer"></div>
      <button class="btn sm ghost" onClick=${onReload}>Refresh</button>
    </div>`;
  }
  return html`<div class="col" style="gap:8px">
    <div class="row">
      <span class="mono small muted">rev ${changes.since} -> ${changes.to}</span>
      <div class="spacer"></div>
      <button class="btn sm ghost" onClick=${onReload}>Refresh</button>
      <button class="btn sm" onClick=${onAck}>Mark as viewed</button>
    </div>
    ${changes.pages.map(
      (group) => html`<div class="col" style="gap:2px">
        <span class="mono small">Page ${group.index ?? '?'} · ${group.title || group.page}</span>
        ${group.ops.map((op) => html`<div class="small" style="border-left:2px solid var(--line);padding-left:8px">${describe(op)}</div>`)}
      </div>`
    )}
  </div>`;
}

function describe(op) {
  if (op.op === 'create') return 'Page created';
  if (op.op === 'add') return `+ ${op.target} ${op.id} [${(op.bbox || []).join(',')}]${op.text ? `"${op.text}"` : ''}`;
  if (op.op === 'remove') return `- ${op.target} ${op.id}`;
  if (op.op === 'bbox') return `~ ${op.target} ${op.id} [${op.from.join(',')}] -> [${op.to.join(',')}]`;
  if (op.op === 'text') return `~ text ${op.id}: "${op.from}" -> "${op.to}"`;
  if (op.op === 'page') return `~ page.${op.field}: ${op.from ?? '(empty)'} -> ${op.to ?? '(empty)'}`;
  return `~ ${op.target} ${op.id} ${op.field}`;
}
