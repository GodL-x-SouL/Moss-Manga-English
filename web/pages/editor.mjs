// Editor page: page list on the left / canvas + workbench in the middle / properties panel on the right.
// A page is a flat list of items; shortcuts: Delete removes, Ctrl+C/V copy/paste, Ctrl+Z undo.

import {
  html,
  api,
  apiPost,
  apiPut,
  apiDelete,
  go,
  useState,
  useEffect,
  useRef,
  useMemo,
  toast,
  cls,
  setApp,
  useApp,

} from '../lib.mjs';
import Canvas from '../components/canvas.mjs';
import PagePanel from '../components/page-panel.mjs';
import Select from '../components/select.mjs';
import ItemForm from '../components/item-form.mjs';
import { TYPES, itemType } from '../../config/manga.mjs';
import { PromptPanel, HistoryPanel, ChangesPanel } from '../components/workbench.mjs';
import EditModal from '../components/edit-modal.mjs';
import { exportLongImage, exportPdf, pagesInRange } from '../components/export.mjs';
import { compilePage } from '../../core/compile.mjs';
import { useLivePage } from '../realtime.mjs';
import { openDock, trackTask, useTaskForPage } from '../tasks.mjs';
import { createItem } from '../../core/manga-doc.mjs';

// Panel fill opacity: stored in the browser, shared across pages and sessions
const FILL_ALPHA_KEY = 'moss.fillAlpha';
const DEFAULT_FILL_ALPHA = 0.5;
// Workbench collapsed state is also stored in the browser
const WB_COLLAPSED_KEY = 'moss.wbCollapsed';

function readWbCollapsed() {
  try {
    return localStorage.getItem(WB_COLLAPSED_KEY) === '1';
  } catch {
    return false;
  }
}

function readFillAlpha() {
  try {
    const raw = localStorage.getItem(FILL_ALPHA_KEY);
    const value = Number(raw);
    if (raw !== null && Number.isFinite(value) && value >= 0 && value <= 1) return value;
  } catch {
    /* If private mode blocks storage, use defaults */
  }
  return DEFAULT_FILL_ALPHA;
}

