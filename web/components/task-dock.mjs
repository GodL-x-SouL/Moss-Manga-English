// Generation queue dock: the "Tasks" button in the top bar + the floating panel.
// Display only; all state lives in web/tasks.mjs (the server is the single source of truth).
//
// No percentage on purpose: the number is unreliable; status text is more honest.

import { html, api, cls, go } from '../lib.mjs';
import {
  clearFinished,
  queueAhead,
  setDockCollapsed,
  setDockOpen,
  useTasks,
} from '../tasks.mjs';

const KIND_LABEL = { render: 'Generate', edit: 'Edit' };

function pageLabel(task) {
  const index = task.index ? `Page ${task.index}` : task.page;
  return task.title ? `${index} · ${task.title}` : index;
}

function statusText(task, ahead) {
  if (task.status === 'queued') return ahead > 0 ? `Queued - ${ahead} ahead` : 'Queued - up next';
  if (task.status === 'running') return task.kind === 'edit' ? 'Editing...' : 'Generating...';
  if (task.status === 'done') {
    const seconds = task.ms ? ` · ${(task.ms / 1000).toFixed(1)}s` : '';
    const version = task.versionId ? ` · ${task.versionId}` : '';
    return `Done${seconds}${version}`;
  }
  return task.error ? `Failed: ${task.error}` : 'Failed';
}

/** Clicking a result thumbnail: adopt the version first, then navigate (otherwise you see the old image) */
async function openResult(task) {
  if (task.versionId) {
    await api(`/api/projects/${task.project}/versions/current`, {
      method: 'POST',
      body: { id: task.versionId, pageId: task.page },
    }).catch(() => {});
  }
  go(`/p/${task.project}/p/${task.page}`);
}

function row(task, tasks) {
  const ahead = queueAhead(tasks, task);
  const done = task.status === 'done';
  return html`<div class=${cls('task-row', task.status)} key=${task.id}>
    <div
      class="task-thumb"
      title=${done && task.image ? 'Click to go to this page and adopt this version' : ''}
      onClick=${() => (done && task.image ? openResult(task) : go(`/p/${task.project}/p/${task.page}`))}
    >
      ${done && task.image
        ? html`<img src=${task.image} alt="" loading="lazy" />`
        : html`<span class="task-dot"></span>`}
    </div>
    <div class="task-main">
      <div class="task-line">
        <span class="task-title">${pageLabel(task)}</span>
        <span class=${cls('task-badge', task.source === 'agent' ? 'agent' : 'web')}>
          ${task.source === 'agent' ? 'External' : KIND_LABEL[task.kind] || 'Generate'}
        </span>
      </div>
      <div class=${cls('task-status', task.status)}>${statusText(task, ahead)}</div>
    </div>
  </div>`;
}

export default function TaskDock() {
  const { tasks, active, open, collapsed, connected } = useTasks();

  if (collapsed) {
    return html`<button
      class="task-chip collapsed"
      title="Expand task queue"
      onClick=${() => setDockCollapsed(false)}
    >${active ? html`<span class="task-spin"></span>` : '⇱'}</button>`;
  }

  return html`<div class="task-dock">
    <button class=${cls('task-chip', active > 0 && 'busy')} onClick=${() => setDockOpen(!open)}>
      <span class="task-chip-label">Tasks</span>
      ${active > 0 ? html`<span class="task-count">${active}</span>` : null}
      <span class="task-caret">${open ? '▾' : '▸'}</span>
    </button>

    ${open
      ? html`<div class="task-panel">
          <div class="task-head">
            <span>Generation queue</span>
            ${active ? html`<span class="task-count">${active} running</span>` : null}
            <div class="spacer"></div>
            <button class="task-link" onClick=${() => clearFinished()}>Clear finished</button>
            <button class="task-link" title="Collapse" onClick=${() => setDockCollapsed(true)}>✕</button>
          </div>
          ${connected ? null : html`<div class="task-offline">Connection lost, reconnecting...</div>`}
          <div class="task-list">
            ${tasks.length
              ? tasks.map((task) => row(task, tasks))
              : html`<div class="task-empty">No tasks yet. Click "Generate", or have the Agent render a page.</div>`}
          </div>
        </div>`
      : null}
  </div>`;
}
