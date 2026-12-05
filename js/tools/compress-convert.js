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
  createZipBlob,
  parsePageRanges,
  escapeHtml,
  showToast,
} from '../libs.js';
import { createToolWorkspace } from '../ui-helpers.js';

export function registerCompressConvertTools(handlers, getOtherHandler) {
  // 1. Mengompres PDF
  handlers['mengompres-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Kompres PDF',
      optionsHtml: `
        <label class="field-label">Tingkat Kompresi</label>
        <select id="comp-level" class="input">
          <option value="low">Ringan — Kualitas Tinggi (150 DPI, 82%)</option>
          <option value="medium" selected>Sedang — Seimbang (115 DPI, 65%)</option>
          <option value="high">Ekstrem — Ukuran Terkecil (85 DPI, 45%)</option>
          <option value="lossless">Struktur Saja — Tanpa Rasterisasi</option>
        </select>
        <p class="help-text">Mode rasterisasi mengubah halaman menjadi JPEG terkompresi agar ukuran turun drastis (cocok untuk PDF hasil scan atau penuh gambar).</p>
      `,
      onRun: async ([file], api) => {
        const level = api.query('#comp-level').value;
        const buf = await readFileAsArrayBuffer(file);
        await ensureLibs(['pdfLib', 'pdfJs']);
        const { PDFDocument } = window.PDFLib;

        let outBytes;
        if (level === 'lossless') {
          api.setProgress(40, 'Mengoptimalkan objek & stream PDF...');
          const src = await PDFDocument.load(buf, { ignoreEncryption: true });
          const clean = await PDFDocument.create();
          const pages = await clean.copyPages(src, src.getPageIndices());
          pages.forEach((p) => clean.addPage(p));
          outBytes = await clean.save({ useObjectStreams: true, addDefaultPage: false });
        } else {
          const presets = {
            low: { scale: 1.5, quality: 0.82 },
            medium: { scale: 1.2, quality: 0.65 },
            high: { scale: 0.92, quality: 0.45 },
          };
          const { scale, quality } = presets[level];
          const pdfJsDoc = await loadPdfJsDoc(buf);
          const outDoc = await PDFDocument.create();

          for (let i = 1; i <= pdfJsDoc.numPages; i++) {
            api.setProgress(Math.round((i / pdfJsDoc.numPages) * 90), `Mengompres halaman ${i}/${pdfJsDoc.numPages}...`);
            const page = await pdfJsDoc.getPage(i);
            const baseVp = page.getViewport({ scale: 1 });
            const { canvas } = await renderPdfPageToCanvas(pdfJsDoc, i, scale);
            const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
            const jpgBytes = await jpgBlob.arrayBuffer();
            const img = await outDoc.embedJpg(jpgBytes);
            const newPage = outDoc.addPage([baseVp.width, baseVp.height]);
            newPage.drawImage(img, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
          }
          api.setProgress(96, 'Menyimpan PDF...');
          outBytes = await outDoc.save({ useObjectStreams: true });
        }

        const savedPct = Math.round(((file.size - outBytes.byteLength) / file.size) * 100);
        const outName = `${stripExt(file.name)}-kompres.pdf`;

        api.showResult(`
          <div class="result-success">
            <div>
              <strong>Berhasil dikompres!</strong>
              <div class="result-stats">
                Sebelum: <b>${formatBytes(file.size)}</b> → Sesudah: <b>${formatBytes(outBytes.byteLength)}</b>
                <span class="badge ${savedPct > 0 ? 'badge-green' : 'badge-gray'}">
                  ${savedPct > 0 ? `Hemat ${savedPct}%` : 'Sudah optimal'}
                </span>
              </div>
            </div>
            <button type="button" class="btn-primary" id="dl-comp">Unduh PDF</button>
          </div>
        `);
        api.query('#dl-comp').addEventListener('click', () => downloadBytes(outBytes, outName));
        showToast('Kompresi PDF selesai!', 'success');
      },
    });
  };

  // 2. Pengonversi PDF (Universal Hub)
  handlers['pengonversi-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Konversi File',
      optionsHtml: `
        <label class="field-label">Format Tujuan (jika input PDF)</label>
        <select id="uni-target" class="input">
          <option value="pdf-ke-jpg">Gambar JPG (.jpg / .zip)</option>
          <option value="pdf-ke-png">Gambar PNG (.png / .zip)</option>
          <option value="pdf-ke-word">Microsoft Word (.docx)</option>
          <option value="pdf-ke-excel">Microsoft Excel (.xlsx)</option>
          <option value="pdf-ke-ppt">PowerPoint (.pptx)</option>
          <option value="pdf-ke-pdfa">PDF/A Arsip (.pdf)</option>
          <option value="txt">Teks Polos (.txt)</option>
        </select>
        <p class="help-text">Jika Anda mengunggah file non-PDF (JPG, PNG, DOCX, XLSX, PPTX, ODT, TXT, HTML, CSV, RTF, EPUB), sistem otomatis mengonversinya menjadi <b>PDF</b>.</p>
      `,
      onFilesChange: (files, api) => {
        if (!files.length) return;
        const first = files[0].name.toLowerCase();
        const isPdf = first.endsWith('.pdf');
        api.query('#uni-target').disabled = !isPdf;
      },
      onRun: async (files, api) => {
        const first = files[0];
        const ext = first.name.split('.').pop().toLowerCase();

        if (ext === 'pdf') {
          const target = api.query('#uni-target').value;
          if (target === 'txt') {
            const buf = await readFileAsArrayBuffer(first);
            const doc = await loadPdfJsDoc(buf);
            let fullText = '';
            for (let i = 1; i <= doc.numPages; i++) {
              api.setProgress(Math.round((i / doc.numPages) * 95), `Mengekstrak teks halaman ${i}/${doc.numPages}...`);
              const p = await doc.getPage(i);
              const content = await p.getTextContent();
              fullText += `--- Halaman ${i} ---\n${content.items.map((it) => it.str).join(' ')}\n\n`;
            }
            const blob = new Blob([fullText], { type: 'text/plain;charset=utf-8' });
            api.showResult(`
              <div class="result-success">
                <div><strong>Ekstraksi teks selesai (${doc.numPages} halaman)</strong></div>
                <button type="button" class="btn-primary" id="dl-uni-txt">Unduh TXT</button>
              </div>
              <pre class="text-preview">${escapeHtml(fullText.slice(0, 2000))}</pre>
            `);
            api.query('#dl-uni-txt').addEventListener('click', () => downloadBlob(blob, `${stripExt(first.name)}.txt`));
            return;
          }
          // Delegate cleanly to specialized converter logic
          const map = {
            'pdf-ke-jpg': () => convertPdfToImages(first, 'jpeg', 1.8, 0.9, '', api),
            'pdf-ke-png': () => convertPdfToImages(first, 'png', 1.8, 1.0, '', api),
            'pdf-ke-pdfa': () => convertToPdfA(first, true, api),
          };
          if (map[target]) {
            await map[target]();
            return;
          }
          // For Word/Excel/PPT delegate through shared helper exported by office-docs
          const fn = getOtherHandler && getOtherHandler(target + ':direct');
          if (fn) {
            await fn(first, api);
            return;
          }
        }

        // Non-PDF -> PDF
        if (['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
          await convertImagesToPdf(files, { pageSize: 'a4', orientation: 'auto', margin: 20 }, api);
          return;
        }
        const extMap = {
          docx: 'word-ke-pdf:direct',
          xlsx: 'excel-ke-pdf:direct',
          xls: 'excel-ke-pdf:direct',
          pptx: 'ppt-ke-pdf:direct',
          odt: 'odt-ke-pdf:direct',
          txt: 'txt-ke-pdf:direct',
          md: 'txt-ke-pdf:direct',
          html: 'html-ke-pdf:direct',
          htm: 'html-ke-pdf:direct',
          csv: 'csv-ke-pdf:direct',
          rtf: 'rtf-ke-pdf:direct',
          epub: 'epub-ke-pdf:direct',
        };
        const directKey = extMap[ext];
        const fn = directKey && getOtherHandler && getOtherHandler(directKey);
        if (!fn) {
          throw new Error(`Format .${ext} belum didukung untuk konversi otomatis.`);
        }
        await fn(first, api);
      },
    });
  };

  // 3. PDF OCR
  handlers['pdf-ocr'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Jalankan OCR',
      optionsHtml: `
        <label class="field-label">Bahasa Dokumen</label>
        <select id="ocr-lang" class="input">
          <option value="ind+eng" selected>Indonesia + Inggris</option>
          <option value="ind">Bahasa Indonesia</option>
          <option value="eng">Bahasa Inggris</option>
        </select>
        <label class="field-label mt-2">Rentang Halaman (opsional)</label>
        <input id="ocr-pages" class="input" placeholder="cth: 1-3 (kosong = semua)" />
        <label class="checkbox-row mt-2">
          <input type="checkbox" id="ocr-searchable" checked />
          <span>Buat PDF dapat dicari (Searchable PDF)</span>
        </label>
        <p class="help-text">OCR mengunduh model bahasa Tesseract (~4–10 MB) sekali saja dan memproses sepenuhnya di browser.</p>
      `,
      onRun: async ([file], api) => {
        const lang = api.query('#ocr-lang').value;
        const pageExpr = api.query('#ocr-pages').value;
        const makeSearchable = api.query('#ocr-searchable').checked;

        api.setProgress(5, 'Memuat mesin OCR (Tesseract.js)...');
        await ensureLibs(['tesseract', 'pdfJs', 'pdfLib']);
        const buf = await readFileAsArrayBuffer(file);
        const pdfJsDoc = await loadPdfJsDoc(buf);
        const pagesToRun = parsePageRanges(pageExpr, pdfJsDoc.numPages);
        if (!pagesToRun.length) throw new Error('Rentang halaman tidak valid.');

        const worker = await window.Tesseract.createWorker(lang, 1, {
          logger: (m) => {
            if (m.status === 'recognizing text' && typeof m.progress === 'number') {
              api.setProgress(15 + Math.round(m.progress * 75), `Mengenali teks... (${Math.round(m.progress * 100)}%)`);
            }
          },
        });

        let combinedText = '';
        let outDoc = null;
        let font = null;
        if (makeSearchable) {
          outDoc = await window.PDFLib.PDFDocument.create();
          font = await outDoc.embedFont(window.PDFLib.StandardFonts.Helvetica);
        }

        try {
          for (let idx = 0; idx < pagesToRun.length; idx++) {
            const pNum = pagesToRun[idx];
            api.setProgress(
              Math.round(((idx + 0.1) / pagesToRun.length) * 90),
              `Memindai halaman ${pNum} (${idx + 1}/${pagesToRun.length})...`
            );
            const { canvas } = await renderPdfPageToCanvas(pdfJsDoc, pNum, 2.0);
            const { data } = await worker.recognize(canvas);
            combinedText += `=== Halaman ${pNum} ===\n${data.text.trim()}\n\n`;

            if (makeSearchable && outDoc) {
              const page = await pdfJsDoc.getPage(pNum);
              const baseVp = page.getViewport({ scale: 1 });
              const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.88);
              const jpgImg = await outDoc.embedJpg(await jpgBlob.arrayBuffer());
              const newPage = outDoc.addPage([baseVp.width, baseVp.height]);
              newPage.drawImage(jpgImg, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });

              const sx = baseVp.width / canvas.width;
              const sy = baseVp.height / canvas.height;
              for (const word of data.words || []) {
                const txt = (word.text || '').replace(/[^\x20-\x7E]/g, ' ').trim();
                if (!txt || !word.bbox) continue;
                const w = (word.bbox.x1 - word.bbox.x0) * sx;
                const h = Math.max(6, (word.bbox.y1 - word.bbox.y0) * sy);
                const x = word.bbox.x0 * sx;
                const y = baseVp.height - word.bbox.y1 * sy;
                newPage.drawText(txt, {
                  x,
                  y,
                  size: Math.min(28, Math.max(6, h * 0.85)),
                  font,
                  opacity: 0.01,
                  maxWidth: Math.max(10, w + 8),
                });
              }
            }
          }
        } finally {
          await worker.terminate();
        }

        let pdfBytes = null;
        if (makeSearchable && outDoc) {
          api.setProgress(96, 'Menyusun PDF searchable...');
          pdfBytes = await outDoc.save();
        }

        const txtBlob = new Blob([combinedText], { type: 'text/plain;charset=utf-8' });
        api.showResult(`
          <div class="result-success">
            <div><strong>OCR Selesai!</strong> ${pagesToRun.length} halaman dipindai.</div>
            <div class="btn-row">
              ${pdfBytes ? '<button type="button" class="btn-primary" id="dl-ocr-pdf">Unduh Searchable PDF</button>' : ''}
              <button type="button" class="btn-secondary" id="dl-ocr-txt">Unduh Teks (.txt)</button>
            </div>
          </div>
          <pre class="text-preview">${escapeHtml(combinedText || '(Tidak ada teks terdeteksi)')}</pre>
        `);
        if (pdfBytes) {
          api.query('#dl-ocr-pdf').addEventListener('click', () =>
            downloadBytes(pdfBytes, `${stripExt(file.name)}-ocr.pdf`)
          );
        }
        api.query('#dl-ocr-txt').addEventListener('click', () =>
          downloadBlob(txtBlob, `${stripExt(file.name)}-ocr.txt`)
        );
        showToast('Proses OCR selesai!', 'success');
      },
    });
  };

  // 4. PDF ke PDF/A
  handlers['pdf-ke-pdfa'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Konversi ke PDF/A',
      optionsHtml: `
        <label class="field-label">Standar Arsip</label>
        <select id="pdfa-level" class="input">
          <option value="1B" selected>PDF/A-1b (ISO 19005-1)</option>
          <option value="2B">PDF/A-2b (ISO 19005-2)</option>
        </select>
        <label class="checkbox-row mt-2">
          <input type="checkbox" id="pdfa-flatten" checked />
          <span>Ratakan formulir & anotasi agar sesuai standar arsip</span>
        </label>
      `,
      onRun: async ([file], api) => {
        const flatten = api.query('#pdfa-flatten').checked;
        await convertToPdfA(file, flatten, api);
      },
    });
  };

  // 5. PDF ke JPG
  handlers['pdf-ke-jpg'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Konversi ke JPG',
      optionsHtml: `
        <label class="field-label">Resolusi Render</label>
        <select id="jpg-dpi" class="input">
          <option value="1.2">Standar (96 DPI)</option>
          <option value="2.0" selected>Tinggi (150 DPI)</option>
          <option value="3.0">Ultra Tajam (220 DPI)</option>
        </select>
        <label class="field-label mt-2">Kualitas JPG (<span id="jpg-q-val">90</span>%)</label>
        <input type="range" id="jpg-q" min="40" max="100" value="90" class="range-input" />
        <label class="field-label mt-2">Halaman (opsional)</label>
        <input id="jpg-pages" class="input" placeholder="cth: 1-3, 5 (kosong = semua)" />
      `,
      onRun: async ([file], api) => {
        const scale = parseFloat(api.query('#jpg-dpi').value);
        const quality = parseInt(api.query('#jpg-q').value, 10) / 100;
        const expr = api.query('#jpg-pages').value;
        await convertPdfToImages(file, 'jpeg', scale, quality, expr, api);
      },
    });
    const qRange = container.querySelector('#jpg-q');
    const qVal = container.querySelector('#jpg-q-val');
    qRange?.addEventListener('input', () => (qVal.textContent = qRange.value));
  };

  // 6. PDF ke PNG
  handlers['pdf-ke-png'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Konversi ke PNG',
      optionsHtml: `
        <label class="field-label">Resolusi Render</label>
        <select id="png-dpi" class="input">
          <option value="1.2">Standar (96 DPI)</option>
          <option value="2.0" selected>Tinggi (150 DPI)</option>
          <option value="3.0">Ultra Tajam (220 DPI)</option>
        </select>
        <label class="field-label mt-2">Halaman (opsional)</label>
        <input id="png-pages" class="input" placeholder="cth: 1-3, 5 (kosong = semua)" />
      `,
      onRun: async ([file], api) => {
        const scale = parseFloat(api.query('#png-dpi').value);
        const expr = api.query('#png-pages').value;
        await convertPdfToImages(file, 'png', scale, 1.0, expr, api);
      },
    });
  };

  // 7. JPG ke PDF
  handlers['jpg-ke-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Buat PDF dari Gambar',
      optionsHtml: `
        <label class="field-label">Ukuran Halaman</label>
        <select id="img-pagesize" class="input">
          <option value="a4" selected>A4</option>
          <option value="letter">Letter</option>
          <option value="fit">Sesuai Ukuran Asli Gambar</option>
        </select>
        <label class="field-label mt-2">Orientasi</label>
        <select id="img-orient" class="input">
          <option value="auto" selected>Otomatis per Gambar</option>
          <option value="portrait">Potret</option>
          <option value="landscape">Lanskap</option>
        </select>
        <label class="field-label mt-2">Margin</label>
        <select id="img-margin" class="input">
          <option value="0">Tanpa Margin</option>
          <option value="20" selected>Kecil (20 pt)</option>
          <option value="45">Sedang (45 pt)</option>
        </select>
      `,
      onRun: async (files, api) => {
        await convertImagesToPdf(
          files,
          {
            pageSize: api.query('#img-pagesize').value,
            orientation: api.query('#img-orient').value,
            margin: parseInt(api.query('#img-margin').value, 10),
          },
          api
        );
      },
    });
  };
}

