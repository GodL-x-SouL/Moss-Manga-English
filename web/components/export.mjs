// Export: one long image / PDF.
// Everything runs in the browser: no server compute, no canvas package needed.

export function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Image failed to load: ${src}`));
    img.src = src;
  });
}

/** Collect exportable pages: one image per page, sorted by page number */
export function pagesWithImages(items) {
  return (items || [])
    .filter((it) => it?.image)
    .map((it) => ({ image: it.image, index: it.index, title: it.title }))
    .sort((a, b) => (a.index || 0) - (b.index || 0));
}

/**
 * Pick pages by page-number range (both ends inclusive). from / to are page numbers, not array indices.
 * If reversed (from > to), sort ascending; missing ends default to the first/last page.
 */
export function pagesInRange(pages, from, to) {
  const list = (pages || []).filter((it) => it && Number.isFinite(Number(it.index)));
  if (!list.length) return [];
  const indexes = list.map((it) => Number(it.index));
  const low = Number.isFinite(Number(from)) ? Number(from) : Math.min(...indexes);
  const high = Number.isFinite(Number(to)) ? Number(to) : Math.max(...indexes);
  const [start, end] = low <= high ? [low, high] : [high, low];
  return list.filter((it) => Number(it.index) >= start && Number(it.index) <= end);
}

/** Stitch vertically into one long image */
export async function exportLongImage(pages, name = 'chapter') {
  const items = pagesWithImages(pages);
  if (!items.length) throw new Error('No images have been generated yet');
  const images = await Promise.all(items.map((it) => loadImage(it.image)));
  const width = Math.max(...images.map((img) => img.naturalWidth));
  const height = images.reduce((sum, img) => sum + img.naturalHeight, 0);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  let y = 0;
  for (const img of images) {
    const x = Math.round((width - img.naturalWidth) / 2);
    ctx.drawImage(img, x, y);
    y += img.naturalHeight;
  }
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  download(blob, `${name}-long.png`);
  return { width, height, pages: images.length };
}

/** PDF with one page per image. Password optional; when provided, encrypt with the standard PDF security handler. */
export async function exportPdf(pages, name = 'chapter', { password = '' } = {}) {
  const items = pagesWithImages(pages);
  if (!items.length) throw new Error('No images have been generated yet');
  const jsPDF = await loadJsPdf();
  const images = [];
  for (const it of items) {
    const img = await loadImage(it.image);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    canvas.getContext('2d').drawImage(img, 0, 0);
    images.push({ data: canvas.toDataURL('image/jpeg', 0.94), width: img.naturalWidth, height: img.naturalHeight });
  }
  const bytes = buildPdfJs(jsPDF, images, { title: name, password: password.trim() });
  download(new Blob([bytes], { type: 'application/pdf' }), `${name}.pdf`);
  return { pages: images.length, encrypted: Boolean(password.trim()) };
}

// ---------------------------------------------------------------- PDF (jsPDF)
// PDFs use jsPDF: a self-contained UMD bundle, loaded only when actually exporting so first paint is unaffected.
// jsPDF encryption is the standard PDF security handler V1/R2 (RC4 40-bit) -- it stops casual opening,
// not deliberate cracking; this limitation is noted in the export modal too.

let jsPdfLoader = null;

/** Lazily load jsPDF; returns the jsPDF constructor */
export function loadJsPdf() {
  if (globalThis.jspdf?.jsPDF) return Promise.resolve(globalThis.jspdf.jsPDF);
  if (jsPdfLoader) return jsPdfLoader;
  jsPdfLoader = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/vendor/jspdf.umd.min.js';
    script.async = true;
    script.onload = () => {
      const ctor = globalThis.jspdf?.jsPDF;
      if (ctor) resolve(ctor);
      else reject(new Error('jsPDF loaded but is not on the global scope; check web/vendor/jspdf.umd.min.js'));
    };
    script.onerror = () => {
      jsPdfLoader = null; // allow retry next time
      reject(new Error('jsPDF failed to load: /vendor/jspdf.umd.min.js'));
    };
    document.head.appendChild(script);
  });
  return jsPdfLoader;
}

/**
 * Pure function: given a jsPDF constructor and encoded images, produce PDF bytes.
 * Extracted so it can be unit-tested in Node (tools/test-export.mjs) without canvas / DOM.
 * images: [{ data: 'data:image/jpeg;base64,...', width, height }]
 */
export function buildPdfJs(jsPDF, images, { title = '', password = '' } = {}) {
  if (!images?.length) throw new Error('No pages to export');
  if (password && /[^\x20-\x7E]/.test(password)) {
    // jsPDF treats the password as a byte string; non-ASCII characters produce a wrong key and a password error on open
    throw new Error('PDF password may only use letters, numbers, and symbols');
  }
  const first = images[0];
  const doc = new jsPDF({
    unit: 'pt',
    format: [first.width, first.height],
    ...(password
      ? { encryption: { userPassword: password, ownerPassword: password, userPermissions: ['print'] } }
      : {}),
  });
  if (title) doc.setProperties({ title });
  images.forEach((image, index) => {
    if (index > 0) doc.addPage([image.width, image.height]);
    doc.addImage(image.data, 'JPEG', 0, 0, image.width, image.height);
  });
  return new Uint8Array(doc.output('arraybuffer'));
}
