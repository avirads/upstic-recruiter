function esc(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// ── Candidate Search ──────────────────────────
async function searchCandidates() {
    if (window.clearCandidateReasoning) window.clearCandidateReasoning();
    const searchInput = document.getElementById('candidates-search');
    const query = searchInput.value.trim();
    const aiSummary = document.getElementById('candidates-ai-summary');
    const aiSummaryText = document.getElementById('candidates-ai-summary-text');
    const candidatesGrid = document.getElementById('candidates-grid');

    if (aiSummary) aiSummary.classList.remove('visible');
    if (aiSummaryText) aiSummaryText.innerHTML = '';
    if (candidatesGrid) candidatesGrid.innerHTML = '';

    if (!query) {
        return;
    }

    // Show thinking state in the summary bubble
    aiSummaryText.innerHTML = '<div class="ai-thinking visible"><div class="skeleton-line"></div></div>';
    aiSummary.classList.add('visible');

    if (candidatesGrid) {
        candidatesGrid.innerHTML = `<div class="ai-thinking visible" style="grid-column: 1/-1;">
          <div class="skeleton-line"></div><div class="skeleton-line"></div><div class="skeleton-line"></div>
      </div>`;
    }

    try {
        let apiQuery = query;
        if (window.currentJobMatch && query.startsWith('Matching candidates for')) {
            apiQuery = 'JOB_MATCH:' + encodeURIComponent(JSON.stringify(window.currentJobMatch));
        }

        const res = await fetch('/api/candidates/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: apiQuery, size: 18 }) // Large size for actual search results
        });
        const data = await res.json();

        if (data.summary) {
            aiSummaryText.textContent = data.summary;
            aiSummary.classList.add('visible');
        } else {
            aiSummary.classList.remove('visible');
        }

        if (candidatesGrid) {
            if (!data.hits || data.hits.length === 0) {
                candidatesGrid.innerHTML = `<div class="empty">No results found.</div>`;
            } else {
                window.currentCandidatesList = data.hits;
                candidatesGrid.innerHTML = data.hits.map((c, i) => renderCandidate(c, i)).join('');
            }
        }
    } catch (e) {
        console.error('Candidate search failed:', e);
        aiSummaryText.textContent = 'AI search failed. Please try again.';
        if (candidatesGrid) candidatesGrid.innerHTML = `<div class="empty">Error searching candidates.</div>`;
    }
}

function renderCandidate(c, index) {
    const name = `${c.personal_details?.first_name || ''} ${c.personal_details?.last_name || ''}`.trim() || 'Anonymous';
    const location = c.contact_and_location?.address?.post_town || 'Unknown Location';
    const latestJob = c.employment_history?.[0]?.job_title || 'No Job History';
    const email = c.contact_and_location?.email || c.contact_and_location?.phone_number_1 || 'No Email/Phone';

    // Only show pointer if we are in Match mode (where clicking scrolls to CV)
    const isMatchMode = window.currentJobMatch && document.getElementById('candidates-search')?.value.startsWith('Matching candidates for');
    const cursor = isMatchMode ? 'pointer' : 'default';

    return `
<div class="card" onclick="if(window.handleCandidateClick) window.handleCandidateClick(${index})" style="cursor: ${cursor};">
  <div class="card-header">
    <div class="card-title">${esc(name)}</div>
    <span class="pill pill-blue" title="${esc(latestJob)}">${esc(latestJob)}</span>
  </div>
  <div class="card-meta">
    <span class="meta-item">
      <svg width="11" height="11" viewBox="0 0 16 16" fill="currentColor"><path d="M8 16s6-5.686 6-10A6 6 0 0 0 2 6c0 4.314 6 10 6 10zm0-7a3 3 0 1 1 0-6 3 3 0 0 1 0 6z"/></svg>
      ${esc(location)}
    </span>
    <span class="meta-item">
      <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"></path><polyline points="22,6 12,13 2,6"></polyline></svg>
      ${esc(email)}
    </span>
  </div>
  <div class="card-desc">${esc(c.notes?.section_1 || 'No assessment summary available.')}</div>
  <div class="card-footer" style="display: flex; gap: 0.5rem; justify-content: space-between; align-items: center;">
    <span class="card-salary">${esc(c.education_history?.[0]?.qualification || 'Education N/A')}</span>
    <div style="display: flex; gap: 0.5rem;">
        <button class="card-link" onclick="event.stopPropagation(); matchCandidateJobs('${encodeURIComponent(JSON.stringify(c)).replace(/'/g, "%27")}')" style="background: var(--accent); color: white; border: none; padding: 0.3rem 0.6rem; border-radius: 4px; cursor: pointer; font-size: 0.8rem;">Match Jobs</button>
        <button class="card-link" onclick="event.stopPropagation(); matchCandidateMap('${encodeURIComponent(JSON.stringify(c)).replace(/'/g, "%27")}')" style="background: var(--surface-light); color: var(--text); border: 1px solid var(--border); padding: 0.3rem 0.6rem; border-radius: 4px; cursor: pointer; font-size: 0.8rem;">Map</button>
    </div>
  </div>
</div>`;
}

window.matchCandidateJobs = function (candidateJsonStr) {
    try {
        const c = JSON.parse(decodeURIComponent(candidateJsonStr));
        const name = `${c.personal_details?.first_name || ''} ${c.personal_details?.last_name || ''}`.trim() || 'Candidate';

        window.currentCandidateMatch = c;

        // Switch to Jobs tab
        if (typeof window.switchTab === 'function') window.switchTab('jobs');

        // Set search query and trigger search
        const searchInput = document.getElementById('jobs-search');
        if (searchInput) {
            searchInput.value = `Matching jobs for ${name}...`;
            if (typeof window.loadData === 'function') window.loadData();
        }
    } catch (e) {
        console.error('Failed to parse candidate for match', e);
    }
};

