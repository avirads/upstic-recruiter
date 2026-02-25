const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const config = require('../services/config');
const client = require('../services/elasticClient');
const { candidateSearch } = require('../services/candidateSearchService');
const { updateMetric, updateHeartbeat, getSafeModelName } = require('./system');

// Directory Configurations
const DATA_DIR = config.DATA_DIR;
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const EXTRACTED_DIR = path.join(DATA_DIR, 'extracted');
const FORMATTED_DIR = path.join(DATA_DIR, 'formatted');

// Ensure directories exist
[UPLOAD_DIR, EXTRACTED_DIR, FORMATTED_DIR].forEach(dir => {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// SSE Clients
const clients = new Set();

function broadcastCandidateUpdate(data) {
    for (const client of clients) { client.send(data); }
}

// Multer Setup
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        const template = req.query.template || 'CV';
        const ext = path.extname(file.originalname).toLowerCase().replace('.', '');
        const subDir = ext === 'jpeg' ? 'jpg' : ext;
        const targetDir = path.join(UPLOAD_DIR, template, subDir);
        if (!fs.existsSync(targetDir)) fs.mkdirSync(targetDir, { recursive: true });
        cb(null, targetDir);
    },
    filename: (req, file, cb) => {
        const template = req.query.template || 'CV';
        const prefix = `${template}_`;
        const originalName = file.originalname;
        cb(null, originalName.startsWith(prefix) ? originalName : `${prefix}${originalName}`);
    }
});
const upload = multer({ storage, limits: { fileSize: 3 * 1024 * 1024 } });

// Routes
router.get('/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    const client = { send: (data) => res.write(`data: ${JSON.stringify(data)}\n\n`), close: () => res.end() };
    clients.add(client);
    const ping = setInterval(() => res.write(': ping\n\n'), 30000);
    req.on('close', () => { clearInterval(ping); clients.delete(client); });
});

