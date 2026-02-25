const { Uppy, Dashboard, XHRUpload } = window.Uppy;

let extractionData = [];
let currentPage = 1;
let rowsPerPage = 100;
let currentSort = { column: 'timestamp', direction: 'desc' };

const uppy = new Uppy({
    id: 'secure-uploader',
    autoProceed: false,
    restrictions: {
        maxFileSize: 3 * 1024 * 1024,
        maxTotalFileSize: 500 * 1024 * 1024,
        maxNumberOfFiles: 100
    }
})
    .use(Dashboard, {
        target: '#uppy-mount',
        inline: true,
        proudlyDisplayPoweredByUppy: false,
        width: '100%',
        height: 500,
        theme: 'dark',
    })
    .use(XHRUpload, {
        endpoint: '/upload',
        fieldName: 'files',
        bundle: true,
        formData: true,
    });

const templateSelect = document.getElementById('template-select');
const FILE_TYPES = {
    CV: ['.doc', '.docx', '.pdf', '.rtf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/rtf', 'application/pdf']
};

function updateConfig() {
    const template = templateSelect.value;
    const allowedFileTypes = FILE_TYPES[template] || FILE_TYPES['CV'];

    uppy.setOptions({
        restrictions: {
            maxFileSize: 3 * 1024 * 1024,
            maxTotalFileSize: 500 * 1024 * 1024,
            allowedFileTypes: allowedFileTypes,
        }
    });

    const xhrPlugin = uppy.getPlugin('XHRUpload');
    if (xhrPlugin) {
        xhrPlugin.setOptions({
            endpoint: `/upload?template=${template}`
        });
    }
    uppy.cancelAll();
}

async function loadHistory() {
    if (window.isLoadingHistory) return;
    window.isLoadingHistory = true;
    try {
        const response = await fetch('/history');
        const data = await response.json();
        if (data.history) {
            let changed = false;
            data.history.forEach(item => {
                if (updateExtractionStatus(item, true, true)) {
                    changed = true;
                }
            });
            if (changed) renderTable();
        }
    } catch (err) {
        console.error('Failed to load history:', err);
    } finally {
        window.isLoadingHistory = false;
    }
}

function formatDate(timestamp) {
    if (!timestamp) return 'N/A';
    const date = new Date(timestamp);
    const dd = String(date.getDate()).padStart(2, '0');
    const mm = String(date.getMonth() + 1).padStart(2, '0');
    const yyyy = date.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
}

