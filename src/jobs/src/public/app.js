/* ════════════════════════════════════════════
   app.js — Core UI logic (tabs, jobs listing, AI semantic search)
════════════════════════════════════════════ */

const PAGE_SIZE = 18;
const state = {
  jobs: { page: 0, total: 0 },
};

// ── Theme management ──────────────────────
function initTheme() {
  const savedTheme = localStorage.getItem('theme') || 'dark';
  document.documentElement.setAttribute('data-theme', savedTheme);
  updateThemeUI(savedTheme);
}

function toggleTheme() {
  const currentTheme = document.documentElement.getAttribute('data-theme');
  const newTheme = currentTheme === 'light' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', newTheme);
  localStorage.setItem('theme', newTheme);
  updateThemeUI(newTheme);
}

function updateThemeUI(theme) {
  const sun = document.getElementById('sun-icon');
  const moon = document.getElementById('moon-icon');
  if (sun && moon) {
    sun.style.display = theme === 'dark' ? 'block' : 'none';
    moon.style.display = theme === 'light' ? 'block' : 'none';
  }

  // Update map if it exists
  if (typeof updateMapTheme === 'function') {
    updateMapTheme();
  }
}

initTheme();

// ── Utility: debounce ──────────────────────
function debounce(fn, delay) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), delay); };
}

// ── Utility: HTML-escape ───────────────────
function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ── Utility: toggle and clear search inputs ──
window.toggleClearBtn = function (inputId, btnId) {
  const input = document.getElementById(inputId);
  const btn = document.getElementById(btnId);
  if (input && btn) {
    btn.style.display = input.value.trim() ? 'flex' : 'none';
  }
};

window.clearSearch = function (inputId, btnId, callback) {
  const input = document.getElementById(inputId);
  const btn = document.getElementById(btnId);
  if (input) {
    input.value = '';
    if (btn) btn.style.display = 'none';
    if (typeof callback === 'function') callback();
  }
};

// ── Utility: update the "last refreshed" label from a server ISO timestamp ──
function updateRefreshedLabel(isoTimestamp) {
  const el = document.getElementById('jobs-last-fetched');
  if (!el) return;
  if (!isoTimestamp) { el.textContent = ''; return; }
  const d = new Date(isoTimestamp);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const time = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const label = isToday
    ? `indexed ${time}`
    : `indexed ${d.toLocaleDateString([], { month: 'short', day: 'numeric' })} ${time}`;
  el.textContent = label;
}

// ── Tab switching ──────────────────────────
function switchTab(tab) {
  if (window.clearCandidateReasoning) window.clearCandidateReasoning();
  // Toggle tab buttons and panels
  ['home', 'jobs', 'map', 'cv', 'match', 'agent', 'checks', 'about', 'health', 'settings'].forEach(t => {
    const tabEl = document.getElementById(`tab-${t}`);
    const panelEl = document.getElementById(`panel-${t}`);
    if (tabEl) tabEl.classList.toggle('active', t === tab);
    if (panelEl) panelEl.classList.toggle('active', t === tab);
  });
  if (tab === 'jobs') {
    const input = document.getElementById('jobs-search');
    const clearBtn = document.getElementById('jobs-clear-btn');
    if (input) input.value = '';
    if (clearBtn) clearBtn.style.display = 'none';
    loadData();
  }

  // Lazy-initialise or refresh map when tab is opened
  if (tab === 'map') {
    if (typeof initMap === 'function') {
      initMap();
      if (typeof loadMapData === 'function') {
        loadMapData();
      }
      // Leaflet needs a resize kick after the container becomes visible
      setTimeout(() => {
        if (typeof map !== 'undefined' && map) {
          map.invalidateSize();
        }
      }, 150);
    }
  }

  if (tab === 'home') {
    loadHomeExamples();
  }

  if (tab === 'agent') {
    loadHomeExamples();
  }

  if (tab === 'match') {
    const input = document.getElementById('candidates-search');
    const clearBtn = document.getElementById('candidates-clear-btn');

    // If we're coming from a match context, clear it to return to general list
    if (input && input.value.startsWith('Matching candidates for')) {
      input.value = '';
      if (clearBtn) clearBtn.style.display = 'none';
      window.currentJobMatch = null;
    }

    if (typeof loadCandidates === 'function') {
      loadCandidates();
    }
  }
}

// ── Pagination ─────────────────────────────
function changePage(dir) {
  const maxPage = Math.ceil(state.jobs.total / PAGE_SIZE) - 1;
  state.jobs.page = Math.max(0, Math.min(state.jobs.page + dir, maxPage));
  loadData();
}

