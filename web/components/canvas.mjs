// Canvas: draw each item as a labeled box.
import { canvasLabel } from '../../config/manga.mjs';
//
// No real speech-bubble shapes -- clarity beats visual fidelity:
//   Panels: label "Panel - wide / rect", content is the image description
//   Text: labels like [Narration] [Dialogue] ..., content is the line
// Boxes are translucent so they stand out from the generated image underneath.

import { html, useRef, useState, useEffect } from '../lib.mjs';

const MIN_SIZE = 40;
const SNAP = 6;

/** Type color: derived deterministically from the name. Border is always solid; fill opacity comes from the "Fill" slider at top right */
function typeColor(name, alpha = 0.5) {
  let hash = 0;
  for (const ch of String(name || '')) hash = (hash * 31 + ch.codePointAt(0)) % 997;
  const hue = Math.round((hash * 137.508) % 360);
  return {
    fill: `hsla(${hue}, 50%, 88%, ${alpha})`,
    stroke: `hsla(${hue}, 62%, 34%, 0.95)`,
  };
}

function isVertical(page, item) {
  if (typeof item.vertical === 'boolean') return item.vertical;
  return page.vertical !== false;
}

/** Vertical: N chars per column, right to left, centered overall */
function verticalColumns(text, bbox, fs) {
  const [x1, y1, x2, y2] = bbox;
  const perCol = Math.max(1, Math.floor((y2 - y1 - fs) / (fs * 1.1)));
  const chars = [...String(text || '')];
  const cols = [];
  for (let i = 0; i < chars.length; i += perCol) cols.push(chars.slice(i, i + perCol));
  const step = fs * 1.1;
  const total = Math.max(1, cols.length) * step;
  const startX = (x1 + x2) / 2 + total / 2 - step / 2;
  const rows = Math.min(perCol, cols[0]?.length || 1);
  const startY = (y1 + y2) / 2 - (rows * step) / 2 + fs * 0.4;
  return cols.map((col, i) => ({ x: startX - i * step, y: startY, chars: col }));
}

/** Horizontal: wrap by width, centered overall */
function horizontalLines(text, bbox, fs) {
  const [x1, y1, x2, y2] = bbox;
  const perLine = Math.max(1, Math.floor((x2 - x1 - 12) / (fs * 1.02)));
  const lines = [];
  for (const raw of String(text || '').split('\n')) {
    const chars = [...raw];
    for (let i = 0; i < chars.length; i += perLine) lines.push(chars.slice(i, i + perLine).join(''));
    if (!chars.length) lines.push('');
  }
  const maxLines = Math.max(1, Math.floor((y2 - y1 - 24) / (fs * 1.35)));
  const shown = lines.slice(0, maxLines);
  const startY = (y1 + y2) / 2 - (shown.length * fs * 1.35) / 2 + fs;
  return shown.map((line, i) => ({ x: (x1 + x2) / 2, y: startY + i * fs * 1.35, text: line }));
}



/** Rounded rectangle with an optional small curved tail on its bottom edge. */
function roundRectPath(x1, y1, x2, y2, tail) {
  const r = Math.min(18, (y2 - y1) * 0.22);
  const bottom = tail ? y2 - tail.h : y2;
  const p = [`M ${x1 + r} ${y1}`, `H ${x2 - r}`, `Q ${x2} ${y1} ${x2} ${y1 + r}`, `V ${bottom - r}`, `Q ${x2} ${bottom} ${x2 - r} ${bottom}`];
  if (tail) {
    p.push(`H ${tail.right}`);
    p.push(`Q ${tail.tip + 4} ${bottom + 2} ${tail.tip} ${tail.y}`);
    p.push(`Q ${tail.left - 4} ${bottom + 2} ${tail.left} ${bottom}`);
  }
  p.push(`H ${x1 + r}`, `Q ${x1} ${bottom} ${x1} ${bottom - r}`, `V ${y1 + r}`, `Q ${x1} ${y1} ${x1 + r} ${y1}`, 'Z');
  return p.join(' ');
}

/** Shaky, wavy outline for a trembling voice. */
function wavyRectPoints(x1, y1, x2, y2, amp = 5) {
  const pts = [];
  const edges = [
    [x1, y1, x2, y1],
    [x2, y1, x2, y2],
    [x2, y2, x1, y2],
    [x1, y2, x1, y1],
  ];
  for (const [ax, ay, bx, by] of edges) {
    const steps = 18;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const off = Math.sin(t * Math.PI * 8) * amp;
      const nx = ay === by ? 0 : off;
      const ny = ax === bx ? 0 : off;
      pts.push(`${(ax + (bx - ax) * t + nx).toFixed(1)},${(ay + (by - ay) * t + ny).toFixed(1)}`);
    }
  }
  return pts.join(' ');
}

