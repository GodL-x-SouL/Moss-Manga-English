# Archive Format

**This document only covers "what the files look like"**: the directory, the fields of each file, the values each field can take, and the coordinate/size rules.
"How to write things so they draw correctly" isn't here — that's `TECHNIQUES.md`'s job; for adult content see `R18-MANGA.md`.

Configuration and archives are two separate trees: configuration (including workflows) lives at the config root; the archive holds only project data.

```
config  defaults to config/ (MOSS_CONFIG can override)
├── config.json                 # ComfyUI address, current workflow, render parameters
├── manga.mjs                   # manga dialect: vocabularies, fields, types, sentence templates
└── workflows/                  # ComfyUI workflows (global, unrelated to the archive)

data    defaults to config/archive (config.archive or --dir can change it)
├── state.json  journal.jsonl
└── projects/<slug>/
    ├── project.json            # Project + character settings + page order
    ├── pages/p01.json          # one file per page
    ├── versions.json           # render history
    ├── versions/<id>.json      # the Moss JSON fed into that render (read-only)
    └── images/<sha256>.png
```

For the complete whitelist of fields in the native MOSS format, and how `canvas` / `tags` / `palette` are used, see `references/MOSSS_LAYOUT.md`.

---

## 1. project.json

```jsonc
{
    "id": "proj-muct8m",
    "slug": "proj-muct8m",        // directory name, ASCII
    "name": "My Favorite Idol Is at Home",  // display only
    "size": "page",               // canvas preset: page | page-hd | square | wide
    "canvas": [896, 1152],        // actual pixels, multiple of 16; inherited by new pages
    "defaults": { "style": "mono", "vertical": true },
    "characters": [               // Characters list: one character = base appearance + any number of variants
        {
            "id": "mio",
            "name": "CHARACTER ONE - MIO",
            "note": "Mother",     // note for humans only
            "look": "40 years old, 1girl, long straight black brown hair, pale skin",
            "variants": [
                { "id": "home", "name": "HOME", "note": "At home", "look": "a beige cardigan over a white blouse, a long skirt" }
            ]
        }
    ],
    "pages": ["p01", "p02"],      // page order; determines the order of page list
    "createdAt": "2026-10-24T20:18:24.646Z",
}
```

### characters[] (Characters)

**Create each character only once**: put the permanently unchanging traits in `look`; put whatever changes (age stages, clothing, nudity, props) into `variants`.

| Field | Value |
| --- | --- |
| `id` | ASCII; pages reference it with `ref`. Auto-generated when created in the web UI, no need to fill in by hand |
| `name` | **Must be written as `CHARACTER ONE - MIO`**: `CHARACTER N - NAME`; the compiler relies on this format to assemble the Characters block in the summary |
| `look` | Base appearance (face, features, hairstyle, skin tone, body baseline). **Do not write kanji names** — the model will treat kanji as text to be drawn into the image |
| `note` | Note for humans only; not included in the prompt. Write something instantly recognizable, e.g. "protagonist / her mother / how she looked at 15" |
| `variants` | Array of variants, optional. `[{ id, name, look, note }]`: `look` is a **delta**, appended after the base `look`; `name` is the short English tag that goes into the prompt (`NUDE 15`), displayed in the Characters list as `CHARACTER TWO - HIKARI (NUDE 15)` |

```jsonc
{
    "id": "hikari",
    "name": "CHARACTER TWO - HIKARI",
    "note": "Hikari, protagonist",
    "look": "1girl, long straight dark chestnut hair down to her waist, blunt bangs …, pale skin",
    "variants": [
        { "id": "15_nude", "name": "NUDE 15", "note": "15 years old, naked", "look": "15 years old, slim, medium breasts, completely naked" },
        { "id": "15_sailor", "name": "SAILOR 15", "note": "15 years old, school uniform", "look": "15 years old, slim, medium breasts, a white sailor uniform" }
    ]
}
```

- Variant `id` follows the same rules as character `id`; no duplicates within one character; **variants without a `look` are discarded**
- Variant order = order in the UI, **the first is the default** (used when checking a character, or when `page add-character` omits `--variant`)
- Age is also variable: 13 / 15 / 18 should be three variants, not three characters

