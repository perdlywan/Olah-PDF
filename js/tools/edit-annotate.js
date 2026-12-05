import {
  ensureLibs,
  formatBytes,
  stripExt,
  readFileAsArrayBuffer,
  readFileAsDataUrl,
  downloadBlob,
  downloadBytes,
  loadPdfJsDoc,
  renderPdfPageToCanvas,
  canvasToBlob,
  isPdfMagicBytes,
  escapeHtml,
  showToast,
} from '../libs.js';
import { createToolWorkspace } from '../ui-helpers.js';

/**
 * Shared interactive PDF page canvas stage for Edit, Annotate, Redact, Crop, Sign.
 */
function createInteractiveStage(wrap, pdfJsDoc, onDrawOverlay, onPointerAction) {
  let currentPage = 1;
  let baseCanvas = null;
  let viewport = null;

  wrap.innerHTML = `
    <div class="stage-bar">
      <div class="stage-nav">
        <button type="button" class="btn-secondary btn-sm" id="st-prev">◀</button>
        <span id="st-page-label">Halaman 1 / ${pdfJsDoc.numPages}</span>
        <button type="button" class="btn-secondary btn-sm" id="st-next">▶</button>
      </div>
      <div class="stage-hint" id="st-hint"></div>
    </div>
    <div class="stage-canvas-shell">
      <div class="stage-layers">
        <canvas id="st-base"></canvas>
        <canvas id="st-overlay"></canvas>
      </div>
    </div>
  `;

  const baseEl = wrap.querySelector('#st-base');
  const overEl = wrap.querySelector('#st-overlay');
  const prevBtn = wrap.querySelector('#st-prev');
  const nextBtn = wrap.querySelector('#st-next');
  const pageLabel = wrap.querySelector('#st-page-label');
  const hintEl = wrap.querySelector('#st-hint');

  async function renderCurrent() {
    pageLabel.textContent = `Halaman ${currentPage} / ${pdfJsDoc.numPages}`;
    prevBtn.disabled = currentPage <= 1;
    nextBtn.disabled = currentPage >= pdfJsDoc.numPages;

    const res = await renderPdfPageToCanvas(pdfJsDoc, currentPage, 1.35);
    baseCanvas = res.canvas;
    viewport = res.viewport;

    baseEl.width = baseCanvas.width;
    baseEl.height = baseCanvas.height;
    baseEl.getContext('2d').drawImage(baseCanvas, 0, 0);

    overEl.width = baseCanvas.width;
    overEl.height = baseCanvas.height;
    redrawOverlay();
  }

  function redrawOverlay() {
    const ctx = overEl.getContext('2d');
    ctx.clearRect(0, 0, overEl.width, overEl.height);
    if (onDrawOverlay) onDrawOverlay(ctx, currentPage, overEl.width, overEl.height);
  }

  prevBtn.addEventListener('click', () => {
    if (currentPage > 1) {
      currentPage--;
      renderCurrent();
    }
  });
  nextBtn.addEventListener('click', () => {
    if (currentPage < pdfJsDoc.numPages) {
      currentPage++;
      renderCurrent();
    }
  });

  const getCoords = (e) => {
    const rect = overEl.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * overEl.width,
      y: ((clientY - rect.top) / rect.height) * overEl.height,
      w: overEl.width,
      h: overEl.height,
    };
  };

  let dragging = false;
  const start = (e) => {
    dragging = true;
    if (onPointerAction) onPointerAction('down', getCoords(e), currentPage, redrawOverlay);
  };
  const move = (e) => {
    if (!dragging) return;
    if (e.cancelable) e.preventDefault();
    if (onPointerAction) onPointerAction('move', getCoords(e), currentPage, redrawOverlay);
  };
  const end = () => {
    if (!dragging) return;
    dragging = false;
    if (onPointerAction) onPointerAction('up', null, currentPage, redrawOverlay);
  };

  overEl.addEventListener('mousedown', start);
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', end);
  overEl.addEventListener('touchstart', start, { passive: true });
  overEl.addEventListener('touchmove', move, { passive: false });
  overEl.addEventListener('touchend', end);

  renderCurrent();

  return {
    getCurrentPage: () => currentPage,
    getViewport: () => viewport,
    setHint: (txt) => (hintEl.textContent = txt),
    redraw: redrawOverlay,
    destroy: () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', end);
    },
  };
}

function hexToRgbNorm(hex) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return { r, g, b };
}

