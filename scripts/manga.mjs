#!/usr/bin/env node
// moss-manga CLI -- the single entry point for Agents to operate the manga archive.
//
//   node scripts/manga.mjs doctor
//   node scripts/manga.mjs page show --page 1 --summary
//
// All commands support --json, which emits stable structured results; by default they emit compact text for humans.

import { spawn } from 'node:child_process';
import { readFile, writeFile, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ROOT,
  resolveConfigDir,
  resolveArchiveDir,
  ensureConfig,
  readConfig,
  writeConfig,
  getPath,
  setPath,
} from './lib/config.mjs';
import {
  ensureArchive,
  readState,
  listProjects,
  getProject,
  createProject,
  saveProject,
  removeProject,
  listPages,
  getPage,
  savePage,
  createPage,
  removePage,
  changes,
  ack,
  currentRev,
  readJournal,
} from './lib/archive.mjs';
import { listWorkflows, readWorkflow, saveWorkflow, checkWorkflow } from './lib/workflow.mjs';
import { ComfyClient } from './lib/comfy.mjs';
import { prepareRender, renderPage } from './lib/render.mjs';
import { prepareEdit, fillEdit, editPage } from './lib/edit.mjs';
import { createReporter } from './lib/reporter.mjs';
import { checkUpdate, describeUpdate } from './lib/update.mjs';
import { compilePage } from '../core/compile.mjs';
import { diffPage, describeOp } from './lib/diff.mjs';
import { createItem } from '../core/manga-doc.mjs';
import { normalizeCharacters, normalizeVariants, variantsOf, cleanCharacterId } from '../core/characters.mjs';
import { pageOutline, projectOutline, warningsText, table, diffText } from './lib/format.mjs';

const HERE = import.meta.dirname;
const SERVER = resolve(HERE, '..', 'server.mjs');
// The version is written only once in package.json: the update check compares it with the remote package.json
const VERSION = (() => {
  try {
    return JSON.parse(readFileSync(join(HERE, '..', 'package.json'), 'utf8')).version || '0.0.0';
  } catch {
    return '0.0.0';
  }
})();

// ---------------------------------------------------------------- Argument parsing

function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const body = arg.slice(2);
    const eq = body.indexOf('=');
    if (eq >= 0) {
      flags[body.slice(0, eq)] = body.slice(eq + 1);
    } else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) {
      flags[body] = argv[i + 1];
      i += 1;
    } else {
      flags[body] = true;
    }
  }
  return { positional, flags };
}

const { positional, flags } = parseArgs(process.argv.slice(2));
const command = positional[0] || 'help';
const JSON_MODE = Boolean(flags.json);
const CONFIG_DIR = resolveConfigDir(flags.config);
const CONFIG = await readConfig(CONFIG_DIR);
const DIR = resolveArchiveDir(CONFIG, flags.dir || flags.archive);

function out(payload, human) {
  if (JSON_MODE) {
    process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
  } else {
    process.stdout.write(`${human ?? ''}\n`);
  }
}

function fail(message, code = 'error') {
  if (JSON_MODE) process.stdout.write(`${JSON.stringify({ ok: false, code, error: message }, null, 2)}\n`);
  else process.stderr.write(`Error: ${message}\n`);
  process.exit(1);
}

// ---------------------------------------------------------------- Common resolution

async function needProject() {
  if (flags.project) {
    const project = await getProject(DIR, String(flags.project));
    if (!project) fail(`Project not found: ${flags.project}`);
    return project;
  }
  const projects = await listProjects(DIR);
  if (projects.length === 1) return projects[0];
  if (!projects.length) fail('No projects yet; create one with `manga project new --name "Name"`');
  fail(`Multiple projects; specify one with --project: ${projects.map((p) => p.slug).join(', ')}`);
}

async function needPage(project) {
  const ref = flags.page;
  if (ref === undefined) fail('Missing --page (page number, starting at 1)');
  const page = await getPage(DIR, project.slug, ref);
  if (!page) {
    const pages = await listPages(DIR, project.slug);
    fail(`Page ${ref} not found (available: ${pages.map((p) => p.index).join(', ') || 'none'})`);
  }
  return page;
}

// ---------------------------------------------------------------- Commands

