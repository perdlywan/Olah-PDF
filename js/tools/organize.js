import {
  ensureLibs,
  formatBytes,
  stripExt,
  readFileAsArrayBuffer,
  downloadBlob,
  downloadBytes,
  loadPdfJsDoc,
  renderPdfPageToCanvas,
  createZipBlob,
  parsePageRanges,
  showToast,
} from '../libs.js';
import { createToolWorkspace, renderPdfThumbnails } from '../ui-helpers.js';

export function registerOrganizeTools(handlers) {
  // 21. Menggabungkan PDF
  handlers['menggabungkan-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Gabungkan PDF',
      optionsHtml: `
        <p class="help-text">Unggah 2 atau lebih file PDF, lalu gunakan tombol ↑ / ↓ pada daftar file untuk mengatur urutan penggabungan.</p>
      `,
      onRun: async (files, api) => {
        if (files.length < 2) throw new Error('Pilih minimal 2 file PDF untuk digabungkan.');
        await ensureLibs(['pdfLib']);
        const { PDFDocument } = window.PDFLib;
        const merged = await PDFDocument.create();

        for (let i = 0; i < files.length; i++) {
          api.setProgress(Math.round(((i + 1) / files.length) * 90), `Menggabungkan file ${i + 1}/${files.length}...`);
          const src = await PDFDocument.load(await readFileAsArrayBuffer(files[i]), { ignoreEncryption: true });
          const pages = await merged.copyPages(src, src.getPageIndices());
          pages.forEach((p) => merged.addPage(p));
        }

        api.setProgress(96, 'Menyimpan PDF gabungan...');
        const outBytes = await merged.save();
        api.showResult(`
          <div class="result-success">
            <div><strong>${files.length} PDF berhasil digabungkan!</strong> (${merged.getPageCount()} halaman • ${formatBytes(outBytes.byteLength)})</div>
            <button type="button" class="btn-primary" id="dl-merge">Unduh PDF Gabungan</button>
          </div>
        `);
        api.query('#dl-merge').addEventListener('click', () => downloadBytes(outBytes, 'gabungan.pdf'));
        showToast('PDF berhasil digabungkan!', 'success');
      },
    });
  };

  // 22. Pisahkan PDF
  handlers['pisahkan-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Pisahkan PDF',
      optionsHtml: `
        <label class="field-label">Mode Pemisahan</label>
        <select id="split-mode" class="input">
          <option value="every1">Setiap 1 halaman (ekspor ZIP)</option>
          <option value="everyN">Setiap N halaman</option>
          <option value="ranges">Rentang kustom (pisahkan dengan ;)</option>
        </select>
        <div id="split-n-wrap" class="mt-2 hidden">
          <label class="field-label">Jumlah halaman per file</label>
          <input type="number" id="split-n" class="input" value="2" min="1" />
        </div>
        <div id="split-range-wrap" class="mt-2 hidden">
          <label class="field-label">Rentang (cth: 1-3; 4-6; 7)</label>
          <input id="split-ranges" class="input" placeholder="1-2; 3-5" />
        </div>
      `,
      onFilesChange: async (files, api) => {
        if (!files.length) return;
        const doc = await loadPdfJsDoc(await readFileAsArrayBuffer(files[0]));
        api.showPreview(`<div class="info-pill">Dokumen memiliki <b>${doc.numPages}</b> halaman.</div>`);
      },
      onRun: async ([file], api) => {
        await ensureLibs(['pdfLib']);
        const { PDFDocument } = window.PDFLib;
        const src = await PDFDocument.load(await readFileAsArrayBuffer(file), { ignoreEncryption: true });
        const total = src.getPageCount();
        const mode = api.query('#split-mode').value;

        let groups = [];
        if (mode === 'every1') {
          groups = Array.from({ length: total }, (_, i) => [i + 1]);
        } else if (mode === 'everyN') {
          const n = Math.max(1, parseInt(api.query('#split-n').value || '2', 10));
          for (let i = 1; i <= total; i += n) {
            const g = [];
            for (let j = i; j < i + n && j <= total; j++) g.push(j);
            groups.push(g);
          }
        } else {
          const raw = api.query('#split-ranges').value;
          const parts = raw.split(';').map((s) => s.trim()).filter(Boolean);
          if (!parts.length) throw new Error('Masukkan rentang halaman, misal: 1-3; 4-6');
          groups = parts.map((p) => parsePageRanges(p, total)).filter((g) => g.length);
        }

        const base = stripExt(file.name);
        const outputs = [];
        for (let i = 0; i < groups.length; i++) {
          api.setProgress(Math.round(((i + 1) / groups.length) * 90), `Membuat pecahan ${i + 1}/${groups.length}...`);
          const out = await PDFDocument.create();
          const copied = await out.copyPages(src, groups[i].map((p) => p - 1));
          copied.forEach((p) => out.addPage(p));
          outputs.push({
            name: `${base}-bagian-${i + 1}.pdf`,
            data: await out.save(),
          });
        }

        if (outputs.length === 1) {
          api.showResult(`
            <div class="result-success">
              <div><strong>1 file PDF hasil pemisahan siap!</strong></div>
              <button type="button" class="btn-primary" id="dl-split-one">Unduh PDF</button>
            </div>
          `);
          api.query('#dl-split-one').addEventListener('click', () => downloadBytes(outputs[0].data, outputs[0].name));
        } else {
          api.setProgress(96, 'Mengemas ke ZIP...');
          const zipBlob = await createZipBlob(outputs);
          api.showResult(`
            <div class="result-success">
              <div><strong>PDF berhasil dipisah menjadi ${outputs.length} file!</strong></div>
              <button type="button" class="btn-primary" id="dl-split-zip">Unduh Semua (.zip)</button>
            </div>
          `);
          api.query('#dl-split-zip').addEventListener('click', () => downloadBlob(zipBlob, `${base}-terpisah.zip`));
        }
        showToast('Pemisahan PDF selesai!', 'success');
      },
    });

    const modeSel = container.querySelector('#split-mode');
    const nWrap = container.querySelector('#split-n-wrap');
    const rWrap = container.querySelector('#split-range-wrap');
    modeSel.addEventListener('change', () => {
      nWrap.classList.toggle('hidden', modeSel.value !== 'everyN');
      rWrap.classList.toggle('hidden', modeSel.value !== 'ranges');
    });
  };

  // 23. Putar PDF
  handlers['putar-pdf'] = (container, tool) => {
    const rotations = new Map();
    let totalPages = 0;

    createToolWorkspace(container, tool, {
      actionLabel: 'Simpan PDF Terputar',
      optionsHtml: `
        <label class="field-label">Putar Semua Halaman</label>
        <div class="btn-row">
          <button type="button" class="btn-secondary btn-sm" id="rot-all-90">↻ +90°</button>
          <button type="button" class="btn-secondary btn-sm" id="rot-all-180">↻ 180°</button>
          <button type="button" class="btn-secondary btn-sm" id="rot-all-270">↺ -90°</button>
          <button type="button" class="btn-text btn-sm" id="rot-reset">Reset</button>
        </div>
        <p class="help-text mt-2">Klik thumbnail halaman di sebelah kiri untuk memutar halaman tertentu sebesar +90°.</p>
      `,
      onFilesChange: async (files, api) => {
        rotations.clear();
        if (!files.length) return;
        const wrap = document.createElement('div');
        api.showPreview(wrap);
        const buf = await readFileAsArrayBuffer(files[0]);
        const { total, grid } = await renderPdfThumbnails(buf, wrap, {
          badgeFn: () => '0°',
          onPageClick: (pNum, card) => {
            const next = ((rotations.get(pNum) || 0) + 90) % 360;
            rotations.set(pNum, next);
            card.querySelector('.thumb-badge').textContent = `${next}°`;
            card.querySelector('canvas').style.transform = `rotate(${next}deg)`;
          },
        });
        totalPages = total;

        const updateAllBadges = () => {
          grid.querySelectorAll('.thumb-card').forEach((card) => {
            const p = Number(card.dataset.page);
            const deg = rotations.get(p) || 0;
            card.querySelector('.thumb-badge').textContent = `${deg}°`;
            card.querySelector('canvas').style.transform = `rotate(${deg}deg)`;
          });
        };

        api.query('#rot-all-90').onclick = () => {
          for (let i = 1; i <= totalPages; i++) rotations.set(i, ((rotations.get(i) || 0) + 90) % 360);
          updateAllBadges();
        };
        api.query('#rot-all-180').onclick = () => {
          for (let i = 1; i <= totalPages; i++) rotations.set(i, ((rotations.get(i) || 0) + 180) % 360);
          updateAllBadges();
        };
        api.query('#rot-all-270').onclick = () => {
          for (let i = 1; i <= totalPages; i++) rotations.set(i, ((rotations.get(i) || 0) + 270) % 360);
          updateAllBadges();
        };
        api.query('#rot-reset').onclick = () => {
          rotations.clear();
          updateAllBadges();
        };
      },
      onRun: async ([file], api) => {
        await ensureLibs(['pdfLib']);
        const { PDFDocument, degrees } = window.PDFLib;
        api.setProgress(40, 'Menerapkan rotasi halaman...');
        const doc = await PDFDocument.load(await readFileAsArrayBuffer(file), { ignoreEncryption: true });
        doc.getPages().forEach((page, idx) => {
          const delta = rotations.get(idx + 1) || 0;
          if (delta) {
            const cur = page.getRotation().angle;
            page.setRotation(degrees((cur + delta) % 360));
          }
        });
        const outBytes = await doc.save();
        api.showResult(`
          <div class="result-success">
            <div><strong>PDF berhasil diputar!</strong> (${formatBytes(outBytes.byteLength)})</div>
            <button type="button" class="btn-primary" id="dl-rot">Unduh PDF</button>
          </div>
        `);
        api.query('#dl-rot').addEventListener('click', () => downloadBytes(outBytes, `${stripExt(file.name)}-putar.pdf`));
        showToast('Rotasi PDF disimpan!', 'success');
      },
    });
  };

  // 24. Hapus Halaman PDF
  handlers['hapus-halaman-pdf'] = (container, tool) => {
    const toDelete = new Set();
    let totalPages = 0;

    createToolWorkspace(container, tool, {
      actionLabel: 'Hapus Halaman Terpilih',
      optionsHtml: `
        <label class="field-label">Atau ketik halaman yang dihapus</label>
        <input id="del-expr" class="input" placeholder="cth: 2, 4-6" />
        <p class="help-text mt-2">Klik kartu halaman di sebelah kiri untuk menandai halaman yang akan dihapus.</p>
      `,
      onFilesChange: async (files, api) => {
        toDelete.clear();
        if (!files.length) return;
        const wrap = document.createElement('div');
        api.showPreview(wrap);
        const { total } = await renderPdfThumbnails(await readFileAsArrayBuffer(files[0]), wrap, {
          badgeFn: () => 'Simpan',
          onPageClick: (pNum, card) => {
            if (toDelete.has(pNum)) {
              toDelete.delete(pNum);
              card.classList.remove('selected-danger');
              card.querySelector('.thumb-badge').textContent = 'Simpan';
            } else {
              toDelete.add(pNum);
              card.classList.add('selected-danger');
              card.querySelector('.thumb-badge').textContent = 'Hapus ✕';
            }
          },
        });
        totalPages = total;
      },
      onRun: async ([file], api) => {
        await ensureLibs(['pdfLib']);
        const expr = api.query('#del-expr').value.trim();
        const delSet = new Set(toDelete);
        if (expr) {
          parsePageRanges(expr, totalPages).forEach((p) => delSet.add(p));
        }
        if (!delSet.size) throw new Error('Pilih minimal 1 halaman untuk dihapus.');
        if (delSet.size >= totalPages) throw new Error('Tidak bisa menghapus seluruh halaman PDF.');

        const { PDFDocument } = window.PDFLib;
        const src = await PDFDocument.load(await readFileAsArrayBuffer(file), { ignoreEncryption: true });
        const keepIndices = [];
        for (let i = 0; i < src.getPageCount(); i++) {
          if (!delSet.has(i + 1)) keepIndices.push(i);
        }

        const out = await PDFDocument.create();
        const copied = await out.copyPages(src, keepIndices);
        copied.forEach((p) => out.addPage(p));
        const outBytes = await out.save();

        api.showResult(`
          <div class="result-success">
            <div><strong>${delSet.size} halaman dihapus!</strong> Sisa ${keepIndices.length} halaman (${formatBytes(outBytes.byteLength)}).</div>
            <button type="button" class="btn-primary" id="dl-del">Unduh PDF</button>
          </div>
        `);
        api.query('#dl-del').addEventListener('click', () => downloadBytes(outBytes, `${stripExt(file.name)}-dihapus.pdf`));
        showToast('Halaman berhasil dihapus!', 'success');
      },
    });
  };

  // 25. Ekstrak Halaman PDF
  handlers['ekstrak-halaman-pdf'] = (container, tool) => {
    const selected = new Set();
    let totalPages = 0;

    createToolWorkspace(container, tool, {
      actionLabel: 'Ekstrak Halaman Terpilih',
      optionsHtml: `
        <label class="field-label">Atau ketik halaman yang diekstrak</label>
        <input id="ext-expr" class="input" placeholder="cth: 1, 3-5" />
        <label class="checkbox-row mt-2">
          <input type="checkbox" id="ext-merge" checked />
          <span>Gabungkan hasil ekstrak ke 1 PDF</span>
        </label>
      `,
      onFilesChange: async (files, api) => {
        selected.clear();
        if (!files.length) return;
        const wrap = document.createElement('div');
        api.showPreview(wrap);
        const { total } = await renderPdfThumbnails(await readFileAsArrayBuffer(files[0]), wrap, {
          badgeFn: () => '',
          onPageClick: (pNum, card) => {
            if (selected.has(pNum)) {
              selected.delete(pNum);
              card.classList.remove('selected-ok');
              card.querySelector('.thumb-badge').textContent = '';
            } else {
              selected.add(pNum);
              card.classList.add('selected-ok');
              card.querySelector('.thumb-badge').textContent = 'Dipilih ✓';
            }
          },
        });
        totalPages = total;
      },
      onRun: async ([file], api) => {
        await ensureLibs(['pdfLib']);
        const expr = api.query('#ext-expr').value.trim();
        const pages = expr
          ? parsePageRanges(expr, totalPages)
          : Array.from(selected).sort((a, b) => a - b);
        if (!pages.length) throw new Error('Pilih minimal 1 halaman untuk diekstrak.');

        const mergeOne = api.query('#ext-merge').checked;
        const { PDFDocument } = window.PDFLib;
        const src = await PDFDocument.load(await readFileAsArrayBuffer(file), { ignoreEncryption: true });
        const base = stripExt(file.name);

        if (mergeOne || pages.length === 1) {
          const out = await PDFDocument.create();
          const copied = await out.copyPages(src, pages.map((p) => p - 1));
          copied.forEach((p) => out.addPage(p));
          const outBytes = await out.save();
          api.showResult(`
            <div class="result-success">
              <div><strong>${pages.length} halaman diekstrak!</strong> (${formatBytes(outBytes.byteLength)})</div>
              <button type="button" class="btn-primary" id="dl-ext">Unduh PDF</button>
            </div>
          `);
          api.query('#dl-ext').addEventListener('click', () => downloadBytes(outBytes, `${base}-ekstrak.pdf`));
        } else {
          const entries = [];
          for (const p of pages) {
            const out = await PDFDocument.create();
            const [cp] = await out.copyPages(src, [p - 1]);
            out.addPage(cp);
            entries.push({ name: `${base}-hal-${p}.pdf`, data: await out.save() });
          }
          const zipBlob = await createZipBlob(entries);
          api.showResult(`
            <div class="result-success">
              <div><strong>${pages.length} file PDF terpisah siap!</strong></div>
              <button type="button" class="btn-primary" id="dl-ext-zip">Unduh ZIP</button>
            </div>
          `);
          api.query('#dl-ext-zip').addEventListener('click', () => downloadBlob(zipBlob, `${base}-ekstrak.zip`));
        }
        showToast('Ekstraksi halaman selesai!', 'success');
      },
    });
  };

  // 26. Atur PDF (Visual Page Organizer: Reorder, Duplicate, Rotate, Delete)
  handlers['atur-pdf'] = (container, tool) => {
    let pageItems = []; // { origPage: 1..N, rot: 0|90|180|270, thumbCanvas }

    createToolWorkspace(container, tool, {
      actionLabel: 'Simpan Susunan PDF',
      optionsHtml: `
        <p class="help-text">Susun ulang halaman dengan tombol ◀ / ▶, putar ↻, duplikat ⧉, atau hapus ✕ langsung pada setiap kartu halaman.</p>
        <button type="button" class="btn-secondary btn-sm mt-2" id="org-reverse">Balik Urutan Halaman</button>
      `,
      onFilesChange: async (files, api) => {
        pageItems = [];
        if (!files.length) return;
        const buf = await readFileAsArrayBuffer(files[0]);
        const doc = await loadPdfJsDoc(buf);
        const wrap = document.createElement('div');
        api.showPreview(wrap);

        for (let i = 1; i <= Math.min(doc.numPages, 60); i++) {
          const { canvas } = await renderPdfPageToCanvas(doc, i, 0.42);
          pageItems.push({ origPage: i, rot: 0, canvas });
        }
        if (doc.numPages > 60) {
          for (let i = 61; i <= doc.numPages; i++) {
            pageItems.push({ origPage: i, rot: 0, canvas: null });
          }
        }
        renderOrganizerGrid(wrap);

        api.query('#org-reverse').onclick = () => {
          pageItems.reverse();
          renderOrganizerGrid(wrap);
        };
      },
      onRun: async ([file], api) => {
        if (!pageItems.length) throw new Error('Tidak ada halaman tersisa untuk disimpan.');
        await ensureLibs(['pdfLib']);
        const { PDFDocument, degrees } = window.PDFLib;
        const src = await PDFDocument.load(await readFileAsArrayBuffer(file), { ignoreEncryption: true });
        const out = await PDFDocument.create();

        for (let i = 0; i < pageItems.length; i++) {
          const item = pageItems[i];
          api.setProgress(Math.round(((i + 1) / pageItems.length) * 90), `Menyusun halaman ${i + 1}/${pageItems.length}...`);
          const [copied] = await out.copyPages(src, [item.origPage - 1]);
          if (item.rot) {
            copied.setRotation(degrees((copied.getRotation().angle + item.rot) % 360));
          }
          out.addPage(copied);
        }

        const outBytes = await out.save();
        api.showResult(`
          <div class="result-success">
            <div><strong>Susunan PDF baru disimpan!</strong> (${pageItems.length} halaman • ${formatBytes(outBytes.byteLength)})</div>
            <button type="button" class="btn-primary" id="dl-org">Unduh PDF</button>
          </div>
        `);
        api.query('#dl-org').addEventListener('click', () => downloadBytes(outBytes, `${stripExt(file.name)}-teratur.pdf`));
        showToast('PDF berhasil diatur!', 'success');
      },
    });

    function renderOrganizerGrid(wrap) {
      wrap.innerHTML = '';
      const grid = document.createElement('div');
      grid.className = 'thumb-grid';
      wrap.appendChild(grid);

      pageItems.forEach((item, idx) => {
        const card = document.createElement('div');
        card.className = 'thumb-card org-card';
        card.innerHTML = `
          <div class="thumb-canvas-wrap"></div>
          <div class="thumb-footer">
            <span>#${idx + 1} (asal ${item.origPage})</span>
          </div>
          <div class="org-actions">
            <button type="button" class="icon-btn" data-act="left" title="Geser Kiri" ${idx === 0 ? 'disabled' : ''}>◀</button>
            <button type="button" class="icon-btn" data-act="rot" title="Putar 90°">↻</button>
            <button type="button" class="icon-btn" data-act="dup" title="Duplikat">⧉</button>
            <button type="button" class="icon-btn" data-act="del" title="Hapus">✕</button>
            <button type="button" class="icon-btn" data-act="right" title="Geser Kanan" ${idx === pageItems.length - 1 ? 'disabled' : ''}>▶</button>
          </div>
        `;
        const cWrap = card.querySelector('.thumb-canvas-wrap');
        if (item.canvas) {
          const clone = document.createElement('canvas');
          clone.width = item.canvas.width;
          clone.height = item.canvas.height;
          clone.getContext('2d').drawImage(item.canvas, 0, 0);
          clone.style.transform = `rotate(${item.rot}deg)`;
          cWrap.appendChild(clone);
        } else {
          cWrap.innerHTML = `<div class="thumb-placeholder">Hal ${item.origPage}</div>`;
        }

        card.querySelectorAll('button').forEach((b) => {
          b.addEventListener('click', (e) => {
            e.stopPropagation();
            const act = b.dataset.act;
            if (act === 'left' && idx > 0) [pageItems[idx - 1], pageItems[idx]] = [pageItems[idx], pageItems[idx - 1]];
            else if (act === 'right' && idx < pageItems.length - 1) [pageItems[idx], pageItems[idx + 1]] = [pageItems[idx + 1], pageItems[idx]];
            else if (act === 'rot') item.rot = (item.rot + 90) % 360;
            else if (act === 'dup') pageItems.splice(idx + 1, 0, { ...item });
            else if (act === 'del') pageItems.splice(idx, 1);
            renderOrganizerGrid(wrap);
          });
        });
        grid.appendChild(card);
      });
    }
  };
}
