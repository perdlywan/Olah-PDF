import { TOOL_COLUMNS, ALL_TOOLS, getToolById, renderToolIconSvg } from './catalog.js';
import { escapeHtml } from './libs.js';
import { registerCompressConvertTools } from './tools/compress-convert.js';
import { registerOfficeDocTools } from './tools/office-docs.js';
import { registerOrganizeTools } from './tools/organize.js';
import { registerEditAnnotateTools } from './tools/edit-annotate.js';
import { registerSignProtectTools } from './tools/sign-protect.js';

const handlers = Object.create(null);
registerOfficeDocTools(handlers);
registerCompressConvertTools(handlers, (key) => handlers[key]);
registerOrganizeTools(handlers);
registerEditAnnotateTools(handlers);
registerSignProtectTools(handlers);

const RECENT_KEY = 'olahpdf_recent_v1';
const THEME_KEY = 'olahpdf_theme_v1';

function getRecentIds() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
  } catch {
    return [];
  }
}

function pushRecentId(id) {
  try {
    const next = [id, ...getRecentIds().filter((x) => x !== id)].slice(0, 6);
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

function buildColumnsHtml(filterQuery = '') {
  const q = filterQuery.trim().toLowerCase();

  return TOOL_COLUMNS.map((col) => {
    const groupsHtml = col.groups
      .map((grp) => {
        const matched = grp.tools.filter(
          (t) => !q || t.name.toLowerCase().includes(q) || grp.title.toLowerCase().includes(q)
        );
        if (!matched.length) return '';
        return `
          <div class="tool-group">
            <div class="tool-group-title">${escapeHtml(grp.title)}</div>
            <ul class="tool-list">
              ${matched
                .map(
                  (t) => `
                <li>
                  <a href="#/${t.id}" class="tool-link" data-tool="${t.id}">
                    <span class="tool-badge" style="background:${t.color}; color:${t.textColor || '#fff'}">
                      ${renderToolIconSvg(t)}
                    </span>
                    <span class="tool-name">${escapeHtml(t.name)}</span>
                  </a>
                </li>`
                )
                .join('')}
            </ul>
          </div>`;
      })
      .filter(Boolean)
      .join('');

    return groupsHtml ? `<div class="tool-col">${groupsHtml}</div>` : '';
  })
    .filter(Boolean)
    .join('');
}

function initApp() {
  const megaMenuEl = document.getElementById('mega-menu-grid');
  const megaMenuPanel = document.getElementById('mega-menu-panel');
  const megaToggleBtn = document.getElementById('mega-toggle-btn');
  const homeView = document.getElementById('home-view');
  const toolView = document.getElementById('tool-view');
  const homeGrid = document.getElementById('home-tools-grid');
  const searchInput = document.getElementById('tool-search');
  const recentStrip = document.getElementById('recent-strip');
  const themeBtn = document.getElementById('theme-toggle');

  // Theme
  const savedTheme = localStorage.getItem(THEME_KEY);
  if (savedTheme === 'dark') document.documentElement.dataset.theme = 'dark';
  themeBtn.addEventListener('click', () => {
    const isDark = document.documentElement.dataset.theme === 'dark';
    document.documentElement.dataset.theme = isDark ? 'light' : 'dark';
    localStorage.setItem(THEME_KEY, document.documentElement.dataset.theme);
  });

  // Render Mega Menu
  megaMenuEl.innerHTML = buildColumnsHtml('');

  // Toggle Mega Menu
  const closeMega = () => {
    megaMenuPanel.classList.add('hidden');
    megaToggleBtn.setAttribute('aria-expanded', 'false');
  };
  megaToggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isHidden = megaMenuPanel.classList.contains('hidden');
    megaMenuPanel.classList.toggle('hidden', !isHidden);
    megaToggleBtn.setAttribute('aria-expanded', String(isHidden));
  });
  document.addEventListener('click', (e) => {
    if (!megaMenuPanel.contains(e.target) && e.target !== megaToggleBtn) {
      closeMega();
    }
  });

  // Home Grid + Search
  function renderHomeGrid() {
    const q = searchInput.value;
    const html = buildColumnsHtml(q);
    homeGrid.innerHTML = html || `<div class="empty-search">Tidak ada alat yang cocok dengan "<b>${escapeHtml(q)}</b>".</div>`;
  }

  function renderRecent() {
    const ids = getRecentIds();
    const items = ids.map(getToolById).filter(Boolean);
    if (!items.length) {
      recentStrip.classList.add('hidden');
      return;
    }
    recentStrip.classList.remove('hidden');
    recentStrip.innerHTML = `
      <span class="recent-label">Terakhir digunakan:</span>
      ${items
        .map(
          (t) => `
        <a href="#/${t.id}" class="recent-chip">
          <span class="chip-dot" style="background:${t.color}"></span>
          ${escapeHtml(t.name)}
        </a>`
        )
        .join('')}
    `;
  }

  searchInput.addEventListener('input', renderHomeGrid);
  renderHomeGrid();

  // Router
  function route() {
    closeMega();
    const hash = window.location.hash || '#/';
    const id = hash.replace(/^#\/?/, '').trim();

    if (!id) {
      homeView.classList.remove('hidden');
      toolView.classList.add('hidden');
      toolView.innerHTML = '';
      renderRecent();
      document.title = 'OlahPDF — 40 Alat PDF & Konverter Dokumen Online';
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }

    const tool = getToolById(id);
    if (!tool || !Object.prototype.hasOwnProperty.call(handlers, id)) {
      window.location.hash = '#/';
      return;
    }

    pushRecentId(tool.id);
    homeView.classList.add('hidden');
    toolView.classList.remove('hidden');
    document.title = `${tool.name} — OlahPDF`;

    toolView.innerHTML = `
      <div class="tool-header">
        <div class="breadcrumb">
          <a href="#/" class="bc-home">← Semua Alat (${ALL_TOOLS.length})</a>
          <span>/</span>
          <span>${escapeHtml(tool.category)}</span>
          <span>/</span>
          <strong>${escapeHtml(tool.name)}</strong>
        </div>
        <div class="tool-title-row">
          <span class="tool-badge tool-badge-lg" style="background:${tool.color}; color:${tool.textColor || '#fff'}">
            ${renderToolIconSvg(tool)}
          </span>
          <div>
            <h1>${escapeHtml(tool.name)}</h1>
            <p class="tool-subtitle">${escapeHtml(tool.desc)}</p>
          </div>
        </div>
      </div>
      <div id="tool-mount"></div>
    `;

    const mount = toolView.querySelector('#tool-mount');
    handlers[id](mount, tool);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  window.addEventListener('hashchange', route);
  route();
}

document.addEventListener('DOMContentLoaded', initApp);