async function cmdDoctor() {
  const configExists = existsSync(join(CONFIG_DIR, 'config.json'));
  const archiveExists = existsSync(join(DIR, 'state.json'));
  const result = {
    ok: true,
    configured: false,
    configDir: CONFIG_DIR,
    archive: DIR,
    archiveExists,
    version: VERSION,
    comfy: { url: '', reachable: false, version: '', checkpoints: 0, loras: 0 },
    workflow: { name: '', ok: false, params: [], error: '' },
    edit: { name: '', ok: false, params: [], missing: [] },
    ckpt: '',
    projects: 0,
    update: null,
    problems: [],
  };

  if (!configExists) {
    result.problems.push('Not initialized: run `manga init` first');
    out(
      result,
      ['Not initialized', `Config root: ${CONFIG_DIR}`, `Archive: ${DIR}`, 'Next: manga init --comfy http://127.0.0.1:8188'].join('\n')
    );
    return;
  }

  const config = await readConfig(CONFIG_DIR);
  result.comfy.url = config.comfy.url;
  result.ckpt = (config.params && config.params.ckpt) || '';
  result.workflow.name = config.workflow.name;

  const client = new ComfyClient({ url: config.comfy.url });
  let checkpoints = [];
  try {
    const stats = await client.stats();
    const info = await client.objectInfo();
    result.comfy.reachable = true;
    result.comfy.version = stats.system?.comfyui_version || '';
    checkpoints = info.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0] || [];
    result.comfy.checkpoints = checkpoints.length;
    result.comfy.loras = info.LoraLoader?.input?.required?.lora_name?.[0]?.length || 0;
  } catch (err) {
    result.comfy.error = err.message;
    result.problems.push(`Cannot reach ComfyUI: ${err.message}`);
  }

  let checked = null;
  try {
    const workflows = await listWorkflows(CONFIG_DIR);
    if (!config.workflow.name) {
      result.problems.push('No workflow configured: send me your "Export (API)" JSON, fix it, then save it with `manga workflow save`');
    } else {
      const wf = await readWorkflow(CONFIG_DIR, config.workflow.name).catch((err) => {
        result.problems.push(err.message);
        return null;
      });
      if (wf) {
        checked = checkWorkflow(wf.raw);
        result.workflow = {
          name: wf.name,
          ok: checked.ok,
          params: checked.params.map((p) => p.name),
          error: checked.error || '',
        };
        if (checked.error) result.problems.push(`Failed to parse workflow: ${checked.error}`);
        else if (!checked.ok) result.problems.push(`Workflow missing placeholders: ${checked.missing.map((m) => `{{${m}}}`).join(', ')} (manga workflow check)`);
      }
    }
    // Only require it when the workflow actually uses ckpt
    if (checked?.params?.some((p) => p.name === 'ckpt')) {
    if (!result.ckpt) result.problems.push('This workflow uses {{ckpt}} but it is not set: manga config set params.ckpt=<filename>');
      else if (checkpoints.length && !checkpoints.includes(result.ckpt)) result.problems.push(`ckpt "${result.ckpt}" not found in ComfyUI`);
    }
  } catch (err) {
    result.problems.push(`Failed to read workflow: ${err.message}`);
  }

  // The edit workflow is optional: no check if unconfigured; if configured but missing the file / placeholders, it is a problem
  if (config.edit?.name) {
    try {
      const wf = await readWorkflow(CONFIG_DIR, config.edit.name);
      const checkedEdit = checkWorkflow(wf.raw);
      const names = new Set(checkedEdit.params.map((p) => p.name));
      const missing = ['prompt', 'image', 'seed'].filter((key) => !names.has(key));
      result.edit = { name: wf.name, ok: !checkedEdit.error && !missing.length, params: checkedEdit.params.map((p) => p.name), missing };
      if (checkedEdit.error) result.problems.push(`Failed to parse edit workflow: ${checkedEdit.error}`);
      else if (missing.length) {
        result.problems.push(
          `Edit workflow missing placeholders: ${missing.map((m) => `{{${m}}}`).join(', ')} (three places: LoadImage image, the prompt node, KSampler seed)`
        );
      }
    } catch (err) {
      result.problems.push(`Edit workflow: ${err.message}`);
    }
  }

  const projects = await listProjects(DIR).catch(() => []);
  result.projects = projects.length;
  if (!archiveExists) result.problems.push(`Archive not created: ${DIR} (running manga init creates it automatically)`);
  result.configured = result.comfy.reachable && Boolean(result.workflow.name) && result.workflow.ok && result.problems.length === 0;

  // Check for a new version: fetch the remote package.json and compare with the local version.
  // If unreachable, just skip: not a problem, exit code unchanged; the update itself is left to humans and agents (AGENTS.md "8. Updating").
  const update = await checkUpdate({
    root: ROOT,
    current: VERSION,
    url: config.update?.url,
    skip: Boolean(flags['no-update']),
    fresh: Boolean(flags.fresh),
    timeoutMs: config.update?.timeoutMs,
  });
  result.update = update;

  out(
    result,
    [
      `Config root: ${CONFIG_DIR}`,
      `Archive: ${DIR}`,
      `ComfyUI: ${config.comfy.url} ${result.comfy.reachable ? `✓ ${result.comfy.version}` : '✗ unreachable'}`,
      `Workflow: ${result.workflow.name || '(not set)'} ${result.workflow.ok ? `✓ ${result.workflow.params.length} params` : '✗'}`,
      `Edit: ${config.edit?.name ? `${result.edit.name} ${result.edit.ok ? '✓' : '✗ missing placeholders'}` : '(not configured, no edit button in the web UI)'}`,
      `Checkpoint: ${result.ckpt || '(not needed)'}`,
      `Projects: ${projects.length}`,
      ...describeUpdate(update, { version: VERSION }),
      result.configured ? 'Status: configured, ready to draw' : `Status: ${result.problems.length} problems`,
      ...result.problems.map((p) => `  - ${p}`),
    ].join('\n')
  );
}