// ── Fetch & render jobs ─────────────────────
async function loadData() {
  if (window.clearCandidateReasoning) window.clearCandidateReasoning();
  const searchInput = document.getElementById('jobs-search');
  const search = searchInput.value.trim();
  const grid = document.getElementById('jobs-grid');
  const countLbl = document.getElementById('jobs-count-label');
  const tabCount = document.getElementById('jobs-tab-count');
  const prevBtn = document.getElementById('jobs-prev');
  const nextBtn = document.getElementById('jobs-next');
  const pageInfo = document.getElementById('jobs-page-info');
  const aiSummary = document.getElementById('jobs-ai-summary');
  const aiSummaryText = document.getElementById('jobs-ai-summary-text');

  if (aiSummary) aiSummary.classList.remove('visible');
  if (aiSummaryText) aiSummaryText.innerHTML = '';

  if (search) state.jobs.page = 0;
  const { page } = state.jobs;
  const from = page * PAGE_SIZE;

  // If it looks like a natural language query, and we are on page 0, use AI
  if (search && (search.length > 3 || search === '*') && page === 0) {
    grid.innerHTML = `<div class="ai-thinking visible" style="grid-column: 1/-1;">
          <div class="skeleton-line"></div><div class="skeleton-line"></div><div class="skeleton-line"></div>
      </div>`;

    try {
      let apiQuery = search;
      if (window.currentCandidateMatch && search.startsWith('Matching jobs for')) {
        apiQuery = 'CANDIDATE_MATCH:' + encodeURIComponent(JSON.stringify(window.currentCandidateMatch));
      }

      const res = await fetch('/api/search/semantic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: apiQuery, size: PAGE_SIZE })
      });
      const data = await res.json();

      state.jobs.total = data.total || 0;
      countLbl.textContent = `${data.total.toLocaleString()} results found by AI`;
      tabCount.textContent = data.total.toLocaleString();

      if (data.summary) {
        aiSummaryText.textContent = data.summary;
        aiSummary.classList.add('visible');
      } else {
        aiSummary.classList.remove('visible');
      }

      if (!data.hits || data.hits.length === 0) {
        grid.innerHTML = `<div class="empty">No results found.</div>`;
      } else {
        window.currentJobs = data.hits;
        grid.innerHTML = data.hits.map(renderJob).join('');
      }

      prevBtn.disabled = true;
      nextBtn.disabled = true;
      pageInfo.textContent = "AI Search Results";
      return;
    } catch (e) {
      console.error('AI search failed, falling back to basic:', e);
    }
  }

  // Fallback / Basic Search
  aiSummary.classList.remove('visible');
  const url = `/api/jobs?from=${from}&size=${PAGE_SIZE}&q=${encodeURIComponent(search)}`;
  const res = await fetch(url);
  const data = await res.json();

  state.jobs.total = data.total || 0;
  const totalPages = Math.ceil(state.jobs.total / PAGE_SIZE);
  countLbl.textContent = `${state.jobs.total.toLocaleString()} results`;
  tabCount.textContent = state.jobs.total.toLocaleString();
  pageInfo.textContent = totalPages ? `Page ${page + 1} of ${totalPages}` : '';
  prevBtn.disabled = page === 0;
  nextBtn.disabled = page >= totalPages - 1;

  if (!data.hits || data.hits.length === 0) {
    grid.innerHTML = `<div class="empty">No results found.</div>`;
    return;
  }

  window.currentJobs = data.hits;
  grid.innerHTML = data.hits.map(renderJob).join('');
}

