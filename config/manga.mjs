// Manga dialect: every convention this project makes about "manga".
//
// Page fields, item types, enum vocabularies, sentence templates, and summary writing all live in this one file.
// The engine and the web app import this file directly and use the data and query functions exported below.

const pick = (list, value) =>
    list.find((option) => option.value === value) || null;

// ---------------------------------------------------------------- Vocabulary
// Every entry is { value, label, phrase?, ... }: value is stored in JSON, label is what shows in the UI,
// phrase is the English sentence composed into the prompt. Extra keys are explained by the entry itself; no need to look elsewhere.

/** Panel shapes: bleed = may extend beyond the canvas */
export const SHAPES = [
    {
        value: 'rect',
        label: 'Rectangle',
        phrase: 'rectangular panel',
    },
    {
        value: 'slant-top',
        label: 'Slanted top edge',
        phrase: 'panel with a slanted top edge',
    },
    {
        value: 'slant-side',
        label: 'Slanted side edge',
        phrase: 'panel with a slanted side edge',
    },
    {
        value: 'bleed-top',
        label: 'Bleed · Top',
        phrase: 'panel bleeding off the top edge, no border',
        bleed: true,
    },
    {
        value: 'bleed-bottom',
        label: 'Bleed · Bottom',
        phrase: 'panel bleeding off the bottom edge, no border',
        bleed: true,
    },
    {
        value: 'bleed-left',
        label: 'Bleed · Left',
        phrase: 'panel bleeding off the left edge, no border',
        bleed: true,
    },
    {
        value: 'bleed-right',
        label: 'Bleed · Right',
        phrase: 'panel bleeding off the right edge, no border',
        bleed: true,
    },
    {
        value: 'bleed-all',
        label: 'Full bleed',
        phrase: 'full-bleed panel, no border',
        bleed: true,
    },
    {
        value: 'circle',
        label: 'Circle',
        phrase: 'circular panel',
    },
];

/** Borders */
export const FRAMES = [
    {
        value: 'border',
        label: 'Outline',
        phrase: 'crisp black panel border',
    },
    {
        value: 'none',
        label: 'No border',
        phrase: 'no border',
    },
    { value: 'thick', label: 'Thick border', phrase: 'heavy black panel border' },
];

/** Camera / shot size */
export const CAMERAS = [
    { value: 'eye', label: 'Eye level', phrase: 'eye-level shot' },
    { value: 'high', label: 'High angle', phrase: 'high-angle shot looking down' },
    { value: 'low', label: 'Low angle', phrase: 'low-angle shot looking up' },
    { value: 'wide', label: 'Wide shot', phrase: 'wide establishing shot' },
    { value: 'medium', label: 'Medium shot', phrase: 'medium shot' },
    { value: 'close', label: 'Close-up', phrase: 'close-up' },
    { value: 'xclose', label: 'Extreme close-up', phrase: 'extreme close-up' },
    { value: 'ots', label: 'Over the shoulder', phrase: 'over-the-shoulder shot' },
    {
        value: 'dutch',
        label: 'Dutch angle',
        phrase: 'dutch angle with a tilted horizon',
    },
];

/**
 * Art style: the overall tone of the whole page.
 * phrase goes at the start of the summary (written only once; its word order influences every item that follows), meta goes into summary.meta.
 */
