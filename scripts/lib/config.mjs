// Global config: ComfyUI URL, current workflow, page-level defaults, arbitrary workflow params.
//
// Fixed location (default ~/.moss-manga, overridable with MOSS_CONFIG); workflows also live under the config root.
// The archive (projects/images/state/journal) is a separate tree, defaulting to <config root>/archive.

import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { now } from '../../core/manga-doc.mjs';

// Repo root = workspace root: this file is at <root>/scripts/lib/, three levels up is root
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const DEFAULT_CONFIG_DIR = join(ROOT, 'config');

export function resolveConfigDir(dir) {
  const picked = dir || process.env.MOSS_CONFIG || DEFAULT_CONFIG_DIR;
  return resolve(picked);
}

export function resolveArchiveDir(config, override) {
  if (override) return resolve(override);
  if (process.env.MOSS_ARCHIVE) return resolve(process.env.MOSS_ARCHIVE);
  if (config?.archive) return resolve(config.archive);
  return join(ROOT, 'data');
}

export function defaultConfig() {
  return {
    version: 4,
    archive: '',
    comfy: { url: 'http://127.0.0.1:8188', timeoutMs: 180000 },
    // Two workflows: workflow renders, edit edits (img2img); independent, either can run without the other
    workflow: { name: '' },
    edit: { name: '' },
    // Page-level defaults: inherited when creating projects/pages
    defaults: { canvas: [1088, 1920], style: 'mono', vertical: true },
    // Workflow params: keys are placeholder names, values are user-supplied (no whitelist in code)
    params: {},
    createdAt: now(),
  };
}

export const configPath = (configDir) => join(configDir, 'config.json');
export const workflowsDir = (configDir) => join(configDir, 'workflows');

/** Strip BOM: JSON saved on Windows often has a BOM, which makes JSON.parse fail */
export function stripBom(text) {
  return typeof text === 'string' && text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export async function readJson(file, fallback = null) {
  try {
    return JSON.parse(stripBom(await readFile(file, 'utf8')));
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    throw err;
  }
}

export async function writeJson(file, value) {
  await mkdir(resolve(file, '..'), { recursive: true });
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(tmp, file);
}

export async function ensureConfig(configDir) {
  await mkdir(workflowsDir(configDir), { recursive: true });
  if (!(await readJson(configPath(configDir), null))) await writeJson(configPath(configDir), defaultConfig());
  return configDir;
}

export async function readConfig(configDir) {
  const saved = (await readJson(configPath(configDir), null)) || {};
  const base = defaultConfig();

  const defaults = { ...base.defaults, ...(saved.defaults || {}) };
  const params = { ...(saved.params || {}) };
  // Migration: v3 and earlier put generation params in defaults; they now live in params
  for (const key of ['ckpt', 'steps', 'cfg', 'sampler', 'scheduler', 'denoise', 'negative', 'lora', 'seed']) {
    const value = defaults[key];
    if (value !== undefined && value !== '' && params[key] === undefined) params[key] = value;
    delete defaults[key];
  }

  return {
    ...base,
    ...saved,
    defaults,
    params,
    comfy: { ...base.comfy, ...(saved.comfy || {}) },
    workflow: { ...base.workflow, ...(saved.workflow || {}) },
    edit: { ...base.edit, ...(saved.edit || {}) },
  };
}

export async function writeConfig(configDir, patch = {}) {
  const current = await readConfig(configDir);
  const next = {
    ...current,
    ...patch,
    defaults: { ...current.defaults, ...(patch.defaults || {}) },
    params: { ...current.params, ...(patch.params || {}) },
    comfy: { ...current.comfy, ...(patch.comfy || {}) },
    workflow: { ...current.workflow, ...(patch.workflow || {}) },
    edit: { ...current.edit, ...(patch.edit || {}) },
  };
  await writeJson(configPath(configDir), next);
  return next;
}

export function getPath(object, path) {
  return path.split('.').reduce((acc, key) => (acc == null ? acc : acc[key]), object);
}

export function setPath(object, path, value) {
  const keys = path.split('.');
  const clone = JSON.parse(JSON.stringify(object));
  let cursor = clone;
  for (const key of keys.slice(0, -1)) {
    if (typeof cursor[key] !== 'object' || cursor[key] === null) cursor[key] = {};
    cursor = cursor[key];
  }
  cursor[keys[keys.length - 1]] = value;
  return clone;
}
