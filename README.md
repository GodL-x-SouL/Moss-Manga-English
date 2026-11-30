# moss-manga-studio

- A workbench for creating generated manga with MOSS Image; an Agent can generate manga and manually adjust the generated content.
- The project has no added dependencies; everything is implemented in vanilla JS, making it easy for an Agent to modify the project.
- The project is still in an exploratory stage; some docs and prompt-editing approaches are entirely the author's own conclusions and may not be ideal. PRs are welcome after hands-on use to make image generation better and more stable. For questions, feature requests, or to share tips, join the group: 1082160486
- Intro video: https://www.bilibili.com/video/BV1UExE6AEoQ

## Features

- **Storyboard as data**: a page is a JSON file; panels, bubbles, and native elements share one `items` array, and coordinates map directly to the image
- **Editable prompts**: shapes, camera/shots, art style, speech-bubble wording, and sentence patterns are all in `config/`; edit the file and it takes effect, no code changes needed
- **Validation on compile**: out-of-bounds, empty descriptions, invalid dimensions, and unrecognized types are reported before rendering
- **Reviewable history**: each render saves a version with a seed and prompt snapshot
- **Editable in the web UI**: drag the layout, change dialogue, adjust opacity, zoom and pan
- **Fixable flaws**: with a separate edit model (such as Qwen Image Edit), change an already-generated image with one sentence (bubble tails, extra hands, blurry dialogue), and save the result as a new version

## Updates

- **2026-10-25** Added support for editing generated manga with **Qwen Image 2.1**: an "Edit" button now sits next to "Generate" in the editor; write a sentence to remove a bubble tail, an extra finger, or blurry dialogue, and the result is saved as a new version; the CLI equivalent is `manga edit`. Editing only does **small fixes that don't change the overall layout**; changing the camera/shot, character, or storyboard still requires a fresh render.

## Quick start

Send `INSTALL.md` to an AI and it will complete installation and configuration by following the process.

You can also start manually:

```bash
node manga.mjs init
```

On Windows, double-click `start.bat` to launch the web UI.

## Directory

```
manga.mjs        Entry point
config/          Config: types, word lists, sentence patterns, workflows, generation parameters
data/            Works: projects, pages, images
core/            Engine: coordinate conversion, compilation, validation, placeholders
scripts/         Command line
web/             Web editor
references/      Format, commands, workflows, manga techniques
INSTALL.md       Installation steps (can be handed to an AI to execute entirely)
AGENTS.md        Entry point: how the project works, document responsibilities, page workflow
```

## Documentation

| What you need | Where to look |
| --- | --- |
| **Entry point**: how the project works, document responsibilities, page workflow | `AGENTS.md` |
| Page JSON, allowed field values, coordinates, dimensions | `references/FORMAT.md` |
| Storyboard layout, prompt writing, text, troubleshooting | `references/TECHNIQUES.md` |
| Hairstyle tag glossary (the anchor for character consistency) | `references/HAIR.md` |
| Adult-oriented pages: composition, positions, **tag glossary** | `references/R18-MANGA.md` |
| Command parameters | `references/CLI.md` |
| ComfyUI workflows and placeholders | `references/WORKFLOW.md` |
| Installation | `INSTALL.md` |
| Official MOSS Layout JSON spec (normally you don't need to read this) | `references/MOSSS_LAYOUT.md` |

## Common commands

```bash
node manga.mjs doctor                 # Check config and ComfyUI connectivity
node manga.mjs project new --name "Rainy Night"
node manga.mjs page new --title "Page 1"
node manga.mjs compile --page 1       # Compile only, no rendering
node manga.mjs render --page 1        # Render
node manga.mjs edit --page 1 --prompt "Delete the tail of the top-left speech bubble"   # Edit (requires an edit workflow configured first)
node manga.mjs serve                  # Web preview
node manga.mjs stop
```

## Requirements

- Node 22 or higher
- A running ComfyUI (default `http://127.0.0.1:8188`)
- A MOSS workflow saved with "Export (API)"
- (Optional) an image editing workflow (Qwen Image Edit, etc.) for editing

## License

MIT