export const STYLES = [
    {
        value: 'mono',
        label: 'Black & white screentone',
        meta: [
            'comic',
            'multi_panel',
            'digital_painting',
            'monochrome',
            'japanese manga page',
        ],
        phrase: 'STRICTLY BLACK AND WHITE MANGA PAGE, ONE-COLOUR PRINT. Black ink lines on bare white paper, grey screentone dot patterns only. ZERO COLOUR: no flesh colour, no skin tone, no colour wash, no colour glow. Skin is flat pale GREY halftone with black line shading. Shadows are dense black crosshatching; highlights are untouched white paper.',
    },
    {
        value: 'color',
        label: 'Color',
        meta: [
            'comic',
            'multi_panel',
            'digital_painting',
            'full color',
            'japanese manga page',
        ],
        phrase: 'High-taste, fully colored vertical 2D digital painting comic, clean ink lineart with soft muted colouring.',
    },
    {
        value: 'sketch',
        label: 'Line art',
        meta: ['comic', 'multi_panel', 'digital_painting', 'monochrome'],
        phrase: 'High-taste, vertical 2D manga lineart, black ink lines only on white paper, no tone, no colour.',
    },
    {
        value: 'real',
        label: 'Photorealistic',
        meta: ['photorealistic', 'real human', 'live action', 'cinematic', 'multi_panel'],
        phrase:
            'PHOTOREALISTIC LIVE-ACTION MANGA PAGE. Photographed on a real set with real human actors: natural skin with visible pores and fine hairs, real fabric, real props, practical lighting with soft shadows, shallow depth of field, subtle photographic grain, true-to-life anatomy and hands. Every image inside the panels is a photograph, composited into the manga page layout.',
    },
    {
        value: '3d',
        label: '3D',
        meta: ['3d render', 'cgi', 'stylized 3d', 'cinematic', 'multi_panel'],
        phrase:
            'STYLIZED 3D RENDERED MANGA PAGE. Rendered in a modern 3D engine: physically based materials, subsurface-scattered skin, soft studio lighting, real depth of field, clean anti-aliased edges, fine surface detail, subtle ambient occlusion, rounded volumetric forms with true depth and thickness. Every image inside the panels is a 3D render, composited into the manga page layout.',
    },
];

/**
 * Text carriers. Tail direction is no longer specified by a field: a bubble's form is determined only by kind,
 * while position and speaker are written into desc (e.g.: in the TOP LEFT of PANEL ONE, SPOKEN BY CHARACTER ONE - SHION).
 */
export const BUBBLES = [
    {
        value: 'speech',
        label: 'Dialogue',
        phrase: 'white rounded speech bubble, thin black outline',
    },
    {
        value: 'oval',
        label: 'Oval bubble',
        phrase: 'white oval speech bubble, thin black outline',
    },
    {
        value: 'speech-notail',
        label: 'Dialogue · No tail',
        // Use when the speaker is off-frame, or when you don't want the tail pointing at anyone: no tail, no point
        phrase: 'white oval speech bubble, thin black outline, no tail, no point, round bubbles',
    },
    {
        value: 'shout',
        label: 'Shout',
        phrase: 'jagged spiky speech bubble',
    },
    {
        value: 'whisper',
        label: 'Whisper',
        phrase: 'small round white speech bubble, tail of tiny circles',
    },
    {
        value: 'tremble',
        label: 'Trembling',
        phrase: 'white speech bubble with a shaky wavy outline',
    },
    {
        value: 'thought',
        label: 'Thought',
        phrase: 'white cloud-shaped thought bubble, scalloped edge',
    },
    {
        value: 'heart',
        label: 'Heart',
        phrase: 'speech bubble with a dashed outline',
    },
    {
        value: 'narration',
        label: 'Narration · Boxed',
        // Stays readable even over busy artwork; a common small white box in Japanese manga
        phrase: 'narration in a plain white rectangular box with a thin black border',
    },
    {
        value: 'narration-bare',
        label: 'Narration · Bare text',
        // No box: text sits directly on the artwork, floating thanks to a thin white outline
        phrase: 'narration printed directly on the artwork, no box, thin white outline',
    },
    {
        value: 'sfx',
        label: 'Sound effect',
        phrase: 'hand-lettered sound effect, bold brush strokes, no bubble',
    },
];

/** MOSS labels for native items, fixed to these three formats */
export const MOSS_LABELS = [
    { value: 'object', label: 'object' },
    { value: 'character', label: 'character' },
    { value: 'text', label: 'text' },
];

