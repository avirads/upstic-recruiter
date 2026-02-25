/* ════════════════════════════════════════════
   map.js — Leaflet map with MarkerCluster for job listings
════════════════════════════════════════════ */

let map = null;
let tileLayer = null;
let clusterGroup = null;
let mapLoaded = false;
let rawMapData = []; // Store fetched data for filtering

const SPECIALTY_COLORS = {
    'Nurse': { class: 'dot-nurse', color: '#38bdf8' },      // Sky Blue
    'Doctor': { class: 'dot-doctor', color: '#a855f7' },     // Purple
    'Consultant': { class: 'dot-consultant', color: '#fbbf24' }, // Amber/Gold
    'Pharmacist': { class: 'dot-pharmacist', color: '#22c55e' }, // Green
    'Midwife': { class: 'dot-midwife', color: '#ec4899' },   // Pink
    'Surgeon': { class: 'dot-surgeon', color: '#ef4444' },     // Red
    'Radiologist': { class: 'dot-radiologist', color: '#00ffd0' }, // Aqua/Cyan
    'Healthcare': { class: 'dot-healthcare', color: '#ffffff' }  // White/Silver
};

function initMap() {
    if (map) return; // already initialised

    map = L.map('map-container', {
        center: [54.5, -2.5],   // centre of UK
        zoom: 6,
        minZoom: 5,
        maxZoom: 18,
        zoomControl: true,
    });

    updateMapTheme();

    // MarkerCluster group
    clusterGroup = L.markerClusterGroup({
        maxClusterRadius: 45,
        spiderfyOnMaxZoom: true,
        showCoverageOnHover: false,
        zoomToBoundsOnClick: true,
        disableClusteringAtZoom: 14,
        iconCreateFunction: function (cluster) {
            const count = cluster.getChildCount();
            let size = count > 50 ? 'large' : (count > 10 ? 'medium' : 'small');
            let px = count > 50 ? 50 : (count > 10 ? 42 : 36);

            return L.divIcon({
                html: `<div class="cluster-icon cluster-${size}">${count}</div>`,
                className: 'custom-cluster',
                iconSize: L.point(px, px),
            });
        },
    });

    map.addLayer(clusterGroup);
    addLegend();
}

function updateMapTheme() {
    if (!map) return;
    const theme = document.documentElement.getAttribute('data-theme');
    const url = theme === 'light'
        ? 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png'
        : 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';

    if (tileLayer) {
        map.removeLayer(tileLayer);
    }

    tileLayer = L.tileLayer(url, {
        attribution: '&copy; OSM &copy; CARTO',
        subdomains: 'abcd',
        maxZoom: 19,
    }).addTo(map);
}

