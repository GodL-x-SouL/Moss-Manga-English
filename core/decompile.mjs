// MOSS Layout JSON → page document (best effort).
// Use cases: importing JSON from someone else, restoring an editable page from a historical prompt.
// label=text → bubble; label=object → panel; everything else (character, etc.) → preserved as-is as native.

import {
  createPage,
  createPanelItem,
  createBubbleItem,
  createNativeItem,
  fromMoss,
  normalizePage,
  DEFAULT_SIZE,
} from './manga-doc.mjs';

const SHAPE_HINTS = [
  [/full-bleed|covering the whole page/i, 'bleed-all'],
  [/bleeding off the (top)/i, 'bleed-top'],
  [/bleeding off the (bottom)/i, 'bleed-bottom'],
  [/bleeding off the (left)/i, 'bleed-left'],
  [/bleeding off the (right)/i, 'bleed-right'],
  [/circular/i, 'circle'],
  [/slanted top/i, 'slant-top'],
  [/slanted side|angled slanted/i, 'slant-side'],
];

const BUBBLE_HINTS = [
  [/jagged\s+explosive/i, 'shout'],
  [/cloud-shaped|scalloped/i, 'thought'],
  [/dashed/i, 'heart'],
  [/shaky\s+wavy/i, 'tremble'],
  [/three tiny circles/i, 'whisper'],
  [/sound effect/i, 'sfx'],
  [/narration|directly on the artwork/i, 'narration'],
];

export function decompile(input, size = DEFAULT_SIZE) {
  const doc = typeof input === 'string' ? JSON.parse(input) : input;
  const dims = Array.isArray(size) ? size : [size.width, size.height];
  const pageSizeValue = { width: dims[0] || DEFAULT_SIZE[0], height: dims[1] || DEFAULT_SIZE[1] };
  const page = createPage({ size: [pageSizeValue.width, pageSizeValue.height] });
  // The whole summary from the original output goes through "full override" so it won't be rewritten by the auto skeleton when recompiled;
  // page.note is human-readable only and never enters the prompt, so we put an import note here.
  page.summaryCaption = doc.summary?.caption || '';

  page.items = (doc.items || []).map((item) => {
    const bbox = fromMoss(item.bbox, pageSizeValue);
    if (item.label === 'text') {
      return createBubbleItem({
        bbox,
        kind: guessBubbleType(item.caption),
        text: item.text || '',
      });
    }
    if (item.label === 'object') {
      return createPanelItem({
        bbox,
        shape: guessShape(item.caption),
        frame: /no border/i.test(item.caption || '') ? 'none' : 'border',
        desc: stripMeta(item.caption || ''),
      });
    }
    return createNativeItem({
      bbox,
      label: item.label || 'object',
      caption: item.caption || '',
      ...(item.text ? { text: item.text } : {}),
    });
  });

  page.note = 'Imported from Moss JSON. Shapes and bubble types were inferred automatically and need manual correction.';
  return normalizePage(page);
}

function guessShape(caption = '') {
  for (const [re, shape] of SHAPE_HINTS) if (re.test(caption)) return shape;
  return 'rect';
}

function guessBubbleType(caption = '') {
  for (const [re, type] of BUBBLE_HINTS) if (re.test(caption)) return type;
  return 'speech';
}

function stripMeta(caption) {
  // Older outputs carry a `This box contains only:` prefix; stripping it leaves the author's scene description
  const m = caption.match(/This box contains only:\s*(.+)$/i);
  if (m) return m[1].replace(/\s*,\s*$/, '').trim();
  // If a compiled output isn't the author's content, it's boilerplate like "shape + border + camera"; clear it
  if (/rectangular panel|trapezoid panel|panel bleeding|circular panel|panel border|no border/i.test(caption)) return '';
  return caption.replace(/\s*,\s*$/, '').trim();
}