// ---------------------------------------------------------------- Characters
// A character panel only recognizes "who this is" (ref), an optional "which variant" (variant),
// and "what to draw in this panel" (desc, written in full by the author).
// Appearance lives in the project's character list and is only used to compose the character list at the end of the summary;
// the merge of "base appearance + variant appearance" is done in the engine before being passed in, so here we only read the merged look.
// This file does not know what a project/archive looks like; it gets data through the resolveCharacter callback.

/** One row in the summary character list: name + appearance (base + variant, merged by the engine before being passed in) */
function castLine(item, resolveCharacter) {
    const char = resolveCharacter
        ? resolveCharacter(item.ref, item.variant)
        : null;
    return {
        name: char?.name || item.ref || 'character',
        text: String(char?.look || '').trim(),
    };
}

// ---------------------------------------------------------------- Sentence templates
// All fixed sentences in the compiler that go into the prompt; {xxx} are placeholders.

export const SNIPPETS = {
    panelCount: 'The page is divided into {n} {panels}. {order}',
    readingOrder: 'Panels are read RIGHT TO LEFT, top to bottom.',
    textLock:
        'This page has exactly {panels} panel(s) and exactly {texts} text element(s). Render ONLY the text listed below, with the exact wording given. Do NOT invent any additional dialogue, speech bubble, caption, sound effect or lettering, and do not fill empty space with text — any text that is not listed is an error.',
    bubbleRule:
        'Dialogue uses white speech bubbles with tails, thoughts use white cloud bubbles with no tail, and narration sits in a small plain white rectangular caption box. Every bubble and caption box stays INSIDE one panel and never crosses a panel border.',
    noLettering:
        'This page contains NO text, NO lettering, NO speech bubbles, no caption boxes, no sound effects, and no titles. Only draw the panels and their visual contents. Dialogue and bubbles are added later in the editor.',
};

const fill = (template, vars = {}) =>
    String(template || '').replace(/\{(\w+)\}/g, (match, key) =>
        vars[key] !== undefined ? String(vars[key]) : match,
    );

// ---------------------------------------------------------------- Editing
// The edit model (image-to-image) only accepts "small fixes that don't change the overall layout": the author/AI only writes what to change,
// and this wrapper makes "leave everything else untouched" explicit. An empty request returns an empty string; the caller raises the error.
//
// After scribbling/boxing on the image, the marks themselves get drawn into the reference image, and the mark sentence explains "only change the marked areas";
// tools / swatches are the vocabulary for the editing popup toolbar and live here alongside the sentences — editing this file takes effect immediately.

export const EDIT = {
    wrapper:
        'In this manga, {request}. Leave everything else untouched: the panel layout, the position and shape of every speech bubble, and every word of text inside the bubbles — do not change a single character. Keep the art style unchanged.',
    marked: 'In this manga, only change the areas marked {marks} in the image: {request}. The marks are only there to point out locations — do not draw the marks into the artwork. Everything outside the marked areas stays exactly as it is: the panel layout, the position and shape of every speech bubble, and every word of text inside the bubbles — do not change a single character. Keep the art style unchanged.',
    /** Scribble tools: value goes into data, label is the UI button, name is how it's phrased in the prompt */
    tools: [
        { value: 'rect', label: 'Rectangle', name: 'rectangle' },
        { value: 'ellipse', label: 'Ellipse', name: 'ellipse' },
        { value: 'brush', label: 'Brush', name: 'scribble' },
    ],
    /** Preset colors: value goes into data, hex is the drawn color, label is how it's phrased in the prompt */
    swatches: [
        { value: 'red', label: 'red', hex: '#e11d48' },
        { value: 'orange', label: 'orange', hex: '#ea580c' },
        { value: 'green', label: 'green', hex: '#16a34a' },
        { value: 'blue', label: 'blue', hex: '#2563eb' },
        { value: 'purple', label: 'purple', hex: '#7c3aed' },
        { value: 'black', label: 'black', hex: '#111827' },
    ],
};

