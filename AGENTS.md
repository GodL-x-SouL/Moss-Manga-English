# AGENTS

The **entry point** for AI agents working in this workspace.
This contains only navigation: how this project works, what each document covers, and the steps to draw a page.
**How to write prompts and fill in fields is not here** — follow the pointers below to the corresponding docs.

---

## 1. What this project does

A manga page is just a JSON file. You write the storyboard as `pages/p01.json`, `compile` turns it into MOSS Layout
JSON, `render` sends it to ComfyUI to generate the image; afterward you can drag things around in the web UI, switch versions in the history, and make small fixes with the edit model.

```
Write JSON ──→ compile (assemble prompt, inject Characters, validate)
               │
               ├─→ render (ComfyUI generates image) ──→ PNG ──→ a new version in history
               └─→ edit (small fixes with edit model) ─┘
```

## 2. What each document covers

| Document | What it covers | When to read |
| --- | --- | --- |
| `references/FORMAT.md` | **Format**: archive directory, allowed values for every field in `project.json` / `page.json`, coordinates, dimensions, validation rules | Before writing or editing page JSON |
| `references/TECHNIQUES.md` | **Generation know-how**: how to build `scene`, how to write `desc`, layout, wording order, text, how to fix a bad result | When planning the storyboard or writing prompts (the main doc) |
| `references/HAIR.md` | **Hairstyle tag glossary**: 131 hairstyle tags grouped by use + A–Z + alias cross-reference | When setting a character's `look`, or keeping "the same person" consistent across pages |
| `references/R18-MANGA.md` | Adult-oriented chapter: full-bleed, inset panels, dual viewpoints in one panel, positions, and a **tag glossary** | Read this first when drawing R18 pages |
| `references/CLI.md` | Command parameters, return structure, exit codes | When unsure how to use a command |
| `references/WORKFLOW.md` | Connecting / replacing ComfyUI workflows, placeholders, error reference | When switching workflows or when rendering errors occur |
| `INSTALL.md` | Installation from scratch; can be handed to an AI to execute entirely | First-time setup |
| `references/MOSSS_LAYOUT.md` | Official MOSS Layout spec | **Not for daily reading**; `compile` already generates according to it |

In short: **for "is the format correct" check FORMAT; for "does it look good" check TECHNIQUES.**

## 3. Directory responsibilities

| Path | What it is | Can you edit it |
| --- | --- | --- |
| `config/` | Config: types, word lists, sentence patterns, workflows, generation parameters | ✅ Edit freely |
| `data/` | Works: projects, pages, images | Go through CLI, don't hand-edit |
| `references/` | Docs (see previous section), read as needed | 📖 Read-only |
| `core/` | Engine: coordinate conversion, compilation, validation | ⚠️ Only touch to fix bugs |
| `web/`, `scripts/` | Web editor, command line | ⚠️ Only touch to fix bugs |

**All prompt dialects live in a single file, `config/manga.mjs`** (shapes, camera/shots, art style, speech-bubble wording, sentence templates, `buildSummary`). To adjust built-in phrasing, edit it; see the last section of `FORMAT.md` for the format.

When drawing manga, **do not open**: `core/` `scripts/` `web/` `tools/` `server.mjs` `references/MOSSS_LAYOUT.md`.

## 4. Workflow for drawing a page

### Step 0: Before starting — **get the web UI running first**, then ask two things

Before starting, confirm two things work: `node manga.mjs doctor` (whether ComfyUI is reachable; if not configured, go to `INSTALL.md`) and the web UI.