function renderTable() {
    const tableBody = document.getElementById('status-body');
    const pagination = document.getElementById('pagination');

    // Sort logic
    const sorted = [...extractionData].sort((a, b) => {
        let valA = a[currentSort.column];
        let valB = b[currentSort.column];
        if (typeof valA === 'string') valA = valA.toLowerCase();
        if (typeof valB === 'string') valB = valB.toLowerCase();

        if (valA < valB) return currentSort.direction === 'asc' ? -1 : 1;
        if (valA > valB) return currentSort.direction === 'asc' ? 1 : -1;
        return 0;
    });

    // Pagination logic
    const start = (currentPage - 1) * rowsPerPage;
    const paginated = sorted.slice(start, start + rowsPerPage);
    const totalPages = Math.ceil(sorted.length / rowsPerPage);

    // Update Headers
    document.querySelectorAll('#status-table th[data-sort]').forEach(th => {
        th.classList.remove('sort-asc', 'sort-desc');
        if (th.dataset.sort === currentSort.column) {
            th.classList.add(currentSort.direction === 'asc' ? 'sort-asc' : 'sort-desc');
        }
    });

    if (paginated.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="6" class="empty-msg">No extraction activity yet.</td></tr>`;
        pagination.innerHTML = '';
        return;
    }

    const getNextStep = (item) => {
        if (item.status === 'INDEXED') return 'Done';
        if (item.status === 'FORMATTED') return 'Indexing...';
        if (item.status === 'FORMATTING') return 'Formatting...';
        if (item.status === 'QUEUED') return 'Formatting';
        if (item.status === 'WAITING_LLM') return 'Waiting for LLM';
        if (item.status === 'SUCCESS') return 'Formatting';
        if (item.status === 'PROCESSING') return 'Extracting...';
        return ''; // Initial upload state
    };

    tableBody.innerHTML = paginated.map(item => `
        <tr data-filename="${item.filename}">
            <td><input type="checkbox" class="file-checkbox" value="${item.filename}" data-path="${item.relativePath || ''}"></td>
            <td>
                <div class="status-info">
                    <span class="file-name">${item.filename}</span>
                    <span class="file-message">${item.message}</span>
                </div>
            </td>
            <td><span class="status-badge status-${item.status.toLowerCase()}">${item.status}</span></td>
            <td style="color: var(--text-dim); font-size: 0.9em;">
                ${getNextStep(item)}
            </td>
            <td>${formatDate(item.timestamp)}</td>
            <td>
                <div class="action-group">
                    <a href="/view-original?path=${encodeURIComponent(item.relativePath || '')}" target="_blank" class="action-btn">Original</a>
                    ${(item.status === 'SUCCESS' || item.status === 'FORMATTED' || item.status === 'INDEXED' || item.status === 'FORMATTING') ? `<a href="/view-extracted?filename=${encodeURIComponent(item.filename)}" target="_blank" class="action-btn">Extracted</a>` : ''}
                    ${(item.status === 'FORMATTED' || item.status === 'INDEXED' || item.hasFormatted) ? `<a href="/view-formatted?filename=${encodeURIComponent(item.filename)}" target="_blank" class="action-btn formatted" style="background-color: #8b5cf6;">Formatted</a>` : ''}
                    <button onclick="deleteFile('${item.filename}', '${item.relativePath || ''}')" class="action-btn delete">Delete</button>
                </div>
            </td>
        </tr>
    `).join('');

    renderPagination(totalPages);
    updateBulkActionState();
    updateSummary();

    // Re-attach listeners for new checkboxes
    document.querySelectorAll('.file-checkbox').forEach(cb => {
        cb.addEventListener('change', updateBulkActionState);
    });
}

function updateSummary() {
    const uniqueFiles = new Set(extractionData.map(i => i.filename));
    const stats = {
        total: uniqueFiles.size,
        completed: extractionData.filter(i => i.status === 'FORMATTED' || i.status === 'INDEXED' || i.hasFormatted).length,
        processing: extractionData.filter(i => i.status === 'PROCESSING' || i.status === 'FORMATTING' || i.status === 'STARTING').length,
        extractQueue: extractionData.filter(i => i.status === 'QUEUED').length,
        formatQueue: extractionData.filter(i => i.status === 'SUCCESS' || i.status === 'WAITING_LLM').length,
        error: extractionData.filter(i => i.status === 'ERROR').length
    };

    const map = {
        'stats-total': stats.total,
        'stats-formatted': stats.completed,
        'stats-processing': stats.processing,
        'stats-extract-queue': stats.extractQueue,
        'stats-format-queue': stats.formatQueue,
        'stats-error': stats.error
    };

    Object.entries(map).forEach(([id, val]) => {
        const el = document.getElementById(id);
        if (el) {
            el.textContent = val;
        }
    });
}

const selectAll = document.getElementById('select-all');
if (selectAll) {
    selectAll.addEventListener('change', (e) => {
        const checkboxes = document.querySelectorAll('.file-checkbox');
        checkboxes.forEach(cb => cb.checked = e.target.checked);
        updateBulkActionState();
    });
}

function updateBulkActionState() {
    const selected = document.querySelectorAll('.file-checkbox:checked').length;
    const btn = document.getElementById('delete-selected-btn');
    if (btn) btn.style.display = selected > 0 ? 'inline-block' : 'none';

    // Update select all state based on individual rows
    const all = document.querySelectorAll('.file-checkbox');
    if (selectAll && all.length > 0) {
        selectAll.checked = selected === all.length;
        selectAll.indeterminate = selected > 0 && selected < all.length;
    }
}

const deleteSelectedBtn = document.getElementById('delete-selected-btn');
if (deleteSelectedBtn) {
    deleteSelectedBtn.addEventListener('click', async () => {
        const checkboxes = document.querySelectorAll('.file-checkbox:checked');
        if (checkboxes.length === 0) return;

        if (!confirm(`Are you sure you want to delete ${checkboxes.length} selected files ? `)) return;

        const filesToDelete = Array.from(checkboxes).map(cb => ({
            filename: cb.value,
            path: cb.dataset.path
        }));

        try {
            const res = await fetch('/delete-bulk', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ files: filesToDelete })
            });

            if (res.ok) {
                const deletedNames = filesToDelete.map(f => f.filename);
                extractionData = extractionData.filter(i => !deletedNames.includes(i.filename));
                renderTable();
                showToast(`Deleted ${filesToDelete.length} files successfully`);
                if (selectAll) selectAll.checked = false;
            } else {
                showToast('Bulk delete failed', 'error');
            }
        } catch (err) {
            console.error(err);
            showToast('Bulk delete error', 'error');
        }
    });
}

function renderPagination(totalPages) {
    const container = document.getElementById('pagination');
    if (totalPages <= 1) {
        container.innerHTML = '';
        return;
    }

    let html = `<button onclick="changePage(${currentPage - 1})" class="pg-btn" ${currentPage === 1 ? 'disabled' : ''}>Prev</button>`;
    for (let i = 1; i <= totalPages; i++) {
        html += `<button onclick="changePage(${i})" class="pg-btn ${i === currentPage ? 'active' : ''}">${i}</button>`;
    }
    html += `<button onclick="changePage(${currentPage + 1})" class="pg-btn" ${currentPage === totalPages ? 'disabled' : ''}>Next</button>`;
    container.innerHTML = html;
}

window.changePage = (page) => {
    currentPage = page;
    renderTable();
};

window.deleteFile = async (filename, path) => {
    if (!confirm(`Are you sure you want to delete ${filename}?`)) return;
    try {
        const res = await fetch('/delete-file', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ filename, path })
        });
        if (res.ok) {
            extractionData = extractionData.filter(i => i.filename !== filename);
            if ((currentPage - 1) * rowsPerPage >= extractionData.length && currentPage > 1) {
                currentPage--;
            }
            renderTable();
            showToast('File deleted successfully');
        }
    } catch (err) {
        showToast('Delete failed', 'error');
    }
};

document.querySelectorAll('#status-table th[data-sort]').forEach(th => {
    th.addEventListener('click', () => {
        const col = th.dataset.sort;
        if (currentSort.column === col) {
            currentSort.direction = currentSort.direction === 'asc' ? 'desc' : 'asc';
        } else {
            currentSort.column = col;
            currentSort.direction = 'asc';
        }
        currentPage = 1;
        renderTable();
    });
});

if (templateSelect) {
    templateSelect.addEventListener('change', updateConfig);
    updateConfig();
    loadHistory();
}

const rowsSelect = document.getElementById('rows-per-page');
if (rowsSelect) {
    rowsSelect.addEventListener('change', (e) => {
        rowsPerPage = parseInt(e.target.value, 10);
        currentPage = 1;
        renderTable();
    });
}

function showToast(message, type = 'success') {
    const container = document.querySelector('.toast-container') || (() => {
        const c = document.createElement('div');
        c.className = 'toast-container';
        document.body.appendChild(c);
        return c;
    })();

    const toast = document.createElement('div');
    toast.className = `toast ${type} `;
    toast.innerHTML = `<span class="icon">${type === 'success' ? '✅' : '❌'}</span><span class="msg">${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(100%)';
        setTimeout(() => toast.remove(), 400);
    }, 4000);
}

