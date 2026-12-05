// Lazy CDN script loader and shared PDF/Document processing utilities

const CDN_LIBS = {
  pdfLib: 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js',
  pdfJs: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js',
  pdfJsWorker: 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js',
  jsZip: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
  jsPdf: 'https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js',
  html2canvas: 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js',
  mammoth: 'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.8.0/mammoth.browser.min.js',
  xlsx: 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js',
  docx: 'https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js',
  pptxgen: 'https://cdn.jsdelivr.net/gh/gitbrent/pptxgenjs@3.12.0/dist/pptxgen.bundle.js',
  tesseract: 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js',
  qrcode: 'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js',
};

const loadedScripts = new Map();

export function loadScript(url) {
  if (loadedScripts.has(url)) return loadedScripts.get(url);
  const p = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${url}"]`);
    if (existing) {
      resolve();
      return;
    }
    const s = document.createElement('script');
    s.src = url;
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.referrerPolicy = 'no-referrer';
    s.onload = () => resolve();
    s.onerror = () => {
      loadedScripts.delete(url);
      reject(new Error(`Gagal memuat pustaka dari CDN: ${url}`));
    };
    document.head.appendChild(s);
  });
  loadedScripts.set(url, p);
  return p;
}

export async function ensureLibs(names) {
  await Promise.all(names.map((n) => loadScript(CDN_LIBS[n])));
  if (names.includes('pdfJs') && window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = CDN_LIBS.pdfJsWorker;
  }
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** i).toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

export function stripExt(name = 'dokumen') {
  return name.replace(/\.[^/.]+$/, '');
}

export function readFileAsArrayBuffer(file) {
  return file.arrayBuffer();
}

export function readFileAsText(file) {
  return file.text();
}

export function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadBytes(bytes, filename, mime = 'application/pdf') {
  downloadBlob(new Blob([bytes], { type: mime }), filename);
}

export async function loadPdfJsDoc(arrayBuffer, password) {
  await ensureLibs(['pdfJs']);
  const data = new Uint8Array(arrayBuffer.slice(0));
  const opts = { data };
  if (password !== undefined && password !== null) {
    opts.password = password;
  }
  return window.pdfjsLib.getDocument(opts).promise;
}

export async function renderPdfPageToCanvas(pdfDoc, pageNum, scale = 1.5, rotationDelta = 0) {
  const page = await pdfDoc.getPage(pageNum);
  const baseVp = page.getViewport({ scale: 1, rotation: (page.rotate + rotationDelta) % 360 });
  const maxDim = 4096;
  const clampedScale = Math.min(scale, maxDim / Math.max(1, baseVp.width), maxDim / Math.max(1, baseVp.height));
  const viewport = page.getViewport({
    scale: Math.max(0.1, clampedScale),
    rotation: (page.rotate + rotationDelta) % 360,
  });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.floor(viewport.width));
  canvas.height = Math.max(1, Math.floor(viewport.height));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport }).promise;
  return { canvas, viewport, page };
}

export function canvasToBlob(canvas, type = 'image/jpeg', quality = 0.85) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function createZipBlob(entries) {
  await ensureLibs(['jsZip']);
  const zip = new window.JSZip();
  for (const { name, data } of entries) {
    zip.file(name, data);
  }
  return zip.generateAsync({ type: 'blob' });
}

export function parsePageRanges(expr, totalPages) {
  const clean = (expr || '').trim();
  if (!clean) return Array.from({ length: totalPages }, (_, i) => i + 1);
  const pages = [];
  const seen = new Set();
  const parts = clean.split(',').slice(0, 2000);
  for (const part of parts) {
    const p = part.trim();
    if (!p) continue;
    const m = p.match(/^(\d+)\s*-\s*(\d+)$/);
    if (m) {
      let start = Math.max(1, parseInt(m[1], 10));
      let end = Math.min(totalPages, parseInt(m[2], 10));
      const step = start <= end ? 1 : -1;
      for (let i = start; step > 0 ? i <= end : i >= end; i += step) {
        if (!seen.has(i)) {
          seen.add(i);
          pages.push(i);
        }
      }
    } else if (/^\d+$/.test(p)) {
      const n = parseInt(p, 10);
      if (n >= 1 && n <= totalPages && !seen.has(n)) {
        seen.add(n);
        pages.push(n);
      }
    }
  }
  return pages;
}