function addLegend() {
    const legend = L.control({ position: 'bottomright' });
    legend.onAdd = function () {
        const div = L.DomUtil.create('div', 'map-legend');
        div.innerHTML = `
            <div style="font-weight:700;margin-bottom:8px;border-bottom:1px solid var(--border);padding-bottom:6px;">Type Filter</div>
            <div class="legend-item" onclick="this.querySelector('#filter-jobs').click();">
                <input type="checkbox" id="filter-jobs" checked onclick="event.stopPropagation(); filterMap();" style="cursor:pointer;accent-color:var(--accent);">
                <span style="flex:1;font-weight:600;">Show Jobs</span>
            </div>
            <div class="legend-item" onclick="this.querySelector('#filter-candidates').click();">
                <input type="checkbox" id="filter-candidates" checked onclick="event.stopPropagation(); filterMap();" style="cursor:pointer;accent-color:var(--accent);">
                <span style="flex:1;font-weight:600;color:#fbbf24;">Show Candidates ★</span>
            </div>

            <div style="font-weight:700;margin-top:16px;margin-bottom:8px;border-bottom:1px solid var(--border);padding-bottom:6px;display:flex;justify-content:space-between;align-items:center;">
                <span>Specialties</span>
                <div style="display:flex;gap:8px;">
                    <button onclick="toggleAllSpecialties(true)" style="background:none;border:none;color:var(--accent);font-size:0.65rem;cursor:pointer;padding:0;">All</button>
                    <button onclick="toggleAllSpecialties(false)" style="background:none;border:none;color:var(--muted);font-size:0.65rem;cursor:pointer;padding:0;">None</button>
                </div>
            </div>
        `;

        for (const [name, meta] of Object.entries(SPECIALTY_COLORS)) {
            div.innerHTML += `
                <div class="legend-item" style="cursor:pointer;" onclick="this.querySelector('input').click();">
                    <input type="checkbox" value="${name}" checked class="legend-cb" onclick="event.stopPropagation(); filterMap();" style="cursor:pointer;accent-color:var(--accent);">
                    <div class="legend-dot" style="background:${meta.color}"></div>
                    <span style="flex:1;">${name}</span>
                </div>`;
        }

        div.innerHTML += `<div id="map-filter-count" style="font-size: 0.65rem; color: var(--muted); margin-top: 10px; border-top: 1px solid var(--border); padding-top: 6px;"></div>`;

        // Prevent map clicks when interacting with legend
        L.DomEvent.disableClickPropagation(div);
        L.DomEvent.disableScrollPropagation(div);

        return div;
    };
    legend.addTo(map);
}

function toggleAllSpecialties(state) {
    document.querySelectorAll('.legend-cb').forEach(cb => cb.checked = state);
    filterMap();
}

function loadMapData() {
    if (mapLoaded) return;

    // Fetch jobs and candidates in parallel
    Promise.all([
        fetch('/api/jobs/geo').then(r => r.json()),
        fetch('/api/candidates/all?size=50').then(r => r.json())
    ])
        .then(async ([jobsData, candidatesData]) => {
            let jobs = (jobsData.jobs || []).map(j => ({ ...j, mapType: 'job' }));
            let candidates = (candidatesData.hits || []).map(c => ({ ...c, mapType: 'candidate' }));

            console.log(`Loaded ${jobs.length} jobs and ${candidates.length} candidates for map.`);

            // Background geocode candidates if missing
            const geocodedCandidates = [];
            for (const c of candidates) {
                const city = c.contact_and_location?.address?.post_town;
                const postcode = c.contact_and_location?.address?.postcode;
                if (city || postcode) {
                    const coords = await geocodeLocation(city, postcode);
                    if (coords && coords.lat) {
                        geocodedCandidates.push({
                            ...c,
                            lat: coords.lat + (Math.random() - 0.5) * 0.005, // Slight jitter
                            lng: coords.lng + (Math.random() - 0.5) * 0.005,
                            title: `${c.personal_details?.first_name || ''} ${c.personal_details?.last_name || 'Candidate'}`.trim(),
                            specialty: 'Candidate'
                        });
                    }
                }
            }

            rawMapData = [...jobs, ...geocodedCandidates];
            mapLoaded = true;
            filterMap();
        })
        .catch(err => console.error('Map data load failed:', err));
}

function filterMap() {
    const showJobs = document.getElementById('filter-jobs')?.checked ?? true;
    const showCandidates = document.getElementById('filter-candidates')?.checked ?? true;

    const checkedSpecialties = Array.from(document.querySelectorAll('.legend-cb:checked')).map(cb => cb.value.toLowerCase());

    const filteredData = rawMapData.filter(item => {
        if (item.mapType === 'candidate') return showCandidates;
        if (item.mapType === 'job') {
            if (!showJobs) return false;
            // Also filter by specialty
            const spec = (item.specialty || '').toLowerCase();
            return checkedSpecialties.some(s => spec.includes(s));
        }
        return true;
    });

    renderMapMarkers(filteredData);

    const countLabel = document.getElementById('map-filter-count');
    if (countLabel) countLabel.textContent = `${filteredData.length} of ${rawMapData.length} visible`;
}

