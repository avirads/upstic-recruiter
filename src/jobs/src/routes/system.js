const express = require('express');
const router = express.Router();
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const config = require('../services/config');
const client = require('../services/elasticClient');

const DATA_DIR = config.DATA_DIR;
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const METRICS_FILE = path.join(DATA_DIR, 'performance_metrics.json');
const FAILED_ELASTIC_DIR = path.join(DATA_DIR, 'failed_elastic_requests');

// State
let settings = {
    llm_model: config.LLM_MODEL
};

let performanceMetrics = {};
let serviceHeartbeats = { extraction_watcher: null, ai_formatter: null };

// Load settings
if (fs.existsSync(SETTINGS_FILE)) {
    try {
        const saved = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8'));
        settings = { ...settings, ...saved };
    } catch (e) {
        console.error("Failed to load settings:", e);
    }
}

// Load metrics
if (fs.existsSync(METRICS_FILE)) {
    try { performanceMetrics = JSON.parse(fs.readFileSync(METRICS_FILE, 'utf8')); } catch (e) { }
}

function saveSettingsToDisk(newSettings) {
    try {
        settings = { ...settings, ...newSettings };
        fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2));
        return true;
    } catch (e) {
        console.error("Failed to save settings:", e);
        return false;
    }
}

function saveMetrics() {
    try { fs.writeFileSync(METRICS_FILE, JSON.stringify(performanceMetrics, null, 2)); } catch (e) { }
}

const getModel = () => settings.llm_model || config.LLM_MODEL;
const getSafeModelName = () => getModel().split('/').pop().replace(/:/g, '-');

// Routes
router.get('/settings', (req, res) => res.json(settings));

router.post('/settings', (req, res) => {
    if (saveSettingsToDisk(req.body)) res.json({ success: true, settings });
    else res.status(500).json({ error: "Failed to save settings" });
});

router.get('/ollama/models', async (req, res) => {
    try {
        const response = await fetch(`http://${config.OLLAMA_HOST}:${config.OLLAMA_PORT}/api/tags`);
        if (!response.ok) throw new Error(`Ollama error: ${response.status}`);
        const data = await response.json();
        res.json(data);
    } catch (e) { res.json({ error: e.message, models: [{ name: settings.llm_model || config.LLM_MODEL }] }); }
});

router.get('/metrics/all', (req, res) => res.json(Object.values(performanceMetrics).sort((a, b) => b.timestamp - a.timestamp)));

router.get('/metrics/failed-elastic', async (req, res) => {
    try {
        if (!fs.existsSync(FAILED_ELASTIC_DIR)) return res.json([]);
        const files = fs.readdirSync(FAILED_ELASTIC_DIR);
        res.json(files.map(filename => {
            const stats = fs.statSync(path.join(FAILED_ELASTIC_DIR, filename));
            return { filename, size: stats.size, timestamp: stats.mtimeMs };
        }));
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/system/info', async (req, res) => {
    try {
        const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'package.json'), 'utf8'));
        let elasticVersion = 'Unknown';
        try { const info = await client.info(); elasticVersion = info.version.number; } catch (e) { }
        res.json({
            name: "Upstic Recruiter",
            version: pkg.version || "1.0.0",
            docker: "4.61.0", kibana: "9.3.0", python: "3.11.0", libreoffice: "24.2.5", ollama: "0.16.2",
            activeModel: settings.llm_model || config.LLM_MODEL,
            ollamaModels: [{ name: "qwen2.5", tag: "7b-instruct", size: 4700000000 }],
            pipPackages: { "watchdog": "4.0.0", "pdfminer.six": "20231228" },
            dependencies: pkg.dependencies || {}
        });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get('/health', (req, res) => {
    const now = Date.now(); const threshold = 60000;
    res.json({
        extraction_watcher: serviceHeartbeats.extraction_watcher && (now - serviceHeartbeats.extraction_watcher < threshold) ? "UP" : "DOWN",
        ai_formatter: serviceHeartbeats.ai_formatter && (now - serviceHeartbeats.ai_formatter < threshold) ? "UP" : "DOWN",
        last_heartbeats: serviceHeartbeats
    });
});

router.post('/health/resume', async (req, res) => {
    const { service } = req.body;
    let commands = [];
    const rootDir = path.join(__dirname, '..', '..', '..', '..');
    if (!service || service === 'extraction_watcher') {
        commands.push('taskkill /F /IM python.exe & start /B python src/candidates/watcher/watcher.py');
    }
    if (!service || service === 'ai_formatter') {
        commands.push('taskkill /F /IM bun.exe & start /B bun run src/candidates/formatter/formatter_watcher.js');
    }
    if (commands.length > 0) exec(commands.join(' & '), { cwd: rootDir }, () => res.json({ success: true }));
    else res.status(400).json({ error: 'Unknown service' });
});

router.post('/agent/chat', async (req, res) => {
    try {
        const response = await fetch(`${config.KIBANA_URL}/api/agent_builder/converse`, {
            method: 'POST',
            headers: {
                'Authorization': 'Basic ' + Buffer.from(config.ELASTIC_USER + ':' + config.ELASTIC_PASSWORD).toString('base64'),
                'Content-Type': 'application/json',
                'kbn-xsrf': 'true'
            },
            body: JSON.stringify({ agent_id: config.AGENT_ID, connector_id: 'd29f5c81-85d2-4660-9ccb-73ef674589f2', input: req.body.message })
        });
        if (!response.ok) return res.status(response.status).json({ error: await response.text() });
        res.json(await response.json());
    } catch (e) { res.status(500).json({ error: e.message }); }
});

module.exports = {
    router,
    getSettings: () => settings,
    updateMetric: (filename, field, value) => {
        if (!performanceMetrics[filename]) {
            performanceMetrics[filename] = { filename, upload_time: 0, extraction_time: 0, formatting_time: 0, indexing_time: 0, file_size: 0, timestamp: Date.now() };
        }
        performanceMetrics[filename][field] = value;
        performanceMetrics[filename].timestamp = Date.now();
        saveMetrics();
        return performanceMetrics[filename];
    },
    updateHeartbeat: (service) => {
        if (serviceHeartbeats.hasOwnProperty(service)) {
            serviceHeartbeats[service] = Date.now();
        }
    },
    getPerformanceMetrics: () => performanceMetrics,
    getSafeModelName
};