/** Oval with a small curved tail near the bottom-left. */
function ovalTailPath(x1, y1, x2, y2) {
  const rx = (x2 - x1) / 2 - 4;
  const tailH = Math.min(24, (y2 - y1) * 0.16);
  const by = y2 - tailH;
  const ry = (by - y1) / 2 - 4;
  const cx = (x1 + x2) / 2;
  const ey = (y1 + by) / 2;
  const aL = Math.PI * 0.62;
  const aR = Math.PI * 0.48;
  const lx = cx + rx * Math.cos(aL);
  const ly = ey + ry * Math.sin(aL);
  const rx2 = cx + rx * Math.cos(aR);
  const ry2 = ey + ry * Math.sin(aR);
  const tip = x1 + (x2 - x1) * 0.22;
  return `M ${rx2.toFixed(1)} ${ry2.toFixed(1)} L ${tip.toFixed(1)} ${y2} L ${lx.toFixed(1)} ${ly.toFixed(1)} A ${rx.toFixed(1)} ${ry.toFixed(1)} 0 1 1 ${rx2.toFixed(1)} ${ry2.toFixed(1)} Z`;
}

/** Ready-made overlay shapes: real white speech bubbles and title strips, drawn over the generated image. */
function OverlayShape({ item, selected }) {
  const [x1, y1, x2, y2] = item.bbox;
  const w = Math.max(40, x2 - x1);
  const h = Math.max(30, y2 - y1);
  const cx = (x1 + x2) / 2;
  const cls = selected ? 'bubble-shape sel' : 'bubble-shape';

  if (item.type === 'title') {
    return html`<rect class=${cls} x=${x1} y=${y1} width=${w} height=${h} />`;
  }

  const kind = item.kind || 'speech';
  if (kind === 'narration') {
    return html`<rect class=${cls} x=${x1} y=${y1} width=${w} height=${h} />`;
  }
  if (kind === 'narration-bare' || kind === 'sfx') return null;

  const tailH = Math.min(24, h * 0.16);
  const bodyBottom = y2 - tailH;
  const tail = { h: tailH, y: y2, left: x1 + w * 0.22, right: x1 + w * 0.36, tip: x1 + w * 0.28 };

  if (kind === 'shout') {
    const cy = (y1 + bodyBottom) / 2;
    const rrx = w / 2 - 4;
    const rry = (bodyBottom - y1) / 2 - 4;
    const points = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const r = i % 2 ? 0.88 : 1;
      points.push(`${(cx + rrx * r * Math.cos(a)).toFixed(1)},${(cy + rry * r * Math.sin(a)).toFixed(1)}`);
    }
    return html`<polygon class=${cls} points=${points.join(' ')} />`;
  }

  if (kind === 'whisper' || kind === 'thought') {
    const cy = (y1 + bodyBottom) / 2;
    const rrx = w / 2 - 8;
    const rry = (bodyBottom - y1) / 2 - 6;
    return [
      html`<ellipse class=${cls} cx=${cx} cy=${cy} rx=${rrx} ry=${rry} />`,
      ...[0, 1, 2].map((i) => html`<circle class=${cls}
        cx=${kind === 'thought' ? cx + rrx * 0.5 + i * 12 : cx - rrx * 0.4 + i * 12}
        cy=${bodyBottom + 4 + i * 9}
        r=${kind === 'thought' ? 8 - i * 2 : 4 - i} />`),
    ];
  }

  if (kind === 'tremble') {
    return html`<polygon class=${cls} points=${wavyRectPoints(x1, y1, x2, y2)} />`;
  }

  if (kind === 'heart') {
    const cy = (y1 + y2) / 2;
    const rrx = w / 2 - 8;
    const rry = h / 2 - 8;
    const heart = (hx, hy, hrx, hry) =>
      `M ${hx} ${hy + hry * 0.75} C ${hx - hrx * 1.15} ${hy - hry * 0.1} ${hx - hrx * 0.55} ${hy - hry * 1.05} ${hx} ${hy - hry * 0.35} C ${hx + hrx * 0.55} ${hy - hry * 1.05} ${hx + hrx * 1.15} ${hy - hry * 0.1} ${hx} ${hy + hry * 0.75} Z`;
    return [
      html`<path class=${cls} d=${heart(cx, cy, rrx, rry)} />`,
      html`<path class=${cls} d=${heart(x1 + w * 0.16, y2 - 14, 12, 10)} />`,
      html`<path class=${cls} d=${heart(x1 + w * 0.3, y2 - 6, 8, 7)} />`,
    ];
  }

  if (kind === 'speech-notail') {
    return html`<path class=${cls} d=${roundRectPath(x1, y1, x2, y2, null)} />`;
  }

  if (kind === 'oval') {
    return html`<path class=${cls} d=${ovalTailPath(x1, y1, x2, y2)} />`;
  }

  return html`<path class=${cls} d=${roundRectPath(x1, y1, x2, y2, tail)} />`;
}