function renderMapMarkers(items) {
    if (!clusterGroup) return;
    clusterGroup.clearLayers();

    items.forEach(item => {
        if (item.mapType === 'candidate') {
            const score = item.aiScore ? item.aiScore.toFixed(1) : '';
            const iconText = score ? score.split('.')[0] : '★';

            const candMarker = L.marker([item.lat, item.lng], {
                icon: L.divIcon({
                    className: 'cand-marker',
                    html: `<div style="background-color: #ffcc00; width: 22px; height: 22px; border-radius: 50%; border: 2px solid white; box-shadow: 0 0 5px rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: bold; color: #111;">${iconText}</div>`,
                    iconSize: [26, 26],
                    iconAnchor: [13, 13],
                })
            });

            const name = item.title || 'Candidate';
            const city = item.contact_and_location?.address?.post_town || '';
            const postcode = item.contact_and_location?.address?.postcode || '';
            const exp = item.notes?.section_1 || 'Candidate Profile';

            candMarker.bindPopup(`
                <div class="map-popup" style="border-top: 4px solid #ffcc00;">
                    <div class="popup-title" style="color:#ffcc00;">★ ${escMap(name)}</div>
                    <div class="popup-loc">📍 ${escMap(city)} ${escMap(postcode)}</div>
                    <div class="popup-desc" style="max-height:100px;overflow-y:auto;margin-top:0.4rem;">
                        ${escMap(exp)}
                        ${score ? `<br><br><b>Match Score:</b> ${score}` : ''}
                    </div>
                    <div class="popup-footer">
                        <button class="popup-link" onclick="switchTab('match'); document.getElementById('candidates-search').value='${escMap(name)}'; searchCandidates();" style="background:none;border:none;color:var(--accent);cursor:pointer;padding:0;font-size:0.8rem;">View Profile &rarr;</button>
                    </div>
                </div>
            `, { maxWidth: 320, minWidth: 240, className: 'dark-popup' });

            clusterGroup.addLayer(candMarker);
        } else {
            const specMeta = SPECIALTY_COLORS[item.specialty] || { class: '', color: '#fff' };

            const marker = L.marker([item.lat, item.lng], {
                icon: L.divIcon({
                    className: 'job-marker',
                    html: `<div class="marker-dot ${specMeta.class}"></div>`,
                    iconSize: [14, 14],
                    iconAnchor: [7, 7],
                }),
            });

            const salary = item.salary || 'Salary N/A';
            const specialty = item.specialty ? `<span class="popup-pill">${escMap(item.specialty)}</span>` : '';
            const contract = item.contractType ? `<span class="popup-meta">${escMap(item.contractType)}</span>` : '';
            const url = item.url ? `<a class="popup-link" href="${escMap(item.url)}" target="_blank">View Job →</a>` : '';

            marker.bindPopup(`
              <div class="map-popup">
                <div class="popup-title">${escMap(item.title)}</div>
                <div class="popup-company">${escMap(item.company)}</div>
                <div class="popup-row">${specialty}${contract}</div>
                <div class="popup-loc">📍 ${escMap(item.location)}</div>
                <div class="popup-salary">💰 ${escMap(salary)}</div>
                ${item.description ? `<div class="popup-desc">${escMap(item.description)}</div>` : ''}
                <div class="popup-footer">
                  ${item.postedDate ? `<span class="popup-date">📅 ${escMap(item.postedDate)}</span>` : ''}
                  ${url}
                </div>
              </div>
            `, { maxWidth: 320, minWidth: 240, className: 'dark-popup' });

            clusterGroup.addLayer(marker);
        }
    });

    if (items.length > 0) {
        map.fitBounds(clusterGroup.getBounds().pad(0.05));
    }
}

