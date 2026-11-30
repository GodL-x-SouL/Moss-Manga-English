// Terminal output formatting: compact text for humans, --json for AI.

const TYPE_LABEL = { panel: 'panel', bubble: 'text', native: 'native' };

export function pageOutline(page) {
  const lines = [];
  lines.push(`Page ${page.index}${page.title ? ` · ${page.title}` : ''}  ${page.size[0]}×${page.size[1]}  rev ${page.rev}`);
  lines.push(`Style ${page.style} · Text${page.vertical ? 'vertical' : 'horizontal'}${page.scene ? ` · Scene ${page.scene}` : ''}`);
  if (!page.items?.length) lines.push('(nothing yet)');

  for (const item of page.items || []) {
    const [x1, y1, x2, y2] = item.bbox;
    const box = `[${x1},${y1},${x2},${y2}]`;
    if (item.type === 'panel') {
      const caption = (item.note || item.desc || item.caption || '(no description)').slice(0, 48);
      lines.push(`  panel ${item.id} ${box} ${item.shape}/${item.camera}  ${caption}`);
    } else if (item.type === 'bubble') {
      const text = (item.text || '').replace(/\n/g, '⏎').slice(0, 40);
      const dir = item.vertical === undefined ? 'follow' : item.vertical ? 'V' : 'H';
      lines.push(`  text ${item.id} ${box} ${item.kind}/${dir}  "${text}"`);
    } else {
      lines.push(`  native ${item.id} ${box} ${item.label}  ${(item.caption || '').slice(0, 40)}`);
    }
  }
  if (page.note) lines.push(`  Note: ${page.note.slice(0, 80)}`);
  return lines.join('\n');
}

export function projectOutline(project, pages) {
  const lines = [`${project.name} (${project.slug})  Canvas ${project.size}  ${pages.length} pages`];
  for (const page of pages) {
    lines.push(`  Page ${page.index} ${page.id}  ${page.items ?? 0} items${page.title ? ` · ${page.title}` : ''}`);
  }
  return lines.join('\n');
}

export function warningsText(warnings, limit = 8) {
  if (!warnings?.length) return 'Validation: passed (0 warnings)';
  const errors = warnings.filter((w) => w.level === 'error');
  const warns = warnings.filter((w) => w.level === 'warn');
  const lines = [`Validation: ${errors.length} errors / ${warns.length} warnings`];
  for (const w of warnings.slice(0, limit)) lines.push(`  [${w.level === 'error' ? 'error' : 'warning'}] ${w.code} ${w.message}`);
  if (warnings.length > limit) lines.push(`  ...and ${warnings.length - limit} more`);
  return lines.join('\n');
}

export function table(rows, headers) {
  if (!rows.length) return '(empty)';
  const widths = headers.map((h, i) => Math.max(String(h).length, ...rows.map((r) => String(r[i] ?? '').length)));
  const line = (cells) => cells.map((c, i) => String(c ?? '').padEnd(widths[i])).join('  ');
  return [line(headers), line(widths.map((w) => '-'.repeat(w))), ...rows.map(line)].join('\n');
}

export function diffText(result) {
  if (!result.pages.length) return `No changes since rev ${result.since} (current rev ${result.to})`;
  const lines = [`Changes: rev ${result.since} → ${result.to}`];
  for (const group of result.pages) {
    lines.push(`\nPage ${group.index ?? '?'} ${group.page} (${group.project})`);
    for (const op of group.ops) lines.push(`  ${describe(op)}`);
    if (group.warnings !== undefined) lines.push(`  Validation: ${group.warnings} warnings`);
  }
  return lines.join('\n');
}

function describe(op) {
  const who = TYPE_LABEL[op.target] || 'item';
  if (op.op === 'create') return 'Create page';
  if (op.op === 'add') {
    const tail = op.text ? `"${op.text}"` : op.caption ? ` ${op.caption}` : '';
    return `+ ${who} ${op.id} [${(op.bbox || []).join(',')}]${tail}`;
  }
  if (op.op === 'remove') return `- ${who} ${op.id}`;
  if (op.op === 'bbox') return `~ ${who} ${op.id} position [${op.from.join(',')}] → [${op.to.join(',')}]`;
  if (op.op === 'text') return `~ text ${op.id} "${op.from}" → "${op.to}"`;
  if (op.op === 'page') return `~ page.${op.field}: ${op.from ?? '(empty)'} → ${op.to ?? '(empty)'}`;
  return `~ ${who} ${op.id} ${op.field}: ${op.from} → ${op.to}`;
}