/** Marks → "red rectangle and blue scribble" */
export function describeMarks(marks) {
    const list = Array.isArray(marks) ? marks : [];
    const seen = new Set();
    const parts = [];
    for (const mark of list) {
        const tool = EDIT.tools.find((item) => item.value === mark?.tool);
        const swatch = EDIT.swatches.find((item) => item.value === mark?.color);
        if (!tool) continue;
        const phrase = swatch
            ? `${swatch.label} ${tool.name}`
            : `colored ${tool.name}`;
        if (seen.has(phrase)) continue;
        seen.add(phrase);
        parts.push(phrase);
    }
    if (!parts.length) return '';
    return parts.join(' and ');
}

export function buildEditPrompt({ request, marks } = {}) {
    const text = String(request || '')
        .trim()
        .replace(/[.]+$/, '');
    if (!text) return '';
    const label = describeMarks(marks);
    if (label) return fill(EDIT.marked, { request: text, marks: label });
    return fill(EDIT.wrapper, { request: text });
}

// ---------------------------------------------------------------- Helpers

/** Panel items: only used to count panels, not involved in numbering */
function panelsOf(page) {
    return (page.items || []).filter((item) => PANEL_KEYS.has(item.type));
}

/** Vertical / horizontal description */
function textLayoutOf(page, item) {
    const vertical =
        typeof item.vertical === 'boolean'
            ? item.vertical
            : page.vertical !== false;
    return vertical
        ? 'vertical lettering, columns read right to left'
        : 'horizontal lettering';
}

/** The form description of one text item: only the form; position, speaker, and padding are written in desc */
function bubblePhrase(bubble) {
    return (pick(BUBBLES, bubble.kind) || pick(BUBBLES, 'speech')).phrase;
}

const styleOf = (page) => pick(STYLES, page.style) || pick(STYLES, 'mono');

// ---------------------------------------------------------------- Page fields

export const PAGE = [
    // scene is free text for the whole page and gets composed into the summary;
    // note is human-readable only and does not go into the prompt — same meaning as note on an item.
    {
        key: 'style',
        type: 'enum',
        label: 'Art style',
        options: STYLES,
        default: 'mono',
    },
    { key: 'vertical', type: 'bool', label: 'Global vertical text', default: true },
    { key: 'scene', type: 'longtext', label: 'Scene' },
    {
        key: 'note',
        type: 'longtext',
        label: 'Note (human-readable description for the whole page; not included in the prompt)',
    },
    {
        key: 'summaryMeta',
        type: 'tags',
        label: 'summary.meta (leave empty to use the art style defaults)',
        advanced: true,
    },
    {
        key: 'summaryCaption',
        type: 'longtext',
        label: 'summary.caption (when set, replaces the entire caption, including the character list; empty means auto-compose)',
        advanced: true,
    },
];

// ---------------------------------------------------------------- Item types

/**
 * Fields shared by all items (native is the base item; other types inherit this set).
 *   note     human-readable note, not included in the prompt
 *   caption  full override: when set, it is used as the output caption and all auto-composed fields give way
 *   tags / palette  passed through as-is
 * The last three are marked advanced: the right column collapses them under "Advanced options" by default so they don't take up space.
 */
const BASE_FIELDS = [
    {
        key: 'note',
        type: 'longtext',
        label: 'Note (human-readable, describes what this panel does; not included in the prompt)',
    },
    {
        key: 'caption',
        type: 'longtext',
        label: 'caption (setting this overrides ALL normal options!)',
        advanced: true,
    },
    { key: 'tags', type: 'tags', label: 'tags', advanced: true },
    { key: 'palette', type: 'palette', label: 'palette', advanced: true },
];