let geocodeMemCache = {};
async function geocodeLocation(city, postcode) {
    const term = (postcode || city || '').trim();
    if (!term) return null;
    const searchLoc = encodeURIComponent(term);
    if (geocodeMemCache[searchLoc]) return geocodeMemCache[searchLoc];

    await new Promise(r => setTimeout(r, 600)); // Rate limit protection
    try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${searchLoc}, UK`, {
            headers: { 'User-Agent': 'UpsticRecruiter/1.0' }
        });
        const geo = await res.json();
        if (geo && geo.length > 0) {
            geocodeMemCache[searchLoc] = { lat: parseFloat(geo[0].lat), lng: parseFloat(geo[0].lon) };
            return geocodeMemCache[searchLoc];
        }
    } catch (e) { console.error('Geocode err', e); }
    geocodeMemCache[searchLoc] = { lat: null, lng: null }; // negative cache
    return null;
}

async function searchMapAI() {
    const searchInput = document.getElementById('map-search');
    const query = searchInput.value.trim();
    const statusLbl = document.getElementById('map-ai-status');

    if (!query) return;

    statusLbl.textContent = '🤖 AI is thinking...';

    try {
        let apiQuery = query;
        let isCandidateSearch = false;

        if (window.currentCandidateMatch && query.startsWith('Matching jobs for')) {
            apiQuery = 'CANDIDATE_MATCH:' + encodeURIComponent(JSON.stringify(window.currentCandidateMatch));
        } else if (window.currentJobMatch && query.startsWith('Matching candidates for')) {
            apiQuery = 'JOB_MATCH:' + encodeURIComponent(JSON.stringify(window.currentJobMatch));
            isCandidateSearch = true;
        }

        if (isCandidateSearch) {
            statusLbl.textContent = '🤖 Fetching best candidates for this job...';
            const res = await fetch('/api/candidates/search', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ query: apiQuery, size: 25 })
            });
            const data = await res.json();

            if (data.hits && data.hits.length > 0) {
                const searchResults = [];
                statusLbl.textContent = `📍 Geocoding ${data.hits.length} candidates... (this may take a moment)`;

                for (const c of data.hits) {
                    const city = c.contact_and_location?.address?.post_town;
                    const postcode = c.contact_and_location?.address?.postcode;
                    const coords = await geocodeLocation(city, postcode);

                    if (coords && coords.lat) {
                        searchResults.push({
                            ...c,
                            mapType: 'candidate',
                            lat: coords.lat + (Math.random() - 0.5) * 0.01,
                            lng: coords.lng + (Math.random() - 0.5) * 0.01,
                            title: `${c.personal_details?.first_name || ''} ${c.personal_details?.last_name || ''}`.trim() || 'Candidate',
                            aiScore: c._score
                        });
                    }
                }

                rawMapData = searchResults;
                // Ensure candidate toggle is on
                const candToggle = document.getElementById('filter-candidates');
                if (candToggle) candToggle.checked = true;

                filterMap();

                // Job Marker in center
                const j = window.currentJobMatch;
                if (j && j.lat && j.lng) {
                    const jobMarker = L.marker([j.lat, j.lng], {
                        icon: L.divIcon({
                            className: 'marker-dot',
                            html: `<div style="background-color: #2eac68; width: 24px; height: 24px; border-radius: 50%; border: 3px solid white; box-shadow: 0 0 10px rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: bold; color: white;">🏢</div>`,
                            iconSize: [30, 30],
                            iconAnchor: [15, 15]
                        }),
                        zIndexOffset: 1000
                    });
                    jobMarker.bindPopup(`
                        <div class="map-popup" style="border-top: 4px solid #2eac68;">
                            <div class="popup-title" style="color:#2eac68;">🏢 ${escMap(j.title)}</div>
                            <div class="popup-loc">📍 ${escMap(j.location || '')}</div>
                        </div>
                    `, { className: 'dark-popup' });
                    clusterGroup.addLayer(jobMarker);
                    window.currentCandMarker = jobMarker; // Hack to clean up on next search
                }

                if (markers.length > 0) {
                    map.fitBounds(clusterGroup.getBounds().pad(0.05));
                }
                statusLbl.textContent = `✅ Mapped ${markers.length} nearby candidates for: ${j ? j.title : 'Job'}`;
            } else {
                statusLbl.textContent = '❌ No matching candidates found.';
                clusterGroup.clearLayers();
            }
            setTimeout(() => { if (statusLbl.textContent.includes('Found') || statusLbl.textContent.includes('Mapped') || statusLbl.textContent.includes('No')) statusLbl.textContent = ''; }, 10000);
            return;
        }

        const res = await fetch('/api/search/semantic-geo', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ query: apiQuery, size: 500 })
        });
        const data = await res.json();

        if (data.jobs && data.jobs.length > 0) {
            rawMapData = data.jobs.map(j => ({ ...j, mapType: 'job' }));
            // Reset filters to show all AI results
            const jobsToggle = document.getElementById('filter-jobs');
            if (jobsToggle) jobsToggle.checked = true;
            document.querySelectorAll('.legend-cb').forEach(cb => cb.checked = true);

            filterMap();

            // Render candidate marker if candidateInfo is provided
            if (data.candidateInfo) {
                const c = data.candidateInfo;
                const city = c.contact_and_location?.address?.post_town;
                const postcode = c.contact_and_location?.address?.postcode;
                const name = `${c.personal_details?.first_name || ''} ${c.personal_details?.last_name || ''}`.trim();

                const coords = await geocodeLocation(city, postcode);
                if (coords && coords.lat) {
                    const candMarker = L.marker([coords.lat, coords.lng], {
                        icon: L.divIcon({
                            className: 'cand-marker',
                            html: `<div style="background-color: #ffcc00; width: 20px; height: 20px; border-radius: 50%; border: 3px solid white; box-shadow: 0 0 10px rgba(0,0,0,0.5); display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: bold; color: #111;">★</div>`,
                            iconSize: [26, 26],
                            iconAnchor: [13, 13],
                        }),
                        zIndexOffset: 1000
                    });

                    candMarker.bindPopup(`
                        <div class="map-popup" style="border-top: 4px solid #ffcc00;">
                            <div class="popup-title" style="color:#ffcc00;">★ ${escMap(name)} (Candidate)</div>
                            <div class="popup-loc">📍 ${escMap(city || '')} ${escMap(postcode || '')}</div>
                            <div class="popup-desc">Matched to ${data.jobs.length} jobs in this view.</div>
                        </div>
                    `, { className: 'dark-popup' });

                    candMarker.addTo(map);

                    if (window.currentCandMarker) {
                        map.removeLayer(window.currentCandMarker);
                    }
                    window.currentCandMarker = candMarker;

                    try {
                        const groupBounds = clusterGroup.getBounds();
                        groupBounds.extend([coords.lat, coords.lng]);
                        map.fitBounds(groupBounds.pad(0.05));
                    } catch (e) { }
                }
            }

            statusLbl.textContent = `✅ Found ${data.jobs.length} matching jobs`;
        } else {
            statusLbl.textContent = '❌ No matching jobs found. Try broader terms or a different location.';
            if (window.currentCandMarker) {
                map.removeLayer(window.currentCandMarker);
                window.currentCandMarker = null;
            }
            rawMapData = []; // Clear current data
            renderMapMarkers([]); // Clear the map
        }

        // Clear status after 10s
        setTimeout(() => { if (statusLbl.textContent.includes('Found') || statusLbl.textContent.includes('No')) statusLbl.textContent = ''; }, 10000);
    } catch (e) {
        console.error('Map AI search failed:', e);
        statusLbl.textContent = '⚠️ Search error: ' + e.message;
    }
}

function escMap(str) {
    return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
