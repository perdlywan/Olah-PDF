import {
  formatBytes,
  loadPdfJsDoc,
  renderPdfPageToCanvas,
  showToast,
  escapeHtml,
} from './libs.js';

/**
 * Creates a clean standard tool workspace with dropzone, options slot, action button, progress, and result area.
 */
export function createToolWorkspace(container, tool, config = {}) {
  const {
    optionsHtml = '',
    actionLabel = 'Proses Sekarang',
    extraInputHtml = '',
    allowEmptyFile = false,
    onFilesChange = null,
    onRun = null,
  } = config;

  let files = [];

  container.innerHTML = `
    <div class="tool-workspace">
      <div class="ws-main">
        <div class="dropzone" id="dz" tabindex="0" role="button" aria-label="Unggah file">
          <input type="file" id="file-input" ${tool.multiple ? 'multiple' : ''} accept="${tool.accept || '*'}" hidden />
          <div class="dz-icon" style="background:${tool.color}; color:${tool.textColor || '#fff'}">
            <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
              <polyline points="17 8 12 3 7 8"/>
              <line x1="12" y1="3" x2="12" y2="15"/>
            </svg>
          </div>
          <div class="dz-title">Seret & lepas file ke sini, atau <span class="dz-browse">pilih dari perangkat</span></div>
          <div class="dz-sub">Format didukung: <code>${escapeHtml(tool.accept || 'Semua')}</code> ${tool.multiple ? '• Bisa banyak file' : ''} • Diproses 100% di browser</div>
        </div>

        <div id="extra-input-area">${extraInputHtml}</div>

        <div id="file-list-wrap" class="file-list-wrap hidden">
          <div class="file-list-header">
            <span id="file-count-label">0 file dipilih</span>
            <button type="button" class="btn-text" id="clear-files-btn">Hapus semua</button>
          </div>
          <ul id="file-list" class="file-list"></ul>
        </div>

        <div id="preview-area" class="preview-area hidden"></div>

        <div id="progress-wrap" class="progress-wrap hidden">
          <div class="progress-bar-track"><div class="progress-bar-fill" id="progress-fill"></div></div>
          <div class="progress-text" id="progress-text">Memproses...</div>
        </div>

        <div id="result-wrap" class="result-wrap hidden"></div>
      </div>

      <aside class="ws-sidebar">
        <div class="sidebar-card">
          <h3>Pengaturan</h3>
          <div id="options-panel" class="options-panel">${optionsHtml || '<p class="muted">Tidak ada pengaturan tambahan. Unggah file lalu klik tombol di bawah.</p>'}</div>
          <button type="button" id="run-btn" class="btn-primary btn-block" style="background:${tool.color}; color:${tool.textColor || '#fff'}" ${allowEmptyFile ? '' : 'disabled'}>
            ${escapeHtml(actionLabel)}
          </button>
        </div>
      </aside>
    </div>
  `;

  const dz = container.querySelector('#dz');
  const fileInput = container.querySelector('#file-input');
  const fileListWrap = container.querySelector('#file-list-wrap');
  const fileListEl = container.querySelector('#file-list');
  const fileCountLabel = container.querySelector('#file-count-label');
  const clearBtn = container.querySelector('#clear-files-btn');
  const runBtn = container.querySelector('#run-btn');
  const progressWrap = container.querySelector('#progress-wrap');
  const progressFill = container.querySelector('#progress-fill');
  const progressText = container.querySelector('#progress-text');
  const resultWrap = container.querySelector('#result-wrap');
  const previewArea = container.querySelector('#preview-area');

  function renderFileList() {
    if (!files.length) {
      fileListWrap.classList.add('hidden');
      if (!allowEmptyFile) runBtn.disabled = true;
      return;
    }
    fileListWrap.classList.remove('hidden');
    runBtn.disabled = false;
    fileCountLabel.textContent = `${files.length} file dipilih`;
    fileListEl.innerHTML = files
      .map(
        (f, idx) => `
      <li class="file-item" data-idx="${idx}">
        <div class="file-meta">
          <span class="file-name">${escapeHtml(f.name)}</span>
          <span class="file-size">${formatBytes(f.size)}</span>
        </div>
        <div class="file-actions">
          ${tool.multiple && idx > 0 ? `<button type="button" class="icon-btn move-up" title="Naik">↑</button>` : ''}
          ${tool.multiple && idx < files.length - 1 ? `<button type="button" class="icon-btn move-down" title="Turun">↓</button>` : ''}
          <button type="button" class="icon-btn remove-file" title="Hapus">✕</button>
        </div>
      </li>`
      )
      .join('');

    fileListEl.querySelectorAll('.remove-file').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const idx = Number(e.target.closest('.file-item').dataset.idx);
        files.splice(idx, 1);
        renderFileList();
        if (onFilesChange) onFilesChange(files, api);
      });
    });
    fileListEl.querySelectorAll('.move-up').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const idx = Number(e.target.closest('.file-item').dataset.idx);
        [files[idx - 1], files[idx]] = [files[idx], files[idx - 1]];
        renderFileList();
        if (onFilesChange) onFilesChange(files, api);
      });
    });
    fileListEl.querySelectorAll('.move-down').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const idx = Number(e.target.closest('.file-item').dataset.idx);
        [files[idx], files[idx + 1]] = [files[idx + 1], files[idx]];
        renderFileList();
        if (onFilesChange) onFilesChange(files, api);
      });
    });
  }

  function addFiles(newFiles) {
    const arr = Array.from(newFiles || []);
    if (!arr.length) return;
    if (tool.multiple) {
      files = files.concat(arr);
    } else {
      files = [arr[0]];
    }
    resultWrap.classList.add('hidden');
    renderFileList();
    if (onFilesChange) onFilesChange(files, api);
  }

  dz.addEventListener('click', () => fileInput.click());
  dz.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });
  fileInput.addEventListener('change', (e) => {
    addFiles(e.target.files);
    fileInput.value = '';
  });
  dz.addEventListener('dragover', (e) => {
    e.preventDefault();
    dz.classList.add('dragover');
  });
  dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz.addEventListener('drop', (e) => {
    e.preventDefault();
    dz.classList.remove('dragover');
    addFiles(e.dataTransfer.files);
  });

  clearBtn.addEventListener('click', () => {
    files = [];
    previewArea.innerHTML = '';
    previewArea.classList.add('hidden');
    resultWrap.classList.add('hidden');
    renderFileList();
    if (onFilesChange) onFilesChange(files, api);
  });

  const api = {
    getFiles: () => files,
    setRunEnabled: (v) => {
      runBtn.disabled = !v;
    },
    setProgress: (pct, msg) => {
      progressWrap.classList.remove('hidden');
      progressFill.style.width = `${Math.max(0, Math.min(100, pct))}%`;
      if (msg) progressText.textContent = msg;
    },
    hideProgress: () => {
      progressWrap.classList.add('hidden');
    },
    showPreview: (htmlOrEl) => {
      previewArea.classList.remove('hidden');
      if (typeof htmlOrEl === 'string') {
        previewArea.innerHTML = htmlOrEl;
      } else {
        previewArea.innerHTML = '';
        previewArea.appendChild(htmlOrEl);
      }
    },
    showResult: (htmlOrEl) => {
      resultWrap.classList.remove('hidden');
      if (typeof htmlOrEl === 'string') {
        resultWrap.innerHTML = htmlOrEl;
      } else {
        resultWrap.innerHTML = '';
        resultWrap.appendChild(htmlOrEl);
      }
    },
    query: (sel) => container.querySelector(sel),
  };

  runBtn.addEventListener('click', async () => {
    if (!onRun) return;
    runBtn.disabled = true;
    resultWrap.classList.add('hidden');
    try {
      await onRun(files, api);
    } catch (err) {
      console.error(err);
      showToast(err?.message || 'Terjadi kesalahan saat memproses file.', 'error');
      api.showResult(`<div class="result-error"><strong>Gagal memproses:</strong> ${escapeHtml(err?.message || String(err))}</div>`);
    } finally {
      api.hideProgress();
      runBtn.disabled = !allowEmptyFile && files.length === 0;
    }
  });

  return api;
}