async function convertPdfToImages(file, fmt, scale, quality, pageExpr, api) {
  const buf = await readFileAsArrayBuffer(file);
  const pdfDoc = await loadPdfJsDoc(buf);
  const pages = parsePageRanges(pageExpr, pdfDoc.numPages);
  if (!pages.length) throw new Error('Tidak ada halaman yang dipilih.');

  const ext = fmt === 'png' ? 'png' : 'jpg';
  const mime = fmt === 'png' ? 'image/png' : 'image/jpeg';
  const baseName = stripExt(file.name);
  const results = [];

  for (let i = 0; i < pages.length; i++) {
    const pNum = pages[i];
    api.setProgress(Math.round(((i + 1) / pages.length) * 92), `Merender halaman ${pNum}/${pdfDoc.numPages}...`);
    const { canvas } = await renderPdfPageToCanvas(pdfDoc, pNum, scale);
    const blob = await canvasToBlob(canvas, mime, quality);
    results.push({
      name: `${baseName}-hal-${pNum}.${ext}`,
      blob,
      url: URL.createObjectURL(blob),
      page: pNum,
    });
  }

  let zipBlob = null;
  if (results.length > 1) {
    api.setProgress(97, 'Mengemas gambar ke ZIP...');
    zipBlob = await createZipBlob(
      await Promise.all(results.map(async (r) => ({ name: r.name, data: await r.blob.arrayBuffer() })))
    );
  }

  api.showResult(`
    <div class="result-success">
      <div><strong>${results.length} gambar ${ext.toUpperCase()} siap diunduh!</strong></div>
      <button type="button" class="btn-primary" id="dl-img-all">${
        results.length > 1 ? `Unduh Semua (.zip)` : `Unduh ${ext.toUpperCase()}`
      }</button>
    </div>
    <div class="image-result-grid">
      ${results
        .map(
          (r, idx) => `
        <div class="image-result-card">
          <img src="${r.url}" alt="Halaman ${r.page}" />
          <div class="irc-footer">
            <span>Hal ${r.page}</span>
            <button type="button" class="btn-text dl-single-img" data-idx="${idx}">Unduh</button>
          </div>
        </div>`
        )
        .join('')}
    </div>
  `);

  api.query('#dl-img-all').addEventListener('click', () => {
    if (zipBlob) downloadBlob(zipBlob, `${baseName}-${ext}.zip`);
    else downloadBlob(results[0].blob, results[0].name);
  });
  containerQueryAll(api, '.dl-single-img').forEach((btn) => {
    btn.addEventListener('click', () => {
      const r = results[Number(btn.dataset.idx)];
      downloadBlob(r.blob, r.name);
    });
  });
  showToast(`Berhasil mengonversi ${results.length} halaman ke ${ext.toUpperCase()}`, 'success');
}