// ── Job card renderer ──────────────────────
function renderJob(job) {
  const specialty = job.specialty || '';
  const contract = job.contractType || '';
  const jobId = job.jobId || job.url || job.title || '';
  return `
<div class="card" onclick="if(window.handleJobClick) window.handleJobClick('${esc(jobId)}')" style="cursor: pointer;">
  <div class="card-header">
    <div class="card-title">${esc(job.title)}</div>
    ${specialty ? `<span class="pill pill-blue" title="${esc(specialty)}">${esc(specialty)}</span>` : ''}
  </div>
  <div class="card-meta">
    <span class="meta-item">
      <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor"><path d="M8 16s6-5.686 6-10A6 6 0 0 0 2 6c0 4.314 6 10 6 10zm0-7a3 3 0 1 1 0-6 3 3 0 0 1 0 6z"/></svg>
      ${esc(job.location)}
    </span>
    <span class="meta-item">
      <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor"><path d="M6.5 1A1.5 1.5 0 0 0 5 2.5V3H1.5A1.5 1.5 0 0 0 0 4.5v8A1.5 1.5 0 0 0 1.5 14h13a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 14.5 3H11v-.5A1.5 1.5 0 0 0 9.5 1h-3zm0 1h3a.5.5 0 0 1 .5.5V3H6v-.5a.5.5 0 0 1 .5-.5z"/></svg>
      ${esc(job.company)}
    </span>
    ${contract ? `<span class="meta-item">${esc(contract)}</span>` : ''}
  </div>
  ${job.description ? `<div class="card-desc">${esc(job.description)}</div>` : ''}
  <div class="card-footer" style="display: flex; gap: 0.5rem; justify-content: space-between; align-items: center;">
    <span class="card-salary">${esc(job.salary || 'Salary N/A')}</span>
    <div style="display: flex; gap: 0.5rem;">
        <button class="card-link" onclick="event.stopPropagation(); window.matchJobCandidates('${encodeURIComponent(JSON.stringify(job)).replace(/'/g, "%27")}')" style="background: var(--accent); color: white; border: none; padding: 0.3rem 0.6rem; border-radius: 4px; cursor: pointer; font-size: 0.8rem;">Match Candidates</button>
        <button class="card-link" onclick="event.stopPropagation(); window.matchJobMap('${encodeURIComponent(JSON.stringify(job)).replace(/'/g, "%27")}')" style="background: var(--surface-light); color: var(--text); border: 1px solid var(--border); padding: 0.3rem 0.6rem; border-radius: 4px; cursor: pointer; font-size: 0.8rem;">Map</button>
        <a class="card-link" href="${esc(job.url)}" target="_blank" onclick="event.stopPropagation()">View &rarr;</a>
    </div>
  </div>
  ${job.postedDate ? `<div class="source-tag">📅 ${esc(job.postedDate)} &middot; ${esc(job.source || '')}</div>` : ''}
</div>`;
}

// ── Job Click Reasoning ──────────────────────────
window.reasoningCache = {};
window.latestHoverJobId = '';

window.handleJobClick = async function (jobId) {
  if (!window.currentCandidateMatch) return;
  const job = (window.currentJobs || []).find(j => (j.jobId || j.url || j.title || '') === jobId);
  if (!job) return;

  const reasoningEl = document.getElementById('jobs-ai-reasoning');
  const reasoningText = document.getElementById('jobs-ai-reasoning-text');

  if (!reasoningEl || !reasoningText) return;

  if (window.latestHoverJobId === jobId && reasoningEl.style.display === 'block') {
    reasoningEl.style.display = 'none';
    window.latestHoverJobId = '';
    return;
  }

  window.latestHoverJobId = jobId;
  reasoningEl.style.display = 'block';

  if (window.reasoningCache[jobId]) {
    reasoningText.innerHTML = window.reasoningCache[jobId];
    return;
  }

  reasoningText.innerHTML = '<div class="ai-thinking visible"><div class="skeleton-line"></div></div>';

  try {
    const res = await fetch('/api/search/reasoning', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ candidate: window.currentCandidateMatch, job })
    });
    const data = await res.json();
    if (data.reasoning) {
      window.reasoningCache[jobId] = esc(data.reasoning);
      if (window.latestHoverJobId === jobId && reasoningEl.style.display === 'block') {
        reasoningText.innerHTML = window.reasoningCache[jobId];
      }
    } else {
      if (window.latestHoverJobId === jobId) reasoningText.innerHTML = 'Information not available.';
    }
  } catch (e) {
    if (window.latestHoverJobId === jobId) reasoningText.innerHTML = 'Could not fetch reasoning.';
  }
};

window.matchJobCandidates = function (jobJsonStr) {
  try {
    const j = JSON.parse(decodeURIComponent(jobJsonStr));
    const role = j.title || 'Job';

    window.currentJobMatch = j;

    // Switch to Match tab
    if (typeof window.switchTab === 'function') window.switchTab('match');

    // Set search query and trigger search
    const searchInput = document.getElementById('candidates-search');
    if (searchInput) {
      searchInput.value = `Matching candidates for ${role}...`;
      if (typeof window.searchCandidates === 'function') window.searchCandidates();
    }
  } catch (e) {
    console.error('Failed to parse job for match', e);
  }
};