`doctor` also casually checks for a new version (read-only, doesn't change any files). If the output shows `⚠ A new version is available`, ask the user first and follow the last section "8. Updating" — don't silently `git pull` on your own.

**Don't start brainstorming until the web UI is up.** The start command is idempotent; if it's already running it will just tell you the address:

```bash
node manga.mjs serve --port 5123
```

- If it returns `Preview started: …` or `Preview server is already running: …` → note down `http://127.0.0.1:5123`
- If startup fails (port in use, error) → try `--port 5124`; if that still fails, fix this first and don't proceed

**Once you have the address, ask both things at once:**

> 1. (Only for a new project) What art style do you want for this project: black-and-white screentone / color / line art? Canvas 1088×1920 (Full HD portrait, a multiple of 16) or something else?
> 2. How should we start: **I'll start brainstorming directly**, or **you take a look in the web UI and arrange things yourself**?

- If they choose "I'll take a look first" → run `node manga.mjs open` to open the browser, then **stop here and wait for their reply**; don't start planning the storyboard yourself, and don't secretly create a project
- If they choose "start brainstorming directly" → go to Step 1

**Stop if you don't get an answer — don't create a project, don't write a page, don't start planning the storyboard.**

For how to choose canvas size, see `TECHNIQUES.md` "Dimensions".

### Step 1: Brainstorming

Decide the characters, the scene, and what this page should advance. First write a one-sentence list of "how many panels, what's in each, who says what" and **get the user's confirmation**; don't start drawing right away. For how to arrange the storyboard, see `TECHNIQUES.md` "Layout" and "Pacing".

### Steps 2–3: Create the project and page

```bash
node manga.mjs project new --name "Project Name" --canvas 1088x1920   # The first time drawing this project
node manga.mjs page new --title "Page 1"
```

Art style is a project-level default set when the project is created, but each page can still override it individually. `page new` gives you **one frame filling the whole page** by default; to rearrange, clear it first rather than stacking on top of it.

### Step 4: Write the page JSON

Edit `data/projects/<slug>/pages/pNN.json` directly.

- **Fields, allowed values, coordinates** → `FORMAT.md`
- **How to write `scene` / `desc` / speech bubbles, how to arrange the layout** → `TECHNIQUES.md`
- **Adult-oriented pages** → also read `R18-MANGA.md`
- Write a **Chinese `note`** for every panel (one sentence explaining what that panel does). It doesn't go into the prompt; it's for humans only. See `TECHNIQUES.md` "Chinese notes" for how and why.

### Step 5: Validation

```bash
node manga.mjs compile --page 1
```

If there's an `error`, you can't render (empty descriptions, out-of-bounds, unrecognized types will all be reported). See `FORMAT.md` "Validation invariants" for the rules.

### Step 6: Render

```bash
node manga.mjs render --page 1
```

### Step 7: Let the user view it in the web UI

**Say "it's ready to view in the web UI" first**, and send them the address: `http://127.0.0.1:5123`. Don't just drop an image path.

- The web UI keeps up automatically: after you edit the page and render, the page content, history, and left-side thumbnails all **refresh automatically**; there's no "Refresh" button. If the user has unsaved changes, it waits until that save is written to disk before refreshing
- "Generate" in the web UI runs in a **queue** (concurrency 1, in submission order): after clicking, the prompt is submitted, and the floating "Tasks" panel in the top-right shows queued / in progress / results / failure reasons; switching pages and clicking more won't lose anything
- **Images you render via the CLI also appear in this panel** (marked "External"): the CLI announces before starting, so the web UI shows "Generating…" **during rendering**, no need to wait for completion. A failed announcement (web UI not open) doesn't affect rendering
- To open it for them directly: `node manga.mjs open`
- Mention the image file path as a fallback: `data/projects/<slug>/images/<sha>.png`
- They can drag the layout, change dialogue, and switch history versions in the web UI themselves, then save back to the page JSON for you to read

Rendering a page takes 30–40 seconds normally; consecutive renders of the same page each save a version in history, without overwriting.

## 5. After rendering

### When the user gives feedback

1. **Read the page file first** (`data/projects/<slug>/pages/pNN.json`); don't look at the diff and don't use `changes` / `ack` — those two are for the web UI's "Changes" tab.
2. To make it clear to the user what changed, edit the Chinese `note` first, then the English `desc`.
3. After editing, re-run `render --page 1`. No need to worry about the user's open web UI; the server watches the archive directory and refreshes automatically.

### Edit or redraw

```bash
node manga.mjs edit --page 1 --prompt "Delete the tail of the top-left speech bubble"
```

**The edit model only does small fixes that "don't change the overall layout"** (speech-bubble tails, an extra finger, blurry dialogue, removing an object from the image, converting the whole page from color to black-and-white). Changing the camera/shot, swapping the character, or changing the storyboard always requires a fresh `render`.
**Edit from the currently adopted version**: both rendered and edited versions can be edited, but prefer starting from the rendered version — repeatedly editing an edited version will gradually drift the layout and image quality. If you need several changes at once, put all requirements into the same sentence.
See `TECHNIQUES.md` "Edit or redraw" for the full decision table.
If "Edit:" is empty in `doctor` = no edit workflow configured; just say the capability isn't available, don't pretend you can edit.

## 6. Common commands

```bash
node manga.mjs doctor                                # Check config, ComfyUI, and whether a new version exists
node manga.mjs project list
node manga.mjs page list
node manga.mjs page show --page 1 --summary          # Compact outline, use this for AI
node manga.mjs compile --page 1                      # Compile only, no rendering
node manga.mjs render --page 1 [--seed 42]
node manga.mjs edit --page 1 --prompt "…"            # Edit
node manga.mjs page set --page 1 --file patch.json   # Change only one entry
node manga.mjs serve [--port 5123]                   # Idempotent: if already running, just report the address
node manga.mjs open  [--port 5123]                   # Open preview in browser
node manga.mjs stop
```

Parameter details, `--json`, exit codes: `CLI.md`.

## 7. Where to look when something goes wrong

| Symptom | Where to look |
| --- | --- |
| `compile` reports `error` | The error text itself + `FORMAT.md` "Validation invariants" |
| Image is wrong: an extra person, panel misplacement, tail pointing at the wrong person, character crossing panels | `TECHNIQUES.md` "Troubleshooting" |
| Text is blurry, vertical text garbled, bubble in the wrong position | `TECHNIQUES.md` "Text" |
| No layout ideas, or the result looks mediocre | `TECHNIQUES.md` "Layout" and "Pacing" |
| How to arrange adult-oriented images, how to write tags | `R18-MANGA.md` |
| Can't connect to ComfyUI, rendering errors | `CLI.md` "doctor" + `WORKFLOW.md` "Error reference" |
| Not installed properly | `INSTALL.md` |

## 8. Updating

The last line of `doctor` reports the version; it also casually fetches `package.json` from GitHub to compare with the local one (read-only, doesn't change any files):

| Output | Meaning |
|---|---|
| `Version: 2.1.0 · Up to date` | Nothing to do |
| `Version: 2.1.0 · ⚠ A new version (2.2.0) is available! Recommended: ask the user first whether to update` | Ask the user |
| `Version: 2.1.0 · Update: unavailable (timeout)` | Can't reach GitHub; just skip it, not a failure |

When you see `⚠`, **ask the user first; don't pull on your own.**

> There's a new version (2.1.0 → 2.2.0). Update now?

If the user agrees, do the following in order, skipping no steps:

```bash
git status --short          # Show changed filenames to the user first
git pull --ff-only
node manga.mjs stop
node manga.mjs serve --port 5123
node tools/check.mjs
npm test
```

- **`git pull --ff-only` fails or has conflicts → stop immediately**; show the files and errors to the user and let them decide how to merge. Never `git reset --hard`, `git checkout --force`, or `git stash` away their changes
- If there are local changes (especially `config/manga.mjs`, the one you were told to edit freely), ask first: commit them, or leave them and don't update
- After pulling, you **must restart the service** (old code is still in memory), then run `check` + `test`; if anything fails, show the failure to the user
- Wrap up by saying "Updated to 2.2.0, please refresh the web UI"
- If `doctor` says `Update: unavailable`: it's likely a network issue; let the user decide whether to enable a proxy and then `git pull`
- If they say "not now", continue drawing and don't bring it up again this time

`doctor --fresh` forces a recheck (cached 30 minutes by default); `doctor --no-update` disables network access entirely.
By default the address uses the `gh-proxy.com` prefix first, then falls back to a direct GitHub connection; to change it, write to `config/config.json`:

| Key | Default | Effect |
|---|---|---|
| `update.url` | gh-proxy prefix + direct GitHub raw connection (tried in order) | Where to fetch `package.json` from; can be a single address or a list |
| `update.timeoutMs` | `6000` | Combined timeout across all addresses (milliseconds) |

**When releasing, bump the `version` in `package.json`**. This feature only looks at the version number: if you don't change it, everyone will forever see "Up to date".