Edit the Characters list with the CLI or the "Characters" item in the web UI's top bar; don't edit `project.json` by hand:

```bash
node manga.mjs character add --id mio --name "CHARACTER ONE - MIO" --look "24, long silver-grey hair"
node manga.mjs character set --id mio --look "…"
node manga.mjs character variant set --id mio --variant topless --name TOPLESS --look "completely topless, a long skirt"
node manga.mjs character list
```

---

## 2. page.json

A page has only one array, `items`: all elements are placed together and distinguished by `type`.

```jsonc
{
    "id": "p01",
    "index": 1,
    "title": "Train car",
    "rev": 7,
    "version": 2,          // archive format version; from v2 the visual description is called desc
    "size": [768, 1280],   // this page's canvas, multiple of 16
    "style": "mono",       // mono | color | sketch | real | 3d
    "vertical": true,      // global vertical text; individual bubbles can override with their own vertical
    "scene": "",           // whole-page scene and layout; see TECHNIQUES "Structure of the page prompt"
    "note": "",            // whole-page note, for humans only, not in the summary (same meaning as an item's note)
    "summaryMeta": [],     // summary.meta; empty = use the art style's built-in values
    "summaryCaption": "",  // ⚠️ replaces the whole caption; if set, panel count/text locks/Characters list are all disabled. Leave empty
    "items": [],
}
```

### 2.1 Page fields