/** Shared text styling for editor-only overlays (speech bubbles and title strips). */
const TEXT_STYLE_FIELDS = [
    { key: 'size', type: 'number', label: 'Font size (px)' },
    {
        key: 'font',
        type: 'enum',
        label: 'Font',
        options: [
            { value: 'sans', label: 'Sans' },
            { value: 'serif', label: 'Serif' },
            { value: 'mono', label: 'Monospace' },
        ],
        default: 'sans',
    },
    {
        key: 'align',
        type: 'enum',
        label: 'Text alignment',
        options: [
            { value: 'left', label: 'Left' },
            { value: 'center', label: 'Centre' },
            { value: 'right', label: 'Right' },
        ],
        default: 'center',
    },
];

export const TYPES = [
    {
        key: 'panel',
        label: 'Panel',
        role: 'panel',
        fields: [
            {
                key: 'desc',
                type: 'longtext',
                label: 'Scene description (write the PANEL number and position yourself at the start)',
                required: true,
            },
            {
                key: 'camera',
                type: 'enum',
                label: 'Camera / shot',
                options: CAMERAS,
                default: 'medium',
                canvas: true,
            },
            {
                key: 'shape',
                type: 'enum',
                label: 'Shape',
                options: SHAPES,
                default: 'rect',
                canvas: true,
            },
            {
                key: 'frame',
                type: 'enum',
                label: 'Border',
                options: FRAMES,
                default: 'border',
            },
            ...BASE_FIELDS,
        ],
        compile({ item, page }) {
            const shape = pick(SHAPES, item.shape);
            const parts = [shape?.phrase];
            if (!shape?.bleed) parts.push(pick(FRAMES, item.frame)?.phrase);
            if (item.camera) parts.push(pick(CAMERAS, item.camera)?.phrase);

            const body = (item.desc || '').trim();
            if (body) parts.push(body);

            return {
                label: 'object',
                caption: parts.filter(Boolean).join(', '),
            };
        },
    },
    {
        key: 'character',
        label: 'Character',
        fields: [
            {
                key: 'ref',
                type: 'enum',
                label: 'Character',
                required: true,
                canvas: true,
                options: ({ characters }) =>
                    (characters || []).map((char) => ({
                        value: char.id,
                        label: char.note
                            ? `${char.name} · ${char.note}`
                            : char.name,
                    })),
                hint: ({ characters }) =>
                    (characters || []).length
                        ? ''
                        : 'This project has no characters yet. Click "Characters" in the top bar to add one.',
            },
            {
                key: 'variant',
                type: 'enum',
                label: 'Variant (outfit / nudity / age stage; options come from the character list)',
                canvas: true,
                options: ({ item, characters }) => {
                    const owner = (characters || []).find(
                        (char) => char.id === item?.ref,
                    );
                    return (owner?.variants || []).map((variant) => ({
                        value: variant.id,
                        label: variant.note
                            ? `${variant.name} · ${variant.note}`
                            : variant.name,
                    }));
                },
                hint: ({ item, characters }) => {
                    if (!item?.ref) return 'Choose a character first, then a variant.';
                    const owner = (characters || []).find(
                        (char) => char.id === item.ref,
                    );
                    if (!owner) return '';
                    return (owner.variants || []).length
                        ? ''
                        : `"${owner.name}" has no variants yet. Click "Characters" in the top bar to add one.`;
                },
            },
            {
                key: 'desc',
                type: 'longtext',
                label: "This panel's scene (write it all out: number + name + position + pose)",
                required: true,
            },
            {
                key: 'castAt',
                type: 'enum',
                label: 'Character info placement',
                options: [
                    { value: 'summary', label: 'Summary' },
                    { value: 'item', label: 'Current Item' },
                    { value: 'both', label: 'Both' },
                ],
                default: 'summary',
                hint: 'Summary: appearance goes into this page\'s character list and is shared across panels. Current Item: appearance is appended directly to this panel\'s description and does not use the character list. Both: add it in both places.',
            },
            ...BASE_FIELDS,
        ],
        compile({ item, page, resolveCharacter }) {
            // The panel text is written in full by the author (appearance lives in the character list and summary adds it automatically); no text means no output
            const body = String(item.desc || '')
                .trim()
                .replace(/[.]+$/, '');
            if (!item.ref || !body) return null;
            // castAt = item / both: append the character's appearance directly to this panel's caption,
            // so the panel carries its own character info (desc only handles position and pose)
            const inline =
                (item.castAt === 'item' || item.castAt === 'both') && resolveCharacter
                    ? String(
                          resolveCharacter(item.ref, item.variant)?.look || '',
                      ).trim()
                    : '';
            return {
                label: 'character',
                caption: inline ? `${body}. ${inline}.` : `${body}.`,
            };
        },
    },
    {
        key: 'bubble',
        label: 'Speech bubble',
        fields: [
            { key: 'text', type: 'longtext', label: 'Text (editor only - not drawn in the image)', required: true },
            {
                key: 'kind',
                type: 'enum',
                label: 'Type',
                options: BUBBLES,
                default: 'speech',
                canvas: true,
            },
            {
                key: 'desc',
                type: 'longtext',
                label: 'Position and speaker (in PANEL TWO, SPOKEN BY CHARACTER ONE - SHION)',
            },
            ...TEXT_STYLE_FIELDS,
            ...BASE_FIELDS,
        ],
        // Bubble items are editor-only: the web UI draws them over the finished image.
        // Returning null keeps them in the page JSON but sends nothing to the image model.
        compile() {
            return null;
        },
    },
    {
        // A ready-made white title strip overlay. Editor-only, like speech bubbles.
        key: 'title',
        label: 'Title strip',
        fields: [
            { key: 'text', type: 'longtext', label: 'Title text (editor only)', required: true },
            ...TEXT_STYLE_FIELDS,
            ...BASE_FIELDS,
        ],
        compile() {
            return null;
        },
    },
    {
        key: 'native',
        label: 'Native',
        fields: [
            {
                key: 'label',
                type: 'enum',
                label: 'label',
                options: MOSS_LABELS,
                default: 'object',
                canvas: true,
            },
            {
                key: 'text',
                type: 'longtext',
                label: 'text (required when label=text)',
            },
            ...BASE_FIELDS,
        ],
        compile({ item }) {
            return {
                label: item.label || 'object',
                caption: item.caption || '',
                ...(item.text ? { text: item.text } : {}),
            };
        },
    },
];