async function cmdInit() {
  await ensureConfig(CONFIG_DIR);
  await ensureArchive(DIR);
  const patch = {};
  if (flags.archive) patch.archive = resolve(String(flags.archive));
  if (flags.comfy) patch.comfy = { url: String(flags.comfy) };
  if (flags.ckpt) patch.defaults = { ckpt: String(flags.ckpt) };
  if (flags.workflow) {
    const saved = await saveWorkflow(CONFIG_DIR, String(flags.workflow), 'default.json');
    patch.workflow = { name: saved.name };
  }
  const config = Object.keys(patch).length ? await writeConfig(CONFIG_DIR, patch) : await readConfig(CONFIG_DIR);
  out(
    { ok: true, configDir: CONFIG_DIR, archive: DIR, config },
    [
      `Config: ${CONFIG_DIR}`,
      `Archive: ${DIR}`,
      `ComfyUI: ${config.comfy.url}`,
      `Workflow: ${config.workflow.name}`,
      config.params && Object.keys(config.params).length ? `Workflow params: ${Object.keys(config.params).join(', ')}` : 'Workflow params: not set yet (manga config set params.name=value)',
    ].join('\n')
  );
}

async function cmdConfig() {
  const action = positional[1] || 'get';
  if (action === 'get') {
    const config = await readConfig(CONFIG_DIR);
    const key = positional[2];
    if (key) {
      const value = getPath(config, key);
      return out({ ok: true, key, value }, `${key} = ${JSON.stringify(value)}`);
    }
    return out({ ok: true, config }, JSON.stringify(config, null, 2));
  }
  if (action !== 'set') fail('Usage: manga config get [key] | manga config set key=value [key=value...]');

  let config = await readConfig(CONFIG_DIR);
  const pairs = positional.slice(2);
  if (!pairs.length) fail('Provide at least one key=value');
  for (const pair of pairs) {
    const eq = pair.indexOf('=');
    if (eq < 0) fail(`Not in key=value form: ${pair}`);
    const key = pair.slice(0, eq);
    const raw = pair.slice(eq + 1);
    let value;
    try {
      value = JSON.parse(raw);
    } catch {
      value = raw;
    }
    config = setPath(config, key, value);
  }
  await writeConfig(CONFIG_DIR, config);
  out({ ok: true, config }, `Updated: ${pairs.join(', ')}`);
}

async function cmdWorkflow() {
  const action = positional[1] || 'list';
  if (action === 'list') {
    const workflows = await listWorkflows(CONFIG_DIR);
    return out(
      { ok: true, workflows },
      table(
        workflows.map((w) => [w.name, w.source, w.ok ? `${w.params.length} params` : 'Parse failed', w.params.map((p) => p.name).join(',')]),
        ['File', 'Source', 'Status', 'Params']
      )
    );
  }
  if (action === 'path') {
    return out(
      { ok: true, configDir: CONFIG_DIR, workflowsDir: join(CONFIG_DIR, 'workflows'), current: CONFIG.workflow.name, archive: DIR },
      [
        `Config root: ${CONFIG_DIR}`,
        `Workflows dir: ${join(CONFIG_DIR, 'workflows')}`,
        `Current workflow: ${CONFIG.workflow.name}`,
        'Write the updated workflow JSON to a file with the same name in the directory above, or run manga workflow save <file>.',
      ].join('\n')
    );
  }
  if (action === 'save' || action === 'import') {
    const file = positional[2] || flags.file;
    if (!file) fail('Usage: manga workflow save <API JSON file> [--name default.json]');
    const name = String(flags.name || 'default.json');
    const saved = await saveWorkflow(CONFIG_DIR, String(file), name);
    if (!flags['no-activate']) await writeConfig(CONFIG_DIR, { workflow: { name: saved.name } });
    const lines = [
      `Saved ${saved.name} (${saved.nodeCount} nodes, ${saved.params.length} placeholders)`,
      `Params: ${saved.params.map((p) => `{{${p.name}}}`).join(' ') || '(no placeholders)'}`,
      flags['no-activate'] ? 'Did not switch the current render workflow (--no-activate).' : 'Set as the current render workflow.',
      saved.ok
        ? saved.kind === 'edit'
          ? 'All placeholders present ({{prompt}} {{image}} {{seed}}).'
          : 'All three key placeholders present (prompt / width / height).'
        : `Missing: ${saved.missing.map((m) => `{{${m}}}`).join(', ')}`,
    ];
    for (const w of saved.warnings) lines.push(`  Note: ${w}`);
    return out({ ok: saved.ok, workflow: { name: saved.name, params: saved.params, missing: saved.missing, warnings: saved.warnings } }, lines.join('\n'));
  }
  if (action === 'check') {
    const name = String(flags.name || CONFIG.workflow.name);
    const wf = await readWorkflow(CONFIG_DIR, name);
    const result = checkWorkflow(wf.raw);
    if (!result.error) result.file = wf.file;
    return out(
      { ok: result.ok, ...result, name: wf.name },
      result.error
        ? `Parse failed: ${result.error}`
        : [
            `${wf.name}: ${result.nodeCount} nodes${result.kind === 'edit' ? ' (edit)' : ''}`,
            `Placeholders: ${result.params.map((p) => `{{${p.name}}}`).join(' ') || '(none)'}`,
            result.ok ? (result.kind === 'edit' ? 'Ready for editing.' : 'Ready to render.') : `Missing: ${result.missing.map((m) => `{{${m}}}`).join(', ')}`,
            ...result.warnings.map((w) => `  Note: ${w}`),
          ].join('\n')
    );
  }
  if (action === 'show') {
    const name = String(flags.name || (await readConfig(CONFIG_DIR)).workflow.name);
    const wf = await readWorkflow(CONFIG_DIR, name);
    return out({ ok: true, ...wf }, wf.raw);
  }
  fail('Usage: manga workflow list | import <file> | show');
}

