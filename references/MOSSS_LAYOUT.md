# MOSS Layout JSON Specification (Original)

The layout prompt format for MOSS-Image. The official spec is reproduced here to help understand the compiler output; you don't need to write it by hand in daily manga work—`compile` generates it.

Use it when: text must land at specified positions, the canvas must be split into multiple panels, element positions must be fixed relative to each other, or you need to add/remove/change text on an existing composition.
When the image is complex but doesn't need position control, use a plain caption; no Layout needed.

## Structure

```json
{
  "width": 1536,
  "height": 1024,
  "bbox_coord_space": "abs",
  "bbox_format": "xyxy",
  "summary": {
    "caption": "……",
    "meta": ["poster"],
    "canvas": "single"
  },
  "items": [
    { "label": "object", "caption": "……", "bbox": [176, 224, 800, 864] },
    { "label": "text", "caption": "……", "text": "Make poetry out of everyday life.", "bbox": [928, 272, 1408, 448] }
  ]
}
```

The above is the draft form (top-left origin). The final deliverable uses the single-line form at the end of this document.

## Field Whitelist

No fields may be added or removed.

| Field              | Location | Required | Value                                                      |
| ------------------ | -------- | -------- | ---------------------------------------------------------- |
| `width` `height`   | Root     | Yes      | Positive integer, multiple of 16, equal to the output size  |
| `bbox_coord_space` | Root     | Yes      | Fixed `"abs"` (top-left origin)                             |
| `bbox_format`      | Root     | Yes      | Fixed `"xyxy"`                                              |
| `summary.caption`  | summary  | Yes      | Description of the whole image, non-empty                   |
| `summary.meta`     | summary  | No       | String array, medium/genre, 1–4 items                       |
| `summary.canvas`   | summary  | No       | `single` / `multi_panel` / `collage`                        |
| `summary.palette`  | summary  | No       | Array of hex color values, 3–5                              |
| `items`            | Root     | Yes      | Non-empty flat array                                        |
| `label`            | item     | Yes      | Only `object` / `character` / `text`                        |
| `caption`          | item     | Yes      | The element's visible appearance, non-empty                 |
| `bbox`             | item     | Yes      | Four numbers `[x1,y1,x2,y2]`, top-left origin               |
| `text`             | item     | Required for `text` items | The exact characters to render                    |
| `tags`             | item     | No       | String array                                                |
| `palette`          | item     | No       | Array of hex color values                                   |

## Hard Constraints

- Don't write `children`, `parent`, `id`, `elements`, `scene_type`, `gen_brief`, `must_not`, or any explanatory fields; unknown fields are rejected
- `label` has only three values. Write panel areas as `object`, and state which panel number it is in the caption
- `items` must be flat; no nesting
- `bbox` must satisfy `x1<x2` and `y1<y2`, and fall within `0..width` / `0..height`
- Multiple elements sharing or overlapping the same box is allowed
- A box is a placement annotation, not a border or sticker backing to be drawn; don't write "a frame with a border" in the caption
- Each item's caption describes only that element; overall image style, lighting, and color tone go in `summary.caption`

## canvas

Only `single` / `multi_panel` / `collage` are allowed; defaults to `single`.

| Value          | Meaning                                                                        |
| -------------- | ------------------------------------------------------------------------------ |
| `single`       | One image across the whole canvas; the vast majority of cases                  |
| `multi_panel`  | Canvas split into multiple panels, for storyboards, before/after comparisons, side-by-side shots |
| `collage`      | Multiple assets collaged and layered, allowing irregular edges and interleaving |

It only describes the organization, not the layout: all `bbox` values are always in the same coordinate space, and `canvas` doesn't automatically create columns. When you need panels, write a bbox for each area yourself and state the number of panels and how they're separated in `summary.caption`.

## tags

Only on items; `summary` must not have them.

Purpose: when an element is easy to draw wrong, use short words to say what it is. Used for UI components, specific characters, specific objects, special materials, and types of interface text.

- 3–6 short words, all lowercase English; use underscores for multi-word terms (`health_bar`, `open_field`)
- Only label identity; don't repeat the caption or pile on adjectives
- If the identity is clear, omit it and save the length for the caption
- `text` items can use it to mark the nature of the text (`ui_text`, `calligraphy`)

## palette

Only write it when color is a hard requirement.

- Uppercase hex `#RRGGBB`, 3–5 values, ordered by area from largest to smallest
- `summary.palette` is the main colors of the whole image; `item.palette` is the local colors of that element
- `text` items take exactly two values: text color + background color (use the main background color if there's no background)
- Omit this field for ordinary subjects

## Coordinate Conversion

First compute `[x1,y1,x2,y2]` with the top-left origin, then convert to the center origin for delivery.

With width W and height H, the final coordinates are `[y_min, x_min, y_max, x_max]`:

```
y_min = y1 - H/2      x_min = x1 - W/2
y_max = y2 - H/2      x_max = x2 - W/2
```

- Use integer division: round `W/2` and `H/2` (1024 → 512, 1536 → 768)
- Round `x1` and `y1` down, `x2` and `y2` up, then subtract the center; the box will only be slightly larger and won't cut off content
- Output must be integers

Example: 1536×1024, cup `[176,224,800,864]` → `[-288,-592,352,32]`

## Output Form

Single-line compact JSON, with field order fixed as `summary`, `items`, `bbox_coord_space`, `bbox_format`; write `abs_centralized` and `yxyx`, **without `width` / `height`**.

```json
{"summary":{"meta":["product campaign"],"canvas":"single","caption":"…","palette":["#F2E8DA","#8A7A66","#3B2E24"]},"items":[{"label":"object","caption":"…","bbox":[-288,-592,352,32],"tags":["ceramic_cup"],"palette":["#F2E8DA"]},{"label":"text","caption":"…","text":"Make poetry out of everyday life.","bbox":[-240,160,-64,640],"palette":["#1F3D2B","#F2E8DA"]}],"bbox_coord_space":"abs_centralized","bbox_format":"yxyx"}
```

Only output the top-left-origin `abs` / `xyxy` version when a "draft / editable version" is needed, keeping `width` / `height`.

## Pre-delivery Checklist

- Every box, when converted back to the top-left origin, still falls within the canvas
- No box covers text that shouldn't be covered
- The main title is noticeably larger than sub-copy, and text color contrasts sufficiently with the background
- All coordinates are integers, and field names and `label` values are within the whitelist
- The single-line JSON parses, and line breaks in `text` are `\n` rather than real newlines

## Relation to This Project

This tool directly produces the "single-line form":

- Page coordinates use the top-left origin `[x1,y1,x2,y2]`; `toMoss()` in `core/manga-doc.mjs` handles conversion to the center origin
- `label` is determined by the type definition (panel → `object`, text → `text`, native items can specify it)
- `tags` / `palette` are written on page items and passed through unchanged at compile time
- `summary` is generated by `buildSummary` in `config/manga.mjs`
