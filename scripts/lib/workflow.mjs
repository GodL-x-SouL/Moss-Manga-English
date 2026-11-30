// Workflow file management: read/write, validation, parameter list.
//
// Params are determined entirely by placeholders; no specific names are hard-coded here.
// Workflows live in <config root>/workflows/, independent of the archive; no built-in templates, no fallback.

import { readFile, readdir, mkdir, writeFile, access } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { describeWorkflow, fillGraph, MissingParam, collectDefaults } from '../../core/placeholders.mjs';
import { workflowsDir, stripBom } from './config.mjs';

const exists = async (file) => {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
};

export async function listWorkflows(configDir) {
  const dir = workflowsDir(configDir);
  let files = [];
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith('.json'));
  } catch {
    return [];
  }
  const out = [];
  for (const file of files) {
    const raw = await readFile(join(dir, file), 'utf8');
    const desc = describeWorkflow(stripBom(raw));
    out.push({
      name: file,
      source: 'config',
      ok: desc.ok,
      error: desc.error || '',
      params: desc.params || [],
      nodeCount: desc.nodeCount || 0,
    });
  }
  return out;
}

export async function readWorkflow(configDir, name) {
  const safe = basename(String(name || ''));
  if (!safe) throw new Error('No workflow configured yet: import one with `manga workflow save <your API JSON>`');
  const file = join(workflowsDir(configDir), safe);
  if (!(await exists(file))) {
    const available = (await listWorkflows(configDir)).map((w) => w.name);
    throw new Error(
      `Workflow ${safe} not found (looked at ${file})` + (available.length ? `; available: ${available.join(', ')}` : '; no workflows in the config root yet')
    );
  }
  return { name: safe, raw: await readFile(file, 'utf8'), file };
}

/** Validation: rendering needs prompt/width/height, editing (with {{image}}) needs prompt/image/seed */
export function checkWorkflow(raw) {
  const desc = describeWorkflow(stripBom(String(raw)));
  if (!desc.ok) return { ok: false, kind: '', error: desc.error, nodeCount: 0, params: [], missing: [], warnings: [] };

  const names = new Set(desc.params.map((p) => p.name));

  // {{image}} = img2img (edit) workflow: canvas size is up to the workflow, but **the seed must be changeable**
  // (a fixed seed → every edit re-edits the same seed and the output gets blurry; must block at import)
  if (names.has('image')) {
    const missing = ['prompt', 'image', 'seed'].filter((key) => !names.has(key));
    const warnings = [];
    if (missing.includes('seed')) {
      warnings.push('No {{seed}}: the seed is fixed, consecutive edits reuse the same seed and the output becomes visibly blurry');
    }
    return { ok: missing.length === 0, kind: 'edit', error: '', nodeCount: desc.nodeCount, params: desc.params, missing, warnings };
  }

  const missing = ['prompt', 'width', 'height'].filter((key) => !names.has(key));
  const warnings = [];
  if (missing.includes('prompt')) warnings.push('No {{prompt}}: generated images will not have panel layout');
  if (missing.includes('width')) warnings.push('No {{width}}: width is fixed, canvas cannot be changed');
  if (missing.includes('height')) warnings.push('No {{height}}: height is fixed, canvas cannot be changed');
  if (!names.has('seed')) warnings.push('No {{seed}}: cannot record the seed');

  return { ok: missing.length === 0, kind: 'render', error: '', nodeCount: desc.nodeCount, params: desc.params, missing, warnings };
}

/** Save a workflow and copy out default values from placeholders (caller writes them into config.params) */
export async function saveWorkflow(configDir, source, name = 'default.json') {
  const rawText =
    typeof source === 'string' && source.trim().startsWith('{') ? source : await readFile(resolve(String(source)), 'utf8');
  const raw = stripBom(rawText).trim();
  const desc = describeWorkflow(raw);
  if (!desc.ok) throw new Error(desc.error);

  const safe = basename(String(name).endsWith('.json') ? name : `${name}.json`);
  const dir = workflowsDir(configDir);
  await mkdir(dir, { recursive: true });
  const text = `${raw}\n`;
  await writeFile(join(dir, safe), text, 'utf8');
  return { name: safe, ...checkWorkflow(text), raw: text, desc, defaults: collectDefaults(text) };
}

/** Automatic params: always filled by code, never shown in forms */
export const AUTO_PARAMS = ['prompt', 'width', 'height', 'seed', 'image'];

/** Assemble only automatic params; caller merges user params from config.params / project.params */
export function buildValues({ page, opts = {} }) {
  const [width, height] = page.size;
  return { prompt: '', width, height, seed: pickSeed(opts.seed) };
}

/** Random when not given, so consecutive renders of the same page vary */
export function pickSeed(value) {
  if (value === '' || value === undefined || value === null) return Math.floor(Math.random() * 2 ** 31);
  const n = Number(value);
  if (Number.isFinite(n) && n >= 0) return n;
  return Math.floor(Math.random() * 2 ** 31);
}

export function fillWorkflow(raw, values) {
  let graph;
  try {
    graph = JSON.parse(stripBom(String(raw)));
  } catch (err) {
    throw new Error(`Failed to parse workflow JSON: ${err.message}`);
  }
  try {
    return fillGraph(graph, values);
  } catch (err) {
    if (err instanceof MissingParam) {
      throw new Error(`Workflow needs param {{${err.param}}} but has no value and no default. Provide it with \`manga config set params.${err.param}=value\`.`);
    }
    throw err;
  }
}