async function cmdProject() {
  const action = positional[1] || 'list';
  if (action === 'new') {
    const name = String(flags.name || '').trim();
    if (!name) fail('Usage: manga project new --name "Project Name" [--size page|page-hd|square|wide]');
  const cfgNow = await readConfig(CONFIG_DIR);
  const canvas = String(flags.canvas || '').match(/^(\d+)x(\d+)$/i);
  const project = await createProject(DIR, {
    name,
    size: String(flags.size || 'page'),
    canvas: canvas ? [Number(canvas[1]), Number(canvas[2])] : cfgNow.defaults.canvas,
    defaults: { style: cfgNow.defaults.style, vertical: cfgNow.defaults.vertical },
  });
    return out({ ok: true, project }, `Created project "${project.name}", slug=${project.slug}`);
  }
  if (action === 'list') {
    const projects = await listProjects(DIR);
    const rows = [];
    for (const p of projects) rows.push([p.slug, p.name, p.size, (await listPages(DIR, p.slug)).length]);
    return out({ ok: true, projects }, table(rows, ['slug', 'Name', 'Canvas', 'Pages']));
  }
  if (action === 'show') {
    const project = await needProject();
    const pages = await listPages(DIR, project.slug);
    return out({ ok: true, project, pages }, projectOutline(project, pages));
  }
  if (action === 'delete') {
    const project = await needProject();
    await removeProject(DIR, project.slug);
    return out({ ok: true }, `Deleted project "${project.name}"`);
  }
  fail('Usage: manga project new|list|show|delete');
}

async function cmdCharacter() {
  const project = await needProject();
  const action = positional[1] || 'list';
  // In line with normalizeCharacters: ids are always lowercase, and refs on pages are lowercase too
  project.characters = normalizeCharacters(project.characters);

  if (action === 'list') {
    const rows = [];
    for (const char of project.characters) {
      rows.push([char.id, char.name, char.note || '', char.look]);
      for (const variant of variantsOf(char)) {
        rows.push([`  └ ${variant.id}`, variant.name, variant.note || '', variant.look]);
      }
    }
    return out(
      { ok: true, characters: project.characters },
      rows.length
        ? table(rows, ['id', 'Name', 'Note', 'Look (English)'])
        : 'This project has no characters yet; add one with `manga character add --id reina --name Reina --look "..."',
    );
  }

  const id = cleanCharacterId(flags.id);

  // Variants: manga character variant set|remove|list --id <character> --variant <variant>
  if (action === 'variant') {
    const sub = positional[2] || 'list';
    const char = project.characters.find((item) => item.id === id);
    if (!char) fail(`No such character: ${id || '(missing --id)'}; see available ones with \`manga character list\``);
    const variantId = cleanCharacterId(flags.variant);

    if (sub === 'list') {
      const rows = variantsOf(char).map((variant) => [variant.id, variant.name, variant.note || '', variant.look]);
      return out(
        { ok: true, variants: variantsOf(char) },
        rows.length
          ? table(rows, ['Variant id', 'Name (in prompt)', 'Note', 'Look delta (English)'])
          : `"${char.name}" has no variants yet; add one with \`manga character variant set --id ${id} --variant 15_nude --look "..."\``,
      );
    }
    if (!variantId) fail('--variant required (ASCII, e.g. 15_nude)');

    if (sub === 'set') {
      const look = String(flags.look || '').trim();
      if (!look) fail('--look required: this variant\'s look delta (English), appended to the base look');
      const previous = variantsOf(char).find((variant) => variant.id === variantId) || null;
      // If --name / --note are not given, keep the variant's existing ones; do not erase the name and note just because the look changed
      const name = String(flags.name || previous?.name || variantId).trim();
      const note = String(flags.note !== undefined ? flags.note : previous?.note || '').trim();
      const list = variantsOf(char).filter((variant) => variant.id !== variantId);
      list.push({ id: variantId, name, look, ...(note ? { note } : {}) });
      char.variants = normalizeVariants(list);
      await saveProject(DIR, project);
      return out(
        { ok: true, character: char.id, variant: { id: variantId, name, look, ...(note ? { note } : {}) } },
        `${previous ? 'Updated' : 'Added'} variant ${name} (${char.id} / ${variantId})`,
      );
    }

    if (sub === 'remove') {
      const before = variantsOf(char).length;
      char.variants = variantsOf(char).filter((variant) => variant.id !== variantId);
      if (variantsOf(char).length === before) fail(`"${char.name}" has no such variant: ${variantId}`);
      if (!char.variants.length) delete char.variants;
      await saveProject(DIR, project);
      return out({ ok: true }, `Deleted variant ${variantId} (${char.id})`);
    }

    fail('Usage: manga character variant list|set|remove --id <character> [--variant <variant> --name "NUDE 15" --look "..."]');
  }

  if (action === 'add' || action === 'set') {
    if (!id) fail('--id required, ASCII only (e.g. reina)');
    const existing = project.characters.find((char) => char.id === id);
    // When only changing the look, don't reset the name to the id: without --name, keep the existing one
    const name = String(flags.name || existing?.name || id).trim();
    const look = String(flags.look || '').trim();
    const note = String(flags.note || '').trim();
    if (!look) fail('--look required: English look description (hairstyle, features, clothing, body); do not write Chinese names');

    if (existing) {
      existing.name = name;
      existing.look = look;
      // Same here: without --note, leave the note alone; only an explicit empty string clears it
      if (flags.note !== undefined) {
        if (note) existing.note = note;
        else delete existing.note;
      }
    } else {
      project.characters.push({ id, name, look, ...(note ? { note } : {}) });
    }
    await saveProject(DIR, project);
    // The number in the name is what summary uses to auto-parse the character list; a wrong one is not blocked, only warned
    const named = /^CHARACTER\s+\w+\s*-\s*\S+/i.test(name)
      ? ''
      : `\nTip: name it "CHARACTER ONE - ${name}"; summary will pick up the number automatically`;
    return out(
      { ok: true, character: { id, name, look, ...(note ? { note } : {}) } },
      `${existing ? 'Updated' : 'Added'} character ${name} (${id})${named}`,
    );
  }

  if (action === 'remove') {
    const before = project.characters.length;
    project.characters = project.characters.filter((char) => char.id !== id);
    if (project.characters.length === before) fail(`No such character: ${id}`);
    await saveProject(DIR, project);
    return out({ ok: true }, `Deleted character ${id}`);
  }

  fail('Usage: manga character list|add|set|remove|variant [--id ID --look "English look"] [--variant Variant]');
}