window.matchJobMap = function (jobJsonStr) {
  try {
    const j = JSON.parse(decodeURIComponent(jobJsonStr));
    const role = j.title || 'Job';

    window.currentJobMatch = j;

    // Switch to Map tab
    if (typeof window.switchTab === 'function') window.switchTab('map');

    // Set search query and trigger search
    const searchInput = document.getElementById('map-search');
    if (searchInput) {
      searchInput.value = `Matching candidates for ${role}...`;
      if (typeof window.searchMapAI === 'function') window.searchMapAI();
    }
  } catch (e) {
    console.error('Failed to parse job for map match', e);
  }
};

window.copyReasoning = async function () {
  const reasoningText = document.getElementById('jobs-ai-reasoning-text');
  if (reasoningText && reasoningText.innerText) {
    try {
      await navigator.clipboard.writeText(reasoningText.innerText);
      const btn = document.querySelector('#jobs-ai-reasoning button');
      if (btn) {
        const original = btn.innerHTML;
        btn.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg> Copied!';
        setTimeout(() => btn.innerHTML = original, 2000);
      }
    } catch (e) {
      console.error('Failed to copy', e);
    }
  }
};

// AI Semantic Search logic moved into loadData()


// ── Status polling ─────────────────────────
async function pollStatus() {
  try {
    // 1. App status
    const statusRes = await fetch('/api/status');
    const statusData = await statusRes.json();
    document.getElementById('job-status').textContent = statusData.jobStatus;
    updateRefreshedLabel(statusData.jobLastRefreshed);

    // 2. Tab counts
    const statsRes = await fetch('/api/stats');
    const statsData = await statsRes.json();

    const jobsTab = document.getElementById('jobs-tab-count');
    const mapTab = document.getElementById('map-tab-count');
    const cvTab = document.getElementById('cv-tab-count');
    const matchTab = document.getElementById('match-tab-count');
    const checksTab = document.getElementById('checks-tab-count');

    if (jobsTab) jobsTab.textContent = statsData.jobs.toLocaleString();
    if (mapTab) mapTab.textContent = statsData.map.toLocaleString();
    if (cvTab) cvTab.textContent = statsData.candidates.toLocaleString();
    if (matchTab) matchTab.textContent = statsData.candidates.toLocaleString();
    if (checksTab) {
      const actualCheckCount = document.querySelectorAll('#panel-checks .expanded-check-card').length;
      checksTab.textContent = actualCheckCount > 0 ? actualCheckCount : '16';
    }

  } catch (e) {
    console.warn('Poll failed:', e);
  }

  // Also update performance metrics if in health tab (or just periodically)
  if (typeof updatePerformanceMetrics === 'function') {
    updatePerformanceMetrics();
  }

  setTimeout(pollStatus, 4000);
}

// ── Performance Metrics Logic ───────────────
let performanceChart = null;
let metricsSortBy = 'timestamp';
let metricsSortOrder = 'desc';
let cachedMetrics = [];

window.sortMetrics = function (key) {
  if (metricsSortBy === key) {
    metricsSortOrder = metricsSortOrder === 'asc' ? 'desc' : 'asc';
  } else {
    metricsSortBy = key;
    metricsSortOrder = 'asc';
  }
  updateMetricsUI(cachedMetrics);
  updateSortIcons();
};

function updateSortIcons() {
  const keys = ['filename', 'file_size', 'upload_time', 'extraction_time', 'formatting_time', 'indexing_time'];
  keys.forEach(k => {
    const icon = document.getElementById(`sort-icon-${k}`);
    if (icon) {
      if (metricsSortBy === k) {
        icon.innerHTML = metricsSortOrder === 'asc' ? ' ↑' : ' ↓';
        icon.style.opacity = '1';
      } else {
        icon.innerHTML = ' ↕';
        icon.style.opacity = '0.3';
      }
    }
  });
}

window.updatePerformanceMetrics = async function () {
  try {
    const res = await fetch('/api/metrics/all');
    if (res.ok) {
      const metrics = await res.json();
      updateMetricsUI(metrics);
      updateSortIcons();
    }
    updateFailedElasticRequests();
  } catch (e) {
    console.warn('Failed to fetch metrics:', e);
  }
};

async function updateFailedElasticRequests() {
  try {
    const res = await fetch('/api/metrics/failed-elastic');
    if (!res.ok) return;
    const failed = await res.json();
    const tbody = document.getElementById('failed-elastic-tbody');
    if (!tbody) return;

    if (failed.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: var(--muted); padding: 20px;">No failed requests detected.</td></tr>';
      return;
    }

    tbody.innerHTML = failed.map(f => `
      <tr>
        <td title="${f.filename}">${f.filename.length > 30 ? f.filename.substring(0, 30) + '...' : f.filename}</td>
        <td>${(f.size / 1024).toFixed(1)} KB</td>
        <td>${new Date(f.timestamp).toLocaleString()}</td>
        <td>
           <span style="color: var(--accent); cursor: pointer; text-decoration: underline;" onclick="alert('Manual retry functionality would go here. File: ${f.filename}')">View Details</span>
        </td>
      </tr>
    `).join('');
  } catch (e) {
    console.warn('Failed to fetch failed elastic requests:', e);
  }
}

