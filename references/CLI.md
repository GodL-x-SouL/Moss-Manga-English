# CLI Reference

Entry point: `node scripts/manga.mjs <command> [args]`. All commands support `--json`; failures exit with a nonzero code.

Global arguments:

| Argument | Purpose |
|---|---|
| `--config <path>` | config root, defaults to `config/` (or the `MOSS_CONFIG` env var); only governs `config.json` and workflows; the dialect is always the repo's `config/manga.mjs` |
| `--dir <path>` | archive directory, defaults to `config/archive` (or `config.archive` / `MOSS_ARCHIVE`) |
| `--project <slug>` | project; can be omitted when there's only one project |
| `--json` | output structured JSON |

---

## doctor

```bash
manga doctor [--json] [--fresh] [--no-update]
```

```json
{
  "configured": true,
  "version": "2.0.0",
  "archive": "C:\\Users\\me\\.moss-manga",
  "comfy": { "url": "http://127.0.0.1:8188", "reachable": true, "version": "0.3.x", "checkpoints": 14, "loras": 30 },
  "workflow": { "name": "default.json", "ok": true, "params": ["prompt", "seed", "width", "height", "steps", "cfg", "ckpt"] },
  "edit": { "name": "edit.json", "ok": true, "params": ["image", "prompt"], "missing": [] },
  "ckpt": "moss_v1.safetensors",
  "projects": 2,
  "update": {
    "state": "ok",
    "current": "2.1.0",
    "latest": "2.2.0",
    "hasUpdate": true,
    "via": "https://gh-proxy.com/https://raw.githubusercontent.com/Lotus0614/moss-manga-studio/main/package.json"
  },
  "problems": []
}
```

When `configured` is false, check `problems` and resolve them one by one. `edit` is the edit workflow: if it isn't configured it's always `{"name": ""}`, which isn't a problem; configured but with a missing file or missing `{{prompt}}`/`{{image}}` does count as a problem.

`update` is a **read-only** version self-check: it fetches the remote repo's `package.json` once, compares only the `version` line, doesn't run git, and doesn't touch the workspace. In plain terms, one line:

| Output | Meaning |
|---|---|
| `Version: 2.1.0 · Up to date` | Nothing to do |
| `Version: 2.1.0 · ⚠ New version available (2.2.0)! Recommended: ask the user whether to update to the latest` | A newer version exists |
| `Version: 2.1.0 · Update: unavailable (timeout)` | Can't connect; skip it, not a failure |

