// Render one page: compile → fill workflow → submit to ComfyUI → fetch image → save version.

import { compilePage } from '../../core/compile.mjs';
import { blocking } from '../../core/validate.mjs';
import { comfyFromSettings } from './comfy.mjs';
import { readWorkflow, buildValues, fillWorkflow, checkWorkflow } from './workflow.mjs';
import { saveImage, addVersion } from './archive.mjs';

export async function prepareRender({ dir, configDir = dir, project, page, config, opts = {} }) {
  const compiled = compilePage(page, project);
  const errors = blocking(compiled.warnings);
  if (errors.length) return { ok: false, error: `This page still has errors: ${errors[0].message}`, warnings: compiled.warnings };

  if (!config.workflow?.name) {
    return {
      ok: false,
      error: 'No workflow configured: send me your ComfyUI "Export (API)" JSON, fix the placeholders, then save it with `manga workflow save`',
      warnings: compiled.warnings,
    };
  }

  let workflow;
  try {
    workflow = await readWorkflow(configDir, config.workflow.name);
  } catch (err) {
    return { ok: false, error: err.message, warnings: compiled.warnings };
  }

  // An edit workflow (with {{image}}) cannot be used for rendering: it has no {{width}}/{{height}}; explain clearly if misconfigured
  const meta = checkWorkflow(workflow.raw);
  if (meta.kind === 'edit') {
    return {
      ok: false,
      error: `Workflow ${workflow.name} is an edit workflow (contains {{image}}) and cannot be used for rendering; use \`manga edit\` for edits`,
      warnings: compiled.warnings,
    };
  }

  // Values: automatic params override everything; user params: project > global
  const auto = buildValues({ page, opts });
  auto.prompt = compiled.json;
  const values = { ...(config.params || {}), ...(project?.params || {}), ...auto };

  let graph;
  try {
    graph = fillWorkflow(workflow.raw, values);
  } catch (err) {
    return { ok: false, error: err.message, warnings: compiled.warnings };
  }

  return { ok: true, graph, values, workflow: workflow.name, compiled, warnings: compiled.warnings };
}

export async function renderPage({ dir, configDir, slug, project, page, config, opts = {}, onProgress }) {
  const prepared = await prepareRender({ dir, configDir, project, page, config, opts });
  if (!prepared.ok) throw Object.assign(new Error(prepared.error), { warnings: prepared.warnings });

  const client = comfyFromSettings(config);
  const result = await client.run(prepared.graph, {
    timeoutMs: Number(opts.timeoutMs) || config.comfy?.timeoutMs || 180000,
    onProgress: (p) => onProgress?.(p),
  });

  const image = result.images[0];
  if (!image) throw new Error('ComfyUI returned no images (the workflow needs a SaveImage-type node)');

  const buffer = await client.view({ filename: image.filename, subfolder: image.subfolder, type: image.type });
  const ext = (image.filename.split('.').pop() || 'png').toLowerCase();
  const stored = await saveImage(dir, slug, buffer, ext);

  const version = await addVersion(dir, slug, {
    page: page.id,
    pageIndex: page.index,
    image: stored.url,
    file: stored.file,
    hash: stored.hash,
    kind: 'render',
    promptJson: prepared.compiled.json,
    seed: prepared.values.seed,
    width: prepared.values.width,
    height: prepared.values.height,
    params: Object.fromEntries(
      Object.entries(prepared.values).filter(([k]) => !['prompt', 'width', 'height'].includes(k))
    ),
    workflow: prepared.workflow,
    comfyPromptId: result.promptId,
    ms: result.ms,
  });

  return { version, image: stored.url, file: stored.file, seed: prepared.values.seed, ms: result.ms, warnings: prepared.warnings };
}
