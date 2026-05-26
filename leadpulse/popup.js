// LeadPulse — popup.js

let allLeads = [];
let filterPhone = 'any';   // 'any' | 'has' | 'none'
let filterWebsite = 'any'; // 'any' | 'has' | 'none'

const $ = id => document.getElementById(id);

const SUPABASE_URL = 'https://lgnviquytptqizxhcsxt.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxnbnZpcXV5dHB0cWl6eGhjc3h0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk3NjgzODEsImV4cCI6MjA5NTM0NDM4MX0.3MBeQDm-LqwnXttxZRJLwrikdVpkmVZzHwHV2vzU8jU';

async function validateKey(key) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/licenses?key=eq.${encodeURIComponent(key)}&select=key,activated,revoked`, {
    headers: {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
    }
  });
  if (!res.ok) throw new Error('Network error');
  const rows = await res.json();
  if (!rows.length) return { valid: false, reason: 'Key not found' };
  if (rows[0].revoked) return { valid: false, reason: 'This key has been revoked' };
  if (rows[0].activated) return { valid: false, reason: 'Key already activated on another device' };
  return { valid: true };
}

async function checkStoredKey(key) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/licenses?key=eq.${encodeURIComponent(key)}&select=key,revoked`, {
    headers: {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`
    }
  });
  if (!res.ok) throw new Error('Network error');
  const rows = await res.json();
  if (!rows.length) return false;
  if (rows[0].revoked) return false;
  return true;
}

async function activateKey(key) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/licenses?key=eq.${encodeURIComponent(key)}`, {
    method: 'PATCH',
    headers: {
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
      'Prefer': 'return=minimal'
    },
    body: JSON.stringify({ activated: true, activated_at: new Date().toISOString() })
  });
  return res.ok;
}

async function boot() {
  const stored = await chrome.storage.local.get('license_key');

  if (stored.license_key) {
    setStatus('waiting', 'verifying…');
    try {
      const still_valid = await checkStoredKey(stored.license_key);
      if (still_valid) {
        bootMain();
        return;
      } else {
        // Key revoked or deleted — clear local storage and show gate
        await chrome.storage.local.remove('license_key');
      }
    } catch (err) {
      // Network error — let them in anyway so offline users aren't locked out
      bootMain();
      return;
    }
  }

  // Show license gate
  $('license-gate').classList.remove('hidden');
  setStatus('waiting', 'license required');

  $('btn-activate').addEventListener('click', async () => {
    const key = $('license-input').value.trim().toUpperCase();
    const errorEl = $('license-error');
    const input = $('license-input');
    const btn = $('btn-activate');

    if (!key) {
      errorEl.textContent = 'Please enter your license key.';
      input.classList.add('error');
      return;
    }

    input.classList.remove('error');
    errorEl.textContent = '';
    btn.disabled = true;
    btn.textContent = 'Checking…';

    try {
      const result = await validateKey(key);
      if (!result.valid) {
        errorEl.textContent = result.reason;
        input.classList.add('error');
        btn.disabled = false;
        btn.textContent = 'Activate';
        return;
      }

      const ok = await activateKey(key);
      if (!ok) throw new Error('Activation failed');

      await chrome.storage.local.set({ license_key: key });
      $('license-gate').classList.add('hidden');
      bootMain();
    } catch (err) {
      errorEl.textContent = 'Could not connect. Check your internet and try again.';
      input.classList.add('error');
      btn.disabled = false;
      btn.textContent = 'Activate';
    }
  });

  $('license-input').addEventListener('keydown', e => {
    if (e.key === 'Enter') $('btn-activate').click();
  });
}