async function cmdPage() {
  const action = positional[1] || 'list';
  const project = await needProject();

  if (action === 'new') {
    const created = await createPage(DIR, project.slug, {
      title: String(flags.title || ''),
      items: flags.blank ? [] : undefined,
    });
    return out({ ok: true, page: created.page }, `Created page ${created.page.index} (${created.page.id}), ${created.page.items.length} items`);
  }

  if (action === 'list') {
    const pages = await listPages(DIR, project.slug);
    return out(
      { ok: true, pages },
      table(
        pages.map((p) => [p.index, p.id, p.title || '—', p.items, p.rev]),
        ['Page', 'id', 'Title', 'Items', 'rev']
      )
    );
  }

  if (action === 'show') {
    const page = await needPage(project);
    if (JSON_MODE) return out({ ok: true, page }, '');
    return out({ ok: true, page }, flags.summary === false ? JSON.stringify(page, null, 2) : pageOutline(page));
  }

  if (action === 'set') {
    const page = await needPage(project);
    let patch = null;
    if (flags.file) patch = JSON.parse(await readFile(resolve(String(flags.file)), 'utf8'));
    else if (flags.patch) patch = JSON.parse(String(flags.patch));
    if (!patch) fail('--file <patch.json> or --patch \'{"title":"..."}\' required');

    const next = applyPatch(page, patch, { replace: Boolean(flags.replace) });
    const ops = diffPage(page, next);
    const refused = checkScope(await readConfig(CONFIG_DIR), ops);
    if (refused.length) {
      fail(`These changes are out of the allowed scope (${refused.join(', ')}): ${ops.map(describeOp).join('; ')}`, 'scope');
    }
    const saved = await savePage(DIR, project.slug, next, { actor: 'cli' });
    return out(
      { ok: true, page: saved.page, rev: saved.rev, ops: saved.ops },
      saved.ops.length ? `Saved page ${page.index} (rev ${saved.rev})\n${saved.ops.map((o) => `  ${describeOp(o)}`).join('\n')}` : 'No changes'
    );
  }


  if (action === 'add-character') {
    const page = await needPage(project);
    const ref = String(flags.ref || '').trim().toLowerCase();
    if (!ref) fail('--ref required (id from the project character list); see available ones with `manga character list`');
    const chars = Array.isArray(project.characters) ? project.characters : [];
    const owner = chars.find((char) => char.id === ref);
    if (!owner) {
      fail(`No such character in the project: ${ref} (available: ${chars.map((c) => c.id).join(', ') || 'none'})`);
    }

    // Variants: if given, validate; otherwise take the first (order is the default)
    const wanted = String(flags.variant || '').trim().toLowerCase();
    const variants = variantsOf(owner);
    const fallback = wanted ? '' : variants[0]?.id || '';
    if (wanted && !variants.some((variant) => variant.id === wanted)) {
      fail(`"${owner.name}" has no such variant: ${wanted} (available: ${variants.map((v) => v.id).join(', ') || 'none'})`);
    }
    const variant = wanted || fallback;

    let bbox = null;
    const raw = String(flags.bbox || '').trim();
    if (raw) {
      const nums = raw.split(/[,\s]+/).filter(Boolean).map(Number);
      if (nums.length !== 4 || nums.some((n) => !Number.isFinite(n))) fail('--bbox needs four numbers: x1,y1,x2,y2');
      bbox = nums;
    }

    const existing = page.items.filter((it) => it.type === 'character').length;
    const item = createItem('character', {
      ref,
      variant,
      bbox:
        bbox ||
        [40 + (existing % 4) * 36, 900 + (existing % 3) * 28, 300 + (existing % 4) * 36, 1240 + (existing % 3) * 28],
      ...(flags.desc ? { desc: String(flags.desc) } : {}),
    });

    const next = { ...page, items: [...page.items, item] };
    const saved = await savePage(DIR, project.slug, next, { actor: 'cli' });
    const hint = flags.desc
      ? ''
      : '\nNo desc yet: this panel will not be rendered; add "CHARACTER ONE - Name, inside PANEL ONE only, pose" to include it in the prompt';
    const picked = variant && !wanted ? `, defaulted to the first variant ${variant}` : '';
    return out(
      { ok: true, item, page: saved.page, rev: saved.rev },
      `Added "${ref}" to page ${page.index} (${item.id}, rev ${saved.rev})${picked}; drag it into place${hint}`,
    );
  }

  if (action === 'delete') {
    const page = await needPage(project);
    await removePage(DIR, project.slug, page.id);
    return out({ ok: true }, `Deleted page ${page.index}`);
  }

  fail('Usage: manga page new|list|show|set|add-character|apply|delete');
}

