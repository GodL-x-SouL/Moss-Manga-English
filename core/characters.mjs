// Character list: the character settings in a project are interpreted only here.
//
// Conventions (single source of truth):
//   project.characters = [{
//     id: 'hikari', name: 'CHARACTER TWO - HIKARI', look: '1girl, long straight hair, …',
//     note: 'Hikari, the protagonist (human-readable only)',
//     variants: [{ id: '15_nude', name: 'NUDE 15', look: '15 years old, completely naked', note: '15 years old, naked' }],
//   }]
//   Items with type = 'character' in page.items[] only store ref + variant + caption (+ bbox), never appearance.
//
// The base look only holds things that "never change" (face, eyes, hair, skin tone, body-type baseline);
// anything that varies — age, outfit, nudity, props — goes into variants. One character → any number of variants.
// A character item with no variant just uses the base look (old data, and characters with no diffs, still work).
//
// config/manga.mjs does not know this structure: it only receives a resolveCharacter(ref, variant) callback.
// How the prompt is composed is config's job; where the data comes from is this file's job.

/** Project character list (always returns an array) */
export function projectCharacters(project) {
  return Array.isArray(project?.characters) ? project.characters : [];
}

/** id cleanup: lowercase ASCII; refs / variants in pages always take this form */
export function cleanCharacterId(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '');
}

/** Internal alias */
const cleanId = cleanCharacterId;

/** A character's variants array (always returns an array) */
export function variantsOf(character) {
  return Array.isArray(character?.variants) ? character.variants : [];
}

/** Find a variant by id, or null if not found */
export function variantOf(character, variantId) {
  if (!variantId) return null;
  return variantsOf(character).find((variant) => variant.id === variantId) || null;
}

/**
 * Find a character by id, or null if not found.
 * When a variant is given, return a shadow character built from "base + variant" (name carries the variant tag, look is merged),
 * so castLine in config only reads name / look and doesn't need to know variants exist.
 *
 * Variant id given but not found → return the base character with a missingVariant attached, so the compiler emits a warning.
 */
export function characterById(project, id, variantId) {
  if (!id) return null;
  const char = projectCharacters(project).find((item) => item.id === id) || null;
  if (!char) return null;
  if (!variantId) return char;

  const variant = variantOf(char, variantId);
  if (!variant) return { ...char, missingVariant: String(variantId) };

  const base = String(char.look || '').trim();
  const extra = String(variant.look || '').trim();
  return {
    ...char,
    variant: variant.id,
    name: `${char.name} (${variant.name || variant.id})`,
    look: [base, extra].filter(Boolean).join(', '),
  };
}

/** Character ids used on this page (deduped, in order of appearance) — for the UI's "characters on this page" checkboxes */
export function characterRefsOfPage(page) {
  const seen = new Set();
  const ids = [];
  for (const item of page?.items || []) {
    if (item.type !== 'character' || !item.ref || seen.has(item.ref)) continue;
    seen.add(item.ref);
    ids.push(item.ref);
  }
  return ids;
}

/** Cleaning before saving: id to lowercase ASCII, dedupe, keep only id/name/look/note/variants */
export function normalizeCharacters(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const id = cleanId(raw?.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const name = String(raw?.name || '').trim() || id;
    const look = String(raw?.look || '').trim();
    const note = String(raw?.note || '').trim();
    const entry = { id, name, look };
    if (note) entry.note = note;
    const variants = normalizeVariants(raw?.variants);
    if (variants.length) entry.variants = variants;
    out.push(entry);
  }
  return out;
}

/** Variant cleaning: dedupe ids within the same character, drop entries with no look */
export function normalizeVariants(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const id = cleanId(raw?.id);
    if (!id || seen.has(id)) continue;
    const look = String(raw?.look || '').trim();
    if (!look) continue;
    seen.add(id);
    const name = String(raw?.name || '').trim() || id;
    const note = String(raw?.note || '').trim();
    out.push({ id, name, look, ...(note ? { note } : {}) });
  }
  return out;
}