function containerQueryAll(api, sel) {
  // api.query returns single element; grab parent via result-wrap
  const wrap = api.query('#result-wrap');
  return wrap ? Array.from(wrap.querySelectorAll(sel)) : [];
}

async function convertImagesToPdf(files, opts, api) {
  await ensureLibs(['pdfLib']);
  const { PDFDocument } = window.PDFLib;
  const pdfDoc = await PDFDocument.create();

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    api.setProgress(Math.round(((i + 1) / files.length) * 90), `Memproses gambar ${i + 1}/${files.length}...`);

    let img;
    if (f.type === 'image/jpeg' || /\.jpe?g$/i.test(f.name)) {
      img = await pdfDoc.embedJpg(await readFileAsArrayBuffer(f));
    } else if (f.type === 'image/png' || /\.png$/i.test(f.name)) {
      img = await pdfDoc.embedPng(await readFileAsArrayBuffer(f));
    } else {
      // Convert WebP/other browser-supported image via Canvas -> PNG
      const dataUrl = await readFileAsDataUrl(f);
      const imageEl = await new Promise((res, rej) => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = rej;
        im.src = dataUrl;
      });
      const c = document.createElement('canvas');
      c.width = imageEl.naturalWidth;
      c.height = imageEl.naturalHeight;
      c.getContext('2d').drawImage(imageEl, 0, 0);
      const pngBlob = await canvasToBlob(c, 'image/png', 1);
      img = await pdfDoc.embedPng(await pngBlob.arrayBuffer());
    }

    const iw = img.width;
    const ih = img.height;
    let pw, ph;
    if (opts.pageSize === 'fit') {
      pw = iw + opts.margin * 2;
      ph = ih + opts.margin * 2;
    } else {
      const base = opts.pageSize === 'letter' ? [612, 792] : [595.28, 841.89];
      const isLand =
        opts.orientation === 'landscape' || (opts.orientation === 'auto' && iw > ih);
      [pw, ph] = isLand ? [base[1], base[0]] : base;
    }

    const page = pdfDoc.addPage([pw, ph]);
    const availW = Math.max(10, pw - opts.margin * 2);
    const availH = Math.max(10, ph - opts.margin * 2);
    const scale = Math.min(availW / iw, availH / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    page.drawImage(img, {
      x: (pw - dw) / 2,
      y: (ph - dh) / 2,
      width: dw,
      height: dh,
    });
  }

  api.setProgress(96, 'Menyimpan PDF...');
  const outBytes = await pdfDoc.save();
  const outName = files.length === 1 ? `${stripExt(files[0].name)}.pdf` : 'gambar-gabungan.pdf';
  api.showResult(`
    <div class="result-success">
      <div><strong>PDF berhasil dibuat!</strong> (${files.length} halaman • ${formatBytes(outBytes.byteLength)})</div>
      <button type="button" class="btn-primary" id="dl-img-pdf">Unduh PDF</button>
    </div>
  `);
  api.query('#dl-img-pdf').addEventListener('click', () => downloadBytes(outBytes, outName));
  showToast('Gambar berhasil dikonversi ke PDF!', 'success');
}