async function updateMetricsUI(metrics) {
  cachedMetrics = metrics;

  // Update Table
  const tbody = document.getElementById('metrics-tbody');
  if (tbody) {
    if (metrics.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--muted); padding: 20px;">No metrics recorded yet. Upload files to see performance data.</td></tr>';
    } else {
      const sortedMetrics = [...metrics].sort((a, b) => {
        let valA = a[metricsSortBy];
        let valB = b[metricsSortBy];

        if (valA === undefined) valA = -1;
        if (valB === undefined) valB = -1;

        if (typeof valA === 'string' && typeof valB === 'string') {
          return metricsSortOrder === 'asc' ? valA.localeCompare(valB) : valB.localeCompare(valA);
        }
        return metricsSortOrder === 'asc' ? valA - valB : valB - valA;
      });

      tbody.innerHTML = sortedMetrics.map(m => `
          <tr>
            <td title="${m.filename}">${m.filename.length > 25 ? m.filename.substring(0, 25) + '...' : m.filename}</td>
            <td>${m.file_size ? (m.file_size / 1024).toFixed(1) + ' KB' : '—'}</td>
            <td>${m.upload_time !== undefined ? m.upload_time + 'ms' : '—'}</td>
            <td>${m.extraction_time !== undefined ? m.extraction_time + 'ms' : '—'}</td>
            <td>${m.formatting_time !== undefined ? m.formatting_time + 'ms' : '—'}</td>
            <td>${m.indexing_time !== undefined ? m.indexing_time + 'ms' : '—'}</td>
          </tr>
        `).join('');
    }
  }

  // Update Graph (show all files in chronological order)
  if (metrics.length > 0) {
    const chartData = [...metrics].sort((a, b) => a.timestamp - b.timestamp);
    updatePerformanceChart(chartData);
  }
}

function updatePerformanceChart(data) {
  const canvas = document.getElementById('performanceChart');
  if (!canvas) return;

  const labels = data.map(m => new Date(m.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  const uploadData = data.map(m => m.upload_time || 0);
  const extractionData = data.map(m => m.extraction_time || 0);
  const formattingData = data.map(m => m.formatting_time || 0);
  const indexingData = data.map(m => m.indexing_time || 0);

  const isDark = document.body.getAttribute('data-theme') !== 'light';
  const textColor = isDark ? '#e6edf3' : '#1f2328';
  const gridColor = isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)';

  if (performanceChart) {
    performanceChart.data.labels = labels;
    performanceChart.data.datasets[0].data = uploadData;
    performanceChart.data.datasets[1].data = extractionData;
    performanceChart.data.datasets[2].data = formattingData;
    performanceChart.data.datasets[3].data = indexingData;

    // Update colors for theme change
    performanceChart.options.plugins.legend.labels.color = textColor;
    performanceChart.options.scales.x.ticks.color = textColor;
    performanceChart.options.scales.y.ticks.color = textColor;
    performanceChart.options.scales.x.grid.color = gridColor;
    performanceChart.options.scales.y.grid.color = gridColor;

    performanceChart.update('none');
  } else {
    const ctx = canvas.getContext('2d');
    performanceChart = new Chart(ctx, {
      type: 'line',
      data: {
        labels,
        datasets: [
          { label: 'Upload', data: uploadData, borderColor: '#2f81f7', backgroundColor: 'rgba(47,129,247,0.1)', tension: 0.3, fill: true, pointRadius: 4 },
          { label: 'Extraction', data: extractionData, borderColor: '#3fb950', backgroundColor: 'rgba(63,185,80,0.1)', tension: 0.3, fill: true, pointRadius: 4 },
          { label: 'Formatting', data: formattingData, borderColor: '#f78166', backgroundColor: 'rgba(247,129,102,0.1)', tension: 0.3, fill: true, pointRadius: 4 },
          { label: 'Indexing', data: indexingData, borderColor: '#bc8cff', backgroundColor: 'rgba(188,140,255,0.1)', tension: 0.3, fill: true, pointRadius: 4 }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top',
            labels: { color: textColor, font: { family: 'Inter', size: 11 } }
          },
          tooltip: {
            backgroundColor: isDark ? '#161b22' : '#ffffff',
            titleColor: textColor,
            bodyColor: textColor,
            borderColor: '#30363d',
            borderWidth: 1,
            callbacks: {
              label: function (context) {
                return `${context.dataset.label}: ${context.raw}ms`;
              }
            }
          }
        },
        scales: {
          x: {
            ticks: { color: textColor, font: { size: 10 } },
            grid: { color: gridColor }
          },
          y: {
            beginAtZero: true,
            ticks: { color: textColor, font: { size: 10 } },
            grid: { color: gridColor },
            title: { display: true, text: 'Time in Milliseconds (ms)', color: textColor }
          }
        }
      }
    });
  }
}

