const BITMIDI_BASE = 'https://bitmidi.com';
let catalog = [];
let filtered = [];
let loadCallback = null;

const listEl = document.getElementById('library-list');
const statusEl = document.getElementById('library-status');
const searchEl = document.getElementById('library-search');
const toggleBtn = document.getElementById('library-toggle');
const libraryEl = document.getElementById('library');

function formatPlays(n) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(0) + 'k';
  return String(n);
}

function renderList(items) {
  listEl.innerHTML = '';
  const slice = items.slice(0, 200);
  for (const item of slice) {
    const div = document.createElement('div');
    div.className = 'lib-item';
    div.innerHTML = `<div class="lib-item-name">${escapeHtml(item.name)}</div>
      <div class="lib-item-plays">${formatPlays(item.plays)} plays</div>`;
    div.addEventListener('click', () => loadFromBitmidi(item, div));
    listEl.appendChild(div);
  }
  statusEl.textContent = items.length > 200
    ? `${slice.length} / ${items.length} affichés`
    : `${items.length} morceaux`;
}

function escapeHtml(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

async function loadFromBitmidi(item, el) {
  el.classList.add('loading');
  statusEl.textContent = `Chargement...`;
  try {
    const url = `${BITMIDI_BASE}${item.url}`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const buf = await resp.arrayBuffer();
    if (loadCallback) loadCallback(buf, item.name);
    statusEl.textContent = `${catalog.length} morceaux`;
  } catch (e) {
    statusEl.textContent = `Erreur: ${e.message}`;
  } finally {
    el.classList.remove('loading');
  }
}

let debounceTimer = null;
searchEl.addEventListener('input', () => {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    const q = searchEl.value.trim().toLowerCase();
    if (!q) {
      filtered = catalog;
    } else {
      const terms = q.split(/\s+/);
      filtered = catalog.filter(item => {
        const name = item.name.toLowerCase();
        return terms.every(t => name.includes(t));
      });
    }
    renderList(filtered);
  }, 150);
});

toggleBtn.addEventListener('click', () => {
  libraryEl.classList.toggle('hidden');
  window.dispatchEvent(new Event('resize'));
});

export async function initLibrary(onLoad) {
  loadCallback = onLoad;
  statusEl.textContent = 'Chargement du catalogue...';
  try {
    const resp = await fetch('./catalog.json');
    catalog = await resp.json();
    filtered = catalog;
    renderList(catalog);
  } catch {
    statusEl.textContent = 'Catalogue indisponible';
  }
}
