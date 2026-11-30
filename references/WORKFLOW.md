# Workflow Integration

Workflows are **global configuration**: they live in `config/workflows/` (default `config//workflows`), independent of the archive. Switching archives or projects doesn't require re-importing.

## Process: The AI Edits the File, the Script Only Validates

The user gives you the **complete** API JSON exported from ComfyUI, untouched. You (the AI) do the rest:

**1. Ask for the paths first**

```bash
manga workflow path --json
```

```json
{ "configDir": "C:\\Users\\me\\.moss-manga", "workflowsDir": "C:\\Users\\me\\.moss-manga\\workflows", "current": "default.json", "archive": "...\\archive" }
```

**2. Understand this JSON**

Workflows can be complex: multiple text encoders, prompt concatenation, ControlNet, custom nodes. You need to inspect it yourself:

- Which node's text input is the **positive** prompt (usually the `CLIPTextEncode` connected to the sampler's `positive`)
- Which latent node's `width` / `height` is the canvas size
- Which other parameters are worth exposing (`seed`, `steps`, `cfg`, `sampler_name`, checkpoint, LoRA)

**Don't copy the node numbers from the example**; judge by the actual `class_type` and connections.

**3. Generate the complete new file**

Change only those values; keep everything else as-is (connections like `["1", 0]` must never be touched):

```jsonc
{
  "1": { "class_type": "CheckpointLoaderSimple", "inputs": { "ckpt_name": "moss_v1.safetensors" } },
  "2": { "class_type": "CLIPTextEncode", "inputs": { "text": "{{prompt}}", "clip": ["1", 1] } },
  "4": { "class_type": "EmptyLatentImage", "inputs": { "width": "{{width}}", "height": "{{height}}", "batch_size": 1 } },
  "5": { "class_type": "KSampler", "inputs": { "seed": "{{seed}}", "positive": ["2", 0], "negative": ["3", 0] } }
}
```

**4. Save and Validate**

```bash
manga workflow save /tmp/moss-api.json --name default.json
manga workflow check
```

```
default.json: 7 nodes
Placeholders: {{prompt}} {{width}} {{height}} {{seed}}
Ready to render.
```

When `{{prompt}}` / `{{width}}` / `{{height}}` are missing, `check` will list them and `doctor` will flag them as a problem—go back and fix the file, don't work around it.

## Two Formats

| Form       | Looks like                                              | Usable?                    |
| ---------- | ------------------------------------------------------- | -------------------------- |
| UI format  | `{ "nodes": [...], "links": [...] }`                    | ❌ Ask the user to re-export |
| API format | `{ "6": { "class_type": "...", "inputs": {...} } }`      | ✅                          |

In ComfyUI use **Workflow → Export (API)**.

## Placeholder Syntax

If you misjudged the position of a field, you can also write it by hand. Rules:

- If a string is **entirely** a placeholder → keep the original type (`{{seed}}` is a number)
- If embedded in text → convert to string concatenation (`"{{width}}x{{height}}"`)
- Providing unused placeholders is fine; using an unprovided one throws an error and lists the known parameters
- **Connection values can't be changed**: `"clip": ["1", 1]` means "the 1st output of node 1", not text

## Where Parameters Come From

**There is no parameter whitelist.** Whatever placeholder you write in the workflow is a parameter.

