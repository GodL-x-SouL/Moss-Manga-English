// Generic walker: items → MOSS Layout JSON.
//
// The engine knows nothing about manga concepts: types, wording, and summary all come from the config manager.
//   Types and buildSummary come from config/manga.mjs.

import { pageSize, toMoss } from './manga-doc.mjs';
import { itemType, buildSummary } from '../config/manga.mjs';
import { characterById } from './characters.mjs';
import { validatePage } from './validate.mjs';

export function compilePage(page, project = null) {
  const size = pageSize(page);
  const items = [];
  // config only receives this callback and doesn't know the project structure; the variant merge is done in characters.mjs
  const resolveCharacter = (ref, variant) => characterById(project, ref, variant);

  for (const item of page.items || []) {
    const type = itemType(item.type);
    if (!type) continue;
    const compiled = type.compile({ item, page, resolveCharacter });
    // A null result means this item isn't complete yet (e.g. a character item with no person chosen); skip it
    if (!compiled) continue;

    // Native fields take priority: an explicit label wins, and a non-empty caption takes over entirely (all other composed fields give way)
    const override = String(item.caption || '').trim();
    const out = {
      label: item.label || compiled.label,
      caption: override || compiled.caption,
      bbox: toMoss(item.bbox, size),
    };
    if (compiled.text) out.text = compiled.text;
    if (Array.isArray(item.tags) && item.tags.length) out.tags = item.tags;
    if (Array.isArray(item.palette) && item.palette.length) out.palette = item.palette;
    items.push(out);
  }

  const doc = {
    summary: buildSummary({ page, items, resolveCharacter }),
    items,
    bbox_coord_space: 'abs_centralized',
    bbox_format: 'yxyx',
  };

  const json = JSON.stringify(doc);
  const warnings = validatePage(page, doc);
  // A character/variant mismatch only warns, it doesn't block rendering: a character item has no appearance of its own, so falling back to the base look still produces an image
  for (const item of page.items || []) {
    if (item.type !== 'character' || !item.ref) continue;
    const char = characterById(project, item.ref, item.variant);
    if (!char) {
      if (project) {
        warnings.push({
          level: 'warn',
          code: 'character.ref',
          message: `Character "${item.ref}" is not in the character list; this panel can only rely on its own desc`,
          target: item.id,
        });
      }
      continue;
    }
    if (char.missingVariant) {
      warnings.push({
        level: 'warn',
        code: 'character.variant',
        message: `Character "${item.ref}" has no variant "${char.missingVariant}"; falling back to the base appearance`,
        target: item.id,
      });
    }
  }
  return {
    doc,
    json,
    warnings,
    stats: {
      items: items.length,
      chars: doc.summary.caption.length,
      bytes: new TextEncoder().encode(json).length,
    },
  };
}