window.matchCandidateMap = function (candidateJsonStr) {
    try {
        const c = JSON.parse(decodeURIComponent(candidateJsonStr));
        const name = `${c.personal_details?.first_name || ''} ${c.personal_details?.last_name || ''}`.trim() || 'Candidate';

        window.currentCandidateMatch = c;

        // Switch to Map tab
        if (typeof window.switchTab === 'function') window.switchTab('map');

        // Set search query and trigger AI map search
        const searchInput = document.getElementById('map-search');
        if (searchInput) {
            searchInput.value = `Matching jobs for ${name}...`;
            if (typeof window.searchMapAI === 'function') window.searchMapAI();
        }
    } catch (e) {
        console.error('Failed to parse candidate for map match', e);
    }
};

window.searchCandidates = searchCandidates;

// ── Load All Candidates ──────────────────────────
async function loadCandidates() {
    if (window.clearCandidateReasoning) window.clearCandidateReasoning();
    const aiSummary = document.getElementById('candidates-ai-summary');
    const aiSummaryText = document.getElementById('candidates-ai-summary-text');
    const candidatesGrid = document.getElementById('candidates-grid');

    if (aiSummary) aiSummary.classList.remove('visible');
    if (aiSummaryText) aiSummaryText.innerHTML = '';

    if (candidatesGrid) {
        candidatesGrid.innerHTML = `<div class="ai-thinking visible" style="grid-column: 1/-1;">
          <div class="skeleton-line"></div><div class="skeleton-line"></div><div class="skeleton-line"></div>
      </div>`;
    }

    try {
        const res = await fetch('/api/candidates/all?size=50');
        const data = await res.json();

        if (candidatesGrid) {
            if (!data.hits || data.hits.length === 0) {
                candidatesGrid.innerHTML = `<div class="empty">No candidates found.</div>`;
            } else {
                window.currentCandidatesList = data.hits;
                candidatesGrid.innerHTML = data.hits.map((c, i) => renderCandidate(c, i)).join('');
            }
        }
    } catch (e) {
        console.error('Failed to load candidates:', e);
        if (candidatesGrid) candidatesGrid.innerHTML = `<div class="empty">Error loading candidates.</div>`;
    }
}

window.loadCandidates = loadCandidates;

// ── Candidate Click Reasoning ──────────────────────────
window.candidateReasoningCache = {};
window.latestCandidateIndex = -1;

window.clearCandidateReasoning = function () {
    const reasoningEl = document.getElementById('candidates-ai-reasoning');
    const reasoningText = document.getElementById('candidates-ai-reasoning-text');
    if (reasoningEl) reasoningEl.style.display = 'none';
    if (reasoningText) reasoningText.innerHTML = '';
    window.latestCandidateIndex = -1;
};

window.handleCandidateClick = async function (index) {
    if (!window.currentCandidatesList) return;
    const candidatesList = window.currentCandidatesList || [];
    const candidate = candidatesList[index];
    if (!candidate) return;

    const searchInput = document.getElementById('candidates-search');
    const query = searchInput ? searchInput.value : '';
    // Use the same logic as searchCandidates to detect Match mode
    const isMatchMode = window.currentJobMatch && query.startsWith('Matching candidates for');

    if (isMatchMode) {
        if (window.highlightCandidateRow) {
            window.highlightCandidateRow(candidate._id);
        }
    } else {
        // Do nothing in general browsing mode per user request
        return;
    }

    const reasoningEl = document.getElementById('candidates-ai-reasoning');
    const reasoningText = document.getElementById('candidates-ai-reasoning-text');

    if (!reasoningEl || !reasoningText || !window.currentJobMatch) return;

    if (window.latestCandidateIndex === index && reasoningEl.style.display === 'block') {
        reasoningEl.style.display = 'none';
        window.latestCandidateIndex = -1;
        return;
    }

    window.latestCandidateIndex = index;
    reasoningEl.style.display = 'block';

    const cacheKey = index + "_" + window.currentJobMatch.title; // simple cache key for the UI session

    if (window.candidateReasoningCache[cacheKey]) {
        reasoningText.innerHTML = window.candidateReasoningCache[cacheKey];
        return;
    }

    reasoningText.innerHTML = '<div class="ai-thinking visible"><div class="skeleton-line"></div></div>';

    try {
        const res = await fetch('/api/search/reasoning', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ candidate: candidate, job: window.currentJobMatch })
        });
        const data = await res.json();
        if (data.reasoning) {
            window.candidateReasoningCache[cacheKey] = esc(data.reasoning);
            if (window.latestCandidateIndex === index && reasoningEl.style.display === 'block') {
                reasoningText.innerHTML = window.candidateReasoningCache[cacheKey];
            }
        } else {
            if (window.latestCandidateIndex === index) reasoningText.innerHTML = 'Information not available.';
        }
    } catch (e) {
        if (window.latestCandidateIndex === index) reasoningText.innerHTML = 'Could not fetch reasoning.';
    }
};

window.copyCandidateReasoning = async function () {
    const reasoningText = document.getElementById('candidates-ai-reasoning-text');
    if (reasoningText && reasoningText.innerText) {
        try {
            await navigator.clipboard.writeText(reasoningText.innerText);
            alert('Reasoning copied to clipboard!');
        } catch (err) {
            console.error('Failed to copy', err);
        }
    }
};