**Four filled in automatically by the code** (don't put them in the form or configure them):

| Placeholder       | Source                                                                      |
| ----------------- | --------------------------------------------------------------------------- |
| `{{prompt}}`      | Render: the Moss Layout JSON compiled from the page; edit: the wrapped modification instruction |
| `{{width}}` `{{height}}` | Page size (used for rendering; also filled in if written in an edit workflow) |
| `{{seed}}`        | Random each time (fixed only with `--seed 42`)                               |
| `{{image}}`       | Edit: the path of the reference image uploaded to ComfyUI `input/moss/`      |

**Everything else is filled in by the user**, written as the placeholder's default value:

```jsonc
"steps": "{{steps:30}}",
"cfg": "{{cfg:6.5}}",
"sampler_name": "{{sampler:dpmpp_2m}}",
"lora_data": "{{lora_data:<lora:moss\\khn:0.8>}}"
```

- Syntax `{{name:default}}`, split only on the **first `:`**, so colons inside lora strings are unaffected
- Default value type is inferred from the literal: `30` → number, `true` → boolean, everything else → string
- `workflow save` copies defaults into `config.params`, so the config carries a readable set of defaults
- Value priority: **project params > global params > placeholder default**
- You can omit the default (`{{steps}}`), but then someone must supply a value or it errors

Changing values:

```bash
manga config set params.steps=24 'params.lora_data=<lora:moss\khn:0.9>'
```
## Error Reference

| Error                                                   | Cause                                                     | Fix                                                      |
| ------------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------- |
| `Can't connect to ComfyUI`                              | Wrong address, ComfyUI not running, port isn't 8188        | Run `doctor` first and confirm the URL                    |
| `Workflow node error: ...`                              | Missing custom nodes, model files absent, unsupported enum values | Manually run the same workflow once in ComfyUI     |
| `Workflow has an unprovided placeholder {{x}}`          | A placeholder is in the graph but has no corresponding value | Change it to an existing parameter name, or delete the placeholder |
| `Parameter {{ckpt}} is required but has no value or default` | The workflow needs a ckpt but nobody filled it in     | `manga config set params.ckpt=<filename>`                |
| `This page still has errors: ...`                       | Page content fails validation                             | `manga compile --page N` to see which one                 |
| `Timed out waiting for the render result`               | Image too large / too many steps                          | Increase `comfy.timeoutMs`, or lower `--steps`           |
| `Edit workflow edit.json is missing placeholder: {{image}}` | The edit workflow's LoadImage wasn't replaced         | Change `image` to `{{image}}`, then `workflow check --name edit.json` |
| `This page has no image yet`                            | Editing requires an existing image as reference           | Run `manga render --page N` first                        |
| `Workflow xxx is an edit workflow (contains {{image}})` | edit.json was configured as a render workflow             | `config set workflow.name=default.json`                   |

## Switching Workflows

```bash
manga workflow save /path/to/new-moss.json --name default.json
manga workflow check
```

A file with the same name is overwritten directly; there's no need to delete the old one first. `save` automatically sets it as the current workflow.

## Edit Workflows

Rendering and editing use **two separate** workflows that don't affect each other:

| Purpose                              | Config key     | Placeholders                                    |
| ------------------------------------ | -------------- | ----------------------------------------------- |
| Rendering (MOSS)                     | `workflow.name` | `{{prompt}}` `{{width}}` `{{height}}` (+ any parameters) |
| Editing (Qwen Image Edit or similar) | `edit.name`    | `{{prompt}}` `{{image}}` `{{seed}}`              |

The edit workflow comes from an editing workflow tuned in ComfyUI; **after Export (API), change only three places**:

- `LoadImage`'s `image` → `{{image}}`
- The prompt string node (usually `PrimitiveStringMultiline`'s `value`) → `{{prompt}}`
- `KSampler`'s `seed` → `{{seed}}`

**The third one is not optional**: when the seed is hardcoded, every edit reuses the same seed, and even if `manga edit` generates a random seed there's nowhere to put it;
on the second and third consecutive edits it keeps using the previous seed, and the output visibly becomes blurry. `workflow check` will flag a missing `{{seed}}` as invalid.

Everything else stays as-is: model, LoRA, dimensions, steps, sampler, upscaling, and save nodes are untouched—the edit's framing and quality are determined by this workflow; the code doesn't override them.

```bash
manga workflow save ./qwen-edit.api.json --name edit.json --no-activate
manga config set edit.name=edit.json
manga workflow check --name edit.json
```

`--no-activate` can't be omitted: without it, the render workflow would also be switched to this one. When `check` sees `{{image}}` it validates as an edit workflow (requiring prompt / image / seed), so it won't complain about missing `{{width}}` / `{{height}}`.

On submission, `manga edit`: reads the image of the page's current version → `POST /upload/image` to `input/moss/` → fills the return value into `{{image}}` → submits → fetches the image → saves it as a new version. The seed is random by default (fixed only with `--seed`).

`{{image}}` **should not** appear in a render workflow: if it does, `render` immediately errors saying it's an edit workflow, to avoid feeding a full-page image into it.