// ---------------------------------------------------------------- Whole-page summary

/** Types that count as panels: marked by role, not by a specific key */
const PANEL_KEYS = new Set(
    TYPES.filter((type) => type.role === 'panel').map((type) => type.key),
);

export function buildSummary({ page, items, resolveCharacter }) {
    const style = styleOf(page);
    const panels = panelsOf(page);
    const texts = items.filter((item) => item.label === 'text');
    const parts = [style.phrase];

    if (panels.length > 0) {
        parts.push(
            fill(SNIPPETS.panelCount, {
                n: panels.length,
                panels: panels.length === 1 ? 'panel' : 'panels',
                order: SNIPPETS.readingOrder,
            }),
        );
    }

    if (texts.length > 0) {
        parts.push(
            fill(SNIPPETS.textLock, {
                panels: panels.length,
                texts: texts.length,
            }),
        );
        parts.push(SNIPPETS.bubbleRule);
    } else {
        parts.push(SNIPPETS.noLettering);
    }

    if (page.scene) parts.push(page.scene);

    // Character list: characters appearing on this page; appearance is written only here (not appended when the summary is handwritten)
    // The dedupe key includes the variant: when the same person uses two variants on one page (18 and 15 years old), they take two rows with different names
    const cast = [];
    const seen = new Set();
    for (const item of page.items || []) {
        if (item.type !== 'character' || !item.ref) continue;
        // castAt = item: appearance is only composed into this panel, not a row in the page character list (both needs it in both places)
        if (item.castAt === 'item') continue;
        const key = `${item.ref}|${item.variant || ''}`;
        if (seen.has(key)) continue;
        seen.add(key);
        cast.push(castLine(item, resolveCharacter));
    }
    const castBlock = cast.length
        ? `<|character_list|>\nCHARACTERS IN THIS PAGE (each one appears only inside its own box):\n${cast
              .map(
                  (char) =>
                      `- ${char.name}${char.text ? `: ${char.text}` : ''}`,
              )
              .join('\n')}\n<|/character_list|>`
        : '';
    if (castBlock) parts.push(castBlock);

    const meta =
        Array.isArray(page.summaryMeta) && page.summaryMeta.length
            ? page.summaryMeta
            : style.meta;
    const override = String(page.summaryCaption || '').trim();

    return {
        meta,
        canvas:
            panels.length > 1 || texts.length > 1 ? 'multi_panel' : 'single',
        caption: override || parts.filter(Boolean).join('\n\n'),
    };
}