function ItemBox({ item, page, index, selected, primary, fillAlpha, characters }) {
  const [x1, y1, x2, y2] = item.bbox;
  const w = Math.max(0, x2 - x1);
  const h = Math.max(0, y2 - y1);
  const isBubble = item.type === 'bubble';
  const isTitle = item.type === 'title';
  const isOverlay = isBubble || isTitle;
  const isNative = item.type === 'native';
  const character =
    item.type === 'character' ? (characters || []).find((c) => c.id === item.ref) : null;
  const variant =
    character && item.variant
      ? (character.variants || []).find((v) => v.id === item.variant)
      : null;
  const color = typeColor(item.type, fillAlpha);

  const label =
    item.type === 'character'
      ? `Character - ${character?.name || item.ref || 'None'}${variant ? ` · ${variant.name}` : ''}`
      : canvasLabel(item, index, { page, characters });

  const fs = isOverlay
    ? Math.max(12, Number(item.size) || Math.min(w / 9, h / 3.2, 42))
    : Math.max(17, Math.min(w / 13, h / 4.5, 30));
  // The canvas shows the human-facing note first; the English prompt is for the model, not for people
  const look = [character?.look, variant?.look].filter(Boolean).join(', ');
  const body = isOverlay
    ? item.text || ''
    : item.note ||
      (item.type === 'character'
        ? item.desc || look || ''
        : isNative
          ? item.text || item.caption
          : item.desc || item.caption);

  // The canvas is only a layout preview: text is always shown horizontally; vertical settings only affect the generated prompt
  const vertical = false;
  const cols = vertical ? verticalColumns(body, item.bbox, fs) : [];
  const rows = !vertical ? horizontalLines(body, item.bbox, fs) : [];

  const textNode = vertical
    ? cols.map((col) => html`<text class="item-text" x=${col.x} y=${col.y} font-size=${fs} text-anchor="middle">
        ${col.chars.map((ch, i) => html`<tspan x=${col.x} dy=${i === 0 ? 0 : fs * 1.1}>${ch}</tspan>`)}
      </text>`)
    : rows.map((row) => html`<text class="item-text" x=${row.x} y=${row.y} font-size=${fs} text-anchor="middle">${row.text}</text>`);

  if (isOverlay) {
    const halo = item.kind === 'narration-bare' || item.kind === 'sfx';
    const align = item.align || 'center';
    const anchor = align === 'left' ? 'start' : align === 'right' ? 'end' : 'middle';
    const tx = align === 'left' ? x1 + 12 : align === 'right' ? x2 - 12 : (x1 + x2) / 2;
    const cls = `overlay-text font-${item.font || 'sans'}${isTitle ? ' title-text' : ''}${halo ? ' halo' : ''}`;
    return html`<g>
      <${OverlayShape} item=${item} selected=${selected} />
      ${rows.map((row) => html`<text class=${cls} x=${tx} y=${row.y} font-size=${fs} text-anchor=${anchor}>${row.text}</text>`)}
    </g>`;
  }

  return html`<g>
    <rect
      style=${'fill:' + color.fill + ';stroke:' + color.stroke}
      class=${`item-box ${item.type}${selected ? ' sel' : ''}${selected && !primary ? ' sel-multi' : ''}`}
      x=${x1}
      y=${y1}
      width=${w}
      height=${h}
      rx=${0}
    />
    <text class="item-tag" x=${x1 + 5} y=${y1 + 13}>${label}</text>
    ${textNode}
  </g>`;
}