| Field | Type | Value / description |
| --- | --- | --- |
| `style` | enum | `mono` black-and-white screentone, `color` color, `sketch` line art, `real` realistic, `3d` 3D. Overall tone of the page, written at the start of the summary |
| `vertical` | bool | global vertical text, defaults to `true` |
| `scene` | longtext | whole-page scene + layout. **The only entry point for story and composition**; format see TECHNIQUES |
| `note` | longtext | whole-page note, **for humans only, not in the prompt** (same as an item's note) |
| `summaryMeta` | tags | `summary.meta`; empty = use the art style's built-in `meta` |
| `summaryCaption` | longtext | **Replaces the whole caption**. If set, `scene`, panel count, text locks, and the Characters list are all left out of the prompt. **Keep it empty** |

### 2.2 items overview

| `type` | What it is | Specific fields |
| --- | --- | --- |
| `panel` | a panel | `bbox` `desc` `shape` `frame` `camera` |
| `character` | a character placed at a specific position | `bbox` `ref` `variant` `desc` `castAt` |
| `bubble` | a piece of text | `bbox` `text` `kind` `desc` `vertical` |
| `native` | a native Moss item, bypassing the semantic layer | `bbox` `label` `text` `caption` |

Four fields shared by all:

| Field | Purpose |
| --- | --- |
| `note` | Note, **write it in Chinese**, for humans only, **not in the prompt** (shown first on the canvas) |
| `caption` | **Replaces the whole caption**: if left empty it's assembled automatically by type; if filled, only this text is used and the other fields no longer enter the prompt |
| `tags` | Passed through into the Moss JSON, also used for classification |
| `palette` | Passed through into the Moss JSON, an array of `#RRGGBB` values |

`id` is stable: don't change `id` when editing content, otherwise the journal records it as "removed and added again".

### 2.3 A minimal page

```jsonc
{
    "type": "panel", "id": "pn_a", "bbox": [8, 8, 760, 424],
    "shape": "rect", "frame": "border", "camera": "wide",
    "desc": "PANEL ONE, top band across the full width — a crowded platform, grey silhouettes",
    "note": "Panel one: establish the platform and the crowd",
}
```

---

## 3. panel

| Field | Value |
| --- | --- |
| `bbox` | `[x1,y1,x2,y2]`, top-left origin, absolute pixels, integers |
| `shape` | `rect` rectangle / `slant-top` slanted top edge / `slant-side` slanted side edge / `bleed-top` `bleed-bottom` `bleed-left` `bleed-right` bleed / `bleed-all` full-bleed / `circle` circle |
| `frame` | `border` outline (default) / `none` no border / `thick` thick border. **Bleed shapes automatically drop their border**; specifying one has no effect |
| `camera` | `eye` eye level / `high` high angle / `low` low angle / `wide` wide shot / `medium` medium shot / `close` close-up / `xclose` extreme close-up / `ots` over the shoulder / `dutch` Dutch angle |
| `desc` | Required. **What is visible in this panel**, starting with your own `PANEL <number>` |

Compiled result = shape + border + camera + `desc` + closing constraints, joined with commas. `shape`/`frame`/`camera`
just help assemble that English sentence for you; the exact wording is in `config/manga.mjs`.

**Recommended way to write `desc`**:

```
PANEL ONE, the tall panel across the FULL WIDTH at the TOP — a dark study at night…
PANEL TWO, the RIGHT panel of the middle row, to the RIGHT of PANEL THREE — close up of her face…
```

- Write the number as an English word, **consecutive and non-repeating within one page**
- Follow the number with position and orientation; describe the image last
- For numbering, describing positions, breaking the frame, two people in one panel → `TECHNIQUES.md` "Numbers and positions"
- For alignment of close-up panels, two-person panels, side-by-side panels → `TECHNIQUES.md` "Hard rules for multi-panel pages" and "Troubleshooting"

Bleed panels (`bleed-*`) may extend beyond the canvas; other shapes that exceed it are simply clipped and produce a warning during `compile`.

---

## 4. character

| Field | Value |
| --- | --- |
| `bbox` | same as above |
| `ref` | Required; a project `characters[].id` |
| `variant` | Optional; a `variants[].id` of that project character. Once a character is chosen, choosing a variant makes the appearance in the summary = base + this delta |
| `desc` | Required; the complete picture for this panel: `number + name + position + pose` |
| `castAt` | `summary` (default) / `item` / `both`. `summary` = appearance goes into this page's Characters list, shared by several panels; `item` = appearance is appended directly to this panel's caption, not occupying the Characters list; `both` = written in both places |

Compiled result **is the verbatim `desc`** (plus a period), followed by the closing art-style constraints.
No number completion, no position inference, no appearance injection — **unless** this panel sets "Character info placement" to `Current Item` or `Both`: then the appearance is appended after `desc`.

```jsonc
{ "type": "character", "id": "c1", "ref": "hikari", "variant": "15_nude", "bbox": [560, 900, 740, 1200],
  "desc": "CHARACTER TWO - HIKARI (NUDE 15), inside PANEL ONE only, filling the CENTRE of PANEL ONE, kneeling" }

// One-off exception: appearance is appended into this panel, not occupying the page's Characters list
{ "type": "character", "id": "c2", "ref": "mio", "variant": "home", "castAt": "item", "bbox": [80, 200, 420, 700],
  "desc": "CHARACTER THREE - MIO (HOME), inside PANEL ONE only, kneeling, badly bruised on one cheek" }
// → caption = "CHARACTER THREE - MIO (HOME), inside PANEL ONE only, kneeling, badly bruised on one cheek.
//              40 years old, 1girl, mature female, …, a beige cardigan over a white blouse, a long skirt."
```

- **Appearance is not written in the panel**, only in the Characters list. The `CHARACTERS IN THIS PAGE` block at the end of the summary picks it up automatically
- If the same character appears twice on a page → add two character items, each writing `inside PANEL ONE only`; when the two items use different variants, the Characters list takes two rows with variant tags in the names
- Use romaji for names; in dialogue, use Chinese when characters call each other by name
- Change of outfit / nudity / growing up or becoming younger → **create a variant**, don't create a new character
- **One-off appearance** (only this shot is special: injury, wet hair, a temporary look) → set "Character info placement" to `Current Item`; the appearance is appended into this panel, and `desc` only writes the pose and this exception ("badly bruised on one cheek"). If you're unsure whether the model will notice, choose `Both`: the panel has its own copy and the Characters list keeps a row. For temporary people entirely unrelated to the project's Characters list (passersby, people in flashbacks), it's easier to use a `native` box with `label: "character"`

---

## 5. bubble

**Bubble items are editor-only.** They stay in the page JSON and the web editor draws them over the generated image, but `compile` sends nothing to the image model. Generated pages contain only panels and their visual contents — never text, lettering, speech bubbles, titles, or captions.

Click **+ Speech bubble** in the canvas toolbar to drop a ready-made white speech bubble over the image, then drag it into place and type its text in the right panel. **+ Title strip** adds a ready-made white title band the same way. These overlays stay visible even when "Hide layout info" is on — only the guide boxes for panels/characters are hidden.

| Field | Value |
| --- | --- |
| `bbox` | same as above. Bubbles should be **narrow and tall**; see `TECHNIQUES.md` "Text" for size and font size |
| `kind` | see the table below, defaults to `speech` |
| `text` | the text to render, verbatim. Use `\n` for line breaks |
| `desc` | **position + speaker**, written by you |
| `vertical` | if omitted, follows the page `vertical`; set `true`/`false` to override individually (not in the form; only when writing the page by hand) |

### Available `kind` values

| Value | UI name | Wording inserted | When to use |
| --- | --- | --- | --- |
| `speech` | Dialogue | white oval speech bubble, thin black outline | Default |
| `speech-notail` | Dialogue · no direction | …no tail, no point, round bubbles | **Speaker is not in the frame** (POV, off-screen voice) |
| `shout` | Shout | jagged spiky speech bubble | short, sharp shouts of 2–6 characters |
| `whisper` | Whisper | small round white speech bubble, tail of tiny circles | whispering, not daring to speak up |
| `tremble` | Trembling | white speech bubble with a shaky wavy outline | sobbing voice, shaking |
| `thought` | Inner thought | white cloud-shaped thought bubble, scalloped edge | inner monologue (needs dotted small circles pointing at the person, see TECHNIQUES) |
| `heart` | Heart voice | speech bubble with a dashed outline | heart-fluttering, coquettish sounds |
| `narration` | Narration · white box | narration in a plain white rectangular box with a thin black border | descriptive narration, still legible over a complex image |
| `narration-bare` | Narration · bare text | narration printed directly on the artwork, no box, thin white outline | boxless narration, floating via a thin white outline |
| `sfx` | Sound effect | hand-lettered sound effect, bold brush strokes, no bubble | sound effects; increase the font size |

**Bubbles have no "tail direction" field**: their shape is determined only by `kind`; write who is speaking in `desc`.

### Recommended way to write `desc`

```
in the TOP LEFT of PANEL ONE, SPOKEN BY CHARACTER ONE - SHION
in the LOWER RIGHT of PANEL ONE, between PANEL ONE and PANEL THREE, SPOKEN BY CHARACTER TWO - TOUMA
in the LEFT EDGE of PANEL TWO. It is the narrator, not a character speaking.
laid over the CENTRE of PANEL ONE          ← for sound effects, write only the position
```

Don't repeat the bubble shape (`kind` already provides it); `desc` answers only two questions: **where**, and **who is speaking**.
If a tail points at the wrong person → `TECHNIQUES.md` "Text".

### Limitations of vertical text

- In vertical bubbles and name tags, **write numbers as words**: `720 yen` → `seven hundred and twenty yen`. Arabic numerals pile up into garbled text in vertical layout
- **No half-width space inside personal names**: the space in `Shiraishi Rin` will be drawn as a circle `O`; write `ShiraishiRin`
- Horizontal text inside the image (screens, book pages, etc.) uses Arabic numerals as normal

---

## 6. native

An escape hatch when the semantic layer can't cover something: write fields directly into the Moss JSON.

| Field | Value |
| --- | --- |
| `label` | `object` / `text` / `character` |
| `text` | Required when `label: text` |
| `caption` | inserted verbatim into the output |

`native` has no `desc` — put the content directly in `caption`. In the editor it appears as a dashed box.

---

## 7. tags / palette

Two optional fields, passed through verbatim to the same-named locations in the Moss JSON.

**tags**: only write them when the element is likely to be drawn wrong; 3–6 all-lowercase short English words, with underscores for multi-word terms.

```jsonc
"tags": ["convenience_store", "fluorescent_light"]
```

text items can use them to mark the nature of the text (`ui_text`, `calligraphy`). Only mark "what this is"; don't repeat `desc`.

**palette**: only write it when color is a hard requirement; 3–5 `#RRGGBB` values, ordered from largest area to smallest; text items always have two (text color + background color).

```jsonc
"palette": ["#1F3D2B", "#F2E8DA"]
```

Omit for ordinary subjects. Even with a palette, still describe the color relationships in `desc`.

---

## 8. Coordinates

Only one system: **top-left origin, absolute pixels `[x1,y1,x2,y2]`**.

- Integers, `x1 < x2`, `y1 < y2`
- Leave an 8–16px safety margin on all four sides
- Conversion to the center-origin `yxyx` is done by the compiler, **don't calculate it by hand**; see `MOSSS_LAYOUT.md` for the formula

## 9. Size

`size` is `[width, height]`, **both must be multiples of 16** (so that `W/2` and `H/2` are integers).

Project presets `size`: `full-hd` 1088×1920 / `full-hd-wide` 1920×1088 / `page` 768×1280 / `page-hd` 1152×1920 / `square` 1024×1024 / `wide` 1536×1024. All dimensions are multiples of 16.
For a new project, use `--canvas` to give pixels directly. **See `TECHNIQUES.md` "Size" for how to choose**.

## 10. Validation invariants

`compile` blocks these (`error` means it can't be rendered):

1. `bbox` has four integers, `x1<x2`, `y1<y2`
2. `size` is a multiple of 16
3. Page id shaped like `p01`, project slug is ASCII
4. Images are only added, never modified; the filename is the content sha256
5. An item's `id` is stable; changing content doesn't change the id
6. Types must be in `config/manga.mjs`'s `TYPES`; `required` fields can't be empty
7. Non-bleed shapes can't go out of bounds (out of bounds is a warning, except for bleed shapes)

## 11. Compiled output

The top level sent to ComfyUI has only four fields:

```jsonc
{ "summary": {...}, "items": [...], "bbox_coord_space": "abs_centralized", "bbox_format": "yxyx" }
```

`summary` has three keys: `meta` / `canvas` / `caption`; `width` / `height` are not in the output (only used for conversion).
`canvas` is determined by the panel count and text count: multiple panels or multiple pieces of text → `multi_panel`, otherwise `single`.

---

## 12. versions.json

```jsonc
{
    "currentByPage": { "p01": "v003" },
    "items": [
        { "id": "v003", "page": "p01", "image": "/media/<slug>/<sha>.png",
          "kind": "render", "seed": 909507867, "width": 768, "height": 1280,
          "steps": 11, "cfg": 2, "sampler": "euler", "scheduler": "sgm_uniform",
          "workflow": "moss-user.json", "ms": 18183 },

        { "id": "v004", "page": "p01", "image": "/media/<slug>/<sha>.png",
          "kind": "edit", "base": "v003",
          "editPrompt": "Delete the tail of the top-left speech bubble", "prompt": "the wrapped full sentence…",
          "workflow": "edit.json", "ms": 32400 },
    ],
}
```

- `kind`: `render` render / `edit` edit
- `base`: the version the edit started from; may be a `render` or an `edit` (the UI recommends editing from a render, since consecutive edits drift)
- `overlay` + `marks`: only present when regions were circled during an edit — the marked-up full-page image (stored in `images/`) and the mark list (`[{tool,color}]`)
- History is read-only. Changing `currentByPage` only affects which version the preview uses; it can't modify an already generated image
- `versions/<id>.json` stores the complete prompt for that run (`promptJson` for renders, `editPrompt` + the wrapped `prompt` for edits)

## 13. journal.jsonl

One line per write, `rev` increases monotonically; the web UI's "Changes" tab aggregates these operations by page.
`op` values: `create` `add` `remove` `bbox` `text` `field` `page`.

---

## 14. Extensions: config/manga.mjs

The whole dialect lives in one file: vocabularies, page fields, item types, sentence templates, `buildSummary`.
Compilation, validation, the right-hand form, and canvas labels all import it directly.

```js
export const PAGE = [ … ];      // page fields
export const TYPES = [ … ];     // item types
export const SNIPPETS = { … };  // sentence templates
export function buildSummary({ page, items }) { … }
```

Missing fields, enums without options, an out-of-range `default` — `node tools/check.mjs` reports them.

### 14.1 Vocabularies

Each vocabulary is an array; one entry is `{ value, label, phrase }`:

| Key | What it is |
| --- | --- |
| `value` | the value stored in page.json |
| `label` | the text displayed in the right-hand dropdown and on canvas labels |
| `phrase` | the English inserted into the prompt |

```js
export const CAMERAS = [
  { value: 'eye', label: 'Eye level', phrase: 'eye-level shot' },
  { value: 'high', label: 'High angle', phrase: 'high-angle shot looking down' },
];
```

Some entries carry extra keys specific to them; write them in that entry:

- `STYLES`: `meta` (goes into `summary.meta`), `phrase` (the opening sentence of the summary, written once per page)
- `SHAPES`: `bleed: true` (may extend beyond the canvas, no out-of-bounds warning during validation, and no border appended)
- `BUBBLES`: only `value` / `label` / `phrase`; shape is determined by `kind`

To change wording, change `phrase`; to add a camera, add an entry to the array — the dropdown and the prompt both get it at once.

### 14.2 Fields

Page fields and item fields share the same format:

```js
{ key: 'camera', type: 'enum', label: 'Camera', options: CAMERAS, default: 'medium', canvas: true }
```

- `type`: `text` / `longtext` / `number` / `enum` / `bool` / `tags` / `palette`
- An `enum`'s `options` can be an array (referencing a constant or written inline), or a **function** `(ctx) => array of options`.
  `ctx` = `{ item, page, characters }`: the character dropdown (`ref`) and variant dropdown (`variant`) rely on it to build options
  dynamically from the current project and the current panel, so they're just ordinary `enum`s with no dedicated field type
- `hint`: the grey line below the field; a string or `(ctx) => string` (returning an empty string hides it)
- `default`: the initial value for a new item; an enum's default must appear in `options`; a `bool` without `default` counts as `true`
- `required`: marks the field with an asterisk in the right-hand form
- `canvas: true`: this field's value appears in the label at the top-left of the canvas
- `advanced: true`: the right-hand form folds it into an "Advanced options" block by default, showing only a one-line summary;
  if the field already has a value it expands automatically, and the collapsed summary reads "n filled".
  `summary.meta` / `summary.caption` / `caption` / `tags` / `palette` are folded this way

### 14.3 Types

```js
{
  key: 'panel',          // the type stored in page.json
  label: 'Panel',        // button and right-hand heading
  role: 'panel',         // counted as a panel (only for counting, not numbering)
  fields: [ … ],         // the right-hand form is generated from this; note/caption/tags/palette inherited from BASE_FIELDS
  compile({ item, page, resolveCharacter }) { … },   // returns { label, caption, text?, tags?, palette? }; bbox is filled in by the core
}
```

`compile` receives `{ item, page, resolveCharacter }`:
`resolveCharacter(ref, variant)` returns a character with **base + variant already merged** (`{ name, look, … }`, `null` if not found).
Only types that append appearance into the panel (character info placement = `Current Item`) need it.
The only helper functions in the same file are `textLayoutOf` (vertical/horizontal) and `panelsOf` (count panels).
**Numbering, positioning, and grid layouts are never computed** — layout is written by the author in `desc`.

### 14.4 Sentence templates

`SNIPPETS` contains whole-sentence templates; `{xxx}` are placeholders (`{n}` panel count, `{panels}` / `{texts}` counts, `{order}` the reading-order sentence).
Keep the placeholders when editing sentences. Once these sentences change, every page's summary changes with them.

### 14.5 buildSummary

`items` are already compiled Moss items; returns `{ meta, canvas, caption }`. `caption` assembly order:

1. **First half**: if `page.summaryCaption` is set, use it verbatim for the whole thing; otherwise use the automatic skeleton
   (art style → panel count → text locks → `page.scene`; `page.note` is a note and doesn't go here)
2. **Second half**: the `<|character_list|>` Characters block, auto-generated by deduplicating this page's character items by **`ref` + `variant`**
   (if the same person uses two variants on one page, it takes two rows with each variant tag in the name; panels with character info placement = `Current Item` are not included).
   Writing `summaryCaption` by hand **replaces everything, and doesn't append the Characters block either**

### 14.6 Canvas labels

The line of text at the top-left of the canvas is determined by `canvas: true` on field declarations, not hard-coded in the canvas code:

```
Panel 3 · Medium shot / Rect
Bubble · Dialogue
```

Rule: start with the type name (`panel` carries its number), list only fields with `canvas: true`, skip empty values, take `label` for enums,
join the type and values with `·`, and multiple values with `/`.
