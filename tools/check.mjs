// Self-check: syntax + dialect config.
//   node tools/check.mjs

import { readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

import { PAGE, TYPES, EDIT, buildEditPrompt } from '../config/manga.mjs';

const run = promisify(execFile);
const ROOT = resolve(process.cwd());
const SKIP = new Set(['node_modules', 'data', 'web/vendor', '.git']);

async function* walk(dir, rel = '') {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const relPath = rel ? `${rel}/${entry.name}` : entry.name;
    if (SKIP.has(entry.name) || SKIP.has(relPath)) continue;
    if (entry.isDirectory()) yield* walk(join(dir, entry.name), relPath);
    else if (entry.name.endsWith('.mjs')) yield join(dir, entry.name);
  }
}

let failed = 0;
let checked = 0;
for await (const file of walk(ROOT)) {
  checked += 1;
  try {
    await run(process.execPath, ['--check', file]);
  } catch (err) {
    failed += 1;
    console.error(`✗ ${file.replace(ROOT + '\\', '')}`);
    console.error(String(err.stderr || err.message).split('\n').slice(0, 4).join('\n'));
  }
}
console.log(failed ? `\n${failed} / ${checked} files have syntax errors` : `\n${checked} files have valid syntax`);

// Dialect config: enums must have options, values must be unique, and default must be one of the options
const problems = [];
const FIELD_TYPES = new Set(['text', 'longtext', 'number', 'enum', 'bool', 'tags', 'palette']);

function checkFields(fields, where) {
  const keys = new Set();
  for (const field of fields || []) {
    const at = `${where} field ${field.key || '?'}`;
    if (!field.key) problems.push(`${at}: missing key`);
    else if (keys.has(field.key)) problems.push(`${at}: duplicate key`);
    keys.add(field.key);
    if (!field.label) problems.push(`${at}: missing label`);
    if (!FIELD_TYPES.has(field.type)) problems.push(`${at}: unknown type "${field.type}"`);

    if (field.type !== 'enum') continue;
    // options can be an array, or (ctx) => array (dynamic options like characters and variants)
    if (typeof field.options === 'function') {
      try {
        const sample = field.options({});
        if (!Array.isArray(sample)) problems.push(`${at}: options() must return an array`);
      } catch (err) {
        problems.push(`${at}: options() threw ${err.message}`);
      }
      continue;
    }
    if (!Array.isArray(field.options) || !field.options.length) {
      problems.push(`${at}: enum must provide an options array`);
      continue;
    }
    const values = new Set();
    for (const option of field.options) {
      if (!option || option.value === undefined) problems.push(`${at}: option missing value`);
      else if (values.has(option.value)) problems.push(`${at}: duplicate option "${option.value}"`);
      else values.add(option.value);
    }
    if (field.default !== undefined && !values.has(field.default)) {
      problems.push(`${at}: default "${field.default}" not in options`);
    }
  }
}

checkFields(PAGE, 'Page');
const typeKeys = new Set();
for (const type of TYPES || []) {
  if (!type.key) problems.push(`Type ${type.label || '?'}: missing key`);
  else if (typeKeys.has(type.key)) problems.push(`Type ${type.key}: duplicate key`);
  typeKeys.add(type.key);
  if (typeof type.compile !== 'function') problems.push(`Type ${type.key}: missing compile()`);
  checkFields(type.fields, `Type ${type.key}`);
}

// Edit dialect: the wrapper must keep {request}, otherwise everyone's instructions get swallowed
if (!String(EDIT?.wrapper || '').includes('{request}')) problems.push('Edit: EDIT.wrapper is missing {request}');
if (!buildEditPrompt({ request: 'Change this' })) problems.push('Edit: buildEditPrompt returned empty');

for (const problem of problems) console.error(`✗ ${problem}`);

const enumCount = [...PAGE, ...TYPES.flatMap((type) => type.fields || [])].filter((field) => field.type === 'enum').length;
if (!problems.length) {
  console.log(`Config: ${PAGE.length} page fields, ${TYPES.length} types, ${enumCount} enum fields`);
}
failed += problems.length;

process.exitCode = failed ? 1 : 0;
