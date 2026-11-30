// Workflow placeholder engine. Syntax: {{name}} or {{name:default}}
//
// No whitelist: whatever name appears in the workflow is a parameter.
// Defaults are written inside the placeholder ({{steps:30}}); when the workflow is saved they are copied into config.params;
// at render time the value priority is: project params > global params > placeholder default.

const TOKEN = /\{\{\s*([a-zA-Z0-9_.-]+)(?::([^}]*))?\s*\}\}/g;
const EXACT = /^\s*\{\{\s*([a-zA-Z0-9_.-]+)(?::([^}]*))?\s*\}\}\s*$/;

export class MissingParam extends Error {
  constructor(name) {
    super(`Workflow is missing parameter: ${name}`);
    this.name = 'MissingParam';
    this.param = name;
  }
}

/** Infer a default's type from its literal: 30 → number, true → boolean, otherwise → string */
export function parseDefault(raw) {
  if (raw === undefined) return undefined;
  const text = String(raw).trim();
  if (text === '') return '';
  if (/^-?\d+$/.test(text)) return Number(text);
  if (/^-?\d+\.\d+$/.test(text)) return Number(text);
  if (/^(true|false)$/i.test(text)) return text.toLowerCase() === 'true';
  return text;
}

/** Scan all placeholders: name, number of occurrences, default value */
export function scanTokens(raw) {
  const text = typeof raw === 'string' ? raw : JSON.stringify(raw);
  const found = new Map();
  const re = new RegExp(TOKEN.source, 'g');
  let m;
  while ((m = re.exec(text))) {
    const name = m[1];
    const entry = found.get(name) || { name, count: 0, defaultValue: undefined, hasDefault: false };
    entry.count += 1;
    if (m[2] !== undefined) {
      entry.defaultValue = parseDefault(m[2]);
      entry.hasDefault = true;
    }
    found.set(name, entry);
  }
  return [...found.values()];
}

/** Guess the type from the name only, to decide the form control when there is no default */
export function inferType(name, defaultValue) {
  if (defaultValue !== undefined) {
    if (typeof defaultValue === 'number') return 'number';
    if (typeof defaultValue === 'boolean') return 'boolean';
  }
  const key = String(name).toLowerCase();
  if (/(steps|cfg|width|height|seed|denoise|strength|scale|weight|batch|count|index|fps|frames|length)/.test(key)) return 'number';
  if (/^(is_|use_|enable|enabled)/.test(key)) return 'boolean';
  return 'string';
}

export function describeWorkflow(raw) {
  let graph;
  try {
    graph = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch (err) {
    return { ok: false, error: `Failed to parse workflow JSON: ${err.message}`, params: [] };
  }
  if (!graph || typeof graph !== 'object' || Array.isArray(graph)) {
    return { ok: false, error: 'Workflow must be in API format ({node id: {class_type, inputs}})', params: [] };
  }
  const nodes = Object.entries(graph);
  if (!nodes.length) return { ok: false, error: 'The workflow has no nodes', params: [] };
  const bad = nodes.find(([, n]) => !n || !n.class_type);
  if (bad) return { ok: false, error: `Node ${bad[0]} is missing class_type; it may not be in API format`, params: [] };

  const params = scanTokens(graph).map((t) => ({
    name: t.name,
    count: t.count,
    hasDefault: t.hasDefault,
    defaultValue: t.defaultValue,
    type: inferType(t.name, t.defaultValue),
  }));
  return { ok: true, params, nodeCount: nodes.length };
}

/** Extract defaults from params (used when saving a workflow) */
export function collectDefaults(raw) {
  const desc = describeWorkflow(raw);
  if (!desc.ok) return {};
  const out = {};
  for (const p of desc.params) if (p.hasDefault) out[p.name] = p.defaultValue;
  return out;
}

export function fillGraph(value, values, path = '') {
  if (typeof value === 'string') return fillString(value, values);
  if (Array.isArray(value)) return value.map((v, i) => fillGraph(v, values, `${path}[${i}]`));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = fillGraph(v, values, path ? `${path}.${k}` : k);
    return out;
  }
  return value;
}

function pick(name, values, fallback) {
  if (values && name in values && values[name] !== undefined) return values[name];
  if (fallback !== undefined) return fallback;
  throw new MissingParam(name);
}

function fillString(str, values) {
  const exact = str.match(EXACT);
  if (exact) return pick(exact[1], values, parseDefault(exact[2]));

  const re = new RegExp(TOKEN.source, 'g');
  return str.replace(re, (_, name, dflt) => String(pick(name, values, parseDefault(dflt))));
}

export function missingParams(raw, values) {
  return scanTokens(raw)
    .filter((t) => !t.hasDefault)
    .map((t) => t.name)
    .filter((name) => !(name in (values || {})) || values[name] === undefined);
}