uppy.on('upload-success', (file, response) => {
    const template = templateSelect.value;
    const body = response.body;
    if (body && body.results) {
        body.results.forEach(res => {
            if (res.status === 'success') {
                const finalFileName = `${template}_${res.name}`;
                const ext = res.name.split('.').pop().toLowerCase();
                const subDir = ext === 'jpeg' ? 'jpg' : ext;
                const relPath = `${template}/${subDir}/${finalFileName}`;

                updateExtractionStatus({
                    filename: finalFileName,
                    relativePath: relPath,
                    status: 'QUEUED',
                    timestamp: Date.now(),
                    message: 'Waiting for extraction...'
                });
            } else if (res.status === 'infected') {
                showToast(`Threat detected in "${res.name}".`, 'error');
            }
        });
    }
});

uppy.on('complete', (result) => {
    if (result.successful.length > 0) {
        showToast(`Successfully uploaded ${result.successful.length} file(s).`, 'success');
    }
});

const eventSource = new EventSource('/events');
eventSource.onopen = () => {
    console.log("SSE: Connection opened");
    // Re-fetch history on connection to ensure we didn't miss updates
    loadHistory();
};
eventSource.onerror = (err) => console.error("SSE: Error", err);
eventSource.onmessage = (event) => {
    try {
        const data = JSON.parse(event.data);
        console.log("SSE: Received Update", data);
        updateExtractionStatus(data);
    } catch (e) {
        console.error("SSE: Parse Error", e);
    }
};

uppy.on('restriction-failed', (file, error) => {
    if (error.message.includes('Exceeds maxNumberOfFiles')) {
        alert("Maximum 100 files can be selected for bulk upload at this time.");
    } else {
        showToast(error.message, 'error');
    }
});

function updateExtractionStatus(data, fromHistory = false, batchMode = false) {
    // Exact match for the filename
    let index = extractionData.findIndex(i => i.filename === data.filename);

    // Fallback if filename has different spacing or CV_ prefix differences
    if (index === -1) {
        const altName = data.filename.startsWith("CV_") ? data.filename.substring(3) : "CV_" + data.filename;
        index = extractionData.findIndex(i => i.filename === altName);
    }

    let changed = false;

    if (index !== -1) {
        const existing = extractionData[index];

        // 1. If from history and status is QUEUED, but we are already ahead locally, skip.
        if (fromHistory && data.status === 'QUEUED' && (existing.status === 'STARTING' || existing.status === 'SUCCESS' || existing.status === 'FORMATTING' || existing.status === 'FORMATTED' || existing.status === 'INDEXED')) {
            return false;
        }

        // 2. Prevent history from overwriting INDEXED status
        if (fromHistory && data.status === 'FORMATTED' && existing.status === 'INDEXED') {
            return false;
        }

        // 3. Update if state or message changed
        if (existing.status !== data.status || existing.message !== data.message) {
            extractionData[index] = { ...existing, ...data };
            changed = true;
        }
    } else {
        // New item (from SSE or History)
        extractionData.unshift({
            timestamp: data.timestamp || Date.now(),
            ...data
        });
        changed = true;
    }

    if (changed && !batchMode) {
        renderTable();
    }
    return changed;
}

// sync history less aggressively since SSE is active
setInterval(loadHistory, 3000);
