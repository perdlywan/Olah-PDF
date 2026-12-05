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
  escapeHtml,
  showToast,
} from '../libs.js';
import { createToolWorkspace } from '../ui-helpers.js';

export function registerSignProtectTools(handlers) {
  // 36. Tanda Tangani PDF
  handlers['tanda-tangani-pdf'] = (container, tool) => {
    let sigDataUrl = null;
    let sigImgEl = null;
    const placements = new Map(); // pageNum -> [{ x, y, w, h, cw, ch, dataUrl, imgEl }]
    let pdfJsDoc = null;
    let currentPage = 1;

    createToolWorkspace(container, tool, {
      actionLabel: 'Simpan PDF Bertanda Tangan',
      optionsHtml: `
        <div class="sig-tabs">
          <button type="button" class="sig-tab active" data-tab="draw">Gambar</button>
          <button type="button" class="sig-tab" data-tab="type">Ketik</button>
          <button type="button" class="sig-tab" data-tab="upload">Unggah</button>
        </div>

        <div id="sig-panel-draw" class="mt-2">
          <canvas id="sig-pad" width="260" height="110" class="sig-pad"></canvas>
          <div class="btn-row mt-1">
            <input type="color" id="sig-ink" class="input-color" value="#0f172a" />
            <button type="button" class="btn-text btn-sm" id="sig-pad-clear">Bersihkan</button>
            <button type="button" class="btn-secondary btn-sm" id="sig-pad-use">Pakai TTD</button>
          </div>
        </div>

        <div id="sig-panel-type" class="mt-2 hidden">
          <input id="sig-type-text" class="input" placeholder="Ketik nama Anda..." value="Perdly Setiawan" />
          <select id="sig-type-font" class="input mt-2">
            <option value="cursive" selected>Kursif Elegan</option>
            <option value="Georgia, serif">Serif Klasik</option>
          </select>
          <button type="button" class="btn-secondary btn-sm mt-2" id="sig-type-use">Buat TTD dari Teks</button>
        </div>

        <div id="sig-panel-upload" class="mt-2 hidden">
          <input type="file" id="sig-upload-file" accept="image/png,image/jpeg" class="input" />
        </div>

        <div id="sig-active-preview" class="sig-active-preview hidden mt-2">
          <span class="help-text">TTD Aktif (klik halaman PDF untuk menempel):</span>
          <img id="sig-active-img" alt="Pratinjau tanda tangan" />
        </div>

        <label class="field-label mt-2">Lebar Tanda Tangan (<span id="sig-w-v">150</span> px)</label>
        <input type="range" id="sig-w" min="60" max="320" value="150" class="range-input" />
        <button type="button" class="btn-text btn-sm mt-2" id="sig-clear-page">Hapus TTD di Halaman Ini</button>
      `,
      onFilesChange: async (files, api) => {
        placements.clear();
        if (!files.length) return;
        pdfJsDoc = await loadPdfJsDoc(await readFileAsArrayBuffer(files[0]));
        currentPage = 1;
        renderSignStage(api);
      },
      onRun: async ([file], api) => {
        let totalPlaced = 0;
        for (const list of placements.values()) totalPlaced += list.length;
        if (!totalPlaced) throw new Error('Klik pada halaman PDF untuk menempatkan tanda tangan terlebih dahulu.');

        await ensureLibs(['pdfLib']);
        const { PDFDocument } = window.PDFLib;
        const doc = await PDFDocument.load(await readFileAsArrayBuffer(file), { ignoreEncryption: true });
        const pages = doc.getPages();

        for (const [pNum, list] of placements.entries()) {
          const page = pages[pNum - 1];
          if (!page) continue;
          const { width: pw, height: ph } = page.getSize();
          for (const item of list) {
            if (!item.dataUrl || !item.dataUrl.startsWith('data:image/')) continue;
            const res = await fetch(item.dataUrl);
            const bytes = await res.arrayBuffer();
            const isPng = item.dataUrl.startsWith('data:image/png');
            const img = isPng ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
            const sx = pw / item.cw;
            const sy = ph / item.ch;
            page.drawImage(img, {
              x: item.x * sx,
              y: ph - (item.y + item.h) * sy,
              width: item.w * sx,
              height: item.h * sy,
            });
          }
        }

        const outBytes = await doc.save();
        api.showResult(`
          <div class="result-success">
            <div><strong>PDF berhasil ditandatangani!</strong> (${formatBytes(outBytes.byteLength)})</div>
            <button type="button" class="btn-primary" id="dl-signed">Unduh PDF</button>
          </div>
        `);
        api.query('#dl-signed').addEventListener('click', () => downloadBytes(outBytes, `${stripExt(file.name)}-ttd.pdf`));
        showToast('Tanda tangan berhasil ditempel!', 'success');
      },
    });

    // Tab switching
    container.querySelectorAll('.sig-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        container.querySelectorAll('.sig-tab').forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        const name = tab.dataset.tab;
        ['draw', 'type', 'upload'].forEach((k) => {
          container.querySelector(`#sig-panel-${k}`).classList.toggle('hidden', k !== name);
        });
      });
    });

    // Draw Pad
    const pad = container.querySelector('#sig-pad');
    const pctx = pad.getContext('2d');
    let drawing = false;
    const padPos = (e) => {
      const r = pad.getBoundingClientRect();
      const cx = e.touches ? e.touches[0].clientX : e.clientX;
      const cy = e.touches ? e.touches[0].clientY : e.clientY;
      return { x: ((cx - r.left) / r.width) * pad.width, y: ((cy - r.top) / r.height) * pad.height };
    };
    const pStart = (e) => {
      drawing = true;
      const pt = padPos(e);
      pctx.strokeStyle = container.querySelector('#sig-ink').value;
      pctx.lineWidth = 2.6;
      pctx.lineCap = 'round';
      pctx.lineJoin = 'round';
      pctx.beginPath();
      pctx.moveTo(pt.x, pt.y);
    };
    const pMove = (e) => {
      if (!drawing) return;
      if (e.cancelable) e.preventDefault();
      const pt = padPos(e);
      pctx.lineTo(pt.x, pt.y);
      pctx.stroke();
    };
    const pEnd = () => (drawing = false);
    pad.addEventListener('mousedown', pStart);
    pad.addEventListener('mousemove', pMove);
    window.addEventListener('mouseup', pEnd);
    pad.addEventListener('touchstart', pStart, { passive: true });
    pad.addEventListener('touchmove', pMove, { passive: false });
    pad.addEventListener('touchend', pEnd);

    const setActiveSignature = (url) => {
      sigDataUrl = url;
      const im = new Image();
      im.onload = () => {
        sigImgEl = im;
        container.querySelector('#sig-active-preview').classList.remove('hidden');
        container.querySelector('#sig-active-img').src = url;
        showToast('Tanda tangan siap! Klik di halaman PDF untuk menempel.', 'info');
      };
      im.src = url;
    };

    container.querySelector('#sig-pad-clear').onclick = () => pctx.clearRect(0, 0, pad.width, pad.height);
    container.querySelector('#sig-pad-use').onclick = () => setActiveSignature(pad.toDataURL('image/png'));

    container.querySelector('#sig-type-use').onclick = () => {
      const text = container.querySelector('#sig-type-text').value.trim() || 'Tanda Tangan';
      const font = container.querySelector('#sig-type-font').value;
      const c = document.createElement('canvas');
      c.width = 420;
      c.height = 130;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#0f172a';
      ctx.font = `italic 52px ${font}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 20, 68);
      setActiveSignature(c.toDataURL('image/png'));
    };

    container.querySelector('#sig-upload-file').addEventListener('change', async (e) => {
      if (e.target.files[0]) setActiveSignature(await readFileAsDataUrl(e.target.files[0]));
    });

    const wRange = container.querySelector('#sig-w');
    const wVal = container.querySelector('#sig-w-v');
    wRange.addEventListener('input', () => (wVal.textContent = wRange.value));

    async function renderSignStage(api) {
      const wrap = document.createElement('div');
      wrap.innerHTML = `
        <div class="stage-bar">
          <div class="stage-nav">
            <button type="button" class="btn-secondary btn-sm" id="sg-prev">◀</button>
            <span id="sg-page">Halaman 1 / ${pdfJsDoc.numPages}</span>
            <button type="button" class="btn-secondary btn-sm" id="sg-next">▶</button>
          </div>
          <span class="stage-hint">Klik halaman untuk menempatkan TTD</span>
        </div>
        <div class="stage-canvas-shell">
          <div class="stage-layers">
            <canvas id="sg-base"></canvas>
            <canvas id="sg-over"></canvas>
          </div>
        </div>
      `;
      api.showPreview(wrap);

      const base = wrap.querySelector('#sg-base');
      const over = wrap.querySelector('#sg-over');

      const drawOver = () => {
        const ctx = over.getContext('2d');
        ctx.clearRect(0, 0, over.width, over.height);
        for (const item of placements.get(currentPage) || []) {
          if (item.imgEl) ctx.drawImage(item.imgEl, item.x, item.y, item.w, item.h);
        }
      };

      const renderPg = async () => {
        wrap.querySelector('#sg-page').textContent = `Halaman ${currentPage} / ${pdfJsDoc.numPages}`;
        const { canvas } = await renderPdfPageToCanvas(pdfJsDoc, currentPage, 1.35);
        base.width = over.width = canvas.width;
        base.height = over.height = canvas.height;
        base.getContext('2d').drawImage(canvas, 0, 0);
        drawOver();
      };

      wrap.querySelector('#sg-prev').onclick = () => {
        if (currentPage > 1) {
          currentPage--;
          renderPg();
        }
      };
      wrap.querySelector('#sg-next').onclick = () => {
        if (currentPage < pdfJsDoc.numPages) {
          currentPage++;
          renderPg();
        }
      };
      container.querySelector('#sig-clear-page').onclick = () => {
        placements.set(currentPage, []);
        drawOver();
      };

      over.addEventListener('click', (e) => {
        if (!sigDataUrl || !sigImgEl) {
          showToast('Buat atau pilih tanda tangan dulu di panel Pengaturan.', 'error');
          return;
        }
        const rect = over.getBoundingClientRect();
        const cx = ((e.clientX - rect.left) / rect.width) * over.width;
        const cy = ((e.clientY - rect.top) / rect.height) * over.height;
        const targetW = parseInt(wRange.value, 10);
        const targetH = (sigImgEl.naturalHeight / sigImgEl.naturalWidth) * targetW;
        if (!placements.has(currentPage)) placements.set(currentPage, []);
        placements.get(currentPage).push({
          x: cx - targetW / 2,
          y: cy - targetH / 2,
          w: targetW,
          h: targetH,
          cw: over.width,
          ch: over.height,
          dataUrl: sigDataUrl,
          imgEl: sigImgEl,
        });
        drawOver();
      });

      await renderPg();
    }
  };

  // 37. Minta Tanda Tangan
  handlers['minta-tanda-tangan'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Buat Permintaan Tanda Tangan',
      optionsHtml: `
        <label class="field-label">Nama Penanda Tangan</label>
        <input id="req-name" class="input" placeholder="cth: Budi Santoso" />
        <label class="field-label mt-2">Email Penerima (opsional)</label>
        <input id="req-email" type="email" class="input" placeholder="budi@contoh.com" />
        <label class="field-label mt-2">Pesan Permintaan</label>
        <textarea id="req-msg" class="textarea" rows="3" placeholder="Mohon menandatangani dokumen terlampir."></textarea>
        <label class="field-label mt-2">Halaman Tempat Kotak TTD</label>
        <input type="number" id="req-page" class="input" value="1" min="1" />
        <p class="help-text mt-2">Alat ini menghasilkan <b>PDF dengan kotak penanda TTD</b> + <b>Paket Penandatanganan HTML Mandiri</b> agar penerima bisa langsung menandatangani di browser tanpa akun berbayar.</p>
      `,
      onRun: async ([file], api) => {
        await ensureLibs(['pdfLib']);
        const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
        const doc = await PDFDocument.load(await readFileAsArrayBuffer(file), { ignoreEncryption: true });
        const font = await doc.embedFont(StandardFonts.HelveticaBold);
        const pages = doc.getPages();
        const targetIdx = Math.min(pages.length - 1, Math.max(0, parseInt(api.query('#req-page').value || '1', 10) - 1));
        const page = pages[targetIdx];

        const signerName = api.query('#req-name').value.trim() || 'Penanda Tangan';
        const signerEmail = api.query('#req-email').value.trim();
        const msg = api.query('#req-msg').value.trim() || 'Mohon menandatangani dokumen ini.';

        const boxW = 190;
        const boxH = 68;
        const bx = page.getSize().width - boxW - 44;
        const by = 48;

        page.drawRectangle({
          x: bx,
          y: by,
          width: boxW,
          height: boxH,
          borderColor: rgb(0.85, 0.45, 0.05),
          borderWidth: 1.5,
          color: rgb(1, 0.98, 0.9),
        });
        page.drawText(`TTD: ${signerName}`, { x: bx + 10, y: by + boxH - 18, size: 10, font, color: rgb(0.45, 0.25, 0) });
        page.drawText('Silakan tanda tangan di sini', { x: bx + 10, y: by + 14, size: 9, font, color: rgb(0.6, 0.45, 0.2) });

        const outBytes = await doc.save();
        const b64 = await readFileAsDataUrl(new Blob([outBytes], { type: 'application/pdf' }));

        const signingPacketHtml = `<!DOCTYPE html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Permintaan Tanda Tangan - ${escapeHtml(file.name)}</title>
<style>body{font-family:system-ui,sans-serif;margin:0;background:#f8fafc;color:#0f172a}header{background:#111827;color:#fff;padding:14px 20px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px}main{max-width:960px;margin:20px auto;padding:0 16px}.card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin-bottom:16px}iframe{width:100%;height:540px;border:1px solid #cbd5e1;border-radius:8px}canvas{border:1px dashed #64748b;border-radius:8px;background:#fff;touch-action:none}button,a.btn{background:#d946ef;color:#fff;border:0;padding:10px 16px;border-radius:8px;font-weight:600;cursor:pointer;text-decoration:none;display:inline-block}</style>
</head><body>
<header><div><strong>Permintaan Tanda Tangan untuk ${escapeHtml(signerName)}</strong><div style="font-size:13px;opacity:.85">${escapeHtml(msg)}</div></div>
<a class="btn" href="${b64}" download="${escapeHtml(stripExt(file.name))}-draft.pdf">Unduh Draft PDF</a></header>
<main>
<div class="card"><h3>Pratinjau Dokumen</h3><iframe src="${b64}"></iframe></div>
<div class="card"><h3>Panel Tanda Tangan</h3>
<p>Gambar tanda tangan Anda di bawah ini, lalu simpan sebagai bukti PNG atau tempel melalui OlahPDF:</p>
<canvas id="p" width="380" height="140"></canvas><br/><br/>
<button onclick="ctx.clearRect(0,0,380,140)" style="background:#64748b">Bersihkan</button>
<button onclick="dlSig()">Unduh Gambar TTD (.png)</button>
</div></main>
<script>const c=document.getElementById('p'),ctx=c.getContext('2d');let d=false;ctx.lineWidth=2.5;ctx.lineCap='round';const pos=e=>{const r=c.getBoundingClientRect();const t=e.touches?e.touches[0]:e;return{x:(t.clientX-r.left)*(c.width/r.width),y:(t.clientY-r.top)*(c.height/r.height)}};c.onpointerdown=e=>{d=true;const p=pos(e);ctx.beginPath();ctx.moveTo(p.x,p.y)};c.onpointermove=e=>{if(!d)return;const p=pos(e);ctx.lineTo(p.x,p.y);ctx.stroke()};window.onpointerup=()=>d=false;function dlSig(){const a=document.createElement('a');a.href=c.toDataURL('image/png');a.download='tanda-tangan.png';a.click()}</script>
</body></html>`;

        const mailto = signerEmail
          ? `mailto:${encodeURIComponent(signerEmail)}?subject=${encodeURIComponent(`Permintaan Tanda Tangan: ${file.name}`)}&body=${encodeURIComponent(`Halo ${signerName},\n\n${msg}\n\n(Silakan lampirkan file paket penandatanganan HTML atau PDF yang baru saja Anda unduh.)`)}`
          : null;

        api.showResult(`
          <div class="result-success">
            <div><strong>Paket permintaan tanda tangan siap!</strong></div>
            <div class="btn-row">
              <button type="button" class="btn-primary" id="dl-req-html">Unduh Paket Penandatanganan (.html)</button>
              <button type="button" class="btn-secondary" id="dl-req-pdf">Unduh PDF dengan Kotak TTD</button>
              ${mailto ? `<a class="btn-secondary" href="${mailto}">Buka Draft Email</a>` : ''}
            </div>
          </div>
        `);
        api.query('#dl-req-html').addEventListener('click', () =>
          downloadBlob(new Blob([signingPacketHtml], { type: 'text/html;charset=utf-8' }), `${stripExt(file.name)}-minta-ttd.html`)
        );
        api.query('#dl-req-pdf').addEventListener('click', () =>
          downloadBytes(outBytes, `${stripExt(file.name)}-kotak-ttd.pdf`)
        );
        showToast('Permintaan tanda tangan dibuat!', 'success');
      },
    });
  };

  // 38. Buka kunci PDF
  handlers['buka-kunci-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Buka Kunci PDF',
      optionsHtml: `
        <label class="field-label">Kata Sandi PDF (jika diminta)</label>
        <input type="password" id="ulk-pass" class="input" placeholder="Masukkan kata sandi pembuka..." />
        <p class="help-text mt-2">Jika PDF hanya memiliki batasan izin cetak/salin (owner password) tanpa sandi buka, kosongkan kolom kata sandi.</p>
      `,
      onRun: async ([file], api) => {
        const pass = api.query('#ulk-pass').value;
        const buf = await readFileAsArrayBuffer(file);
        await ensureLibs(['pdfJs', 'pdfLib']);

        let pdfJsDoc;
        try {
          pdfJsDoc = await loadPdfJsDoc(buf, pass || undefined);
        } catch (err) {
          if (err?.name === 'PasswordException') {
            throw new Error('Kata sandi salah atau wajib diisi untuk membuka PDF terenkripsi ini.');
          }
          throw err;
        }

        const { PDFDocument } = window.PDFLib;
        const outDoc = await PDFDocument.create();
        for (let i = 1; i <= pdfJsDoc.numPages; i++) {
          api.setProgress(Math.round((i / pdfJsDoc.numPages) * 92), `Mendekripsi halaman ${i}/${pdfJsDoc.numPages}...`);
          const page = await pdfJsDoc.getPage(i);
          const baseVp = page.getViewport({ scale: 1 });
          const { canvas } = await renderPdfPageToCanvas(pdfJsDoc, i, 2.0);
          const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.94);
          const img = await outDoc.embedJpg(await jpgBlob.arrayBuffer());
          const newPage = outDoc.addPage([baseVp.width, baseVp.height]);
          newPage.drawImage(img, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
        }

        const outBytes = await outDoc.save();
        api.showResult(`
          <div class="result-success">
            <div><strong>PDF berhasil dibuka kuncinya!</strong> (${pdfJsDoc.numPages} halaman • ${formatBytes(outBytes.byteLength)})</div>
            <button type="button" class="btn-primary" id="dl-unlock">Unduh PDF Terbuka</button>
          </div>
        `);
        api.query('#dl-unlock').addEventListener('click', () => downloadBytes(outBytes, `${stripExt(file.name)}-terbuka.pdf`));
        showToast('Kunci PDF berhasil dihapus!', 'success');
      },
    });
  };

  // 39. Lindungi PDF
  handlers['lindungi-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Kunci & Enkripsi PDF',
      optionsHtml: `
        <label class="field-label">Kata Sandi Pembuka (User Password)</label>
        <input type="password" id="prt-user" class="input" placeholder="Wajib diisi..." />
        <label class="field-label mt-2">Kata Sandi Pemilik (Owner Password, opsional)</label>
        <input type="password" id="prt-owner" class="input" placeholder="Default: acak otomatis" />
        <label class="field-label mt-2">Izin Pengguna</label>
        <label class="checkbox-row"><input type="checkbox" id="perm-print" checked /><span>Izinkan mencetak</span></label>
        <label class="checkbox-row"><input type="checkbox" id="perm-copy" /><span>Izinkan menyalin teks</span></label>
        <label class="checkbox-row"><input type="checkbox" id="perm-mod" /><span>Izinkan mengubah dokumen</span></label>
        <p class="help-text mt-2">Enkripsi dilakukan di browser menggunakan standar PDF RC4 40-bit. Untuk dokumen rahasia tingkat tinggi, disarankan enkripsi AES-256 tambahan.</p>
      `,
      onRun: async ([file], api) => {
        const userPassword = api.query('#prt-user').value;
        if (!userPassword) throw new Error('Masukkan Kata Sandi Pembuka terlebih dahulu.');
        const ownerPassword = api.query('#prt-owner').value || `${userPassword}-${Date.now()}`;

        const userPermissions = [];
        if (api.query('#perm-print').checked) userPermissions.push('print');
        if (api.query('#perm-copy').checked) userPermissions.push('copy');
        if (api.query('#perm-mod').checked) userPermissions.push('modify');

        await ensureLibs(['pdfJs', 'jsPdf']);
        const buf = await readFileAsArrayBuffer(file);
        const pdfJsDoc = await loadPdfJsDoc(buf);
        const { jsPDF } = window.jspdf;

        let doc = null;
        for (let i = 1; i <= pdfJsDoc.numPages; i++) {
          api.setProgress(Math.round((i / pdfJsDoc.numPages) * 92), `Mengenkripsi halaman ${i}/${pdfJsDoc.numPages}...`);
          const page = await pdfJsDoc.getPage(i);
          const baseVp = page.getViewport({ scale: 1 });
          const orient = baseVp.width > baseVp.height ? 'l' : 'p';

          if (!doc) {
            doc = new jsPDF({
              orientation: orient,
              unit: 'pt',
              format: [baseVp.width, baseVp.height],
              encryption: {
                userPassword,
                ownerPassword,
                userPermissions,
              },
            });
          } else {
            doc.addPage([baseVp.width, baseVp.height], orient);
          }

          const { canvas } = await renderPdfPageToCanvas(pdfJsDoc, i, 2.0);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.92);
          doc.addImage(dataUrl, 'JPEG', 0, 0, baseVp.width, baseVp.height);
        }

        const outArrayBuf = doc.output('arraybuffer');
        api.showResult(`
          <div class="result-success">
            <div><strong>PDF berhasil dilindungi kata sandi!</strong> (${formatBytes(outArrayBuf.byteLength)})</div>
            <button type="button" class="btn-primary" id="dl-protect">Unduh PDF Terkunci</button>
          </div>
        `);
        api.query('#dl-protect').addEventListener('click', () =>
          downloadBytes(outArrayBuf, `${stripExt(file.name)}-terkunci.pdf`)
        );
        showToast('PDF berhasil dienkripsi!', 'success');
      },
    });
  };

  // 40. Ratakan PDF (Flatten)
  handlers['ratakan-pdf'] = (container, tool) => {
    createToolWorkspace(container, tool, {
      actionLabel: 'Ratakan PDF',
      optionsHtml: `
        <label class="field-label">Mode Perataan</label>
        <select id="flt-mode" class="input">
          <option value="acroform" selected>Ratakan Formulir & Anotasi (pertahankan teks vektor)</option>
          <option value="full">Ratakan Penuh (ubah semua layer menjadi gambar statis)</option>
        </select>
        <p class="help-text mt-2">Meratakan PDF membuat kolom formulir, stempel, atau tanda tangan menyatu permanen sehingga tidak bisa diedit lagi.</p>
      `,
      onRun: async ([file], api) => {
        const mode = api.query('#flt-mode').value;
        const buf = await readFileAsArrayBuffer(file);
        await ensureLibs(['pdfLib', 'pdfJs']);
        const { PDFDocument } = window.PDFLib;

        let outBytes;
        if (mode === 'acroform') {
          api.setProgress(50, 'Meratakan kolom formulir AcroForm...');
          const doc = await PDFDocument.load(buf, { ignoreEncryption: true });
          try {
            doc.getForm().flatten();
          } catch {
            // No form fields
          }
          outBytes = await doc.save();
        } else {
          const pdfJsDoc = await loadPdfJsDoc(buf);
          const outDoc = await PDFDocument.create();
          for (let i = 1; i <= pdfJsDoc.numPages; i++) {
            api.setProgress(Math.round((i / pdfJsDoc.numPages) * 92), `Meratakan halaman ${i}/${pdfJsDoc.numPages}...`);
            const page = await pdfJsDoc.getPage(i);
            const baseVp = page.getViewport({ scale: 1 });
            const { canvas } = await renderPdfPageToCanvas(pdfJsDoc, i, 2.0);
            const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', 0.93);
            const img = await outDoc.embedJpg(await jpgBlob.arrayBuffer());
            const p = outDoc.addPage([baseVp.width, baseVp.height]);
            p.drawImage(img, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
          }
          outBytes = await outDoc.save();
        }

        api.showResult(`
          <div class="result-success">
            <div><strong>PDF berhasil diratakan!</strong> (${formatBytes(outBytes.byteLength)})</div>
            <button type="button" class="btn-primary" id="dl-flat">Unduh PDF</button>
          </div>
        `);
        api.query('#dl-flat').addEventListener('click', () => downloadBytes(outBytes, `${stripExt(file.name)}-rata.pdf`));
        showToast('PDF berhasil diratakan!', 'success');
      },
    });
  };
}