// ── Voice Search ───────────────────────────
let recognition;
if (typeof window !== 'undefined' && ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window)) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  recognition = new SpeechRecognition();
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.lang = 'en-GB';
  console.log('Speech recognition initialized:', recognition);
} else {
  console.log('Speech recognition not supported in this browser');
}

function startVoiceSearch(context) {
  console.log('startVoiceSearch called with context:', context);
  if (!recognition) {
    alert("Speech recognition is not supported in your browser. Please use Chrome or Edge.");
    return;
  }

  const btnId = `${context}-voice-btn`;
  console.log('Looking for button with ID:', btnId);
  const btn = document.getElementById(btnId);
  console.log('btn:', btn);

  if (!btn) {
    console.error('Button not found:', btnId);
    alert('Voice button not found. Please refresh the page.');
    return;
  }

  const inputId = context === 'chat' ? 'chat-input' : `${context}-search`;
  const input = document.getElementById(inputId);
  console.log('input:', input);

  recognition.onstart = () => {
    console.log('Speech recognition started');
    btn.classList.add('listening');
  };

  recognition.onresult = (event) => {
    console.log('Speech recognition result:', event);
    const transcript = event.results[0][0].transcript;
    console.log('Transcript:', transcript);
    input.value = transcript;

    // Toggle clear buttons
    if (context === 'jobs') toggleClearBtn('jobs-search', 'jobs-clear-btn');
    if (context === 'candidates') toggleClearBtn('candidates-search', 'candidates-clear-btn');
    if (context === 'map') toggleClearBtn('map-search', 'map-clear-btn');

    // Trigger search
    if (context === 'jobs') {
      loadData();
    } else if (context === 'candidates') {
      switchTab('match');
      if (typeof searchCandidates === 'function') searchCandidates();
    } else if (context === 'chat') {
      // Use setTimeout to ensure input value is updated before sending
      setTimeout(() => sendChatMessage(), 100);
    } else {
      if (typeof searchMapAI === 'function') searchMapAI();
    }
  };

  recognition.onerror = (e) => {
    console.error('Speech recognition error', e);
    btn.classList.remove('listening');
  };

  recognition.onend = () => {
    btn.classList.remove('listening');
  };

  recognition.start();
}

// ── Refresh ────────────────────────────────
const REFRESH_ICON = `<svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor"><path d="M8 3a5 5 0 1 0 4.546 2.914.5.5 0 0 1 .908-.417A6 6 0 1 1 8 2v1z"/><path d="M8 4.466V.534a.25.25 0 0 1 .41-.192l2.36 1.966c.12.1.12.284 0 .384L8.41 4.658A.25.25 0 0 1 8 4.466z"/></svg>`;

async function refresh(type) {
  const btn = document.getElementById('refresh-jobs-btn');
  btn.classList.add('loading');
  btn.innerHTML = `<span class="spinner"></span> Running&hellip;`;

  await fetch('/api/refresh-jobs', { method: 'POST' }).catch(() => { });

  // Reset map state so it reloads on next switch
  if (typeof mapLoaded !== 'undefined') {
    window.mapLoaded = false;
  }

  const poll = setInterval(async () => {
    const res = await fetch('/api/status');
    const data = await res.json();
    if (data.jobStatus !== 'Running') {
      clearInterval(poll);
      btn.classList.remove('loading');
      btn.innerHTML = `${REFRESH_ICON} Refresh Jobs`;
      loadData();
    }
  }, 3000);
}

// ── Deep Linking / URL Query Handling ──────
function handleUrlParams() {
  const params = new URLSearchParams(window.location.search);
  const query = params.get('search');
  const targetTab = params.get('tab');

  if (query) {
    if (targetTab === 'map') {
      switchTab('map');
      const mapInput = document.getElementById('map-search');
      if (mapInput) {
        mapInput.value = query;
        if (typeof searchMapAI === 'function') searchMapAI();
      }
    } else {
      switchTab('jobs');
      const jobsInput = document.getElementById('jobs-search');
      if (jobsInput) {
        jobsInput.value = query;
        loadData();
      }
    }
  }
}

