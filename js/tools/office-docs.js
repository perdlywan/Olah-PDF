import {
  ensureLibs,
  formatBytes,
  stripExt,
  readFileAsArrayBuffer,
  readFileAsText,
  downloadBlob,
  downloadBytes,
  loadPdfJsDoc,
  renderPdfPageToCanvas,
  canvasToBlob,
  renderHtmlToPdfBytes,
  sanitizeSafeHtml,
  escapeHtml,
  showToast,
} from '../libs.js';
import { createToolWorkspace } from '../ui-helpers.js';

function finishPdfResult(api, pdfBytes, outName, extraInfo = '') {
  api.showResult(`
    <div class="result-success">
      <div><strong>Berhasil dikonversi ke PDF!</strong> (${formatBytes(pdfBytes.byteLength)}) ${extraInfo}</div>
      <button type="button" class="btn-primary" id="dl-doc-pdf">Unduh PDF</button>
    </div>
  `);
  api.query('#dl-doc-pdf').addEventListener('click', () => downloadBytes(pdfBytes, outName));
  showToast('Konversi selesai!', 'success');
}

export function registerOfficeDocTools(handlers) {
  // 8. PDF ke Word
  async function runPdfToWord(file, api, mode = 'text') {
    await ensureLibs(['pdfJs', 'docx']);
    const { Document, Packer, Paragraph, TextRun, HeadingLevel, ImageRun, PageBreak } = window.docx;
    const buf = await readFileAsArrayBuffer(file);
    const pdfDoc = await loadPdfJsDoc(buf);

    const sectionsChildren = [];
    for (let p = 1; p <= pdfDoc.numPages; p++) {
      api.setProgress(Math.round((p / pdfDoc.numPages) * 88), `Mengekstrak halaman ${p}/${pdfDoc.numPages}...`);
      const page = await pdfDoc.getPage(p);
      const tc = await page.getTextContent();

      if (mode === 'visual' || tc.items.length === 0) {
        const { canvas } = await renderPdfPageToCanvas(pdfDoc, p, 1.8);
        const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
        const arrBuf = await pngBlob.arrayBuffer();
        const ratio = canvas.height / canvas.width;
        const wPx = 580;
        sectionsChildren.push(
          new Paragraph({
            children: [
              new ImageRun({
                data: arrBuf,
                transformation: { width: wPx, height: Math.round(wPx * ratio) },
              }),
            ],
          })
        );
      } else {
        // Group text items by Y line
        const linesMap = new Map();
        for (const item of tc.items) {
          if (!item.str || !item.str.trim()) continue;
          const y = Math.round(item.transform[5] / 4) * 4;
          const x = item.transform[4];
          const fontSize = Math.round(Math.abs(item.transform[0]) || 11);
          if (!linesMap.has(y)) linesMap.set(y, []);
          linesMap.get(y).push({ x, str: item.str, fontSize });
        }
        const sortedYs = Array.from(linesMap.keys()).sort((a, b) => b - a);
        for (const y of sortedYs) {
          const lineItems = linesMap.get(y).sort((a, b) => a.x - b.x);
          const lineText = lineItems.map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim();
          const maxFont = Math.max(...lineItems.map((i) => i.fontSize));
          if (!lineText) continue;
          if (maxFont >= 17) {
            sectionsChildren.push(
              new Paragraph({ text: lineText, heading: HeadingLevel.HEADING_1 })
            );
          } else if (maxFont >= 14) {
            sectionsChildren.push(
              new Paragraph({ text: lineText, heading: HeadingLevel.HEADING_2 })
            );
          } else {
            sectionsChildren.push(
              new Paragraph({
                children: [new TextRun({ text: lineText, size: Math.max(18, Math.min(26, maxFont * 2)) })],
              })
            );
          }
        }
      }
      if (p < pdfDoc.numPages) {
        sectionsChildren.push(new Paragraph({ children: [new PageBreak()] }));
      }
    }

    api.setProgress(94, 'Menyusun file .docx...');
    const doc = new Document({ sections: [{ properties: {}, children: sectionsChildren }] });
    const blob = await Packer.toBlob(doc);
    const outName = `${stripExt(file.name)}.docx`;
    api.showResult(`
      <div class="result-success">
        <div><strong>File Word (.docx) siap!</strong> (${pdfDoc.numPages} halaman • ${formatBytes(blob.size)})</div>
        <button type="button" class="btn-primary" id="dl-docx">Unduh DOCX</button>
      </div>
    `);
    api.query('#dl-docx').addEventListener('click', () => downloadBlob(blob, outName));
    showToast('Konversi PDF ke Word selesai!', 'success');
  }

  handlers['pdf-ke-word'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Konversi ke Word (.docx)',
      optionsHtml: `
        <label class="field-label">Mode Ekstraksi</label>
        <select id="p2w-mode" class="input">
          <option value="text" selected>Teks Terstruktur (dapat diedit penuh)</option>
          <option value="visual">Pertahankan Tata Letak (gambar halaman)</option>
        </select>
      `,
      onRun: async ([file], api) => runPdfToWord(file, api, api.query('#p2w-mode').value),
    });
  };
  handlers['pdf-ke-word:direct'] = (file, api) => runPdfToWord(file, api, 'text');

  // 9. PDF ke Excel
  async function runPdfToExcel(file, api) {
    await ensureLibs(['pdfJs', 'xlsx']);
    const buf = await readFileAsArrayBuffer(file);
    const pdfDoc = await loadPdfJsDoc(buf);
    const wb = window.XLSX.utils.book_new();

    for (let p = 1; p <= pdfDoc.numPages; p++) {
      api.setProgress(Math.round((p / pdfDoc.numPages) * 90), `Mengekstrak tabel halaman ${p}/${pdfDoc.numPages}...`);
      const page = await pdfDoc.getPage(p);
      const tc = await page.getTextContent();

      const rowsMap = new Map();
      for (const item of tc.items) {
        if (!item.str || !item.str.trim()) continue;
        const y = Math.round(item.transform[5] / 5) * 5;
        if (!rowsMap.has(y)) rowsMap.set(y, []);
        rowsMap.get(y).push({ x: item.transform[4], w: item.width || 0, str: item.str.trim() });
      }
      const sortedYs = Array.from(rowsMap.keys()).sort((a, b) => b - a);
      const aoa = [];
      for (const y of sortedYs) {
        const items = rowsMap.get(y).sort((a, b) => a.x - b.x);
        const cells = [];
        let cur = '';
        let lastEnd = null;
        for (const it of items) {
          if (lastEnd !== null && it.x - lastEnd > 18) {
            cells.push(cur.trim());
            cur = it.str;
          } else {
            cur = cur ? `${cur} ${it.str}` : it.str;
          }
          lastEnd = it.x + it.w;
        }
        if (cur.trim()) cells.push(cur.trim());
        if (cells.length) aoa.push(cells);
      }

      const ws = window.XLSX.utils.aoa_to_sheet(aoa.length ? aoa : [['(Halaman kosong atau berupa gambar)']]);
      window.XLSX.utils.book_append_sheet(wb, ws, `Halaman_${p}`.slice(0, 31));
    }

    api.setProgress(96, 'Menyimpan file .xlsx...');
    const outArr = window.XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const outName = `${stripExt(file.name)}.xlsx`;
    api.showResult(`
      <div class="result-success">
        <div><strong>File Excel (.xlsx) siap!</strong> (${pdfDoc.numPages} sheet • ${formatBytes(outArr.byteLength)})</div>
        <button type="button" class="btn-primary" id="dl-xlsx">Unduh XLSX</button>
      </div>
    `);
    api.query('#dl-xlsx').addEventListener('click', () =>
      downloadBytes(outArr, outName, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    );
    showToast('Konversi PDF ke Excel selesai!', 'success');
  }

  handlers['pdf-ke-excel'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Konversi ke Excel (.xlsx)',
      onRun: async ([file], api) => runPdfToExcel(file, api),
    });
  };
  handlers['pdf-ke-excel:direct'] = (file, api) => runPdfToExcel(file, api);

  // 10. PDF ke PPT
  async function runPdfToPpt(file, api) {
    await ensureLibs(['pdfJs', 'pptxgen']);
    const buf = await readFileAsArrayBuffer(file);
    const pdfDoc = await loadPdfJsDoc(buf);
    const pptx = new window.PptxGenJS();
    pptx.layout = 'LAYOUT_16x9';

    for (let p = 1; p <= pdfDoc.numPages; p++) {
      api.setProgress(Math.round((p / pdfDoc.numPages) * 90), `Membuat slide ${p}/${pdfDoc.numPages}...`);
      const { canvas } = await renderPdfPageToCanvas(pdfDoc, p, 1.8);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
      const slide = pptx.addSlide();

      // Fit proportionally inside 10 x 5.625 inches
      const slideW = 10;
      const slideH = 5.625;
      const ratio = canvas.width / canvas.height;
      let w = slideW;
      let h = w / ratio;
      if (h > slideH) {
        h = slideH;
        w = h * ratio;
      }
      slide.addImage({
        data: dataUrl,
        x: (slideW - w) / 2,
        y: (slideH - h) / 2,
        w,
        h,
      });

      const page = await pdfDoc.getPage(p);
      const tc = await page.getTextContent();
      const notes = tc.items.map((i) => i.str).join(' ').trim();
      if (notes) slide.addNotes(notes);
    }

    api.setProgress(96, 'Menyimpan file .pptx...');
    const blob = await pptx.write({ outputType: 'blob' });
    const outName = `${stripExt(file.name)}.pptx`;
    api.showResult(`
      <div class="result-success">
        <div><strong>Presentasi PowerPoint (.pptx) siap!</strong> (${pdfDoc.numPages} slide • ${formatBytes(blob.size)})</div>
        <button type="button" class="btn-primary" id="dl-pptx">Unduh PPTX</button>
      </div>
    `);
    api.query('#dl-pptx').addEventListener('click', () => downloadBlob(blob, outName));
    showToast('Konversi PDF ke PPT selesai!', 'success');
  }

  handlers['pdf-ke-ppt'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Konversi ke PPT (.pptx)',
      onRun: async ([file], api) => runPdfToPpt(file, api),
    });
  };
  handlers['pdf-ke-ppt:direct'] = (file, api) => runPdfToPpt(file, api);

  // 11. Word ke PDF
  async function runWordToPdf(file, api) {
    await ensureLibs(['mammoth']);
    api.setProgress(25, 'Membaca dokumen Word (.docx)...');
    const buf = await readFileAsArrayBuffer(file);
    const { value: html } = await window.mammoth.convertToHtml({ arrayBuffer: buf });
    const pdfBytes = await renderHtmlToPdfBytes(html || '<p>(Dokumen kosong)</p>', {
      onProgress: (msg) => api.setProgress(65, msg),
    });
    finishPdfResult(api, pdfBytes, `${stripExt(file.name)}.pdf`);
  }

  handlers['word-ke-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Konversi Word ke PDF',
      onRun: async ([file], api) => runWordToPdf(file, api),
    });
  };
  handlers['word-ke-pdf:direct'] = (file, api) => runWordToPdf(file, api);

  // 12. Excel ke PDF
  async function runExcelToPdf(file, api, orientation = 'landscape') {
    await ensureLibs(['xlsx']);
    api.setProgress(25, 'Membaca workbook Excel...');
    const buf = await readFileAsArrayBuffer(file);
    const wb = window.XLSX.read(buf, { type: 'array' });
    let html = '';
    for (const sheetName of wb.SheetNames) {
      const sheet = wb.Sheets[sheetName];
      const tableHtml = window.XLSX.utils.sheet_to_html(sheet, { editable: false });
      html += `<h2>${escapeHtml(sheetName)}</h2>${tableHtml}`;
    }
    const pdfBytes = await renderHtmlToPdfBytes(html, {
      orientation,
      onProgress: (msg) => api.setProgress(65, msg),
    });
    finishPdfResult(api, pdfBytes, `${stripExt(file.name)}.pdf`, `(${wb.SheetNames.length} sheet)`);
  }

  handlers['excel-ke-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Konversi Excel ke PDF',
      optionsHtml: `
        <label class="field-label">Orientasi Halaman</label>
        <select id="xl-orient" class="input">
          <option value="landscape" selected>Lanskap (cocok untuk banyak kolom)</option>
          <option value="portrait">Potret</option>
        </select>
      `,
      onRun: async ([file], api) => runExcelToPdf(file, api, api.query('#xl-orient').value),
    });
  };
  handlers['excel-ke-pdf:direct'] = (file, api) => runExcelToPdf(file, api, 'landscape');

  // 13. PPT ke PDF
  async function runPptToPdf(file, api) {
    await ensureLibs(['jsZip', 'html2canvas', 'pdfLib']);
    api.setProgress(20, 'Membaca arsip PowerPoint (.pptx)...');
    const zip = await window.JSZip.loadAsync(await readFileAsArrayBuffer(file));
    const slideFiles = Object.keys(zip.files)
      .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
      .sort((a, b) => parseInt(a.match(/\d+/)[0], 10) - parseInt(b.match(/\d+/)[0], 10));

    if (!slideFiles.length) throw new Error('Tidak ditemukan slide di dalam file PPTX.');

    const { PDFDocument } = window.PDFLib;
    const outDoc = await PDFDocument.create();
    const parser = new DOMParser();

    for (let i = 0; i < slideFiles.length; i++) {
      api.setProgress(25 + Math.round(((i + 1) / slideFiles.length) * 68), `Merender slide ${i + 1}/${slideFiles.length}...`);
      const xmlStr = await zip.files[slideFiles[i]].async('string');
      const xml = parser.parseFromString(xmlStr, 'application/xml');
      const paras = Array.from(xml.getElementsByTagName('a:p')).map((p) =>
        Array.from(p.getElementsByTagName('a:t')).map((t) => t.textContent).join('')
      ).filter((t) => t.trim());

      const relPath = slideFiles[i].replace('ppt/slides/', 'ppt/slides/_rels/') + '.rels';
      const slideImages = [];
      if (zip.files[relPath]) {
        const relXml = parser.parseFromString(await zip.files[relPath].async('string'), 'application/xml');
        for (const rel of Array.from(relXml.getElementsByTagName('Relationship'))) {
          const target = rel.getAttribute('Target') || '';
          if (/\.(png|jpe?g|gif|webp)$/i.test(target)) {
            const mediaKey = ('ppt/' + target.replace(/^(\.\.\/)+/, '')).replace(/\/+/g, '/');
            if (Object.prototype.hasOwnProperty.call(zip.files, mediaKey)) {
              const b64 = await zip.files[mediaKey].async('base64');
              const ext = mediaKey.split('.').pop().toLowerCase();
              slideImages.push(`data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${b64}`);
            }
          }
        }
      }

      const slideHtml = `
        <div style="width:960px;height:540px;padding:42px;background:#ffffff;border:1px solid #e2e8f0;display:flex;flex-direction:column;justify-content:space-between;font-family:Inter,Arial,sans-serif;">
          <div>
            ${paras.length ? `<h1 style="font-size:26px;margin:0 0 18px;color:#0f172a;">${escapeHtml(paras[0])}</h1>` : ''}
            ${paras.slice(1).map((t) => `<p style="font-size:17px;line-height:1.5;margin:0 0 10px;color:#334155;">• ${escapeHtml(t)}</p>`).join('')}
            ${slideImages.length ? `<div style="display:flex;gap:12px;flex-wrap:wrap;margin-top:16px;">${slideImages.slice(0, 3).map((src) => `<img src="${src}" style="max-height:220px;max-width:45%;object-fit:contain;border-radius:6px;"/>`).join('')}</div>` : ''}
          </div>
          <div style="font-size:12px;color:#94a3b8;text-align:right;">Slide ${i + 1} / ${slideFiles.length}</div>
        </div>
      `;

      const host = document.createElement('div');
      host.style.cssText = 'position:fixed;left:-100000px;top:0;';
      host.innerHTML = slideHtml;
      document.body.appendChild(host);
      try {
        const c = await window.html2canvas(host.firstElementChild, { scale: 1.5, backgroundColor: '#ffffff' });
        const jpgBytes = await (await canvasToBlob(c, 'image/jpeg', 0.92)).arrayBuffer();
        const img = await outDoc.embedJpg(jpgBytes);
        const page = outDoc.addPage([720, 405]); // 16:9 points
        page.drawImage(img, { x: 0, y: 0, width: 720, height: 405 });
      } finally {
        host.remove();
      }
    }

    const pdfBytes = await outDoc.save();
    finishPdfResult(api, pdfBytes, `${stripExt(file.name)}.pdf`, `(${slideFiles.length} slide)`);
  }

  handlers['ppt-ke-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Konversi PPT ke PDF',
      onRun: async ([file], api) => runPptToPdf(file, api),
    });
  };
  handlers['ppt-ke-pdf:direct'] = (file, api) => runPptToPdf(file, api);

  // 14. ODT ke PDF
  async function runOdtToPdf(file, api) {
    await ensureLibs(['jsZip']);
    api.setProgress(25, 'Membaca arsip OpenDocument (.odt)...');
    const zip = await window.JSZip.loadAsync(await readFileAsArrayBuffer(file));
    const contentEntry = zip.files['content.xml'];
    if (!contentEntry) throw new Error('File ODT tidak valid (content.xml tidak ditemukan).');
    const xmlStr = await contentEntry.async('string');
    const doc = new DOMParser().parseFromString(xmlStr, 'application/xml');

    const parts = [];
    const walk = (node) => {
      if (node.nodeType !== 1) return;
      const name = node.localName;
      if (name === 'h') {
        const lvl = Math.min(3, parseInt(node.getAttribute('text:outline-level') || '1', 10));
        parts.push(`<h${lvl}>${escapeHtml(node.textContent)}</h${lvl}>`);
        return;
      }
      if (name === 'p') {
        const txt = node.textContent.trim();
        if (txt) parts.push(`<p>${escapeHtml(txt)}</p>`);
        return;
      }
      if (name === 'table') {
        const rows = Array.from(node.getElementsByTagNameNS('*', 'table-row'));
        const rowsHtml = rows
          .map((r) => {
            const cells = Array.from(r.getElementsByTagNameNS('*', 'table-cell'));
            return `<tr>${cells.map((c) => `<td>${escapeHtml(c.textContent.trim())}</td>`).join('')}</tr>`;
          })
          .join('');
        parts.push(`<table>${rowsHtml}</table>`);
        return;
      }
      for (const ch of node.children) walk(ch);
    };
    walk(doc.documentElement);

    const pdfBytes = await renderHtmlToPdfBytes(parts.join('\n') || '<p>(Dokumen kosong)</p>', {
      onProgress: (msg) => api.setProgress(65, msg),
    });
    finishPdfResult(api, pdfBytes, `${stripExt(file.name)}.pdf`);
  }

  handlers['odt-ke-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Konversi ODT ke PDF',
      onRun: async ([file], api) => runOdtToPdf(file, api),
    });
  };
  handlers['odt-ke-pdf:direct'] = (file, api) => runOdtToPdf(file, api);

  // 15. TXT ke PDF
  async function runTxtToPdf(text, outName, opts, api) {
    const html = `<pre style="white-space:pre-wrap;word-break:break-word;background:transparent;padding:0;font-family:${
      opts.mono ? 'monospace' : 'Inter,Arial,sans-serif'
    };font-size:${opts.fontSize}px;line-height:1.6;">${escapeHtml(text)}</pre>`;
    const pdfBytes = await renderHtmlToPdfBytes(html, {
      pageSize: opts.pageSize,
      onProgress: (msg) => api.setProgress(60, msg),
    });
    finishPdfResult(api, pdfBytes, outName);
  }

  handlers['txt-ke-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Konversi TXT ke PDF',
      allowEmptyFile: true,
      extraInputHtml: `
        <div class="editor-box mt-3">
          <label class="field-label">Atau ketik / tempel teks langsung di sini:</label>
          <textarea id="txt-direct" class="textarea" rows="6" placeholder="Ketik atau tempel teks yang ingin dijadikan PDF..."></textarea>
        </div>
      `,
      optionsHtml: `
        <label class="field-label">Ukuran Font (px)</label>
        <input type="number" id="txt-size" class="input" value="13" min="8" max="32" />
        <label class="field-label mt-2">Ukuran Halaman</label>
        <select id="txt-page" class="input">
          <option value="a4" selected>A4</option>
          <option value="letter">Letter</option>
        </select>
        <label class="checkbox-row mt-2">
          <input type="checkbox" id="txt-mono" />
          <span>Gunakan font Monospace</span>
        </label>
      `,
      onRun: async (files, api) => {
        const direct = api.query('#txt-direct').value;
        if (!files.length && !direct.trim()) {
          throw new Error('Unggah file .txt atau isi teks di kotak editor.');
        }
        const text = files.length ? await readFileAsText(files[0]) : direct;
        const outName = files.length ? `${stripExt(files[0].name)}.pdf` : 'dokumen-teks.pdf';
        await runTxtToPdf(
          text,
          outName,
          {
            fontSize: parseInt(api.query('#txt-size').value || '13', 10),
            pageSize: api.query('#txt-page').value,
            mono: api.query('#txt-mono').checked,
          },
          api
        );
      },
    });
  };
  handlers['txt-ke-pdf:direct'] = async (file, api) => {
    const text = await readFileAsText(file);
    await runTxtToPdf(text, `${stripExt(file.name)}.pdf`, { fontSize: 13, pageSize: 'a4', mono: false }, api);
  };

  // 16. RTF ke PDF
  function rtfToHtml(rtf) {
    const skipDestinations = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'object', 'header', 'footer']);
    let i = 0;
    const stack = [];
    let state = { bold: false, italic: false, underline: false, skip: false };
    let out = '';

    while (i < rtf.length) {
      const ch = rtf[i];
      if (ch === '{') {
        stack.push({ ...state });
        i++;
      } else if (ch === '}') {
        state = stack.pop() || state;
        i++;
      } else if (ch === '\\') {
        i++;
        if (i >= rtf.length) break;
        const next = rtf[i];
        if (next === '\\' || next === '{' || next === '}') {
          if (!state.skip) out += escapeHtml(next);
          i++;
        } else if (next === "'") {
          const hex = rtf.slice(i + 1, i + 3);
          const code = parseInt(hex, 16);
          if (!state.skip && !Number.isNaN(code)) out += escapeHtml(String.fromCharCode(code));
          i += 3;
        } else if (next === '*') {
          state.skip = true;
          i++;
        } else {
          const m = rtf.slice(i).match(/^([a-zA-Z]+)(-?\d+)?\s?/);
          if (m) {
            const word = m[1];
            const param = m[2];
            i += m[0].length;
            if (skipDestinations.has(word)) {
              state.skip = true;
            } else if (!state.skip) {
              if (word === 'par' || word === 'line') out += '<br/>';
              else if (word === 'tab') out += '&nbsp;&nbsp;&nbsp;&nbsp;';
              else if (word === 'b') state.bold = param !== '0';
              else if (word === 'i') state.italic = param !== '0';
              else if (word === 'ul') state.underline = param !== '0';
              else if (word === 'u' && param) {
                const cp = parseInt(param, 10);
                out += escapeHtml(String.fromCharCode(cp < 0 ? cp + 65536 : cp));
                if (rtf[i] === '?') i++;
              }
            }
          } else {
            i++;
          }
        }
      } else if (ch === '\r' || ch === '\n') {
        i++;
      } else {
        if (!state.skip) {
          let span = escapeHtml(ch);
          if (state.bold) span = `<b>${span}</b>`;
          if (state.italic) span = `<i>${span}</i>`;
          if (state.underline) span = `<u>${span}</u>`;
          out += span;
        }
        i++;
      }
    }
    return `<div>${out}</div>`;
  }

  async function runRtfToPdf(file, api) {
    api.setProgress(30, 'Mengurai dokumen RTF...');
    const raw = await readFileAsText(file);
    const html = rtfToHtml(raw);
    const pdfBytes = await renderHtmlToPdfBytes(html, {
      onProgress: (msg) => api.setProgress(65, msg),
    });
    finishPdfResult(api, pdfBytes, `${stripExt(file.name)}.pdf`);
  }

  handlers['rtf-ke-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Konversi RTF ke PDF',
      onRun: async ([file], api) => runRtfToPdf(file, api),
    });
  };
  handlers['rtf-ke-pdf:direct'] = (file, api) => runRtfToPdf(file, api);

  // 17. HTML ke PDF
  function sanitizeHtmlForRender(raw) {
    return sanitizeSafeHtml(raw);
  }

  handlers['html-ke-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Konversi HTML ke PDF',
      allowEmptyFile: true,
      extraInputHtml: `
        <div class="editor-box mt-3">
          <label class="field-label">Atau tempel kode HTML di sini:</label>
          <textarea id="html-direct" class="textarea" rows="6" placeholder="<h1>Judul Dokumen</h1><p>Isi paragraf...</p>"></textarea>
        </div>
      `,
      optionsHtml: `
        <label class="field-label">Orientasi</label>
        <select id="html-orient" class="input">
          <option value="portrait" selected>Potret (A4)</option>
          <option value="landscape">Lanskap (A4)</option>
        </select>
      `,
      onRun: async (files, api) => {
        const direct = api.query('#html-direct').value;
        if (!files.length && !direct.trim()) {
          throw new Error('Unggah file .html atau isi kode HTML.');
        }
        const raw = files.length ? await readFileAsText(files[0]) : direct;
        const clean = sanitizeHtmlForRender(raw);
        const pdfBytes = await renderHtmlToPdfBytes(clean, {
          orientation: api.query('#html-orient').value,
          onProgress: (msg) => api.setProgress(65, msg),
        });
        const outName = files.length ? `${stripExt(files[0].name)}.pdf` : 'halaman-web.pdf';
        finishPdfResult(api, pdfBytes, outName);
      },
    });
  };
  handlers['html-ke-pdf:direct'] = async (file, api) => {
    const raw = await readFileAsText(file);
    const pdfBytes = await renderHtmlToPdfBytes(sanitizeHtmlForRender(raw), {
      onProgress: (msg) => api.setProgress(65, msg),
    });
    finishPdfResult(api, pdfBytes, `${stripExt(file.name)}.pdf`);
  };

  // 18. EPUB ke PDF
  async function runEpubToPdf(file, api) {
    await ensureLibs(['jsZip']);
    api.setProgress(20, 'Membaca arsip e-book (.epub)...');
    const zip = await window.JSZip.loadAsync(await readFileAsArrayBuffer(file));
    const parser = new DOMParser();

    let opfPath = '';
    if (zip.files['META-INF/container.xml']) {
      const cXml = parser.parseFromString(await zip.files['META-INF/container.xml'].async('string'), 'application/xml');
      opfPath = cXml.querySelector('rootfile')?.getAttribute('full-path') || '';
    }
    if (!opfPath) {
      opfPath = Object.keys(zip.files).find((k) => k.endsWith('.opf')) || '';
    }
    if (!opfPath || !zip.files[opfPath]) throw new Error('Struktur EPUB (.opf) tidak ditemukan.');

    const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
    const opfDoc = parser.parseFromString(await zip.files[opfPath].async('string'), 'application/xml');

    const manifest = new Map();
    opfDoc.querySelectorAll('manifest > item').forEach((it) => {
      manifest.set(it.getAttribute('id'), opfDir + it.getAttribute('href'));
    });

    const spinePaths = [];
    opfDoc.querySelectorAll('spine > itemref').forEach((ref) => {
      const p = manifest.get(ref.getAttribute('idref'));
      if (p && Object.prototype.hasOwnProperty.call(zip.files, p)) spinePaths.push(p);
    });

    let combinedHtml = '';
    for (let i = 0; i < spinePaths.length; i++) {
      api.setProgress(25 + Math.round(((i + 1) / spinePaths.length) * 35), `Memuat bab ${i + 1}/${spinePaths.length}...`);
      const xhtml = await zip.files[spinePaths[i]].async('string');
      combinedHtml += `<section style="margin-bottom:24px;page-break-after:always;">${sanitizeSafeHtml(xhtml)}</section>`;
    }

    const pdfBytes = await renderHtmlToPdfBytes(combinedHtml || '<p>(EPUB kosong)</p>', {
      onProgress: (msg) => api.setProgress(75, msg),
    });
    finishPdfResult(api, pdfBytes, `${stripExt(file.name)}.pdf`, `(${spinePaths.length} bab)`);
  }

  handlers['epub-ke-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Konversi EPUB ke PDF',
      onRun: async ([file], api) => runEpubToPdf(file, api),
    });
  };
  handlers['epub-ke-pdf:direct'] = (file, api) => runEpubToPdf(file, api);

  // 19. CSV ke PDF
  async function runCsvToPdf(file, api, orientation = 'landscape') {
    await ensureLibs(['xlsx']);
    api.setProgress(25, 'Membaca data CSV...');
    const text = await readFileAsText(file);
    const wb = window.XLSX.read(text, { type: 'string' });
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const tableHtml = window.XLSX.utils.sheet_to_html(firstSheet, { editable: false });
    const pdfBytes = await renderHtmlToPdfBytes(`<h2>${escapeHtml(file.name)}</h2>${tableHtml}`, {
      orientation,
      onProgress: (msg) => api.setProgress(65, msg),
    });
    finishPdfResult(api, pdfBytes, `${stripExt(file.name)}.pdf`);
  }

  handlers['csv-ke-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Konversi CSV ke PDF',
      optionsHtml: `
        <label class="field-label">Orientasi Halaman</label>
        <select id="csv-orient" class="input">
          <option value="landscape" selected>Lanskap</option>
          <option value="portrait">Potret</option>
        </select>
      `,
      onRun: async ([file], api) => runCsvToPdf(file, api, api.query('#csv-orient').value),
    });
  };
  handlers['csv-ke-pdf:direct'] = (file, api) => runCsvToPdf(file, api, 'landscape');

  // 20. Halaman ke PDF (Apple Pages .pages)
  handlers['halaman-ke-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Konversi Pages ke PDF',
      optionsHtml: `
        <p class="help-text">Mendukung file <b>.pages</b> (Apple iWork). Jika file menyertakan pratinjau QuickLook internal, hasil PDF beresolusi penuh akan diekstrak langsung; jika tidak, konten teks/gambar akan diekstrak menjadi PDF.</p>
      `,
      onRun: async ([file], api) => {
        await ensureLibs(['jsZip', 'pdfLib']);
        api.setProgress(25, 'Membuka paket Apple Pages (.pages)...');
        const zip = await window.JSZip.loadAsync(await readFileAsArrayBuffer(file));

        // 1. Check QuickLook/Preview.pdf (present in most iWork '09 and many modern Pages packages)
        const previewPdfKey = Object.keys(zip.files).find((k) => /quicklook\/preview\.pdf$/i.test(k));
        if (previewPdfKey) {
          api.setProgress(85, 'Mengekstrak QuickLook PDF...');
          const pdfBytes = await zip.files[previewPdfKey].async('uint8array');
          finishPdfResult(api, pdfBytes, `${stripExt(file.name)}.pdf`, '(Diekstrak dari QuickLook Preview)');
          return;
        }

        // 2. Check index.xml (iWork '09 XML)
        if (zip.files['index.xml']) {
          const xmlStr = await zip.files['index.xml'].async('string');
          const doc = new DOMParser().parseFromString(xmlStr, 'application/xml');
          const texts = Array.from(doc.getElementsByTagName('sf:p')).map((p) => `<p>${escapeHtml(p.textContent)}</p>`);
          const pdfBytes = await renderHtmlToPdfBytes(texts.join('\n') || '<p>(Konten kosong)</p>', {
            onProgress: (m) => api.setProgress(65, m),
          });
          finishPdfResult(api, pdfBytes, `${stripExt(file.name)}.pdf`);
          return;
        }

        // 3. Check QuickLook/Thumbnail.jpg
        const thumbKey = Object.keys(zip.files).find((k) => /quicklook\/thumbnail\.(jpe?g|png)$/i.test(k));
        if (thumbKey) {
          const imgBytes = await zip.files[thumbKey].async('uint8array');
          const { PDFDocument } = window.PDFLib;
          const outDoc = await PDFDocument.create();
          const img = thumbKey.endsWith('.png') ? await outDoc.embedPng(imgBytes) : await outDoc.embedJpg(imgBytes);
          const page = outDoc.addPage([img.width, img.height]);
          page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
          const pdfBytes = await outDoc.save();
          finishPdfResult(api, pdfBytes, `${stripExt(file.name)}.pdf`, '(Dari Thumbnail Pages)');
          return;
        }

        throw new Error('Arsip .pages ini tidak menyertakan Preview.pdf maupun index.xml. Ekspor ke PDF/DOCX dari Apple Pages terlebih dahulu jika terenkripsi atau format IWA-only.');
      },
    });
  };
}
