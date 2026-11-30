// Editing: take a **rendered version** of this page as the reference → upload to ComfyUI → fill the edit workflow → fetch the image → save a new version.
//
// Symmetric with render.mjs: this only knows "file names in config" and "placeholders in the workflow";
// it does not know models, sizes, or steps -- those live in the workflow and code does not override them.

import { createHash } from 'node:crypto';

import { buildEditPrompt } from '../../config/manga.mjs';
import { pageSize } from '../../core/manga-doc.mjs';
import { describeWorkflow } from '../../core/placeholders.mjs';
import { comfyFromSettings } from './comfy.mjs';
import { readWorkflow, fillWorkflow, pickSeed } from './workflow.mjs';
import { getVersions, currentOf, imageBytes, saveImage, addVersion } from './archive.mjs';

/** Three placeholders an edit workflow must provide: reference image + instruction + seed (a fixed seed makes consecutive edits blurry) */
export const EDIT_PARAMS = ['prompt', 'image', 'seed'];

/** The version used as reference: the currently adopted one (rendered or edited) */
export function sourceVersion(store, pageId) {
  const items = (store?.items || []).filter((v) => v.page === pageId);
  if (!items.length) return null;
  const current = currentOf(store, pageId);
  return items.find((v) => v.id === current) || items[items.length - 1];
}

/**
 * The recommended version to use as reference: follow the base chain back to the rendered version.
 * This is only a "suggestion" -- editing on top of an edited image gradually drifts the layout and image quality, so the UI shows a hint,
 * but it is no longer enforced; users can edit from whichever version they want.
 */
export function recommendedVersion(store, pageId) {
  const items = (store?.items || []).filter((v) => v.page === pageId);
  if (!items.length) return null;
  const current = currentOf(store, pageId);
  const picked = items.find((v) => v.id === current) || items[items.length - 1];
  if (picked.kind !== 'edit') return picked;

  const byId = new Map(items.map((v) => [v.id, v]));
  const seen = new Set();
  let base = picked;
  while (base && base.kind === 'edit' && !seen.has(base.id)) {
    seen.add(base.id);
    base = base.base ? byId.get(base.base) : null;
  }
  // Broken base chain (old data has no base): fall back to the earliest rendered version of this page; if there is no rendered version, recommend the current one
  return base && base.kind !== 'edit' ? base : items.find((v) => v.kind !== 'edit') || picked;
}

/** Values submitted to the workflow: user params (project > global), then automatic params on top */
export function buildEditValues({ page, config, project, prompt, seed, image }) {
  const { width, height } = pageSize(page);
  return {
    ...(config?.params || {}),
    ...(project?.params || {}),
    prompt,
    image,
    width,
    height,
    seed: pickSeed(seed),
  };
}

/**
 * Precheck + assembly. Returns {ok, workflow, raw, base, prompt, values}.
 * No network: upload is done by the caller (--dry-run stops after this step).
 */
export async function prepareEdit({ dir, configDir, project, page, config, opts = {} }) {
  const name = String(config?.edit?.name || '').trim();
  if (!name) {
    return {
      ok: false,
      error:
        'No edit workflow configured: take Qwen\'s "Export (API)" JSON, change two places (LoadImage image → {{image}}, the prompt node → {{prompt}}), ' +
        'save it with `manga workflow save xxx.json --name edit.json --no-activate`, then set `manga config set edit.name=edit.json`',
    };
  }

  const store = await getVersions(dir, project.slug);
  const base = sourceVersion(store, page.id);
  if (!base) {
    return { ok: false, error: 'This page has no image yet: click "Generate" in the web UI or use `manga render` to produce one; editing modifies an existing image' };
  }

  const marks = Array.isArray(opts.marks) ? opts.marks : [];
  const prompt = buildEditPrompt({ request: opts.prompt, marks });
  if (!prompt) return { ok: false, error: 'Describe what to change: manga edit --page 3 --prompt "Delete the tail of the top-left speech bubble"' };

  let workflow;
  try {
    workflow = await readWorkflow(configDir, name);
  } catch (err) {
    return { ok: false, error: err.message };
  }

  const desc = describeWorkflow(workflow.raw);
  if (!desc.ok) return { ok: false, error: desc.error };
  const names = new Set(desc.params.map((p) => p.name));
  const missing = EDIT_PARAMS.filter((key) => !names.has(key));
  if (missing.length) {
    return {
      ok: false,
      error: `Edit workflow ${workflow.name} is missing placeholders: ${missing.map((m) => `{{${m}}}`).join(', ')}(three places: LoadImage image, the prompt node, KSampler seed; a fixed seed makes consecutive edits blurry)`,
    };
  }

  const values = buildEditValues({ page, config, project, prompt, seed: opts.seed, image: '' });
  // When the workflow has no {{seed}}, the seed is fixed; recording an unused random number is misleading
  return { ok: true, workflow: workflow.name, raw: workflow.raw, base, prompt, values, marks, seedParam: names.has('seed') };
}

/** Fill the reference image name into the graph (--dry-run uses a placeholder, real submission uses the uploaded path) */
export function fillEdit(prepared, image) {
  return fillWorkflow(prepared.raw, { ...prepared.values, image });
}

export async function editPage({ dir, configDir, slug, project, page, config, opts = {}, onProgress }) {
  const prepared = await prepareEdit({ dir, configDir, project, page, config, opts });
  if (!prepared.ok) throw Object.assign(new Error(prepared.error), { code: 'edit' });

  const client = comfyFromSettings(config);
  // The overlay (image with marks drawn) is supplied by the caller; otherwise use this version's rendered image
  const overlay = Buffer.isBuffer(opts.overlay) && opts.overlay.length ? opts.overlay : null;
  const buffer = overlay || (await imageBytes(dir, slug, prepared.base.file));
  const ext = overlay
    ? String(opts.overlayExt || 'png').toLowerCase()
    : (prepared.base.file.split('.').pop() || 'png').toLowerCase();
  const hash = createHash('sha256').update(buffer).digest('hex').slice(0, 12);
  const image = await client.uploadImage(buffer, `moss_edit_${hash}.${ext}`);
  // Save a copy of the overlay in the archive: if something goes wrong you can see what was marked
  const marksStore = overlay ? await saveImage(dir, slug, overlay, ext) : null;

  const graph = fillEdit(prepared, image);
  const result = await client.run(graph, {
    timeoutMs: Number(opts.timeoutMs) || config.comfy?.timeoutMs || 180000,
    onProgress: (p) => onProgress?.(p),
  });

  const output = result.images[0];
  if (!output) throw new Error('ComfyUI returned no images (the edit workflow needs a save-image node)');

  const bytes = await client.view({ filename: output.filename, subfolder: output.subfolder, type: output.type });
  const outExt = (output.filename.split('.').pop() || 'png').toLowerCase();
  const stored = await saveImage(dir, slug, bytes, outExt);

  const version = await addVersion(dir, slug, {
    page: page.id,
    pageIndex: page.index,
    image: stored.url,
    file: stored.file,
    hash: stored.hash,
    kind: 'edit',
    base: prepared.base.id,
    editPrompt: String(opts.prompt || '').trim(),
    prompt: prepared.prompt,
    ...(prepared.seedParam ? { seed: prepared.values.seed } : {}),
    ...(marksStore ? { overlay: marksStore.url, marks: prepared.marks } : {}),
    workflow: prepared.workflow,
    comfyPromptId: result.promptId,
    ms: result.ms,
  });

  return {
    version,
    image: stored.url,
    file: stored.file,
    base: prepared.base.id,
    prompt: prepared.prompt,
    ms: result.ms,
  };
}