/**
 * Apply a patch: arrays merge by id by default (only the entries you write are changed); --replace replaces wholesale.
 * Deletes are explicit via patch.removePanels / patch.removeBubbles listing ids.
 */
function applyPatch(page, patch, { replace = false } = {}) {
  const next = { ...page };
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'items' || key === 'removeItems') continue;
    if (key === 'id') continue;
    next[key] = value;
  }

  const mergeItems = (existing, incoming, factory) => {
    if (replace) return incoming.map((item) => (item.id ? item : factory(item)));
    const out = existing.map((item) => ({ ...item }));
    for (const item of incoming || []) {
      if (item?.id) {
        const index = out.findIndex((x) => x.id === item.id);
        if (index >= 0) out[index] = { ...out[index], ...item, id: item.id };
        else out.push(factory(item));
      } else {
        out.push(factory(item));
      }
    }
    return out;
  };

  let items = mergeItems(page.items, patch.items, (item) => createItem(item.type || 'panel', item));
  if (Array.isArray(patch.removeItems)) items = items.filter((it) => !patch.removeItems.includes(it.id));

  return { ...next, items, id: page.id };
}

function checkScope(config, ops) {
  const editable = config.editable || {};
  const refused = new Set();
  for (const op of ops) {
    if (op.op === 'page' && op.field === 'style' && editable.style === false) refused.add('Art style');
    if (op.target === 'panel' && editable.layout === false) refused.add('Layout');
    if (op.target === 'bubble') {
      if (op.op === 'bbox' && editable.layout === false) refused.add('Layout');
      if (op.op === 'text' && editable.text === false) refused.add('Dialogue');
      if (op.op === 'field' && op.field === 'type' && editable.bubbleType === false) refused.add('Bubble type');
      if (op.op === 'add' && editable.text === false) refused.add('Dialogue');
    }
  }
  return [...refused];
}

async function cmdCompile() {
  const project = await needProject();
  const page = await needPage(project);
  const compiled = compilePage(page, project);
  const warnings = compiled.warnings;
  if (JSON_MODE) return out({ ok: true, json: compiled.json, doc: compiled.doc, warnings, stats: compiled.stats }, '');
  return out(
    { ok: true, json: compiled.json, warnings },
    `Compile result for page ${page.index} (${compiled.stats.bytes} bytes, ${compiled.stats.items} items)\n${warningsText(warnings)}\n\n${compiled.json}`
  );
}