// ---------------------------------------------------------------- Queries
// Consumers (engine / web) import these functions and the data above directly; there is no manager in between.

export function pageField(key) {
    return PAGE.find((field) => field.key === key) || null;
}

export function itemType(key) {
    return TYPES.find((type) => type.key === key) || null;
}

export function fieldsOf(typeKey) {
    return itemType(typeKey)?.fields || [];
}

export function fieldOf(typeKey, fieldKey) {
    return fieldsOf(typeKey).find((field) => field.key === fieldKey) || null;
}

/**
 * The selectable options of an enum field.
 * `options` can be either an array or a function `(ctx) => array of options` —
 * ctx = { item, page, characters, ... }, passed in by the caller (web / canvas).
 * Fields whose "options come from project data", such as characters and variants, are composed dynamically this way, so no separate field type is needed.
 */
export function optionsOf(field, ctx) {
    const raw = field?.options;
    if (typeof raw === 'function') return raw(ctx || {}) || [];
    return Array.isArray(raw) ? raw : [];
}

/** The grey hint line below a field (a string or (ctx) => string; an empty string means don't show it) */
export function fieldHint(field, ctx) {
    const raw = field?.hint;
    if (!raw) return '';
    return String((typeof raw === 'function' ? raw(ctx || {}) : raw) || '');
}

/** The whole option entry (including label / phrase, etc.) for a value of an enum field */
export function optionOf(field, value, ctx) {
    if (!field) return null;
    return (
        optionsOf(field, ctx).find((option) => option.value === value) || null
    );
}

export function optionLabel(field, value, ctx) {
    return optionOf(field, value, ctx)?.label ?? value;
}

/** An enum field value on a type → option */
export function typeOption(typeKey, fieldKey, value, ctx) {
    return optionOf(fieldOf(typeKey, fieldKey), value, ctx);
}

/** Label in the top-left of the canvas: only fields with canvas: true appear */
export function canvasLabel(item, index = 0, ctx = {}) {
    const type = itemType(item.type);
    if (!type) return item.type || '';
    const scope = { ...ctx, item };
    const parts = [];
    for (const field of type.fields) {
        if (!field.canvas) continue;
        const raw = item[field.key];
        if (raw === undefined || raw === null || raw === '') continue;
        if (Array.isArray(raw) && !raw.length) continue;
        parts.push(
            field.type === 'enum'
                ? optionLabel(field, raw, scope)
                : String(raw),
        );
    }
    const head = type.label + (type.key === 'panel' ? index + 1 : '');
    return parts.length ? `${head} · ${parts.join(' / ')}` : head;
}

export default {
    name: 'manga',
    page: PAGE,
    types: TYPES,
    snippets: SNIPPETS,
    buildSummary,
    buildEditPrompt,
};