router.post('/upload', (req, res, next) => {
    req.uploadStartTime = Date.now();
    next();
}, upload.array('files'), (req, res) => {
    try {
        const uploadDuration = Date.now() - req.uploadStartTime;
        const results = req.files.map(file => {
            const originalName = file.originalname;
            const ext = path.extname(originalName).toLowerCase();
            const allowed = ['.pdf', '.docx', '.doc', '.txt', '.rtf', '.jpg', '.png'];
            if (!allowed.includes(ext)) return { name: originalName, status: 'rejected', reason: 'File type not allowed' };
            const metric = updateMetric(file.filename, 'upload_time', uploadDuration);
            updateMetric(file.filename, 'file_size', file.size);
            broadcastCandidateUpdate({ type: 'METRIC_UPDATE', filename: file.filename, metrics: metric });
            return { name: originalName, status: 'success' };
        });
        res.json({ results });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/history', async (req, res) => {
    try {
        const files = fs.readdirSync(UPLOAD_DIR, { recursive: true });
        const history = [];
        for (const relativePath of files) {
            const fullPath = path.join(UPLOAD_DIR, relativePath);
            const stats = fs.statSync(fullPath);
            if (stats.isFile()) {
                const normalizedPath = relativePath.replace(/\\/g, '/');
                const parts = normalizedPath.split('/');
                const filename = parts.pop();
                const template = parts[0];
                if (filename.startsWith('.') || filename === 'placeholder.txt') continue;
                const finalFilename = filename.startsWith(`${template}_`) ? filename : `${template}_${filename}`;
                const isExtracted = fs.existsSync(path.join(EXTRACTED_DIR, `${finalFilename}.txt`));
                const formattedFiles = fs.readdirSync(FORMATTED_DIR);
                const hasFormatted = formattedFiles.some(f => f.endsWith(`_${finalFilename}.txt`));
                history.push({
                    filename: finalFilename,
                    template,
                    relativePath: normalizedPath,
                    status: hasFormatted ? "INDEXED" : (isExtracted ? "SUCCESS" : "QUEUED"),
                    timestamp: stats.mtimeMs,
                    hasFormatted,
                    message: hasFormatted ? "Already formatted" : (isExtracted ? "Extraction completed" : "Waiting for extraction...")
                });
            }
        }
        res.json({ history });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/view-original', (req, res) => {
    const file = req.query.path;
    if (!file) return res.status(400).send('Path missing');
    const fullPath = path.join(UPLOAD_DIR, file);
    if (!fs.existsSync(fullPath)) return res.status(404).send('Not found');
    res.sendFile(fullPath);
});

router.get('/view-extracted', (req, res) => {
    let { filename } = req.query;
    const files = fs.readdirSync(EXTRACTED_DIR);
    const found = files.find(f => f.toLowerCase().includes(filename.toLowerCase()));
    if (!found) return res.status(404).send('Not found');
    res.sendFile(path.join(EXTRACTED_DIR, found));
});

router.get('/view-formatted', (req, res) => {
    let { filename } = req.query;
    const files = fs.readdirSync(FORMATTED_DIR);
    const found = files.find(f => f.toLowerCase().includes(filename.toLowerCase()));
    if (!found) return res.status(404).send('Not found');
    res.sendFile(path.join(FORMATTED_DIR, found));
});

router.get('/all', async (req, res) => {
    try {
        const size = parseInt(req.query.size) || 50;
        const result = await client.search({
            index: 'medical-candidates',
            size: Math.min(size, 100),
            query: { match_all: {} }
        });
        const hits = result.hits.hits.map(h => ({ ...h._source, _id: h._id }));
        res.json({ hits, total: result.hits.total });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/search', async (req, res) => {
    try {
        const { query, size = 18 } = req.body;
        if (!query || !query.trim()) return res.status(400).json({ error: 'query is required' });
        const result = await candidateSearch(query.trim(), Number(size));
        res.json(result);
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/status-update', (req, res) => {
    const { filename, status, message, service } = req.body;
    if (service === 'extraction_watcher' || status === 'STARTING' || status === 'SUCCESS' || status === 'ERROR') {
        updateHeartbeat('extraction_watcher');
    }
    if (service === 'ai_formatter' || status === 'QUEUED' || status === 'PROCESSING' || status === 'INDEXED') {
        updateHeartbeat('ai_formatter');
    }
    broadcastCandidateUpdate({ filename, status, message });
    if (req.body.metrics) {
        const { upload_time, extraction_time, formatting_time, indexing_time, file_size } = req.body.metrics;
        let metric;
        if (upload_time !== undefined) metric = updateMetric(filename, 'upload_time', upload_time);
        if (extraction_time !== undefined) metric = updateMetric(filename, 'extraction_time', extraction_time);
        if (formatting_time !== undefined) metric = updateMetric(filename, 'formatting_time', formatting_time);
        if (indexing_time !== undefined) metric = updateMetric(filename, 'indexing_time', indexing_time);
        if (file_size !== undefined) metric = updateMetric(filename, 'file_size', file_size);
        if (metric) broadcastCandidateUpdate({ type: 'METRIC_UPDATE', filename, metrics: metric });
    }
    res.json({ success: true });
});

router.post('/delete', async (req, res) => {
    try {
        const { filename, path: relPath } = req.body;
        const toDelete = [path.join(UPLOAD_DIR, relPath), path.join(EXTRACTED_DIR, `${filename}.txt`)];
        fs.readdirSync(FORMATTED_DIR).forEach(f => { if (f.endsWith(`_${filename}.txt`)) toDelete.push(path.join(FORMATTED_DIR, f)); });
        toDelete.forEach(f => { if (fs.existsSync(f)) fs.unlinkSync(f); });
        const template = relPath.split(/[/\\]/)[0] || 'CV';
        const modelPrefix = getSafeModelName();
        const esIds = [`${modelPrefix}_${filename}`.toLowerCase(), `${modelPrefix}_${template}_${filename}`.toLowerCase(), `${modelPrefix}_${filename}.txt`.toLowerCase()];
        for (const id of esIds) { try { await client.delete({ index: 'medical-candidates', id: id }); } catch (e) { } }
        // Note: performanceMetrics deletion should happen via updateMetric if we had a dedicated deleteMetric or similar
        res.json({ success: true });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.post('/delete-bulk', async (req, res) => {
    try {
        const { files } = req.body;
        for (const file of files) {
            const { filename, path: relPath } = file;
            const toDelete = [path.join(UPLOAD_DIR, relPath), path.join(EXTRACTED_DIR, `${filename}.txt`)];
            fs.readdirSync(FORMATTED_DIR).forEach(f => { if (f.endsWith(`_${filename}.txt`)) toDelete.push(path.join(FORMATTED_DIR, f)); });
            toDelete.forEach(f => { if (fs.existsSync(f)) fs.unlinkSync(f); });
            const modelPrefix = getSafeModelName();
            const esIds = [`${modelPrefix}_${filename}`.toLowerCase()];
            for (const id of esIds) { try { await client.delete({ index: 'medical-candidates', id: id }); } catch (e) { } }
        }
        res.json({ success: true, count: files.length });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = router;