async function cmdRender() {
  const project = await needProject();
  const page = await needPage(project);
  const config = await readConfig(CONFIG_DIR);

  if (flags['dry-run']) {
    const prepared = await prepareRender({ dir: DIR, configDir: CONFIG_DIR, project, page, config, opts: flags });
    if (!prepared.ok) return fail(prepared.error, 'render');
    return out(
      { ok: true, dryRun: true, workflow: prepared.workflow, values: prepared.values, graph: prepared.graph },
      `Will use workflow ${prepared.workflow}, seed=${prepared.values.seed}\n${warningsText(prepared.warnings)}`
    );
  }

  const started = Date.now();
  // If the preview server is running, announce: the web UI can immediately see "Generating..." rather than waiting for the image to land
  const reporter = await createReporter({ dir: DIR });
  await reporter.start({ project: project.slug, page: page.id, index: page.index, title: page.title || '', kind: 'render' });
  try {
    const result = await renderPage({
      dir: DIR,
      configDir: CONFIG_DIR,
      slug: project.slug,
      project,
      page,
      config,
      opts: flags,
      onProgress: (p) => {
        if (!JSON_MODE && p?.max) process.stderr.write(`\rGenerating ${Math.round((p.value / p.max) * 100)}%   `);
        reporter.tick(p?.max ? Math.round((p.value / p.max) * 100) : undefined);
      },
    });
    if (!JSON_MODE) process.stderr.write('\r');
    await reporter.done({
      versionId: result.version?.id,
      image: result.image,
      ...(Number.isFinite(result.seed) ? { seed: result.seed } : {}),
    });
    const human = [
      `Page ${page.index} rendered (${Date.now() - started}ms)`,
      `Image: ${result.image}`,
      `Seed: ${result.seed}`,
      warningsText(result.warnings),
    ].join('\n');
    out({ ok: true, ...result }, human);
  } catch (err) {
    await reporter.fail(err);
    return fail(err.message, 'render');
  }
}

async function cmdEdit() {
  const project = await needProject();
  const page = await needPage(project);
  const config = await readConfig(CONFIG_DIR);

  const opts = { ...flags };
  // Overlay: the full-page image drawn in the web UI, fed directly as the reference
  if (flags.overlay) {
    try {
      opts.overlay = await readFile(resolve(String(flags.overlay)));
      opts.overlayExt = (String(flags.overlay).split('.').pop() || 'png').toLowerCase();
    } catch (err) {
      return fail(`Cannot read overlay ${flags.overlay}: ${err.message}`, 'edit');
    }
  }
  if (flags.marks) {
    // Marks are JSON; on Windows, quotes on the command line easily get eaten: support --marks @file
    try {
      const raw = String(flags.marks).startsWith('@')
        ? await readFile(resolve(String(flags.marks).slice(1)), 'utf8')
        : String(flags.marks);
      opts.marks = JSON.parse(raw);
    } catch {
      return fail('--marks must be JSON, e.g. \'[{"tool":"rect","color":"red"}]\', or --marks @marks.json', 'edit');
    }
  }

  if (flags['dry-run']) {
    const prepared = await prepareEdit({ dir: DIR, configDir: CONFIG_DIR, project, page, config, opts });
    if (!prepared.ok) return fail(prepared.error, 'edit');
    const graph = fillEdit(prepared, '<uploaded reference image>');
    return out(
      { ok: true, dryRun: true, workflow: prepared.workflow, base: prepared.base.id, prompt: prepared.prompt, marks: prepared.marks, values: prepared.values, graph },
      [`Will edit from ${prepared.base.id} using workflow ${prepared.workflow}`, `Prompt: ${prepared.prompt}`].join('\n')
    );
  }

  const started = Date.now();
  // Editing also announces: the web UI panel shows "Editing...", and the result lands in the list when done
  const reporter = await createReporter({ dir: DIR });
  await reporter.start({
    project: project.slug,
    page: page.id,
    index: page.index,
    title: page.title || '',
    kind: 'edit',
    prompt: String(flags.prompt || '').slice(0, 200),
  });
  try {
    const result = await editPage({
      dir: DIR,
      configDir: CONFIG_DIR,
      slug: project.slug,
      project,
      page,
      config,
      opts,
      onProgress: (p) => {
        if (!JSON_MODE && p?.max) process.stderr.write(`\rEditing ${Math.round((p.value / p.max) * 100)}%   `);
        reporter.tick(p?.max ? Math.round((p.value / p.max) * 100) : undefined);
      },
    });
    if (!JSON_MODE) process.stderr.write('\r');
    await reporter.done({ versionId: result.version?.id, image: result.image });
    const human = [
      `Page ${page.index} edited (${Date.now() - started}ms, from ${result.base})`,
      `Image: ${result.image}`,
      `Version: ${result.version.id}`,
      `Prompt: ${result.prompt}`,
    ].join('\n');
    out({ ok: true, ...result }, human);
  } catch (err) {
    await reporter.fail(err);
    return fail(err.message, err.code || 'edit');
  }
}

async function cmdChanges() {
  const since = flags.since !== undefined ? Number(flags.since) : undefined;
  const result = await changes(DIR, since);
  // Add the current validation warning count to each page so the Agent does not have to run compile again
  for (const group of result.pages) {
    const project = await getProject(DIR, group.project);
    const page = await getPage(DIR, group.project, group.page);
    if (project && page) {
      const compiled = compilePage(page, project);
      group.warnings = compiled.warnings.length;
      group.title = page.title;
      group.index = page.index;
    }
  }
  out({ ok: true, ...result }, diffText(result));
}

async function cmdAck() {
  const result = await ack(DIR);
  out({ ok: true, ...result }, `Acknowledged, ackedRev = ${result.ackedRev}`);
}