export default function EditorPage({ projectId, pageId, config, onOpenSettings }) {
  const [project, setProject] = useState(null);
  // Characters are maintained in the Characters modal and saved to app.project; use the latest copy here
  const liveProject = useApp().project;
  const currentProject = liveProject && liveProject.slug === projectId ? liveProject : project;
  const characters = currentProject?.characters || [];
  const [pages, setPages] = useState([]);
  const [pagesLoaded, setPagesLoaded] = useState(false);
  const [page, setPage] = useState(null);
  const [versions, setVersions] = useState([]);
  // The version actually used as the edit reference (always the rendered one, computed server-side)
  const [editBase, setEditBase] = useState(null);
  // Recommended source version (rendered), just a hint
  const [current, setCurrent] = useState('');
  const [selection, setSelection] = useState(null);
  const [tab, setTab] = useState('prompt');
  // On narrow screens the workbench and properties become slide-over panels.
  const [mobilePane, setMobilePane] = useState('none');
  const [fitScale, setFitScale] = useState(0.55);
  const [zoom, setZoom] = useState(1);
  const [showBoxes, setShowBoxes] = useState(true);
  const [dockCollapsed, setDockCollapsedState] = useState(readWbCollapsed);
  // The toolbar "View" is a hover panel: zoom / fill / grid
  const [viewOpen, setViewOpen] = useState(false);
  const viewTimer = useRef(null);
  const [grid, setGrid] = useState(4);
  const [fillAlpha, setFillAlphaState] = useState(readFillAlpha);
  const [changes, setChanges] = useState(null);
  const [showExport, setShowExport] = useState(false);
  // Export range: page numbers, both ends inclusive
  const [exportRange, setExportRange] = useState({ from: 1, to: 1 });
  const [exporting, setExporting] = useState(false);
  // Export format: one long PNG / one PDF per page; only PDF has a password, held in memory only
  const [exportKind, setExportKind] = useState('pdf');
  const [exportPassword, setExportPassword] = useState('');
  // Editing: the button opens a modal for drawing masks/scribbles and writing instructions
  const [editOpen, setEditOpen] = useState(false);

  const stageRef = useRef(null);
  const pageRef = useRef(null);
  const saveTimer = useRef(null);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  // Page file mtime: when JSON is edited directly, rev stays the same, so mtime tells us if it is new
  const pageMtimeRef = useRef(0);
  const createdFirst = useRef(false);
  const history = useRef([]);
  const clipboard = useRef(null);

  useEffect(() => {
    pageRef.current = page;
  }, [page]);

  // Auto-follow after Agent/CLI edits: compare rev first; if there are unsaved local changes, wait until saved before refetching
  const flushLive = useLivePage({
    projectId,
    pageId,
    pageRef,
    dirtyRef,
    savingRef,
    mtimeRef: pageMtimeRef,
    reloadPage: (id) => reloadPage(id),
    reloadVersions: (id) => reloadVersions(id),
    refreshProject: () => loadProject(),
    refreshPages: () => refreshPages(),
  });

  function setFillAlpha(value) {
    setFillAlphaState(value);
    try {
      localStorage.setItem(FILL_ALPHA_KEY, String(value));
    } catch {
      /* If saving fails, apply for this session only */
    }
  }

  function setDockCollapsed(value) {
    setDockCollapsedState(value);
    try {
      localStorage.setItem(WB_COLLAPSED_KEY, value ? '1' : '0');
    } catch {
      /* Same as above */
    }
  }

  // "View" panel: opens on hover, closes after a short delay to avoid flicker when crossing gaps
  function openView() {
    if (viewTimer.current) clearTimeout(viewTimer.current);
    viewTimer.current = null;
    setViewOpen(true);
  }

  function scheduleCloseView() {
    // Touch screens have no hover: leave the panel open until the user taps elsewhere.
    if (window.matchMedia?.('(hover: none)').matches) return;
    if (viewTimer.current) clearTimeout(viewTimer.current);
    viewTimer.current = setTimeout(() => setViewOpen(false), 180);
  }

  useEffect(() => () => viewTimer.current && clearTimeout(viewTimer.current), []);

  useEffect(() => {
    if (!viewOpen || !window.matchMedia?.('(hover: none)').matches) return;
    const outside = (e) => {
      if (!document.querySelector('.view-menu')?.contains(e.target)) setViewOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [viewOpen]);

  /** Also follow project changes (Agent edits characters or project settings) */
  function loadProject() {
    return api(`/api/projects/${projectId}`)
      .then((proj) => {
        setProject(proj);
        setApp({ project: proj });
        return proj;
      })
      .catch(() => null);
  }

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const proj = await api(`/api/projects/${projectId}`);
        if (!alive) return;
        setProject(proj);
        setApp({ project: proj });
        const data = await api(`/api/projects/${projectId}/pages`);
        if (!alive) return;
        setPages(data.pages || []);
        setPagesLoaded(true);
      } catch (err) {
        toast(err.message, 'bad');
      }
    })();
    return () => {
      alive = false;
    };
  }, [projectId]);

  useEffect(() => {
    if (!pageId) return;
    let alive = true;
    api(`/api/projects/${projectId}/pages/${pageId}`)
      .then((data) => {
        if (!alive) return;
        setPage(data.page);
        pageRef.current = data.page;
        setVersions(data.versions || []);
        setCurrent(data.current || '');
        setEditBase(data.editBase || null);
        pageMtimeRef.current = Number(data.mtime || 0);
        setApp({ page: data.page });
        setSelection(null);
        history.current = [];
        dirtyRef.current = false;
        savingRef.current = false;
      })
      .catch((err) => toast(err.message, 'bad'));
    return () => {
      alive = false;
    };
  }, [projectId, pageId]);

  useEffect(() => {
    if (!pagesLoaded || pageId || !project || createdFirst.current) return;
    if (!pages.length) {
      createdFirst.current = true;
      apiPost(`/api/projects/${projectId}/pages`, {})
        .then((doc) => go(`/p/${projectId}/p/${doc.id}`))
        .catch((err) => toast(err.message, 'bad'));
    } else {
      go(`/p/${projectId}/p/${pages[0].id}`);
    }
  }, [project, pages, pagesLoaded, pageId, projectId]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || !page) return;
    const fit = () => {
      const pad = window.innerWidth <= 700 ? 20 : 48;
      const w = el.clientWidth - pad;
      const h = el.clientHeight - pad;
      setFitScale(Math.max(0.16, Math.min(w / page.size[0], h / page.size[1])));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [page?.size?.[0], page?.size?.[1], page]);

  // ---- Keyboard shortcuts
  useEffect(() => {
    const onKey = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || e.target?.isContentEditable;
      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        undo();
        return;
      }
      if (typing) return;
      if (mod && e.key.toLowerCase() === 'c') {
        copySelected();
        return;
      }
      if (mod && e.key.toLowerCase() === 'v') {
        paste();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const ids = idsOfSelection();
        if (ids.length) {
          e.preventDefault();
          removeItems(ids);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selection]);

  function refreshPages() {
    api(`/api/projects/${projectId}/pages`)
      .then((data) => {
        setPages(data.pages || []);
        setPagesLoaded(true);
      })
      .catch(() => {});
  }

  /** Refresh version-related state only (do not touch page content, to avoid overwriting unsaved edits) */
  function reloadVersions(id) {
    return api(`/api/projects/${projectId}/pages/${id}`)
      .then((data) => {
        setVersions(data.versions || []);
        setCurrent(data.current || '');
        setEditBase(data.editBase || null);
      })
      .catch(() => {});
  }

  /** Confirm the base version before opening the edit modal: after switching history versions, the image must follow */
  async function openEdit() {
    if (!page || generating) return;
    await reloadVersions(page.id);
    setEditOpen(true);
  }

  function reloadPage(id) {
    api(`/api/projects/${projectId}/pages/${id}`)
      .then((data) => {
        setPage(data.page);
        pageRef.current = data.page;
        setVersions(data.versions || []);
        setCurrent(data.current || '');
        setEditBase(data.editBase || null);
        pageMtimeRef.current = Number(data.mtime || 0);
      })
      .catch(() => {});
  }

  /** selection has a uniform shape: { kind, id, ids }; id is the primary selection, ids are all selected */
  function select(next) {
    if (!next) return setSelection(null);
    const ids = Array.isArray(next.ids) && next.ids.length ? next.ids : [next.id];
    setSelection({ kind: next.kind, id: next.id || ids[ids.length - 1], ids });
  }

  // ---- Edits and history
  function snapshot() {
    const cur = pageRef.current;
    if (!cur) return;
    dirtyRef.current = true;
    const json = JSON.stringify(cur);
    if (history.current[history.current.length - 1] === json) return;
    history.current.push(json);
    if (history.current.length > 80) history.current.shift();
  }

  function mutate(updater) {
    const cur = pageRef.current;
    if (!cur) return;
    snapshot();
    const next = typeof updater === 'function' ? updater(cur) : { ...cur, ...updater };
    pageRef.current = next;
    setPage(next);
    scheduleSave();
  }

  /** During drag, update the view only, no history entry; list is [{ id, bbox }] */
  function updateBbox(list) {
    const cur = pageRef.current;
    if (!cur || !list?.length) return;
    const map = new Map(list.map((one) => [one.id, one.bbox]));
    const next = { ...cur, items: cur.items.map((it) => (map.has(it.id) ? { ...it, bbox: map.get(it.id) } : it)) };
    pageRef.current = next;
    setPage(next);
  }

  function undo() {
    const snap = history.current.pop();
    if (!snap) {
      toast('Nothing to undo');
      return;
    }
    const prev = JSON.parse(snap);
    pageRef.current = prev;
    setPage(prev);
    setSelection(null);
    saveNow();
  }

  function copySelected() {
    const cur = pageRef.current;
    const items = idsOfSelection()
      .map((id) => cur?.items.find((it) => it.id === id))
      .filter(Boolean)
      .map((it) => JSON.parse(JSON.stringify(it)));
    if (!items.length) return;
    clipboard.current = items;
    toast(items.length > 1 ? `Copied ${items.length} items` : `Copied${itemType(items[0].type)?.label || 'item'}`);
  }

  function paste() {
    const src = clipboard.current;
    if (!src?.length) return;
    const created = src.map((one) => {
      const { id, ...rest } = one;
      return createItem(one.type, {
        ...rest,
        bbox: [one.bbox[0] + 24, one.bbox[1] + 24, one.bbox[2] + 24, one.bbox[3] + 24],
      });
    });
    mutate((cur) => ({ ...cur, items: [...cur.items, ...created] }));
    select({ kind: created[0].type, id: created[created.length - 1].id, ids: created.map((it) => it.id) });
    setTimeout(saveNow, 60);
  }

  /** List of currently selected ids (single selection returns a one-element array) */
  function idsOfSelection() {
    if (!selection) return [];
    if (Array.isArray(selection.ids) && selection.ids.length) return selection.ids;
    return selection.id ? [selection.id] : [];
  }

  function scheduleSave() {
    dirtyRef.current = true;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(saveNow, 600);
  }

  async function saveNow() {
    const cur = pageRef.current;
    if (!cur) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    savingRef.current = true;
    try {
      const saved = await apiPut(`/api/projects/${projectId}/pages/${cur.id}`, { ...cur, replaceItems: true });
      pageRef.current = saved;
      pageMtimeRef.current = Number(saved.mtime || pageMtimeRef.current || 0);
      dirtyRef.current = false;
      setPage((prev) => (prev && prev.id === saved.id ? { ...prev, rev: saved.rev } : prev));
      refreshPages();
    } catch (err) {
      toast(err.message, 'bad');
    } finally {
      savingRef.current = false;
      // External updates accumulated during save can now be applied
      flushLive();
    }
  }

  const compiled = useMemo(() => {
    if (!page) return null;
    try {
      return compilePage(page, currentProject);
    } catch (err) {
      return { json: '', warnings: [{ level: 'error', code: 'compile', message: err.message }], stats: {} };
    }
  }, [page, currentProject]);

  async function generate() {
    if (!page || generating) return;
    if (!config?.workflow?.name) {
      toast('No workflow yet: paste the ComfyUI "Export (API)" JSON in Settings, or have the Agent import one with workflow save', 'bad');
      onOpenSettings?.();
      return;
    }
    try {
      const res = await apiPost(`/api/projects/${projectId}/pages/${page.id}/render`, {});
      trackTask(res.task);
      openDock();
      toast(`Generate task submitted - Page ${page.index}`);
    } catch (err) {
      toast(err.message, 'bad');
    }
  }

  /** Editing: mark the region and write instructions, hand off to the edit model, save result as a new version */
  async function startEdit({ prompt: request, overlay, marks }) {
    if (!page || !request || generating) return;
    try {
      const res = await apiPost(`/api/projects/${projectId}/pages/${page.id}/edit`, {
        prompt: request,
        ...(overlay ? { overlay, marks } : {}),
      });
      trackTask(res.task);
      openDock();
      setEditOpen(false);
      toast(`Edit task submitted - Page ${page.index}`);
    } catch (err) {
      toast(err.message, 'bad');
    }
  }

  async function addPage() {
    try {
      const doc = await apiPost(`/api/projects/${projectId}/pages`, {});
      refreshPages();
      go(`/p/${projectId}/p/${doc.id}`);
    } catch (err) {
      toast(err.message, 'bad');
    }
  }

  async function removePage() {
    if (!page) return;
    if (!confirm(`Delete page ${page.index}? All history images for this page will be deleted too.`)) return;
    try {
      await apiDelete(`/api/projects/${projectId}/pages/${page.id}`);
      const rest = pages.filter((p) => p.id !== page.id);
      setPages(rest);
      go(rest.length ? `/p/${projectId}/p/${rest[0].id}` : `/p/${projectId}`);
    } catch (err) {
      toast(err.message, 'bad');
    }
  }

  async function loadChanges() {
    try {
      setChanges(await api('/api/changes'));
    } catch (err) {
      toast(err.message, 'bad');
    }
  }

  async function confirmChanges() {
    try {
      await apiPost('/api/ack', {});
      toast('Confirmed');
      loadChanges();
    } catch (err) {
      toast(err.message, 'bad');
    }
  }

  async function pickVersion(id) {
    setCurrent(id);
    try {
      await apiPost(`/api/projects/${projectId}/versions/current`, { id, pageId: page.id });
      // Switching versions must also refresh editBase, otherwise the edit modal still uses the old image
      await reloadVersions(page.id);
      refreshPages();
    } catch (err) {
      toast(err.message, 'bad');
    }
  }

  async function collectExportItems(from, to) {
    const items = [];
    for (const p of pagesInRange(pages, from, to)) {
      const data = await api(`/api/projects/${projectId}/pages/${p.id}`);
      const list = (data.versions || []).filter((v) => v.page === p.id);
      const picked = list.find((v) => v.id === data.current) || list.slice(-1)[0];
      if (picked) items.push({ image: picked.image, index: p.index, title: p.title });
    }
    return items;
  }

  /** Open the export modal: range defaults to the whole book */
  function openExport() {
    const indexes = pages.map((p) => Number(p.index)).filter(Number.isFinite);
    setExportRange({
      from: indexes.length ? Math.min(...indexes) : 1,
      to: indexes.length ? Math.max(...indexes) : 1,
    });
    setShowExport(true);
  }

  /** Export filename: project name + page range, so different ranges do not overwrite each other */
  function exportName(from, to) {
    const base = project?.name || 'chapter';
    if (from === to) return `${base} p${String(from).padStart(2, '0')}`;
    return `${base} p${String(from).padStart(2, '0')}-p${String(to).padStart(2, '0')}`;
  }

  /** Export: follow the format and page range chosen in the modal; only PDF carries a password */
  async function doExport() {
    const from = Math.min(exportRange.from, exportRange.to);
    const to = Math.max(exportRange.from, exportRange.to);
    setExporting(true);
    try {
      const items = await collectExportItems(from, to);
      if (exportKind === 'long') await exportLongImage(items, exportName(from, to));
      else await exportPdf(items, exportName(from, to), { password: exportPassword });
      setShowExport(false);
    } catch (err) {
      toast(err.message, 'bad');
    } finally {
      setExporting(false);
    }
  }

  if (!page) return html`<div class="page-scroll"><div class="container">Loading...</div></div>`;

  const warnings = compiled?.warnings || [];
  const errors = warnings.filter((w) => w.level === 'error');
  const warns = warnings.filter((w) => w.level === 'warn');
  const selectedIds = idsOfSelection();
  const multi = selectedIds.length > 1;
  const selected = selection ? page.items.find((it) => it.id === selection.id) : null;
  const version = versions.find((v) => v.id === current) || versions.slice(-1)[0];
  const image = version?.image || '';
  // This page's generation state comes from the task store (a mirror of the server)
  const pageTask = useTaskForPage(page?.id);
  const generating = Boolean(pageTask && (pageTask.status === 'queued' || pageTask.status === 'running'));
  const editing = Boolean(generating && pageTask.kind === 'edit');
  const queuedHere = Boolean(generating && pageTask.status === 'queued');
  const canEdit = Boolean(config?.edit?.name);
  const scale = fitScale * zoom;

  function addItem(type) {
    if (type === 'character' && !characters.length) {
      toast('No characters in this project: add some via "Characters" in the top bar', 'bad');
      return;
    }
    const def = itemType(type);
    const patch = {};
    for (const f of def?.fields || []) {
      if (f.default !== undefined) patch[f.key] = f.default;
      else if (f.type === 'tags' || f.type === 'palette') patch[f.key] = [];
    }
    const bbox = type === 'bubble' ? [400, 140, 680, 320] : type === 'title' ? [40, 40, 560, 120] : type === 'native' ? [40, 40, 400, 160] : type === 'character' ? [40, 900, 300, 1240] : [40, 420, 728, 780];
    const item = createItem(type, { bbox, ...(type === 'bubble' ? { text: 'New line' } : {}), ...(type === 'title' ? { text: 'Title' } : {}), ...patch });
    mutate((cur) => ({ ...cur, items: [...cur.items, item] }));
    select({ kind: item.type, id: item.id });
    if (type === 'character') toast('Select who this is in the right panel');
    setTimeout(saveNow, 60);
  }

  function removeItems(ids) {
    const drop = new Set(ids);
    if (!drop.size) return;
    mutate((cur) => ({ ...cur, items: cur.items.filter((it) => !drop.has(it.id)) }));
    setSelection(null);
    setTimeout(saveNow, 60);
  }

  function removeItem(id) {
    removeItems([id]);
  }

  function patchItem(id, patch) {
    mutate((cur) => ({ ...cur, items: cur.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) }));
  }

  // ------------------------------------------------ Left workbench (Prompt / History / Changes)
  // When collapsed, only a vertical strip of tabs remains; clicking one expands and switches to it.
  const TABS = [
    ['prompt', 'Prompt'],
    ['history', 'History'],
    ['changes', 'Changes'],
  ];

  function tabBadge(key) {
    if (key === 'prompt') {
      if (errors.length) return html`<span class="badge">${errors.length}</span>`;
      if (warns.length) return html`<span class="badge warn">${warns.length}</span>`;
      return null;
    }
    if (key === 'history') return html`<span class="badge warn">${versions.length}</span>`;
    return null;
  }

  function openTab(key) {
    setTab(key);
    if (key === 'changes') loadChanges();
    setDockCollapsed(false);
  }

  function showValidation() {
    openTab('prompt');
    setMobilePane('wb');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      document.getElementById('validation-panel')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }));
  }

  const workbenchBody =
    tab === 'prompt'
      ? html`<${PromptPanel} compiled=${compiled} warnings=${warnings} />`
      : tab === 'history'
        ? html`<${HistoryPanel} versions=${versions} current=${current} onPick=${pickVersion} />`
        : html`<${ChangesPanel} changes=${changes} onReload=${loadChanges} onAck=${confirmChanges} />`;

  // One-line summary for the export modal: page count and whether pages without images will be skipped
  const exportSorted = [...pages].sort((a, b) => a.index - b.index);
  const exportPicked = pagesInRange(exportSorted, exportRange.from, exportRange.to);
  const exportWithImage = exportPicked.filter((p) => p.cover).length;
  const exportMissing = exportPicked.length - exportWithImage;
  const exportSummary = exportWithImage
    ? `Exporting ${exportWithImage} pages${exportMissing ? ` (${exportMissing} page(s) without images will be skipped)` : ''}`
    : exportPicked.length
      ? 'No images in this page range'
      : 'No pages in this range';

  return html`<div class=${cls('editor', mobilePane !== 'none' && `mobile-${mobilePane}`)}>
    ${mobilePane !== 'none' ? html`<div class="mobile-backdrop" onClick=${() => setMobilePane('none')} />` : null}
    <aside class="rail">
      <div class="rail-head">PAGES<div class="spacer"></div>${pages.length}</div>
      <div class="rail-list">
        ${pages.map(
          (p) => html`<div class=${cls('pg', p.id === page.id && 'on')} key=${p.id} onClick=${() => go(`/p/${projectId}/p/${p.id}`)}>
            <span class="n">${String(p.index).padStart(2, '0')}</span>
            <div class="thumb">
              ${p.cover ? html`<img src=${p.cover} alt="" loading="lazy" />` : html`<span class="ghost">${p.items} items</span>`}
            </div>
          </div>`
        )}
      </div>
      <div class="rail-foot">
        <button class="btn sm grow" onClick=${addPage}> + New Page</button>
        <button class="btn sm ghost" onClick=${removePage}>Delete</button>
      </div>
    </aside>

    ${dockCollapsed
      ? html`<aside class="wb collapsed">
          <button class="wb-expand" title="Expand workbench" onClick=${() => setDockCollapsed(false)}>›</button>
          ${TABS.map(
            ([key, label]) => html`<div
              class=${cls('wb-vtab', tab === key && 'on')}
              key=${key}
              title=${`Expand and switch to ${label}`}
              onClick=${() => openTab(key)}
            >
              <span class="vt">${label}</span>
              ${tabBadge(key)}
            </div>`
          )}
        </aside>`
      : html`<aside class="wb">
          <div class="wb-head">
            ${TABS.map(
              ([key, label]) => html`<div class=${cls('tab', tab === key && 'on')} key=${key} onClick=${() => openTab(key)}>
                ${label}${tabBadge(key)}
              </div>`
            )}
            <div class="spacer"></div>
            <button class="wb-fold" title="Collapse workbench" onClick=${() => setDockCollapsed(true)}>‹</button>
          </div>
          <div class="wb-body">${workbenchBody}</div>
          <div class="wb-foot" title=${version ? `${version.id} · seed ${version.seed}` : 'Not rendered yet'}>
            ${version ? `${version.id} · seed ${version.seed}` : 'Not rendered yet'}
          </div>
        </aside>`}

    <section class="work">
      <div class="work-head">
        <input
          class="input"
          style="width:160px;border-color:var(--line);padding:2px 6px;font-size:12px"
          value=${page.title || ''}
          placeholder=${`Page ${page.index}`}
          onInput=${(e) => mutate({ title: e.currentTarget.value })}
        />
        <span class="meta">${page.size[0]}×${page.size[1]} · ${page.items.length} items - rev ${page.rev}</span>
        <button class="btn sm mobile-only" onClick=${() => setMobilePane(mobilePane === 'wb' ? 'none' : 'wb')}>Prompt</button>
        <button class="btn sm mobile-only" onClick=${() => setMobilePane(mobilePane === 'props' ? 'none' : 'props')}>Properties</button>
        ${errors.length || warns.length
          ? html`<button class="status-tag ${errors.length ? 'bad' : 'warn'}" onClick=${showValidation} title="Open validation details">
              ${errors.length ? `${errors.length} errors` : `${warns.length} warnings`}
            </button>`
          : null}
        <div class="spacer"></div>
        <div class="head-group actions">
          <button class="btn ghost" onClick=${undo} title="Ctrl+Z">Undo</button>
          <button class="btn ghost" onClick=${openExport}>Export</button>
          ${canEdit
            ? html`<button
                class="btn accent"
                disabled=${generating || !editBase}
                title=${editBase ? `Edit v${String(editBase.id).replace(/^v/, '')} (opens the scribble modal)` : 'This page has no rendered image yet'}
                onClick=${openEdit}
              >
                ${editing ? 'Editing...' : 'Edit'}
              </button>`
            : null}
          <button class="btn inv" disabled=${errors.length > 0 || generating} onClick=${generate}>
            ${generating && !editing ? (queuedHere ? 'Queued' : 'Generating...') : 'Generate'}
          </button>
        </div>
      </div>

      <div class="stage-wrap">
        <div
          class="stage"
          ref=${stageRef}
          onWheel=${(e) => {
            if (!e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            setZoom((z) => Math.min(3, Math.max(0.5, Number((z - Math.sign(e.deltaY) * 0.1).toFixed(2)))));
          }}
          onPointerDown=${(e) => {
            if (e.target !== e.currentTarget) return;
            const el = e.currentTarget;
            const start = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
            const move = (ev) => {
              el.scrollLeft = start.left - (ev.clientX - start.x);
              el.scrollTop = start.top - (ev.clientY - start.y);
            };
            const up = () => {
              window.removeEventListener('pointermove', move);
              window.removeEventListener('pointerup', up);
            };
            window.addEventListener('pointermove', move);
            window.addEventListener('pointerup', up);
          }}
        >
          <${Canvas}
            page=${page}
            image=${image}
            fillAlpha=${fillAlpha}
            showBoxes=${showBoxes}
            grid=${grid}
            scale=${scale}
            selection=${selection}
            characters=${characters}
            onSelect=${select}
            onBegin=${snapshot}
            onChange=${updateBbox}
            onCommit=${saveNow}
          />
        </div>

        <div class="canvas-tools">
          <button
            class=${cls('canvas-toggle', !showBoxes && 'off')}
            title="Show or hide panel boxes, numbers, and labels on the canvas"
            onClick=${() => setShowBoxes((v) => !v)}
          >${showBoxes ? 'Hide layout info' : 'Show layout info'}</button>
          <span class="tools-sep"></span>
          <div class="view-menu" onPointerEnter=${openView} onPointerLeave=${scheduleCloseView}>
            <span
              class="view-trigger"
              role="button"
              tabindex="0"
              onClick=${() => (viewOpen ? setViewOpen(false) : openView())}
              onKeyDown=${(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), viewOpen ? setViewOpen(false) : openView())}
            >View<span class="caret">▾</span></span>
            ${viewOpen
              ? html`<div class="head-pop">
                  <label class="pop-row">
                    <span>Zoom</span>
                    <input type="range" min="0.5" max="3" step="0.05" value=${zoom} onInput=${(e) => setZoom(Number(e.currentTarget.value))} />
                    <span class="mono small">${Math.round(zoom * 100)}%</span>
                    <button class="btn sm ghost" onClick=${() => setZoom(1)} title="Fit to canvas">Fit</button>
                  </label>
                  <label class="pop-row">
                    <span>Fill</span>
                    <input type="range" min="0" max="1" step="0.05" value=${fillAlpha} onInput=${(e) => setFillAlpha(Number(e.currentTarget.value))} />
                    <span class="mono small">${Math.round(fillAlpha * 100)}%</span>
                  </label>
                  <label class="pop-row">
                    <span>Grid</span>
                    <${Select}
                      class="select-sm"
                      value=${String(grid)}
                      options=${[1, 2, 4, 8, 16].map((n) => ({ value: String(n), label: `${n}px` }))}
                      onChange=${(v) => setGrid(Number(v))}
                    />
                  </label>
                </div>`
              : null}
          </div>
        </div>

        <div class="canvas-ctrl bottom">
          ${TYPES.map(
            (t) => html`<button class="btn" onClick=${() => addItem(t.key)}>
              <svg class="plus" width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" aria-hidden="true"><path d="M5 1v8M1 5h8" /></svg>
              ${t.label}
            </button>`
          )}
        </div>

        <div class="canvas-hint">
          <span><span class="k">Ctrl</span>wheel to zoom</span>
          <span><span class="k">Shift</span>click: multi-select</span>
          <span><span class="k">Alt</span>click: click through</span>
          <span><span class="k">Ctrl</span><span class="k">Z</span>Undo</span>
          <span><span class="k">Del</span>Delete</span>
        </div>
      </div>
    </section>

    <aside class="inspect">
      <div class="inspect-head">${multi ? `${selectedIds.length} items selected` : selected ? `${itemType(selected.type)?.label || selected.type} properties` : 'Page properties'}</div>
      <div class="inspect-body">${multi
        ? html`<div class="col">
            <div class="hint">Multi-select: drag the whole group on the canvas; the right panel does not offer per-item editing. Shift + click adds/removes items.</div>
            <div class="col" style="gap:3px">
              ${selectedIds.map((id) => {
                const it = page.items.find((one) => one.id === id);
                if (!it) return null;
                return html`<div class="rowitem" onClick=${() => select({ kind: it.type, id })}>
                  <span class="mono small">${itemType(it.type)?.label || it.type}</span>
                  <span class="grow ellipsis">${(it.note || it.text || it.desc || it.caption || '(empty)').slice(0, 40)}</span>
                </div>`;
              })}
            </div>
            <div class="row">
              <button class="btn sm ghost grow" onClick=${() => setSelection(null)}>Deselect</button>
              <button class="btn sm ghost" onClick=${() => removeItems(selectedIds)}>Delete</button>
            </div>
          </div>`
        : selected
          ? html`<${ItemForm}
              item=${selected}
              characters=${characters}
              patchItem=${patchItem}
              removeItem=${removeItem}
              onBack=${() => setSelection(null)}
              onCopy=${copySelected}
            />`
          : html`<${PagePanel} page=${page} mutate=${mutate} setSelection=${select} characters=${characters} />`}</div>
    </aside>

    ${showExport
      ? html`<div class="modal-mask" onClick=${(e) => e.target === e.currentTarget && !exporting && setShowExport(false)}>
          <div class="modal export-modal">
            <header>Export</header>
            <div class="body">
              <div class="export-range">
                <div class="field">
                  <label>Start page</label>
                  <${Select}
                    value=${String(exportRange.from)}
                    options=${exportSorted.map((p) => ({ value: String(p.index), label: `Page ${p.index}${p.title ? ` · ${p.title}` : ''}` }))}
                    onChange=${(v) => {
                      const from = Number(v);
                      setExportRange({ from, to: Math.max(from, exportRange.to) });
                    }}
                  />
                </div>
                <div class="field">
                  <label>End page</label>
                  <${Select}
                    value=${String(exportRange.to)}
                    options=${exportSorted.map((p) => ({ value: String(p.index), label: `Page ${p.index}${p.title ? ` · ${p.title}` : ''}` }))}
                    onChange=${(v) => {
                      const to = Number(v);
                      setExportRange({ from: Math.min(exportRange.from, to), to });
                    }}
                  />
                </div>
              </div>

              <div class="field">
                <label>Format</label>
                <div class="seg">
                  <button class=${cls('seg-item', exportKind === 'pdf' && 'on')} onClick=${() => setExportKind('pdf')}>PDF (one per page)</button>
                  <button class=${cls('seg-item', exportKind === 'long' && 'on')} onClick=${() => setExportKind('long')}>Single long PNG</button>
                </div>
              </div>

              ${exportKind === 'pdf'
                ? html`<div class="field">
                    <label>Open password (optional)</label>
                    <input
                      class="input"
                      type="password"
                      autocomplete="new-password"
                      value=${exportPassword}
                      placeholder="Leave blank = no encryption"
                      onInput=${(e) => setExportPassword(e.currentTarget.value)}
                    />
                  </div>`
                : null}

              <div class="hint">${exportSummary}</div>
            </div>
            <footer>
              <button class="btn ghost" disabled=${exporting} onClick=${() => setShowExport(false)}>Cancel</button>
              <button class="btn inv" disabled=${exporting || !exportWithImage} onClick=${() => doExport()}>
                ${exporting ? 'Exporting...' : 'Export'}
              </button>
            </footer>
          </div>
        </div>`
      : null}

    <${EditModal}
      open=${editOpen}
      base=${editBase}
      onClose=${() => setEditOpen(false)}
      onStart=${startEdit}
    />
  </div>`;

  // ---------------------------------------------------------------- Page properties

  // ---------------------------------------------------------------- Workbench

}