/**
 * Strict DOM allowlist sanitizer to block XSS, event handlers, dangerous tags, and external tracking URLs.
 */
export function sanitizeSafeHtml(rawHtml) {
  const ALLOWED_TAGS = new Set([
    'DIV', 'SPAN', 'P', 'BR', 'HR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'B', 'STRONG', 'I', 'EM', 'U', 'S', 'SUB', 'SUP', 'SMALL', 'MARK',
    'UL', 'OL', 'LI', 'DL', 'DT', 'DD', 'BLOCKQUOTE', 'PRE', 'CODE',
    'TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TH', 'TD', 'CAPTION',
    'IMG', 'A', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'FIGURE', 'FIGCAPTION',
  ]);
  const ALLOWED_ATTRS = new Set(['colspan', 'rowspan', 'align', 'valign', 'alt', 'title', 'width', 'height']);
  const SAFE_INLINE_IMG_RE = /^data:image\/(png|jpeg|jpg|gif|webp);base64,[a-z0-9+/=\s]+$/i;
  const SAFE_STYLE_PROPS = new Set([
    'color', 'background', 'background-color', 'font-size', 'font-weight', 'font-style',
    'font-family', 'text-align', 'text-decoration', 'line-height', 'margin', 'margin-top',
    'margin-bottom', 'margin-left', 'margin-right', 'padding', 'border', 'border-collapse',
    'white-space', 'word-break', 'page-break-after', 'display', 'width', 'max-width', 'height',
  ]);

  const doc = new DOMParser().parseFromString(String(rawHtml || ''), 'text/html');
  const walk = (node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === 8) {
        child.remove(); // Strip HTML comments
        continue;
      }
      if (child.nodeType !== 1) continue;
      if (!ALLOWED_TAGS.has(child.tagName)) {
        // Completely drop executable/embedded elements; unwrap benign unknown wrappers? Safer: remove dangerous subtrees
        if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'LINK', 'META', 'BASE', 'NOSCRIPT', 'TEMPLATE', 'FORM'].includes(child.tagName)) {
          child.remove();
          continue;
        }
        // Unwrap unknown benign tags into span
        const span = doc.createElement('span');
        while (child.firstChild) span.appendChild(child.firstChild);
        child.replaceWith(span);
        walk(span);
        continue;
      }

      for (const attr of Array.from(child.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value.trim();
        if (name.startsWith('on')) {
          child.removeAttribute(attr.name);
        } else if (name === 'src' && child.tagName === 'IMG') {
          if (!SAFE_INLINE_IMG_RE.test(val)) child.removeAttribute(attr.name);
        } else if (name === 'href' && child.tagName === 'A') {
          if (!/^https?:\/\//i.test(val) && !val.startsWith('#')) child.removeAttribute(attr.name);
        } else if (name === 'style') {
          const safeDecls = val
            .split(';')
            .map((d) => d.trim())
            .filter((d) => {
              const idx = d.indexOf(':');
              if (idx <= 0) return false;
              const prop = d.slice(0, idx).trim().toLowerCase();
              const propVal = d.slice(idx + 1).trim();
              if (!SAFE_STYLE_PROPS.has(prop)) return false;
              if (/url\s*\(|expression\s*\(|@import|javascript:/i.test(propVal)) return false;
              return true;
            });
          if (safeDecls.length) child.setAttribute('style', safeDecls.join(';'));
          else child.removeAttribute('style');
        } else if (!ALLOWED_ATTRS.has(name)) {
          child.removeAttribute(attr.name);
        }
      }
      walk(child);
    }
  };
  if (doc.body) walk(doc.body);
  return doc.body ? doc.body.innerHTML : '';
}

export async function isPdfMagicBytes(fileOrBuf) {
  const buf = fileOrBuf instanceof ArrayBuffer ? fileOrBuf : await fileOrBuf.slice(0, 16).arrayBuffer();
  const head = new TextDecoder('ascii').decode(new Uint8Array(buf, 0, Math.min(16, buf.byteLength)));
  return head.includes('%PDF-');
}

/**
 * Render arbitrary HTML string into a clean multi-page A4/Letter PDF.
 * Used across Word, Excel, ODT, RTF, HTML, EPUB, CSV converters.
 */
export async function renderHtmlToPdfBytes(htmlString, options = {}) {
  await ensureLibs(['html2canvas', 'pdfLib']);
  const safeHtml = sanitizeSafeHtml(htmlString);
  const {
    orientation = 'portrait',
    pageSize = 'a4',
    paddingPx = 40,
    onProgress = null,
    customCss = '',
  } = options;

  const sizes = {
    a4: [595.28, 841.89],
    letter: [612, 792],
  };
  let [ptW, ptH] = sizes[pageSize] || sizes.a4;
  if (orientation === 'landscape') [ptW, ptH] = [ptH, ptW];

  const pxWidth = Math.round((ptW / 72) * 96);
  const pxPageHeight = Math.round((ptH / 72) * 96);

  const host = document.createElement('div');
  host.style.cssText = `
    position: fixed; left: -100000px; top: 0; width: ${pxWidth}px;
    background: #ffffff; color: #111827; font-family: 'Inter', Arial, sans-serif;
    font-size: 13px; line-height: 1.55; padding: ${paddingPx}px; box-sizing: border-box;
    z-index: -1;
  `;
  host.innerHTML = `
    <style>
      .pdf-render-root * { box-sizing: border-box; max-width: 100%; }
      .pdf-render-root h1 { font-size: 20px; margin: 0 0 10px; color: #0f172a; }
      .pdf-render-root h2 { font-size: 16px; margin: 14px 0 8px; color: #1e293b; }
      .pdf-render-root h3 { font-size: 14px; margin: 12px 0 6px; color: #334155; }
      .pdf-render-root p { margin: 0 0 8px; white-space: pre-wrap; word-break: break-word; }
      .pdf-render-root table { width: 100%; border-collapse: collapse; margin: 8px 0 14px; font-size: 11px; }
      .pdf-render-root th, .pdf-render-root td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; vertical-align: top; }
      .pdf-render-root th { background: #f1f5f9; font-weight: 600; }
      .pdf-render-root img { max-width: 100%; height: auto; }
      .pdf-render-root pre, .pdf-render-root code { background: #f8fafc; padding: 4px 6px; border-radius: 4px; font-family: monospace; font-size: 11.5px; }
      ${customCss}
    </style>
    <div class="pdf-render-root">${safeHtml}</div>
  `;
  document.body.appendChild(host);

  try {
    if (onProgress) onProgress('Merender tata letak dokumen...');
    const canvas = await window.html2canvas(host, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      windowWidth: pxWidth,
    });

    const { PDFDocument } = window.PDFLib;
    const pdfDoc = await PDFDocument.create();
    const slicePxH = pxPageHeight * 2; // because scale: 2
    const totalSlices = Math.max(1, Math.ceil(canvas.height / slicePxH));

    for (let i = 0; i < totalSlices; i++) {
      if (onProgress) onProgress(`Menyusun halaman PDF ${i + 1}/${totalSlices}...`);
      const sy = i * slicePxH;
      const sh = Math.min(slicePxH, canvas.height - sy);
      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = canvas.width;
      pageCanvas.height = slicePxH;
      const pctx = pageCanvas.getContext('2d');
      pctx.fillStyle = '#ffffff';
      pctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
      pctx.drawImage(canvas, 0, sy, canvas.width, sh, 0, 0, canvas.width, sh);

      const pngBytes = await (await canvasToBlob(pageCanvas, 'image/jpeg', 0.92)).arrayBuffer();
      const img = await pdfDoc.embedJpg(pngBytes);
      const page = pdfDoc.addPage([ptW, ptH]);
      page.drawImage(img, { x: 0, y: 0, width: ptW, height: ptH });
    }

    return await pdfDoc.save();
  } finally {
    host.remove();
  }
}

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function showToast(message, type = 'info') {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    document.body.appendChild(container);
  }
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  container.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 250);
  }, 3400);
}