async function cmdServe() {
  const port = Number(flags.port || 5123);
  const pidFile = join(DIR, 'server.pid');
  if (existsSync(pidFile)) {
    const pid = Number((await readFile(pidFile, 'utf8')).trim());
    try {
      process.kill(pid, 0);
      return out({ ok: true, running: true, url: `http://127.0.0.1:${port}` }, `Preview server is already running: http://127.0.0.1:${port}`);
    } catch {
      await rm(pidFile, { force: true });
    }
  }

  const child = spawn(process.execPath, [SERVER], {
    detached: true,
    stdio: 'ignore',
    env: { ...process.env, MOSS_ARCHIVE: DIR, PORT: String(port) },
  });
  child.unref();
  await writeFile(pidFile, String(child.pid), 'utf8');

  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 40; i += 1) {
    await new Promise((r) => setTimeout(r, 250));
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) break;
    } catch {
      /* not up yet */
    }
  }
  if (flags.open) openBrowser(url);
  out({ ok: true, running: true, url, pid: child.pid }, `Preview started: ${url}\nSave your page edits and refresh; stop with manga stop`);
}

async function cmdStop() {
  // Find the process by port: no dependency on the pid file; start.bat / serve / node server.mjs can all be stopped
  const port = Number(flags.port || 5123);
  const pids = await pidsOnPort(port);
  if (!pids.length) {
    await rm(join(DIR, 'server.pid'), { force: true });
    return out({ ok: true, running: false }, 'Preview server is not running');
  }
  for (const pid of pids) {
    try {
      process.kill(pid);
    } catch {
      /* already gone */
    }
  }
  await rm(join(DIR, 'server.pid'), { force: true });
  out({ ok: true, running: false, port }, `Preview server stopped (port ${port})`);
}

/** Find the process listening on a port (Windows / *nix) */
async function pidsOnPort(port) {
  try {
    if (process.platform === 'win32') {
      const { execSync } = await import('node:child_process');
      const text = execSync(`netstat -ano | findstr :${port}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      return [...new Set(text.split('\n').map((l) => l.trim().split(/\s+/).pop()).filter((v) => /^\d+$/.test(v)))].map(Number);
    }
    const { execSync } = await import('node:child_process');
    const text = execSync(`lsof -ti :${port}`, { encoding: 'utf8' });
    return text.split('\n').map((v) => Number(v.trim())).filter(Boolean);
  } catch {
    return [];
  }
}

async function cmdOpen() {
  const port = Number(flags.port || 5123);
  const url = `http://127.0.0.1:${port}`;
  openBrowser(url);
  out({ ok: true, url }, url);
}

function openBrowser(url) {
  const cmd = process.platform === 'win32' ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  try {
    spawn(cmd, args, { detached: true, stdio: 'ignore' }).unref();
  } catch {
    /* If it won't open, no matter; the URL is already printed */
  }
}

function cmdHelp() {
  process.stdout.write(`moss-manga CLI v${VERSION}

   Config
    manga doctor                          Check config, ComfyUI, workflows, and whether a new version exists
                                          (--fresh force recheck, --no-update stay offline)
    manga init [--comfy URL] [--ckpt NAME] [--workflow FILE] [--archive DIR]
    manga config get [key] | config set key=value ...
    manga workflow path                   Print where workflows go (config root)
    manga workflow save <file> [--name default.json] [--no-activate]
    manga workflow check [--name default.json]
    manga workflow list | show

   Projects and pages
    manga project new --name "Name" [--size page]
    manga project list | show | delete
    manga character list                         Project character list (write looks only once)
    manga character add --id shion --name "CHARACTER ONE - SHION" --look "18, long straight black hair, ..."
    manga character set --id shion --look "..."  Update a character
    manga character remove --id shion
    manga character variant set --id shion --variant 15_nude --name "NUDE 15" --look "15 years old, completely naked"
    manga character variant remove --id shion --variant 15_nude
    manga page new [--title Title] [--blank]     Starts with one full-page frame; arrange it yourself
    manga page list
    manga page show --page N [--summary]
    manga page set  --page N --file patch.json   items merge by id
    manga page delete --page N

   Rendering
    manga compile --page N                       Print MOSS JSON and validation
    manga render  --page N [--seed S] [--steps N] [--dry-run]
    manga edit    --page N --prompt "Delete the tail of the top-left speech bubble" [--seed S] [--dry-run]
    manga changes [--since N] | manga ack

   Preview
    manga serve [--port 5123] [--open] | manga stop | manga open

 Global: --dir <archive dir>  --project <slug>  --json
`);
}

// ---------------------------------------------------------------- Dispatch

const COMMANDS = {
  doctor: cmdDoctor,
  init: cmdInit,
  config: cmdConfig,
  workflow: cmdWorkflow,
  project: cmdProject,
  character: cmdCharacter,
  page: cmdPage,
  compile: cmdCompile,
  render: cmdRender,
  edit: cmdEdit,
  changes: cmdChanges,
  ack: cmdAck,
  serve: cmdServe,
  stop: cmdStop,
  open: cmdOpen,
  help: async () => cmdHelp(),
};

const handler = COMMANDS[command];
if (!handler) {
  cmdHelp();
  process.exitCode = 2;
} else {
  try {
    await handler();
  } catch (err) {
    fail(err.message, err.code || 'error');
  }
}