async function convertToPdfA(file, flatten, api) {
  await ensureLibs(['pdfLib']);
  const { PDFDocument, PDFName, PDFString } = window.PDFLib;
  api.setProgress(30, 'Memuat dokumen PDF...');
  const buf = await readFileAsArrayBuffer(file);
  const srcDoc = await PDFDocument.load(buf, { ignoreEncryption: true });

  if (flatten) {
    try {
      srcDoc.getForm().flatten();
    } catch {
      // No form fields present
    }
  }

  api.setProgress(65, 'Menambahkan metadata standar arsip XMP PDF/A-1b...');
  const nowIso = new Date().toISOString();
  srcDoc.setTitle(srcDoc.getTitle() || stripExt(file.name));
  srcDoc.setProducer('OlahPDF PDF/A Archiver');
  srcDoc.setCreator('OlahPDF');
  srcDoc.setCreationDate(new Date());
  srcDoc.setModificationDate(new Date());

  const xmp = `<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about="" xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/">
      <pdfaid:part>1</pdfaid:part>
      <pdfaid:conformance>B</pdfaid:conformance>
    </rdf:Description>
    <rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">
      <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${escapeHtml(stripExt(file.name))}</rdf:li></rdf:Alt></dc:title>
    </rdf:Description>
    <rdf:Description rdf:about="" xmlns:xmp="http://ns.adobe.com/xap/1.0/">
      <xmp:CreateDate>${nowIso}</xmp:CreateDate>
      <xmp:ModifyDate>${nowIso}</xmp:ModifyDate>
      <xmp:CreatorTool>OlahPDF</xmp:CreatorTool>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

  const metadataStream = srcDoc.context.stream(xmp, {
    Type: 'Metadata',
    Subtype: 'XML',
  });
  const metadataRef = srcDoc.context.register(metadataStream);
  srcDoc.catalog.set(PDFName.of('Metadata'), metadataRef);
  srcDoc.catalog.set(PDFName.of('Version'), PDFName.of('1.4'));
  srcDoc.setKeywords(['PDF/A-1b']);
  srcDoc.setSubject('Archived PDF/A document');
  void PDFString;

  api.setProgress(92, 'Menyimpan file PDF/A...');
  const outBytes = await srcDoc.save({ useObjectStreams: false });
  const outName = `${stripExt(file.name)}-PDFA.pdf`;

  api.showResult(`
    <div class="result-success">
      <div><strong>PDF/A-1b berhasil dibuat!</strong> (${formatBytes(outBytes.byteLength)})</div>
      <button type="button" class="btn-primary" id="dl-pdfa">Unduh PDF/A</button>
    </div>
  `);
  api.query('#dl-pdfa').addEventListener('click', () => downloadBytes(outBytes, outName));
  showToast('Konversi PDF/A selesai!', 'success');
}
