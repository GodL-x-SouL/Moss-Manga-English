// Validation: turns the checklist in section 7 of the MOSS Layout document into code.
// level=error blocks generation; level=warn only reports a warning.

import { pageSize } from './manga-doc.mjs';
import { itemType, typeOption } from '../config/manga.mjs';

const ALLOWED_TOP = new Set(['summary', 'items', 'bbox_coord_space', 'bbox_format']);
const ALLOWED_ITEM = new Set(['label', 'caption', 'bbox', 'text', 'tags', 'palette']);
const ALLOWED_SUMMARY = new Set(['meta', 'canvas', 'caption', 'palette']);
const FORBIDDEN = ['children', 'parent', 'id', 'elements', 'boxes', 'layout'];

const MIN_SIDE = 40;

export function validatePage(page, doc) {
  const out = [];
  const size = pageSize(page);
  const add = (level, code, message, target) => out.push({ level, code, message, target });

  if (size.width % 16 !== 0 || size.height % 16 !== 0) {
    add('error', 'size.grid', `Canvas dimensions must be multiples of 16; current size is ${size.width}×${size.height}`);
  }

  const items = page.items || [];
  if (!items.length) add('error', 'page.empty', 'This page has no content yet');

  items.forEach((item, i) => {
    const name = `Item ${i + 1}`;
    if (!itemType(item.type)) {
      add('error', 'item.type', `${name} has an unrecognized type "${item.type}"`, item.id);
      return;
    }

    const [x1, y1, x2, y2] = item.bbox;
    // Text items may have very small boxes (sound effects, name plates); don't size-check them
    const isText = item.type === 'bubble' || (item.type === 'native' && item.label === 'text');
    if (!isText && (x2 - x1 < MIN_SIDE || y2 - y1 < MIN_SIDE)) {
      add('warn', 'item.tiny', `${name} is too small (${Math.round(x2 - x1)}×${Math.round(y2 - y1)}); the model may not be able to draw any content`, item.id);
    }

    if (item.type === 'panel') {
      const shape = typeOption('panel', 'shape', item.shape);
      if (!shape?.bleed && (x1 < 0 || y1 < 0 || x2 > size.width || y2 > size.height)) {
        add('warn', 'panel.out', `${name} extends beyond the canvas; content may be cropped`, item.id);
      }
      if (!item.desc?.trim() && !item.caption?.trim())
        add('warn', 'panel.blank', `${name} has no scene description; only an empty frame will be drawn`, item.id);
      if (!shape) add('warn', 'panel.shape', `${name} has an unrecognized shape "${item.shape}"`, item.id);
    }

    if (item.type === 'native') {
      if (!item.caption?.trim()) add('warn', 'native.blank', `${name} is a native item but has no caption`, item.id);
    }
  });

  if (doc) checkDocShape(doc, add);
  return out;
}

function checkDocShape(doc, add) {
  for (const key of Object.keys(doc)) {
    if (!ALLOWED_TOP.has(key)) add('error', 'doc.key', `Unexpected top-level field "${key}"; the model will fail to parse it`);
  }
  for (const key of Object.keys(doc.summary || {})) {
    if (!ALLOWED_SUMMARY.has(key)) add('error', 'doc.summary.key', `Unexpected field "${key}" in summary`);
  }
  if (!doc.summary?.caption?.trim()) add('error', 'doc.caption', 'summary.caption is empty');
  if (doc.bbox_coord_space !== 'abs_centralized') add('error', 'doc.coord', 'bbox_coord_space must be abs_centralized');
  if (doc.bbox_format !== 'yxyx') add('error', 'doc.format', 'bbox_format must be yxyx');
  if (!Array.isArray(doc.items) || doc.items.length === 0) {
    add('error', 'doc.items', 'items cannot be empty');
    return;
  }
  doc.items.forEach((item, i) => {
    for (const key of Object.keys(item)) {
      if (!ALLOWED_ITEM.has(key)) add('error', 'doc.item.key', `Unexpected field "${key}" in items[${i}]`);
      if (FORBIDDEN.includes(key)) add('error', 'doc.item.forbidden', `Forbidden field "${key}" found in items[${i}]`);
    }
    if (!['object', 'character', 'text'].includes(item.label)) {
      add('error', 'doc.item.label', `Invalid label "${item.label}" at items[${i}].label`);
    }
    if (!Array.isArray(item.bbox) || item.bbox.length !== 4 || item.bbox.some((v) => !Number.isInteger(v))) {
      add('error', 'doc.item.bbox', `items[${i}].bbox must be four integers`);
    } else if (!(item.bbox[0] < item.bbox[2] && item.bbox[1] < item.bbox[3])) {
      add('error', 'doc.item.bbox.order', `items[${i}].bbox must satisfy y_min<y_max and x_min<x_max`);
    }
    if (item.label === 'text' && !item.text) add('error', 'doc.item.text', `items[${i}] is a text item but is missing text`);
    if (item.tags !== undefined && (!Array.isArray(item.tags) || item.tags.some((t) => typeof t !== 'string'))) {
      add('error', 'doc.item.tags', `items[${i}].tags must be an array of strings`);
    }
    if (item.palette !== undefined) {
      const bad = !Array.isArray(item.palette) || item.palette.some((c) => !/^#[0-9A-F]{6}$/i.test(String(c)));
      if (bad) add('error', 'doc.item.palette', `items[${i}].palette must be an array of #RRGGBB strings`);
    }
    if (!item.caption?.trim()) add('error', 'doc.item.caption', `items[${i}].caption is empty`);
  });
}

export function blocking(warnings) {
  return warnings.filter((w) => w.level === 'error');
}