export default function Canvas({ page, image, showBoxes = true, grid = 4, scale, selection, fillAlpha = 0.5, characters = [], onSelect, onBegin, onChange, onCommit }) {
  const [W, H] = page.size;
  const svgRef = useRef(null);
  const dragRef = useRef(null);
  const [guides, setGuides] = useState([]);

  function pointOf(event) {
    const rect = svgRef.current.getBoundingClientRect();
    return { x: ((event.clientX - rect.left) / rect.width) * W, y: ((event.clientY - rect.top) / rect.height) * H };
  }

  function edges() {
    const xs = [0, W / 2, W];
    const ys = [0, H / 2, H];
    for (const item of page.items) {
      xs.push(item.bbox[0], item.bbox[2]);
      ys.push(item.bbox[1], item.bbox[3]);
    }
    return { xs, ys };
  }

  function snap(value, candidates) {
    let best = value;
    let dist = SNAP + 1;
    for (const c of candidates) {
      const d = Math.abs(value - c);
      if (d < dist) {
        dist = d;
        best = c;
      }
    }
    return dist <= SNAP ? best : value;
  }

  function idsOf(sel) {
    if (!sel) return [];
    if (Array.isArray(sel.ids) && sel.ids.length) return sel.ids;
    return sel.id ? [sel.id] : [];
  }

  /** All elements under the pointer, topmost first (later items in the array draw on top) */
  function stackAt(pt) {
    return [...page.items]
      .reverse()
      .filter((it) => pt.x >= it.bbox[0] && pt.x <= it.bbox[2] && pt.y >= it.bbox[1] && pt.y <= it.bbox[3]);
  }

  /**
   * Hit-testing rules:
   *   Alt + click  -> cycle one layer down through the stack (select the panel below)
   *   Shift + click -> add to / remove from selection
   *   Plain click    -> select the topmost; if already selected, keep the whole group as is
   */
  function onCanvasDown(event) {
    if (event.button !== 0) return;
    const hits = stackAt(pointOf(event)).filter((it) => showBoxes || it.type === 'bubble' || it.type === 'title');
    const held = idsOf(selection);

    if (!hits.length) {
      if (!event.shiftKey) onSelect?.(null);
      return;
    }
    // Stop the browser from panning the page while a panel/bubble is being dragged on touch screens.
    event.preventDefault();

    let target;
    if (event.altKey) {
      const index = hits.findIndex((it) => it.id === selection?.id);
      target = hits[(index + 1) % hits.length];
    } else {
      target = hits.find((it) => held.includes(it.id)) || hits[0];
    }

    let ids;
    if (event.shiftKey) {
      ids = held.includes(target.id) ? held.filter((id) => id !== target.id) : [...held, target.id];
      if (!ids.length) {
        onSelect?.(null);
        return;
      }
    } else if (held.includes(target.id)) {
      ids = held;
    } else {
      ids = [target.id];
    }

    const primary = ids.includes(selection?.id) ? selection.id : target.id;
    // A click without drag in multi-select collapses to a single selection
    const collapse = !event.shiftKey && !event.altKey && ids.length > 1 ? target.id : null;
    onSelect?.({ kind: target.type, id: primary, ids });
    onBegin?.();
    startDrag(event, ids, 'move', primary, collapse);
  }

  function startDrag(event, ids, mode, primary, collapse = null) {
    const origin = {};
    for (const id of ids) {
      const item = page.items.find((it) => it.id === id);
      if (item) origin[id] = [...item.bbox];
    }
    if (!origin[primary]) return;
    dragRef.current = { ids: Object.keys(origin), primary, mode, start: pointOf(event), origin, moved: false, collapse };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp, { once: true });
  }

  function onMove(event) {
    const drag = dragRef.current;
    if (!drag) return;
    const base = drag.origin[drag.primary];
    if (!base) return;
    const pt = pointOf(event);
    const dx = pt.x - drag.start.x;
    const dy = pt.y - drag.start.y;
    const step = Math.max(1, Number(grid) || 4);
    const round = (v) => Math.round(v / step) * step;

    if (drag.mode === 'move') {
      const moved = [base[0] + dx, base[1] + dy, base[2] + dx, base[3] + dy];
      const { xs, ys } = edges();
      const ox = snap(moved[0], xs) - moved[0];
      const oy = snap(moved[1], ys) - moved[1];
      setGuides(
        Math.abs(ox) > 0.5 || Math.abs(oy) > 0.5
          ? [
              ...(Math.abs(ox) > 0.5 ? [{ x: moved[0] + ox, y1: 0, y2: H }] : []),
              ...(Math.abs(oy) > 0.5 ? [{ y: moved[1] + oy, x1: 0, x2: W }] : []),
            ]
          : []
      );
      drag.moved = true;
      onChange?.(
        drag.ids.map((id) => {
          const b = drag.origin[id];
          return { id, bbox: [b[0] + dx + ox, b[1] + dy + oy, b[2] + dx + ox, b[3] + dy + oy].map(round) };
        })
      );
      return;
    }

    // Handles: modify only one
    const [x1, y1, x2, y2] = base;
    const bbox = [x1, y1, x2, y2];
    if (drag.mode.includes('w')) bbox[0] = x1 + dx;
    if (drag.mode.includes('e')) bbox[2] = x2 + dx;
    if (drag.mode.includes('n')) bbox[1] = y1 + dy;
    if (drag.mode.includes('s')) bbox[3] = y2 + dy;
    if (bbox[2] - bbox[0] < MIN_SIZE) {
      if (drag.mode.includes('w')) bbox[0] = bbox[2] - MIN_SIZE;
      else bbox[2] = bbox[0] + MIN_SIZE;
    }
    if (bbox[3] - bbox[1] < MIN_SIZE) {
      if (drag.mode.includes('n')) bbox[1] = bbox[3] - MIN_SIZE;
      else bbox[3] = bbox[1] + MIN_SIZE;
    }

    drag.moved = true;
    onChange?.([{ id: drag.primary, bbox: bbox.map(round) }]);
  }


  function onUp() {
    const drag = dragRef.current;
    window.removeEventListener('pointermove', onMove);
    setGuides([]);
    dragRef.current = null;
    if (!drag) return;
    if (drag.moved) return onCommit?.();
    if (drag.collapse) {
      const item = page.items.find((it) => it.id === drag.collapse);
      if (item) onSelect?.({ kind: item.type, id: item.id, ids: [item.id] });
    }
  }

  useEffect(() => () => window.removeEventListener('pointermove', onMove), []);

  const handles = (bbox) => {
    const [x1, y1, x2, y2] = bbox;
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2;
    return [
      ['nw', x1, y1],
      ['n', mx, y1],
      ['ne', x2, y1],
      ['e', x2, my],
      ['se', x2, y2],
      ['s', mx, y2],
      ['sw', x1, y2],
      ['w', x1, my],
    ];
  };

  const selIds = idsOf(selection);
  const primaryId = selection?.id || selIds[selIds.length - 1] || null;
  const selectedItem = primaryId ? page.items.find((it) => it.id === primaryId) : null;
  const panelIndex = (item) => page.items.filter((it) => it.type === 'panel').findIndex((it) => it.id === item.id);

  return html`<div class="page-frame">
    <div class="paper" style=${`width:${W * scale}px;height:${H * scale}px`}>
      <svg
        ref=${svgRef}
        viewBox=${`0 0 ${W} ${H}`}
        width=${W * scale}
        height=${H * scale}
        onPointerDown=${onCanvasDown}
      >
        <rect x="0" y="0" width=${W} height=${H} fill="#ffffff" />
        ${image ? html`<image href=${image} x="0" y="0" width=${W} height=${H} preserveAspectRatio="xMidYMid slice" opacity="1" />` : null}

        ${showBoxes ? page.items.filter((it) => it.type !== 'bubble' && it.type !== 'title').map((item, i) => html`<${ItemBox}
          key=${item.id}
          item=${item}
          page=${page}
          index=${item.type === 'panel' ? panelIndex(item) : i}
          selected=${selIds.includes(item.id)}
          primary=${item.id === primaryId}
          fillAlpha=${fillAlpha}
          characters=${characters}
        />`) : null}
        ${page.items.filter((it) => it.type === 'bubble' || it.type === 'title').map((item) => html`<${ItemBox}
          key=${item.id}
          item=${item}
          page=${page}
          index=${0}
          selected=${selIds.includes(item.id)}
          primary=${item.id === primaryId}
          fillAlpha=${fillAlpha}
          characters=${characters}
        />`)}

        ${guides.map((g) =>
          g.x !== undefined
            ? html`<line class="guide" x1=${g.x} y1=${g.y1} x2=${g.x} y2=${g.y2} />`
            : html`<line class="guide" x1=${g.x1} y1=${g.y} x2=${g.x2} y2=${g.y} />`
        )}

        ${showBoxes && selectedItem && selIds.length === 1
          ? handles(selectedItem.bbox).map(
              ([mode, x, y]) =>
                html`<rect
                  class=${`handle ${mode}`}
                  x=${x - 6}
                  y=${y - 6}
                  width="12"
                  height="12"
                  onPointerDown=${(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    startDrag(e, [selectedItem.id], mode, selectedItem.id);
                  }}
                />`
            )
          : null}
      </svg>
    </div>
  </div>`;
}