// ── Home: load dynamic examples ────────────
async function loadHomeExamples() {
  const jobsList = document.getElementById('home-jobs-examples');
  const candidatesList = document.getElementById('home-candidates-examples');
  const mapList = document.getElementById('home-map-examples');
  if (!jobsList && !candidatesList && !mapList) return;

  try {
    const res = await fetch('/api/features-examples');
    const data = await res.json();

    if (data.jobs && jobsList) {
      jobsList.innerHTML = data.jobs.map(query => `
                <li onclick="useSearch('jobs', '${esc(query)}')">${esc(query)}</li>
            `).join('');
    }

    if (data.candidates && candidatesList) {
      candidatesList.innerHTML = data.candidates.map(query => `
                <li onclick="useSearch('candidates', '${esc(query)}')">${esc(query)}</li>
            `).join('');
    }

    if (data.map && mapList) {
      mapList.innerHTML = data.map.map(query => `
                <li onclick="useSearch('map', '${esc(query)}')">${esc(query)}</li>
            `).join('');
    }
  } catch (e) {
    console.error('Failed to load examples:', e);
    [jobsList, candidatesList, mapList].forEach(l => {
      if (l) l.innerHTML = '<li>⚠️ Failed to load live examples.</li>';
    });
  }
}

function useSearch(type, query) {
  if (type === 'jobs') {
    switchTab('jobs');
    const input = document.getElementById('jobs-search');
    if (input) {
      input.value = query;
      loadData();
    }
  } else if (type === 'candidates') {
    switchTab('match');
    const input = document.getElementById('candidates-search');
    if (input) {
      input.value = query;
      if (window.searchCandidates) window.searchCandidates();
    }
  } else if (type === 'map') {
    switchTab('map');
    const input = document.getElementById('map-search');
    if (input) {
      input.value = query;
      if (window.searchMapAI) window.searchMapAI();
    }
  }
}

// ── Checks Tab UI Logic ─────────────────────
function initChecks() {
  // Accordion Logic
  const checkItems = document.querySelectorAll('.check-item');
  checkItems.forEach(item => {
    const collapseBtn = item.querySelector('.card > div:last-child > button');
    const detailsGrid = item.querySelector('.check-details-grid');
    const resultsGrid = item.querySelector('.check-results-grid');

    if (collapseBtn && detailsGrid) {
      // Set to collapsed by default
      detailsGrid.style.display = 'none';
      if (resultsGrid) resultsGrid.style.display = 'none';
      collapseBtn.innerHTML = `Expand <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display: inline-block; vertical-align: middle; margin-left: 4px;"><polyline points="6 9 12 15 18 9"></polyline></svg>`;

      collapseBtn.addEventListener('click', () => {
        const isCollapsed = detailsGrid.style.display === 'none';

        if (isCollapsed) {
          detailsGrid.style.display = 'grid';
          if (resultsGrid) resultsGrid.style.display = 'grid';
          collapseBtn.innerHTML = `Collapse <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display: inline-block; vertical-align: middle; margin-left: 4px;"><polyline points="18 15 12 9 6 15"></polyline></svg>`;
        } else {
          detailsGrid.style.display = 'none';
          if (resultsGrid) resultsGrid.style.display = 'none';
          collapseBtn.innerHTML = `Expand <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display: inline-block; vertical-align: middle; margin-left: 4px;"><polyline points="6 9 12 15 18 9"></polyline></svg>`;
        }
      });
    }
  });

  // Professional Registers Tab Logic
  const regTabs = document.querySelectorAll('.reg-tab');
  if (regTabs.length > 0) {
    // Find the closest info section title for the professional registers card
    // The Professional Registers card has a specific border color, but it's easier to find it by traversing from one of the reg tabs
    const profRegCard = regTabs[0].closest('.expanded-check-card');
    if (profRegCard) {
      const regTitle = profRegCard.querySelector('.info-section.card h3');
      const noteElem = profRegCard.querySelector('.info-section.card > div:last-child');

      regTabs.forEach(tab => {
        tab.addEventListener('click', (e) => {
          // Remove active class from all
          regTabs.forEach(t => t.classList.remove('active'));
          // Add active to clicked
          const clickedTab = e.target;
          clickedTab.classList.add('active');

          const bodyName = clickedTab.textContent.trim();

          // Update Title
          if (regTitle) {
            regTitle.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 8px;"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg> Statutory Regulator: ${bodyName}`;
          }
          if (noteElem) {
            noteElem.innerHTML = `<strong>Note:</strong> Verifying status on the ${bodyName} statutory regulator.`;
          }
        });
      });
    }
  }
}