/**
 * Helper to load and render thumbnail grid of PDF pages into a target element.
 */
export async function renderPdfThumbnails(arrayBuffer, targetEl, options = {}) {
  const { maxPages = 80, scale = 0.45, onPageClick = null, badgeFn = null } = options;
  const pdfDoc = await loadPdfJsDoc(arrayBuffer);
  const total = pdfDoc.numPages;
  const limit = Math.min(total, maxPages);
  targetEl.innerHTML = '';

  const grid = document.createElement('div');
  grid.className = 'thumb-grid';
  targetEl.appendChild(grid);

  for (let i = 1; i <= limit; i++) {
    const card = document.createElement('div');
    card.className = 'thumb-card';
    card.dataset.page = String(i);
    card.innerHTML = `
      <div class="thumb-canvas-wrap"></div>
      <div class="thumb-footer">
        <span>Hal ${i}</span>
        <span class="thumb-badge">${badgeFn ? badgeFn(i) : ''}</span>
      </div>
    `;
    grid.appendChild(card);

    const { canvas } = await renderPdfPageToCanvas(pdfDoc, i, scale);
    card.querySelector('.thumb-canvas-wrap').appendChild(canvas);

    if (onPageClick) {
      card.addEventListener('click', () => onPageClick(i, card));
    }
  }
  return { total, grid };
}