async function bootMain() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const onMaps = tab && tab.url && tab.url.includes('google.com/maps');

  if (!onMaps) {
    $('not-maps').classList.remove('hidden');
    setStatus('waiting', 'not on maps');
    return;
  }

  $('main-ui').classList.remove('hidden');
  setStatus('ready', 'ready');

  $('scroll-depth').addEventListener('input', e => {
    $('scroll-val').textContent = e.target.value;
  });

  $('scroll-toggle').addEventListener('change', e => {
    $('scroll-row').style.opacity = e.target.checked ? '1' : '0.38';
    $('scroll-row').style.pointerEvents = e.target.checked ? 'auto' : 'none';
  });

  $('btn-scrape').addEventListener('click', () => startScrape(tab));
  $('filter-input').addEventListener('input', renderFiltered);

  // Filter panel toggle
  $('filter-btn').addEventListener('click', e => {
    e.stopPropagation();
    $('filter-panel').classList.toggle('open');
  });
  document.addEventListener('click', e => {
    if (!$('filter-panel').contains(e.target) && e.target !== $('filter-btn')) {
      $('filter-panel').classList.remove('open');
    }
  });

  // Filter chips (radio-group per group)
  document.querySelectorAll('.filter-chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const group = chip.dataset.group;
      const val = chip.dataset.val;

      // Deactivate siblings
      document.querySelectorAll(`.filter-chip[data-group="${group}"]`).forEach(c => {
        c.classList.remove('active', 'active-red');
      });

      // Activate this chip
      if (val === 'none') {
        chip.classList.add('active-red');
      } else {
        chip.classList.add('active');
      }

      if (group === 'phone') filterPhone = val;
      else filterWebsite = val;

      updateFilterBtn();
      renderFiltered();
    });
  });

  $('btn-csv').addEventListener('click', exportCSV);
  $('btn-copy-all').addEventListener('click', copyAll);
}

async function startScrape(tab) {
  const btn = $('btn-scrape');
  const doScroll = $('scroll-toggle').checked;
  const maxScrolls = parseInt($('scroll-depth').value, 10);

  btn.disabled = true;
  btn.innerHTML = '<div class="spinner"></div>' + (doScroll ? ' Scrolling & scraping…' : ' Scraping…');
  setStatus('scanning', 'scanning');
  $('error-bar').classList.add('hidden');

  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    await delay(150);

    const response = await sendMessage(tab.id, { action: 'SCRAPE', scroll: doScroll, maxScrolls });
    if (!response || !response.ok) throw new Error('No response from page');

    allLeads = (response.data || []).filter(l => l.name);
    renderResults(allLeads);
    setStatus('done', `${allLeads.length} leads`);
  } catch (err) {
    showError('Could not scrape: ' + (err.message || 'Unknown error') + '. Make sure you\'re on a Google Maps search results page.');
    setStatus('error', 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg> Scrape again`;
  }
}

function sendMessage(tabId, msg) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Timeout — page took too long')), 35000);
    chrome.tabs.sendMessage(tabId, msg, res => {
      clearTimeout(timeout);
      if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
      else resolve(res);
    });
  });
}

function delay(ms) { return new Promise(r => setTimeout(r, ms)); }

function renderResults(leads) {
  const wrap = $('results-wrap');
  if (!leads || leads.length === 0) {
    wrap.innerHTML = `<div class="results-inner"><div class="empty-state">
      <div class="empty-icon"><svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke="#aeaeb2" stroke-width="1.5"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg></div>
      <h3>No results found</h3>
      <p>Try scrolling Maps manually or<br>broadening your search.</p>
    </div></div>`;
    $('stats-bar').classList.add('hidden');
    $('filter-bar').classList.add('hidden');
    return;
  }

  $('count-num').textContent = leads.length;
  $('stats-bar').classList.remove('hidden');
  $('filter-bar').classList.remove('hidden');
  renderFiltered();
}

function renderFiltered() {
  const query = $('filter-input').value.toLowerCase().trim();
  let filtered = allLeads;

  if (query) {
    filtered = filtered.filter(l =>
      l.name.toLowerCase().includes(query) ||
      (l.address || '').toLowerCase().includes(query) ||
      (l.category || '').toLowerCase().includes(query)
    );
  }

  if (filterPhone === 'has') filtered = filtered.filter(l => l.phone);
  else if (filterPhone === 'none') filtered = filtered.filter(l => !l.phone);

  if (filterWebsite === 'has') filtered = filtered.filter(l => l.website);
  else if (filterWebsite === 'none') filtered = filtered.filter(l => !l.website);

  $('count-num').textContent = filtered.length;

  if (filtered.length === 0) {
    $('results-wrap').innerHTML = `<div class="results-inner"><div class="empty-state">
      <div class="empty-icon"><svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke="#aeaeb2" stroke-width="1.5"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg></div>
      <h3>No matches</h3><p>Try adjusting your filter.</p>
    </div></div>`;
    return;
  }

  $('results-wrap').innerHTML = '<div class="results-inner">' + filtered.map(buildCard).join('') + '</div>';

  $('results-wrap').querySelectorAll('.copy-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      navigator.clipboard.writeText(btn.dataset.copy).then(() => {
        const orig = btn.dataset.label;
        btn.textContent = '✓ Copied';
        btn.classList.add('copied');
        setTimeout(() => { btn.textContent = orig; btn.classList.remove('copied'); }, 1500);
      });
    });
  });
}

function buildCard(l) {
  const catBadge = l.category ? `<span class="cat-badge">${esc(l.category)}</span>` : '';
  const ratingBadge = l.rating
    ? `<div class="lead-rating">★ ${esc(l.rating)}${l.reviews ? ` <span class="reviews">(${esc(l.reviews)})</span>` : ''}</div>`
    : '';

  const phoneMeta = l.phone ? `
    <div class="meta-row phone">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07A19.5 19.5 0 013.07 9.8a19.79 19.79 0 01-3.07-8.63A2 2 0 012 0h3a2 2 0 012 1.72c.127.96.361 1.903.7 2.81a2 2 0 01-.45 2.11L6.91 7.91a16 16 0 006.92 6.92l1.27-1.27a2 2 0 012.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0122 16.92z"/></svg>
      ${esc(l.phone)}
    </div>` : '';

  const siteDisplay = l.website ? l.website.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '').slice(0, 38) : '';
  const websiteMeta = l.website ? `
    <div class="meta-row website">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10A15.3 15.3 0 0112 2z"/></svg>
      <a href="${esc(l.website)}" target="_blank" rel="noopener">${esc(siteDisplay)}</a>
    </div>` : '';

  const addressMeta = l.address ? `
    <div class="meta-row">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0118 0z"/><circle cx="12" cy="10" r="3"/></svg>
      ${esc(l.address)}
    </div>` : '';

  const rowData = [l.name, l.phone, l.website, l.rating, l.address, l.category]
    .map(v => `"${(v || '').replace(/"/g, '""')}"`)
    .join(',');

  const copyPhoneBtn = l.phone
    ? `<button class="copy-chip" data-copy="${esc(l.phone)}" data-label="Copy phone">Copy phone</button>`
    : '';

  return `
    <div class="lead-card">
      <div class="lead-top">
        <div>
          <div class="lead-name">${esc(l.name)}</div>
          ${catBadge}
        </div>
        ${ratingBadge}
      </div>
      <div class="lead-meta">${phoneMeta}${websiteMeta}${addressMeta}</div>
      <div class="lead-actions">
        ${copyPhoneBtn}
        <button class="copy-chip" data-copy="${esc(rowData)}" data-label="Copy row">Copy row</button>
      </div>
    </div>`;
}