// ── CHAT FUNCTIONS ────────────────────────────

async function sendChatMessage() {
  const input = document.getElementById('chat-input');
  const message = input.value.trim();
  if (!message) return;

  addChatMessage(message, 'user');
  input.value = '';
  input.style.height = '';

  // Show loading
  const loadingMsg = addChatMessage('Thinking...', 'bot', true);

  try {
    const response = await fetch('/api/agent/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message })
    });

    const data = await response.json();
    loadingMsg.remove();

    if (data.error) {
      addChatMessage(`Error: ${data.error}`, 'bot');
    } else {
      // Extract the response message
      const reply = data.response?.message || data.response?.content || JSON.stringify(data, null, 2);
      addChatMessage(reply, 'bot');
    }
  } catch (e) {
    loadingMsg.remove();
    addChatMessage(`Error: ${e.message}`, 'bot');
  }
}

function addChatMessage(content, sender, isLoading = false) {
  const container = document.getElementById('chat-messages');
  const div = document.createElement('div');
  div.className = `chat-message ${sender}`;

  let formattedContent = content;
  if (sender === 'bot' && !isLoading) {
    formattedContent = formatChatResponse(content);
  }

  let messageContent = content;
  if (sender === 'bot' && !isLoading) {
    messageContent = `<div class="chat-bubble${isLoading ? ' loading' : ''}">${formattedContent}</div>`;
  } else {
    messageContent = `<div class="chat-bubble${isLoading ? ' loading' : ''}">${formattedContent}</div>`;
  }

  div.innerHTML = messageContent;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
  return div;
}

function formatChatResponse(text) {
  if (!text) return text;

  let formatted = esc(text);

  formatted = formatted.replace(/\n\n/g, '</p><p>');

  formatted = formatted.replace(/^(\d+)\.\s+(.+?)$/gm, '<li>$2</li>');

  formatted = formatted.replace(/^[-•]\s+(.+?)$/gm, '<li>$1</li>');

  formatted = formatted.replace(/(<li>.*<\/li>)/s, '<ul>$1</ul>');

  formatted = formatted.replace(/<\/ul>\s*<ul>/g, '');

  formatted = '<p>' + formatted + '</p>';

  return formatted;
}


// ── Settings Logic ─────────────────────────────
async function initSettings() {
  const modelSelect = document.getElementById('ollama-model-select');
  const saveBtn = document.getElementById('save-settings-btn');
  const statusEl = document.getElementById('settings-status');

  if (!modelSelect || !saveBtn) return;

  try {
    // 1. Fetch current settings
    const settingsRes = await fetch('/api/settings');
    const settings = await settingsRes.json();
    const currentModel = settings.llm_model;

    // 2. Fetch available models
    const modelsRes = await fetch('/api/ollama/models');
    const modelsData = await modelsRes.json();

    if (modelsData.models) {
      modelSelect.innerHTML = modelsData.models.map(m =>
        `<option value="${m.name}" ${m.name === currentModel ? 'selected' : ''}>${m.name}</option>`
      ).join('');
    } else {
      modelSelect.innerHTML = `<option value="${currentModel}" selected>${currentModel}</option>`;
    }
  } catch (e) {
    console.error('Failed to load settings', e);
    if (statusEl) {
      statusEl.textContent = 'Failed to load models list.';
      statusEl.style.display = 'block';
      statusEl.style.color = 'var(--warn)';
    }
  }

  saveBtn.addEventListener('click', async () => {
    const selectedModel = modelSelect.value;
    if (!selectedModel) return;

    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';

    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ llm_model: selectedModel })
      });
      const result = await res.json();

      if (result.success) {
        statusEl.textContent = '✅ Settings saved successfully!';
        statusEl.style.display = 'block';
        statusEl.style.color = 'var(--accent2)';
        setTimeout(() => { if (statusEl) statusEl.style.display = 'none'; }, 3000);
      } else {
        throw new Error(result.error || 'Unknown error');
      }
    } catch (e) {
      statusEl.textContent = `❌ Error: ${e.message}`;
      statusEl.style.display = 'block';
      statusEl.style.color = 'var(--warn)';
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Changes';
    }
  });
}

// ── Init ───────────────────────────────────
handleUrlParams();
loadHomeExamples();
loadData();
pollStatus();
initChecks();
initSettings();