`state`: `ok` (check `hasUpdate`) / `offline` (can't connect) / `http` (404, rate limited, non-JSON response) / `skipped` (`--no-update` was used).
Being unable to check doesn't affect `configured` or the exit code; results are cached for 30 minutes (failed checks for 5 minutes), and `--fresh` forces a recheck.
The URL tries the gh-proxy prefix first, then falls back to direct GitHub; it can be one address or a list (`config set update.url=...`).
When there's a new version, the human and the agent decide whether to update; see `AGENTS.md` "8. Updates"; the CLI won't pull by itself.

---

## init / config / workflow

```bash
manga init [--comfy URL] [--ckpt file] [--workflow file] [--archive path]
manga config get [dotted.path]
manga config set key=value [key=value...]
manga workflow path                    # print the config root and workflow directory
manga workflow save <file> [--name default.json] [--no-activate]
manga workflow check [--name default.json]
manga workflow list
manga workflow show [--name default.json]
```

`workflow save` only does two things: validates that it's in API format, copies it to `config/workflows/<name>`, then reports placeholder status. **It doesn't modify your file** — `{{prompt}}` / `{{width}}` / `{{height}}` etc. are read from the JSON by the caller (the AI) and written into the file by itself. After saving, it's set as the current render workflow by default; add `--no-activate` to save without switching (required when importing an edit workflow).

`workflow check` output:

```json
{
  "ok": false,
  "nodeCount": 7,
  "params": [{ "name": "prompt", "count": 1, "type": "string" }, { "name": "width", "count": 1, "type": "number" }],
  "missing": ["height"],
  "warnings": ["No {{height}}: the size is hard-coded in the workflow, so the canvas can't be changed"]
}
```

`ok: false` doesn't block saving, but `doctor` lists it as a problem. A workflow containing `{{image}}` is recognized as an **edit workflow**; it only requires `{{prompt}}` + `{{image}}` (size, steps, and model are all in the workflow), and `missing` lists only those two.

`config set` values are first tried as JSON, so `editable.layout=true` is a boolean and `defaults.steps=30` is a number.

Common keys:

| Key | Meaning |
|---|---|
| `archive` | archive path (empty = `config/archive`) |
| `comfy.url` | ComfyUI address |
| `comfy.timeoutMs` | per-image timeout |
| `defaults.ckpt` | checkpoint filename (only needed if the workflow contains `{{ckpt}}`) |
| `defaults.steps` `defaults.cfg` `defaults.sampler` `defaults.scheduler` | render parameters |
| `defaults.negative` | negative prompt |
| `defaults.lora` | default LoRA, shaped like `<lora:NAME:0.7>` |
| `workflow.name` | current render workflow filename |
| `edit.name` | edit workflow filename (empty = no editing; the web UI hides the edit button) |
| `editable.layout` `editable.text` `editable.bubbleType` `editable.style` | whether the Agent may change these |
| `editable.params.seed` etc. | whether the Agent may change these parameters |

---

## project

```bash
manga project new --name "Convenience Store in the Rain" [--canvas 1088x1920]
manga project list
manga project show [--project slug]
manga project delete [--project slug]
```

`project new` returns the slug (ASCII, used by all later commands). The Chinese name is for display only.

---

## character

A character's appearance is written only once, stored in `project.json`'s `characters`; on pages it's referenced with `{"type":"character","ref":"<id>","variant":"<variant>"}`.

One character = **base appearance** (face, hairstyle, skin tone, body baseline) + **any number of variants** (age stages, clothing, nudity, props).
Add a variant when changing outfit or state; don't create a new character.

```bash
manga character list [--project slug]
manga character add --id reina --name Reina --look "18, long straight black hair" [--note "Protagonist"]
manga character set --id reina --look "18, long straight black hair, glasses"   # change the base appearance
manga character remove --id reina

manga character variant list --id reina
manga character variant set --id reina --variant 15_nude --name "NUDE 15" [--note "15 years old, naked"] --look "15 years old, completely naked"
manga character variant remove --id reina --variant 15_nude
```

- `--id` / `--variant` allow ASCII only; pages use them (auto-generated in the web UI, no need to fill in by hand)
- `--look` is in English; **don't write kanji names** — the model will draw kanji into the image
- `--note` is a Chinese note, for humans only, not included in the prompt
- A variant's `--look` is a **delta**, appended after the base appearance; `--name` is the short English tag that goes into the prompt; the Characters list displays it as `Reina (NUDE 15)`
- Variant order = default order, **the first is the default variant**
- The copy in a character panel is written by you in `desc`; the summary automatically appends `CHARACTERS IN THIS PAGE:` at the end, and appearances appear only once inside it
- `character list` outputs four columns: `id` / name (in prompt) / Chinese note / English appearance; variants are indented under their parent character; `variant list` works the same way
- Changing the base appearance (`set`) without `--name` keeps the original name; it won't be reverted to `id`

Add people to a page with `page add-character` (or check "Characters on This Page" in the web UI):

```bash
manga page add-character --page 12 --ref shion [--variant 15_nude] [--bbox 40,900,300,1240] [--desc "CHARACTER TWO - HIKARI (NUDE 15), inside PANEL ONE only, kneeling"]
```

- One at a time; the same character can be added multiple times on the same page (long shot + close-up)
- If `--variant` is omitted and the character has variants, the first is used automatically and noted in the receipt
- `--desc` is the complete picture for this panel (number + name + position + pose); without it, nothing is rendered
- Only this one shot is special (injury, wet hair, a temporary look) → don't create a variant; in the web UI set this panel's "Character info placement" to `Current Item` (or `Both`), and the appearance is appended into this panel automatically, with `desc` writing only the pose and this exception

---

## page

```bash
manga page new [--title title] [--blank]   # creates one full-page box by default
manga page list
manga page show --page 3 [--summary]
manga page set  --page 3 --file patch.json
manga page set  --page 3 --patch '{"title":"Train car"}'
manga page set  --page 3 --file patch.json    # items merged by id
manga page delete --page 3
```

`--page` accepts a page number (`3`) or a page id (`p03`).

`--summary` outputs a compact outline (one line per panel); without `--summary`, the full JSON is output. **Use `--summary` for AI consumption** to save context.

Patch rules:

- In `items`, **entries with an `id` overwrite by id**, so the same id won't be duplicated; entries without an `id` are added
- `removeItems: ["pn_a", …]` deletes by id
- Other page-level fields are overwritten directly (`id` and `rev` don't change)
- Out-of-scope changes produce a `scope` error (what may be changed is decided by `config.editable.*`):

```json
{ "ok": false, "code": "scope", "error": "These changes are outside the allowed scope (layout): ~ panel pn_a position ..." }
```

---

## compile

```bash
manga compile --page 3 [--json]
```

Outputs `json` (the single-line Moss JSON sent to ComfyUI), `warnings`, and `stats`. Doesn't write to disk.

---

## render

```bash
manga render --page 3 [--seed 123] [--steps 20] [--cfg 5] [--dry-run] [--json]
```

```json
{
  "ok": true,
  "image": "/media/rainy-konbini/<sha>.png",
  "file": "<sha>.png",
  "seed": 909507867,
  "ms": 16344,
  "warnings": []
}
```

- `--dry-run` only returns the complete payload that would be sent to ComfyUI; it doesn't submit.
- On failure: `{ "ok": false, "code": "render", "error": "..." }`.
- Consecutive renders of the same page each save a history version; no overwrite.
- With the preview web UI open, the CLI **announces before starting** (POST /api/tasks/external), so the UI's task float shows "Generating…" (marked "external") from the beginning; once done it automatically changes to "Done · vXXX" and refreshes the corresponding page.
  The announcement is best-effort: if the server isn't running or the port is unreachable, it silently skips, **without affecting the render**.

---

## edit

Use the edit model to modify **an already rendered image**: take this page's rendered image as the reference, give a one-line instruction, and save the result as a new version.

```bash
manga edit --page 5 --prompt "Delete the tail of the top-left speech bubble" [--dry-run] [--json]
manga edit --page 5 --prompt "Change the bubble in the box to light blue" --overlay marks.png --marks @marks.json
```

In the web UI, clicking "Edit" opens a dialog: pick rectangle / circle / brush at the top, adjust thickness and color, circle the areas to change on the image (undoable), and write the instruction below. With no circles, the whole page can be changed; circling draws the marks into the reference image and relies on the prompt to constrain the model to only change that area.

```json
{
  "ok": true,
  "image": "/media/rainy-konbini/<sha>.png",
  "file": "<sha>.png",
  "base": "v024",
  "prompt": "In this manga page, delete the tail of the top-left speech bubble. Leave everything not mentioned unchanged: …",
  "ms": 32400,
  "version": { "id": "v074", "kind": "edit", "base": "v024" }
}
```

- Prerequisite: `config.edit.name` points to an edit workflow (see WORKFLOW.md's "Edit workflow"; placeholders are checked by `workflow check`). If placeholders are missing, `edit` refuses outright rather than just warning.
- Only make changes **that don't alter the overall layout**: speech-bubble tails, extra fingers, garbled dialogue, removing an object from the image, converting the whole page to black and white. Changing the camera, the person, or the storyboard means re-`render`ing.
- **Put multiple changes in one sentence**: editing twice means the second pass edits the already-edited image, so layout and quality drift further.
- **The reference image is "the currently adopted version"**: either a render or an edit works. Prefer starting from a render; consecutive edits on edit versions make layout and quality drift slowly.
- `--overlay <png>`: use a marked-up full-page image directly as the reference (this is how the web UI dialog submits it); the markup image is saved into the archive too.
- `--marks`: the mark list, e.g. `'[{"tool":"rect","color":"red"}]'` (`tool` = `rect`/`ellipse`/`brush`, `color` = a `value` from `EDIT.swatches` in `config/manga.mjs`).
  On Windows, quotes often get eaten, so use `--marks @marks.json` to read from a file.
- `--dry-run` prints the final full prompt and the filled-in image, without submitting.
- On failure: `{ "ok": false, "code": "edit", "error": "..." }`.

---

## changes / ack (for humans, not the Agent)

```bash
manga changes [--since 12] [--json]
manga ack
```

```json
{
  "ok": true,
  "since": 12, "to": 15, "acked": 12,
  "pages": [
    {
      "project": "rainy-konbini", "page": "p01", "index": 1, "rev": 15, "warnings": 2,
      "ops": [
        { "op": "bbox", "target": "panel", "id": "pn_a", "from": [8,8,760,400], "to": [8,8,760,424] },
        { "op": "text", "target": "bubble", "id": "bb_c", "from": "old dialogue", "to": "new dialogue" }
      ]
    }
  ]
}
```

**The Agent shouldn't use these two commands**: just read `data/projects/<slug>/pages/pNN.json` directly; the source file has more information. These two are for the web UI's "Changes" tab. If `--since` is omitted, the position of the last `ack` is used. `op` values: `create` `add` `remove` `bbox` `text` `field` `page`.

The web UI acks automatically after viewing the "Changes" tab; the Agent doesn't need this flow.

---

## serve / stop / open

```bash
manga serve [--port 5123] [--open]
manga stop
manga open [--port 5123]
```

`serve` is a background process (pid written to `data/server.pid`), doesn't occupy the foreground, and is **idempotent**: if it's already running, it won't start another one; it just reports the address (`Preview server is already running: http://127.0.0.1:5123`). So "checking whether it started" needs no other command — just run `serve`.

`open` only opens a browser to that address; it doesn't start the server. `stop` finds the process by port; it can stop ones started by `start.bat` or `serve`.

The server also writes `data/server.json` (`{ url, port, pid }`): the CLI uses it to find the preview server and report progress while rendering (`MOSS_SERVER` env var can override the address). For troubleshooting, `MOSS_NO_WATCH=1 node server.mjs` turns off file watching — then the web UI refreshes only via "task events + 5-second polling".

Default port is 5123; use `--port` if it's occupied. The address is always `http://127.0.0.1:<port>`.

---

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Success |
| 1 | Business error (see `error`) |
| 2 | Command not found (prints help) |

## Custom placeholders (any)

`{{name}}` in workflows is **arbitrary**; there's no whitelist. Besides the built-ins (prompt/width/height/seed/image/steps/cfg/sampler/scheduler/ckpt/negative/denoise/lora_name/lora_strength/batch_size), keys you add yourself take their values from `config.params`:

```bash
manga config set 'params.lora_data=<lora:moss\xxx:0.8>'
```

At render time it's filled into the workflow. Only if no value is configured and the placeholder is used will you get "unprovided placeholder".
