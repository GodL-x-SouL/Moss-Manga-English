# INSTALL

Installation instructions for AI. Do them in order; don't skip steps or do later steps ahead of time.

Two prerequisites:

- **Before you have the workflow JSON, don't ask "which parameters should be placeholders"** — you don't know what nodes it contains or which values are worth exposing, and the user can't answer either.
- During installation, don't read the code in `core/`, `scripts/`, `web/`, `tools/`, or `references/MOSSS_LAYOUT.md`. These are only for adding features or fixing bugs.

## 1. Confirm the project location

Ask the user first:

> "I plan to put the manga workbench in `/current-workspace-path`, is that OK? Or would you like it in a different directory?"

- If the user agrees → set it up in the current workspace
- If the user gives another path → set it up in that directory and use it in all subsequent commands
- **Don't** put it in a skill/temp directory; this will become the long-term project root, with works in `data/`

## 2. Clone the project

```bash
git clone https://github.com/Lotus0614/moss-manga-studio.git .
# Or extract the archive into the current directory
```

After cloning, the directory should contain: `manga.mjs`, `config/`, `core/`, `scripts/`, `web/`, `references/`, `start.bat`.

**Don't** manually create `data/` at this point — the next step will generate it.

## 3. Initialize

```bash
node manga.mjs init
```

It creates:

```
config/config.json        ComfyUI address, current workflow, generation parameters
config/workflows/         Where workflow JSONs go
data/                     Archive (projects/ images/ state.json)
```

`config/manga.mjs` is the dialect file (word lists, types, sentence patterns); it ships with the code, no need to generate it; an existing `config.json` won't be overwritten.

## 4. Configure ComfyUI

Ask the user:

> "What address is ComfyUI running at? Default is `http://127.0.0.1:8188`."

```bash
node manga.mjs config set comfy.url=http://127.0.0.1:8188
node manga.mjs doctor          # Should show ComfyUI is reachable
```

If you can't connect, check: whether ComfyUI is running, whether the port was changed, and whether it's on another machine (for remote, use `http://IP:port`).

## 5. Get the workflow JSON

**Only get the JSON at this step; don't ask about parameters.**

> "Save the workflow you've set up in ComfyUI as JSON using 'Export (API)', and send me the file path or contents.
> If you have the Qwen Image 2.1 image edit model installed, I strongly recommend sending that edit workflow too (optional)."

Once you have it, read the JSON yourself first: the top level must be `node id → { class_type, inputs }` to count as API format (not the `nodes` / `links` UI format).

Then edit according to `references/WORKFLOW.md`:

- Write values you want to expose as `{{name:default value}}`, e.g. `"steps": "{{steps:28}}"`, `"cfg": "{{cfg:6.5}}"`
- Keep `{{prompt}}`, `{{width}}`, `{{height}}` (these three are filled by the code)
- Write the checkpoint as `{{ckpt:D:\models\xxx.safetensors}}`

```bash
node manga.mjs workflow save ./moss.api.json
node manga.mjs workflow check
```

### Edit workflow (optional)

An edit model (such as Qwen Image Edit) does one thing: **change an already-generated image with a single sentence**, without changing the overall layout. In its JSON, **replace only three places**; don't touch anything else (model, dimensions, steps, and upscaling are all in the workflow):

| Location | Change to |
| --- | --- |
| `image` of `LoadImage` | `{{image}}` |
| `value` of the prompt's string node | `{{prompt}}` |
| `seed` of `KSampler` | `{{seed}}` (required) |

`{{seed}}` is not optional: if the seed is hardcoded, consecutive edits will keep reusing the same seed and the output will noticeably blur. `workflow check` now reports it as a missing item.

```bash
node manga.mjs workflow save ./qwen-edit.api.json --name edit.json --no-activate
node manga.mjs config set edit.name=edit.json
node manga.mjs workflow check --name edit.json    # Recognized as an "edit workflow"; requires prompt / image / seed
```

`--no-activate` is important: without it, the generation workflow will also be switched to this one. Once configured, the web UI's settings will show both the "generation workflow" and the "edit workflow", and an "Edit" button will appear on the page. If the user has no edit model, skip this section and that button won't appear.

## 6. Recommended adjustable parameters

Do this step only after looking at the JSON, because you're making suggestions based on its nodes, not asking the user to list things out of thin air.

> "This workflow has: checkpoint / steps / CFG / sampler / LoRA / dimensions… I suggest making A, B, and C fillable, and keeping the rest fixed in the workflow, OK?"

Based on the answer, change the corresponding fields to placeholders, then confirm with `workflow check`.

These values are saved in `params` of `config/config.json` and can also be changed on the web UI's settings page.

## 7. Wrap up: let the user choose how to start

Send this block to the user verbatim:

```
Installation complete.

How would you like to start?
A. Start drawing right here in this conversation — I'll read AGENTS.md and follow "brainstorm story → confirm storyboard → render → you give feedback, I re-render"
B. Start a new conversation with this directory as the workspace — I'll work by AGENTS.md there too
C. Take a look at the UI first — double-click start.bat, or I can run node manga.mjs serve for you now
```

- Choose **A** → immediately read `AGENTS.md` and enter the manga drawing workflow
- Choose **B** → stop here, don't continue
- Choose **C** → `node manga.mjs serve --open`, give the user `http://127.0.0.1:5123`, and explain "you can also create projects and edit pages yourself; after you edit, I'll re-render"
