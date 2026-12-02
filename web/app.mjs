// App root: top bar + routing + settings modal + global toasts.

import { html, render, useEffect, useState, useRoute, useApp, setApp, useToasts, api, go, toast } from './lib.mjs';
import ProjectsPage from './pages/projects.mjs';
import EditorPage from './pages/editor.mjs';
import SettingsModal from './components/settings-modal.mjs';
import ProjectSettings from './components/project-settings.mjs';
import CharactersModal from './components/characters-modal.mjs';
import TaskDock from './components/task-dock.mjs';
import { connectTasks } from './tasks.mjs';

function Toasts() {
  const items = useToasts();
  return html`<div class="toasts">
    ${items.map((t) => html`<div class="toast ${t.kind === 'bad' ? 'bad' : ''}" key=${t.id}>${t.message}</div>`)}
  </div>`;
}

// Light / dark: only toggle <html data-theme>; all colors live in CSS variables
const THEME_KEY = 'moss.theme2';

function readTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    /* If private mode blocks storage, use defaults */
  }
  return 'dark';
}

function ThemeToggle() {
  const [theme, setTheme] = useState(readTheme);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* If saving fails, apply for this session only */
    }
  }, [theme]);
  const dark = theme === 'dark';
  return html`<button
    class="icon-btn theme-toggle"
    title=${dark ? 'Switch to light' : 'Switch to dark mode'}
    onClick=${() => setTheme(dark ? 'light' : 'dark')}
  >${dark ? '☀' : '☾'}</button>`;
}

function Topbar({ route, onOpenSettings, onOpenProjectSettings, onOpenCharacters }) {
  const app = useApp();
  const project = app.project;
  const page = app.page;
  const [menuOpen, setMenuOpen] = useState(false);
  return html`<div class="topbar">
    <div class="brand" onClick=${() => go('/projects')}><span class="brand-full">MOSS MANGA STUDIO</span><span class="brand-short">MOSS</span></div>
    <span class="tag">PREVIEW</span>
    ${route.name === 'editor' && project
      ? html`<div class="crumb"><b>${project.name}</b>${page ? ` / Page ${page.index}${page.title ? ` · ${page.title}` : ''}` : ''}</div>`
      : html`<div class="crumb">Projects</div>`}
    <div class="spacer"></div>
    ${route.name === 'editor'
      ? html`<div class="mobile-nav">
          <button class="btn ghost" title="Menu" onClick=${() => setMenuOpen((v) => !v)}>☰</button>
          ${menuOpen
            ? html`<div class="mobile-nav-list">
                <button onClick=${() => { setMenuOpen(false); go('/projects'); }}>Projects</button>
                <button onClick=${() => { setMenuOpen(false); onOpenCharacters(); }}>Characters</button>
                <button onClick=${() => { setMenuOpen(false); onOpenProjectSettings(); }}>Project Settings</button>
              </div>`
            : null}
        </div>`
      : null}
    <div class="nav-links">
      ${route.name === 'editor' ? html`<button class="btn ghost" onClick=${() => go('/projects')}>Projects</button>` : null}
      ${route.name === 'editor' ? html`<button class="btn ghost" onClick=${onOpenCharacters}>Characters</button>` : null}
      ${route.name === 'editor' ? html`<button class="btn ghost" onClick=${onOpenProjectSettings}>Project Settings</button>` : null}
    </div>
    <${ThemeToggle} />
    <button class="btn" onClick=${onOpenSettings}><span class="btn-full">Settings</span><span class="btn-short">⚙</span></button>
  </div>`;
}

function App() {
  const route = useRoute();
  const [config, setConfig] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [projectSettingsOpen, setProjectSettingsOpen] = useState(false);
  const [charactersOpen, setCharactersOpen] = useState(false);

  useEffect(() => {
    Promise.all([api('/api/config'), api('/api/health')])
      .then(([cfg, health]) => {
        setConfig({ ...cfg, archive: health.archive });
        setApp({ settings: cfg });
      })
      .catch((err) => toast(err.message, 'bad'));
  }, []);

  // Task queue: one SSE connection shared site-wide (survives page and project switches)
  useEffect(() => {
    connectTasks();
  }, []);

  useEffect(() => {
    if (route.name !== 'editor') setApp({ project: null, page: null });
  }, [route.name]);

  const applyConfig = (next) => {
    setConfig((prev) => ({ ...prev, ...next }));
    setApp({ settings: next });
  };

  let body;
  if (route.name === 'editor' && route.params.projectId) {
    body = html`<${EditorPage}
      projectId=${route.params.projectId}
      pageId=${route.params.pageId}
      config=${config}
      onOpenSettings=${() => setSettingsOpen(true)}
    />`;
  } else {
    body = html`<${ProjectsPage} />`;
  }

  return html`<div>
    <${Topbar}
      route=${route}
      onOpenSettings=${() => setSettingsOpen(true)}
      onOpenProjectSettings=${() => setProjectSettingsOpen(true)}
      onOpenCharacters=${() => setCharactersOpen(true)}
    />
    ${body}
    <${ProjectSettings}
      slug=${route.params.projectId}
      open=${projectSettingsOpen}
      onClose=${() => setProjectSettingsOpen(false)}
      onSaved=${(p) => setApp({ project: p })}
      onOpenGlobal=${() => { setProjectSettingsOpen(false); setSettingsOpen(true); }}
    />
    <${CharactersModal}
      slug=${route.params.projectId}
      open=${charactersOpen}
      onClose=${() => setCharactersOpen(false)}
      onSaved=${(p) => setApp({ project: p })}
    />
    <${SettingsModal} open=${settingsOpen} config=${config} onClose=${() => setSettingsOpen(false)} onSaved=${applyConfig} />
    <${TaskDock} />
    <${Toasts} />
  </div>`;
}

render(html`<${App} />`, document.getElementById('app'));