export function registerEditAnnotateTools(handlers) {
  // 27. Edit PDF & 28. Anotator PDF (parameterized cleanly!)
  function setupCanvasEditor(container, tool, isAnnotator) {
    const itemsByPage = new Map(); // pageNum -> array of ops
    let stage = null;
    let activeStroke = null;
    let activeRect = null;
    let pendingImgDataUrl = null;

    const getOps = (p) => {
      if (!itemsByPage.has(p)) itemsByPage.set(p, []);
      return itemsByPage.get(p);
    };

    createToolWorkspace(container, tool, {
      actionLabel: isAnnotator ? 'Simpan Anotasi PDF' : 'Simpan Perubahan PDF',
      optionsHtml: `
        <label class="field-label">Alat</label>
        <select id="ed-mode" class="input">
          ${
            isAnnotator
              ? `
            <option value="highlight" selected>Sorot Teks (Highlight)</option>
            <option value="pen">Pena Bebas</option>
            <option value="rect">Kotak Anotasi</option>
            <option value="text">Catatan Teks</option>
          `
              : `
            <option value="text" selected>Tambah Teks</option>
            <option value="pen">Gambar Pena Bebas</option>
            <option value="rect">Kotak / Tutup Area</option>
            <option value="image">Sisipkan Gambar / Stempel</option>
          `
          }
        </select>

        <div id="ed-text-wrap" class="mt-2 ${isAnnotator ? 'hidden' : ''}">
          <label class="field-label">Isi Teks</label>
          <input id="ed-text" class="input" value="${isAnnotator ? 'Catatan penting' : 'Teks Baru'}" />
          <label class="field-label mt-2">Ukuran Font</label>
          <input type="number" id="ed-fontsize" class="input" value="18" min="8" max="72" />
        </div>

        <div id="ed-img-wrap" class="mt-2 hidden">
          <label class="field-label">Pilih Gambar (PNG/JPG)</label>
          <input type="file" id="ed-img-file" accept="image/*" class="input" />
        </div>

        <label class="field-label mt-2">Warna</label>
        <input type="color" id="ed-color" class="input-color" value="${isAnnotator ? '#facc15' : '#1d4ed8'}" />

        <div class="btn-row mt-3">
          <button type="button" class="btn-secondary btn-sm" id="ed-undo">↶ Urungkan</button>
          <button type="button" class="btn-text btn-sm" id="ed-clear">Bersihkan Halaman</button>
        </div>
        <p class="help-text mt-2">Klik atau seret langsung di atas pratinjau halaman PDF untuk menambahkan elemen.</p>
      `,
      onFilesChange: async (files, api) => {
        itemsByPage.clear();
        if (stage) stage.destroy();
        if (!files.length) return;
        const pdfJsDoc = await loadPdfJsDoc(await readFileAsArrayBuffer(files[0]));
        const wrap = document.createElement('div');
        api.showPreview(wrap);

        stage = createInteractiveStage(
          wrap,
          pdfJsDoc,
          (ctx, pageNum) => {
            const ops = [...getOps(pageNum)];
            if (activeStroke) ops.push(activeStroke);
            if (activeRect) ops.push(activeRect);

            for (const op of ops) {
              ctx.save();
              if (op.type === 'pen') {
                ctx.strokeStyle = op.color;
                ctx.lineWidth = op.width || 3;
                ctx.lineCap = 'round';
                ctx.lineJoin = 'round';
                ctx.beginPath();
                op.points.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
                ctx.stroke();
              } else if (op.type === 'highlight') {
                ctx.globalAlpha = 0.35;
                ctx.fillStyle = op.color;
                ctx.fillRect(op.x, op.y, op.w, op.h);
              } else if (op.type === 'rect') {
                ctx.strokeStyle = op.color;
                ctx.lineWidth = 2.5;
                ctx.strokeRect(op.x, op.y, op.w, op.h);
              } else if (op.type === 'text') {
                ctx.fillStyle = op.color;
                ctx.font = `600 ${op.fontSize}px Inter, Arial, sans-serif`;
                ctx.fillText(op.text, op.x, op.y);
              } else if (op.type === 'image' && op.imgEl) {
                ctx.drawImage(op.imgEl, op.x, op.y, op.w, op.h);
              }
              ctx.restore();
            }
          },
          (phase, pt, pageNum, redraw) => {
            const mode = api.query('#ed-mode').value;
            const color = api.query('#ed-color').value;
            if (phase === 'down') {
              if (mode === 'text') {
                const txt = api.query('#ed-text').value || 'Teks';
                const fs = parseInt(api.query('#ed-fontsize').value || '18', 10);
                getOps(pageNum).push({ type: 'text', x: pt.x, y: pt.y, text: txt, fontSize: fs, color });
                redraw();
              } else if (mode === 'image') {
                if (!pendingImgDataUrl) {
                  showToast('Pilih file gambar dulu di panel Pengaturan.', 'error');
                  return;
                }
                const im = new Image();
                im.onload = () => {
                  const targetW = 140;
                  const targetH = (im.naturalHeight / im.naturalWidth) * targetW;
                  getOps(pageNum).push({
                    type: 'image',
                    x: pt.x - targetW / 2,
                    y: pt.y - targetH / 2,
                    w: targetW,
                    h: targetH,
                    dataUrl: pendingImgDataUrl,
                    imgEl: im,
                  });
                  redraw();
                };
                im.src = pendingImgDataUrl;
              } else if (mode === 'pen') {
                activeStroke = { type: 'pen', color, width: 3, points: [{ x: pt.x, y: pt.y }] };
              } else if (mode === 'rect' || mode === 'highlight') {
                activeRect = { type: mode, color, x: pt.x, y: pt.y, w: 0, h: 0, sx: pt.x, sy: pt.y };
              }
            } else if (phase === 'move') {
              if (activeStroke) {
                activeStroke.points.push({ x: pt.x, y: pt.y });
                redraw();
              } else if (activeRect) {
                activeRect.x = Math.min(activeRect.sx, pt.x);
                activeRect.y = Math.min(activeRect.sy, pt.y);
                activeRect.w = Math.abs(pt.x - activeRect.sx);
                activeRect.h = Math.abs(pt.y - activeRect.sy);
                redraw();
              }
            } else if (phase === 'up') {
              if (activeStroke) {
                if (activeStroke.points.length > 1) getOps(pageNum).push(activeStroke);
                activeStroke = null;
                redraw();
              } else if (activeRect) {
                if (activeRect.w > 4 && activeRect.h > 4) getOps(pageNum).push(activeRect);
                activeRect = null;
                redraw();
              }
            }
          }
        );
      },
      onRun: async ([file], api) => {
        await ensureLibs(['pdfLib']);
        const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
        const doc = await PDFDocument.load(await readFileAsArrayBuffer(file), { ignoreEncryption: true });
        const font = await doc.embedFont(StandardFonts.HelveticaBold);
        const pages = doc.getPages();

        for (const [pageNum, ops] of itemsByPage.entries()) {
          if (!ops.length) continue;
          const page = pages[pageNum - 1];
          if (!page) continue;
          const { width: pw, height: ph } = page.getSize();
          const canvasEl = api.query('#st-overlay');
          const cw = canvasEl ? canvasEl.width : pw * 1.35;
          const ch = canvasEl ? canvasEl.height : ph * 1.35;
          const sx = pw / cw;
          const sy = ph / ch;

          for (const op of ops) {
            const c = hexToRgbNorm(op.color || '#000000');
            if (op.type === 'text') {
              page.drawText(op.text, {
                x: op.x * sx,
                y: ph - op.y * sy,
                size: op.fontSize * sx,
                font,
                color: rgb(c.r, c.g, c.b),
              });
            } else if (op.type === 'highlight' || op.type === 'rect') {
              const rx = op.x * sx;
              const rw = op.w * sx;
              const rh = op.h * sy;
              const ry = ph - (op.y + op.h) * sy;
              if (op.type === 'highlight') {
                page.drawRectangle({ x: rx, y: ry, width: rw, height: rh, color: rgb(c.r, c.g, c.b), opacity: 0.35 });
              } else {
                page.drawRectangle({ x: rx, y: ry, width: rw, height: rh, borderColor: rgb(c.r, c.g, c.b), borderWidth: 1.8 });
              }
            } else if (op.type === 'pen') {
              for (let i = 1; i < op.points.length; i++) {
                const p1 = op.points[i - 1];
                const p2 = op.points[i];
                page.drawLine({
                  start: { x: p1.x * sx, y: ph - p1.y * sy },
                  end: { x: p2.x * sx, y: ph - p2.y * sy },
                  thickness: (op.width || 3) * sx,
                  color: rgb(c.r, c.g, c.b),
                });
              }
            } else if (op.type === 'image') {
              if (!op.dataUrl || !op.dataUrl.startsWith('data:image/')) continue;
              const res = await fetch(op.dataUrl);
              const bytes = await res.arrayBuffer();
              const isPng = op.dataUrl.startsWith('data:image/png');
              const embedded = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
              page.drawImage(embedded, {
                x: op.x * sx,
                y: ph - (op.y + op.h) * sy,
                width: op.w * sx,
                height: op.h * sy,
              });
            }
          }
        }

        const outBytes = await doc.save();
        api.showResult(`
          <div class="result-success">
            <div><strong>Perubahan berhasil disimpan!</strong> (${formatBytes(outBytes.byteLength)})</div>
            <button type="button" class="btn-primary" id="dl-edit">Unduh PDF</button>
          </div>
        `);
        api.query('#dl-edit').addEventListener('click', () =>
          downloadBytes(outBytes, `${stripExt(file.name)}-${isAnnotator ? 'anotasi' : 'edit'}.pdf`)
        );
        showToast('PDF berhasil disimpan!', 'success');
      },
    });

    const modeSel = container.querySelector('#ed-mode');
    const textWrap = container.querySelector('#ed-text-wrap');
    const imgWrap = container.querySelector('#ed-img-wrap');
    modeSel.addEventListener('change', () => {
      textWrap.classList.toggle('hidden', modeSel.value !== 'text');
      imgWrap.classList.toggle('hidden', modeSel.value !== 'image');
    });

    container.querySelector('#ed-img-file')?.addEventListener('change', async (e) => {
      if (e.target.files[0]) pendingImgDataUrl = await readFileAsDataUrl(e.target.files[0]);
    });
    container.querySelector('#ed-undo').addEventListener('click', () => {
      if (!stage) return;
      getOps(stage.getCurrentPage()).pop();
      stage.redraw();
    });
    container.querySelector('#ed-clear').addEventListener('click', () => {
      if (!stage) return;
      itemsByPage.set(stage.getCurrentPage(), []);
      stage.redraw();
    });
  }

  handlers['edit-pdf'] = (container, tool) => setupCanvasEditor(container, tool, false);
  handlers['anotator-pdf'] = (container, tool) => setupCanvasEditor(container, tool, true);

  // 29. Pembaca PDF
  handlers['pembaca-pdf'] = (container, tool) => {
    let pdfJsDoc = null;
    let currentPage = 1;
    let scale = 1.25;
    let fileBlobUrl = null;

    createToolWorkspace(container, tool, {
      actionLabel: 'Cetak / Buka Penuh',
      optionsHtml: `
        <label class="field-label">Cari Teks di PDF</label>
        <div class="btn-row">
          <input id="rd-search" class="input" placeholder="Kata kunci..." />
          <button type="button" class="btn-secondary btn-sm" id="rd-find-btn">Cari</button>
        </div>
        <div id="rd-search-res" class="help-text mt-2"></div>
        <label class="field-label mt-3">Kontrol Zoom</label>
        <div class="btn-row">
          <button type="button" class="btn-secondary btn-sm" id="rd-zoom-out">−</button>
          <span id="rd-zoom-lbl" class="info-pill">125%</span>
          <button type="button" class="btn-secondary btn-sm" id="rd-zoom-in">+</button>
        </div>
      `,
      onFilesChange: async (files, api) => {
        if (!files.length) return;
        if (fileBlobUrl) URL.revokeObjectURL(fileBlobUrl);
        fileBlobUrl = URL.createObjectURL(files[0]);
        pdfJsDoc = await loadPdfJsDoc(await readFileAsArrayBuffer(files[0]));
        currentPage = 1;
        const wrap = document.createElement('div');
        wrap.innerHTML = `
          <div class="stage-bar">
            <div class="stage-nav">
              <button type="button" class="btn-secondary btn-sm" id="rd-prev">◀</button>
              <span id="rd-page-info">Halaman 1 / ${pdfJsDoc.numPages}</span>
              <button type="button" class="btn-secondary btn-sm" id="rd-next">▶</button>
            </div>
            <span class="muted">${escapeHtml(files[0].name)}</span>
          </div>
          <div class="stage-canvas-shell"><canvas id="rd-canvas"></canvas></div>
        `;
        api.showPreview(wrap);

        const renderPage = async () => {
          wrap.querySelector('#rd-page-info').textContent = `Halaman ${currentPage} / ${pdfJsDoc.numPages}`;
          wrap.querySelector('#rd-prev').disabled = currentPage <= 1;
          wrap.querySelector('#rd-next').disabled = currentPage >= pdfJsDoc.numPages;
          const { canvas } = await renderPdfPageToCanvas(pdfJsDoc, currentPage, scale);
          const target = wrap.querySelector('#rd-canvas');
          target.width = canvas.width;
          target.height = canvas.height;
          target.getContext('2d').drawImage(canvas, 0, 0);
        };

        wrap.querySelector('#rd-prev').onclick = () => {
          if (currentPage > 1) {
            currentPage--;
            renderPage();
          }
        };
        wrap.querySelector('#rd-next').onclick = () => {
          if (currentPage < pdfJsDoc.numPages) {
            currentPage++;
            renderPage();
          }
        };
        api.query('#rd-zoom-in').onclick = () => {
          scale = Math.min(3, scale + 0.25);
          api.query('#rd-zoom-lbl').textContent = `${Math.round(scale * 100)}%`;
          renderPage();
        };
        api.query('#rd-zoom-out').onclick = () => {
          scale = Math.max(0.5, scale - 0.25);
          api.query('#rd-zoom-lbl').textContent = `${Math.round(scale * 100)}%`;
          renderPage();
        };
        api.query('#rd-find-btn').onclick = async () => {
          const q = api.query('#rd-search').value.trim().toLowerCase();
          if (!q) return;
          const matches = [];
          for (let i = 1; i <= pdfJsDoc.numPages; i++) {
            const p = await pdfJsDoc.getPage(i);
            const tc = await p.getTextContent();
            const txt = tc.items.map((x) => x.str).join(' ').toLowerCase();
            if (txt.includes(q)) matches.push(i);
          }
          const resEl = api.query('#rd-search-res');
          if (!matches.length) {
            resEl.textContent = 'Tidak ditemukan kecocokan.';
          } else {
            resEl.innerHTML = `Ditemukan di halaman: ${matches
              .map((p) => `<button type="button" class="btn-text jump-pg" data-p="${p}">Hal ${p}</button>`)
              .join(', ')}`;
            resEl.querySelectorAll('.jump-pg').forEach((b) =>
              b.addEventListener('click', () => {
                currentPage = Number(b.dataset.p);
                renderPage();
              })
            );
          }
        };

        await renderPage();
      },
      onRun: async () => {
        if (fileBlobUrl) window.open(fileBlobUrl, '_blank', 'noopener');
      },
    });
  };

  // 30. Nomor Halaman
  handlers['nomor-halaman'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Tambahkan Nomor Halaman',
      optionsHtml: `
        <label class="field-label">Posisi Nomor</label>
        <select id="num-pos" class="input">
          <option value="bc" selected>Bawah Tengah</option>
          <option value="br">Bawah Kanan</option>
          <option value="bl">Bawah Kiri</option>
          <option value="tc">Atas Tengah</option>
          <option value="tr">Atas Kanan</option>
          <option value="tl">Atas Kiri</option>
        </select>
        <label class="field-label mt-2">Format Teks</label>
        <select id="num-fmt" class="input">
          <option value="n" selected>1, 2, 3...</option>
          <option value="hal">Halaman 1</option>
          <option value="slash">1 / N</option>
          <option value="of">Halaman 1 dari N</option>
        </select>
        <label class="field-label mt-2">Mulai dari angka</label>
        <input type="number" id="num-start" class="input" value="1" min="1" />
        <label class="checkbox-row mt-2">
          <input type="checkbox" id="num-skip1" />
          <span>Lewati halaman pertama (Sampul)</span>
        </label>
      `,
      onRun: async ([file], api) => {
        await ensureLibs(['pdfLib']);
        const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
        const doc = await PDFDocument.load(await readFileAsArrayBuffer(file), { ignoreEncryption: true });
        const font = await doc.embedFont(StandardFonts.Helvetica);
        const pages = doc.getPages();
        const total = pages.length;

        const pos = api.query('#num-pos').value;
        const fmt = api.query('#num-fmt').value;
        const startNum = parseInt(api.query('#num-start').value || '1', 10);
        const skipFirst = api.query('#num-skip1').checked;

        pages.forEach((page, idx) => {
          if (skipFirst && idx === 0) return;
          const n = startNum + idx;
          let label = String(n);
          if (fmt === 'hal') label = `Halaman ${n}`;
          else if (fmt === 'slash') label = `${n} / ${total + startNum - 1}`;
          else if (fmt === 'of') label = `Halaman ${n} dari ${total + startNum - 1}`;

          const size = 11;
          const tw = font.widthOfTextAtSize(label, size);
          const { width: pw, height: ph } = page.getSize();
          const margin = 26;

          const x = pos.endsWith('l') ? margin : pos.endsWith('r') ? pw - tw - margin : (pw - tw) / 2;
          const y = pos.startsWith('t') ? ph - margin - size : margin;
          page.drawText(label, { x, y, size, font, color: rgb(0.2, 0.25, 0.35) });
        });

        const outBytes = await doc.save();
        api.showResult(`
          <div class="result-success">
            <div><strong>Nomor halaman ditambahkan!</strong> (${total} halaman • ${formatBytes(outBytes.byteLength)})</div>
            <button type="button" class="btn-primary" id="dl-num">Unduh PDF</button>
          </div>
        `);
        api.query('#dl-num').addEventListener('click', () => downloadBytes(outBytes, `${stripExt(file.name)}-bernomor.pdf`));
        showToast('Nomor halaman berhasil ditambahkan!', 'success');
      },
    });
  };

  // 31. Pangkas PDF (Crop)
  handlers['pangkas-pdf'] = (container, tool) => {
    let cropNorm = { top: 0.08, right: 0.08, bottom: 0.08, left: 0.08 };
    let stage = null;

    createToolWorkspace(container, tool, {
      actionLabel: 'Pangkas PDF',
      optionsHtml: `
        <label class="field-label">Potong Margin Atas (<span id="cr-t-v">8</span>%)</label>
        <input type="range" id="cr-t" min="0" max="40" value="8" class="range-input" />
        <label class="field-label mt-2">Potong Margin Bawah (<span id="cr-b-v">8</span>%)</label>
        <input type="range" id="cr-b" min="0" max="40" value="8" class="range-input" />
        <label class="field-label mt-2">Potong Margin Kiri (<span id="cr-l-v">8</span>%)</label>
        <input type="range" id="cr-l" min="0" max="40" value="8" class="range-input" />
        <label class="field-label mt-2">Potong Margin Kanan (<span id="cr-r-v">8</span>%)</label>
        <input type="range" id="cr-r" min="0" max="40" value="8" class="range-input" />
      `,
      onFilesChange: async (files, api) => {
        if (stage) stage.destroy();
        if (!files.length) return;
        const pdfJsDoc = await loadPdfJsDoc(await readFileAsArrayBuffer(files[0]));
        const wrap = document.createElement('div');
        api.showPreview(wrap);

        stage = createInteractiveStage(wrap, pdfJsDoc, (ctx, _p, w, h) => {
          const x = cropNorm.left * w;
          const y = cropNorm.top * h;
          const cw = w * (1 - cropNorm.left - cropNorm.right);
          const ch = h * (1 - cropNorm.top - cropNorm.bottom);

          ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
          ctx.fillRect(0, 0, w, h);
          ctx.clearRect(x, y, cw, ch);
          ctx.strokeStyle = '#14b8a6';
          ctx.lineWidth = 2.5;
          ctx.setLineDash([6, 4]);
          ctx.strokeRect(x, y, cw, ch);
        });
      },
      onRun: async ([file], api) => {
        await ensureLibs(['pdfLib']);
        const { PDFDocument } = window.PDFLib;
        const doc = await PDFDocument.load(await readFileAsArrayBuffer(file), { ignoreEncryption: true });
        doc.getPages().forEach((page) => {
          const { width: pw, height: ph } = page.getSize();
          const x = pw * cropNorm.left;
          const y = ph * cropNorm.bottom;
          const w = Math.max(20, pw * (1 - cropNorm.left - cropNorm.right));
          const h = Math.max(20, ph * (1 - cropNorm.top - cropNorm.bottom));
          page.setCropBox(x, y, w, h);
          page.setMediaBox(x, y, w, h);
        });
        const outBytes = await doc.save();
        api.showResult(`
          <div class="result-success">
            <div><strong>PDF berhasil dipangkas!</strong> (${formatBytes(outBytes.byteLength)})</div>
            <button type="button" class="btn-primary" id="dl-crop">Unduh PDF</button>
          </div>
        `);
        api.query('#dl-crop').addEventListener('click', () => downloadBytes(outBytes, `${stripExt(file.name)}-pangkas.pdf`));
        showToast('PDF berhasil dipangkas!', 'success');
      },
    });

    ['t', 'b', 'l', 'r'].forEach((k) => {
      const mapKey = { t: 'top', b: 'bottom', l: 'left', r: 'right' }[k];
      const inp = container.querySelector(`#cr-${k}`);
      const lbl = container.querySelector(`#cr-${k}-v`);
      inp.addEventListener('input', () => {
        lbl.textContent = inp.value;
        cropNorm[mapKey] = parseInt(inp.value, 10) / 100;
        if (stage) stage.redraw();
      });
    });
  };

  // 32. Sunting PDF (True Redact / Sensor Permanen)
  handlers['sunting-pdf'] = (container, tool) => {
    const boxesByPage = new Map();
    let activeBox = null;
    let stage = null;

    const getBoxes = (p) => {
      if (!boxesByPage.has(p)) boxesByPage.set(p, []);
      return boxesByPage.get(p);
    };

    createToolWorkspace(container, tool, {
      actionLabel: 'Terapkan Sensor Permanen',
      optionsHtml: `
        <p class="help-text">Seret kotak hitam di atas area sensitif pada pratinjau PDF. Halaman yang disensor akan di-rasterisasi permanen agar teks di balik kotak hitam tidak dapat disalin atau diekstrak lagi.</p>
        <div class="btn-row mt-2">
          <button type="button" class="btn-secondary btn-sm" id="rdc-undo">↶ Urungkan</button>
          <button type="button" class="btn-text btn-sm" id="rdc-clear">Bersihkan Halaman</button>
        </div>
      `,
      onFilesChange: async (files, api) => {
        boxesByPage.clear();
        if (stage) stage.destroy();
        if (!files.length) return;
        const pdfJsDoc = await loadPdfJsDoc(await readFileAsArrayBuffer(files[0]));
        const wrap = document.createElement('div');
        api.showPreview(wrap);

        stage = createInteractiveStage(
          wrap,
          pdfJsDoc,
          (ctx, pNum) => {
            ctx.fillStyle = '#000000';
            for (const b of getBoxes(pNum)) ctx.fillRect(b.x, b.y, b.w, b.h);
            if (activeBox) {
              ctx.fillStyle = 'rgba(0,0,0,0.75)';
              ctx.fillRect(activeBox.x, activeBox.y, activeBox.w, activeBox.h);
            }
          },
          (phase, pt, pNum, redraw) => {
            if (phase === 'down') {
              activeBox = { x: pt.x, y: pt.y, w: 0, h: 0, sx: pt.x, sy: pt.y, cw: pt.w, ch: pt.h };
            } else if (phase === 'move' && activeBox) {
              activeBox.x = Math.min(activeBox.sx, pt.x);
              activeBox.y = Math.min(activeBox.sy, pt.y);
              activeBox.w = Math.abs(pt.x - activeBox.sx);
              activeBox.h = Math.abs(pt.y - activeBox.sy);
              redraw();
            } else if (phase === 'up' && activeBox) {
              if (activeBox.w > 4 && activeBox.h > 4) getBoxes(pNum).push(activeBox);
              activeBox = null;
              redraw();
            }
          }
        );
      },
      onRun: async ([file], api) => {
        await ensureLibs(['pdfLib', 'pdfJs']);
        const { PDFDocument } = window.PDFLib;
        const buf = await readFileAsArrayBuffer(file);
        const pdfJsDoc = await loadPdfJsDoc(buf);
        const outDoc = await PDFDocument.create();
        const srcDoc = await PDFDocument.load(buf, { ignoreEncryption: true });

        for (let i = 1; i <= pdfJsDoc.numPages; i++) {
          api.setProgress(Math.round((i / pdfJsDoc.numPages) * 90), `Memproses halaman ${i}/${pdfJsDoc.numPages}...`);
          const boxes = getBoxes(i);
          if (!boxes.length) {
            const [copied] = await outDoc.copyPages(srcDoc, [i - 1]);
            outDoc.addPage(copied);
          } else {
            // True redaction: rasterize page + draw permanent black rectangles
            const page = await pdfJsDoc.getPage(i);
            const baseVp = page.getViewport({ scale: 1 });
            const { canvas } = await renderPdfPageToCanvas(pdfJsDoc, i, 2.0);
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#000000';
            for (const b of boxes) {
              const rx = (b.x / b.cw) * canvas.width;
              const ry = (b.y / b.ch) * canvas.height;
              const rw = (b.w / b.cw) * canvas.width;
              const rh = (b.h / b.ch) * canvas.height;
              ctx.fillRect(rx, ry, rw, rh);
            }
            const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.92);
            const img = await outDoc.embedJpg(await jpgBlob.arrayBuffer());
            const newPage = outDoc.addPage([baseVp.width, baseVp.height]);
            newPage.drawImage(img, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
          }
        }

        const outBytes = await outDoc.save();
        api.showResult(`
          <div class="result-success">
            <div><strong>Sensor permanen berhasil diterapkan!</strong> (${formatBytes(outBytes.byteLength)})</div>
            <button type="button" class="btn-primary" id="dl-redact">Unduh PDF</button>
          </div>
        `);
        api.query('#dl-redact').addEventListener('click', () => downloadBytes(outBytes, `${stripExt(file.name)}-disensor.pdf`));
        showToast('Redaksi permanen selesai!', 'success');
      },
    });

    container.querySelector('#rdc-undo').onclick = () => {
      if (!stage) return;
      getBoxes(stage.getCurrentPage()).pop();
      stage.redraw();
    };
    container.querySelector('#rdc-clear').onclick = () => {
      if (!stage) return;
      boxesByPage.set(stage.getCurrentPage(), []);
      stage.redraw();
    };
  };

  // 33. Tanda Air PDF (Watermark)
  handlers['tanda-air-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Pasang Tanda Air',
      optionsHtml: `
        <label class="field-label">Teks Tanda Air</label>
        <input id="wm-text" class="input" value="RAHASIA" />
        <label class="field-label mt-2">Ukuran Font</label>
        <input type="number" id="wm-size" class="input" value="48" min="12" max="140" />
        <label class="field-label mt-2">Transparansi (<span id="wm-op-v">25</span>%)</label>
        <input type="range" id="wm-op" min="5" max="90" value="25" class="range-input" />
        <label class="field-label mt-2">Sudut Kemiringan</label>
        <input type="number" id="wm-rot" class="input" value="45" min="-90" max="90" />
        <label class="field-label mt-2">Warna</label>
        <input type="color" id="wm-col" class="input-color" value="#dc2626" />
      `,
      onRun: async ([file], api) => {
        await ensureLibs(['pdfLib']);
        const { PDFDocument, StandardFonts, rgb, degrees } = window.PDFLib;
        const doc = await PDFDocument.load(await readFileAsArrayBuffer(file), { ignoreEncryption: true });
        const font = await doc.embedFont(StandardFonts.HelveticaBold);

        const text = api.query('#wm-text').value || 'WATERMARK';
        const size = parseInt(api.query('#wm-size').value || '48', 10);
        const opacity = parseInt(api.query('#wm-op').value || '25', 10) / 100;
        const rot = parseInt(api.query('#wm-rot').value || '45', 10);
        const c = hexToRgbNorm(api.query('#wm-col').value);
        const tw = font.widthOfTextAtSize(text, size);

        doc.getPages().forEach((page) => {
          const { width: pw, height: ph } = page.getSize();
          page.drawText(text, {
            x: pw / 2 - (tw * Math.cos((rot * Math.PI) / 180)) / 2,
            y: ph / 2 - (tw * Math.sin((rot * Math.PI) / 180)) / 2,
            size,
            font,
            color: rgb(c.r, c.g, c.b),
            opacity,
            rotate: degrees(rot),
          });
        });

        const outBytes = await doc.save();
        api.showResult(`
          <div class="result-success">
            <div><strong>Watermark berhasil dipasang!</strong> (${formatBytes(outBytes.byteLength)})</div>
            <button type="button" class="btn-primary" id="dl-wm">Unduh PDF</button>
          </div>
        `);
        api.query('#dl-wm').addEventListener('click', () => downloadBytes(outBytes, `${stripExt(file.name)}-watermark.pdf`));
        showToast('Tanda air berhasil ditambahkan!', 'success');
      },
    });
    const op = container.querySelector('#wm-op');
    const opv = container.querySelector('#wm-op-v');
    op.addEventListener('input', () => (opv.textContent = op.value));
  };

  // 34. Pengisi Formulir PDF (AcroForm auto-detector + Click-to-type fallback)
  handlers['pengisi-formulir-pdf'] = (container, tool) => {
    let detectedFields = [];
    const quickStamps = new Map();
    let stage = null;

    createToolWorkspace(container, tool, {
      actionLabel: 'Simpan Formulir Terisi',
      optionsHtml: `
        <div id="form-fields-box">
          <p class="help-text">Unggah PDF untuk mendeteksi kolom formulir AcroForm secara otomatis. Jika PDF tidak memiliki field interaktif, klik langsung pada halaman PDF untuk mengetik teks.</p>
        </div>
        <label class="field-label mt-3">Teks Cepat (jika klik di halaman)</label>
        <input id="ff-quick-txt" class="input" value="Diisi" />
        <label class="checkbox-row mt-2">
          <input type="checkbox" id="ff-flatten" />
          <span>Ratakan (flatten) formulir setelah diisi</span>
        </label>
      `,
      onFilesChange: async (files, api) => {
        detectedFields = [];
        quickStamps.clear();
        if (stage) stage.destroy();
        if (!files.length) return;
        await ensureLibs(['pdfLib']);
        const buf = await readFileAsArrayBuffer(files[0]);
        const doc = await window.PDFLib.PDFDocument.load(buf, { ignoreEncryption: true });
        const form = doc.getForm();
        const fields = form.getFields();
        const box = api.query('#form-fields-box');

        if (fields.length) {
          box.innerHTML = `<div class="info-pill mb-2">Terdeteksi <b>${fields.length}</b> kolom formulir:</div>`;
          fields.forEach((f, idx) => {
            const name = f.getName();
            const typeName = f.constructor.name;
            const row = document.createElement('div');
            row.className = 'mb-2';
            if (typeName === 'PDFCheckBox') {
              row.innerHTML = `<label class="checkbox-row"><input type="checkbox" id="acf-${idx}" ${f.isChecked() ? 'checked' : ''} /><span>${escapeHtml(name)}</span></label>`;
            } else if (typeName === 'PDFDropdown' || typeName === 'PDFOptionList') {
              const opts = f.getOptions();
              const sel = f.getSelected()[0] || '';
              row.innerHTML = `<label class="field-label">${escapeHtml(name)}</label><select id="acf-${idx}" class="input">${opts.map((o) => `<option value="${escapeHtml(o)}" ${o === sel ? 'selected' : ''}>${escapeHtml(o)}</option>`).join('')}</select>`;
            } else {
              let val = '';
              try {
                val = f.getText() || '';
              } catch {
                val = '';
              }
              row.innerHTML = `<label class="field-label">${escapeHtml(name)}</label><input id="acf-${idx}" class="input" value="${escapeHtml(val)}" />`;
            }
            box.appendChild(row);
            detectedFields.push({ name, typeName, inputId: `acf-${idx}` });
          });
        } else {
          box.innerHTML = `<p class="help-text">Tidak ditemukan field AcroForm interaktif. <b>Klik langsung</b> di halaman pratinjau untuk menempelkan teks di koordinat tersebut.</p>`;
        }

        const pdfJsDoc = await loadPdfJsDoc(buf);
        const wrap = document.createElement('div');
        api.showPreview(wrap);
        stage = createInteractiveStage(
          wrap,
          pdfJsDoc,
          (ctx, pNum) => {
            ctx.fillStyle = '#0f172a';
            ctx.font = '600 14px Inter, Arial, sans-serif';
            for (const s of quickStamps.get(pNum) || []) {
              ctx.fillText(s.text, s.x, s.y);
            }
          },
          (phase, pt, pNum, redraw) => {
            if (phase === 'down') {
              const txt = api.query('#ff-quick-txt').value;
              if (!txt) return;
              if (!quickStamps.has(pNum)) quickStamps.set(pNum, []);
              quickStamps.get(pNum).push({ x: pt.x, y: pt.y, text: txt, cw: pt.w, ch: pt.h });
              redraw();
            }
          }
        );
      },
      onRun: async ([file], api) => {
        await ensureLibs(['pdfLib']);
        const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
        const doc = await PDFDocument.load(await readFileAsArrayBuffer(file), { ignoreEncryption: true });
        const form = doc.getForm();
        const font = await doc.embedFont(StandardFonts.Helvetica);

        for (const df of detectedFields) {
          const el = api.query(`#${df.inputId}`);
          if (!el) continue;
          try {
            if (df.typeName === 'PDFCheckBox') {
              const cb = form.getCheckBox(df.name);
              if (el.checked) cb.check();
              else cb.uncheck();
            } else if (df.typeName === 'PDFDropdown') {
              form.getDropdown(df.name).select(el.value);
            } else if (df.typeName === 'PDFOptionList') {
              form.getOptionList(df.name).select(el.value);
            } else {
              form.getTextField(df.name).setText(el.value);
            }
          } catch {
            // Skip incompatible field
          }
        }

        const pages = doc.getPages();
        for (const [pNum, stamps] of quickStamps.entries()) {
          const page = pages[pNum - 1];
          if (!page) continue;
          const { width: pw, height: ph } = page.getSize();
          for (const s of stamps) {
            page.drawText(s.text, {
              x: (s.x / s.cw) * pw,
              y: ph - (s.y / s.ch) * ph,
              size: 11,
              font,
              color: rgb(0.05, 0.1, 0.2),
            });
          }
        }

        if (api.query('#ff-flatten').checked) {
          try {
            form.flatten();
          } catch {
            // Ignore
          }
        }

        const outBytes = await doc.save();
        api.showResult(`
          <div class="result-success">
            <div><strong>Formulir PDF berhasil disimpan!</strong> (${formatBytes(outBytes.byteLength)})</div>
            <button type="button" class="btn-primary" id="dl-form">Unduh PDF</button>
          </div>
        `);
        api.query('#dl-form').addEventListener('click', () => downloadBytes(outBytes, `${stripExt(file.name)}-terisi.pdf`));
        showToast('Formulir berhasil diisi!', 'success');
      },
    });
  };

  // 35. Bagikan PDF
  handlers['bagikan-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Buat Paket Berbagi',
      optionsHtml: `
        <label class="field-label">Judul Dokumen</label>
        <input id="sh-title" class="input" placeholder="cth: Proposal Proyek 2026" />
        <label class="field-label mt-2">Catatan untuk Penerima</label>
        <textarea id="sh-note" class="textarea" rows="3" placeholder="Halo, silakan tinjau dokumen berikut..."></textarea>
        <p class="help-text mt-2">Karena aplikasi berjalan 100% statis di browser (tanpa server), fitur ini membuat file <b>Penampil HTML Mandiri</b> yang bisa langsung dibuka di browser siapa pun serta mendukung tombol <b>Web Share</b>.</p>
      `,
      onRun: async ([file], api) => {
        if (!(await isPdfMagicBytes(file))) {
          throw new Error('File yang diunggah bukan dokumen PDF yang valid.');
        }
        await ensureLibs(['qrcode']);
        const b64Raw = await readFileAsDataUrl(file);
        const b64 = `data:application/pdf;base64,${(b64Raw.split(',')[1] || '').replace(/[^a-zA-Z0-9+/=]/g, '')}`;
        const title = api.query('#sh-title').value.trim() || file.name;
        const note = api.query('#sh-note').value.trim();

        const standaloneHtml = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>
  body{margin:0;font-family:system-ui,sans-serif;background:#0f172a;color:#f8fafc;display:flex;flex-direction:column;height:100vh}
  header{padding:12px 20px;background:#1e293b;display:flex;justify-content:space-between;align-items:center;gap:12px;border-bottom:1px solid #334155}
  .note{font-size:13px;color:#cbd5e1;margin-top:2px}
  a.btn{background:#0d9488;color:#fff;text-decoration:none;padding:8px 14px;border-radius:8px;font-weight:600;font-size:13px;white-space:nowrap}
  iframe{flex:1;border:none;width:100%;background:#fff}
</style>
</head>
<body>
  <header>
    <div>
      <strong>${escapeHtml(title)}</strong>
      ${note ? `<div class="note">${escapeHtml(note)}</div>` : ''}
    </div>
    <a class="btn" href="${b64}" download="${escapeHtml(file.name)}">Unduh PDF (${formatBytes(file.size)})</a>
  </header>
  <iframe src="${b64}"></iframe>
</body>
</html>`;

        const htmlBlob = new Blob([standaloneHtml], { type: 'text/html;charset=utf-8' });
        const canNativeShare = typeof navigator.share === 'function' && navigator.canShare?.({ files: [file] });

        api.showResult(`
          <div class="result-success">
            <div><strong>Paket berbagi siap!</strong></div>
            <div class="btn-row">
              <button type="button" class="btn-primary" id="dl-sh-html">Unduh Penampil HTML</button>
              ${canNativeShare ? '<button type="button" class="btn-secondary" id="btn-web-share">Bagikan via Perangkat</button>' : ''}
            </div>
          </div>
          <div class="share-qr-box mt-3">
            <div id="qr-target"></div>
            <div class="help-text">QR Code menuju aplikasi OlahPDF untuk membuka/mengirim ulang dokumen ini.</div>
          </div>
        `);

        api.query('#dl-sh-html').addEventListener('click', () =>
          downloadBlob(htmlBlob, `${stripExt(file.name)}-bagikan.html`)
        );
        if (canNativeShare) {
          api.query('#btn-web-share').addEventListener('click', async () => {
            await navigator.share({ title, text: note || title, files: [file] });
          });
        }
        new window.QRCode(api.query('#qr-target'), {
          text: window.location.href,
          width: 120,
          height: 120,
        });
        showToast('Paket berbagi berhasil dibuat!', 'success');
      },
    });
  };
}