function exportCSV() {
  if (!allLeads.length) return;
  const header = '"Name","Phone","Website","Rating","Reviews","Address","Category","Maps URL"';
  const rows = allLeads.map(l =>
    [l.name, l.phone, l.website, l.rating, l.reviews, l.address, l.category, l.mapsUrl]
      .map(v => `"${(v || '').replace(/"/g, '""')}"`)
      .join(',')
  );
  const csv = [header, ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `leadpulse_${Date.now()}.csv`; a.click();
  URL.revokeObjectURL(url);
}

function copyAll() {
  if (!allLeads.length) return;
  const lines = allLeads.map(l =>
    [l.name, l.phone, l.website, l.address].filter(Boolean).join(' | ')
  ).join('\n');
  navigator.clipboard.writeText(lines).then(() => {
    const btn = $('btn-copy-all');
    const orig = btn.innerHTML;
    btn.textContent = '✓ Copied!';
    setTimeout(() => { btn.innerHTML = orig; }, 1800);
  });
}

function updateFilterBtn() {
  const activeCount = (filterPhone !== 'any' ? 1 : 0) + (filterWebsite !== 'any' ? 1 : 0);
  const btn = $('filter-btn');
  const countEl = $('filter-active-count');
  if (activeCount > 0) {
    btn.classList.add('has-active');
    countEl.style.display = 'inline';
    countEl.textContent = activeCount;
  } else {
    btn.classList.remove('has-active');
    countEl.style.display = 'none';
  }
}


function setStatus(type, text) {
  const pill = $('status-pill');
  pill.className = 'status-pill ' + type;
  pill.textContent = text;
}

function showError(msg) {
  const bar = $('error-bar');
  bar.textContent = msg;
  bar.classList.remove('hidden');
}

function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

boot();
